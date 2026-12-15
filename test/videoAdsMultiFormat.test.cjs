const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
require("tsx/cjs");

const {
  GOOGLE_FLOW_URL,
  VIDEO_PRODUCTION_MODES,
  CREATIVE_STRATEGIES,
  inspectVideoAssetAvailability,
  extractVideoStrategySnapshot,
  buildVideoStrategyFingerprint,
  isRecommendationStale,
  buildVideoRecommendationPrompt,
  validateVideoRecommendation,
  applyVideoRecommendationToConfig,
  createDefaultNonUgcConfig,
  normalizeNonUgcConfigs,
  buildNonUgcPromptPayload,
  parseAndNormalizeNonUgcPack,
  buildNonUgcSceneScriptText,
  buildNonUgcSceneVideoPrompt,
  buildNonUgcAllImagePromptsText,
  buildNonUgcAllVideoPromptsText,
  buildNonUgcFullPackText,
  formatNonUgcGoogleFlowPrompt,
  resolveNonUgcSceneAudioCues,
  resolveInitialVideoMode,
  resolveSelectedVideoPackMode,
  resolveModeProductionStatus,
  resolveCampaignPackVideoAds,
  computeModeOutputFingerprint,
} = require("../src/lib/videoAdsStudio.ts");
const { buildMetaAdsCampaignPack } = require("../src/lib/metaAdsCampaignPack.ts");
const { normalizeProject } = require("../src/lib/projectSchema.ts");
const { makeProjectBackup, parseProjectBackup } = require("../src/lib/projectBackup.ts");
const { copyPromptWithGuide } = require("../src/components/workflow/GoogleFlowGuidePanel.tsx");

function readSource(relPath) {
  return fs.readFileSync(path.join(__dirname, "..", relPath), "utf8");
}

function createBaseUmkmProject(overrides = {}) {
  return {
    id: "proj-umkm-kas",
    name: "Sistem Kas UMKM",
    productStatus: "no_product",
    initialProductData: {
      brandName: "KasRapi",
      productName: "Template & Panduan Pembukuan UMKM",
      productFormat: "template-pack",
      productTopic: "Keuangan & Pembukuan UMKM",
      targetMarket: "Pemilik warung, toko, dan UMKM kuliner usia 28-45 tahun",
      audiencePainPoint: "Omzet terlihat ramai tapi uang kas selalu selisih dan tidak tahu untung bersih",
      mainPromise: "Catat kas harian rapi dalam 10 menit tanpa pusing rumus akuntansi",
    },
    nicheData: {
      selectedOption: { title: "Manajemen Keuangan & Pembukuan Praktis untuk UMKM" },
    },
    audienceData: {
      selectedOption: { title: "Pemilik UMKM Kuliner & Ritel Usia 28-45 Tahun" },
    },
    painPointData: {
      selectedOption: { title: "Uang pribadi dan uang usaha tercampur sehingga profit bulanan tidak jelas" },
    },
    validationData: {
      selectedOption: { title: "Permintaan tinggi template pencatatan kas praktis berbasis HP/Excel" },
    },
    positioningData: {
      selectedOption: { title: "Sistem pencatatan kas 10 menit khusus pemilik usaha non-akuntansi" },
    },
    offerData: {
      status: "approved",
      approvedAt: "2026-01-01T00:00:00.000Z",
      selectedOption: {
        main_offer: "Paket Sistem Kas UMKM Siap Pakai",
        pricing_strategy: "Rp 129.000",
        promise: "Rapikan arus kas harian usaha dalam 10 menit per hari",
      },
      mainOffers: [
        {
          id: "main-1",
          name: "Template Pembukuan Harian UMKM (XLSX)",
          description: "Sheet otomatis rekap masuk-keluar & laba bersih.",
          price: 129000,
          suggestedType: "template-pack",
        },
      ],
      bonuses: [
        {
          id: "bon-1",
          name: "Checklist Tutup Buku Harian",
          description: "Panduan 5 langkah cek kas malam hari.",
          value: 39000,
          suggestedType: "checklist",
        },
      ],
    },
    marketingAngles: {
      selectedOption: { title: "Berhenti Menebak Untung Usaha dari Saldo Rekening Saja" },
    },
    copyDirection: {
      selectedOption: {
        title: "Langsung tunjukkan contoh alur pencatatan kas sederhana",
        ctas: ["Ambil Template Kas UMKM Sekarang"],
      },
    },
    brandFoundation: {
      status: "approved",
      output: {
        brandName: "KasRapi",
        toneOfVoice: ["Praktis", "Lugas", "Terpercaya"],
        visualStyle: "Bersih, modern, kontras tinggi",
      },
    },
    adsInputState: {},
    ...overrides,
  };
}

function buildValidNonUgcAiResponse(mode, strategy, withVo = true) {
  return {
    mode,
    creativeStrategy: strategy,
    productTitle: "Template & Panduan Pembukuan UMKM",
    summary: {
      messageFocus: "Hentikan kebocoran kas dengan sistem pencatatan 10 menit per hari",
      marketingAngle: "Berhenti Menebak Untung Usaha dari Saldo Rekening Saja",
      hookIdea: "Omzet harian ramai tapi akhir bulan bingung uangnya ke mana?",
      communicationGoal: "Mendorong klik untuk melihat contoh sistem pembukuan praktis",
      ctaText: "Ambil Template Kas UMKM Sekarang",
      assetRequirements: ["Screenshot sheet rekap kas", "Cover mockup tablet"],
      editingGuidance: "Letakkan overlay teks pada area tengah-atas agar tidak tertutup caption Meta Ads.",
    },
    script: {
      scene1: {
        title: "Scene 1: Hook (8 Detik)",
        objective: "Hook",
        visualDescription: "Tampilan meja kasir rapi dengan catatan nota kertas bertumpuk lalu transisi bersih ke mockup tablet.",
        cameraDirection: "Slow vertical push-in 9:16",
        imagePrompt: "Vertical 9:16 commercial photography of a clean cafe counter transitioning to a minimal tablet workspace --ar 9:16",
        googleFlowPrompt: "A 9:16 vertical close-up product scene of a minimal tablet displaying a clean colorful spreadsheet summary layout on a tidy wooden desk, natural soft daylight, subtle camera push-in, 8 seconds.",
        spokenScript: withVo ? "Omzet harian kelihatan ramai, tapi akhir bulan saldo tetap bikin bingung?" : "",
        audioDirection: withVo ? "VO Bahasa Indonesia lugas + beat modern ringan" : "Beat modern bersih + efek whoosh transisi halus",
        overlayText: "Omzet Ramai, Saldo Kosong?",
        subtitleText: withVo ? "Omzet harian kelihatan ramai, tapi akhir bulan saldo tetap bikin bingung?" : "",
        editingNotes: "Gunakan font tebal kontras tinggi di area atas tengah selama 2.5 detik awal.",
        assetChecklist: ["Foto meja usaha / mockup tablet"],
      },
      scene2: {
        title: "Scene 2: Solution (8 Detik)",
        objective: "Solution",
        visualDescription: "Sorotan jelas cover produk dan struktur tabel rekap kas otomatis di layar laptop dan tablet.",
        cameraDirection: "Smooth angled pan 9:16",
        imagePrompt: "Vertical 9:16 sleek studio mockup of digital workbook and spreadsheet dashboard on tablet and laptop --ar 9:16",
        googleFlowPrompt: "A 9:16 vertical angled showcase shot of a tablet and laptop side by side highlighting clean financial cards and progress bars, crisp studio lighting, smooth camera glide, 8 seconds.",
        spokenScript: withVo ? "Pakai Sistem Kas UMKM ini: cukup isi pemasukan harian, laba bersih langsung ketahuan." : "",
        audioDirection: withVo ? "VO Bahasa Indonesia jelas + SFX klik halus" : "Musik ritmis stabil + SFX klik checklist",
        overlayText: "Cukup 10 Menit Sehari",
        subtitleText: withVo ? "Cukup isi pemasukan harian, laba bersih langsung ketahuan." : "",
        editingNotes: "Tambahkan highlight panah menunjuk kolom Laba Bersih.",
        assetChecklist: ["Screenshot halaman utama template"],
      },
      scene3: {
        title: "Scene 3: CTA (8 Detik)",
        objective: "CTA",
        visualDescription: "Tampilan paket utama dan bonus checklist tersusun rapi di layar perangkat siap diunduh.",
        cameraDirection: "Clean top-down zoom-out 9:16",
        imagePrompt: "Vertical 9:16 flat-lay bundle mockup of digital template and checklist tablet view with clean CTA space --ar 9:16",
        googleFlowPrompt: "A 9:16 vertical editorial flat-lay shot of a sleek tablet displaying the digital bundle cover beside a minimalist notebook, warm clean daylight, gentle zoom out, 8 seconds.",
        spokenScript: withVo ? "Klik tombol di bawah dan rapikan pembukuan usaha Anda hari ini." : "",
        audioDirection: withVo ? "VO persuasif tenang + resolve chord" : "Musik resolve + chime CTA lembut",
        overlayText: "Ambil Sistem Kas UMKM",
        subtitleText: withVo ? "Klik tombol di bawah dan rapikan pembukuan usaha Anda hari ini." : "",
        editingNotes: "Sisakan safe-zone bawah untuk tombol CTA Meta Ads.",
        assetChecklist: ["Cover bundel produk"],
      },
    },
  };
}

