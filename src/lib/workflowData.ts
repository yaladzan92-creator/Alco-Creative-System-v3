const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const strings = (value: unknown) => Array.isArray(value) ? value.map(text).filter(Boolean) : text(value) ? [text(value)] : [];

// Only a single explicitly stated rupiah amount can drive arithmetic.
export function rupiahAmount(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  const amount = text(value).replace(/^(?:Rp\.?|IDR)\s*/i, "");
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(amount)) return undefined;
  const result = Number(amount.replace(/\./g, ""));
  return Number.isSafeInteger(result) ? result : undefined;
}

export function readOfferDraft(project: any) {
  const data = project?.offerData ?? {};
  const source = data.draft ?? data;
  const picked = source.selectedOption ?? source.selectedOffer ?? source.output?.selectedOption ?? {};
  const initial = project?.initialProductData ?? {};
  const priceText = [source.priceText, source.output?.price, picked.pricing_strategy, initial.price].find(value => text(value)) ?? "";
  const finalPrice = rupiahAmount(source.pricing?.finalPrice ?? picked.price ?? (priceText || source.input?.price));
  const itemName = text(picked.main_offer ?? picked.product_name ?? source.output?.offerName ?? initial.productName);
  const mainOffers = Array.isArray(source.mainOffers) ? source.mainOffers : [{
    id: "main-1", name: itemName, description: text(picked.description) || strings(picked.benefits).join("\n") ||
      text(initial.mainBenefit), price: finalPrice ?? 0,
  }];
  const bonuses = (Array.isArray(source.bonuses) ? source.bonuses : Array.isArray(picked.bonuses) ? picked.bonuses : [])
    .map((item: any, index: number) => typeof item === "string"
      ? { id: "bonus-" + index, name: item, description: "", value: 0 } : item);
  const legacyGuarantee = typeof source.output?.selectedOption?.guarantee === "string"
    ? source.output.selectedOption.guarantee : picked.guarantee;
  const guarantees = Array.isArray(source.guarantees) ? source.guarantees : Array.isArray(picked.guarantees)
    ? picked.guarantees : text(legacyGuarantee) ? [{ id: "guarantee-1", title: legacyGuarantee, duration: "", description: "" }] : [];
  return {
    structureType: source.structureType ?? "single",
    mainOffers, bonuses, guarantees, priceText,
    pricing: { normalPrice: 0, discountType: "percentage" as const, discountValue: 0,
      urgencyNote: text(picked.urgency), ctaText: text(picked.cta), ...source.pricing, finalPrice: finalPrice ?? 0 },
    tierPackages: source.tierPackages ?? [],
    orderBump: source.orderBump ?? { id: "bump-1", name: "", description: "", price: 0 },
    upsells: source.upsells ?? [],
  };
}

function candidate(id: string, value: Record<string, unknown>, input: Record<string, unknown> = {}) {
  return { input, options: Object.values(value).some(v => Array.isArray(v) ? v.length : v) ? [{ id, ...value }] : [] };
}

