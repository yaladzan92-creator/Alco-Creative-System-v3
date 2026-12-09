import { readApprovedBrand, readOffer } from "./workflowData.ts";
const ACS = "com.alco.creative.system";
const APF = "ai.alco.productforge";
export const handoffLimit = 10 * 1024 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const productTypes = new Set(["ebook", "workbook", "checklist", "sop", "prompt-pack", "template-pack", "mini-course", "lead-magnet"]);
const ebookFormats = new Set(["ebook / panduan pdf", "ebook pdf", "e-book", "ebook pdf guide", "ebook pdf + checksheet bonus"]);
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

function strategy(project: unknown, mode: "approved" | "express" = "approved") {
  const approvedBrand = readApprovedBrand(project);
  const canonical = readOffer(project, mode);
  const express = !!at(project, "initialProductData.productTopic") &&
    (at(project, "offerData.expressDraft") === true || typeof at(project, "offerData.output") === "object");
  const provenance: Record<string, { sourcePath: string; status: "source" | "unverified" }> = {};
  function pick(field: string, paths: string[], all = false) {
    for (const path of paths) {
      const raw = at(project, path);
      const value = all ? list(raw) : field === "offer.priceText" && typeof raw === "number" && Number.isFinite(raw) ? String(raw) : text(raw);
      if (!value.length) continue;
      if (path.startsWith("brandIntelligence.") && typeof value === "string" &&
          ["Proyek Digital", "Digital Marketing", "Calon Pembeli Ideal", "Rp 299.000 (Early Bird Access)"].includes(value.trim())) continue;
      provenance[field] = { sourcePath: path, status: path.startsWith("brandIntelligence.") || path.includes(".output.") ? "unverified" : "source" };
      return value;
    }
    return all ? [] : "";
  }
  const s = (field: string, ...paths: string[]) => pick(field, paths) as string;
  const a = (field: string, ...paths: string[]) => pick(field, paths, true) as string[];
  const selection = canonical?.selection;
  const format = canonical?.format.trim().toLowerCase() || "";
  const productType = ebookFormats.has(format) ? "ebook" : format;
  const offer = {
    title: canonical?.title ?? "",
    mainOffer: canonical?.mainOffer ?? "",
    promise: canonical?.promise ?? "",
    mechanism: text(selection?.mechanism_or_solution),
    priceText: canonical?.priceText ?? "",
    bonuses: canonical?.sellingBonuses.map((bonus: any) => bonus.name.trim()) ?? [],
    upsell: text(selection?.upsell) ||
      (canonical?.structureType === "upsell" && canonical.upsells.length === 1 ? text(canonical.upsells[0].name) : ""),
    guarantee: text(canonical?.sellingGuarantees[0]?.title),
    constraints: list(selection?.constraints),
    productType: productTypes.has(productType) ? productType : "",
  };
  const offerSource = mode === "express" ? "offerData.draft" : "offerData";
  for (const key of ["title", "mainOffer", "promise", "priceText", "bonuses", "guarantee", "productType"] as const) {
    if (!offer[key].length) continue;
    const initialField = key === "title" && !text(selection?.product_name) ? "productName"
      : key === "productType" && !text(selection?.product_type)
        ? (text(at(project, "initialProductData.productType")) ? "productType" : "productFormat") : "";
    provenance["offer." + key] = { sourcePath: initialField ? "initialProductData." + initialField : offerSource,
      status: mode === "express" && at(project, "offerData.output") ? "unverified" : "source" };
  }
  return {
    sourceProject: { id: text(at(project, "id")), name: text(at(project, "name")) },
    brand: {
      name: approvedBrand
        ? (provenance["brand.name"] = { sourcePath: "brandFoundationData", status: "source" }, approvedBrand.brandName)
        : s("brand.name", "initialProductData.brandName", ...(!express ? ["brandIntelligence.brandIdentity.brandName", "brandFoundationData.input.brandName"] : [])),
      niche: s("brand.niche", "nicheData.selectedOption.niche_name", "nicheData.selectedOption.name", "initialProductData.productTopic", "nicheData.input.niche", "brandIntelligence.brandIdentity.niche"),
    },
    audience: {
      primary: s("audience.primary", "audienceData.selectedOption.persona_name", "initialProductData.targetMarket", "audienceData.input.targetAudience", "brandIntelligence.audience.primaryAudience"),
      painPoints: a("audience.painPoints", "painPointData.selectedOption.top_pain_points", "painPointData.selectedOption.profitable_problem", "painPointData.selectedPainPoints", "initialProductData.audiencePainPoint", ...(!express ? ["brandIntelligence.audience.painPoints"] : [])),
      goals: a("audience.goals", "audienceData.selectedOption.desires", "audienceData.input.desires", "brandIntelligence.audience.desires"),
    },
    usp: a("usp", "positioningData.selectedOption.USP", "positioningData.selectedOption.usp", "brandIntelligence.brandIdentity.usp"),
    positioning: s("positioning", "positioningData.selectedOption.positioning_statement", "positioningData.selectedOption.positioning", "brandIntelligence.brandIdentity.positioning"),
    toneOfVoice: s("toneOfVoice", "copyDirection.selectedOption.tone", "brandIntelligence.messaging.toneOfVoice.tone"),
    offer, provenance,
    benefits: canonical?.mainOffers.map((item: any) => text(item.description)).filter(Boolean) ?? [],
  };
}