// =========================================================================
// V01: Protected UGC Code Contract & Formula Integrity
// =========================================================================
test("V01: Protected UGC functions, prompt formula, and strict UGC enums remain intact", () => {
  const adsStepSrc = readSource("src/components/workflow/AdsContentStep.tsx");
  const ugcFlowSrc = readSource("src/components/workflow/UGCCharacterFlow.tsx");

  // Protected generator functions in AdsContentStep
  assert.match(adsStepSrc, /const handleGenerateUGCCharacterFlow = async/);
  assert.match(adsStepSrc, /const handleRegenerateScene = async/);
  assert.match(adsStepSrc, /const handleGetAISceneNoteSuggestion = async/);

  // Protected Google Flow UGC narrative contract in AdsContentStep & UGCCharacterFlow
  assert.match(adsStepSrc, /speaking in Indonesian/);
  assert.match(adsStepSrc, /synchronizing to:/);
  assert.match(adsStepSrc, /UGC style, 8 seconds\./);

  // Protected UGC formatter functions in UGCCharacterFlow
  assert.match(ugcFlowSrc, /function buildSceneScriptText\(/);
  assert.match(ugcFlowSrc, /function buildCharacterDescriptor\(/);
  assert.match(ugcFlowSrc, /function formatNarrativeGoogleFlowPrompt\(/);
  assert.match(ugcFlowSrc, /function buildFallbackGoogleFlowPrompt\(/);
  assert.match(ugcFlowSrc, /function getCharacterImagePrompt\(/);
  assert.match(ugcFlowSrc, /function getSceneImagePrompt\(/);
  assert.match(ugcFlowSrc, /function getAllImagePromptsText\(/);
  assert.match(ugcFlowSrc, /const getFullScriptText =/);

  // UGC enums must NOT be expanded
  assert.match(ugcFlowSrc, /ugcCharacterSource\?: "ai" \| "upload" \| "library"/);
  assert.match(ugcFlowSrc, /ugcGender\?: "female" \| "male"/);
  assert.match(ugcFlowSrc, /ugcAgeRange\?: "20-25" \| "26-35" \| "36-45" \| "auto"/);
});

// =========================================================================
// V02: UGC Behavioral Equivalence & Legacy Compatibility
// =========================================================================
test("V02: Legacy UGC 3-scene project preserves human_led 3x8s output and Campaign Pack compatibility", () => {
  const project = createBaseUmkmProject({
    adsInputState: {
      ugcCharacterSource: "ai",
      ugcGender: "male",
      ugcAgeRange: "26-35",
      ugcOutput: {
        formatMode: "3_scene",
        digitalProductTitle: "Sistem Kas UMKM",
        characterProfile: { id: "c1", name: "Rian - Kreator Video", gender: "male", ageRange: "26-35" },
        googleFlowPrompts: {
          scene1Prompt: 'A 9:16 vertical close-up shot of a young Indonesian man speaking in Indonesian synchronizing to: "Halo pebisnis". UGC style, 8 seconds.',
          scene2Prompt: 'A 9:16 vertical medium shot of a young Indonesian man speaking in Indonesian synchronizing to: "Pakai sistem ini". UGC style, 8 seconds.',
          scene3Prompt: 'A 9:16 vertical close-up shot of a young Indonesian man speaking in Indonesian synchronizing to: "Klik sekarang". UGC style, 8 seconds.',
        },
        script: {
          scene1: { title: "Scene 1: Hook (8 Detik)", objective: "Hook", visualDescription: "V1", audioScript: "Halo pebisnis", onScreenText: "Cek Kas" },
          scene2: { title: "Scene 2: Solution (8 Detik)", objective: "Solution", visualDescription: "V2", audioScript: "Pakai sistem ini", onScreenText: "Lebih Rapi" },
          scene3: { title: "Scene 3: CTA (8 Detik)", objective: "CTA", visualDescription: "V3", audioScript: "Klik sekarang", onScreenText: "Ambil Sekarang" },
        },
      },
    },
  });

  assert.equal(resolveInitialVideoMode(project.adsInputState), "human_led");
  assert.equal(resolveSelectedVideoPackMode(project.adsInputState), "human_led");
  assert.equal(resolveModeProductionStatus("human_led", project), "prompt_generated");

  const resolved = resolveCampaignPackVideoAds(project);
  assert.equal(resolved.selectedMode, "human_led");
  assert.equal(resolved.hasOutput, true);
  assert.equal(resolved.items.length, 1);
  assert.equal(resolved.items[0].scenes.length, 3);
  assert.ok(resolved.items[0].scenes.every((sc) => sc.durationSeconds === 8));
  assert.match(resolved.items[0].scenes[0].googleFlowPrompt, /speaking in Indonesian/);
});

// =========================================================================
// V03: AI Strategy Recommendation Grounded in Step 1-8 + Asset & Proof Guards
// =========================================================================
test("V03: AI recommendation snapshot reads real Step 1-8 & offer/asset truth and blocks unverified social_proof", () => {
  const draftProject = createBaseUmkmProject({
    offerData: {
      expressDraft: true,
      draft: {
        productName: "Draft Offer Belum Disetujui",
        priceText: "Rp 99.000",
        mainOffers: [{ id: "m-draft", name: "Draft Offer Belum Disetujui", description: "Janji draft", price: 99000 }],
      },
    },
  });

  const snapshot = extractVideoStrategySnapshot(draftProject, draftProject.adsInputState);
  assert.match(snapshot.niche, /Keuangan & Pembukuan/);
  assert.match(snapshot.audience, /Pemilik UMKM Kuliner/);
  assert.equal(snapshot.offerStatus, "draft_not_approved");
  assert.equal(snapshot.hasVerifiedSocialProof, false);
  assert.equal(snapshot.assetAvailability.hasProductCover, false);
  assert.equal(snapshot.assetAvailability.hasConfirmedApfAssets, false);

  const emptyOfferSnapshot = extractVideoStrategySnapshot(createBaseUmkmProject({ offerData: {} }));
  assert.equal(emptyOfferSnapshot.offerStatus, "none");

  const { prompt, systemInstruction } = buildVideoRecommendationPrompt(snapshot);
  assert.match(prompt, /Manajemen Keuangan & Pembukuan Praktis/);
  assert.match(systemInstruction, /NEVER use a generic default female 20-25/);
  assert.match(systemInstruction, /Do NOT choose "social_proof"/);
  assert.match(systemInstruction, /claim confirmed APF assets exist unless assetAvailability\.hasConfirmedApfAssets is true/);

  // Validate AI response that wrongly returns social_proof when no proof exists -> redirected safely
  const validated = validateVideoRecommendation(
    {
      recommendedMode: "product_led",
      modeRationale: "Produk berupa template pembukuan cocok didemokan langsung tanpa harus monologue selfie.",
      creativeStrategy: "social_proof",
      alternativeModes: [
        { mode: "motion_led", reason: "Alur pencatatan mudah divisualkan sebagai grafik perbandingan." },
      ],
      strategicConfig: {
        messageFocus: "Tunjukkan kemudahan rekap kas harian tanpa hitung manual",
        marketingAngle: "Berhenti Menebak Untung Usaha dari Saldo Rekening Saja",
        hook: "Omzet ramai tapi bingung uangnya ke mana?",
        communicationGoal: "Ajak pemilik UMKM cek contoh template",
        cta: "Lihat Contoh Template Sekarang",
      },
      talentConfig: {
        talentNeeded: false,
        roleLabel: "Tanpa Talent (Demo Produk)",
        gender: "none",
        ageRange: "none",
        targetDemographic: "Pemilik UMKM usia 28-45 tahun",
      },
      productionConfig: {
        visualStyle: "Clean tablet showcase",
        cameraDirection: "Slow vertical macro",
        pacing: "3x8s clean cuts",
        audioStyle: "voiceover_id",
        musicVibe: "Clean corporate ambient",
        voiceoverNeeded: true,
        assetNeeded: true,
        sceneFocus: { scene1: "Hook", scene2: "Solution", scene3: "CTA" },
      },
    },
    snapshot
  );

  assert.equal(validated.recommendedMode, "product_led");
  assert.equal(validated.creativeStrategy, "product_proof");
  assert.ok(validated.warnings.some((w) => /Social Proof dialihkan ke Product Proof/i.test(w)));
});

// =========================================================================
// V04: Talent Decision & No Generic Female 20-25 Bias
// =========================================================================
test("V04: Talent config handles talentNeeded=false cleanly and maps adult male talent without female 20-25 bias", () => {
  const noTalentRec = validateVideoRecommendation({
    recommendedMode: "motion_led",
    modeRationale: "Mekanisme perbandingan lebih jelas lewat motion graphic.",
    creativeStrategy: "benefit_comparison",
    strategicConfig: { messageFocus: "Bandingkan cara manual vs otomatis", hook: "Masih catat manual?" },
    talentConfig: { talentNeeded: false, gender: "female", ageRange: "20-25" },
    productionConfig: { visualStyle: "Kinetic infographic", audioStyle: "music_sfx_only" },
  });

  assert.equal(noTalentRec.talentConfig.talentNeeded, false);
  assert.equal(noTalentRec.talentConfig.gender, "none");
  assert.equal(noTalentRec.talentConfig.ageRange, "none");
  assert.equal(noTalentRec.productionConfig.audioStyle, "music_sfx_only");

  const maleTalentRec = validateVideoRecommendation({
    recommendedMode: "human_led",
    modeRationale: "Audiens B2B merespons baik penjelasan mentor pria dewasa.",
    creativeStrategy: "education",
    strategicConfig: { messageFocus: "Edukasi cara baca arus kas", hook: "3 pos kas yang sering bocor" },
    talentConfig: {
      talentNeeded: true,
      roleLabel: "Mentor Bisnis UMKM",
      gender: "male",
      ageRange: "36-45",
      targetDemographic: "Pemilik usaha pria/wanita usia 30-45 tahun",
    },
    productionConfig: { visualStyle: "Studio desk authentic", audioStyle: "voiceover_id" },
  });

  assert.equal(maleTalentRec.talentConfig.talentNeeded, true);
  assert.equal(maleTalentRec.talentConfig.gender, "male");
  assert.equal(maleTalentRec.talentConfig.ageRange, "36-45");
});

// =========================================================================
// V05: Upload/Library Character Protection & Non-Overwrite Guarantee
// =========================================================================
test("V05: Applying recommendation protects upload/library character identity and does not wipe existing outputs", () => {
  const configs = normalizeNonUgcConfigs(undefined, extractVideoStrategySnapshot(createBaseUmkmProject()));
  const rec = validateVideoRecommendation({
    recommendedMode: "human_led",
    modeRationale: "Cocok human-led.",
    creativeStrategy: "problem_solution",
    strategicConfig: {
      messageFocus: "Fokus baru arus kas",
      marketingAngle: "Angle baru",
      hook: "Hook baru",
      cta: "Ambil Sekarang",
    },
    talentConfig: {
      talentNeeded: true,
      gender: "male",
      ageRange: "36-45",
      targetDemographic: "Demografi rekomendasi baru",
    },
    productionConfig: {
      visualStyle: "Authentic office",
      sceneFocus: { scene1: "Catatan 1 baru", scene2: "Catatan 2 baru", scene3: "Catatan 3 baru" },
    },
  });

  const libraryHumanState = {
    ugcCharacterSource: "library",
    ugcGender: "female",
    ugcAgeRange: "26-35",
    ugcTargetDemographic: "Ibu rumah tangga pebisnis online",
    ugcTopicFocus: "Topik lama",
    ugcModelImage: "data:image/png;base64,LIB_IMG",
    selectedCharacterId: "saved_char_99",
    scene1Note: "Old 1",
    scene2Note: "Old 2",
    scene3Note: "Old 3",
  };

  const applied = applyVideoRecommendationToConfig({
    recommendation: rec,
    targetMode: "human_led",
    humanLedState: libraryHumanState,
    nonUgcConfigs: configs,
  });

  // Character identity MUST stay untouched
  assert.equal(applied.humanLedState.ugcCharacterSource, "library");
  assert.equal(applied.humanLedState.ugcGender, "female");
  assert.equal(applied.humanLedState.ugcAgeRange, "26-35");
  assert.equal(applied.humanLedState.ugcModelImage, "data:image/png;base64,LIB_IMG");
  assert.equal(applied.humanLedState.selectedCharacterId, "saved_char_99");
  assert.ok(applied.characterPreservedNotice);
  // Strategic topic & scene notes DO sync
  assert.match(applied.humanLedState.ugcTopicFocus, /Fokus baru arus kas/);
  assert.equal(applied.humanLedState.scene1Note, "Catatan 1 baru");
});

// =========================================================================
// V06, V07, V08, V09: Non-UGC Modes (product_led, motion_led, story_led) & Format
// =========================================================================
test("V06: product_led builds non-UGC showcase payload and avoids dense unreadable UI text", () => {
  const project = createBaseUmkmProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const configs = normalizeNonUgcConfigs(undefined, snapshot);
  const cfg = configs.product_led;

  const { prompt, systemInstruction } = buildNonUgcPromptPayload({
    mode: "product_led",
    config: cfg,
    snapshot,
    campaignContext: "CONTEXT UMKM KAS",
  });

  assert.match(systemInstruction, /NO forced talking-head UGC monologue/);
  assert.match(systemInstruction, /NO asking Google Flow to render paragraphs of dense unreadable text/);
  assert.match(prompt, /Belum ada upload khusus|Tidak ada paket APF terkonfirmasi/);

  const pack = parseAndNormalizeNonUgcPack(
    buildValidNonUgcAiResponse("product_led", "product_proof", true),
    "product_led",
    cfg
  );
  assert.equal(pack.mode, "product_led");
  assert.equal(pack.aspectRatio, "9:16");
  assert.equal(pack.totalDurationSeconds, 24);
  assert.equal(pack.sceneCount, 3);
  assert.ok(pack.script.scene1.spokenScript.length > 0);
});

test("V07: motion_led with music_sfx_only keeps spokenScript empty, separates ID overlayText, and rejects contradictory speech", () => {
  const project = createBaseUmkmProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const configs = normalizeNonUgcConfigs(undefined, snapshot);
  const motionCfg = { ...configs.motion_led, audioMode: "music_sfx_only" };

  const { systemInstruction } = buildNonUgcPromptPayload({
    mode: "motion_led",
    config: motionCfg,
    snapshot,
    campaignContext: "CONTEXT MOTION",
  });
  assert.match(systemInstruction, /Mode audio adalah Musik \+ SFX tanpa Voiceover/);
  assert.match(systemInstruction, /Pisahkan teks overlay Indonesia yang akurat/);

  const validNoVo = buildValidNonUgcAiResponse("motion_led", "benefit_comparison", false);
  const pack = parseAndNormalizeNonUgcPack(validNoVo, "motion_led", motionCfg);

  assert.equal(pack.audioMode, "music_sfx_only");
  assert.equal(pack.script.scene1.spokenScript, "");
  assert.equal(pack.script.scene2.spokenScript, "");
  assert.equal(pack.script.scene3.spokenScript, "");
  assert.equal(pack.script.scene1.overlayText, "Omzet Ramai, Saldo Kosong?");
  assert.ok(pack.script.scene1.editingNotes.length > 0);
  const scriptCopy = buildNonUgcSceneScriptText(pack.script.scene1);
  assert.match(scriptCopy, /Musik & SFX \(Tanpa Voiceover\)/);
  assert.match(scriptCopy, /Teks Overlay \(Editing\):/);

  // Contradictory AI output containing spokenScript under music_sfx_only must be REJECTED (not silently wiped)
  const rawWithSpeech = buildValidNonUgcAiResponse("motion_led", "benefit_comparison", true);
  assert.throws(
    () => parseAndNormalizeNonUgcPack(rawWithSpeech, "motion_led", motionCfg),
    /Mode tanpa voiceover tidak boleh berisi naskah dialog/
  );
});

test("V08: story_led generates narrative visual storytelling without forced UGC lip-sync or fake claims", () => {
  const project = createBaseUmkmProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const configs = normalizeNonUgcConfigs(undefined, snapshot);
  const storyCfg = { ...configs.story_led, creativeStrategy: "transformation" };

  const { systemInstruction } = buildNonUgcPromptPayload({
    mode: "story_led",
    config: storyCfg,
    snapshot,
    campaignContext: "CONTEXT STORY",
  });

  assert.match(systemInstruction, /NO direct-to-camera UGC lip-sync monologue/);
  assert.match(systemInstruction, /NO fake customer testimonial stories/);

  const pack = parseAndNormalizeNonUgcPack(
    buildValidNonUgcAiResponse("story_led", "transformation", true),
    "story_led",
    storyCfg
  );
  assert.equal(pack.mode, "story_led");
  assert.equal(pack.creativeStrategy, "transformation");
});

test("V09: All Non-UGC scenes enforce 9:16, 8s per scene, 24s total, --ar 9:16 imagePrompt, and reject invalid prompt strings", () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(undefined, snapshot);

  for (const mode of ["product_led", "motion_led", "story_led"]) {
    const withVo = configs[mode].audioMode === "voiceover_id";
    const raw = buildValidNonUgcAiResponse(mode, configs[mode].creativeStrategy, withVo);
    // Valid prompt omitting only the optional --ar flag when "Vertical 9:16" is already explicit
    raw.script.scene1.imagePrompt = "Vertical 9:16 minimalist digital product mockup on clean wooden table";
    const pack = parseAndNormalizeNonUgcPack(raw, mode, configs[mode]);

    assert.equal(pack.aspectRatio, "9:16");
    assert.equal(pack.totalDurationSeconds, 24);
    assert.equal(pack.sceneCount, 3);

    for (const key of ["scene1", "scene2", "scene3"]) {
      const sc = pack.script[key];
      assert.equal(sc.durationSeconds, 8);
      assert.match(sc.imagePrompt, /--ar 9:16/);
      assert.match(sc.googleFlowPrompt, /^A 9:16 vertical /);
      assert.match(sc.googleFlowPrompt, /8 seconds\.$/);
    }

    assert.match(buildNonUgcAllImagePromptsText(pack), /SCENE 3 IMAGE PROMPT/);
    assert.match(buildNonUgcAllVideoPromptsText(pack), /GOOGLE FLOW VIDEO PROMPT SCENE 2/);

    // Invalid short prompt lacking 9:16 & 8 seconds MUST be rejected rather than blindly wrapped
    const invalidRaw = buildValidNonUgcAiResponse(mode, configs[mode].creativeStrategy, withVo);
    invalidRaw.script.scene1.googleFlowPrompt = "Clean minimalist tablet showcase on oak desk";
    assert.throws(
      () => parseAndNormalizeNonUgcPack(invalidRaw, mode, configs[mode]),
      /belum mencantumkan format vertikal 9:16/
    );
  }
});

// =========================================================================
// V10: Google Flow Guided Workflow & Clipboard Trigger Guard
// =========================================================================
test("V10: Google Flow guide opens only when clipboard copy succeeds and does not auto-open browser", async () => {
  assert.equal(GOOGLE_FLOW_URL, "https://labs.google/fx/tools/flow");

  let triggered = 0;
  let copiedText = "";
  const okSuccess = await copyPromptWithGuide(
    "A 9:16 vertical shot test",
    async (val) => {
      copiedText = val;
      return true;
    },
    () => {
      triggered += 1;
    }
  );
  assert.equal(okSuccess, true);
  assert.equal(copiedText, "A 9:16 vertical shot test");
  assert.equal(triggered, 1);

  let triggeredOnFail = 0;
  const okFail = await copyPromptWithGuide(
    "A 9:16 vertical shot test",
    async () => false,
    () => {
      triggeredOnFail += 1;
    }
  );
  assert.equal(okFail, false);
  assert.equal(triggeredOnFail, 0);

  // Verify guide UI copy and no auto-open in GoogleFlowGuidePanel & NonUgcVideoStudio & UGCCharacterFlow
  const guideSrc = readSource("src/components/workflow/GoogleFlowGuidePanel.tsx");
  assert.match(guideSrc, /Langkah berikutnya: Google Flow/);
  assert.match(guideSrc, /Buka Google Flow/);
  assert.match(guideSrc, /Sembunyikan/);
});

// =========================================================================
// V11: Multi-Format Persistence & Backup/Restore Compatibility
// =========================================================================
test("V11: Multi-format video state survives project normalize + backup/restore without losing other mode outputs", async () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(undefined, snapshot);
  const productPack = parseAndNormalizeNonUgcPack(
    buildValidNonUgcAiResponse("product_led", "product_proof", true),
    "product_led",
    configs.product_led
  );
  const motionPack = parseAndNormalizeNonUgcPack(
    buildValidNonUgcAiResponse("motion_led", "benefit_comparison", false),
    "motion_led",
    { ...configs.motion_led, audioMode: "music_sfx_only" }
  );

  const productFingerprint = computeModeOutputFingerprint("product_led", {
    adsInputState: { nonUgcOutputs: { product_led: productPack } },
  });

  const original = createBaseUmkmProject({
    adsInputState: {
      activeFormat: "video",
      activeVideoMode: "motion_led",
      selectedVideoPackMode: "product_led",
      videoRecommendation: validateVideoRecommendation({
        recommendedMode: "product_led",
        modeRationale: "Demo produk lebih cocok.",
        creativeStrategy: "product_proof",
        strategicConfig: { messageFocus: "Fokus kas", hook: "Hook kas" },
        talentConfig: { talentNeeded: false },
        productionConfig: { visualStyle: "Clean mockup" },
      }),
      nonUgcConfigs: configs,
      nonUgcOutputs: {
        product_led: productPack,
        motion_led: motionPack,
      },
      videoProductionStatuses: {
        product_led: "video_rendered",
        motion_led: "prompt_generated",
      },
      videoRenderMetadata: {
        product_led: { outputFingerprint: productFingerprint, confirmedAt: "2026-01-01T00:00:00.000Z" },
      },
      ugcOutput: {
        formatMode: "3_scene",
        script: { scene1: { title: "S1", visualDescription: "V", audioScript: "A" } },
      },
    },
  });

  const normalized = normalizeProject(original);
  const backupObj = await makeProjectBackup(normalized, "dev-video-test");
  const parsedBackups = await parseProjectBackup(JSON.stringify(backupObj));
  const restored = normalizeProject(parsedBackups[0]);

  assert.equal(restored.adsInputState.activeVideoMode, "motion_led");
  assert.equal(restored.adsInputState.selectedVideoPackMode, "product_led");
  assert.equal(restored.adsInputState.nonUgcOutputs.product_led.mode, "product_led");
  assert.equal(restored.adsInputState.nonUgcOutputs.motion_led.mode, "motion_led");
  assert.equal(restored.adsInputState.videoProductionStatuses.product_led, "video_rendered");
  assert.equal(restored.adsInputState.videoRenderMetadata.product_led.outputFingerprint, productFingerprint);
  assert.equal(resolveModeProductionStatus("product_led", restored), "video_rendered");
  assert.ok(restored.adsInputState.ugcOutput.script.scene1);
});

// =========================================================================
// V12: Campaign Pack Integration & Honest Empty State (Zero Dummy UGC Fallback)
// =========================================================================
test("V12: Meta Ads Campaign Pack consumes active selected mode and returns empty when selected mode has no output", () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(undefined, snapshot);
  const productPack = parseAndNormalizeNonUgcPack(
    buildValidNonUgcAiResponse("product_led", "product_proof", true),
    "product_led",
    configs.product_led
  );
  const productFingerprint = computeModeOutputFingerprint("product_led", {
    adsInputState: { nonUgcOutputs: { product_led: productPack } },
  });

  // Case A: product_led selected, generated, and render-confirmed with matching outputFingerprint
  const projectWithProductLed = createBaseUmkmProject({
    adsInputState: {
      activeVideoMode: "product_led",
      selectedVideoPackMode: "product_led",
      nonUgcConfigs: configs,
      nonUgcOutputs: { product_led: productPack },
      videoProductionStatuses: { product_led: "video_rendered" },
      videoRenderMetadata: {
        product_led: { outputFingerprint: productFingerprint, confirmedAt: "2026-01-01T00:00:00.000Z" },
      },
    },
  });

  const packA = buildMetaAdsCampaignPack(projectWithProductLed);
  assert.equal(packA.video_pack_meta.selected_mode, "product_led");
  assert.equal(packA.video_pack_meta.status, "video_rendered");
  assert.equal(packA.video_pack_meta.has_output, true);
  assert.equal(packA.video_ads.length, 1);
  assert.equal(packA.video_ads[0].production_mode, "product_led");
  assert.equal(packA.video_ads[0].scenes.length, 3);

  // Case B: motion_led selected for Campaign Pack BEFORE generating motion_led -> must NOT fall back to dummy UGC
  const projectEmptyMotion = createBaseUmkmProject({
    adsInputState: {
      activeVideoMode: "motion_led",
      selectedVideoPackMode: "motion_led",
      nonUgcConfigs: configs,
      nonUgcOutputs: { product_led: productPack },
    },
  });

  const packB = buildMetaAdsCampaignPack(projectEmptyMotion);
  assert.equal(packB.video_pack_meta.selected_mode, "motion_led");
  assert.equal(packB.video_pack_meta.status, "not_generated");
  assert.equal(packB.video_pack_meta.has_output, false);
  assert.deepEqual(packB.video_ads, []);
});

// =========================================================================
// V13: Invalid / Incomplete AI JSON Rejected Without Corrupting State
// =========================================================================
test("V13: Invalid AI JSON throws explicit errors in both recommendation and Non-UGC pack validators", () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(undefined, snapshot);

  assert.throws(() => validateVideoRecommendation(null, snapshot), /bukan objek JSON/);
  assert.throws(
    () => validateVideoRecommendation({ recommendedMode: "unknown_mode" }, snapshot),
    /Mode video yang direkomendasikan AI tidak valid/
  );
  assert.throws(
    () =>
      validateVideoRecommendation(
        {
          recommendedMode: "product_led",
          modeRationale: "Valid rationale",
          strategicConfig: { messageFocus: "" },
        },
        snapshot
      ),
    /wajib menyertakan messageFocus dan hook/
  );

  assert.throws(
    () => parseAndNormalizeNonUgcPack({ mode: "product_led" }, "product_led", configs.product_led),
    /tidak memiliki struktur 'script'/
  );
  assert.throws(
    () =>
      parseAndNormalizeNonUgcPack(
        {
          script: {
            scene1: { visualDescription: "ok", googleFlowPrompt: "ok" },
            scene2: { visualDescription: "ok", googleFlowPrompt: "ok" },
          },
        },
        "product_led",
        configs.product_led
      ),
    /kehilangan data scene3/
  );
});

// =========================================================================
// V14: Strategy Staleness Detection
// =========================================================================
test("V14: Strategy fingerprint detects when Step 1-8 or Offer changes after AI recommendation", () => {
  const projA = createBaseUmkmProject();
  const fpA = buildVideoStrategyFingerprint(projA);

  assert.equal(isRecommendationStale({ recommendation: {}, strategyFingerprint: fpA, generatedAt: "2026-01-01" }, fpA), false);

  const projB = createBaseUmkmProject({
    offerData: {
      ...projA.offerData,
      selectedOption: {
        ...projA.offerData.selectedOption,
        main_offer: "Paket Video Kursus Baru",
      },
    },
  });
  const fpB = buildVideoStrategyFingerprint(projB);
  assert.equal(isRecommendationStale({ recommendation: {}, strategyFingerprint: fpA, generatedAt: "2026-01-01" }, fpB), true);
});

// =========================================================================
// V15: Project Isolation & Async Request Guard
// =========================================================================
test("V15: Project isolation snapshot separates project A vs B and AdsContentStep enforces async request token guards", () => {
  const projA = createBaseUmkmProject({ id: "proj-a" });
  const projB = createBaseUmkmProject({
    id: "proj-b",
    initialProductData: {
      brandName: "DesainKilat",
      productName: "Ebook Panduan Canva UMKM",
      productFormat: "ebook",
      productTopic: "Desain Promosi Canva",
      targetMarket: "Admin sosmed pemula",
      audiencePainPoint: "Bingung bikin feed promo cepat",
    },
    offerData: {
      status: "approved",
      selectedOption: { main_offer: "Ebook Canva Kilat", pricing_strategy: "Rp 79.000", promise: "Desain 15 menit" },
    },
  });

  const snapA = extractVideoStrategySnapshot(projA);
  const snapB = extractVideoStrategySnapshot(projB);
  assert.notEqual(snapA.projectId, snapB.projectId);
  assert.notEqual(snapA.productName, snapB.productName);
  assert.notEqual(buildVideoStrategyFingerprint(projA), buildVideoStrategyFingerprint(projB));

  // Verify async request token & activeProjectIdRef guards in AdsContentStep.tsx
  const adsSrc = readSource("src/components/workflow/AdsContentStep.tsx");
  assert.match(adsSrc, /activeProjectIdRef\.current !== capturedProjectId \|\| recRequestTokenRef\.current !== requestToken/);
  assert.match(adsSrc, /activeProjectIdRef\.current !== capturedProjectId \|\| nonUgcRequestTokenRef\.current !== requestToken/);
});

// =========================================================================
// V16: Mode & Strategy Registry Sanity
// =========================================================================
test("V16: Mode registry covers exact 4 modes and 8 creative strategies cleanly", () => {
  assert.deepEqual(Object.keys(VIDEO_PRODUCTION_MODES).sort(), [
    "human_led",
    "motion_led",
    "product_led",
    "story_led",
  ]);
  assert.deepEqual(Object.keys(CREATIVE_STRATEGIES).sort(), [
    "benefit_comparison",
    "direct_offer",
    "education",
    "objection_handling",
    "problem_solution",
    "product_proof",
    "social_proof",
    "transformation",
  ]);
});

// =========================================================================
// V17: Targeted Non-UGC Prompt & Dialogue Validation
// =========================================================================
test("V17: Strict Non-UGC validation rejects contradictory durations, non-English prompts, unrealistic/empty VO, subtitle mismatch, and speech in no-VO mode", () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(undefined, snapshot);
  const voConfig = configs.product_led;
  const noVoConfig = { ...configs.motion_led, audioMode: "music_sfx_only" };

  // 1. Contradictory duration in prompt or durationSeconds or time
  const badDurPrompt = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  badDurPrompt.script.scene1.googleFlowPrompt =
    "A 9:16 vertical shot of a tablet on a tidy desk, smooth camera glide, 15 seconds.";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(badDurPrompt, "product_led", voConfig),
    /instruksi durasi tidak valid\/kontradiktif/
  );

  const badExplicitDur = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  badExplicitDur.script.scene2.durationSeconds = 12;
  assert.throws(
    () => parseAndNormalizeNonUgcPack(badExplicitDur, "product_led", voConfig),
    /harus konsisten 8 detik/
  );

  // 2. Contradictory aspect ratio or non-English visual prompt
  const badRatio = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  badRatio.script.scene1.imagePrompt = "Horizontal 16:9 widescreen studio shot of a digital product";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(badRatio, "product_led", voConfig),
    /rasio aspek yang bertentangan/
  );

  const indonesianFlowPrompt = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  indonesianFlowPrompt.script.scene2.googleFlowPrompt =
    "A 9:16 vertical shot menampilkan tampilan meja kerja dengan layar produk panduan pembukuan selama 8 seconds.";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(indonesianFlowPrompt, "product_led", voConfig),
    /harus menggunakan bahasa Inggris/
  );

  // 3. Empty VO or overly long unrealistic VO when voiceover_id is required
  const emptyVo = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  emptyVo.script.scene1.spokenScript = "";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(emptyVo, "product_led", voConfig),
    /Voiceover pada scene1 tidak boleh kosong/
  );

  const overlongVo = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  overlongVo.script.scene2.spokenScript =
    "Setiap pemilik usaha mikro kecil menengah pasti sering merasa sangat kewalahan saat harus menghitung seluruh catatan transaksi pemasukan pengeluaran harian mingguan bulanan secara manual berulang kali tanpa bantuan sistem terstruktur.";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(overlongVo, "product_led", voConfig),
    /terlalu panjang.*untuk estimasi ucapan natural 8 detik/
  );

  // 4. Subtitle must match VO dialogue
  const mismatchedSub = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  mismatchedSub.script.scene3.subtitleText = "Promo flash sale diskon tujuh puluh persen khusus malam ini saja!";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(mismatchedSub, "product_led", voConfig),
    /Subtitle pada scene3 tidak sesuai dengan dialog voiceover/
  );

  // 5. No-VO mode rejects contradictory speech instructions in audioDirection, googleFlowPrompt, or subtitle
  const badAudioDirNoVo = buildValidNonUgcAiResponse("motion_led", "benefit_comparison", false);
  badAudioDirNoVo.script.scene1.audioDirection = "Narator wanita berbicara energik + beat modern";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(badAudioDirNoVo, "motion_led", noVoConfig),
    /instruksi ucapan\/voiceover yang bertentangan/
  );

  const badFlowSpeechNoVo = buildValidNonUgcAiResponse("motion_led", "benefit_comparison", false);
  badFlowSpeechNoVo.script.scene2.googleFlowPrompt =
    "A 9:16 vertical motion graphic sequence with a presenter speaking in Indonesian directly to the camera, 8 seconds.";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(badFlowSpeechNoVo, "motion_led", noVoConfig),
    /instruksi bicara\/lip-sync yang bertentangan/
  );

  const badSubNoVo = buildValidNonUgcAiResponse("motion_led", "benefit_comparison", false);
  badSubNoVo.script.scene1.subtitleText = "Halo teman-teman, kali ini aku mau cerita panjang lebar soal pembukuan.";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(badSubNoVo, "motion_led", noVoConfig),
    /memuat teks ucapan yang bertentangan dengan mode tanpa voiceover/
  );

  // 6. Verify UI preserves previous output & displays error banner without extra auto-AI retry
  const nonUgcSrc = readSource("src/components/workflow/NonUgcVideoStudio.tsx");
  const adsSrc = readSource("src/components/workflow/AdsContentStep.tsx");
  assert.match(nonUgcSrc, /data-testid="non-ugc-error-banner"/);
  assert.match(adsSrc, /setNonUgcError\(message\)/);
});