export function createExpressWorkflow(idea: any, generated: any, preferredPrice: string) {
  const price = text(idea.priceRange) || text(preferredPrice);
  const productName = text(idea.title);
  const niche = text(idea.topic);
  const audience = text(idea.targetMarket);
  const benefit = text(idea.mainPromise);
  const usp = text(generated?.usp);
  const bonuses = strings(generated?.bonuses);
  const guarantee = text(generated?.guarantee);
  const angles = Array.isArray(generated?.angles) ? generated.angles.filter((x: any) => x && text(x.name ?? x.title))
    .map((x: any) => ({ ...x, title: text(x.title ?? x.name), strategy: text(x.strategy ?? x.visualStrategy) })) : [];
  const hooks = strings(generated?.copywriting?.hooks);
  const headlines = strings(generated?.copywriting?.headlines);
  const adCopies = strings(generated?.copywriting?.primaryTexts);
  const ctas = strings(generated?.copywriting?.ctas);
  const initialProductData = { productStatus: "no_product" as const, productName, productFormat: text(idea.format),
    productTopic: niche, targetMarket: audience, mainBenefit: benefit, price, productIdeaReasoning: text(idea.reasoning) };
  const offerDraft = readOfferDraft({ initialProductData, offerData: { priceText: price,
    selectedOption: { main_offer: productName, description: benefit, bonuses, guarantee, cta: ctas[0] } } });
  return {
    initialSetupCompleted: true, productStatus: "no_product" as const, initialProductData,
    nicheData: candidate("express-niche", { name: niche, summary: benefit }, { interest: niche, niche }),
    audienceData: candidate("express-audience", { persona_name: audience }, { audienceGoal: audience, targetAudience: audience }),
    painPointData: candidate("express-problem", { profitable_problem: text(idea.audiencePainPoint),
      top_pain_points: strings(idea.audiencePainPoint) }),
    validationData: candidate("express-validation", {}),
    positioningData: candidate("express-position", { USP: usp }),
    offerData: { draft: offerDraft, input: { offerName: productName, price }, expressDraft: true },
    marketingAngles: candidate("express-angles", { angle_set_title: angles.length ? productName : "", angles }),
    copyDirection: candidate("express-copy", { name: adCopies.length ? productName : "", hooks, headlines, adCopies, ctas }),
    adsGeneratedAngles: angles,
    adsInputState: { headlines, adCopies, ctas },
  };
}

// Adapt old Express records for review. Retain the legacy source fields.
export function adaptLegacyExpress(project: any) {
  const { initialProductData: initial, offerData } = project;
  if (project.productStatus !== "no_product" || !initial?.productTopic ||
      !offerData?.output?.selectedOption || offerData.draft || offerData.selectedOption) return project;
  const adapted = createExpressWorkflow({
    title: initial.productName, topic: initial.productTopic, targetMarket: initial.targetMarket,
    mainPromise: initial.mainBenefit, priceRange: initial.price, audiencePainPoint: initial.audiencePainPoint,
  }, {}, "");
  return { ...project, ...Object.fromEntries(
    ["nicheData", "audienceData", "painPointData", "positioningData", "marketingAngles", "copyDirection"].map(key => {
      const current = project[key] ?? {};
      return [key, current.selectedOption || current.options?.length ? current : { ...current, ...adapted[key],
        input: { ...current.input, ...adapted[key].input } }];
    })
  ), offerData: { ...offerData, draft: readOfferDraft(project), expressDraft: true } };
}

export function readBrandDraft(project: any) {
  const saved = project?.brandFoundationData?.draft ?? project?.brandFoundationData ?? {};
  return {
    brandName: text(saved.brandName) || text(saved.selectedOption?.brand_name) || text(project?.initialProductData?.brandName) || text(saved.input?.brandName),
    brandPersonality: strings(saved.brandPersonality),
    communicationStyle: strings(saved.communicationStyle),
    visualDirection: text(saved.visualDirection),
    colors: { primary: text(saved.colors?.primary), secondary: text(saved.colors?.secondary), accent: text(saved.colors?.accent) },
    brandFeel: text(saved.brandFeel),
    companyName: text(saved.companyName),
    collaborations: text(saved.collaborations),
    advertiserFigure: text(saved.advertiserFigure),
  };
}

export function brandStrategyContext(project: any) {
  const result: Record<string, unknown> = {
    product: project?.initialProductData ?? {},
  };
  for (const key of ["nicheData", "audienceData", "painPointData", "validationData", "positioningData", "offerData", "marketingAngles", "copyDirection"]) {
    const step = project?.[key];
    const selected = step?.selectedOption ?? step?.selectedPersona ?? step?.selectedOffer ?? step?.selectedPromise ?? step?.selectedAngles ?? step?.selectedCopy;
    if (selected) result[key] = { status: "selected", value: selected };
    else if (step?.expressDraft || step?.options?.[0]?.id?.startsWith?.("express-")) {
      result[key] = { status: "draft_not_approved", value: step.draft ?? step.options?.[0] };
    } else if (step?.input) result[key] = { status: "input_not_approved", value: step.input };
  }
  return result;
}

