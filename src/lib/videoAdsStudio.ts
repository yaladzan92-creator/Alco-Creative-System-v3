import { contextFingerprint, offerCampaignContext, readApprovedBrand, readOffer, toScalarString } from "./workflowData.ts";
import { productionAdsOfferContext } from "./productionReport.ts";

export type VideoProductionMode = "human_led" | "product_led" | "motion_led" | "story_led";
export type NonUgcProductionMode = Exclude<VideoProductionMode, "human_led">;

export type CreativeStrategyId =
  | "problem_solution"
  | "product_proof"
  | "education"
  | "benefit_comparison"
  | "transformation"
  | "objection_handling"
  | "direct_offer"
  | "social_proof";

export type VideoProductionStatus =
  | "not_generated"
  | "script_generated"
  | "prompt_generated"
  | "video_rendered";

export type NonUgcAudioMode = "voiceover_id" | "music_sfx_only";

export const GOOGLE_FLOW_URL = "https://labs.google/fx/tools/flow";

export interface VideoProductionModeMeta {
  id: VideoProductionMode;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  bestFor: string;
  talentRequirement: "required" | "optional";
}

export const VIDEO_PRODUCTION_MODES: Record<VideoProductionMode, VideoProductionModeMeta> = {
  human_led: {
    id: "human_led",
    label: "Human Led (UGC & Presenter)",
    shortLabel: "Human Led",
    badge: "UGC Baseline",
    description: "Kreator atau presenter berbicara langsung ke kamera dengan konsistensi wajah, outfit, dan 3 scene Google Flow.",
    bestFor: "Testimoni autentik, problem-agitation personal, kepercayaan lewat figur manusia.",
    talentRequirement: "required",
  },
  product_led: {
    id: "product_led",
    label: "Product Led (Demo & Preview Produk)",
    shortLabel: "Product Led",
    badge: "Tanpa/Opsional Talent",
    description: "Menonjolkan isi nyata produk digital: cover, halaman ebook/workbook, template, dashboard, dan alur penggunaan.",
    bestFor: "Ebook, template, software, SOP, dan produk yang paling meyakinkan saat wujud nyatanya diperlihatkan.",
    talentRequirement: "optional",
  },
  motion_led: {
    id: "motion_led",
    label: "Motion Led (Motion Graphic & Tipografi)",
    shortLabel: "Motion Led",
    badge: "Visual & Tipografi",
    description: "Infografis gerak, kinetic typography, perbandingan manfaat, dan visualisasi mekanisme solusi tanpa perlu syuting orang.",
    bestFor: "Edukasi cepat, perbandingan before-after, penawaran terstruktur, dan mekanisme produk.",
    talentRequirement: "optional",
  },
  story_led: {
    id: "story_led",
    label: "Story Led (Visual Storytelling)",
    shortLabel: "Story Led",
    badge: "Narasi Sinematik",
    description: "Cerita visual situasi pelanggan, konflik nyata, titik balik solusi, hingga transformasi hasil tanpa monologue UGC kaku.",
    bestFor: "Niche emosional, situasi kerja/keluarga nyata, aspirasi transformasi bertahap.",
    talentRequirement: "optional",
  },
};

export const VIDEO_PRODUCTION_MODE_ORDER: VideoProductionMode[] = [
  "human_led",
  "product_led",
  "motion_led",
  "story_led",
];

export interface CreativeStrategyMeta {
  id: CreativeStrategyId;
  label: string;
  description: string;
}

export const CREATIVE_STRATEGIES: Record<CreativeStrategyId, CreativeStrategyMeta> = {
  problem_solution: {
    id: "problem_solution",
    label: "Problem-Solution",
    description: "Membuka dengan friksi utama audiens lalu menghadirkan mekanisme solusi produk secara langsung.",
  },
  product_proof: {
    id: "product_proof",
    label: "Product Proof",
    description: "Membuktikan nilai produk lewat pratinjau struktur, halaman, fitur, atau aset nyata yang siap dipakai.",
  },
  education: {
    id: "education",
    label: "Education",
    description: "Memberikan insight singkat atau kesalahan umum yang mengarahkan audiens memahami pentingnya produk.",
  },
  benefit_comparison: {
    id: "benefit_comparison",
    label: "Benefit Comparison",
    description: "Membandingkan cara lama yang lambat/berantakan dengan alur baru setelah memakai produk.",
  },
  transformation: {
    id: "transformation",
    label: "Transformation",
    description: "Menyoroti perubahan situasi sebelum dan sesudah menggunakan sistem atau panduan produk.",
  },
  objection_handling: {
    id: "objection_handling",
    label: "Objection Handling",
    description: "Menjawab keraguan terbesar calon pembeli secara spesifik dan realistis sebelum CTA.",
  },
  direct_offer: {
    id: "direct_offer",
    label: "Direct Offer",
    description: "Langsung menyoroti penawaran utama, nilai paket, dan ajakan bertindak yang jelas.",
  },
  social_proof: {
    id: "social_proof",
    label: "Social Proof",
    description: "Hanya digunakan bila proyek memiliki bukti validasi/testimoni nyata terverifikasi.",
  },
};

export const CREATIVE_STRATEGY_ORDER: CreativeStrategyId[] = [
  "problem_solution",
  "product_proof",
  "education",
  "benefit_comparison",
  "transformation",
  "objection_handling",
  "direct_offer",
  "social_proof",
];

export interface VideoProductAssetItem {
  id: string;
  label: string;
  kind: "cover" | "screenshot" | "page_preview" | "mockup";
  imageDataUrl: string;
  notes?: string;
}

export interface NonUgcModeConfig {
  creativeStrategy: CreativeStrategyId;
  messageFocus: string;
  marketingAngle: string;
  hookIdea: string;
  communicationGoal: string;
  ctaText: string;
  productTitle: string;
  visualStyle: string;
  cameraDirection: string;
  pacing: string;
  audioMode: NonUgcAudioMode;
  musicVibe: string;
  talentPresence: "none" | "hands_only" | "optional_character";
  talentDescription: string;
  scene1Note: string;
  scene2Note: string;
  scene3Note: string;
  productAssets: VideoProductAssetItem[];
}

export type NonUgcSceneKey = "scene1" | "scene2" | "scene3";

export interface NonUgcSceneOutput {
  sceneKey: NonUgcSceneKey;
  title: string;
  objective: "Hook" | "Solution" | "CTA";
  durationSeconds: 8;
  time: "8s duration";
  visualDescription: string;
  cameraDirection: string;
  imagePrompt: string;
  googleFlowPrompt: string;
  spokenScript: string;
  audioDirection: string;
  musicDirection?: string;
  sfxDirection?: string;
  overlayText: string;
  subtitleText: string;
  editingNotes: string;
  assetChecklist: string[];
}

export interface NonUgcProductionPack {
  mode: NonUgcProductionMode;
  creativeStrategy: CreativeStrategyId;
  aspectRatio: "9:16";
  totalDurationSeconds: 24;
  sceneCount: 3;
  productTitle: string;
  audioMode: NonUgcAudioMode;
  musicVibe: string;
  summary: {
    messageFocus: string;
    marketingAngle: string;
    hookIdea: string;
    communicationGoal: string;
    ctaText: string;
    assetRequirements: string[];
    editingGuidance: string;
  };
  script: {
    scene1: NonUgcSceneOutput;
    scene2: NonUgcSceneOutput;
    scene3: NonUgcSceneOutput;
  };
  googleFlowPrompts: {
    scene1Prompt: string;
    scene2Prompt: string;
    scene3Prompt: string;
  };
  generatedAt: string;
}

export interface VideoRenderMetadataItem {
  outputFingerprint: string;
  confirmedAt: string;
  reviewedAt?: string;
}

export interface VideoRecommendationOutput {
  recommendedMode: VideoProductionMode;
  modeRationale: string;
  alternativeModes: Array<{ mode: VideoProductionMode; reason: string }>;
  creativeStrategy: CreativeStrategyId;
  strategicConfig: {
    messageFocus: string;
    marketingAngle: string;
    hook: string;
    communicationGoal: string;
    cta: string;
  };
  talentConfig: {
    talentNeeded: boolean;
    roleLabel: string;
    gender: "female" | "male" | "none";
    ageRange: "20-25" | "26-35" | "36-45" | "auto" | "none";
    targetDemographic: string;
    characterStyleNote: string;
  };
  productionConfig: {
    visualStyle: string;
    cameraDirection: string;
    pacing: string;
    audioStyle: NonUgcAudioMode;
    musicVibe: string;
    voiceoverNeeded: boolean;
    assetNeeded: boolean;
    assetChecklist: string[];
    sceneFocus: {
      scene1: string;
      scene2: string;
      scene3: string;
    };
  };
  warnings: string[];
}

export interface VideoRecommendationRecord {
  strategyFingerprint: string;
  generatedAt: string;
  recommendation: VideoRecommendationOutput;
}

export interface VideoAssetAvailability {
  hasProductCover: boolean;
  hasUploadedProductAssets: boolean;
  uploadedAssetCount: number;
  hasConfirmedApfAssets: boolean;
  confirmedApfItems: Array<{ title: string; role: string; productSummary?: string }>;
  missingAssetNotes: string[];
}

export interface VideoStrategySnapshot {
  projectId: string;
  niche: string;
  productName: string;
  productFormat: string;
  productCategory: string;
  audience: string;
  painPoint: string;
  validation: string;
  hasVerifiedSocialProof: boolean;
  positioning: string;
  offerStatus: "approved" | "draft_not_approved" | "none" | "strategy_only";
  offerTitle: string;
  offerPromise: string;
  offerPrice: string;
  offerCtaDefault: string;
  marketingAngle: string;
  copyDirection: string;
  brandName: string;
  brandVisualDirection: string;
  brandCommunicationStyle: string[];
  assetAvailability: VideoAssetAvailability;
}

function readStepLabel(stepData: any): string {
  if (!stepData) return "";
  if (typeof stepData === "string") return stepData.trim();
  if (stepData.selectedOption) {
    if (typeof stepData.selectedOption === "string") return stepData.selectedOption.trim();
    const opt = stepData.selectedOption;
    if (opt.main_offer) {
      const mo = typeof opt.main_offer === "object" && opt.main_offer !== null
        ? opt.main_offer.main_offer || JSON.stringify(opt.main_offer)
        : opt.main_offer;
      return `${opt.type || "Offer"}: ${mo}`.trim();
    }
    return toScalarString(
      opt.name || opt.niche_name || opt.persona_name || opt.angle || opt.title || opt.positioning_statement || opt.summary,
      ""
    ).trim() || JSON.stringify(opt);
  }
  if (stepData.optimized_text) return String(stepData.optimized_text).trim();
  if (stepData.output) return typeof stepData.output === "string" ? stepData.output.trim() : JSON.stringify(stepData.output);
  if (stepData.input) return typeof stepData.input === "string" ? stepData.input.trim() : JSON.stringify(stepData.input);
  return "";
}

export function isVideoProductionMode(value: unknown): value is VideoProductionMode {
  return value === "human_led" || value === "product_led" || value === "motion_led" || value === "story_led";
}

export function isNonUgcProductionMode(value: unknown): value is NonUgcProductionMode {
  return value === "product_led" || value === "motion_led" || value === "story_led";
}

export function isCreativeStrategyId(value: unknown): value is CreativeStrategyId {
  return typeof value === "string" && CREATIVE_STRATEGY_ORDER.includes(value as CreativeStrategyId);
}

export function openGoogleFlowExternal(): boolean {
  if (typeof window === "undefined" || typeof window.open !== "function") return false;
  window.open(GOOGLE_FLOW_URL, "_blank", "noopener,noreferrer");
  return true;
}

export function inspectVideoAssetAvailability(project: any, adsInputState?: any): VideoAssetAvailability {
  const ads = adsInputState ?? project?.adsInputState ?? {};
  const hasProductCover = typeof ads?.ugcProductCoverImage === "string" && ads.ugcProductCoverImage.trim().length > 0;
  const nonUgcConfigs = ads?.nonUgcConfigs && typeof ads.nonUgcConfigs === "object" ? ads.nonUgcConfigs : {};
  const uploadedAssets: VideoProductAssetItem[] = [
    ...(Array.isArray(ads?.videoProductAssets) ? ads.videoProductAssets : []),
    ...(["product_led", "motion_led", "story_led"] as const).flatMap((mode) =>
      Array.isArray(nonUgcConfigs?.[mode]?.productAssets) ? nonUgcConfigs[mode].productAssets : []
    ),
  ].filter((item) => item && typeof item.imageDataUrl === "string" && item.imageDataUrl.trim().length > 0);

  const uniqueAssetsCount = new Set(uploadedAssets.map((a) => `${a.label}::${a.imageDataUrl.slice(0, 64)}`)).size;

  const prodCtx = productionAdsOfferContext(project);
  const confirmedApfItems: Array<{ title: string; role: string; productSummary?: string }> = [];
  const prodData = prodCtx && "production" in prodCtx ? (prodCtx as any).production : null;
  if (prodCtx?.status === "approved" && prodData?.status === "confirmed_packages" && Array.isArray(prodData.packages)) {
    for (const pkg of prodData.packages) {
      for (const item of Array.isArray(pkg?.items) ? pkg.items : []) {
        confirmedApfItems.push({
          title: toScalarString(item?.title, "Item Produk"),
          role: toScalarString(item?.role, "main"),
          productSummary: typeof item?.productSummary === "string" ? item.productSummary : undefined,
        });
      }
    }
  }

  const hasConfirmedApfAssets = confirmedApfItems.length > 0;
  const hasUploadedProductAssets = hasProductCover || uniqueAssetsCount > 0;

  const missingAssetNotes: string[] = [];
  if (!hasProductCover && uniqueAssetsCount === 0) {
    missingAssetNotes.push("Belum ada cover produk atau screenshot/mockup produk yang diunggah.");
  }
  if (!hasConfirmedApfAssets) {
    missingAssetNotes.push("Belum ada konfirmasi hasil produksi APF untuk offer aktif (hanya gunakan aset/klaim yang benar-benar tersedia).");
  }

  return {
    hasProductCover,
    hasUploadedProductAssets,
    uploadedAssetCount: uniqueAssetsCount + (hasProductCover ? 1 : 0),
    hasConfirmedApfAssets,
    confirmedApfItems,
    missingAssetNotes,
  };
}

export function extractVideoStrategySnapshot(project: any, adsInputState?: any): VideoStrategySnapshot {
  const sbc = project?.sharedBusinessContext || {};
  const initial = project?.initialProductData || {};
  const approvedOffer = readOffer(project);
  const offerCtx = offerCampaignContext(project);
  const prodCtx = productionAdsOfferContext(project);
  const approvedBrand = readApprovedBrand(project);

  const validationStep = project?.validationData;
  const validationText = readStepLabel(validationStep);
  const proofPoints = validationStep?.selectedOption?.proof_points || validationStep?.output?.proof_points;
  const hasVerifiedSocialProof = Boolean(
    (Array.isArray(proofPoints) && proofPoints.length > 0) ||
      (typeof proofPoints === "string" && proofPoints.trim().length > 0)
  );

  const offerTitle =
    approvedOffer?.mainOffer ||
    approvedOffer?.title ||
    offerCtx?.offer?.mainOffer ||
    offerCtx?.offer?.title ||
    initial?.productName ||
    project?.name ||
    "Produk Digital";

  const offerStatus: VideoStrategySnapshot["offerStatus"] =
    offerCtx?.status === "approved"
      ? "approved"
      : prodCtx?.status === "strategy_only"
      ? "strategy_only"
      : offerCtx?.status === "draft_not_approved"
      ? "draft_not_approved"
      : "none";

  const copyCta =
    project?.copyDirection?.selectedOption?.ctas?.[0] ||
    project?.copyDirection?.output?.ctas?.[0] ||
    (adsInputState?.ctas?.[0]) ||
    (offerStatus === "approved" ? `Dapatkan ${offerTitle} Sekarang` : "Pelajari Solusi Ini Sekarang");

  return {
    projectId: String(project?.id || project?.uid || ""),
    niche:
      readStepLabel(project?.nicheData) ||
      toScalarString(sbc?.niche || initial?.productTopic, "") ||
      "Belum ditentukan",
    productName: offerTitle,
    productFormat: toScalarString(initial?.productFormat || approvedOffer?.format || (approvedOffer as any)?.productType, "Produk Digital"),
    productCategory: toScalarString(initial?.productCategory || sbc?.product?.category, "Digital"),
    audience:
      readStepLabel(project?.audienceData) ||
      toScalarString(sbc?.targetAudience || initial?.targetMarket, "") ||
      "Belum ditentukan",
    painPoint:
      readStepLabel(project?.painPointData) ||
      toScalarString(sbc?.primaryPainPoint || initial?.audiencePainPoint, "") ||
      "Belum ditentukan",
    validation: validationText || "Belum ada ringkasan validasi",
    hasVerifiedSocialProof,
    positioning:
      readStepLabel(project?.positioningData) ||
      toScalarString(sbc?.uniqueSellingProposition, "") ||
      "Belum ditentukan",
    offerStatus,
    offerTitle,
    offerPromise: approvedOffer?.promise || toScalarString(initial?.mainPromise, ""),
    offerPrice: approvedOffer?.priceText || "",
    offerCtaDefault: toScalarString(copyCta, "Pelajari Selengkapnya"),
    marketingAngle:
      readStepLabel(project?.marketingAngles) ||
      toScalarString(sbc?.primaryMarketingAngle, "") ||
      "Belum ditentukan",
    copyDirection:
      readStepLabel(project?.copyDirection) ||
      toScalarString(sbc?.campaign?.copyDirection, "") ||
      "Belum ditentukan",
    brandName: approvedBrand?.brandName || toScalarString(initial?.brandName, ""),
    brandVisualDirection: approvedBrand?.visualDirection || "",
    brandCommunicationStyle: approvedBrand?.communicationStyle || [],
    assetAvailability: inspectVideoAssetAvailability(project, adsInputState),
  };
}