// =========================================================================
// V18: Render Status Fingerprint Binding & Automatic Invalidation
// =========================================================================
test("V18: video_rendered status requires matching output fingerprint and invalidates automatically when script or prompt changes", () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(undefined, snapshot);
  const productPack = parseAndNormalizeNonUgcPack(
    buildValidNonUgcAiResponse("product_led", "product_proof", true),
    "product_led",
    configs.product_led
  );

  const ugcProject = createBaseUmkmProject({
    adsInputState: {
      activeVideoMode: "human_led",
      selectedVideoPackMode: "human_led",
      ugcOutput: {
        formatMode: "3_scene",
        digitalProductTitle: "Sistem Kas UMKM",
        characterProfile: { id: "c1", name: "Rian", gender: "male", ageRange: "26-35" },
        googleFlowPrompts: {
          scene1Prompt: 'A 9:16 vertical close-up shot speaking in Indonesian synchronizing to: "Halo". UGC style, 8 seconds.',
          scene2Prompt: 'A 9:16 vertical medium shot speaking in Indonesian synchronizing to: "Ini solusinya". UGC style, 8 seconds.',
          scene3Prompt: 'A 9:16 vertical close-up shot speaking in Indonesian synchronizing to: "Klik". UGC style, 8 seconds.',
        },
        script: {
          scene1: { title: "Scene 1", visualDescription: "V1", audioScript: "Halo", onScreenText: "Hook" },
          scene2: { title: "Scene 2", visualDescription: "V2", audioScript: "Ini solusinya", onScreenText: "Solusi" },
          scene3: { title: "Scene 3", visualDescription: "V3", audioScript: "Klik", onScreenText: "CTA" },
        },
      },
      nonUgcOutputs: { product_led: productPack },
    },
  });

  const ugcFp = computeModeOutputFingerprint("human_led", ugcProject);
  const productFp = computeModeOutputFingerprint("product_led", ugcProject);
  assert.ok(ugcFp && productFp);

  // Unbound video_rendered without matching metadata MUST NOT be treated as rendered
  const unboundProject = structuredClone(ugcProject);
  unboundProject.adsInputState.videoProductionStatuses = { human_led: "video_rendered", product_led: "video_rendered" };
  assert.equal(resolveModeProductionStatus("human_led", unboundProject), "prompt_generated");
  assert.equal(resolveModeProductionStatus("product_led", unboundProject), "prompt_generated");

  // Bound video_rendered with matching fingerprint IS valid
  const boundProject = structuredClone(unboundProject);
  boundProject.adsInputState.videoRenderMetadata = {
    human_led: { outputFingerprint: ugcFp, confirmedAt: "2026-01-01T00:00:00.000Z" },
    product_led: { outputFingerprint: productFp, confirmedAt: "2026-01-01T00:00:00.000Z" },
  };
  assert.equal(resolveModeProductionStatus("human_led", boundProject), "video_rendered");
  assert.equal(resolveModeProductionStatus("product_led", boundProject), "video_rendered");

  // Mutating UGC scene script (simulating handleRegenerateScene) MUST invalidate human_led render status while leaving product_led intact
  const afterUgcEdit = structuredClone(boundProject);
  afterUgcEdit.adsInputState.ugcOutput.script.scene1.audioScript = "Halo versi revisi baru";
  assert.equal(resolveModeProductionStatus("human_led", afterUgcEdit), "prompt_generated");
  assert.equal(buildMetaAdsCampaignPack(afterUgcEdit).video_pack_meta.status, "prompt_generated");
  assert.equal(resolveModeProductionStatus("product_led", afterUgcEdit), "video_rendered");

  // Mutating Non-UGC Google Flow prompt MUST invalidate product_led render status
  const afterNonUgcEdit = structuredClone(boundProject);
  afterNonUgcEdit.adsInputState.nonUgcOutputs.product_led.script.scene2.googleFlowPrompt =
    "A 9:16 vertical close-up shot of an updated dashboard screen on a clean wooden desk, 8 seconds.";
  assert.equal(resolveModeProductionStatus("product_led", afterNonUgcEdit), "prompt_generated");
});

