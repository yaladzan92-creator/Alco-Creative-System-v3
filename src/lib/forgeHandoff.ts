const ACS = "com.alco.creative.system";
const APF = "ai.alco.productforge";
export const handoffLimit = 10 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const productTypes = new Set(["ebook", "workbook", "checklist", "sop", "prompt-pack", "template-pack", "mini-course", "lead-magnet"]);
type Fields = Record<string, unknown>;
const record = (value: unknown): Fields => value && typeof value === "object" && !Array.isArray(value) ? value as Fields : {};
const text = (value: unknown): string => typeof value === "string" && value.trim() ? value : "";
const list = (value: unknown): string[] => Array.isArray(value) ? value.map(text).filter(Boolean) : text(value) ? [text(value)] : [];
const encoder = new TextEncoder();

async function digest(data: unknown) {
  const bytes = encoder.encode(JSON.stringify(data));
  const output = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(output), byte => byte.toString(16).padStart(2, "0")).join("");
}

function at(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((current, key) => Object.hasOwn(record(current), key)
    ? record(current)[key] : Array.isArray(current) && /^\d+$/.test(key) ? current[Number(key)] : undefined, value);
}

function strategy(project: unknown) {
  const provenance: Record<string, { sourcePath: string; status: "source" | "unverified" }> = {};
  function pick(field: string, paths: string[], all = false) {
    for (const path of paths) {
      const value = all ? list(at(project, path)) : text(at(project, path));
      if (!value.length) continue;
      provenance[field] = { sourcePath: path, status: path.startsWith("brandIntelligence.offers.") ? "unverified" : "source" };
      return value;
    }
    return all ? [] : "";
  }
  const s = (field: string, ...paths: string[]) => pick(field, paths) as string;
  const a = (field: string, ...paths: string[]) => pick(field, paths, true) as string[];
  const selected = (field: string) => ["offerData.selectedOption." + field, "offerData.selectedOffer." + field];
  const old = (field: string) => "brandIntelligence.offers.0." + field;
  const offer = {
    title: s("offer.title", ...selected("product_name"), "initialProductData.productName", old("product_name")),
    mainOffer: s("offer.mainOffer", ...selected("main_offer"), ...selected("name"), old("main_offer")),
    promise: s("offer.promise", ...selected("promise"), old("promise")),
    mechanism: s("offer.mechanism", ...selected("mechanism_or_solution")),
    priceText: s("offer.priceText", ...selected("pricing_strategy"), ...selected("price"), old("pricing_strategy")),
    bonuses: a("offer.bonuses", ...selected("bonuses")),
    upsell: s("offer.upsell", ...selected("upsell")),
    guarantee: s("offer.guarantee", "offerData.selectedOption.guarantees.0.title", "offerData.selectedOffer.guarantees.0.title"),
    constraints: a("offer.constraints", ...selected("constraints")),
    productType: s("offer.productType", ...selected("product_type"), "initialProductData.productType"),
  };
  if (!productTypes.has(offer.productType)) {
    offer.productType = "";
    delete provenance["offer.productType"];
  }
  return {
    sourceProject: { id: text(at(project, "id")), name: text(at(project, "name")) },
    brand: {
      name: s("brand.name", "brandFoundationData.brandName", "brandIntelligence.brandIdentity.brandName"),
      niche: s("brand.niche", "nicheData.selectedOption.niche_name", "nicheData.selectedOption.name", "brandIntelligence.brandIdentity.niche"),
    },
    audience: {
      primary: s("audience.primary", "audienceData.selectedOption.persona_name", "brandIntelligence.audience.primaryAudience"),
      painPoints: a("audience.painPoints", "painPointData.selectedOption.top_pain_points", "painPointData.selectedPainPoints", "brandIntelligence.audience.painPoints"),
      goals: a("audience.goals", "audienceData.selectedOption.desires", "brandIntelligence.audience.desires"),
    },
    usp: a("usp", "positioningData.selectedOption.USP", "positioningData.selectedOption.usp", "brandIntelligence.brandIdentity.usp"),
    positioning: s("positioning", "positioningData.selectedOption.positioning_statement", "positioningData.selectedOption.positioning", "brandIntelligence.brandIdentity.positioning"),
    toneOfVoice: s("toneOfVoice", "copyDirection.selectedOption.tone", "brandIntelligence.messaging.toneOfVoice.tone"),
    offer, provenance,
  };
}

const present = (object: Record<string, string | string[]>) =>
  Object.fromEntries(Object.entries(object).filter(([, value]) => value.length > 0));

export async function exportOfferHandoff(project: unknown) {
  const result = strategy(project);
  const { sourceProject, brand, audience, offer, provenance } = result;
  const required = { "sourceProject.id": sourceProject.id, "sourceProject.name": sourceProject.name,
    "brand.name": brand.name, "brand.niche": brand.niche, "audience.primary": audience.primary,
    "offer.title": offer.title, "offer.mainOffer": offer.mainOffer };
  const missing = Object.entries(required).filter(([, value]) => !value).map(([key]) => key);
  if (missing.length) throw new Error("Lengkapi strategi proyek: " + missing.join(", "));
  const envelope = {
    type: "alco.offer-to-forge", version: "1.0.0", handoffId: crypto.randomUUID(),
    sourceApp: ACS, targetApp: APF, createdAt: new Date().toISOString(),
    payload: { sourceProject, brand, audience, offer: present(offer), provenance,
      ...present({ usp: result.usp, positioning: result.positioning, toneOfVoice: result.toneOfVoice }) },
  };
  const raw = JSON.stringify({ envelope, checksum: await digest(envelope) });
  if (encoder.encode(raw).length > handoffLimit) throw new Error("Handoff melebihi batas 10 MiB.");
  return raw;
}