export function buildVideoStrategyFingerprint(project: any): string {
  const approvedBrand = readApprovedBrand(project);
  const prodCtx = productionAdsOfferContext(project);
  return contextFingerprint({
    nicheData: project?.nicheData ?? null,
    audienceData: project?.audienceData ?? null,
    painPointData: project?.painPointData ?? null,
    validationData: project?.validationData ?? null,
    positioningData: project?.positioningData ?? null,
    offerContext: offerCampaignContext(project),
    productionContext: prodCtx,
    marketingAngles: project?.marketingAngles ?? null,
    copyDirection: project?.copyDirection ?? null,
    approvedBrand,
    initialProductData: project?.initialProductData ?? null,
    productStatus: project?.productStatus ?? null,
  });
}

export function isRecommendationStale(
  record: VideoRecommendationRecord | null | undefined,
  currentFingerprint: string
): boolean {
  if (!record || !record.strategyFingerprint) return false;
  return record.strategyFingerprint !== currentFingerprint;
}

export function createDefaultNonUgcConfig(
  mode: NonUgcProductionMode,
  snapshot?: VideoStrategySnapshot
): NonUgcModeConfig {
  const productTitle = snapshot?.productName || "Produk Digital";
  const ctaText = snapshot?.offerCtaDefault || "Dapatkan Akses Sekarang";
  const marketingAngle = snapshot?.marketingAngle && snapshot.marketingAngle !== "Belum ditentukan"
    ? snapshot.marketingAngle
    : `Mengatasi ${snapshot?.painPoint || "masalah utama audiens"} dengan ${productTitle}`;

  if (mode === "product_led") {
    return {
      creativeStrategy: "product_proof",
      messageFocus: `Menunjukkan wujud nyata dan alur praktis ${productTitle}`,
      marketingAngle,
      hookIdea: `Berhenti menebak-nebak—lihat langsung isi ${productTitle} yang siap dipakai`,
      communicationGoal: "Membangun keyakinan pembeli lewat transparansi isi & struktur produk nyata",
      ctaText,
      productTitle,
      visualStyle: "Clean modern digital product showcase, natural desk/device mockup, crisp lighting",
      cameraDirection: "Slow macro push-in, top-down mockup pan, clean screen detail angle",
      pacing: "Terstruktur dan tenang (1 scene = 1 fokus poin produk)",
      audioMode: "voiceover_id",
      musicVibe: "Minimal modern electronic ambient, clean & trustworthy",
      talentPresence: "none",
      talentDescription: "",
      scene1Note: "",
      scene2Note: "",
      scene3Note: "",
      productAssets: [],
    };
  }

  if (mode === "motion_led") {
    return {
      creativeStrategy: "benefit_comparison",
      messageFocus: `Memvisualisasikan mekanisme dan perbandingan manfaat ${productTitle}`,
      marketingAngle,
      hookIdea: `Kenapa cara lama sering gagal vs sistem terstruktur ${productTitle}`,
      communicationGoal: "Menjelaskan alur solusi dengan cepat dan jelas lewat visual gerak & teks ringkas",
      ctaText,
      productTitle,
      visualStyle: "Clean kinetic editorial motion, high-contrast cards, minimalist geometric depth",
      cameraDirection: "Smooth digital slide transitions, subtle 2.5D parallax depth",
      pacing: "Cepat, ritmis, dan tajam per poin (high retention)",
      audioMode: "music_sfx_only",
      musicVibe: "Crisp modern upbeat corporate-tech beat dengan subtle UI whoosh & click SFX",
      talentPresence: "none",
      talentDescription: "",
      scene1Note: "",
      scene2Note: "",
      scene3Note: "",
      productAssets: [],
    };
  }

  return {
    creativeStrategy: "transformation",
    messageFocus: `Perjalanan emosional audiens dari kendala nyata menuju hasil lewat ${productTitle}`,
    marketingAngle,
    hookIdea: "Momen jenuh saat usaha terasa jalan di tempat hingga menemukan sistem kerja yang rapi",
    communicationGoal: "Menumbuhkan empati dan keyakinan transformasi tanpa terasa berjualan agresif",
    ctaText,
    productTitle,
    visualStyle: "Warm cinematic storytelling, natural indoor lighting, authentic daily workspace atmosphere",
    cameraDirection: "Gentle handheld follow, atmospheric medium shot, hopeful warm close-up",
    pacing: "Naratif emosional dengan ritme bertahap dari friksi ke lega",
    audioMode: "voiceover_id",
    musicVibe: "Warm acoustic / soft piano progression rising into hopeful resolution",
    talentPresence: "optional_character",
    talentDescription: "",
    scene1Note: "",
    scene2Note: "",
    scene3Note: "",
    productAssets: [],
  };
}

export function normalizeNonUgcConfigs(
  savedConfigs: any,
  snapshot?: VideoStrategySnapshot
): Record<NonUgcProductionMode, NonUgcModeConfig> {
  const modes: NonUgcProductionMode[] = ["product_led", "motion_led", "story_led"];
  const result = {} as Record<NonUgcProductionMode, NonUgcModeConfig>;
  for (const mode of modes) {
    const def = createDefaultNonUgcConfig(mode, snapshot);
    const raw = savedConfigs && typeof savedConfigs === "object" ? savedConfigs[mode] : null;
    if (!raw || typeof raw !== "object") {
      result[mode] = def;
      continue;
    }
    result[mode] = {
      ...def,
      ...raw,
      creativeStrategy: isCreativeStrategyId(raw.creativeStrategy) ? raw.creativeStrategy : def.creativeStrategy,
      audioMode: raw.audioMode === "music_sfx_only" || raw.audioMode === "voiceover_id" ? raw.audioMode : def.audioMode,
      talentPresence:
        raw.talentPresence === "none" || raw.talentPresence === "hands_only" || raw.talentPresence === "optional_character"
          ? raw.talentPresence
          : def.talentPresence,
      productAssets: Array.isArray(raw.productAssets) ? raw.productAssets : [],
    };
  }
  return result;
}

export function buildVideoRecommendationPrompt(snapshot: VideoStrategySnapshot): {
  prompt: string;
  systemInstruction: string;
} {
  const systemInstruction = `You are a Principal Digital Product Video Advertising Strategist for Indonesian Meta Ads (Reels/TikTok/Feed 9:16).
Analyze the provided ACTUAL project strategy and asset availability, then recommend the SINGLE BEST production mode, creative strategy, talent decision, and production configuration.

AVAILABLE PRODUCTION MODES:
1. "human_led": Creator/presenter speaking directly to camera (UGC). Best when trust depends on relatable human personality, personal reaction, or conversational persuasion.
2. "product_led": Focus on the digital product itself (ebook cover, pages, templates, workbook sheets, dashboard/UI, physical/digital mockup). Talent is optional. Best when showing concrete deliverables removes skepticism.
3. "motion_led": Kinetic typography, infographic motion, before-after benefit comparison, mechanism diagram. Talent optional/none. Best for clear structured benefits, frameworks, or step-by-step education.
4. "story_led": Visual storytelling of customer friction -> turning point -> transformation. Natural scene acting/narration instead of direct-to-camera UGC monologue.

AVAILABLE CREATIVE STRATEGIES:
"problem_solution", "product_proof", "education", "benefit_comparison", "transformation", "objection_handling", "direct_offer", "social_proof"

CRITICAL HONESTY & ALIGNMENT RULES:
1. NEVER use a generic default female 20-25 beauty/lifestyle persona. Determine talentNeed, gender ("female" | "male" | "none"), ageRange ("20-25" | "26-35" | "36-45" | "auto" | "none"), and targetDemographic strictly from the actual target audience and niche!
2. If recommendedMode is "product_led" or "motion_led" and no human presenter is needed, set talentNeeded: false, gender: "none", ageRange: "none".
3. Do NOT fabricate customer testimonials, fake earnings claims, or fake performance metrics.
4. Do NOT choose "social_proof" unless verified proof exists in validationData ("hasVerifiedSocialProof": true).
5. Respect offer status: if offerStatus is "draft_not_approved" or "none", do NOT invent prices, bonuses, or claim confirmed APF assets exist unless assetAvailability.hasConfirmedApfAssets is true. Add an explicit warning in "warnings" if assets or approved offer are missing.
6. Strategi komunikasi: gunakan tujuan komunikasi ('communicationGoal') untuk menentukan pendekatan awareness, consideration, atau conversion tanpa menambah field funnel baru, dan sarankan SATU identitas musik yang konsisten untuk seluruh video 24 detik.
7. All explanatory text, rationales, hooks, CTAs, and scene focuses MUST be written in clear Bahasa Indonesia.

Return ONLY valid JSON matching this EXACT schema:
{
  "recommendedMode": "human_led | product_led | motion_led | story_led",
  "modeRationale": "Alasan strategis kenapa mode ini paling tepat untuk produk & audiens ini (Bahasa Indonesia)",
  "alternativeModes": [
    { "mode": "other_valid_mode", "reason": "Kapan alternatif ini cocok dipakai (Bahasa Indonesia)" },
    { "mode": "another_valid_mode", "reason": "Kapan alternatif kedua cocok dipakai (Bahasa Indonesia)" }
  ],
  "creativeStrategy": "problem_solution | product_proof | education | benefit_comparison | transformation | objection_handling | direct_offer | social_proof",
  "strategicConfig": {
    "messageFocus": "Fokus pesan utama iklan",
    "marketingAngle": "Sudut pandang iklan utama",
    "hook": "Ide hook 0-3 detik pertama yang langsung relevan dengan pain point spesifik (tanpa basa-basi/clickbait)",
    "communicationGoal": "Tujuan komunikasi (awareness / consideration / conversion sesuai kesiapan offer)",
    "cta": "Satu CTA utama yang jelas dan selaras dengan kesiapan offer"
  },
  "talentConfig": {
    "talentNeeded": true,
    "roleLabel": "Peran talent (misal: Pemilik UMKM / Mentor Praktis / Tanpa Talent)",
    "gender": "female | male | none",
    "ageRange": "20-25 | 26-35 | 36-45 | auto | none",
    "targetDemographic": "Demografi relevan dalam Bahasa Indonesia atau 'Tidak memerlukan talent'",
    "characterStyleNote": "Gaya pembawaan & penampilan sesuai audiens (atau catatan non-talent)"
  },
  "productionConfig": {
    "visualStyle": "Arahan gaya visual & palet konsisten sesuai brand",
    "cameraDirection": "Arahan kamera / gerak visual realistis per 8 detik",
    "pacing": "Ritme editing / transisi 3 scene x 8 detik (24s total)",
    "audioStyle": "voiceover_id | music_sfx_only",
    "musicVibe": "Satu identitas musik yang konsisten (intensitas dapat berkembang per scene)",
    "voiceoverNeeded": true,
    "assetNeeded": true,
    "assetChecklist": ["Daftar aset nyata yang disarankan disiapkan user"],
    "sceneFocus": {
      "scene1": "Fokus Scene 1 Hook (8 detik)",
      "scene2": "Fokus Scene 2 Solution (8 detik)",
      "scene3": "Fokus Scene 3 CTA (8 detik)"
    }
  },
  "warnings": ["Peringatan jujur jika offer belum approved atau aset visual produk belum diunggah"]
}`;

  const prompt = `Analisis konteks bisnis aktual berikut (termasuk brand identity, bukti validasi, kesiapan offer, dan ketersediaan aset) dan berikan rekomendasi video ads terbaik dalam format JSON valid:

${JSON.stringify(snapshot, null, 2)}`.trim();

  return { prompt, systemInstruction };
}

export function validateVideoRecommendation(
  raw: unknown,
  snapshot?: VideoStrategySnapshot
): VideoRecommendationOutput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Respon rekomendasi AI bukan objek JSON yang valid.");
  }
  const obj = raw as Record<string, any>;

  if (!isVideoProductionMode(obj.recommendedMode)) {
    throw new Error("Mode video yang direkomendasikan AI tidak valid.");
  }
  const modeRationale = toScalarString(obj.modeRationale, "").trim();
  if (!modeRationale) {
    throw new Error("AI tidak menyertakan alasan pemilihan mode video.");
  }

  let creativeStrategy: CreativeStrategyId = isCreativeStrategyId(obj.creativeStrategy)
    ? obj.creativeStrategy
    : "problem_solution";

  const warnings: string[] = Array.isArray(obj.warnings)
    ? obj.warnings.map((w: unknown) => toScalarString(w, "").trim()).filter(Boolean)
    : [];

  if (creativeStrategy === "social_proof" && snapshot && !snapshot.hasVerifiedSocialProof) {
    creativeStrategy = "product_proof";
    warnings.push("Strategi Social Proof dialihkan ke Product Proof karena proyek belum memiliki bukti validasi/testimoni terverifikasi.");
  }

  if (!obj.strategicConfig || typeof obj.strategicConfig !== "object") {
    throw new Error("Konfigurasi strategi pada rekomendasi AI tidak lengkap.");
  }
  const sc = obj.strategicConfig as Record<string, any>;
  const messageFocus = toScalarString(sc.messageFocus, "").trim();
  const hook = toScalarString(sc.hook, "").trim();
  if (!messageFocus || !hook) {
    throw new Error("Rekomendasi AI wajib menyertakan messageFocus dan hook yang valid.");
  }

  if (!obj.talentConfig || typeof obj.talentConfig !== "object") {
    throw new Error("Konfigurasi talent pada rekomendasi AI tidak lengkap.");
  }
  const tc = obj.talentConfig as Record<string, any>;
  const talentNeeded = Boolean(tc.talentNeeded);
  const rawGender = toScalarString(tc.gender, talentNeeded ? "male" : "none");
  const gender: "female" | "male" | "none" =
    !talentNeeded
      ? "none"
      : rawGender === "female" || rawGender === "male"
      ? rawGender
      : "auto" === rawGender
      ? "female"
      : "male";
  const rawAge = toScalarString(tc.ageRange, talentNeeded ? "auto" : "none");
  const ageRange: "20-25" | "26-35" | "36-45" | "auto" | "none" =
    !talentNeeded
      ? "none"
      : rawAge === "20-25" || rawAge === "26-35" || rawAge === "36-45" || rawAge === "auto"
      ? rawAge
      : "auto";

  if (!obj.productionConfig || typeof obj.productionConfig !== "object") {
    throw new Error("Konfigurasi produksi pada rekomendasi AI tidak lengkap.");
  }
  const pc = obj.productionConfig as Record<string, any>;
  const visualStyle = toScalarString(pc.visualStyle, "").trim();
  if (!visualStyle) {
    throw new Error("Konfigurasi visualStyle pada rekomendasi AI kosong.");
  }
  const sceneFocusObj = pc.sceneFocus && typeof pc.sceneFocus === "object" ? pc.sceneFocus : {};

  const alternativeModes: Array<{ mode: VideoProductionMode; reason: string }> = Array.isArray(obj.alternativeModes)
    ? obj.alternativeModes
        .filter((item: any) => item && isVideoProductionMode(item.mode) && item.mode !== obj.recommendedMode)
        .map((item: any) => ({
          mode: item.mode as VideoProductionMode,
          reason: toScalarString(item.reason, VIDEO_PRODUCTION_MODES[item.mode as VideoProductionMode].bestFor).trim(),
        }))
    : [];

  if (alternativeModes.length === 0) {
    for (const fallbackMode of VIDEO_PRODUCTION_MODE_ORDER) {
      if (fallbackMode !== obj.recommendedMode) {
        alternativeModes.push({
          mode: fallbackMode,
          reason: VIDEO_PRODUCTION_MODES[fallbackMode].bestFor,
        });
        if (alternativeModes.length >= 2) break;
      }
    }
  }

  const audioStyle: NonUgcAudioMode =
    pc.audioStyle === "music_sfx_only" || pc.voiceoverNeeded === false ? "music_sfx_only" : "voiceover_id";

  return {
    recommendedMode: obj.recommendedMode,
    modeRationale,
    alternativeModes,
    creativeStrategy,
    strategicConfig: {
      messageFocus,
      marketingAngle: toScalarString(sc.marketingAngle, snapshot?.marketingAngle || messageFocus).trim(),
      hook,
      communicationGoal: toScalarString(sc.communicationGoal, "Meningkatkan pemahaman dan minat beli produk").trim(),
      cta: toScalarString(sc.cta, snapshot?.offerCtaDefault || "Pelajari Selengkapnya").trim(),
    },
    talentConfig: {
      talentNeeded,
      roleLabel: toScalarString(tc.roleLabel, talentNeeded ? "Presenter / Kreator Relevan" : "Tanpa Talent (Fokus Visual/Produk)").trim(),
      gender,
      ageRange,
      targetDemographic: toScalarString(
        tc.targetDemographic,
        talentNeeded ? snapshot?.audience || "Sesuai target audiens produk" : "Tidak memerlukan talent manusia"
      ).trim(),
      characterStyleNote: toScalarString(tc.characterStyleNote, "").trim(),
    },
    productionConfig: {
      visualStyle,
      cameraDirection: toScalarString(pc.cameraDirection, "Vertical 9:16 dynamic shot").trim(),
      pacing: toScalarString(pc.pacing, "Ritme 8 detik per scene (Hook - Solution - CTA)").trim(),
      audioStyle,
      musicVibe: toScalarString(pc.musicVibe, "Modern clean background audio").trim(),
      voiceoverNeeded: audioStyle === "voiceover_id",
      assetNeeded: Boolean(pc.assetNeeded),
      assetChecklist: Array.isArray(pc.assetChecklist)
        ? pc.assetChecklist.map((x: unknown) => toScalarString(x, "").trim()).filter(Boolean)
        : [],
      sceneFocus: {
        scene1: toScalarString(sceneFocusObj.scene1, hook).trim(),
        scene2: toScalarString(sceneFocusObj.scene2, messageFocus).trim(),
        scene3: toScalarString(sceneFocusObj.scene3, toScalarString(sc.cta, "CTA Produk")).trim(),
      },
    },
    warnings,
  };
}