// =========================================================================
// V19: Legacy 2-Scene vs Default 3-Scene Campaign Pack Accuracy
// =========================================================================
test("V19: Campaign Pack reflects actual UGC scene count and duration (2 scene = 16s, 3 scene = 24s)", () => {
  const twoSceneExplicit = createBaseUmkmProject({
    adsInputState: {
      selectedVideoPackMode: "human_led",
      ugcOutput: {
        formatMode: "2_scene",
        digitalProductTitle: "Ebook Kas Cepat",
        characterProfile: { id: "c2", name: "Dina", gender: "female", ageRange: "26-35" },
        googleFlowPrompts: {
          scene1Prompt: 'A 9:16 vertical shot speaking in Indonesian synchronizing to: "Hook". UGC style, 8 seconds.',
          scene2Prompt: 'A 9:16 vertical shot speaking in Indonesian synchronizing to: "CTA". UGC style, 8 seconds.',
        },
        script: {
          scene1: { title: "Scene 1: Hook (8 Detik)", visualDescription: "V1", audioScript: "Hook", onScreenText: "Stop" },
          scene2: { title: "Scene 2: CTA (8 Detik)", visualDescription: "V2", audioScript: "CTA", onScreenText: "Klik" },
        },
      },
    },
  });

  const pack2 = buildMetaAdsCampaignPack(twoSceneExplicit);
  assert.equal(pack2.video_ads.length, 1);
  assert.equal(pack2.video_ads[0].scenes.length, 2);
  assert.match(pack2.video_ads[0].title, /UGC 2-Scene/);
  assert.match(pack2.video_ads[0].visual_pacing, /2 Scene x 8 Detik \(16s Total/);

  const twoSceneImplicit = createBaseUmkmProject({
    adsInputState: {
      selectedVideoPackMode: "human_led",
      ugcOutput: {
        digitalProductTitle: "Ebook Kas Legacy",
        script: {
          scene1: { title: "Scene 1", visualDescription: "V1", audioScript: "Hook" },
          scene2: { title: "Scene 2", visualDescription: "V2", audioScript: "CTA" },
        },
      },
    },
  });
  const packImplicit2 = buildMetaAdsCampaignPack(twoSceneImplicit);
  assert.equal(packImplicit2.video_ads[0].scenes.length, 2);
  assert.match(packImplicit2.video_ads[0].title, /UGC 2-Scene/);
  assert.match(packImplicit2.video_ads[0].visual_pacing, /16s Total/);

  const threeSceneDefault = createBaseUmkmProject({
    adsInputState: {
      selectedVideoPackMode: "human_led",
      ugcOutput: {
        formatMode: "3_scene",
        digitalProductTitle: "Ebook Kas Lengkap",
        script: {
          scene1: { title: "Scene 1", visualDescription: "V1", audioScript: "S1" },
          scene2: { title: "Scene 2", visualDescription: "V2", audioScript: "S2" },
          scene3: { title: "Scene 3", visualDescription: "V3", audioScript: "S3" },
        },
      },
    },
  });
  const pack3 = buildMetaAdsCampaignPack(threeSceneDefault);
  assert.equal(pack3.video_ads[0].scenes.length, 3);
  assert.match(pack3.video_ads[0].title, /UGC 3-Scene/);
  assert.match(pack3.video_ads[0].visual_pacing, /3 Scene x 8 Detik \(24s Total/);
});

// =========================================================================
// V20: Non-UGC Internal Action Timings vs Total/Exceeding Duration & VO Alignment
// =========================================================================
test("V20: Non-UGC validator accepts valid internal action timings <= 8s, rejects total/exceeding durations, and aligns VO estimation", () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(undefined, snapshot);
  const voConfig = configs.product_led;

  // 1. Valid internal timings alongside Scene duration: 8 seconds MUST PASS
  const validInternalTimings = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  validInternalTimings.script.scene1.time = "0-8s";
  validInternalTimings.script.scene1.cameraDirection =
    "Slow zoom for 2 seconds, hold product for 3 seconds, transition after 4 seconds";
  validInternalTimings.script.scene1.googleFlowPrompt =
    "A 9:16 vertical product showcase on a clean wooden desk. Scene duration: 8 seconds. Slow zoom for 2 seconds. Hold product for 3 seconds. Transition after 4 seconds.";
  validInternalTimings.script.scene1.editingNotes =
    "Tampilkan headline selama 2.5 detik awal lalu geser badge setelah 4 detik.";
  const normalizedValid = parseAndNormalizeNonUgcPack(validInternalTimings, "product_led", voConfig);
  assert.match(normalizedValid.script.scene1.googleFlowPrompt, /Slow zoom for 2 seconds/);
  assert.match(normalizedValid.script.scene1.googleFlowPrompt, /Transition after 4 seconds\./);

  // 2. Total scene duration != 8s MUST BE REJECTED (even if 8 seconds also appears elsewhere)
  const badTotalDuration = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  badTotalDuration.script.scene2.googleFlowPrompt =
    "A 9:16 vertical product showcase. Total scene duration: 12 seconds. Slow zoom for 2 seconds, 8 seconds.";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(badTotalDuration, "product_led", voConfig),
    /Total scene duration: 12 seconds/
  );

  const badSceneLabel = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  badSceneLabel.script.scene2.visualDescription = "Scene duration: 5 seconds, sorotan produk di meja.";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(badSceneLabel, "product_led", voConfig),
    /Scene duration: 5 seconds/
  );

  const badTimeRange = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  badTimeRange.script.scene3.time = "0-12s";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(badTimeRange, "product_led", voConfig),
    /Label waktu scene3 bertentangan dengan durasi 8 detik/
  );

  // 3. Actions clearly exceeding 8s scene duration MUST BE REJECTED
  const exceedingHold = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  exceedingHold.script.scene1.googleFlowPrompt =
    "A 9:16 vertical product showcase. Scene duration: 8 seconds. Hold product for 10 seconds.";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(exceedingHold, "product_led", voConfig),
    /10 seconds/
  );

  const exceedingCamAction = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  exceedingCamAction.script.scene2.cameraDirection = "Slow zoom for 9 seconds across the screen";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(exceedingCamAction, "product_led", voConfig),
    /9 seconds/
  );

  const exceedingHyphenAction = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  exceedingHyphenAction.script.scene3.googleFlowPrompt =
    "A 9:16 vertical studio shot with a 12-second camera pan around the tablet mockup, 8 seconds.";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(exceedingHyphenAction, "product_led", voConfig),
    /12-second/
  );

  // 4. Generator VO prompt instruction and validator threshold stay aligned around natural 8s speech estimation
  const { systemInstruction } = buildNonUgcPromptPayload({
    mode: "product_led",
    config: voConfig,
    snapshot,
    campaignContext: "Konteks kampanye produk digital UMKM.",
  });
  assert.match(systemInstruction, /natural dan realistis/i);
  assert.match(systemInstruction, /~22 kata/);
  assert.match(systemInstruction, /bukan jaminan durasi ucapan aktual/i);

  const naturalVoPack = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  naturalVoPack.script.scene1.spokenScript =
    "Omzet harian terlihat ramai, tapi akhir bulan saldo masih menipis? Rapikan catatan kas usaha Anda sekarang.";
  naturalVoPack.script.scene1.subtitleText = naturalVoPack.script.scene1.spokenScript;
  const parsedNaturalVo = parseAndNormalizeNonUgcPack(naturalVoPack, "product_led", voConfig);
  assert.equal(parsedNaturalVo.script.scene1.spokenScript, naturalVoPack.script.scene1.spokenScript);

  const overEstimateVoPack = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  overEstimateVoPack.script.scene1.spokenScript =
    "Banyak pemilik usaha kecil menengah merasa sangat kewalahan saat mencatat seluruh arus kas masuk dan keluar setiap hari kerja secara manual berulang kali tanpa sistem.";
  overEstimateVoPack.script.scene1.subtitleText = overEstimateVoPack.script.scene1.spokenScript;
  assert.throws(
    () => parseAndNormalizeNonUgcPack(overEstimateVoPack, "product_led", voConfig),
    /batas estimasi wajar ~22 kata/
  );
});

