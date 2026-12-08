import { createHmac, randomBytes } from "node:crypto";

export const MODEL_CACHE_TTL = 24 * 60 * 60 * 1000;
const family = /^gemini-(\d+(?:\.\d+)?)-(flash-lite|flash|pro)(?:-\d{3})?$/;

const messages = {
  API_KEY_INVALID: [403, "Gemini API Key tidak valid atau aksesnya ditolak."],
  MODEL_UNAVAILABLE: [404, "Model Gemini tidak tersedia untuk permintaan ini. Perbarui daftar atau pilih model yang kompatibel."],
  QUOTA_EXCEEDED: [429, "Kuota Gemini habis. Periksa kuota atau billing pada proyek Google Anda."],
  RATE_LIMITED: [429, "Batas laju Gemini tercapai. Tunggu sebelum mencoba lagi."],
  INVALID_REQUEST: [400, "Permintaan Gemini tidak valid atau format respons tidak didukung."],
  NETWORK_ERROR: [502, "Koneksi ke Gemini gagal. Periksa jaringan dan coba lagi."],
  SERVER_ERROR: [503, "Layanan Gemini sedang bermasalah. Coba lagi nanti."],
} as const;

export class GeminiError extends Error {
  readonly code: keyof typeof messages;
  readonly status: number;
  constructor(code: keyof typeof messages) {
    super(messages[code][1]);
    this.code = code;
    this.status = messages[code][0];
  }
}

export function classifyGeminiError(error: any): GeminiError {
  if (error instanceof GeminiError) return error;
  // The SDK may place Google's JSON error envelope in ApiError.message.
  let body = error?.error ?? error;
  if (typeof error?.message === "string") {
    try { body = JSON.parse(error.message)?.error ?? body; } catch { /* non-JSON transport error */ }
  }
  const status = Number(body?.code ?? error?.status);
  const signal = [body?.status, body?.message, JSON.stringify(body?.details ?? [])].join(" ");
  if (status === 401 || status === 403 || /API_KEY_(?:INVALID|EXPIRED|SERVICE_BLOCKED)|API key not valid|invalid API key|UNAUTHENTICATED/i.test(signal)) return new GeminiError("API_KEY_INVALID");
  if (status === 429 || /RESOURCE_EXHAUSTED/.test(signal)) {
    const exhausted = /per[_ -]?(?:day|month)|daily|billing|insufficient[_ ]quota|(?:limit|quota).{0,16}(?:0\b|zero)/i.test(signal);
    const throttled = /per[_ -]?minute|requests per minute|tokens per minute|rate.limit/i.test(signal);
    return new GeminiError(exhausted || (!throttled && /quota.{0,25}(?:exceeded|exhausted)/i.test(signal))
      ? "QUOTA_EXCEEDED" : "RATE_LIMITED");
  }
  if (status === 404 || /NOT_FOUND/.test(signal) || (status === 400 && /model.{0,120}(?:not found|no longer|not supported for generateContent)/i.test(signal))) return new GeminiError("MODEL_UNAVAILABLE");
  if (status >= 400 && status < 500) return new GeminiError("INVALID_REQUEST");
  if (error instanceof TypeError || /AbortError|TimeoutError/.test(String(error?.name)) ||
      /^(?:ECONN|ETIMEDOUT|ENET|EAI_|ENOTFOUND)/.test(String(error?.cause?.code ?? error?.code))) return new GeminiError("NETWORK_ERROR");
  return new GeminiError("SERVER_ERROR");
}

type Model = { id: string; displayName: string; inputTokenLimit: number; outputTokenLimit: number };
type Catalog = { models: Model[]; expires: number; active?: string; unavailable: Set<string> };
type Options = { model?: string; prompt: string; systemInstruction?: string; responseMimeType?: string };