export interface HumanLedCompatibleState {
  ugcCharacterSource: "ai" | "upload" | "library";
  ugcGender: "female" | "male";
  ugcAgeRange: "20-25" | "26-35" | "36-45" | "auto";
  ugcTargetDemographic: string;
  ugcTopicFocus: string;
  ugcModelImage: string;
  selectedCharacterId: string;
  scene1Note: string;
  scene2Note: string;
  scene3Note: string;
}

export function applyVideoRecommendationToConfig(params: {
  recommendation: VideoRecommendationOutput;
  targetMode?: VideoProductionMode;
  humanLedState: HumanLedCompatibleState;
  nonUgcConfigs: Record<NonUgcProductionMode, NonUgcModeConfig>;
}): {
  appliedMode: VideoProductionMode;
  humanLedState: HumanLedCompatibleState;
  nonUgcConfigs: Record<NonUgcProductionMode, NonUgcModeConfig>;
  characterPreservedNotice: string | null;
} {
  const { recommendation, humanLedState, nonUgcConfigs } = params;
  const appliedMode = params.targetMode ?? recommendation.recommendedMode;

  if (appliedMode === "human_led") {
    const hasProtectedCharacter =
      humanLedState.ugcCharacterSource === "upload" ||
      humanLedState.ugcCharacterSource === "library" ||
      Boolean(humanLedState.ugcModelImage?.trim()) ||
      (humanLedState.selectedCharacterId !== "new" && Boolean(humanLedState.selectedCharacterId));

    const nextGender: "female" | "male" =
      hasProtectedCharacter
        ? humanLedState.ugcGender
        : recommendation.talentConfig.gender === "male" || recommendation.talentConfig.gender === "female"
        ? recommendation.talentConfig.gender
        : humanLedState.ugcGender;

    const nextAgeRange: "20-25" | "26-35" | "36-45" | "auto" =
      hasProtectedCharacter
        ? humanLedState.ugcAgeRange
        : recommendation.talentConfig.ageRange === "20-25" ||
          recommendation.talentConfig.ageRange === "26-35" ||
          recommendation.talentConfig.ageRange === "36-45" ||
          recommendation.talentConfig.ageRange === "auto"
        ? recommendation.talentConfig.ageRange
        : humanLedState.ugcAgeRange;

    const nextHumanState: HumanLedCompatibleState = {
      ...humanLedState,
      // Protect uploaded photo or saved Library character identity unconditionally
      ugcCharacterSource: humanLedState.ugcCharacterSource,
      ugcModelImage: humanLedState.ugcModelImage,
      selectedCharacterId: humanLedState.selectedCharacterId,
      ugcGender: nextGender,
      ugcAgeRange: nextAgeRange,
      ugcTargetDemographic: hasProtectedCharacter
        ? humanLedState.ugcTargetDemographic
        : recommendation.talentConfig.targetDemographic || humanLedState.ugcTargetDemographic,
      ugcTopicFocus: `${recommendation.strategicConfig.messageFocus} — Angle: ${recommendation.strategicConfig.marketingAngle}`,
      scene1Note: recommendation.productionConfig.sceneFocus.scene1 || recommendation.strategicConfig.hook,
      scene2Note: recommendation.productionConfig.sceneFocus.scene2 || recommendation.strategicConfig.messageFocus,
      scene3Note: recommendation.productionConfig.sceneFocus.scene3 || recommendation.strategicConfig.cta,
    };

    return {
      appliedMode,
      humanLedState: nextHumanState,
      nonUgcConfigs,
      characterPreservedNotice: hasProtectedCharacter
        ? "Foto model unggahan atau karakter Library Anda dipertahankan tanpa ditimpa; hanya fokus topik & catatan scene yang diselaraskan."
        : null,
    };
  }

  const prevModeCfg = nonUgcConfigs[appliedMode];
  const nextNonUgcCfg: NonUgcModeConfig = {
    ...prevModeCfg,
    creativeStrategy: recommendation.creativeStrategy,
    messageFocus: recommendation.strategicConfig.messageFocus,
    marketingAngle: recommendation.strategicConfig.marketingAngle,
    hookIdea: recommendation.strategicConfig.hook,
    communicationGoal: recommendation.strategicConfig.communicationGoal,
    ctaText: recommendation.strategicConfig.cta,
    visualStyle: recommendation.productionConfig.visualStyle,
    cameraDirection: recommendation.productionConfig.cameraDirection,
    pacing: recommendation.productionConfig.pacing,
    audioMode: recommendation.productionConfig.audioStyle,
    musicVibe: recommendation.productionConfig.musicVibe,
    talentPresence:
      appliedMode === "story_led"
        ? recommendation.talentConfig.talentNeeded
          ? "optional_character"
          : "none"
        : recommendation.talentConfig.talentNeeded
        ? "hands_only"
        : "none",
    talentDescription: recommendation.talentConfig.talentNeeded
      ? `${recommendation.talentConfig.roleLabel} (${recommendation.talentConfig.targetDemographic})`
      : "",
    scene1Note: recommendation.productionConfig.sceneFocus.scene1 || prevModeCfg.scene1Note,
    scene2Note: recommendation.productionConfig.sceneFocus.scene2 || prevModeCfg.scene2Note,
    scene3Note: recommendation.productionConfig.sceneFocus.scene3 || prevModeCfg.scene3Note,
  };

  return {
    appliedMode,
    humanLedState,
    nonUgcConfigs: {
      ...nonUgcConfigs,
      [appliedMode]: nextNonUgcCfg,
    },
    characterPreservedNotice: null,
  };
}

const NON_UGC_SENIOR_ROLE_TITLE =
  "Senior Direct Response Advertising Creative Director and Video Production Director, specializing in Indonesian digital products";

const NON_UGC_STRATEGY_SCENE_MAPPING: Record<CreativeStrategyId, string> = {
  problem_solution:
    "Problem Solution -> Scene 1 (Hook): Masalah spesifik & mendesak yang dialami audiens pada 0-3 detik pertama | Scene 2 (Solution): Mekanisme solusi konkret produk (bagaimana membantu, isi yang diperoleh, pembedanya) | Scene 3 (CTA): Manfaat nyata & satu tindakan utama.",
  product_proof:
    "Product Proof -> Scene 1 (Hook): Kebutuhan nyata audiens | Scene 2 (Solution): Demonstrasi struktur/isi produk nyata yang menjawab keraguan (atau concept mockup jujur bila aset aktual belum tersedia) | Scene 3 (CTA): Penegasan nilai produk & CTA.",
  education:
    "Education -> Scene 1 (Hook): Insight menarik yang relevan dengan kesalahan/miskonsepsi audiens | Scene 2 (Solution): Penjelasan praktis mekanisme kerja & isi produk | Scene 3 (CTA): Ajak menerapkan solusi melalui produk.",
  benefit_comparison:
    "Benefit Comparison -> Scene 1 (Hook): Kontras kondisi lama yang menyulitkan vs kebutuhan audiens | Scene 2 (Solution): Perbandingan manfaat faktual tanpa mengarang klaim | Scene 3 (CTA): Ringkasan nilai pembeda & CTA.",
  transformation:
    "Transformation -> Scene 1 (Hook): Situasi awal & friksi keseharian yang konkret | Scene 2 (Solution): Proses perubahan dengan produk sebagai titik balik rasional | Scene 3 (CTA): Aspirasi realistis (tanpa menjanjikan hasil terjamin) & CTA.",
  objection_handling:
    "Objection Handling -> Scene 1 (Hook): Keraguan utama calon pembeli sebelum memutuskan | Scene 2 (Solution): Jawaban faktual berbasis isi dan mekanisme produk aktual | Scene 3 (CTA): Penguatan keyakinan & CTA jelas.",
  direct_offer:
    "Direct Offer -> Scene 1 (Hook): Nilai utama produk yang langsung menjawab kebutuhan audiens | Scene 2 (Solution): Rincian isi penawaran dan manfaat konkret (hanya gunakan harga/bonus jika benar-benar tersedia di offer) | Scene 3 (CTA): Satu tindakan utama yang jelas.",
  social_proof:
    "Social Proof -> Scene 1 (Hook): Bukti/validasi terverifikasi yang relevan dengan masalah audiens | Scene 2 (Solution): Relevansi bukti tersebut dengan mekanisme produk | Scene 3 (CTA): Penawaran grounded & CTA. (Catatan: jika tidak ada bukti validasi terverifikasi, DILARANG mengarang testimoni dan wajib bertumpu pada fakta mekanisme produk).",
};

const NON_UGC_PROMPT_PROFILES: Record<
  NonUgcProductionMode,
  {
    roleTitle: string;
    specialtyLabel: string;
    visualRules: string[];
    marketingRules: string[];
    flowFormulaGuidance: string;
    forbidden: string[];
  }
> = {
  product_led: {
    roleTitle: NON_UGC_SENIOR_ROLE_TITLE,
    specialtyLabel: "Product Led — Digital Product Showcase & Evidence-Driven Demo",
    visualRules: [
      "Fokus visual langsung pada produk digital (cover produk, halaman isi, workbook, template, dashboard, atau concept mockup di tablet/laptop/meja kerja bersih) dengan satu fokus visual utama per scene.",
      "JANGAN memaksa Google Flow merender teks paragraf kecil yang tidak terbaca di layar/halaman; gunakan komposisi sudut kamera bersih dan sisakan ruang aman untuk overlay teks di editingNotes.",
      "Talent bersifat opsional (hands-only atau tanpa manusia); jangan memaksakan selfie monologue di depan kamera.",
    ],
    marketingRules: [
      "Fokus pada bukti dan demonstrasi produk: hubungkan setiap fitur atau isi produk yang ditampilkan dengan manfaat praktis bagi audiens.",
      "Jangan menyamarkan mockup AI sebagai produk asli: jika aset screenshot/cover aktual tidak tersedia, nyatakan secara jujur di visualDescription/editingNotes bahwa visual tersebut hanyalah ilustrasi atau concept mockup.",
    ],
    flowFormulaGuidance:
      'Start with "A 9:16 vertical [camera shot] shot showcasing [specific concrete product mockup / cover / screen focal point with repeated identity descriptors]..." and end with "Duration: 8 seconds." Keep visual readable with 1 clear focal point and avoid dense tiny UI text generation.',
    forbidden: [
      "NO forced talking-head UGC monologue or direct eye contact lip-sync",
      "NO fabricated testimonials, fake sales screenshots, or unconfirmed APF features",
      "NO asking Google Flow to render paragraphs of dense unreadable text inside images/video",
      "NO disguising illustrative AI mockups as verified real deliverables when actual assets are absent",
    ],
  },
  motion_led: {
    roleTitle: NON_UGC_SENIOR_ROLE_TITLE,
    specialtyLabel: "Motion Led — Kinetic Concept & Product Mechanism Visualization",
    visualRules: [
      "Fokus pada desain gerak grafis, perbandingan konsep, ilustrasi alur mekanisme, ikon bersih, dan ruang aman tipografi vertikal 9:16.",
      "Satu fokus visual dan satu informasi utama per scene dengan gerakan realistis untuk durasi 8 detik.",
      "Pisahkan teks overlay Indonesia yang akurat pada field 'overlayText' dan 'editingNotes' sebagai instruksi pasca-produksi / editing overlay, agar prompt Google Flow menghasilkan latar gerak bersih tanpa teks acak rusak.",
      "Audio bisa berupa Voiceover singkat Bahasa Indonesia atau murni musik + sound effects sesuai pengaturan audioMode.",
    ],
    marketingRules: [
      "Visualisasikan mekanisme dan manfaat produk secara langsung agar audiens paham cara kerja & nilainya.",
      "Hindari visual abstrak atau dekoratif yang tidak memiliki makna pemasaran.",
    ],
    flowFormulaGuidance:
      'Start with "A 9:16 vertical motion graphic animation of [concrete mechanism/comparison visual with consistent brand palette & repeated visual descriptors]..." and end with "Duration: 8 seconds." Reserve clean negative space for Indonesian overlay text added in editing.',
    forbidden: [
      "NO selfie UGC creator talking into camera",
      "NO illegible garbled AI-generated paragraphs inside the video frame",
      "NO unrealistic income guarantees or fabricated stats",
      "NO meaningless abstract shapes detached from the product mechanism and marketing message",
    ],
  },
  story_led: {
    roleTitle: NON_UGC_SENIOR_ROLE_TITLE,
    specialtyLabel: "Story Led — Causal Problem-to-Turning-Point Visual Narrative",
    visualRules: [
      "Fokus pada narasi visual situasional dengan hubungan sebab-akibat yang utuh: friksi keseharian pelanggan (Scene 1) -> titik balik menemukan mekanisme produk/solusi (Scene 2) -> langkah tenang & terarah setelah menerapkan solusi (Scene 3).",
      "Jika ada karakter opsional, karakter beraktivitas secara natural dalam adegan sinematik (bukan monologue lip-sync ke kamera ala UGC), dengan descriptor identitas fisik, pakaian, lingkungan, dan pencahayaan yang diulang konsisten.",
      "JANGAN mengarang kisah testimoni pelanggan fiktif bernama orang nyata atau klaim hasil finansial yang tidak terbukti.",
    ],
    marketingRules: [
      "Bangun cerita dengan hubungan sebab-akibat yang logis: produk WAJIB berperan nyata dalam turning point pada Scene 2.",
      "Jangan melompat dari masalah langsung ke kebahagiaan tanpa proses penggunaan produk yang masuk akal, dan jangan menyiratkan transformasi yang dijamin pasti berhasil.",
    ],
    flowFormulaGuidance:
      'Start with "A 9:16 vertical cinematic [shot type] shot of [authentic situational scene with explicit repeated subject, wardrobe, environment, and lighting descriptors]..." and end with "Duration: 8 seconds." Emphasize natural movement and causal storytelling without direct-to-camera lip-sync.',
    forbidden: [
      "NO direct-to-camera UGC lip-sync monologue",
      "NO fake customer testimonial stories or fabricated before/after revenue claims",
      "NO magical problem-to-happiness jump without showing the product mechanism turning point or implying guaranteed results",
    ],
  },
};