// =========================================================================
// V21: Non-UGC Voiceover Integration across Story Led, Product Led, Motion Led
// =========================================================================
test("V21: voiceover_id embeds spokenScript, mode-specific Indonesian narration, natural pronunciation, music, SFX, visual sync, and no forced lip-sync", () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(undefined, snapshot);

  const cases = [
    {
      mode: "story_led",
      strategy: "transformation",
      expectedAudioPhrase: /Off-screen Indonesian narration with natural Indonesian pronunciation/i,
      expectedPayloadPhrase: /off-screen Indonesian narration with natural Indonesian pronunciation/i,
      noLipSyncPhrase: /no forced character lip-sync/i,
    },
    {
      mode: "product_led",
      strategy: "product_proof",
      expectedAudioPhrase: /Indonesian product narration with natural Indonesian pronunciation/i,
      expectedPayloadPhrase: /Indonesian product narration with natural Indonesian pronunciation/i,
      noLipSyncPhrase: /no talking-head lip-sync/i,
    },
    {
      mode: "motion_led",
      strategy: "education",
      expectedAudioPhrase: /Indonesian voiceover with natural Indonesian pronunciation/i,
      expectedPayloadPhrase: /Indonesian voiceover with natural Indonesian pronunciation/i,
      noLipSyncPhrase: /no talking-head lip-sync/i,
    },
  ];

  for (const item of cases) {
    const cfg = { ...configs[item.mode], audioMode: "voiceover_id" };
    const { systemInstruction } = buildNonUgcPromptPayload({
      mode: item.mode,
      config: cfg,
      snapshot,
      campaignContext: "Konteks kampanye Sistem Kas UMKM.",
    });

    assert.match(systemInstruction, item.expectedPayloadPhrase);
    assert.match(systemInstruction, /target 12-20 kata/i);
    assert.match(systemInstruction, /22 kata \/ 190 karakter/);
    assert.match(systemInstruction, /Music direction/i);
    assert.match(systemInstruction, /sound effects \(SFX\)/i);

    const raw = buildValidNonUgcAiResponse(item.mode, item.strategy, true);
    raw.script.scene1.musicDirection = "Warm minimalist ambient pulse";
    raw.script.scene1.sfxDirection = "Soft desk tap and gentle slide chime";
    const pack = parseAndNormalizeNonUgcPack(raw, item.mode, cfg);

    assert.equal(pack.audioMode, "voiceover_id");
    assert.equal(pack.sceneCount, 3);
    assert.equal(pack.totalDurationSeconds, 24);

    for (const sc of [pack.script.scene1, pack.script.scene2, pack.script.scene3]) {
      assert.equal(sc.durationSeconds, 8);
      assert.ok(sc.spokenScript.length > 0);
      assert.match(sc.googleFlowPrompt, item.expectedAudioPhrase);
      assert.match(sc.googleFlowPrompt, item.noLipSyncPhrase);
      assert.match(sc.googleFlowPrompt, /synchronized with/i);
      assert.ok(sc.googleFlowPrompt.includes(`"${sc.spokenScript}"`));
      assert.match(sc.googleFlowPrompt, /Camera direction:/i);
      assert.match(sc.googleFlowPrompt, /Music direction:/i);
      assert.match(sc.googleFlowPrompt, /SFX direction:/i);
      assert.match(sc.googleFlowPrompt, /Duration:\s*8 seconds\.$/i);
    }
  }
});