export function mergeBrandRecommendation(form: ReturnType<typeof readBrandDraft>, recommendation: any) {
  const data = readBrandDraft({ brandFoundationData: recommendation });
  const color = (key: keyof typeof form.colors) =>
    form.colors[key] || (/^#[0-9a-f]{6}$/i.test(data.colors[key]) ? data.colors[key] : "");
  return {
    brandName: form.brandName || data.brandName,
    brandPersonality: form.brandPersonality.length ? form.brandPersonality : data.brandPersonality,
    communicationStyle: form.communicationStyle.length ? form.communicationStyle : data.communicationStyle,
    visualDirection: form.visualDirection || data.visualDirection,
    colors: { primary: color("primary"), secondary: color("secondary"), accent: color("accent") },
    brandFeel: form.brandFeel || data.brandFeel, companyName: form.companyName || data.companyName,
    collaborations: form.collaborations || data.collaborations, advertiserFigure: form.advertiserFigure || data.advertiserFigure,
  };
}

export function mergeWorkflowStep(step: any, incoming: any, approve: boolean) {
  const merged = { ...step, ...incoming };
  if (!approve) {
    for (const key of ["selectedOption", "selectedPersona", "selectedOffer", "selectedPromise"]) {
      if (Object.hasOwn(step ?? {}, key)) merged[key] = step[key];
      else delete merged[key];
    }
  } else if (incoming.selectedOption) {
    for (const key of ["selectedPersona", "selectedOffer", "selectedPromise"]) {
      if (Object.hasOwn(step ?? {}, key)) merged[key] = incoming.selectedOption;
    }
    // A regenerated candidate may have the same ID as the previous selection.
    merged.selectedOption = incoming.selectedOption;
  }
  return merged;
}

export function approvedWorkflowValue(stepKey: string, step: any) {
  if (!step) return null;
  if (stepKey === "brandFoundationData") {
    return readApprovedBrand({ brandFoundationData: step });
  }
  return step.selectedOption ?? step.selectedPersona ?? step.selectedOffer ?? step.selectedPromise ?? null;
}

export const BRAND_PERSONALITIES = ["Calm", "Friendly", "Premium", "Practical", "Modern", "Bold", "Minimal", "Professional"];
export const BRAND_COMMUNICATION = ["Soft Selling", "Direct Response", "Empathetic", "Educational", "Casual", "Corporate", "Emotional"];
export const BRAND_VISUALS = ["Minimal SaaS", "Warm Human", "Modern Tech", "Clean Corporate", "Luxury Minimal", "UGC Social"];
const brandColorKeys = ["primary", "secondary", "accent"] as const;
const hex = /^#[0-9a-f]{6}$/i;
const brandReviewFields = ["recommendedBrandDirection", "recommendedVisualStyle", "recommendedColorPsychology",
  "recommendedCtaStyle", "brandConsistencyWarning"] as const;

export function readApprovedBrand(project: any): ReturnType<typeof readBrandDraft> | null {
  const data = project?.brandFoundationData;
  const selected = data?.selectedOption;
  if (!text(data?.brandName) && !text(selected?.brand_name ?? selected?.brandName)) return null;
  return readBrandDraft({ brandFoundationData: text(data?.brandName) ? { ...data, draft: null } : {
    brandName: selected.brand_name ?? selected.brandName, visualDirection: selected.visual_style,
    communicationStyle: selected.tone, colors: selected.colors ?? (Array.isArray(selected.color_palette)
      ? Object.fromEntries(["primary", "secondary", "accent"].map((key, index) => [key, selected.color_palette[index]])) : undefined),
    brandFeel: selected.design_mood,
  } });
}

export function validateBrandSuggestion(value: any) {
  return validateBrandPayload(value, ["brandName", "visualDirection", "brandFeel"], true);
}

export function validateBrandReview(value: any) {
  return validateBrandPayload(value, brandReviewFields, false);
}

function validateBrandPayload(value: any, fields: readonly string[], identity: boolean) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Respons branding harus berupa objek.");
  const output: Record<string, any> = {};
  for (const key of fields) {
    if (!Object.hasOwn(value, key)) continue;
    if (typeof value[key] !== "string" || value[key].length > 4000) throw new Error("Field branding tidak valid: " + key);
    if (text(value[key])) output[key] = text(value[key]);
  }
  if (identity && output.visualDirection && !BRAND_VISUALS.includes(output.visualDirection)) throw new Error("Arah visual tidak valid.");
  if (identity) for (const [key, allowed] of [["brandPersonality", BRAND_PERSONALITIES], ["communicationStyle", BRAND_COMMUNICATION]] as const) {
    if (!Object.hasOwn(value, key)) continue;
    if (!Array.isArray(value[key]) || value[key].length > 3 || value[key].some((item: unknown) => typeof item !== "string" || !allowed.includes(item))) {
      throw new Error("Pilihan branding tidak valid: " + key);
    }
    if (value[key].length) output[key] = [...new Set(value[key])];
  }
  const colorKey = identity ? "colors" : "suggestedColors";
  if (Object.hasOwn(value, colorKey)) {
    const colors = value[colorKey];
    if (!colors || typeof colors !== "object" || Array.isArray(colors)) throw new Error("Palet warna tidak valid.");
    const result: Record<string, string> = {};
    for (const key of brandColorKeys) {
      if (!Object.hasOwn(colors, key)) continue;
      if (typeof colors[key] !== "string" || !hex.test(colors[key])) throw new Error("Warna harus HEX #RRGGBB.");
      result[key] = colors[key];
    }
    if (Object.keys(result).length) output[colorKey] = result;
  }
  if (!Object.keys(output).length) throw new Error("Respons AI tidak berisi rekomendasi branding yang valid.");
  return output;
}