export function buildNonUgcPromptPayload(params: {
  mode: NonUgcProductionMode;
  config: NonUgcModeConfig;
  snapshot: VideoStrategySnapshot;
  campaignContext: string;
}): { prompt: string; systemInstruction: string } {
  const { mode, config, snapshot, campaignContext } = params;
  if (!isNonUgcProductionMode(mode)) {
    throw new Error("Generator Non-UGC hanya menerima mode product_led, motion_led, atau story_led.");
  }

  const profile = NON_UGC_PROMPT_PROFILES[mode];
  const strategyMeta = CREATIVE_STRATEGIES[config.creativeStrategy] || CREATIVE_STRATEGIES.problem_solution;
  const strategySceneRule = NON_UGC_STRATEGY_SCENE_MAPPING[config.creativeStrategy] || NON_UGC_STRATEGY_SCENE_MAPPING.problem_solution;
  const assetsSummary = config.productAssets.map((a) => `${a.kind}: ${a.label}${a.notes ? ` (${a.notes})` : ""}`);
  const hasAnyActualAssets =
    assetsSummary.length > 0 || snapshot.assetAvailability.hasUploadedProductAssets || snapshot.assetAvailability.hasConfirmedApfAssets;
  const apfSummaryText = snapshot.assetAvailability.hasConfirmedApfAssets
    ? snapshot.assetAvailability.confirmedApfItems
        .map((i) => `${i.title} (${i.role})${i.productSummary ? `: ${i.productSummary}` : ""}`)
        .join("; ")
    : "Tidak ada paket APF terkonfirmasi";

  const modeNarrationStyle =
    mode === "story_led"
      ? "off-screen Indonesian narration with natural Indonesian pronunciation (tanpa memaksa karakter di layar melakukan lip-sync)"
      : mode === "product_led"
      ? "Indonesian product narration with natural Indonesian pronunciation (tanpa memaksa talking-head lip-sync)"
      : "Indonesian voiceover with natural Indonesian pronunciation yang tersinkron dengan visual grafis (tanpa narator talking-head lip-sync)";

  const voInstruction =
    config.audioMode === "voiceover_id"
      ? `Sertakan naskah Voiceover Bahasa Indonesia ('spokenScript') yang natural dan realistis untuk 8 detik (target 12-20 kata, batas estimasi wajar ~22 kata / 190 karakter per scene; jumlah kata hanyalah estimasi pacing, bukan jaminan durasi ucapan aktual). Gunakan gaya audio: ${modeNarrationStyle}. Jaga KONSISTENSI PROFIL NARATOR di seluruh 3 scene (Bahasa Indonesia, karakter suara, rentang usia suara yang relevan, timbre, aksen, dan tempo dasar konsisten; intonasi boleh berkembang mengikuti alur scene). Dalam 'googleFlowPrompt', masukkan kutipan persis 'spokenScript' berbahasa Indonesia dalam tanda kutip ("..."), instruksikan ${modeNarrationStyle}, sinkronkan alur voiceover dengan beat visual, sertakan Music direction ('${config.musicVibe}') dan sound effects (SFX) yang spesifik terhadap aksi visual, dan jangan memaksa karakter melakukan lip-sync.`
      : `Mode audio adalah Musik + SFX tanpa Voiceover: WAJIB isi 'spokenScript' dengan string kosong '' dan JANGAN membuat dialog lisan, narator, atau instruksi lip-sync. Pertahankan teks overlay Bahasa Indonesia pada 'overlayText' dan 'editingNotes'. Dalam 'googleFlowPrompt', instruksikan background music ('${config.musicVibe}') dan sound effects (SFX) yang spesifik terhadap aksi visual, serta nyatakan secara eksplisit no narrator, no spoken dialogue, no lip-sync.`;

  const googleFlowAudioExample =
    config.audioMode === "voiceover_id"
      ? mode === "story_led"
        ? 'A 9:16 vertical cinematic ... Camera direction: ... Audio: Off-screen Indonesian narration with natural Indonesian pronunciation, consistent vocal character and steady pace, synchronized with the visual beats (no forced character lip-sync). Spoken script: "...". Music direction: ... SFX direction: ... Duration: 8 seconds.'
        : mode === "product_led"
        ? 'A 9:16 vertical ... Camera direction: ... Audio: Indonesian product narration with natural Indonesian pronunciation, consistent vocal character and steady pace, synchronized with the product visual beats (no talking-head lip-sync). Spoken script: "...". Music direction: ... SFX direction: ... Duration: 8 seconds.'
        : 'A 9:16 vertical motion graphic ... Camera direction: ... Audio: Indonesian voiceover with natural Indonesian pronunciation, consistent vocal character and steady pace, synchronized with the motion graphic beats (no talking-head lip-sync). Spoken script: "...". Music direction: ... SFX direction: ... Duration: 8 seconds.'
      : 'A 9:16 vertical ... Camera direction: ... Audio: Instrumental background music and sound effects only, no narrator, no spoken dialogue, no lip-sync. Music direction: ... SFX direction: ... Duration: 8 seconds.';

  const assetHonestyInstruction = hasAnyActualAssets
    ? `Aset referensi tersedia (${assetsSummary.length > 0 ? assetsSummary.join(", ") : "Cover/APF tersedia"}). Tetap jangan mengklaim fitur atau isi produk yang tidak tercantum dalam data produk aktual.`
    : `ASET VISUAL PRODUK AKTUAL BELUM TERSEDIA / BELUM DIUNGGAH KE GOOGLE FLOW. DILARANG mengklaim Google Flow menerima foto/mockup produk asli yang belum diunggah. Untuk Product Led/visual produk, jelaskan di visualDescription dan editingNotes bahwa visual bersifat ilustrasi / concept mockup.`;

  const socialProofGuardInstruction =
    config.creativeStrategy === "social_proof" && !snapshot.hasVerifiedSocialProof
      ? "PERINGATAN VALIDASI KETAT: hasVerifiedSocialProof = false. DILARANG mengarang testimoni, nama pembeli fiktif, review palsu, atau angka penjualan. Bertumpulah hanya pada bukti mekanisme & fakta produk aktual."
      : snapshot.hasVerifiedSocialProof
      ? `Bukti validasi terverifikasi tersedia: "${snapshot.validation}". Gunakan hanya poin bukti faktual ini.`
      : "Belum ada bukti testimoni pelanggan terverifikasi; gunakan argumen logis dan fakta produk aktual tanpa mengarang social proof.";

  const systemInstruction = `You are a ${profile.roleTitle}.
Production Mode Specialty: ${profile.specialtyLabel}.
Prioritize marketing persuasion, message clarity, and conversion logic BEFORE aesthetic polish.

Generate a canonical 3-Scene Video Production Pack (Scene 1: Hook 8s, Scene 2: Solution 8s, Scene 3: CTA 8s; total 24s; 9:16 vertical) specifically tailored for production mode "${mode}" and creative strategy "${strategyMeta.label}".

1. MARKETING NARRATIVE & STRATEGIC ALIGNMENT:
- Use ACTUAL project strategy only (target audience, pain point, positioning, product mechanism & differentiation, marketing angle, offer readiness, verified evidence, communication goal, brand identity). NEVER fabricate facts, prices, bonuses, discounts, urgency, or testimonials not supported by actual data.
- Funnel Calibration from Existing Fields (DO NOT add new funnel fields): Analyze 'communicationGoal' ("${config.communicationGoal}") and 'offerStatus' ("${snapshot.offerStatus}") to calibrate whether communication leans toward Awareness (problem/insight framing), Consideration (mechanism, proof & differentiation), or Conversion (direct clear CTA grounded in confirmed offer).
- Hook Quality (0-3 detik pertama Scene 1): Lead immediately with relevant visual friction, contrast, product demonstration, or sharp curiosity tied to the real pain point. Synchronize visual action with 'spokenScript' / 'overlayText'. Zero generic greetings, small talk, or hype clickbait.
- Solution & Product Mechanism (Scene 2): Never merely mention the product name. Concretely communicate HOW the product helps, WHAT real deliverables/values the audience gets, WHY it is relevant, and WHAT differentiates it from alternatives—using actual product facts only.
- CTA Quality (Scene 3): One clear primary action matched to 'communicationGoal', 'offerStatus', and the value communicated in Scenes 1-2. Mention prices/bonuses/discounts ONLY if actually present in offer data. Never promise guaranteed results.
- Strategy-to-Scene Mapping (preserve scene1=Hook, scene2=Solution, scene3=CTA):
  ${strategySceneRule}
- Evidence Guard: ${socialProofGuardInstruction}

2. MODE-SPECIFIC VISUAL & MARKETING RULES (${mode.toUpperCase()}):
${profile.visualRules.map((r, i) => `${i + 1}. ${r}`).join("\n")}
${profile.marketingRules.map((r, i) => `${profile.visualRules.length + i + 1}. ${r}`).join("\n")}
- Asset Honesty: ${assetHonestyInstruction}

3. VISUAL & AUDIO CONTINUITY ACROSS THE 24-SECOND VIDEO:
- Plan internally BEFORE writing scenes (output inside existing JSON fields only—do NOT add new schema fields):
  (a) Visual Continuity Plan: Consistent character identity (if optional character is used), product appearance, brand color palette (${snapshot.brandVisualDirection || "selaras dengan gaya visual produk"}), environment, progressive lighting mood, cinematography style, and visual treatment across all 3 scenes.
  (b) Every 'imagePrompt' and 'googleFlowPrompt' MUST work standalone: explicitly repeat concrete visual descriptors (e.g., exact appearance, wardrobe, product cover/device color, room setting, lighting) across scenes instead of bare phrases like "same woman", "same product", or "same room" without full concrete description. Only change wardrobe, location, time, or lighting if the narrative progression logically requires it.
  (c) Audio Continuity Plan:
      - Maintain ONE coherent musical identity ('${config.musicVibe || "Clean modern instrumental progression"}') across all 3 scenes, adapting only intensity/arrangement from Hook -> Solution -> CTA (NEVER invent 3 unrelated music genres).
      - In 'editingNotes' (especially Scene 3 or 'summary.editingGuidance'), recommend using ONE continuous background music bed during final video editing/assembly, and NEVER promise identical voice timbre or seamless music generation from separate Google Flow renders.
      - Specify scene-specific SFX matched to each scene's concrete visual action (avoid identical generic SFX across all 3 scenes) and keep music/SFX subtle underneath Indonesian narration.

4. PROMPT PRECISION & LANGUAGE CONTRACT:
- Each 'googleFlowPrompt' MUST contain 1 clear visual focus and realistic physical/camera motion for 8 seconds, preserve overlay safe-zone space when text is needed, avoid contradictory instructions, and explicitly include:
  (1) Main subject & concrete visual action + repeated continuity descriptors,
  (2) Environment & lighting,
  (3) Camera direction,
  (4) Audio instruction,
  (5) Exact Indonesian spokenScript in double quotes (ONLY when audioMode = voiceover_id),
  (6) Music direction,
  (7) SFX direction,
  (8) Duration: 8 seconds.
- Preserve exact language boundary:
  * "visualDescription", "spokenScript", "audioDirection", "overlayText", "subtitleText", "editingNotes", and "assetChecklist" MUST be in Bahasa Indonesia.
  * "imagePrompt" MUST be in detailed English with --ar 9:16.
  * "googleFlowPrompt" MUST be in detailed English (including camera, audio, music, SFX instructions) EXCEPT the exact Indonesian 'spokenScript' inside double quotes when voiceover is active. ${profile.flowFormulaGuidance}
- ${voInstruction}

STRICT FORBIDDEN ITEMS:
${profile.forbidden.map((r) => `- ${r}`).join("\n")}

5. INTERNAL SELF-REVIEW BEFORE RETURNING JSON (do this silently inside this same response, no extra API call):
Verify before outputting JSON:
- Hook immediately relevant & free of generic small talk/clickbait?
- Product mechanism & differentiation clear using only actual product facts?
- All claims & offer details grounded in real project facts?
- CTA uses one clear primary action matching communicationGoal & offerStatus?
- All 3 scenes connect as one cohesive 24s film with standalone repeated visual descriptors and unified music/voice profile?
- Every visual action & voiceover pacing is realistic for 8 seconds (~12-20 words, max ~22 words / 190 chars)?
- Zero contradictions between audioMode, duration (8s), ratio (9:16), or visual cues?
Fix any weakness before returning ONLY valid JSON matching this EXACT schema:
{
  "mode": "${mode}",
  "creativeStrategy": "${config.creativeStrategy}",
  "productTitle": "string",
  "summary": {
    "messageFocus": "string",
    "marketingAngle": "string",
    "hookIdea": "string",
    "communicationGoal": "string",
    "ctaText": "string",
    "assetRequirements": ["string"],
    "editingGuidance": "Ringkasan panduan editing overlay, pacing 24 detik, dan saran satu continuous music bed saat penggabungan video (Bahasa Indonesia)"
  },
  "script": {
    "scene1": {
      "title": "Scene 1: Hook (8 Detik)",
      "objective": "Hook",
      "visualDescription": "Deskripsi adegan visual Bahasa Indonesia (1 fokus jelas)",
      "cameraDirection": "Camera & realistic 8s motion cue in English",
      "imagePrompt": "Vertical 9:16 high-craft reference image prompt in English with full standalone visual descriptors (--ar 9:16)",
      "googleFlowPrompt": "${googleFlowAudioExample.replace(/"/g, '\\"')}",
      "spokenScript": "Naskah VO Bahasa Indonesia (12-20 kata) atau '' jika tanpa VO",
      "audioDirection": "Arahan karakter suara/intonasi VO Bahasa Indonesia (atau catatan instrumen & SFX bila tanpa VO)",
      "musicDirection": "Unified background music style & Hook scene intensity",
      "sfxDirection": "Scene 1 specific sound effects synced to visual action",
      "overlayText": "Teks overlay editing singkat akurat Bahasa Indonesia (max 7 kata)",
      "subtitleText": "Subtitle mobile Bahasa Indonesia sesuai spokenScript",
      "editingNotes": "Instruksi penempatan teks/aset saat editing + catatan kontinuitas musik bed",
      "assetChecklist": ["Aset yang dibutuhkan di scene 1"]
    },
    "scene2": {
      "title": "Scene 2: Solution (8 Detik)",
      "objective": "Solution",
      "visualDescription": "...",
      "cameraDirection": "...",
      "imagePrompt": "... (--ar 9:16)",
      "googleFlowPrompt": "${googleFlowAudioExample.replace(/"/g, '\\"')}",
      "spokenScript": "...",
      "audioDirection": "...",
      "musicDirection": "Same musical identity evolving smoothly for Solution clarity",
      "sfxDirection": "Scene 2 specific sound effects synced to visual demo/mechanism",
      "overlayText": "...",
      "subtitleText": "...",
      "editingNotes": "...",
      "assetChecklist": ["..."]
    },
    "scene3": {
      "title": "Scene 3: CTA (8 Detik)",
      "objective": "CTA",
      "visualDescription": "...",
      "cameraDirection": "...",
      "imagePrompt": "... (--ar 9:16)",
      "googleFlowPrompt": "${googleFlowAudioExample.replace(/"/g, '\\"')}",
      "spokenScript": "...",
      "audioDirection": "...",
      "musicDirection": "Same musical identity resolving cleanly for CTA",
      "sfxDirection": "Scene 3 specific sound effects synced to CTA emphasis",
      "overlayText": "...",
      "subtitleText": "...",
      "editingNotes": "...",
      "assetChecklist": ["..."]
    }
  }
}`;

  const prompt = `
${campaignContext}

=== KONTEKS STRATEGIS & BRAND AKTUAL (GUNAKAN HANYA FAKTA YANG TERSEDIA) ===
Nama Brand: ${snapshot.brandName || "Tidak ditentukan"}
Arahan Visual & Warna Brand: ${snapshot.brandVisualDirection || "Gunakan palet visual bersih & profesional sesuai produk"}
Gaya Komunikasi Brand: ${snapshot.brandCommunicationStyle.length > 0 ? snapshot.brandCommunicationStyle.join(", ") : "Jelas, membumi, persuasif tanpa berlebihan"}
Target Audiens: ${snapshot.audience}
Pain Point Utama: ${snapshot.painPoint}
Positioning & Diferensiasi: ${snapshot.positioning}
Nilai / Janji Offer Aktual: ${snapshot.offerPromise || "Tidak ditentukan — jangan mengarang klaim"}
Validasi / Bukti Produk: ${snapshot.validation} (Social Proof Terverifikasi: ${snapshot.hasVerifiedSocialProof ? "YA" : "TIDAK"})
Format Produk: ${snapshot.productFormat} (${snapshot.productCategory})

=== KONFIGURASI PRODUKSI NON-UGC (${mode.toUpperCase()}) ===
Strategi Kreatif: ${strategyMeta.label} (${strategyMeta.description})
Mapping Strategi ke Scene: ${strategySceneRule}
Nama Produk: ${config.productTitle || snapshot.productName}
Status Offer: ${snapshot.offerStatus} ${snapshot.offerPrice ? `(Harga aktual: ${snapshot.offerPrice})` : "(Harga/promo belum terkonfirmasi — JANGAN mengarang nominal harga/diskon/bonus)"}
Fokus Pesan & Mekanisme: ${config.messageFocus}
Angle Iklan: ${config.marketingAngle}
Ide Hook: ${config.hookIdea}
Tujuan Komunikasi (penentu funnel awareness/consideration/conversion): ${config.communicationGoal}
CTA Utama: ${config.ctaText}
Gaya Visual: ${config.visualStyle}
Arahan Kamera/Gerak: ${config.cameraDirection}
Pacing: ${config.pacing}
Mode Audio: ${config.audioMode === "voiceover_id" ? "Voiceover Bahasa Indonesia + Musik" : "Tanpa Voiceover (Musik + SFX + Teks Overlay)"}
Identitas Musik (konsisten di 3 scene): ${config.musicVibe}
Kehadiran Talent: ${config.talentPresence}${config.talentDescription ? ` — ${config.talentDescription}` : ""}
Aset Produk Terunggah User: ${assetsSummary.length > 0 ? assetsSummary.join("; ") : "Belum ada upload khusus (visual tidak boleh mengklaim aset produk asli telah diberikan ke Google Flow)"}
Aset APF Terkonfirmasi: ${apfSummaryText}
Catatan Scene 1 (Hook): ${config.scene1Note || "Sesuai hook strategis 0-3 detik pertama"}
Catatan Scene 2 (Solution): ${config.scene2Note || "Sesuai mekanisme solusi dan pembeda produk"}
Catatan Scene 3 (CTA): ${config.scene3Note || "Sesuai satu tindakan utama dan kesiapan offer"}
`.trim();

  return { prompt, systemInstruction };
}

const CONTRADICTORY_ASPECT_RATIO_RE = /\b(?:16:9|1:1|4:5|21:9|3:2|4:3|landscape|horizontal\s+frame|widescreen)\b/i;
const INDONESIAN_PROMPT_STRONG_RE =
  /\b(?:tampilan|menampilkan|menggunakan|menunjukkan|adegan|detik|ruangan|cahaya|wanita|pria|berbicara|pembukuan|panduan|tulisan|tombol|latar|meja|layar|produk|pelanggan|keuangan|sekarang|terlihat|adalah|sebuah|dengan|untuk|kepada|karena|tanpa|secara)\b/gi;
const INDONESIAN_PROMPT_COMMON_RE =
  /\b(?:yang|dan|atau|dari|pada|dalam|tidak|ini|itu|lebih|sangat|akan|sudah|bisa|saat|agar)\b/gi;

function stripQuotedText(text: string): string {
  return text.replace(/"[^"]*"|'[^']*'/g, " ");
}

function assertEnglishVisualPrompt(promptText: string, label: string): void {
  const unquoted = stripQuotedText(promptText).trim();
  if (!unquoted || !/[a-zA-Z]/.test(unquoted)) {
    throw new Error(`${label} wajib ditulis dalam bahasa Inggris yang jelas.`);
  }
  const strongMatches = unquoted.match(INDONESIAN_PROMPT_STRONG_RE) || [];
  const commonMatches = unquoted.match(INDONESIAN_PROMPT_COMMON_RE) || [];
  if (strongMatches.length >= 1 || commonMatches.length >= 2) {
    throw new Error(
      `${label} harus menggunakan bahasa Inggris (terdeteksi kata bahasa Indonesia: "${(strongMatches[0] || commonMatches[0] || "").trim()}").`
    );
  }
  const words = unquoted.split(/\s+/).filter(Boolean);
  if (words.length < 5) {
    throw new Error(`${label} terlalu singkat dan belum mendeskripsikan adegan visual secara lengkap.`);
  }
}

const ACTION_TIMING_PREPOSITION_RE =
  /\b(?:for|after|over|during|within|around|at|in|until|before|first|last|next|every|final|remaining|to|from|about|approx|approximately|roughly|selama|setelah|pada|dalam|hingga|sampai|sekitar|tiap|awal|akhir)\s*$/i;