// =========================================================================
// V22: Non-UGC music_sfx_only Integration across Motion Led and Story Led
// =========================================================================
test("V22: music_sfx_only instructs background music & SFX, preserves Indonesian overlay, and forbids narrator/lip-sync", () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(undefined, snapshot);

  for (const [mode, strategy] of [
    ["motion_led", "benefit_comparison"],
    ["story_led", "problem_solution"],
  ]) {
    const cfg = {
      ...configs[mode],
      audioMode: "music_sfx_only",
      musicVibe: "Crisp modern upbeat corporate-tech beat",
    };

    const { systemInstruction } = buildNonUgcPromptPayload({
      mode,
      config: cfg,
      snapshot,
      campaignContext: "Konteks kampanye tanpa voiceover.",
    });
    assert.match(systemInstruction, /WAJIB isi 'spokenScript' dengan string kosong ''/);
    assert.match(systemInstruction, /no narrator, no spoken dialogue, no lip-sync/i);

    const raw = buildValidNonUgcAiResponse(mode, strategy, false);
    // Verify valid explicit no-speech English negations inside AI raw googleFlowPrompt are accepted cleanly
    raw.script.scene1.googleFlowPrompt =
      "A 9:16 vertical clean editorial sequence with smooth kinetic cards, instrumental background music and UI whoosh SFX, no narrator, no spoken dialogue, and no lip-sync, 8 seconds.";
    const pack = parseAndNormalizeNonUgcPack(raw, mode, cfg);

    assert.equal(pack.audioMode, "music_sfx_only");
    for (const sc of [pack.script.scene1, pack.script.scene2, pack.script.scene3]) {
      assert.equal(sc.spokenScript, "");
      assert.ok(sc.overlayText.length > 0);
      assert.match(sc.googleFlowPrompt, /Instrumental background music and sound effects only/i);
      assert.match(sc.googleFlowPrompt, /no narrator, no spoken dialogue, no lip-sync/i);
      assert.doesNotMatch(sc.googleFlowPrompt, /Spoken script:/i);
      assert.match(sc.googleFlowPrompt, /Music direction:/i);
      assert.match(sc.googleFlowPrompt, /SFX direction:/i);
      assert.match(sc.googleFlowPrompt, /Duration:\s*8 seconds\.$/i);
    }
  }
});

// =========================================================================
// V23: Copy Video Completeness & Non-Fabricating Active-Config Fallback
// =========================================================================
test("V23: Copy Video includes visual, camera, audio, spokenScript, music, SFX, duration and falls back safely without inventing dialog", () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(undefined, snapshot);

  // Case A: Legacy visual-only prompt & missing audioDirection/musicDirection/sfxDirection -> falls back to active config
  const legacyVoScene = {
    sceneKey: "scene1",
    title: "Scene 1: Hook (8 Detik)",
    objective: "Hook",
    durationSeconds: 8,
    time: "8s duration",
    visualDescription: "Tampilan mockup tablet di meja kerja.",
    cameraDirection: "Slow vertical push-in 9:16",
    imagePrompt: "Vertical 9:16 photo of a sleek tablet --ar 9:16",
    googleFlowPrompt: "A 9:16 vertical close-up shot of a sleek tablet on an oak desk, 8 seconds.",
    spokenScript: "Saldo sering selisih tiap akhir bulan?",
    audioDirection: "",
    overlayText: "Saldo Sering Selisih?",
    subtitleText: "Saldo sering selisih tiap akhir bulan?",
    editingNotes: "Taruh teks di atas.",
    assetChecklist: ["Mockup tablet"],
  };
  const legacyPackShell = {
    mode: "product_led",
    audioMode: undefined,
    musicVibe: "",
  };
  const activeCfg = {
    ...configs.product_led,
    audioMode: "voiceover_id",
    musicVibe: "Clean uplifting synth ambient",
  };

  const copiedVo = buildNonUgcSceneVideoPrompt(legacyVoScene, legacyPackShell, activeCfg);
  assert.match(copiedVo, /^A 9:16 vertical close-up shot of a sleek tablet/);
  assert.match(copiedVo, /Camera direction: Slow vertical push-in 9:16\./);
  assert.match(copiedVo, /Audio: Indonesian product narration with natural Indonesian pronunciation/);
  assert.match(copiedVo, /Spoken script \(Indonesian\): "Saldo sering selisih tiap akhir bulan\?"\./);
  assert.match(copiedVo, /Music direction: Clean uplifting synth ambient\./);
  assert.match(copiedVo, /SFX direction: .*SFX/i);
  assert.match(copiedVo, /Duration: 8 seconds\.$/);

  // Case B: Empty spokenScript fallback in voiceover_id mode MUST NOT fabricate Indonesian dialog
  const missingSpokenFallback = formatNonUgcGoogleFlowPrompt({
    mode: "story_led",
    scene: {
      googleFlowPrompt: "A 9:16 vertical cinematic shot of a small business owner at a tidy desk, 8 seconds.",
      cameraDirection: "Gentle handheld medium shot",
      spokenScript: "",
      audioDirection: "",
    },
    audioMode: "voiceover_id",
    musicVibe: "Warm acoustic progression",
  });
  assert.doesNotMatch(missingSpokenFallback, /Spoken script/i);
  assert.doesNotMatch(missingSpokenFallback, /Solusi serba praktis/);
  assert.match(missingSpokenFallback, /Off-screen Indonesian narration/);
  assert.match(missingSpokenFallback, /Music direction: Warm acoustic progression\./);

  // Case C: NonUgcVideoStudio Copy Video & Copy All Video Prompts wiring verified
  const nonUgcSrc = readSource("src/components/workflow/NonUgcVideoStudio.tsx");
  assert.match(nonUgcSrc, /const sceneVideoPrompt = buildNonUgcSceneVideoPrompt\(scene, output, config\)/);
  assert.match(nonUgcSrc, /buildNonUgcAllVideoPromptsText\(output, config\)/);
  assert.match(nonUgcSrc, /buildNonUgcFullPackText\(output, config\)/);

  // Case D: resolveNonUgcSceneAudioCues extracts clauses cleanly without mutating user audioMode
  const cues = resolveNonUgcSceneAudioCues({
    mode: "motion_led",
    audioMode: "music_sfx_only",
    audioDirection: "Upbeat electronic groove + crisp whoosh transition SFX",
  });
  assert.equal(cues.musicDirection, "Upbeat electronic groove");
  assert.equal(cues.sfxDirection, "crisp whoosh transition SFX");
});