const present = (object: Record<string, string | string[]>) =>
  Object.fromEntries(Object.entries(object).filter(([, value]) => value.length > 0));

export function getForgeReadiness(project: unknown, mode: "approved" | "express" = "approved") {
  const result = strategy(project, mode);
  const { sourceProject, brand, audience, offer, benefits } = result;
  const required = {
    "sourceProject.id": sourceProject.id, "sourceProject.name": sourceProject.name,
    "brand.name": brand.name, "brand.niche": brand.niche, "audience.primary": audience.primary,
    "audience.painPoints": audience.painPoints.length, "offer.title": offer.title,
    "offer.mainOffer": offer.mainOffer, "offer.priceText": offer.priceText,
    "offer.promise/context.benefits": offer.promise || benefits.length,
  };
  const missing = Object.entries(required).filter(([, value]) => !value).map(([key]) => key);
  const eligible = at(project, "productStatus") === "no_product";
  const completed = Object.values(record(at(project, "productionHandoffs")))
    .some(entry => !!text(record(entry).confirmedAt));
  return { eligible, completed, missing, ready: eligible && !completed && missing.length === 0, result };
}

export async function exportOfferHandoff(project: unknown, mode: "approved" | "express" = "approved") {
  const { eligible, completed, missing, result } = getForgeReadiness(project, mode);
  if (!eligible) throw new Error("Produksi APF hanya untuk proyek yang belum memiliki produk.");
  if (completed) throw new Error("Produk proyek ini sudah dikonfirmasi selesai.");
  if (missing.length) throw new Error("Lengkapi data produksi: " + missing.join(", "));
  const { sourceProject, brand, audience, offer, provenance, benefits } = result;
  const envelope = {
    type: "alco.offer-to-forge", version: "1.0.0", handoffId: crypto.randomUUID(),
    sourceApp: ACS, targetApp: APF, createdAt: new Date().toISOString(),
    payload: { sourceProject, brand, audience, offer: present(offer), provenance,
      ...(benefits.length ? { context: { benefits } } : {}),
      ...present({ usp: result.usp, positioning: result.positioning, toneOfVoice: result.toneOfVoice }) },
  };
  const raw = JSON.stringify({ envelope, checksum: await digest(envelope) });
  if (encoder.encode(raw).length > handoffLimit) throw new Error("Handoff melebihi batas 10 MiB.");
  return raw;
}

export function readLegacyForgeCompletion(query: URLSearchParams) {
  const values = query.getAll("product_handoff");
  const sources = query.getAll("source");
  const invalid = "URL completion Product Forge tidak valid.";
  const encoded = values[0];
  if (values.length !== 1 || sources.length !== 1 || sources[0] !== "product-forge" ||
      !encoded || encoded.length > Math.ceil(handoffLimit / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error(invalid);
  const binary = atob(encoded);
  if (binary.length > handoffLimit || btoa(binary) !== encoded) throw new Error(invalid);
  const raw = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, byte => byte.charCodeAt(0)));
  const payload = record(JSON.parse(raw));
  const product = record(payload.product);
  const targetProjectId = text(payload.source_creative_project_id);
  const id = text(product.id), title = text(product.title), type = text(product.type);
  const completedAt = text(payload.completed_at);
  const readiness = { content: product.content_ready, cover: product.cover_ready,
    audioPreview: product.audio_preview_ready, marketingKit: product.marketing_kit_ready };
  if (payload.blueprint_type !== "product_forge_completion_handoff" || payload.schema_version !== "1.0.0" ||
      payload.source_app !== "alco-product-forge" || !targetProjectId || !id || !title || !productTypes.has(type) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(completedAt) || !Number.isFinite(Date.parse(completedAt)) ||
      Object.values(readiness).some(flag => typeof flag !== "boolean")) throw new Error(invalid);
  return { targetProjectId, product: { id, title, type }, readiness };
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

export function acceptForgeResult(project: Fields, completion: ForgeCompletion, expected: unknown, confirmedAt?: string) {
  const records = record(project.productionHandoffs);
  const previous = record(records[completion.key]);
  for (const entry of Object.values(records)) {
    const checksum = record(record(entry).receipts)[completion.handoffId];
    if (checksum === undefined) continue;
    if (checksum !== completion.checksum || entry !== records[completion.key]) {
      throw new Error("UUID completion sudah dipakai untuk isi berbeda.");
    }
    if (!confirmedAt || previous.confirmedAt) return project;
    if (previous.fingerprint !== completion.fingerprint) throw new Error("Konfirmasi hanya berlaku untuk hasil produksi terbaru.");
    return { ...project, productionHandoffs: { ...records, [completion.key]: { ...previous, confirmedAt } } };
  }
  if (previous.fingerprint !== completion.fingerprint &&
      JSON.stringify(records[completion.key] ?? null) !== JSON.stringify(expected ?? null)) {
    throw new Error("Hasil berubah setelah preview. Buka kembali completion.");
  }
  const accepted = { ...completion, ...(confirmedAt || previous.confirmedAt ? { confirmedAt: confirmedAt || previous.confirmedAt } : {}), receipts: { ...record(previous.receipts), [completion.handoffId]: completion.checksum } };
  return { ...project, productionHandoffs: { ...records, [completion.key]: accepted } };
}