export async function readForgeCompletion(raw: string) {
  if (encoder.encode(raw).length > handoffLimit) throw new Error("Handoff melebihi batas 10 MiB.");
  const wrapper = record(JSON.parse(raw));
  const legacy = wrapper.blueprint_type === "product_forge_blueprint" && wrapper.schema_version === "1.0.0";
  const env = record(wrapper.envelope);
  if (!legacy && (env.type !== "alco.forge-to-creative" || env.version !== "1.0.0" || env.sourceApp !== APF || env.targetApp !== ACS ||
      !uuid.test(text(env.handoffId)) || ("correlationId" in env && !uuid.test(text(env.correlationId))) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(text(env.createdAt)) ||
      !Number.isFinite(Date.parse(text(env.createdAt))) || wrapper.checksum !== await digest(env))) {
    throw new Error("Envelope completion, tujuan, versi, atau checksum tidak valid.");
  }
  const legacyProduct = record(wrapper.product);
  const payload = legacy ? {
    sourceProject: { id: at(wrapper, "project.id") }, product: legacyProduct,
    readiness: { content: !!text(legacyProduct.content_markdown), cover: !!text(legacyProduct.cover_image),
      audioPreview: legacyProduct.audio_preview_available === true, marketingKit: !!text(legacyProduct.marketing_kit) },
  } : record(env.payload);
  const targetProjectId = text(at(payload, "targetProject.id"));
  const sourceProjectId = text(at(payload, "sourceProject.id"));
  const product = record(payload.product);
  const id = text(product.id), title = text(product.title), type = text(product.type);
  if ((!legacy && !targetProjectId) || !sourceProjectId || !id || !title || !productTypes.has(type)) {
    throw new Error("Identitas completion tidak lengkap.");
  }
  const readiness = record(payload.readiness);
  const flags = [readiness.content, readiness.cover, readiness.audioPreview, readiness.marketingKit];
  if (flags.some(flag => typeof flag !== "boolean")) throw new Error("Indikator kesiapan tidak valid.");
  const rawOffer = record(payload.offerSnapshot);
  if ("offerSnapshot" in payload && payload.offerSnapshot !== rawOffer) throw new Error("Snapshot offer tidak valid.");
  const snapshot: Record<string, string | string[]> = {};
  for (const key of ["title", "mainOffer", "promise", "mechanism", "priceText", "upsell", "guarantee", "productType"]) {
    if (!Object.hasOwn(rawOffer, key)) continue;
    const value = text(rawOffer[key]);
    if (!value) throw new Error("Field snapshot offer tidak valid: " + key);
    snapshot[key] = value;
  }
  for (const key of ["bonuses", "constraints"]) {
    if (!Object.hasOwn(rawOffer, key)) continue;
    const value = rawOffer[key];
    if (!Array.isArray(value) || value.some(item => !text(item))) throw new Error("Daftar snapshot offer tidak valid: " + key);
    snapshot[key] = value;
  }
  const result = { targetProjectId, sourceProjectId, product: { id, title, type },
    readiness: { content: readiness.content === true, cover: readiness.cover === true,
      audioPreview: readiness.audioPreview === true, marketingKit: readiness.marketingKit === true },
    offerSnapshot: snapshot };
  return {
    ...result, handoffId: legacy ? crypto.randomUUID() : text(env.handoffId), checksum: legacy ? await digest(wrapper) : text(wrapper.checksum),
    key: await digest([APF, sourceProjectId, id]), fingerprint: await digest(result),
  };
}

export type ForgeCompletion = Awaited<ReturnType<typeof readForgeCompletion>>;

export function compareForgeOffer(project: unknown, completion: ForgeCompletion) {
  const current = strategy(project).offer;
  return (["title", "mainOffer", "priceText", "promise"] as const).flatMap(field => {
    const proposed = completion.offerSnapshot[field];
    return typeof proposed === "string" && proposed !== current[field]
      ? [{ field, current: current[field], proposed }] : [];
  });
}

export function acceptForgeResult(project: Fields, completion: ForgeCompletion, expected: unknown) {
  const records = record(project.productionHandoffs);
  const previous = record(records[completion.key]);
  for (const entry of Object.values(records)) {
    const checksum = record(record(entry).receipts)[completion.handoffId];
    if (checksum === undefined) continue;
    if (checksum !== completion.checksum || entry !== records[completion.key]) {
      throw new Error("UUID completion sudah dipakai untuk isi berbeda.");
    }
    return project;
  }
  if (previous.fingerprint !== completion.fingerprint &&
      JSON.stringify(records[completion.key] ?? null) !== JSON.stringify(expected ?? null)) {
    throw new Error("Hasil berubah setelah preview. Buka kembali completion.");
  }
  const accepted = { ...completion, receipts: { ...record(previous.receipts), [completion.handoffId]: completion.checksum } };
  return { ...project, productionHandoffs: { ...records, [completion.key]: accepted } };
}