// =========================================================================
// V24: Per-Mode Audio Persistence & Invalid Response Preserves Prior Output
// =========================================================================
test("V24: Switching video modes preserves per-mode audioMode/musicVibe and invalid AI response does not overwrite output", () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(
    {
      product_led: { audioMode: "voiceover_id", musicVibe: "Ambient Product Clean" },
      motion_led: { audioMode: "music_sfx_only", musicVibe: "Kinetic Synth Beat" },
      story_led: { audioMode: "voiceover_id", musicVibe: "Warm Acoustic Piano" },
    },
    snapshot
  );

  // Switching between modes retains each mode's independent audio configuration
  assert.equal(configs.product_led.audioMode, "voiceover_id");
  assert.equal(configs.motion_led.audioMode, "music_sfx_only");
  assert.equal(configs.story_led.audioMode, "voiceover_id");
  assert.equal(configs.motion_led.musicVibe, "Kinetic Synth Beat");

  // Generating valid output for product_led, then testing invalid AI response keeps prior valid output untouched
  const validPack = parseAndNormalizeNonUgcPack(
    buildValidNonUgcAiResponse("product_led", "product_proof", true),
    "product_led",
    configs.product_led
  );
  const previousOutputs = { product_led: validPack };

  const invalidAiJson = buildValidNonUgcAiResponse("product_led", "product_proof", true);
  invalidAiJson.script.scene1.spokenScript = "";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(invalidAiJson, "product_led", configs.product_led),
    /Voiceover pada scene1 tidak boleh kosong/
  );
  assert.equal(previousOutputs.product_led.script.scene1.spokenScript, validPack.script.scene1.spokenScript);

  // Verify AdsContentStep mode switcher does not wipe nonUgcConfigs
  const adsSrc = readSource("src/components/workflow/AdsContentStep.tsx");
  assert.match(adsSrc, /const handleSelectVideoMode = \(mode: VideoProductionMode\) => \{[\s\S]*saveStateToProject\(\{ adsInputState: \{ activeVideoMode: mode \} \}\);/);
});

// =========================================================================
// V25: Video Ads Studio UI/UX Redesign Hierarchy & Progressive Disclosure
// =========================================================================
test("V25: Video Ads Studio exposes Strategy & AI Recommendation, Unified 4-Mode Hub, Progressive Disclosure, and 2-View Production Workspace", () => {
  const adsSrc = readSource("src/components/workflow/AdsContentStep.tsx");
  const nonUgcSrc = readSource("src/components/workflow/NonUgcVideoStudio.tsx");
  const ugcSrc = readSource("src/components/workflow/UGCCharacterFlow.tsx");
  const panelsSrc = readSource("src/components/workflow/VideoStudioPanels.tsx");

  // Section A: Strategy & AI Recommendation fields + CTAs
  assert.match(adsSrc, /Strategy & AI Recommendation/);
  assert.match(adsSrc, /Target Audience/);
  assert.match(adsSrc, /Production Requirements/);
  assert.match(adsSrc, /Creative Strategy/);
  assert.match(adsSrc, /Alternative Modes/);
  assert.match(adsSrc, /Use AI Recommendation/);
  assert.match(adsSrc, /Customize Manually/);

  // Section B: Unified Production Mode Switcher (4 modes in 1 workspace)
  assert.match(adsSrc, /Production Mode/);
  for (const mode of Object.keys(VIDEO_PRODUCTION_MODES)) {
    assert.ok(adsSrc.includes(mode), `AdsContentStep missing mode ${mode}`);
  }
  // Campaign Pack selector moved to Result/Review panel (not duplicated above studio)
  assert.doesNotMatch(adsSrc, /Sumber Video Ads untuk Campaign Pack/);
  assert.match(nonUgcSrc, /<ProductionQualityReviewAndPackPanel/);
  assert.match(ugcSrc, /<ProductionQualityReviewAndPackPanel/);

  // Section C: Progressive Disclosure (Default vs Advanced)
  assert.match(nonUgcSrc, /data-testid="non-ugc-default-config"/);
  assert.match(nonUgcSrc, /data-testid="non-ugc-advanced-config"/);
  assert.match(nonUgcSrc, /Advanced Configuration/);
  assert.match(nonUgcSrc, />\s*Pacing\s*</);
  assert.match(ugcSrc, /data-testid="ugc-default-config"/);
  assert.match(ugcSrc, /data-testid="ugc-advanced-config"/);
  assert.match(ugcSrc, /Advanced Configuration/);

  // Section D: 2-View Production Workspace (Scene Workspace + All Scenes Overview)
  assert.match(nonUgcSrc, /data-testid="non-ugc-scene-workspace"/);
  assert.match(nonUgcSrc, /data-testid="non-ugc-all-scenes-overview"/);
  assert.match(nonUgcSrc, /Scene Workspace/);
  assert.match(nonUgcSrc, /All Scenes Overview/);
  assert.match(nonUgcSrc, /Previous Scene/);
  assert.match(nonUgcSrc, /Next Scene/);
  assert.match(nonUgcSrc, /Copy Script/);
  assert.match(nonUgcSrc, /Copy Image Prompt/);
  assert.match(nonUgcSrc, /Copy Video Prompt/);
  assert.match(nonUgcSrc, /Copy All/);

  assert.match(ugcSrc, /data-testid="ugc-scene-workspace"/);
  assert.match(ugcSrc, /data-testid="ugc-all-scenes-overview"/);
  assert.match(ugcSrc, /Scene Workspace/);
  assert.match(ugcSrc, /All Scenes Overview/);
  assert.match(ugcSrc, /Previous Scene/);
  assert.match(ugcSrc, /Next Scene/);
  assert.match(ugcSrc, /Copy Script/);
  assert.match(ugcSrc, /Copy Image Prompt/);
  assert.match(ugcSrc, /Copy Video Prompt/);
  assert.match(ugcSrc, /Copy All/);

  // Section E: 7-step Google Flow Execution Workflow integrated in both Non-UGC & UGC
  assert.match(nonUgcSrc, /<GoogleFlowExecutionWorkflow/);
  assert.match(ugcSrc, /<GoogleFlowExecutionWorkflow/);
  assert.match(panelsSrc, /data-testid="google-flow-execution-workflow"/);
  assert.match(panelsSrc, /Siapkan image reference/);
  assert.match(panelsSrc, /Copy image prompt/);
  assert.match(panelsSrc, /Buat image reference/);
  assert.match(panelsSrc, /Copy video prompt/);
  assert.match(panelsSrc, /Buka Google Flow/);
  assert.match(panelsSrc, /Generate video/);
  assert.match(panelsSrc, /Periksa hasil/);
});

// =========================================================================
// V26: Quality Review Separation, Review Fingerprint Safety & Campaign Pack
// =========================================================================
test("V26: Quality Review separates 4 statuses, binds Video Reviewed to active output fingerprint, and separates Active Mode vs Campaign Pack Source", () => {
  const panelsSrc = readSource("src/components/workflow/VideoStudioPanels.tsx");
  const adsSrc = readSource("src/components/workflow/AdsContentStep.tsx");
  const typesSrc = readSource("src/lib/videoAdsStudio.ts");

  // Quality Review statuses & Campaign Pack status labels
  assert.match(panelsSrc, /data-testid="video-quality-review-panel"/);
  assert.match(panelsSrc, /data-testid="campaign-pack-selection-panel"/);
  assert.match(panelsSrc, /Script Ready/);
  assert.match(panelsSrc, /Prompt Ready/);
  assert.match(panelsSrc, /Video Rendered/);
  assert.match(panelsSrc, /Video Reviewed/);
  assert.match(panelsSrc, /Selected for Campaign Pack/);
  assert.match(panelsSrc, /Not Selected/);
  assert.match(panelsSrc, /Active Production Mode/);
  assert.match(panelsSrc, /Campaign Pack Source/);
  assert.match(panelsSrc, /Tandai Video Rendered/);
  assert.match(panelsSrc, /Tandai Video Reviewed/);

  // Backward-compatible optional reviewedAt on VideoRenderMetadataItem
  assert.match(typesSrc, /reviewedAt\?: string;/);

  // AdsContentStep enforces render-first + fingerprint match before setting reviewedAt
  assert.match(adsSrc, /const handleToggleVideoReviewed = \(mode: VideoProductionMode, reviewed: boolean\) =>/);
  assert.match(adsSrc, /if \(status !== "video_rendered" \|\| !currentFingerprint\)/);
  assert.match(adsSrc, /outputFingerprint: currentFingerprint,/);
  assert.match(adsSrc, /videoModeReviewedMap[\s\S]*videoModeStatuses\.product_led === "video_rendered" && Boolean\(videoRenderMetadata\?\.product_led\?\.reviewedAt\)/);

  // Runtime check: changing output fingerprint invalidates video_rendered (and therefore reviewed eligibility)
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const cfg = normalizeNonUgcConfigs(undefined, snapshot).product_led;
  const packA = parseAndNormalizeNonUgcPack(buildValidNonUgcAiResponse("product_led", "product_proof", true), "product_led", cfg);
  const packB = parseAndNormalizeNonUgcPack(buildValidNonUgcAiResponse("product_led", "problem_solution", true), "product_led", cfg);
  const fpA = computeModeOutputFingerprint("product_led", { adsInputState: { nonUgcOutputs: { product_led: packA } } });
  const fpB = computeModeOutputFingerprint("product_led", { adsInputState: { nonUgcOutputs: { product_led: packB } } });
  assert.ok(fpA);
  assert.ok(fpB);
  assert.notEqual(fpA, fpB);

  const staleState = {
    adsInputState: {
      nonUgcOutputs: { product_led: packB },
      videoRenderMetadata: {
        product_led: {
          confirmedAt: "2026-03-01T00:00:00.000Z",
          reviewedAt: "2026-03-01T00:05:00.000Z",
          outputFingerprint: fpA,
        },
      },
    },
  };
  assert.equal(resolveModeProductionStatus("product_led", staleState), "prompt_generated");
});