function findExplicitSceneDurationConflict(text: string): string | null {
  if (!text) return null;
  const unquoted = stripQuotedText(text);

  const labelBeforeRe =
    /\b(?:total\s+scene\s+duration|scene\s+duration|total\s+duration|overall\s+duration|video\s+duration|clip\s+duration|total\s+scene|durasi\s+total\s+scene|durasi\s+scene|durasi\s+total|durasi\s+video|durasi\s+klip)\s*(?::|=|is|adalah|sekitar)?\s*(\d+(?:\.\d+)?)\s*(seconds?|secs?|sec|detik|s)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = labelBeforeRe.exec(unquoted)) !== null) {
    const num = Number(match[1]);
    if (Number.isFinite(num) && num !== 8) {
      return match[0];
    }
  }

  const labelAfterRe =
    /(?<![.\d])\b(\d+(?:\.\d+)?)\s*(seconds?|secs?|sec|detik|s)\s+(?:total|overall|scene\s+duration|video\s+duration|clip\s+duration|total\s+duration|keseluruhan)\b/gi;
  while ((match = labelAfterRe.exec(unquoted)) !== null) {
    const num = Number(match[1]);
    if (Number.isFinite(num) && num !== 8) {
      return match[0];
    }
  }

  const trailingStandaloneRe = /(?:^|[,;.]\s*|\s+)(\d+(?:\.\d+)?\s*(?:seconds?|secs?|sec|detik|s))\.?\s*$/i;
  const trailingMatch = trailingStandaloneRe.exec(unquoted);
  if (trailingMatch) {
    const tokenText = trailingMatch[1];
    const tokenOffset = trailingMatch.index + trailingMatch[0].indexOf(tokenText);
    const prefix = unquoted.slice(0, tokenOffset);
    const numMatch = /^(\d+(?:\.\d+)?)/.exec(tokenText);
    const num = numMatch ? Number(numMatch[1]) : NaN;
    if (!ACTION_TIMING_PREPOSITION_RE.test(prefix) && Number.isFinite(num) && num !== 8) {
      return tokenText;
    }
  }

  return null;
}

function findExceedingDurationAction(text: string): string | null {
  if (!text) return null;
  const unquoted = stripQuotedText(text);

  const rangeRe = /(?<![.\d])\b(\d+(?:\.\d+)?)\s*(?:-|–|to|sampai|hingga)\s*(\d+(?:\.\d+)?)\s*(seconds?|secs?|sec|detik|s)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = rangeRe.exec(unquoted)) !== null) {
    const start = Number(match[1]);
    const end = Number(match[2]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= 0 || end > 8 || end - start > 8) {
      return match[0];
    }
  }

  const unitRe =
    /(?<![.\d])\b(\d+(?:\.\d+)?)\s*(seconds?|secs?|sec|detik)\b|(?<![.\d])\b(?!(?:19|20)\d{2}s\b)(\d+(?:\.\d+)?)s\b|(?<![.\d])\b(\d+(?:\.\d+)?)-seconds?\b/gi;
  while ((match = unitRe.exec(unquoted)) !== null) {
    const num = Number(match[1] ?? match[3] ?? match[4]);
    if (!Number.isFinite(num) || num <= 0 || num > 8) {
      return match[0];
    }
  }

  return null;
}

function validateSceneTimeLabel(rawTime: string): string | null {
  const trimmed = rawTime.trim();
  if (!trimmed) return null;

  const rangeMatch =
    /(\d+(?:\.\d+)?)\s*(?:-|–|to|sampai|hingga)\s*(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|sec|detik|s)?/i.exec(trimmed);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > 8 || end - start !== 8) {
      return rangeMatch[0];
    }
    return null;
  }

  const singleMatch = /(\d+(?:\.\d+)?)\s*(seconds?|secs?|sec|detik|s)?/i.exec(trimmed);
  if (singleMatch) {
    const num = Number(singleMatch[1]);
    if (!Number.isFinite(num) || num !== 8) {
      return singleMatch[0];
    }
  }
  return null;
}

function findNonUgcDurationViolation(text: string): string | null {
  return findExplicitSceneDurationConflict(text) || findExceedingDurationAction(text);
}