export function brandContextFingerprint(identity: ReturnType<typeof readBrandDraft>, strategy: Record<string, unknown>) {
  const source = JSON.stringify({ identity, strategy }, (_key, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : value);
  let fingerprint = 0xcbf29ce484222325n;
  for (let i = 0; i < source.length; i++) fingerprint = BigInt.asUintN(64, (fingerprint ^ BigInt(source.charCodeAt(i))) * 0x100000001b3n);
  return "v1:" + fingerprint.toString(16);
}

export function applyBrandReviewColors(identity: ReturnType<typeof readBrandDraft>, strategy: Record<string, unknown>,
  review: { analysis: Record<string, any>; fingerprint?: string }) {
  if (review.fingerprint !== brandContextFingerprint(identity, strategy)) throw new Error("Analisis perlu diperbarui.");
  const colors = validateBrandReview(review.analysis).suggestedColors;
  if (!colors) throw new Error("Analisis tidak memiliki rekomendasi warna.");
  return { ...identity, colors: { ...identity.colors, ...colors } };
}

export function readBrandReview(project: any) {
  const data = project?.brandFoundationData;
  const source = data?.draft ?? data;
  try {
    const current = source?.aiReview ?? (source?.aiAnalysis ? { analysis: source.aiAnalysis } : null);
    return current ? { fingerprint: text(current.fingerprint), analysis: validateBrandReview(current.analysis) } : null;
  } catch { return null; }
}

export function selectBrandPreview(current: Record<string, unknown>, suggestions: Record<string, string>,
  replacements: Record<string, boolean>) {
  return Object.fromEntries(Object.entries(suggestions)
    .filter(([key, value]) => value.trim() && (!current[key] || replacements[key])));
}