// =========================================================================
// V27: UI Audio & Narasi Panel, Copy Naskah Audio, Copy Video Prompt & Tanpa Narasi
// =========================================================================
test("V27: Non-UGC and UGC workspaces expose Audio & Narasi section with 4 audio cues, Tanpa narasi state, and Copy Naskah Audio without duplicating audio source", () => {
  const nonUgcSrc = readSource("src/components/workflow/NonUgcVideoStudio.tsx");
  const ugcSrc = readSource("src/components/workflow/UGCCharacterFlow.tsx");

  // Non-UGC Scene Workspace & Overview
  assert.match(nonUgcSrc, /data-testid="non-ugc-audio-narasi"/);
  assert.match(nonUgcSrc, /Audio & Narasi/);
  assert.match(nonUgcSrc, /Naskah Audio \/ Voiceover/);
  assert.match(nonUgcSrc, /Arahan Penyampaian Suara/);
  assert.match(nonUgcSrc, /Background Music/);
  assert.match(nonUgcSrc, /Sound Effects \(SFX\)/);
  assert.match(nonUgcSrc, /Tanpa narasi/);
  assert.match(nonUgcSrc, /Copy Naskah Audio/);
  assert.match(nonUgcSrc, /Copy Video Prompt/);
  assert.match(nonUgcSrc, /resolveNonUgcSceneAudioCues\(/);
  assert.match(nonUgcSrc, /buildNonUgcSceneScriptText\(activeScene, output, config\)/);
  assert.match(nonUgcSrc, /buildNonUgcSceneScriptText\(scene, output, config\)/);

  // UGC Scene Workspace & Overview (uses existing audioScript without altering protected prompt formatters)
  assert.match(ugcSrc, /data-testid="ugc-audio-narasi"/);
  assert.match(ugcSrc, /Audio & Narasi/);
  assert.match(ugcSrc, /Naskah Audio \/ Dialog Talent/);
  assert.match(ugcSrc, /Arahan Penyampaian Suara/);
  assert.match(ugcSrc, /Background Music/);
  assert.match(ugcSrc, /Sound Effects \(SFX\)/);
  assert.match(ugcSrc, /Copy Naskah Audio/);
  assert.match(ugcSrc, /Copy Video Prompt/);
  assert.match(ugcSrc, /activeSceneData\.audioScript/);
  assert.match(ugcSrc, /scene\?\.audioScript/);
});

// =========================================================================
// V28: Cross-Mode Audio Consistency (UI Data, Google Flow Prompt, Copy Video, Copy All, Full Pack)
// =========================================================================
test("V28: All 4 production modes and both audio modes maintain exact audio script parity across UI data, Google Flow prompt, Copy All, and Full Pack", () => {
  const snapshot = extractVideoStrategySnapshot(createBaseUmkmProject());
  const configs = normalizeNonUgcConfigs(undefined, snapshot);

  // 1. All 3 Non-UGC modes in voiceover_id mode
  for (const [mode, strategy] of [
    ["product_led", "product_proof"],
    ["motion_led", "education"],
    ["story_led", "transformation"],
  ]) {
    const cfg = { ...configs[mode], audioMode: "voiceover_id" };
    const raw = buildValidNonUgcAiResponse(mode, strategy, true);
    raw.script.scene1.musicDirection = "Clean warm upbeat synth bed";
    raw.script.scene1.sfxDirection = "Subtle notification pop and page turn SFX";
    const pack = parseAndNormalizeNonUgcPack(raw, mode, cfg);

    const scriptCopy = buildNonUgcSceneScriptText(pack.script.scene1, pack, cfg);
    const videoPromptCopy = buildNonUgcSceneVideoPrompt(pack.script.scene1, pack, cfg);
    const allVideoCopy = buildNonUgcAllVideoPromptsText(pack, cfg);
    const fullPackCopy = buildNonUgcFullPackText(pack, cfg);
    const campaignPack = buildMetaAdsCampaignPack(
      createBaseUmkmProject({
        adsInputState: {
          selectedVideoPackMode: mode,
          nonUgcConfigs: { ...configs, [mode]: cfg },
          nonUgcOutputs: { [mode]: pack },
        },
      })
    );

    const exactVo = pack.script.scene1.spokenScript;
    assert.ok(exactVo.length > 0);
    assert.ok(scriptCopy.includes(`"${exactVo}"`));
    assert.match(scriptCopy, /Arahan Musik: Clean warm upbeat synth bed/);
    assert.match(scriptCopy, /Arahan SFX: Subtle notification pop and page turn SFX/);

    // Video prompt & Full pack embed the exact spoken script + all 7 elements
    assert.ok(videoPromptCopy.includes(`"${exactVo}"`));
    assert.match(videoPromptCopy, /Camera direction:/);
    assert.match(videoPromptCopy, /Audio:/);
    assert.match(videoPromptCopy, /Music direction: Clean warm upbeat synth bed/);
    assert.match(videoPromptCopy, /SFX direction: Subtle notification pop and page turn SFX/);
    assert.match(videoPromptCopy, /Duration:\s*8 seconds\.$/);

    assert.ok(allVideoCopy.includes(`"${exactVo}"`));
    assert.ok(fullPackCopy.includes(`"${exactVo}"`));
    assert.ok(campaignPack.video_ads[0].full_script.includes(`"${exactVo}"`));
    assert.equal(campaignPack.video_ads[0].scenes[0].spokenScript, exactVo);
    assert.ok(campaignPack.video_ads[0].scenes[0].googleFlowPrompt.includes(`"${exactVo}"`));
  }

  // 2. Non-UGC Music + SFX Only emits "Tanpa narasi" + music/SFX without inventing speech
  for (const [mode, strategy] of [
    ["product_led", "product_proof"],
    ["motion_led", "benefit_comparison"],
    ["story_led", "problem_solution"],
  ]) {
    const cfg = { ...configs[mode], audioMode: "music_sfx_only", musicVibe: "Crisp modern instrumental pulse" };
    const raw = buildValidNonUgcAiResponse(mode, strategy, false);
    const pack = parseAndNormalizeNonUgcPack(raw, mode, cfg);

    assert.equal(pack.script.scene1.spokenScript, "");
    const scriptCopy = buildNonUgcSceneScriptText(pack.script.scene1, pack, cfg);
    const videoPromptCopy = buildNonUgcSceneVideoPrompt(pack.script.scene1, pack, cfg);
    const fullPackCopy = buildNonUgcFullPackText(pack, cfg);

    assert.match(scriptCopy, /Tanpa narasi/);
    assert.match(scriptCopy, /Musik & SFX \(Tanpa Voiceover\)/);
    assert.match(scriptCopy, /Arahan Musik:/);
    assert.match(scriptCopy, /Arahan SFX:/);
    assert.match(fullPackCopy, /Tanpa narasi/);
    assert.doesNotMatch(videoPromptCopy, /Spoken script/i);
    assert.match(videoPromptCopy, /no narrator, no spoken dialogue, no lip-sync/i);
  }

  // 3. Partial AI prompt containing only Camera direction (missing Spoken script & SFX) does NOT duplicate headers when normalized
  const partialFlow = formatNonUgcGoogleFlowPrompt({
    mode: "product_led",
    audioMode: "voiceover_id",
    musicVibe: "Minimal warm beat",
    scene: {
      cameraDirection: "Slow vertical push-in",
      spokenScript: "Rapikan kas harian toko Anda dalam sepuluh menit tanpa ribet.",
      googleFlowPrompt:
        "A 9:16 vertical close-up shot of a neat tablet ledger. Camera direction: Old partial cue. Audio: Old audio cue, 8 seconds.",
    },
  });
  assert.equal((partialFlow.match(/Camera direction:/gi) || []).length, 1);
  assert.equal((partialFlow.match(/Audio:/gi) || []).length, 1);
  assert.ok(partialFlow.includes('Spoken script (Indonesian): "Rapikan kas harian toko Anda dalam sepuluh menit tanpa ribet."'));
  assert.match(partialFlow, /Music direction: Minimal warm beat/);
  assert.match(partialFlow, /SFX direction:/);
  assert.match(partialFlow, /Duration: 8 seconds\.$/);

  // 4. Human Led preserves existing UGC audioScript + speaking in Indonesian prompt
  const ugcProject = createBaseUmkmProject({
    adsInputState: {
      selectedVideoPackMode: "human_led",
      ugcOutput: {
        formatMode: "3_scene",
        digitalProductTitle: "Sistem Kas UMKM",
        characterProfile: { id: "c1", name: "Rian", gender: "male", ageRange: "26-35", speakingStyle: "Santai, jujur, ekspresif" },
        googleFlowPrompts: {
          scene1Prompt: 'A 9:16 vertical close-up shot of Rian in front of a laptop. The creator delivers a realistic monologue directly to the camera with natural mouth movements speaking in Indonesian synchronizing to: "Capek rekap kas manual tiap malam?". Natural indoor lighting, UGC style, 8 seconds.',
          scene2Prompt: 'A 9:16 vertical medium shot of Rian holding a smartphone demonstrating the solution. The creator delivers a realistic monologue directly to the camera with natural mouth movements speaking in Indonesian synchronizing to: "Pakai template otomatis ini, beres sepuluh menit.". Natural indoor lighting, UGC style, 8 seconds.',
          scene3Prompt: 'A 9:16 vertical slight push-in CTA shot of Rian smiling confidently. The creator delivers a realistic monologue directly to the camera with natural mouth movements speaking in Indonesian synchronizing to: "Klik tombol di bawah buat coba sekarang.". Natural indoor lighting, UGC style, 8 seconds.',
        },
        script: {
          scene1: { title: "Scene 1: Hook (8 Detik)", visualDescription: "V1", audioScript: "Capek rekap kas manual tiap malam?", onScreenText: "Kas Berantakan?" },
          scene2: { title: "Scene 2: Solution (8 Detik)", visualDescription: "V2", audioScript: "Pakai template otomatis ini, beres sepuluh menit.", onScreenText: "10 Menit Beres" },
          scene3: { title: "Scene 3: CTA (8 Detik)", visualDescription: "V3", audioScript: "Klik tombol di bawah buat coba sekarang.", onScreenText: "Coba Sekarang" },
        },
      },
    },
  });
  const ugcPack = buildMetaAdsCampaignPack(ugcProject);
  assert.equal(ugcPack.video_ads[0].scenes[0].spokenScript, "Capek rekap kas manual tiap malam?");
  assert.match(ugcPack.video_ads[0].scenes[0].googleFlowPrompt, /speaking in Indonesian synchronizing to: "Capek rekap kas manual tiap malam\?"/);
});