function tokenizeComparable(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

function stripValidNoSpeechNegations(text: string): string {
  const noSpeechTerm =
    "(?:(?:forced\\s+|character\\s+|talking[- ]head\\s+)?(?:spoken\\s+dialogue|voiceover|voice[- ]?over|vo|narasi|narator|narrator|monologue|dialog|dialogue|ucapan|bicara|berbicara|speech|talking|narration|lip[- ]?sync))";
  return text
    .replace(
      new RegExp(
        `\\b(?:tanpa|no|without|non[- ]?)\\s*${noSpeechTerm}(?:\\s*(?:,|\\/|or|and|atau|dan)\\s*(?:(?:tanpa|no|without)\\s+)?${noSpeechTerm})*\\b`,
        "gi"
      ),
      " "
    )
    .replace(/\b(?:music|musik|sfx|audio|instrument(?:al)?)\s*(?:only|saja|murni)\b/gi, " ");
}

const NON_UGC_MODE_NARRATION_INSTRUCTION: Record<NonUgcProductionMode, string> = {
  story_led:
    "Off-screen Indonesian narration with natural Indonesian pronunciation, consistent vocal character and steady base tempo, synchronized with the situational visual beats (no forced character lip-sync, music kept subtle beneath voice)",
  product_led:
    "Indonesian product narration with natural Indonesian pronunciation, consistent vocal character and steady base tempo, synchronized with the product visual beats (no talking-head lip-sync, music kept subtle beneath voice)",
  motion_led:
    "Indonesian voiceover with natural Indonesian pronunciation, consistent vocal character and steady base tempo, synchronized with the motion graphic beats (no talking-head lip-sync, music kept subtle beneath voice)",
};

const NON_UGC_DEFAULT_SFX: Record<NonUgcProductionMode, string> = {
  product_led: "Subtle UI tap, page-turn, and clean transition SFX synced to visual beats",
  motion_led: "Crisp kinetic whoosh, card pop, and clean transition SFX synced to motion",
  story_led: "Subtle natural room ambience and soft movement foley SFX",
};

function extractClauseFromAudioDirection(rawAudioDirection: string, kind: "music" | "sfx"): string {
  if (!rawAudioDirection.trim()) return "";
  const parts = rawAudioDirection
    .split(/\s*(?:\+|;|\n|\|)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  const musicRe = /\b(?:music|musik|beat|acoustic|akustik|piano|ambient|instrumental|chord|lo-?fi|electronic|synth|upbeat|tempo|melody|melodi|progress)\b/i;
  const sfxRe = /\b(?:sfx|sound\s*effect|efek\s*suara|efek|whoosh|click|klik|chime|pop|swoosh|typing|ketik|foley|transition|transisi|notif|bell|snap|ambience|ambien)\b/i;
  const voOnlyRe = /^(?:vo|voiceover|narasi|narator)\b/i;

  for (const part of parts) {
    if (kind === "music" && musicRe.test(part) && !sfxRe.test(part)) return part;
    if (kind === "sfx" && sfxRe.test(part)) return part;
  }
  if (kind === "music") {
    const fallbackPart = parts.find((p) => musicRe.test(p) || (!voOnlyRe.test(p) && !sfxRe.test(p)));
    return fallbackPart || "";
  }
  return "";
}

export function resolveNonUgcSceneAudioCues(params: {
  mode: NonUgcProductionMode;
  audioMode: NonUgcAudioMode;
  audioDirection?: string;
  musicDirection?: string;
  sfxDirection?: string;
  musicVibe?: string;
}): {
  audioInstruction: string;
  musicDirection: string;
  sfxDirection: string;
  audioDirectionSummary: string;
} {
  const { mode, audioMode } = params;
  const rawAudioDir = toScalarString(params.audioDirection, "").trim();
  const explicitMusic = toScalarString(params.musicDirection, "").trim();
  const explicitSfx = toScalarString(params.sfxDirection, "").trim();
  const fallbackMusicVibe = toScalarString(params.musicVibe, "").trim();

  const resolvedMusic =
    explicitMusic ||
    extractClauseFromAudioDirection(rawAudioDir, "music") ||
    fallbackMusicVibe ||
    (audioMode === "music_sfx_only"
      ? "Modern instrumental background music matching pacing"
      : "Subtle clean background music bed supporting narration");

  const resolvedSfx =
    explicitSfx ||
    extractClauseFromAudioDirection(rawAudioDir, "sfx") ||
    NON_UGC_DEFAULT_SFX[mode];

  if (audioMode === "voiceover_id") {
    const audioInstruction = NON_UGC_MODE_NARRATION_INSTRUCTION[mode];
    const audioDirectionSummary = rawAudioDir || `VO Bahasa Indonesia (${mode === "story_led" ? "off-screen narration" : mode === "product_led" ? "product narration" : "voiceover"}) + ${resolvedMusic}`;
    return {
      audioInstruction,
      musicDirection: resolvedMusic,
      sfxDirection: resolvedSfx,
      audioDirectionSummary,
    };
  }

  const audioInstruction =
    "Instrumental background music and sound effects only, no narrator, no spoken dialogue, no lip-sync (visual preserves clean safe-zone for Indonesian overlay text)";
  const audioDirectionSummary =
    rawAudioDir || `${resolvedMusic} + ${resolvedSfx} (Tanpa Voiceover)`;

  return {
    audioInstruction,
    musicDirection: resolvedMusic,
    sfxDirection: resolvedSfx,
    audioDirectionSummary,
  };
}

export interface FormatNonUgcGoogleFlowParams {
  mode: NonUgcProductionMode;
  scene: Partial<NonUgcSceneOutput> & {
    sceneKey?: "scene1" | "scene2" | "scene3";
    googleFlowPrompt?: string;
    visualDescription?: string;
    cameraDirection?: string;
    spokenScript?: string;
    audioDirection?: string;
    musicDirection?: string;
    sfxDirection?: string;
    overlayText?: string;
    durationSeconds?: number;
  };
  audioMode: NonUgcAudioMode;
  musicVibe?: string;
  cameraDirectionFallback?: string;
}

export function formatNonUgcGoogleFlowPrompt(params: FormatNonUgcGoogleFlowParams): string {
  const { mode, scene, audioMode, musicVibe, cameraDirectionFallback } = params;
  const actualSpoken = toScalarString(scene.spokenScript, "").replace(/^"+|"+$/g, "").trim();
  const rawFlow = toScalarString(scene.googleFlowPrompt, "").trim();
  const cues = resolveNonUgcSceneAudioCues({
    mode,
    audioMode,
    audioDirection: scene.audioDirection,
    musicDirection: scene.musicDirection,
    sfxDirection: scene.sfxDirection,
    musicVibe,
  });
  const cameraDir =
    toScalarString(scene.cameraDirection, "").trim() ||
    toScalarString(cameraDirectionFallback, "").trim() ||
    "Vertical 9:16 dynamic shot";

  // Idempotency check if prompt already has complete, non-duplicated Camera + Audio + Music + SFX + Duration
  const countMatches = (re: RegExp) => (rawFlow.match(re) || []).length;
  const hasCanonicalStructure =
    rawFlow.startsWith("A 9:16 vertical ") &&
    countMatches(/Camera direction:/gi) === 1 &&
    countMatches(/Audio:/gi) === 1 &&
    countMatches(/Music direction:/gi) === 1 &&
    countMatches(/SFX direction:/gi) === 1 &&
    countMatches(/Duration:\s*8 seconds\./gi) === 1 &&
    /Duration:\s*8 seconds\.$/i.test(rawFlow) &&
    (audioMode === "music_sfx_only"
      ? !/Spoken script/i.test(rawFlow) && /\bno\s+narrator\b/i.test(rawFlow) && !/\bIndonesian narration\b|\bIndonesian voiceover\b/i.test(rawFlow)
      : (!actualSpoken || rawFlow.includes(`"${actualSpoken}"`)) && countMatches(/Spoken script/gi) <= 1);

  if (hasCanonicalStructure) {
    return rawFlow;
  }

  let visualBase = rawFlow;
  if (!visualBase) {
    const modeVisualFallback =
      mode === "product_led"
        ? "A 9:16 vertical close-up product showcase displaying clean digital product pages on a tidy desk, soft studio lighting"
        : mode === "motion_led"
        ? "A 9:16 vertical kinetic editorial motion graphic animation with clean high-contrast visual cards and safe negative space"
        : "A 9:16 vertical cinematic situational storytelling shot with warm natural indoor lighting and authentic workspace movement";
    visualBase = modeVisualFallback;
  } else {
    // Remove only a plain trailing ", 8 seconds." so internal timing cues like "Transition after 4 seconds." stay intact,
    // and strip any partial trailing metadata block so Camera/Audio/Music/SFX directions are never duplicated.
    visualBase = visualBase
      .replace(/\s*(?:Camera direction:|Audio:|Spoken script(?:\s*\(Indonesian\))?:|Music direction:|SFX direction:)[\s\S]*$/i, "")
      .replace(/,\s*8\s*(?:seconds?|secs?|s)\.?$/i, ".")
      .trim();
    if (!visualBase) {
      visualBase =
        mode === "product_led"
          ? "A 9:16 vertical close-up product showcase displaying clean digital product pages on a tidy desk, soft studio lighting."
          : mode === "motion_led"
          ? "A 9:16 vertical kinetic editorial motion graphic animation with clean high-contrast visual cards and safe negative space."
          : "A 9:16 vertical cinematic situational storytelling shot with warm natural indoor lighting and authentic workspace movement.";
    } else if (!/[.!?]$/.test(visualBase)) {
      visualBase = `${visualBase}.`;
    }
  }

  const audioSegments: string[] = [
    `Camera direction: ${cameraDir.replace(/\.+$/, "")}.`,
    `Audio: ${cues.audioInstruction.replace(/\.+$/, "")}.`,
  ];

  if (audioMode === "voiceover_id" && actualSpoken) {
    audioSegments.push(`Spoken script (Indonesian): "${actualSpoken}".`);
  }

  audioSegments.push(`Music direction: ${cues.musicDirection.replace(/\.+$/, "")}.`);
  audioSegments.push(`SFX direction: ${cues.sfxDirection.replace(/\.+$/, "")}.`);
  audioSegments.push("Duration: 8 seconds.");

  return `${visualBase} ${audioSegments.join(" ")}`.replace(/\s+/g, " ").trim();
}

export function buildNonUgcSceneVideoPrompt(
  scene: NonUgcSceneOutput,
  pack: Pick<NonUgcProductionPack, "mode" | "audioMode" | "musicVibe">,
  fallbackConfig?: Pick<NonUgcModeConfig, "audioMode" | "musicVibe" | "cameraDirection">
): string {
  const effectiveAudioMode = pack.audioMode || fallbackConfig?.audioMode || "voiceover_id";
  const effectiveMusicVibe = pack.musicVibe || fallbackConfig?.musicVibe;
  return formatNonUgcGoogleFlowPrompt({
    mode: pack.mode,
    scene,
    audioMode: effectiveAudioMode,
    musicVibe: effectiveMusicVibe,
    cameraDirectionFallback: fallbackConfig?.cameraDirection,
  });
}

function validateAndFormatEnglishFlowPrompt(rawPrompt: string, sceneKey: string): string {
  const cleaned = toScalarString(rawPrompt, "").trim();
  if (!cleaned) {
    throw new Error(`Prompt Google Flow pada ${sceneKey} tidak boleh kosong.`);
  }
  assertEnglishVisualPrompt(cleaned, `Prompt Google Flow ${sceneKey}`);

  if (CONTRADICTORY_ASPECT_RATIO_RE.test(cleaned)) {
    throw new Error(`Prompt Google Flow ${sceneKey} mengandung rasio aspek yang bertentangan (wajib vertikal 9:16).`);
  }
  const badDuration = findNonUgcDurationViolation(cleaned);
  if (badDuration) {
    throw new Error(
      `Prompt Google Flow ${sceneKey} mengandung instruksi durasi tidak valid/kontradiktif ("${badDuration}") — total durasi scene wajib konsisten 8 detik.`
    );
  }
  if (!/\b9:16\b/i.test(cleaned) && !/\bvertical\b/i.test(cleaned)) {
    throw new Error(
      `Prompt Google Flow ${sceneKey} tidak valid karena belum mencantumkan format vertikal 9:16 secara eksplisit.`
    );
  }
  if (!/\b8\s*(?:seconds?|secs?|s)\b/i.test(cleaned)) {
    throw new Error(
      `Prompt Google Flow ${sceneKey} tidak valid karena belum mencantumkan durasi 8 detik ("8 seconds.") secara eksplisit.`
    );
  }

  let normalized = cleaned;
  if (!/^A 9:16 vertical/i.test(normalized) && /\b9:16\b/i.test(normalized) && /\bvertical\b/i.test(normalized)) {
    normalized = normalized.replace(/^(?:vertical\s+9:16|9:16\s+vertical)/i, "A 9:16 vertical");
  }
  if (/8\s*(?:seconds?|secs?|s)\.?$/i.test(normalized)) {
    normalized = normalized.replace(/8\s*(?:seconds?|secs?|s)\.?$/i, "8 seconds.");
  }
  return normalized;
}

function validateAndFormatImagePrompt(rawPrompt: string, sceneKey: string): string {
  const cleaned = toScalarString(rawPrompt, "").trim();
  if (!cleaned) {
    throw new Error(`Prompt image pada ${sceneKey} tidak boleh kosong.`);
  }
  assertEnglishVisualPrompt(cleaned, `Prompt image ${sceneKey}`);

  if (CONTRADICTORY_ASPECT_RATIO_RE.test(cleaned)) {
    throw new Error(`Prompt image ${sceneKey} mengandung rasio aspek yang bertentangan (wajib vertikal 9:16).`);
  }
  const badDuration = findNonUgcDurationViolation(cleaned);
  if (badDuration) {
    throw new Error(
      `Prompt image ${sceneKey} mengandung durasi tidak valid/kontradiktif ("${badDuration}") — setiap scene berdurasi 8 detik.`
    );
  }
  if (!/\b9:16\b/i.test(cleaned) && !/\bvertical\b/i.test(cleaned)) {
    throw new Error(`Prompt image ${sceneKey} wajib mencantumkan spesifikasi vertikal 9:16.`);
  }
  return /--ar\s*9:16/i.test(cleaned) ? cleaned : `${cleaned} --ar 9:16`;
}

const NON_UGC_SCENE_DEFS: Record<
  NonUgcSceneKey,
  { key: NonUgcSceneKey; title: string; objective: "Hook" | "Solution" | "CTA" }
> = {
  scene1: { key: "scene1", title: "Scene 1: Hook (8 Detik)", objective: "Hook" },
  scene2: { key: "scene2", title: "Scene 2: Solution (8 Detik)", objective: "Solution" },
  scene3: { key: "scene3", title: "Scene 3: CTA (8 Detik)", objective: "CTA" },
};

function normalizeAndValidateNonUgcScene(
  rawScene: any,
  def: { key: NonUgcSceneKey; title: string; objective: "Hook" | "Solution" | "CTA" },
  mode: NonUgcProductionMode,
  config: NonUgcModeConfig
): NonUgcSceneOutput {
  if (!rawScene || typeof rawScene !== "object" || Array.isArray(rawScene)) {
    throw new Error(`Output AI Non-UGC kehilangan data ${def.key}.`);
  }

  const visualDescription = toScalarString(rawScene.visualDescription, "").trim();
  const rawFlowPrompt = toScalarString(rawScene.googleFlowPrompt, "").trim();
  const rawImagePrompt = toScalarString(rawScene.imagePrompt, "").trim();
  const rawSpoken = toScalarString(rawScene.spokenScript ?? rawScene.audioScript, "").trim();
  const rawAudioDirection = toScalarString(rawScene.audioDirection, "").trim();
  const rawMusicDirection = toScalarString(rawScene.musicDirection, "").trim();
  const rawSfxDirection = toScalarString(rawScene.sfxDirection, "").trim();
  const rawSubtitle = toScalarString(rawScene.subtitleText, "").trim();
  const overlayText = toScalarString(rawScene.overlayText, "").trim();
  const cameraDirection = toScalarString(rawScene.cameraDirection, config.cameraDirection).trim();

  if (!visualDescription) {
    throw new Error(`Deskripsi visual pada ${def.key} tidak lengkap.`);
  }

  const rawEditingNotes = toScalarString(rawScene.editingNotes, "").trim();

  // 1. Consistent 8-second total scene duration while allowing internal action timings <= 8s
  if (rawScene.durationSeconds !== undefined && rawScene.durationSeconds !== null) {
    const explicitDuration = Number(rawScene.durationSeconds);
    if (!Number.isFinite(explicitDuration) || explicitDuration !== 8) {
      throw new Error(`Durasi ${def.key} harus konsisten 8 detik (ditemukan: ${rawScene.durationSeconds}).`);
    }
  }
  if (rawScene.time !== undefined && rawScene.time !== null) {
    const badTime = validateSceneTimeLabel(toScalarString(rawScene.time, ""));
    if (badTime) {
      throw new Error(`Label waktu ${def.key} bertentangan dengan durasi 8 detik ("${badTime}").`);
    }
  }
  for (const [fieldLabel, fieldVal] of [
    ["arahan kamera", cameraDirection],
    ["arahan audio", rawAudioDirection],
    ["arahan musik", rawMusicDirection],
    ["arahan SFX", rawSfxDirection],
    ["deskripsi visual", visualDescription],
    ["catatan editing", rawEditingNotes],
  ] as const) {
    const badFieldDur = findNonUgcDurationViolation(fieldVal);
    if (badFieldDur) {
      throw new Error(
        `Terdapat instruksi durasi tidak valid/kontradiktif pada ${fieldLabel} ${def.key} ("${badFieldDur}").`
      );
    }
  }

  // 2. Validate English visual prompts without blind wrapping
  const validatedFlowPrompt = validateAndFormatEnglishFlowPrompt(rawFlowPrompt, def.key);
  const validatedImagePrompt = validateAndFormatImagePrompt(rawImagePrompt, def.key);

  // 3. Validate audio mode, natural/realistic dialogue estimate, subtitle alignment & no-VO contradiction
  let finalSpokenScript = "";
  let finalSubtitleText = "";

  if (config.audioMode === "voiceover_id") {
    if (!rawSpoken || /^(?:\.{2,}|-+|\[.*\])$/.test(rawSpoken)) {
      throw new Error(`Voiceover pada ${def.key} tidak boleh kosong ketika mode audio menggunakan Voiceover Bahasa Indonesia.`);
    }
    const spokenWords = rawSpoken.split(/\s+/).filter(Boolean);
    if (spokenWords.length < 2) {
      throw new Error(`Dialog voiceover pada ${def.key} terlalu singkat/tidak lengkap untuk scene 8 detik.`);
    }
    if (spokenWords.length > 22 || rawSpoken.length > 190) {
      throw new Error(
        `Dialog voiceover pada ${def.key} terlalu panjang (${spokenWords.length} kata) untuk estimasi ucapan natural 8 detik (batas estimasi wajar ~22 kata / 190 karakter; jumlah kata adalah estimasi durasi).`
      );
    }
    if (
      /\b(?:tanpa\s+voiceover|tanpa\s+vo|tanpa\s+narasi|no\s+voiceover|no\s+vo|without\s+voiceover|music\s+only|musik\s+saja)\b/i.test(
        `${rawAudioDirection} ${rawMusicDirection}`
      )
    ) {
      throw new Error(`Arahan audio ${def.key} bertentangan dengan mode Voiceover Bahasa Indonesia.`);
    }

    if (rawSubtitle) {
      const spokenTokens = tokenizeComparable(rawSpoken);
      const subTokens = tokenizeComparable(rawSubtitle);
      const spokenSet = new Set(spokenTokens);
      const overlapCount = subTokens.filter((t) => spokenSet.has(t)).length;
      const containment = overlapCount / Math.max(1, subTokens.length);
      const coverage = overlapCount / Math.max(1, spokenTokens.length);
      if (containment < 0.6 || coverage < 0.5) {
        throw new Error(`Subtitle pada ${def.key} tidak sesuai dengan dialog voiceover.`);
      }
    }

    finalSpokenScript = rawSpoken;
    finalSubtitleText = rawSubtitle || rawSpoken;
  } else {
    // music_sfx_only
    if (rawSpoken) {
      throw new Error(
        `Mode tanpa voiceover tidak boleh berisi naskah dialog/spokenScript pada ${def.key}.`
      );
    }
    const cleanedAudioDir = stripValidNoSpeechNegations(`${rawAudioDirection} ${rawMusicDirection} ${rawSfxDirection}`);
    if (
      /\b(?:voiceover|voice[- ]?over|vo|narasi|narator|narrator|monologue|dialog|dialogue|ucapan|bicara|berbicara|speaking|spoken|lip[- ]?sync)\b/i.test(
        cleanedAudioDir
      )
    ) {
      throw new Error(
        `Arahan audio ${def.key} mengandung instruksi ucapan/voiceover yang bertentangan dengan mode Musik & SFX.`
      );
    }
    const cleanedFlowForSpeech = stripValidNoSpeechNegations(validatedFlowPrompt);
    if (
      /\b(?:speaking\s+in|delivers\s+a\s+monologue|monologue\s+directly|lip[- ]?sync|spoken\s+dialogue|talking\s+(?:directly\s+)?to\s+(?:the\s+)?camera|voiceover)\b/i.test(
        cleanedFlowForSpeech
      )
    ) {
      throw new Error(
        `Prompt Google Flow ${def.key} mengandung instruksi bicara/lip-sync yang bertentangan dengan mode tanpa voiceover.`
      );
    }
    if (rawSubtitle) {
      const overlayTokens = tokenizeComparable(overlayText);
      const subTokens = tokenizeComparable(rawSubtitle);
      const overlaySet = new Set(overlayTokens);
      const matchesOverlay =
        overlayTokens.length > 0 &&
        subTokens.length > 0 &&
        subTokens.filter((t) => overlaySet.has(t)).length / subTokens.length >= 0.6;
      if (!matchesOverlay) {
        throw new Error(
          `Subtitle pada ${def.key} memuat teks ucapan yang bertentangan dengan mode tanpa voiceover.`
        );
      }
    }

    finalSpokenScript = "";
    finalSubtitleText = rawSubtitle;
  }

  const resolvedAudioCues = resolveNonUgcSceneAudioCues({
    mode,
    audioMode: config.audioMode,
    audioDirection: rawAudioDirection,
    musicDirection: rawMusicDirection,
    sfxDirection: rawSfxDirection,
    musicVibe: config.musicVibe,
  });

  const formattedGoogleFlowPrompt = formatNonUgcGoogleFlowPrompt({
    mode,
    scene: {
      sceneKey: def.key,
      visualDescription,
      cameraDirection,
      googleFlowPrompt: validatedFlowPrompt,
      spokenScript: finalSpokenScript,
      audioDirection: resolvedAudioCues.audioDirectionSummary,
      musicDirection: resolvedAudioCues.musicDirection,
      sfxDirection: resolvedAudioCues.sfxDirection,
      overlayText,
      durationSeconds: 8,
    },
    audioMode: config.audioMode,
    musicVibe: config.musicVibe,
    cameraDirectionFallback: config.cameraDirection,
  });

  return {
    sceneKey: def.key,
    title: def.title,
    objective: def.objective,
    durationSeconds: 8,
    time: "8s duration",
    visualDescription,
    cameraDirection,
    imagePrompt: validatedImagePrompt,
    googleFlowPrompt: formattedGoogleFlowPrompt,
    spokenScript: finalSpokenScript,
    audioDirection: resolvedAudioCues.audioDirectionSummary,
    musicDirection: resolvedAudioCues.musicDirection,
    sfxDirection: resolvedAudioCues.sfxDirection,
    overlayText: overlayText || (def.key === "scene1" ? config.hookIdea : def.key === "scene2" ? config.messageFocus : config.ctaText),
    subtitleText: finalSubtitleText,
    editingNotes: toScalarString(rawScene.editingNotes, "Tambahkan teks overlay kontras di safe-zone tengah layar.").trim(),
    assetChecklist: Array.isArray(rawScene.assetChecklist)
      ? rawScene.assetChecklist.map((x: unknown) => toScalarString(x, "").trim()).filter(Boolean)
      : [],
  };
}

export function parseAndNormalizeNonUgcPack(
  raw: unknown,
  mode: NonUgcProductionMode,
  config: NonUgcModeConfig
): NonUgcProductionPack {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Output AI Non-UGC bukan objek JSON yang valid.");
  }
  const obj = raw as Record<string, any>;
  if (!obj.script || typeof obj.script !== "object") {
    throw new Error("Output AI Non-UGC tidak memiliki struktur 'script' 3 scene.");
  }

  const sceneDefs = [NON_UGC_SCENE_DEFS.scene1, NON_UGC_SCENE_DEFS.scene2, NON_UGC_SCENE_DEFS.scene3];

  for (const def of sceneDefs) {
    if (!obj.script[def.key] || typeof obj.script[def.key] !== "object") {
      throw new Error(`Output AI Non-UGC kehilangan data ${def.key}.`);
    }
  }

  const normalizedScenes = {} as NonUgcProductionPack["script"];
  for (const def of sceneDefs) {
    normalizedScenes[def.key] = normalizeAndValidateNonUgcScene(obj.script[def.key], def, mode, config);
  }

  const rawSummary = obj.summary && typeof obj.summary === "object" ? obj.summary : {};

  return {
    mode,
    creativeStrategy: isCreativeStrategyId(obj.creativeStrategy) ? obj.creativeStrategy : config.creativeStrategy,
    aspectRatio: "9:16",
    totalDurationSeconds: 24,
    sceneCount: 3,
    productTitle: toScalarString(obj.productTitle, config.productTitle).trim() || config.productTitle,
    audioMode: config.audioMode,
    musicVibe: config.musicVibe,
    summary: {
      messageFocus: toScalarString(rawSummary.messageFocus, config.messageFocus).trim(),
      marketingAngle: toScalarString(rawSummary.marketingAngle, config.marketingAngle).trim(),
      hookIdea: toScalarString(rawSummary.hookIdea, config.hookIdea).trim(),
      communicationGoal: toScalarString(rawSummary.communicationGoal, config.communicationGoal).trim(),
      ctaText: toScalarString(rawSummary.ctaText, config.ctaText).trim(),
      assetRequirements: Array.isArray(rawSummary.assetRequirements)
        ? rawSummary.assetRequirements.map((x: unknown) => toScalarString(x, "").trim()).filter(Boolean)
        : [],
      editingGuidance: toScalarString(
        rawSummary.editingGuidance,
        "Gunakan teks overlay sesuai catatan per scene pada safe-zone 9:16 saat menyusun video di editor."
      ).trim(),
    },
    script: normalizedScenes,
    googleFlowPrompts: {
      scene1Prompt: normalizedScenes.scene1.googleFlowPrompt,
      scene2Prompt: normalizedScenes.scene2.googleFlowPrompt,
      scene3Prompt: normalizedScenes.scene3.googleFlowPrompt,
    },
    generatedAt: new Date().toISOString(),
  };
}

export function buildNonUgcSceneRegenPayload(params: {
  mode: NonUgcProductionMode;
  sceneKey: NonUgcSceneKey;
  config: NonUgcModeConfig;
  previousPack: NonUgcProductionPack;
  snapshot: VideoStrategySnapshot;
  campaignContext: string;
  revisionNote?: string;
}): { prompt: string; systemInstruction: string } {
  const { mode, sceneKey, config, previousPack, snapshot, campaignContext } = params;
  if (!isNonUgcProductionMode(mode)) {
    throw new Error("Regenerate scene Non-UGC hanya menerima mode product_led, motion_led, atau story_led.");
  }
  const sceneDef = NON_UGC_SCENE_DEFS[sceneKey];
  if (!sceneDef || !previousPack?.script?.[sceneKey]) {
    throw new Error(`Data scene sebelumnya (${sceneKey}) tidak ditemukan untuk mode ${mode}.`);
  }

  const effectiveAudioMode: NonUgcAudioMode = previousPack.audioMode || config.audioMode;
  const effectiveStrategyId: CreativeStrategyId = previousPack.creativeStrategy || config.creativeStrategy;
  const effectiveMusicVibe = previousPack.musicVibe || config.musicVibe;
  const effectiveConfig: NonUgcModeConfig = {
    ...config,
    creativeStrategy: effectiveStrategyId,
    audioMode: effectiveAudioMode,
    musicVibe: effectiveMusicVibe,
  };

  const profile = NON_UGC_PROMPT_PROFILES[mode];
  const strategyMeta = CREATIVE_STRATEGIES[effectiveStrategyId] || CREATIVE_STRATEGIES.problem_solution;
  const strategySceneRule = NON_UGC_STRATEGY_SCENE_MAPPING[effectiveStrategyId] || NON_UGC_STRATEGY_SCENE_MAPPING.problem_solution;

  const noteFromConfig =
    sceneKey === "scene1" ? config.scene1Note : sceneKey === "scene2" ? config.scene2Note : config.scene3Note;
  const effectiveRevision = toScalarString(params.revisionNote ?? noteFromConfig, "").trim();

  const assetsSummary = config.productAssets.map((a) => `${a.kind}: ${a.label}${a.notes ? ` (${a.notes})` : ""}`);
  const hasAnyActualAssets =
    assetsSummary.length > 0 || snapshot.assetAvailability.hasUploadedProductAssets || snapshot.assetAvailability.hasConfirmedApfAssets;
  const apfSummaryText = snapshot.assetAvailability.hasConfirmedApfAssets
    ? snapshot.assetAvailability.confirmedApfItems
        .map((i) => `${i.title} (${i.role})${i.productSummary ? `: ${i.productSummary}` : ""}`)
        .join("; ")
    : "Tidak ada paket APF terkonfirmasi";

  const modeNarrationStyle =
    mode === "story_led"
      ? "off-screen Indonesian narration with natural Indonesian pronunciation (tanpa memaksa karakter di layar melakukan lip-sync)"
      : mode === "product_led"
      ? "Indonesian product narration with natural Indonesian pronunciation (tanpa memaksa talking-head lip-sync)"
      : "Indonesian voiceover with natural Indonesian pronunciation yang tersinkron dengan visual grafis (tanpa narator talking-head lip-sync)";

  const voInstruction =
    effectiveAudioMode === "voiceover_id"
      ? `Sertakan naskah Voiceover Bahasa Indonesia ('spokenScript') yang natural dan realistis untuk 8 detik (target 12-20 kata, batas estimasi wajar ~22 kata / 190 karakter; jumlah kata adalah estimasi pacing, bukan jaminan durasi ucapan aktual). Gunakan gaya audio: ${modeNarrationStyle}. Pertahankan KONSISTENSI PROFIL NARATOR yang sama dengan scene lain dalam paket ini (karakter suara, rentang usia, timbre, aksen, dan tempo dasar konsisten). Dalam 'googleFlowPrompt', masukkan kutipan persis 'spokenScript' berbahasa Indonesia dalam tanda kutip ("..."), instruksikan ${modeNarrationStyle}, sertakan Music direction ('${effectiveMusicVibe}') dan SFX spesifik aksi visual, dan jangan memaksa lip-sync.`
      : `Mode audio adalah Musik + SFX tanpa Voiceover: WAJIB isi 'spokenScript' dengan string kosong '' dan JANGAN membuat dialog lisan, narator, atau instruksi lip-sync. Pertahankan teks overlay Bahasa Indonesia pada 'overlayText' dan 'editingNotes'. Dalam 'googleFlowPrompt', instruksikan background music ('${effectiveMusicVibe}') dan SFX spesifik aksi visual, serta nyatakan secara eksplisit no narrator, no spoken dialogue, no lip-sync.`;

  const assetHonestyInstruction = hasAnyActualAssets
    ? `Aset referensi tersedia (${assetsSummary.length > 0 ? assetsSummary.join(", ") : "Cover/APF tersedia"}). Tetap jangan mengklaim fitur atau isi produk di luar data aktual.`
    : `ASET VISUAL PRODUK AKTUAL BELUM TERSEDIA / BELUM DIUNGGAH KE GOOGLE FLOW. DILARANG mengklaim Google Flow menerima foto/mockup produk asli yang belum diunggah. Untuk Product Led/visual produk, jelaskan secara jujur di visualDescription/editingNotes bahwa visual bersifat ilustrasi / concept mockup.`;

  const socialProofGuardInstruction =
    effectiveStrategyId === "social_proof" && !snapshot.hasVerifiedSocialProof
      ? "PERINGATAN VALIDASI KETAT: hasVerifiedSocialProof = false. DILARANG mengarang testimoni, nama pembeli fiktif, review palsu, atau angka penjualan."
      : snapshot.hasVerifiedSocialProof
      ? `Bukti validasi terverifikasi tersedia: "${snapshot.validation}". Gunakan hanya poin bukti faktual ini.`
      : "Belum ada bukti testimoni pelanggan terverifikasi; gunakan argumen logis dan fakta produk aktual tanpa mengarang social proof.";

  const targetPrevScene = previousPack.script[sceneKey];
  const adjacentOrder: NonUgcSceneKey[] = ["scene1", "scene2", "scene3"];
  const targetIdx = adjacentOrder.indexOf(sceneKey);
  const beforeContext = targetIdx > 0 ? adjacentOrder.slice(0, targetIdx) : [];
  const afterContext = targetIdx < adjacentOrder.length - 1 ? adjacentOrder.slice(targetIdx + 1) : [];

  const formatSceneBrief = (k: NonUgcSceneKey, roleTag: string) => {
    const sc = previousPack.script[k];
    return `[${k.toUpperCase()} — ${roleTag} (${sc.objective}, ${sc.durationSeconds}s)]
- Visual Description: ${sc.visualDescription}
- Image Prompt: ${sc.imagePrompt}
- Google Flow Prompt: ${sc.googleFlowPrompt}
- Spoken Script: ${sc.spokenScript ? `"${sc.spokenScript}"` : "(Tanpa narasi / Musik + SFX Only)"}
- Audio Direction: ${sc.audioDirection}
- Music Direction: ${sc.musicDirection || effectiveMusicVibe}
- SFX Direction: ${sc.sfxDirection || "-"}
- Overlay Text: ${sc.overlayText}`;
  };

  const neighborSections = [
    ...beforeContext.map((k) => formatSceneBrief(k, "SCENE SEBELUMNYA")),
    ...afterContext.map((k) => formatSceneBrief(k, "SCENE SESUDAHNYA")),
  ].join("\n\n");

  const googleFlowAudioExample =
    effectiveAudioMode === "voiceover_id"
      ? mode === "story_led"
        ? 'A 9:16 vertical cinematic ... Camera direction: ... Audio: Off-screen Indonesian narration with natural Indonesian pronunciation, consistent vocal character and steady pace, synchronized with the visual beats (no forced character lip-sync). Spoken script: "...". Music direction: ... SFX direction: ... Duration: 8 seconds.'
        : mode === "product_led"
        ? 'A 9:16 vertical ... Camera direction: ... Audio: Indonesian product narration with natural Indonesian pronunciation, consistent vocal character and steady pace, synchronized with the product visual beats (no talking-head lip-sync). Spoken script: "...". Music direction: ... SFX direction: ... Duration: 8 seconds.'
        : 'A 9:16 vertical motion graphic ... Camera direction: ... Audio: Indonesian voiceover with natural Indonesian pronunciation, consistent vocal character and steady pace, synchronized with the motion graphic beats (no talking-head lip-sync). Spoken script: "...". Music direction: ... SFX direction: ... Duration: 8 seconds.'
      : 'A 9:16 vertical ... Camera direction: ... Audio: Instrumental background music and sound effects only, no narrator, no spoken dialogue, no lip-sync. Music direction: ... SFX direction: ... Duration: 8 seconds.';

  const systemInstruction = `You are a ${profile.roleTitle}.
Production Mode Specialty: ${profile.specialtyLabel}.

TASK: Regenerate ONLY "${sceneKey}" (${sceneDef.title}, objective: ${sceneDef.objective}, duration: 8s, aspect ratio: 9:16) of an existing 3-Scene Non-UGC Video Production Pack.
Do NOT regenerate or rewrite the other two scenes; output ONLY the revised "${sceneKey}" object while preserving full narrative, visual, and audio continuity with the neighboring scenes.

1. MARKETING NARRATIVE & REVISION OBJECTIVE:
- Preserve exact marketing context (audience, pain point, positioning, product mechanism & differentiation, offer readiness, verified evidence, communication goal, brand identity). NEVER invent unverified claims, prices, discounts, bonuses, or testimonials.
- Creative Strategy (${strategyMeta.label}) Mapping: ${strategySceneRule}
- Funnel Calibration: Respect communicationGoal ("${effectiveConfig.communicationGoal}") and offerStatus ("${snapshot.offerStatus}").
- Target Role for ${sceneKey}: ${
    sceneKey === "scene1"
      ? "Hook 0-3 detik pertama: buka langsung dengan friksi nyata, kontras relevan, atau demo cepat tanpa basa-basi/clickbait."
      : sceneKey === "scene2"
      ? "Solution & Product Mechanism: jelaskan secara konkret cara kerja & isi nyata produk sebagai solusi/turning point."
      : "CTA: tutup dengan satu tindakan utama yang jelas dan selaras kesiapan offer tanpa menjanjikan hasil terjamin."
  }
- Revision Handling: ${
    effectiveRevision
      ? `Terapkan catatan revisi pengguna secara presisi sambil mempertahankan keselarasan dengan scene sebelum dan sesudahnya.`
      : `Catatan revisi pengguna KOSONG: tingkatkan kualitas ketajaman hook/mekanisme/CTA, kejelasan visual, dan presisi prompt scene ini TANPA mengubah konsep utama, strategi kreatif, atau alur keterhubungan dengan scene lain.`
  }
- Evidence Guard: ${socialProofGuardInstruction}

2. MODE-SPECIFIC VISUAL & MARKETING RULES (${mode.toUpperCase()}):
${profile.visualRules.map((r, i) => `${i + 1}. ${r}`).join("\n")}
${profile.marketingRules.map((r, i) => `${profile.visualRules.length + i + 1}. ${r}`).join("\n")}
- Asset Honesty: ${assetHonestyInstruction}

3. VISUAL & AUDIO CONTINUITY WITH EXISTING SCENES:
- Maintain 100% visual continuity with the existing pack: repeat explicit concrete descriptors for character appearance/wardrobe (if any), product/mockup appearance, room/backdrop setting, lighting mood, cinematography, and brand palette (${snapshot.brandVisualDirection || "sesuai gaya visual paket existing"}). NEVER use bare lazy phrases like "same woman", "same product", or "same room" without full standalone visual descriptors.
- Audio Continuity:
  * Keep the EXACT same narrator vocal character, timbre, age range, Indonesian accent, and base tempo implied in neighboring scenes (when audioMode = voiceover_id).
  * Keep ONE coherent musical identity ('${effectiveMusicVibe}') evolving cleanly for ${sceneDef.objective}, plus SFX specific to this scene's action.

4. PROMPT PRECISION & LANGUAGE CONTRACT:
- 'googleFlowPrompt' MUST follow all 8 elements: (1) concrete visual subject + repeated descriptors, (2) environment & lighting, (3) Camera direction, (4) Audio instruction, (5) exact Indonesian Spoken script in quotes (ONLY if voiceover_id), (6) Music direction, (7) SFX direction, (8) Duration: 8 seconds.
- Language boundary: "visualDescription", "spokenScript", "audioDirection", "overlayText", "subtitleText", "editingNotes", "assetChecklist" in Bahasa Indonesia; "imagePrompt" in English with --ar 9:16; "googleFlowPrompt" in English EXCEPT the exact quoted Indonesian 'spokenScript'. ${profile.flowFormulaGuidance}
- ${voInstruction}

STRICT FORBIDDEN ITEMS:
${profile.forbidden.map((r) => `- ${r}`).join("\n")}

5. INTERNAL SELF-REVIEW (inside this same response, no extra call):
Verify revised scene matches creativeStrategy "${effectiveStrategyId}", audioMode "${effectiveAudioMode}", duration 8s, ratio 9:16, repeated visual continuity descriptors, exact spokenScript consistency, and zero fabricated claims before returning ONLY valid JSON:
{
  "scene": {
    "title": "${sceneDef.title}",
    "objective": "${sceneDef.objective}",
    "durationSeconds": 8,
    "visualDescription": "Deskripsi adegan visual Bahasa Indonesia (1 fokus jelas)",
    "cameraDirection": "Camera & realistic 8s motion cue in English",
    "imagePrompt": "Vertical 9:16 standalone reference image prompt in English (--ar 9:16)",
    "googleFlowPrompt": "${googleFlowAudioExample.replace(/"/g, '\\"')}",
    "spokenScript": "Naskah VO Bahasa Indonesia (12-20 kata) atau '' jika tanpa VO",
    "audioDirection": "Arahan karakter suara/intonasi VO Bahasa Indonesia konsisten (atau catatan instrumen & SFX bila tanpa VO)",
    "musicDirection": "Unified music style '${effectiveMusicVibe}' adapted for ${sceneDef.objective}",
    "sfxDirection": "Scene-specific SFX synced to revised visual action",
    "overlayText": "Teks overlay editing singkat Bahasa Indonesia (max 7 kata)",
    "subtitleText": "Subtitle mobile Bahasa Indonesia sesuai spokenScript",
    "editingNotes": "Instruksi overlay/editing & kontinuitas music bed Bahasa Indonesia",
    "assetChecklist": ["Aset yang dibutuhkan di scene ini"]
  }
}`;

  const prompt = `
${campaignContext}

=== KONTEKS STRATEGIS & IDENTITAS BRAND AKTUAL ===
Nama Brand: ${snapshot.brandName || "Tidak ditentukan"}
Arahan Visual & Warna Brand: ${snapshot.brandVisualDirection || previousPack.summary.messageFocus}
Gaya Komunikasi Brand: ${snapshot.brandCommunicationStyle.length > 0 ? snapshot.brandCommunicationStyle.join(", ") : "Jelas, membumi, persuasif"}
Target Audiens: ${snapshot.audience}
Pain Point Utama: ${snapshot.painPoint}
Positioning & Diferensiasi: ${snapshot.positioning}
Nilai / Janji Offer Aktual: ${snapshot.offerPromise || "Tidak ditentukan — jangan mengarang klaim"}
Status Offer: ${snapshot.offerStatus} ${snapshot.offerPrice ? `(Harga aktual: ${snapshot.offerPrice})` : "(Harga/promo belum terkonfirmasi — JANGAN mengarang nominal harga/diskon/bonus)"}
Validasi / Bukti Produk: ${snapshot.validation} (Social Proof Terverifikasi: ${snapshot.hasVerifiedSocialProof ? "YA" : "TIDAK"})
Format Produk: ${snapshot.productFormat} (${snapshot.productCategory})

=== KONFIGURASI PRODUKSI AKTIF (${mode.toUpperCase()}) ===
Strategi Kreatif (WAJIB DIPERTAHANKAN): ${strategyMeta.label} (${effectiveStrategyId})
Mode Audio (WAJIB DIPERTAHANKAN): ${effectiveAudioMode === "voiceover_id" ? "Voiceover Bahasa Indonesia + Musik" : "Musik + SFX Only (Tanpa Voiceover)"}
Identitas Musik Konsisten: ${effectiveMusicVibe}
Kehadiran Talent: ${effectiveConfig.talentPresence}${effectiveConfig.talentDescription ? ` — ${effectiveConfig.talentDescription}` : ""}
Aset Produk Terunggah User: ${assetsSummary.length > 0 ? assetsSummary.join("; ") : "Belum ada upload khusus"}
Aset APF Terkonfirmasi: ${apfSummaryText}

=== RINGKASAN OUTPUT PAKET LENGKAP SEBELUMNYA ===
Judul Produk: ${previousPack.productTitle}
Message Focus: ${previousPack.summary.messageFocus}
Marketing Angle: ${previousPack.summary.marketingAngle}
Hook Idea: ${previousPack.summary.hookIdea}
Communication Goal: ${previousPack.summary.communicationGoal}
CTA Utama: ${previousPack.summary.ctaText}
Editing Guidance: ${previousPack.summary.editingGuidance}

=== KONTEKS SCENE LAIN (JAGA KONTINUITAS VISUAL, NARATOR & MUSIK) ===
${neighborSections}

=== TARGET SCENE YANG AKAN DI-REGENERATE (${sceneKey.toUpperCase()}) ===
${formatSceneBrief(sceneKey, "TARGET REVISI SAAT INI")}

=== ARAHAN REVISI PENGGUNA ===
${effectiveRevision ? `Catatan Revisi untuk ${sceneKey}: "${effectiveRevision}"` : "Tidak ada catatan revisi spesifik — tingkatkan kualitas eksekusi scene ini tanpa mengubah konsep utama dan kontinuitas paket."}
`.trim();

  return { prompt, systemInstruction };
}

export function parseAndNormalizeNonUgcSingleScene(params: {
  raw: unknown;
  mode: NonUgcProductionMode;
  sceneKey: NonUgcSceneKey;
  config: NonUgcModeConfig;
  previousPack: NonUgcProductionPack;
}): NonUgcProductionPack {
  const { raw, mode, sceneKey, config, previousPack } = params;
  if (!isNonUgcProductionMode(mode)) {
    throw new Error("Mode Non-UGC tidak valid untuk regenerate scene.");
  }
  const def = NON_UGC_SCENE_DEFS[sceneKey];
  if (!def || !previousPack?.script?.[sceneKey]) {
    throw new Error(`Paket produksi sebelumnya tidak memiliki ${sceneKey} untuk mode ${mode}.`);
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Output AI regenerate ${sceneKey} bukan objek JSON yang valid.`);
  }

  const obj = raw as Record<string, any>;
  const candidateScene =
    obj.scene && typeof obj.scene === "object"
      ? obj.scene
      : obj.script && typeof obj.script === "object" && obj.script[sceneKey]
      ? obj.script[sceneKey]
      : "visualDescription" in obj || "googleFlowPrompt" in obj
      ? obj
      : null;

  if (!candidateScene || typeof candidateScene !== "object" || Array.isArray(candidateScene)) {
    throw new Error(`Output AI regenerate tidak memuat struktur 'scene' yang valid untuk ${sceneKey}.`);
  }

  // Keep creativeStrategy & audioMode locked to existing pack consistency
  const lockedConfig: NonUgcModeConfig = {
    ...config,
    creativeStrategy: previousPack.creativeStrategy || config.creativeStrategy,
    audioMode: previousPack.audioMode || config.audioMode,
    musicVibe: previousPack.musicVibe || config.musicVibe,
  };

  const normalizedScene = normalizeAndValidateNonUgcScene(candidateScene, def, mode, lockedConfig);

  const nextScript = {
    ...previousPack.script,
    [sceneKey]: normalizedScene,
  };

  const promptPropKey =
    sceneKey === "scene1" ? "scene1Prompt" : sceneKey === "scene2" ? "scene2Prompt" : "scene3Prompt";

  return {
    ...previousPack,
    script: nextScript,
    googleFlowPrompts: {
      ...previousPack.googleFlowPrompts,
      [promptPropKey]: normalizedScene.googleFlowPrompt,
    },
    generatedAt: new Date().toISOString(),
  };
}

export function resolveNonUgcPostMutationState(params: {
  mode: NonUgcProductionMode;
  nextPack: NonUgcProductionPack;
  previousOutputs: Partial<Record<NonUgcProductionMode, NonUgcProductionPack>>;
  previousStatuses: Partial<Record<VideoProductionMode, VideoProductionStatus>>;
  previousRenderMetadata: Partial<Record<VideoProductionMode, VideoRenderMetadataItem>>;
  project?: any;
}): {
  nextOutputs: Partial<Record<NonUgcProductionMode, NonUgcProductionPack>>;
  nextStatuses: Partial<Record<VideoProductionMode, VideoProductionStatus>>;
  nextRenderMetadata: Partial<Record<VideoProductionMode, VideoRenderMetadataItem>>;
  fingerprintChanged: boolean;
} {
  const { mode, nextPack, previousOutputs, previousStatuses, previousRenderMetadata, project } = params;
  const prevPack = previousOutputs?.[mode];
  const prevFingerprint = prevPack
    ? computeModeOutputFingerprint(mode, {
        ...(project || {}),
        adsInputState: {
          ...(project?.adsInputState || {}),
          nonUgcOutputs: { ...previousOutputs, [mode]: prevPack },
        },
      })
    : null;
  const nextFingerprint = computeModeOutputFingerprint(mode, {
    ...(project || {}),
    adsInputState: {
      ...(project?.adsInputState || {}),
      nonUgcOutputs: { ...previousOutputs, [mode]: nextPack },
    },
  });

  const fingerprintChanged = !prevFingerprint || prevFingerprint !== nextFingerprint;
  const nextOutputs: Partial<Record<NonUgcProductionMode, NonUgcProductionPack>> = {
    ...previousOutputs,
    [mode]: nextPack,
  };

  const nextStatuses: Partial<Record<VideoProductionMode, VideoProductionStatus>> = {
    ...previousStatuses,
  };
  const nextRenderMetadata: Partial<Record<VideoProductionMode, VideoRenderMetadataItem>> = {
    ...previousRenderMetadata,
  };

  if (fingerprintChanged) {
    nextStatuses[mode] = "prompt_generated";
    delete nextRenderMetadata[mode];
  }

  return {
    nextOutputs,
    nextStatuses,
    nextRenderMetadata,
    fingerprintChanged,
  };
}

export interface NonUgcGuardedExecutionResult<T> {
  status: "committed" | "ignored_concurrent" | "ignored_stale";
  data?: T;
}

export function createNonUgcMutationCoordinator() {
  let activeProjectId = "";
  let projectSessionToken = 0;
  const inFlightKeys = new Set<string>();
  const modeTokens: Partial<Record<NonUgcProductionMode, number>> = {};

  const buildLockKey = (projectId: string, mode: NonUgcProductionMode) => `${projectId}::${mode}`;

  return {
    setActiveProject(projectId: string) {
      if (activeProjectId !== projectId) {
        activeProjectId = projectId;
        projectSessionToken += 1;
        inFlightKeys.clear();
      }
    },
    getActiveProjectId() {
      return activeProjectId;
    },
    isBusy(projectId: string, mode: NonUgcProductionMode) {
      return inFlightKeys.has(buildLockKey(projectId, mode));
    },
    async run<T>(params: {
      projectId: string;
      mode: NonUgcProductionMode;
      execute: () => Promise<T>;
      persist: (validated: T) => Promise<boolean | void> | boolean | void;
      commit: (validated: T) => void;
    }): Promise<NonUgcGuardedExecutionResult<T>> {
      const { projectId, mode, execute, persist, commit } = params;
      if (!activeProjectId) {
        activeProjectId = projectId;
      }
      const lockKey = buildLockKey(projectId, mode);
      if (inFlightKeys.has(lockKey)) {
        return { status: "ignored_concurrent" };
      }

      const capturedProjectId = projectId;
      const capturedSession = projectSessionToken;
      const nextToken = (modeTokens[mode] || 0) + 1;
      modeTokens[mode] = nextToken;
      inFlightKeys.add(lockKey);

      try {
        const validated = await execute();
        if (
          activeProjectId !== capturedProjectId ||
          projectSessionToken !== capturedSession ||
          modeTokens[mode] !== nextToken
        ) {
          return { status: "ignored_stale" };
        }

        const persistResult = await Promise.resolve(persist(validated));
        if (persistResult === false) {
          throw new Error("Gagal menyimpan hasil produksi video ke proyek.");
        }

        if (
          activeProjectId !== capturedProjectId ||
          projectSessionToken !== capturedSession ||
          modeTokens[mode] !== nextToken
        ) {
          return { status: "ignored_stale" };
        }

        commit(validated);
        return { status: "committed", data: validated };
      } finally {
        inFlightKeys.delete(lockKey);
      }
    },
  };
}

export function buildNonUgcSceneScriptText(
  scene: NonUgcSceneOutput,
  pack?: Pick<NonUgcProductionPack, "mode" | "audioMode" | "musicVibe">,
  fallbackConfig?: Pick<NonUgcModeConfig, "audioMode" | "musicVibe">
): string {
  const cleanSpoken = toScalarString(scene.spokenScript, "").replace(/^"+|"+$/g, "").trim();
  const effectiveAudioMode: NonUgcAudioMode =
    pack?.audioMode || fallbackConfig?.audioMode || (cleanSpoken ? "voiceover_id" : "music_sfx_only");
  const hasVoiceover = effectiveAudioMode === "voiceover_id" && Boolean(cleanSpoken);
  const cues = resolveNonUgcSceneAudioCues({
    mode: pack?.mode || "product_led",
    audioMode: effectiveAudioMode,
    audioDirection: scene.audioDirection,
    musicDirection: scene.musicDirection,
    sfxDirection: scene.sfxDirection,
    musicVibe: pack?.musicVibe || fallbackConfig?.musicVibe,
  });

  return [
    scene.title,
    `Durasi: ${scene.durationSeconds} detik (${scene.objective})`,
    `Visual: ${scene.visualDescription}`,
    `Kamera: ${scene.cameraDirection}`,
    hasVoiceover ? `Voiceover: "${cleanSpoken}"` : "Audio: Musik & SFX (Tanpa Voiceover)",
    hasVoiceover ? "" : "Naskah Audio: Tanpa narasi",
    `Teks Overlay (Editing): "${scene.overlayText}"`,
    scene.subtitleText ? `Subtitle: "${scene.subtitleText}"` : "",
    `Arahan Audio: ${cues.audioDirectionSummary}`,
    `Arahan Musik: ${cues.musicDirection}`,
    `Arahan SFX: ${cues.sfxDirection}`,
    `Catatan Editing: ${scene.editingNotes}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildNonUgcAllImagePromptsText(pack: NonUgcProductionPack): string {
  const scenes = [pack.script.scene1, pack.script.scene2, pack.script.scene3];
  return scenes
    .map((scene, idx) => `=== SCENE ${idx + 1} IMAGE PROMPT (${scene.objective}) ===\n${scene.imagePrompt}`)
    .join("\n\n");
}

export function buildNonUgcAllVideoPromptsText(
  pack: NonUgcProductionPack,
  fallbackConfig?: Pick<NonUgcModeConfig, "audioMode" | "musicVibe" | "cameraDirection">
): string {
  const scenes = [pack.script.scene1, pack.script.scene2, pack.script.scene3];
  return scenes
    .map(
      (scene, idx) =>
        `=== GOOGLE FLOW VIDEO PROMPT SCENE ${idx + 1} (${scene.objective}) ===\n${buildNonUgcSceneVideoPrompt(
          scene,
          pack,
          fallbackConfig
        )}`
    )
    .join("\n\n");
}

export function buildNonUgcFullPackText(
  pack: NonUgcProductionPack,
  fallbackConfig?: Pick<NonUgcModeConfig, "audioMode" | "musicVibe" | "cameraDirection">
): string {
  const modeLabel = VIDEO_PRODUCTION_MODES[pack.mode].label;
  const strategyLabel = CREATIVE_STRATEGIES[pack.creativeStrategy]?.label || pack.creativeStrategy;
  const scenes = [pack.script.scene1, pack.script.scene2, pack.script.scene3];
  return [
    `PAKET PRODUKSI VIDEO ADS (${modeLabel})`,
    `Produk: ${pack.productTitle}`,
    `Strategi Kreatif: ${strategyLabel}`,
    `Format: ${pack.aspectRatio} | Total Durasi: ${pack.totalDurationSeconds} detik (${pack.sceneCount} Scene)`,
    `CTA Utama: ${pack.summary.ctaText}`,
    "",
    ...scenes.flatMap((scene) => [
      `--- ${scene.title} ---`,
      buildNonUgcSceneScriptText(scene, pack, fallbackConfig),
      `Prompt Image: ${scene.imagePrompt}`,
      `Prompt Video Google Flow: ${buildNonUgcSceneVideoPrompt(scene, pack, fallbackConfig)}`,
      "",
    ]),
  ]
    .join("\n")
    .trim();
}

export function resolveInitialVideoMode(adsInputState: any): VideoProductionMode {
  if (isVideoProductionMode(adsInputState?.activeVideoMode)) {
    return adsInputState.activeVideoMode;
  }
  return "human_led";
}

export function resolveSelectedVideoPackMode(adsInputState: any): VideoProductionMode {
  if (isVideoProductionMode(adsInputState?.selectedVideoPackMode)) {
    return adsInputState.selectedVideoPackMode;
  }
  if (isVideoProductionMode(adsInputState?.activeVideoMode)) {
    return adsInputState.activeVideoMode;
  }
  return "human_led";
}

export function computeModeOutputFingerprint(mode: VideoProductionMode, project: any): string | null {
  const ads = project?.adsInputState ?? {};
  if (mode === "human_led") {
    const ugc = ads?.ugcOutput || project?.ugcOutput;
    if (ugc?.script) {
      return contextFingerprint({
        kind: "ugc_output",
        formatMode: ugc.formatMode ?? "3_scene",
        digitalProductTitle: ugc.digitalProductTitle ?? "",
        characterProfile: ugc.characterProfile ?? null,
        characterReferenceImagePrompt: ugc.characterReferenceImagePrompt ?? "",
        sceneVisualPrompts: ugc.sceneVisualPrompts ?? null,
        googleFlowPrompts: ugc.googleFlowPrompts ?? null,
        script: ugc.script,
      });
    }
    const legacyRaw =
      ads?.generatedVideoDirections ||
      project?.generatedVideoDirections ||
      project?.copyDirection?.output?.videoScripts ||
      project?.marketingAngles?.output?.videoScripts;
    if (Array.isArray(legacyRaw) && legacyRaw.length > 0) {
      return contextFingerprint({
        kind: "legacy_video_directions",
        items: legacyRaw,
      });
    }
    return null;
  }

  const nonUgcPack: NonUgcProductionPack | undefined = ads?.nonUgcOutputs?.[mode];
  if (!nonUgcPack?.script?.scene1) return null;
  return contextFingerprint({
    kind: "non_ugc_pack",
    mode: nonUgcPack.mode,
    creativeStrategy: nonUgcPack.creativeStrategy,
    audioMode: nonUgcPack.audioMode,
    productTitle: nonUgcPack.productTitle,
    summary: nonUgcPack.summary,
    script: nonUgcPack.script,
    googleFlowPrompts: nonUgcPack.googleFlowPrompts,
  });
}

export function resolveModeProductionStatus(
  mode: VideoProductionMode,
  project: any
): VideoProductionStatus {
  const ads = project?.adsInputState ?? {};
  const explicitStatus = ads?.videoProductionStatuses?.[mode];
  const renderMeta: VideoRenderMetadataItem | undefined = ads?.videoRenderMetadata?.[mode];
  const currentFingerprint = computeModeOutputFingerprint(mode, project);

  const isRenderConfirmedForCurrentOutput = Boolean(
    explicitStatus === "video_rendered" &&
      currentFingerprint &&
      renderMeta?.outputFingerprint &&
      renderMeta.outputFingerprint === currentFingerprint
  );

  if (mode === "human_led") {
    const hasUgc = Boolean(ads?.ugcOutput?.script || project?.ugcOutput?.script);
    const legacyRaw =
      ads?.generatedVideoDirections ||
      project?.generatedVideoDirections ||
      project?.copyDirection?.output?.videoScripts ||
      project?.marketingAngles?.output?.videoScripts;
    const hasLegacyQuick = Array.isArray(legacyRaw) && legacyRaw.length > 0;
    if (isRenderConfirmedForCurrentOutput && (hasUgc || hasLegacyQuick)) return "video_rendered";
    if (hasUgc) return "prompt_generated";
    if (hasLegacyQuick) return "script_generated";
    return "not_generated";
  }

  const nonUgcPack = ads?.nonUgcOutputs?.[mode];
  const hasPack = Boolean(nonUgcPack?.script?.scene1);
  if (isRenderConfirmedForCurrentOutput && hasPack) return "video_rendered";
  if (hasPack) return "prompt_generated";
  return "not_generated";
}

export interface CampaignVideoPackResolution {
  selectedMode: VideoProductionMode;
  modeLabel: string;
  creativeStrategy?: CreativeStrategyId;
  creativeStrategyLabel?: string;
  status: VideoProductionStatus;
  hasOutput: boolean;
  items: Array<{
    id: string;
    title: string;
    production_mode: VideoProductionMode;
    creative_strategy?: CreativeStrategyId;
    status: VideoProductionStatus;
    hook_script: string;
    visual_pacing: string;
    persona: string;
    full_script?: string;
    scenes?: Array<{
      sceneKey: string;
      title: string;
      objective: string;
      durationSeconds: number;
      visualDescription: string;
      spokenScript: string;
      overlayText: string;
      imagePrompt?: string;
      googleFlowPrompt?: string;
    }>;
  }>;
}

export function resolveCampaignPackVideoAds(project: any): CampaignVideoPackResolution {
  const ads = project?.adsInputState ?? {};
  const selectedMode = resolveSelectedVideoPackMode(ads);
  const modeLabel = VIDEO_PRODUCTION_MODES[selectedMode].label;
  const status = resolveModeProductionStatus(selectedMode, project);
  const productName =
    readOffer(project)?.title ||
    project?.initialProductData?.productName ||
    project?.name ||
    "Produk Digital";

  if (selectedMode === "human_led") {
    const ugc = ads?.ugcOutput || project?.ugcOutput;
    if (ugc?.script) {
      const candidateKeys: Array<"scene1" | "scene2" | "scene3"> =
        ugc.formatMode === "2_scene"
          ? ["scene1", "scene2"]
          : !ugc.formatMode && ugc.script?.scene1 && ugc.script?.scene2 && !ugc.script?.scene3
          ? ["scene1", "scene2"]
          : ["scene1", "scene2", "scene3"];

      const presentKeys = candidateKeys.filter((key) => Boolean(ugc.script?.[key]));
      const sceneKeys = presentKeys.length > 0 ? presentKeys : candidateKeys;

      const scenes = sceneKeys.map((key) => {
        const s = ugc.script?.[key] || {};
        return {
          sceneKey: key,
          title: s.title || `Scene ${key.replace("scene", "")}`,
          objective: s.objective || (key === "scene1" ? "Hook" : key === "scene2" ? "Solution" : "CTA"),
          durationSeconds: 8,
          visualDescription: s.visualDescription || "",
          spokenScript: s.audioScript || "",
          overlayText: s.onScreenText || s.subtitleText || "",
          imagePrompt: ugc.sceneVisualPrompts?.[`${key}ReferenceImagePrompt`],
          googleFlowPrompt: ugc.googleFlowPrompts?.[`${key}Prompt`] || s.googleFlowPrompt,
        };
      });

      const actualSceneCount = scenes.length;
      const totalDurationSeconds = scenes.reduce((sum, sc) => sum + (sc.durationSeconds || 8), 0);

      const fullScript = scenes
        .map((sc) => `[${sc.title}]\nVO/Dialog: ${sc.spokenScript}\nOverlay: ${sc.overlayText}\nVisual: ${sc.visualDescription}`)
        .join("\n\n");

      return {
        selectedMode: "human_led",
        modeLabel,
        status,
        hasOutput: true,
        items: [
          {
            id: "ugc_flow_pack",
            title: `Human Led (UGC ${actualSceneCount}-Scene) - ${ugc.digitalProductTitle || productName}`,
            production_mode: "human_led",
            status,
            hook_script: ugc.script?.scene1?.audioScript || ugc.script?.scene1?.onScreenText || "Hook 8 detik pertama",
            visual_pacing: `${actualSceneCount} Scene x 8 Detik (${totalDurationSeconds}s Total, 9:16 Google Flow)`,
            persona: ugc.characterProfile?.name || "Kreator Video UGC",
            full_script: fullScript,
            scenes,
          },
        ],
      };
    }

    const legacyRaw =
      ads?.generatedVideoDirections ||
      project?.generatedVideoDirections ||
      project?.copyDirection?.output?.videoScripts ||
      project?.marketingAngles?.output?.videoScripts;

    if (Array.isArray(legacyRaw) && legacyRaw.length > 0) {
      return {
        selectedMode: "human_led",
        modeLabel,
        status,
        hasOutput: true,
        items: legacyRaw.map((v: any, idx: number) => ({
          id: v.id || `video_${idx + 1}`,
          title: v.title || `Video Ad Script ${idx + 1} - ${productName}`,
          production_mode: "human_led",
          status,
          hook_script: v.hookScript || v.hook || "Hook pembuka 2 detik pertama",
          visual_pacing: v.pacing || v.visualPacing || "Fast-paced 9:16 mobile cuts",
          persona: v.persona || "Presenter / Kreator Video",
          full_script: v.fullScript || v.script || undefined,
        })),
      };
    }

    return {
      selectedMode: "human_led",
      modeLabel,
      status: "not_generated",
      hasOutput: false,
      items: [],
    };
  }

  const nonUgcPack: NonUgcProductionPack | undefined = ads?.nonUgcOutputs?.[selectedMode];
  if (!nonUgcPack?.script?.scene1) {
    return {
      selectedMode,
      modeLabel,
      creativeStrategy: ads?.nonUgcConfigs?.[selectedMode]?.creativeStrategy,
      creativeStrategyLabel: ads?.nonUgcConfigs?.[selectedMode]?.creativeStrategy
        ? CREATIVE_STRATEGIES[ads.nonUgcConfigs[selectedMode].creativeStrategy as CreativeStrategyId]?.label
        : undefined,
      status: "not_generated",
      hasOutput: false,
      items: [],
    };
  }

  const modeCfg = ads?.nonUgcConfigs?.[selectedMode];
  const scenesList = [nonUgcPack.script.scene1, nonUgcPack.script.scene2, nonUgcPack.script.scene3].map((sc) => ({
    sceneKey: sc.sceneKey,
    title: sc.title,
    objective: sc.objective,
    durationSeconds: sc.durationSeconds,
    visualDescription: sc.visualDescription,
    spokenScript: sc.spokenScript,
    overlayText: sc.overlayText,
    imagePrompt: sc.imagePrompt,
    googleFlowPrompt: buildNonUgcSceneVideoPrompt(sc, nonUgcPack, modeCfg),
  }));
  const personaLabel =
    selectedMode === "motion_led"
      ? "Tanpa Talent (Motion Graphic & Tipografi)"
      : modeCfg?.talentPresence === "optional_character" && modeCfg?.talentDescription
      ? modeCfg.talentDescription
      : modeCfg?.talentPresence === "hands_only"
      ? "Hands-Only Demo (Tanpa Wajah)"
      : "Tanpa Talent (Visual Produk / Cerita + Audio)";

  return {
    selectedMode,
    modeLabel,
    creativeStrategy: nonUgcPack.creativeStrategy,
    creativeStrategyLabel: CREATIVE_STRATEGIES[nonUgcPack.creativeStrategy]?.label,
    status,
    hasOutput: true,
    items: [
      {
        id: `${selectedMode}_pack`,
        title: `${modeLabel} — ${nonUgcPack.productTitle || productName}`,
        production_mode: selectedMode,
        creative_strategy: nonUgcPack.creativeStrategy,
        status,
        hook_script:
          nonUgcPack.script.scene1.spokenScript ||
          nonUgcPack.script.scene1.overlayText ||
          nonUgcPack.summary.hookIdea,
        visual_pacing: `3 Scene x 8 Detik (24s Total, 9:16) — ${CREATIVE_STRATEGIES[nonUgcPack.creativeStrategy]?.label || ""}`.trim(),
        persona: personaLabel,
        full_script: buildNonUgcFullPackText(nonUgcPack, modeCfg),
        scenes: scenesList,
      },
    ],
  };
}