export function createGeminiResolver({
  request = fetch,
  now = Date.now,
  sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
} = {}) {
  const salt = randomBytes(32);
  const cache = new Map<string, Catalog>();
  const pending = new Map<string, Promise<Catalog>>();
  const fingerprint = (key: string) => createHmac("sha256", salt).update(key).digest("hex");

  async function discover(key: string, refresh = false) {
    const id = fingerprint(key);
    const previous = cache.get(id);
    if (!refresh && previous && previous.expires > now()) return previous;
    const running = pending.get(id);
    if (running) return running;
    const load = (async () => {
      const models = new Map<string, Model>();
      const seen = new Set<string>();
      let pageToken = "";
      const signal = AbortSignal.timeout(15000);
      for (let page = 0; page < 32; page++) {
        const url = new URL("https://generativelanguage.googleapis.com/v1beta/models");
        url.searchParams.set("pageSize", "100");
        if (pageToken) url.searchParams.set("pageToken", pageToken);
        const response = await request(url, { headers: { "x-goog-api-key": key },
          redirect: "error", signal });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw classifyGeminiError({ status: response.status, error: body.error });
        }
        const data = await response.json();
        if (!data || (data.models !== undefined && !Array.isArray(data.models))) throw new GeminiError("SERVER_ERROR");
        for (const item of data.models ?? []) {
          if (typeof item?.name !== "string" || !item.name.startsWith("models/") ||
              !Array.isArray(item.supportedGenerationMethods) || !item.supportedGenerationMethods.includes("generateContent")) continue;
          const id = item.name.slice(7);
          const match = family.exec(id);
          // Restrict to numbered general-purpose text families with JSON support.
          if (!match || Number(match[1]) < 2 || !Number.isInteger(item.inputTokenLimit) ||
              !Number.isInteger(item.outputTokenLimit) || item.inputTokenLimit < 8192 || item.outputTokenLimit < 2048) continue;
          models.set(id, { id, displayName: typeof item.displayName === "string" ? item.displayName : id,
            inputTokenLimit: item.inputTokenLimit, outputTokenLimit: item.outputTokenLimit });
        }
        pageToken = data.nextPageToken ?? "";
        if (!pageToken) {
          const entry = { models: [...models.values()], expires: now() + MODEL_CACHE_TTL,
            active: previous?.active, unavailable: refresh && previous && previous.expires > now()
              ? new Set(previous.unavailable) : new Set<string>() };
          cache.delete(id);
          cache.set(id, entry);
          if (cache.size > 100) cache.delete(cache.keys().next().value!);
          return entry;
        }
        if (typeof pageToken !== "string" || seen.has(pageToken)) throw new GeminiError("SERVER_ERROR");
        seen.add(pageToken);
      }
      throw new GeminiError("SERVER_ERROR");
    })().catch(error => { throw classifyGeminiError(error); });
    pending.set(id, load);
    try { return await load; } finally { pending.delete(id); }
  }

  function select(catalog: Catalog, options: Options, excluded = new Set<string>()) {
    // UTF-8 bytes are a conservative upper estimate for input tokens.
    const input = Buffer.byteLength(options.prompt) + Buffer.byteLength(options.systemInstruction ?? "") + 256;
    const eligible = catalog.models.filter(model => model.inputTokenLimit >= input && !excluded.has(model.id) && !catalog.unavailable.has(model.id));
    if (options.model) return eligible.find(model => model.id === options.model);
    const automatic = eligible.filter(model => family.exec(model.id)?.[2] !== "pro");
    return automatic.find(model => model.id === catalog.active) ?? automatic.sort((a, b) => {
      const left = family.exec(a.id)!;
      const right = family.exec(b.id)!;
      const tier = (value: string) => value === "flash-lite" ? 0 : 1;
      return tier(left[2]) - tier(right[2]) || Number(right[1]) - Number(left[1]) || a.id.localeCompare(b.id);
    })[0];
  }

  return {
    async models(key: string, model?: string, refresh = false) {
      const catalog = await discover(key, refresh);
      if (refresh) catalog.unavailable.clear();
      return { models: catalog.models.filter(candidate => !catalog.unavailable.has(candidate.id)),
        activeModel: select(catalog, { model, prompt: "" })?.id ?? null };
    },

    async generate<T>(key: string, options: Options, send: (model: string) => Promise<T>) {
      if (options.responseMimeType && !["text/plain", "application/json"].includes(options.responseMimeType)) throw new GeminiError("INVALID_REQUEST");
      let catalog = await discover(key);
      let refreshed = false;
      let triedTransient = false;
      const excluded = new Set<string>();
      let failure = new GeminiError("MODEL_UNAVAILABLE");
      for (let attempt = 0; attempt < 3; attempt++) {
        let model = select(catalog, options, excluded);
        if (!model && !refreshed && !excluded.size) {
          catalog = await discover(key, true);
          refreshed = true;
          model = select(catalog, options, excluded);
        }
        if (!model) throw failure;
        try {
          const result = await send(model.id);
          if (!options.model && !catalog.unavailable.has(model.id)) catalog.active = model.id;
          return { result, model: model.id };
        } catch (error) {
          failure = classifyGeminiError(error);
          if (failure.code === "MODEL_UNAVAILABLE") {
            catalog.unavailable.add(model.id);
            if (!refreshed) {
              catalog = await discover(key, true);
              catalog.unavailable.add(model.id);
              refreshed = true;
            }
            if (options.model) throw failure;
            excluded.add(model.id);
          } else if (failure.code === "SERVER_ERROR" || failure.code === "NETWORK_ERROR") {
            if (triedTransient) {
              if (options.model || failure.code === "NETWORK_ERROR") throw failure;
              excluded.add(model.id);
            }
            triedTransient = true;
            if (attempt < 2) await sleep(300 * (attempt + 1));
          } else {
            throw failure;
          }
        }
      }
      throw failure;
    },
  };
}
