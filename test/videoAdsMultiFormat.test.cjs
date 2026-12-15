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
  validateVideoMarketingOutput,
  buildVideoStrategyFingerprint,
  isRecommendationStale,
  buildVideoRecommendationPrompt,
  validateVideoRecommendation,
  applyVideoRecommendationToConfig,
  createDefaultNonUgcConfig,
  normalizeNonUgcConfigs,
  buildNonUgcPromptPayload,
  resolveNonUgcAssetContext,
  parseAndNormalizeNonUgcPack,
  buildNonUgcSceneRegenPayload,
  parseAndNormalizeNonUgcSingleScene,
  resolveNonUgcPostMutationState,
  createNonUgcMutationCoordinator,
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
const { prepareProductionPlan } = require("../src/lib/productionPlan.ts");
const { ACS, APF, version: WIRE_VERSION, readReport, wrap } = require("../src/lib/productionWire.ts");
const { acceptProductionReport, reportFingerprint } = require("../src/lib/productionReport.ts");

function readSource(relPath) {
  return fs.readFileSync(path.join(__dirname, "..", relPath), "utf8");
}

const vmilEducation = {
  initialProductData: { productName: 'Panduan Belajar Siswa', productFormat: 'ebook', targetMarket: 'Guru kelas',
    audiencePainPoint: 'Siswa kesulitan memahami materi bacaan' },
  audienceData: { input: { desires: 'Latihan yang mudah dipahami siswa', fears: 'Materi terlalu rumit' } },
  validationData: { selectedOption: { proof_points: ['Testimoni pembeli: materi mudah dipahami'] } },
};

const vmilScript = {
  scene1: { audioScript: 'Siswa kesulitan memahami materi bacaan di kelas?' },
  scene2: { audioScript: 'Panduan belajar membantu guru menyiapkan latihan bacaan.' },
  scene3: { audioScript: 'Pelajari panduan belajar untuk menyiapkan latihan siswa.' },
};

test('VMIL hardening requires every scene in a complete pack', () => {
  const snapshot = extractVideoStrategySnapshot(vmilEducation, undefined, 'human_led');
  for (const key of Object.keys(vmilScript)) {
    const script = { ...vmilScript };
    delete script[key];
    assert.throws(() => validateVideoMarketingOutput({ snapshot, script }), new RegExp(`INSUFFICIENT.*${key}`));
  }
});

test('VMIL hardening evaluates short beats and marks content too sparse as insufficient', () => {
  const snapshot = extractVideoStrategySnapshot(vmilEducation, undefined, 'human_led');
  const check = (scene3) => validateVideoMarketingOutput({ snapshot, script: { ...vmilScript, scene3 } });
  assert.throws(() => check({ audioScript: 'Jual saham.' }), /CTA membahas/);
  assert.throws(() => check({ audioScript: 'Oke.' }), /INSUFFICIENT/);
  assert.doesNotThrow(() => check({ audioScript: 'Pelajari panduan.' }));
});

test('VMIL hardening selects assets by purpose and active source', () => {
  const imageDataUrl = 'data:image/png;base64,YQ==';
  const ads = { ugcCharacterSource: 'upload', ugcModelImage: imageDataUrl, ugcProductCoverImage: imageDataUrl,
    nonUgcConfigs: { product_led: { productAssets: [{ kind: 'page_preview', imageDataUrl }, { kind: 'mockup', imageDataUrl }] } } };
  const prod = extractVideoStrategySnapshot(vmilEducation, ads, 'product_led').marketingBrief.assets;
  assert.deepEqual(prod.hook.map(asset => asset.value.kind), ['cover', 'mockup']);
  assert.deepEqual(prod.demonstration.map(asset => asset.value.kind), ['page_preview']);
  assert.deepEqual(prod.cta.map(asset => asset.value.kind), ['cover', 'mockup']);
  assert.equal(prod.proof.provenance, 'MISSING');
  const ugc = extractVideoStrategySnapshot(vmilEducation, ads, 'human_led').marketingBrief.assets;
  assert.deepEqual(ugc.hook.map(asset => asset.source), ['adsInputState.ugcProductCoverImage', 'adsInputState.ugcModelImage']);
  assert.deepEqual(ugc.demonstration, []);
});

test('VMIL hardening reads UGC communication goal only from a current Human Led recommendation', () => {
  const ads = { nonUgcConfigs: { product_led: { communicationGoal: 'Demo produk' } }, videoRecommendation: {
    strategyFingerprint: buildVideoStrategyFingerprint(vmilEducation), recommendation: {
      recommendedMode: 'human_led', strategicConfig: { communicationGoal: 'Bangun awareness guru' },
    },
  } };
  assert.equal(extractVideoStrategySnapshot(vmilEducation, ads, 'human_led').marketingBrief.communicationGoal.value, 'Bangun awareness guru');
  assert.equal(extractVideoStrategySnapshot(vmilEducation, ads, 'product_led').marketingBrief.communicationGoal.value, 'Demo produk');
  ads.videoRecommendation.recommendation.recommendedMode = 'motion_led';
  assert.equal(extractVideoStrategySnapshot(vmilEducation, ads, 'human_led').marketingBrief.communicationGoal.provenance, 'MISSING');
  ads.videoRecommendation.recommendation.recommendedMode = 'human_led';
  ads.videoRecommendation.strategyFingerprint = 'stale';
  assert.equal(extractVideoStrategySnapshot(vmilEducation, ads, 'human_led').marketingBrief.communicationGoal.provenance, 'MISSING');
});

test('VMIL provenance distinguishes education research, approved deliverables, and missing mechanism', () => {
  const project = createBaseUmkmProject(vmilEducation);
  const snapshot = extractVideoStrategySnapshot(project, undefined, 'human_led');
  const brief = snapshot.marketingBrief;
  assert.equal(brief.deliverables.provenance, 'VERIFIED');
  assert.equal(brief.mechanism.provenance, 'MISSING');
  assert.equal(snapshot.productFacts.hasConcreteMechanism, false);
  assert.equal(brief.desires[0].source, 'audienceData.input.desires');
  assert.equal(brief.objections.provenance, 'INFERRED');
  assert.deepEqual(brief.evidence, []);
  assert.match(buildVideoRecommendationPrompt(snapshot).prompt, /Rencana pesan dari brief/);
});

test('VMIL scopes digital template screenshots and does not repurpose them as proof or UGC assets', () => {
  const project = createBaseUmkmProject({ adsInputState: { nonUgcConfigs: { product_led: { productAssets: [
    { kind: 'screenshot', label: 'Lembar Kas', imageDataUrl: 'data:image/png;base64,YQ==' },
  ] } } } });
  const productLed = extractVideoStrategySnapshot(project, undefined, 'product_led').marketingBrief;
  assert.equal(productLed.assets.demonstration[0].source, 'adsInputState.nonUgcConfigs.product_led.productAssets[0]');
  assert.equal(productLed.assets.proof.provenance, 'MISSING');
  for (const mode of ['human_led', 'motion_led', 'story_led']) {
    assert.deepEqual(extractVideoStrategySnapshot(project, undefined, mode).marketingBrief.assets.demonstration, []);
  }
});

test('VMIL grounds specific mechanisms and records the exact verified evidence field', () => {
  const project = { initialProductData: { productName: 'Dispenser Takaran', productMechanism: 'Putar dial untuk memilih volume lalu tekan tuas.' },
    validationData: { output: { verified_testimonials: ['Testimoni pembeli: tuas mudah ditekan'] } } };
  const snapshot = extractVideoStrategySnapshot(project, undefined, 'product_led');
  assert.equal(snapshot.marketingBrief.mechanism.provenance, 'VERIFIED');
  assert.equal(snapshot.marketingBrief.mechanism.source, 'initialProductData.productMechanism');
  assert.equal(snapshot.marketingBrief.evidence[0].source, 'validationData.output.verified_testimonials');
});

test('VMIL allows relevant creative and rejects unsupported claims, CTA, visuals and audio mismatch', () => {
  const snapshot = extractVideoStrategySnapshot(vmilEducation, undefined, 'human_led');
  assert.doesNotThrow(() => validateVideoMarketingOutput({ snapshot, script: vmilScript }));
  const reject = (scene, patch, reason) => assert.throws(() => validateVideoMarketingOutput({ snapshot,
    script: { ...vmilScript, [scene]: { ...vmilScript[scene], ...patch } } }), reason);
  reject('scene2', { audioScript: 'Pasti berhasil dengan panduan ini.' }, /hasil terjamin/);
  reject('scene2', { audioScript: 'Testimoni pembeli membuktikan materi ini.' }, /social proof/);
  reject('scene2', { visualDescription: 'Dashboard menghitung otomatis.' }, /mekanisme/);
  reject('scene2', { imagePrompt: 'Use the actual product screenshot.' }, /aset/);
  reject('scene2', { googleFlowPrompt: 'Spoken script: "Kalimat lain."' }, /dialog naskah/);
  reject('scene2', { imagePrompt: 'A printed book.', googleFlowPrompt:
    `A smartphone screen. Spoken script: "${vmilScript.scene2.audioScript}"` }, /media utama berbeda/i);
  reject('scene3', { audioScript: 'Beli sekarang dengan harga Rp 99.000.' }, /nominal harga/);
  reject('scene3', { audioScript: 'Beli sekarang.' }, /CTA transaksi/);
});

test('VMIL quality checks a regenerated scene in the full narrative without changing the other beats', () => {
  const snapshot = extractVideoStrategySnapshot(vmilEducation, undefined, 'human_led');
  const revised = { ...vmilScript, scene2: { audioScript: 'Guru dapat memakai latihan bacaan dalam panduan belajar.' } };
  assert.doesNotThrow(() => validateVideoMarketingOutput({ snapshot, script: revised }));
  assert.strictEqual(revised.scene1, vmilScript.scene1);
  assert.strictEqual(revised.scene3, vmilScript.scene3);
  assert.throws(() => validateVideoMarketingOutput({ snapshot, script: {
    ...vmilScript,
    scene2: { audioScript: 'Campur tepung telur gula lalu panggang adonan.' },
  } }), /Hook dan solusi/);
});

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
    const cfg = { ...configs[item.mode], creativeStrategy: item.strategy, audioMode: "voiceover_id" };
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
      creativeStrategy: strategy,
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
  const packB = parseAndNormalizeNonUgcPack(
    buildValidNonUgcAiResponse("product_led", "problem_solution", true),
    "product_led",
    { ...cfg, creativeStrategy: "problem_solution" }
  );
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
    const cfg = { ...configs[mode], creativeStrategy: strategy, audioMode: "voiceover_id" };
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
    const cfg = {
      ...configs[mode],
      creativeStrategy: strategy,
      audioMode: "music_sfx_only",
      musicVibe: "Crisp modern instrumental pulse",
    };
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

// ============================================================
// MQ01 - MQ10: Non-UGC Marketing Quality, Continuity & Prompt Precision
// Benchmark Digital Product Fixture: Ebook Panduan Tidur Bayi
// ============================================================

function createBabySleepEbookProject(overrides = {}) {
  return {
    id: "proj-ebook-tidur-bayi",
    name: "Ebook Panduan Tidur Bayi",
    productStatus: "no_product",
    initialProductData: {
      brandName: "LullabyKecil",
      productName: "Ebook Panduan Tidur Nyenyak Bayi 0-12 Bulan",
      productFormat: "ebook-pdf",
      productTopic: "Pola Tidur Bayi & Rutinitas Malam Orang Tua Baru",
      targetMarket: "Ibu dan orang tua baru dengan bayi usia 0-12 bulan di perkotaan",
      audiencePainPoint: "Bayi sering terbangun tiap jam di malam hari dan orang tua kelelahan menidurkan berjam-jam",
      mainPromise: "Bantu bangun rutinitas tidur malam bayi yang lebih tenang dan terstruktur tanpa drama tangisan berkepanjangan",
    },
    nicheData: {
      selectedOption: { title: "Parenting Praktis & Kebiasaan Tidur Sehat Bayi 0-12 Bulan" },
    },
    audienceData: {
      selectedOption: { title: "Orang Tua Baru (Ibu 25-36 Tahun) dengan Bayi 0-12 Bulan" },
    },
    painPointData: {
      selectedOption: { title: "Tidur malam terputus berkali-kali karena bayi susah lepas gendongan dan belum punya sinyal tidur teratur" },
    },
    validationData: {
      selectedOption: {
        title: "Banyak ibu baru mencari panduan praktis jadwal tidur bayi 0-12 bulan yang bisa langsung dipraktikkan di rumah",
        verified: false,
      },
    },
    positioningData: {
      selectedOption: {
        title: "Panduan praktis langkah demi langkah berbasis ritme alami bayi 0-12 bulan dengan checklist rutinitas malam siap pakai",
      },
    },
    offerData: {
      expressDraft: true,
      draft: {
        main_offer: "Ebook Panduan Tidur Nyenyak Bayi 0-12 Bulan + Checklist Rutinitas Malam",
        promise: "Panduan terstruktur mengenali jendela kantuk bayi dan menata rutinitas tidur malam yang konsisten",
      },
    },
    marketingAngles: {
      selectedOption: { title: "Bukan Bayinya yang Rewel, Melainkan Sinyal Kantuknya Sering Terlewat" },
    },
    copyDirection: {
      selectedOption: {
        title: "Tunjukkan friksi malam hari lalu jelaskan mekanisme jendela kantuk & checklist 15 menit sebelum tidur",
        ctas: ["Pelajari Isi Ebook Tidur Bayi"],
      },
    },
    brandFoundationData: {
      brandName: "LullabyKecil",
      communicationStyle: ["Empatik", "Tenang", "Praktis"],
      visualDirection: "Warm sage green, soft cream, gentle nursery twilight palette",
    },
    adsInputState: {},
    ...overrides,
  };
}

function buildBabySleepMockedAiResponse(mode, strategy, withVoiceover = true) {
  const spoken1 = withVoiceover
    ? "Bayi sudah menguap tapi tetap menangis saat diletakkan di kasur malam hari?"
    : "";
  const spoken2 = withVoiceover
    ? "Ebook ini memandu jendela kantuk dan checklist rutinitas lima belas menit setiap malam."
    : "";
  const spoken3 = withVoiceover
    ? "Unduh panduan lengkapnya dan mulai terapkan langkah tenang malam ini di rumah."
    : "";

  const narrationCue =
    mode === "story_led"
      ? "Off-screen Indonesian narration with natural Indonesian pronunciation, warm empathetic young-mother vocal character and steady calm tempo, synchronized with the situational visual beats (no forced character lip-sync, music kept subtle beneath voice)"
      : mode === "product_led"
      ? "Indonesian product narration with natural Indonesian pronunciation, warm calm parent-mentor vocal character and steady base tempo, synchronized with the product visual beats (no talking-head lip-sync, music kept subtle beneath voice)"
      : "Indonesian voiceover with natural Indonesian pronunciation, warm clear vocal character and steady base tempo, synchronized with the motion graphic beats (no talking-head lip-sync, music kept subtle beneath voice)";

  const noVoCue =
    "Instrumental background music and sound effects only, no narrator, no spoken dialogue, no lip-sync (visual preserves clean safe-zone for Indonesian overlay text)";

  const musicS1 = "Warm soft piano & gentle acoustic lullaby bed in warm calm tempo, gentle hook opening";
  const musicS2 = "Warm soft piano & gentle acoustic lullaby bed evolving smoothly with clearer steady chord support";
  const musicS3 = "Warm soft piano & gentle acoustic lullaby bed resolving warmly into a calm reassuring cadence";

  const makeFlow = (sceneVisual, cam, spoken, music, sfx) => {
    const audioBlock = withVoiceover
      ? `Audio: ${narrationCue}. Spoken script (Indonesian): "${spoken}".`
      : `Audio: ${noVoCue}.`;
    return `${sceneVisual} Camera direction: ${cam}. ${audioBlock} Music direction: ${music}. SFX direction: ${sfx}. Duration: 8 seconds.`;
  };

  const baseVisuals =
    mode === "product_led"
      ? [
          "A 9:16 vertical close-up illustrative concept mockup shot of a sage-green and cream tablet resting on a tidy warm wooden nursery side table displaying a clean baby sleep routine checklist page, soft warm lamp light, clean upper safe-zone negative space",
          "A 9:16 vertical smooth tilt shot over a sage-green and cream digital ebook concept mockup resting on the tidy warm wooden nursery side table as a parent hand gently swipes to the 15-minute bedtime schedule diagram, soft warm lamp light",
          "A 9:16 vertical framed close-up of the sage-green and cream ebook cover concept mockup beside a folded cream muslin cloth on the tidy warm wooden nursery side table under warm evening lamp light, clean centered safe-zone space",
        ]
      : mode === "motion_led"
      ? [
          "A 9:16 vertical kinetic editorial motion graphic animation on a warm soft cream background with sage-green card accent showing a simple clock arc highlighting missed baby sleepy cues, clean minimalist typography safe-zone",
          "A 9:16 vertical kinetic motion graphic diagram on the warm soft cream background with sage-green geometric progress bars illustrating three calm bedtime steps—dim lights, gentle cue, crib transition",
          "A 9:16 vertical crisp editorial motion graphic card on the warm soft cream background framed with a sage-green ebook cover icon and clear bottom safe-zone callout frame",
        ]
      : [
          "A 9:16 vertical cinematic situational shot of an Indonesian mother in a cream cotton cardigan standing near a warm wooden baby crib in a softly lit sage-and-cream nursery gently rocking a tired infant during late evening, natural warm bedside glow",
          "A 9:16 vertical cinematic medium shot in the softly lit sage-and-cream nursery showing the Indonesian mother in the cream cotton cardigan sitting by the bedside lamp reading a sage-green tablet sleep checklist while adjusting the room lamp warmer",
          "A 9:16 vertical cinematic warm close-up in the softly lit sage-and-cream nursery showing the Indonesian mother in the cream cotton cardigan calmly placing her resting baby in the warm wooden crib under steady amber bedside light",
        ];

  return {
    mode,
    creativeStrategy: strategy,
    productTitle: "Ebook Panduan Tidur Nyenyak Bayi 0-12 Bulan",
    summary: {
      messageFocus: "Mengenali jendela kantuk bayi 0-12 bulan lewat checklist rutinitas 15 menit",
      marketingAngle: "Bukan Bayinya yang Rewel, Melainkan Sinyal Kantuknya Sering Terlewat",
      hookIdea: "Bayi sudah menguap tapi tetap menangis saat diletakkan di kasur malam hari?",
      communicationGoal: "Consideration & edukasi terarah menuju pengenalan isi ebook secara jujur",
      ctaText: "Pelajari Isi Ebook Tidur Bayi",
      assetRequirements: [
        "Mockup cover Ebook Panduan Tidur Nyenyak Bayi 0-12 Bulan (saat ini visual menggunakan concept mockup)",
        "Cuplikan 1 halaman checklist rutinitas 15 menit",
      ],
      editingGuidance:
        "Pasang overlay Bahasa Indonesia pada area safe-zone atas/bawah, dan gunakan SATU continuous background music bed warm soft piano saat penggabungan klip di editor karena render terpisah di Google Flow tidak menjamin kesinambungan musik identik.",
    },
    script: {
      scene1: {
        title: "Scene 1: Hook (8 Detik)",
        objective: "Hook",
        durationSeconds: 8,
        visualDescription:
          mode === "product_led"
            ? "Concept mockup ilustrasi cover & halaman checklist jadwal tidur bayi pada tablet di meja kayu kamar bernuansa sage-krem (bukan foto aset asli yang diunggah)."
            : "Visual pembuka yang langsung memotret kebingungan orang tua saat bayi menangis walau sudah mengantuk di malam hari.",
        cameraDirection: "Gentle 3-second vertical push-in holding clean safe-zone",
        imagePrompt: `${baseVisuals[0]}, high-craft commercial photography aesthetic --ar 9:16`,
        googleFlowPrompt: makeFlow(
          baseVisuals[0],
          "Gentle 3-second vertical push-in holding clean safe-zone",
          spoken1,
          musicS1,
          "Soft evening room ambience and gentle paper or UI tap SFX"
        ),
        spokenScript: spoken1,
        audioDirection: withVoiceover
          ? "Suara narator perempuan muda empatik dan tenang, tempo stabil"
          : "Instrumen piano lembut hangat dengan SFX ruangan malam halus (Tanpa Voiceover)",
        musicDirection: musicS1,
        sfxDirection: "Soft evening room ambience and gentle paper or UI tap SFX",
        overlayText: "Menguap Tapi Tetap Rewel?",
        subtitleText: spoken1,
        editingNotes:
          "Tempatkan overlay teks di area atas safe-zone; bila mode product_led, beri keterangan kecil bahwa tampilan tablet adalah ilustrasi concept mockup.",
        assetChecklist: ["Judul cover ebook", "Teks overlay hook"],
      },
      scene2: {
        title: "Scene 2: Solution (8 Detik)",
        objective: "Solution",
        durationSeconds: 8,
        visualDescription:
          "Menjelaskan mekanisme inti ebook: mengenali jendela kantuk bayi 0-12 bulan dan urutan checklist 15 menit sebelum tidur.",
        cameraDirection: "Slow smooth vertical pan over checklist flow for 4 seconds",
        imagePrompt: `${baseVisuals[1]}, clean detail focus --ar 9:16`,
        googleFlowPrompt: makeFlow(
          baseVisuals[1],
          "Slow smooth vertical pan over checklist flow for 4 seconds",
          spoken2,
          musicS2,
          "Crisp soft page-turn chime synced to bedtime checklist step highlight"
        ),
        spokenScript: spoken2,
        audioDirection: withVoiceover
          ? "Narator sama konsisten, intonasi menjelaskan langkah praktis dengan tenang"
          : "Piano hangat berkembang rapi dengan SFX transisi lembut (Tanpa Voiceover)",
        musicDirection: musicS2,
        sfxDirection: "Crisp soft page-turn chime synced to bedtime checklist step highlight",
        overlayText: "Cek Jendela Kantuk & Rutinitas 15 Menit",
        subtitleText: spoken2,
        editingNotes:
          "Pastikan satu fokus visual terbaca jelas; hindari teks terlalu kecil di luar safe-zone.",
        assetChecklist: ["Poin isi checklist 15 menit"],
      },
      scene3: {
        title: "Scene 3: CTA (8 Detik)",
        objective: "CTA",
        durationSeconds: 8,
        visualDescription:
          "Penegasan manfaat praktis ebook panduan tidur bayi dan ajakan satu tindakan jelas untuk mempelajari isi panduan.",
        cameraDirection: "Steady warm frame holding clear center focus",
        imagePrompt: `${baseVisuals[2]}, serene evening lighting --ar 9:16`,
        googleFlowPrompt: makeFlow(
          baseVisuals[2],
          "Steady warm frame holding clear center focus",
          spoken3,
          musicS3,
          "Warm soft chime accent closing calmly on CTA cue"
        ),
        spokenScript: spoken3,
        audioDirection: withVoiceover
          ? "Narator sama konsisten, penekanan hangat meyakinkan pada satu CTA"
          : "Resolusi musik piano hangat dan chime lembut penutup (Tanpa Voiceover)",
        musicDirection: musicS3,
        sfxDirection: "Warm soft chime accent closing calmly on CTA cue",
        overlayText: "Pelajari Isi Ebook Tidur Bayi",
        subtitleText: spoken3,
        editingNotes:
          "Gunakan satu continuous background music bed lintas 3 scene saat final editing karena klip terpisah Google Flow dapat memiliki variasi timbre audio.",
        assetChecklist: ["CTA utama & tombol arahan"],
      },
    },
  };
}

test("MQ01: Marketing context & product facts injected accurately from baby sleep ebook project", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);

  assert.equal(snapshot.brandName, "LullabyKecil");
  assert.match(snapshot.audience, /Bayi 0-12 Bulan/i);
  assert.match(snapshot.painPoint, /tidur malam terputus/i);
  assert.match(snapshot.positioning, /ritme alami bayi/i);
  assert.equal(snapshot.offerStatus, "draft_not_approved");
  assert.equal(snapshot.hasVerifiedSocialProof, false);
  assert.match(snapshot.brandVisualDirection, /Warm sage green/i);

  const configs = normalizeNonUgcConfigs({}, snapshot);
  for (const mode of ["product_led", "motion_led", "story_led"]) {
    const cfg = {
      ...configs[mode],
      communicationGoal: "Consideration & edukasi terarah menuju pengenalan isi ebook secara jujur",
      musicVibe: "Warm soft piano & gentle acoustic lullaby bed",
    };
    const payload = buildNonUgcPromptPayload({
      mode,
      config: cfg,
      snapshot,
      campaignContext: "Konteks Kampanye: Ebook Panduan Tidur Bayi LullabyKecil",
    });

    assert.match(payload.prompt, /Nama Brand: LullabyKecil/);
    assert.match(payload.prompt, /Warm sage green, soft cream/);
    assert.match(payload.prompt, /Empatik, Tenang, Praktis/);
    assert.match(payload.prompt, /Bayi 0-12 Bulan/i);
    assert.match(payload.prompt, /ritme alami bayi/i);
    assert.match(payload.prompt, /Status Offer: draft_not_approved/);
    assert.match(payload.systemInstruction, /Senior Direct Response Advertising Creative Director and Video Production Director/);
    assert.match(payload.systemInstruction, /Awareness.*Consideration.*Conversion/i);
    assert.match(payload.systemInstruction, /0-3 detik pertama/);
    assert.match(payload.systemInstruction, /NEVER merely mention the product name/i);
  }
});

test("MQ02: All 8 creative strategies map to Hook/Solution/CTA plus mode-specific marketing rules", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const configs = normalizeNonUgcConfigs({}, snapshot);

  const expectedStrategyHints = {
    problem_solution: /Problem Solution -> Scene 1 \(Hook\).*Scene 2 \(Solution\).*Scene 3 \(CTA\)/,
    product_proof: /Product Proof -> Scene 1 \(Hook\).*Scene 2 \(Solution\).*Scene 3 \(CTA\)/,
    education: /Education -> Scene 1 \(Hook\).*Scene 2 \(Solution\).*Scene 3 \(CTA\)/,
    benefit_comparison: /Benefit Comparison -> Scene 1 \(Hook\).*Scene 2 \(Solution\).*Scene 3 \(CTA\)/,
    transformation: /Transformation -> Scene 1 \(Hook\).*Scene 2 \(Solution\).*Scene 3 \(CTA\)/,
    objection_handling: /Objection Handling -> Scene 1 \(Hook\).*Scene 2 \(Solution\).*Scene 3 \(CTA\)/,
    direct_offer: /Direct Offer -> Scene 1 \(Hook\).*Scene 2 \(Solution\).*Scene 3 \(CTA\)/,
    social_proof: /Social Proof -> Scene 1 \(Hook\).*Scene 2 \(Solution\).*Scene 3 \(CTA\)/,
  };

  for (const strategy of Object.keys(expectedStrategyHints)) {
    const cfg = { ...configs.product_led, creativeStrategy: strategy };
    const payload = buildNonUgcPromptPayload({
      mode: "product_led",
      config: cfg,
      snapshot,
      campaignContext: "Konteks: Ebook Tidur Bayi",
    });
    assert.match(payload.systemInstruction, expectedStrategyHints[strategy]);
    assert.match(payload.prompt, expectedStrategyHints[strategy]);
  }

  const productPayload = buildNonUgcPromptPayload({
    mode: "product_led",
    config: configs.product_led,
    snapshot,
    campaignContext: "Konteks: Ebook Tidur Bayi",
  });
  assert.match(productPayload.systemInstruction, /jangan menyamarkan mockup AI sebagai produk asli/i);

  const motionPayload = buildNonUgcPromptPayload({
    mode: "motion_led",
    config: configs.motion_led,
    snapshot,
    campaignContext: "Konteks: Ebook Tidur Bayi",
  });
  assert.match(motionPayload.systemInstruction, /Satu fokus visual dan satu informasi utama per scene/i);
  assert.match(motionPayload.systemInstruction, /Hindari visual abstrak atau dekoratif yang tidak memiliki makna pemasaran/i);

  const storyPayload = buildNonUgcPromptPayload({
    mode: "story_led",
    config: configs.story_led,
    snapshot,
    campaignContext: "Konteks: Ebook Tidur Bayi",
  });
  assert.match(storyPayload.systemInstruction, /hubungan sebab-akibat yang logis/i);
  assert.match(storyPayload.systemInstruction, /turning point pada Scene 2/i);
});

test("MQ03: Anti-fabrication & unverified evidence/offer/asset honesty guards work strictly", () => {
  const unverifiedProject = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(unverifiedProject);
  const configs = normalizeNonUgcConfigs({}, snapshot);

  const socialProofPayload = buildNonUgcPromptPayload({
    mode: "product_led",
    config: { ...configs.product_led, creativeStrategy: "social_proof" },
    snapshot,
    campaignContext: "Konteks: Ebook Tidur Bayi",
  });
  assert.match(socialProofPayload.systemInstruction, /hasVerifiedSocialProof = false/);
  assert.match(socialProofPayload.systemInstruction, /DILARANG mengarang testimoni/);
  assert.match(socialProofPayload.systemInstruction, /ASET VISUAL PRODUK AKTUAL BELUM TERSEDIA/);
  assert.match(socialProofPayload.systemInstruction, /concept mockup/);
  assert.match(socialProofPayload.prompt, /Harga\/promo belum terkonfirmasi — JANGAN mengarang nominal harga\/diskon\/bonus/);

  // Recommendation validator blocks hallucinated social_proof when proof is unverified
  const rec = validateVideoRecommendation(
    {
      recommendedMode: "product_led",
      modeRationale: "Cocok menampilkan contoh checklist ebook.",
      alternativeModes: [
        { mode: "story_led", reason: "Menggambarkan rutinitas malam." },
        { mode: "motion_led", reason: "Memvisualisasikan jendela kantuk." },
      ],
      creativeStrategy: "social_proof",
      strategicConfig: {
        messageFocus: "Checklist tidur bayi",
        marketingAngle: "Sinyal kantuk",
        hook: "Bayi rewel malam?",
        communicationGoal: "Consideration",
        cta: "Pelajari isi ebook",
      },
      talentConfig: {
        talentNeeded: false,
        roleLabel: "Tanpa Talent",
        gender: "none",
        ageRange: "none",
        targetDemographic: "Tidak memerlukan talent",
        characterStyleNote: "Fokus halaman ebook",
      },
      productionConfig: {
        visualStyle: "Warm sage cream",
        cameraDirection: "Slow top-down slide",
        pacing: "Stabil 8 detik per scene",
        audioStyle: "voiceover_id",
        musicVibe: "Warm soft piano",
        voiceoverNeeded: true,
        assetNeeded: true,
        assetChecklist: ["Mockup cover"],
        sceneFocus: { scene1: "Hook", scene2: "Solution", scene3: "CTA" },
      },
      warnings: [],
    },
    snapshot
  );
  assert.equal(rec.creativeStrategy, "product_proof");
  assert.ok(rec.warnings.some((w) => /Social Proof dialihkan/i.test(w)));

  // Mocked AI pack preserves honest concept mockup disclosure without invented pricing
  const mockedAi = buildBabySleepMockedAiResponse("product_led", "education", true);
  const pack = parseAndNormalizeNonUgcPack(mockedAi, "product_led", {
    ...configs.product_led,
    creativeStrategy: "education",
    audioMode: "voiceover_id",
  });
  const fullText = buildNonUgcFullPackText(pack, configs.product_led);
  assert.match(fullText, /concept mockup/i);
  assert.doesNotMatch(fullText, /Rp\s*\d|diskon\s*50%|terjual\s*10\.000/i);
});

test("MQ04: Visual continuity rules enforce standalone repeated descriptors & palette consistency", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const configs = normalizeNonUgcConfigs({}, snapshot);

  const payload = buildNonUgcPromptPayload({
    mode: "story_led",
    config: configs.story_led,
    snapshot,
    campaignContext: "Konteks: Ebook Tidur Bayi",
  });

  assert.match(payload.systemInstruction, /Visual Continuity Plan/);
  assert.match(payload.systemInstruction, /MUST work standalone: explicitly repeat concrete visual descriptors/);
  assert.match(payload.systemInstruction, /instead of bare phrases like "same woman", "same product", or "same room"/);
  assert.match(payload.systemInstruction, /Warm sage green, soft cream/);

  const mockedAi = buildBabySleepMockedAiResponse("story_led", "transformation", true);
  const pack = parseAndNormalizeNonUgcPack(mockedAi, "story_led", {
    ...configs.story_led,
    audioMode: "voiceover_id",
  });
  for (const key of ["scene1", "scene2", "scene3"]) {
    assert.match(pack.script[key].imagePrompt, /Indonesian mother in a cream cotton cardigan|Indonesian mother in the cream cotton cardigan/);
    assert.match(pack.script[key].imagePrompt, /sage-and-cream nursery/);
    assert.match(pack.script[key].googleFlowPrompt, /Indonesian mother in (?:a|the) cream cotton cardigan/);
    assert.doesNotMatch(pack.script[key].googleFlowPrompt, /\b(?:same woman|same product|same room)\b/i);
  }
});

test("MQ05: Audio continuity rules unify narrator profile, single music identity, and editing bed notice", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const configs = normalizeNonUgcConfigs({}, snapshot);

  const payload = buildNonUgcPromptPayload({
    mode: "product_led",
    config: { ...configs.product_led, audioMode: "voiceover_id", musicVibe: "Warm soft piano & gentle acoustic lullaby bed" },
    snapshot,
    campaignContext: "Konteks: Ebook Tidur Bayi",
  });

  assert.match(payload.systemInstruction, /Audio Continuity Plan/);
  assert.match(payload.systemInstruction, /KONSISTENSI PROFIL NARATOR di seluruh 3 scene/);
  assert.match(payload.systemInstruction, /ONE coherent musical identity/);
  assert.match(payload.systemInstruction, /ONE continuous background music bed during final video editing\/assembly/);
  assert.match(payload.systemInstruction, /NEVER promise identical voice timbre or seamless music generation from separate Google Flow renders/);
  assert.match(payload.systemInstruction, /scene-specific SFX matched to each scene's concrete visual action/);

  const cues = resolveNonUgcSceneAudioCues({
    mode: "story_led",
    audioMode: "voiceover_id",
    musicVibe: "Warm soft piano & gentle acoustic lullaby bed",
  });
  assert.match(cues.audioInstruction, /consistent vocal character and steady base tempo/);
  assert.match(cues.audioInstruction, /music kept subtle beneath voice/);

  const mockedAi = buildBabySleepMockedAiResponse("story_led", "problem_solution", true);
  const pack = parseAndNormalizeNonUgcPack(mockedAi, "story_led", {
    ...configs.story_led,
    creativeStrategy: "problem_solution",
    audioMode: "voiceover_id",
    musicVibe: "Warm soft piano & gentle acoustic lullaby bed",
  });
  assert.match(pack.summary.editingGuidance, /continuous background music bed/i);
  assert.match(pack.summary.editingGuidance, /tidak menjamin kesinambungan musik identik/i);
  assert.notEqual(pack.script.scene1.sfxDirection, pack.script.scene2.sfxDirection);
  assert.notEqual(pack.script.scene2.sfxDirection, pack.script.scene3.sfxDirection);
});

test("MQ06: Google Flow prompt precision, 8-element canonical check & strict idempotency", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const configs = normalizeNonUgcConfigs({}, snapshot);

  for (const mode of ["product_led", "motion_led", "story_led"]) {
    for (const audioMode of ["voiceover_id", "music_sfx_only"]) {
      const mocked = buildBabySleepMockedAiResponse(mode, "education", audioMode === "voiceover_id");
      const cfg = {
        ...configs[mode],
        creativeStrategy: "education",
        audioMode,
        musicVibe: "Warm soft piano & gentle acoustic lullaby bed",
      };
      const pack = parseAndNormalizeNonUgcPack(mocked, mode, cfg);

      for (const key of ["scene1", "scene2", "scene3"]) {
        const prompt = pack.script[key].googleFlowPrompt;
        assert.ok(prompt.startsWith("A 9:16 vertical "));
        assert.equal((prompt.match(/Camera direction:/gi) || []).length, 1);
        assert.equal((prompt.match(/Audio:/gi) || []).length, 1);
        assert.equal((prompt.match(/Music direction:/gi) || []).length, 1);
        assert.equal((prompt.match(/SFX direction:/gi) || []).length, 1);
        assert.equal((prompt.match(/Duration:\s*8 seconds\./gi) || []).length, 1);
        assert.match(prompt, /Duration:\s*8 seconds\.$/);

        if (audioMode === "voiceover_id") {
          assert.equal((prompt.match(/Spoken script \(Indonesian\):/gi) || []).length, 1);
          assert.ok(prompt.includes(`"${pack.script[key].spokenScript}"`));
        } else {
          assert.doesNotMatch(prompt, /Spoken script/i);
          assert.match(prompt, /no narrator, no spoken dialogue, no lip-sync/i);
        }

        // Strict idempotency check
        const formattedAgain = formatNonUgcGoogleFlowPrompt({
          mode,
          audioMode,
          musicVibe: cfg.musicVibe,
          scene: pack.script[key],
          cameraDirectionFallback: cfg.cameraDirection,
        });
        assert.equal(formattedAgain, prompt);
      }
    }
  }

  // Dirty duplicated headers get stripped and normalized once cleanly
  const duplicatedDirty = formatNonUgcGoogleFlowPrompt({
    mode: "product_led",
    audioMode: "voiceover_id",
    musicVibe: "Warm soft piano bed",
    scene: {
      cameraDirection: "Gentle 3-second vertical push-in",
      spokenScript: "Ebook ini memandu jendela kantuk dan checklist rutinitas malam.",
      sfxDirection: "Soft page-turn chime",
      googleFlowPrompt:
        "A 9:16 vertical close-up illustrative mockup of a sage-green tablet on a wooden side table. Camera direction: Old cam. Camera direction: Another cam. Audio: Old audio. Duration: 8 seconds.",
    },
  });
  assert.equal((duplicatedDirty.match(/Camera direction:/gi) || []).length, 1);
  assert.equal((duplicatedDirty.match(/Audio:/gi) || []).length, 1);
  assert.equal((duplicatedDirty.match(/Duration:\s*8 seconds\./gi) || []).length, 1);
  assert.equal(
    formatNonUgcGoogleFlowPrompt({
      mode: "product_led",
      audioMode: "voiceover_id",
      musicVibe: "Warm soft piano bed",
      scene: {
        cameraDirection: "Gentle 3-second vertical push-in",
        spokenScript: "Ebook ini memandu jendela kantuk dan checklist rutinitas malam.",
        sfxDirection: "Soft page-turn chime",
        googleFlowPrompt: duplicatedDirty,
      },
    }),
    duplicatedDirty
  );
});

test("MQ07: Exact Indonesian spokenScript preservation across script, prompts, full pack & Campaign Pack", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const configs = normalizeNonUgcConfigs({}, snapshot);

  for (const mode of ["product_led", "motion_led", "story_led"]) {
    const mocked = buildBabySleepMockedAiResponse(mode, "problem_solution", true);
    const cfg = {
      ...configs[mode],
      creativeStrategy: "problem_solution",
      audioMode: "voiceover_id",
      musicVibe: "Warm soft piano & gentle acoustic lullaby bed",
    };
    const pack = parseAndNormalizeNonUgcPack(mocked, mode, cfg);

    const exactScripts = [
      "Bayi sudah menguap tapi tetap menangis saat diletakkan di kasur malam hari?",
      "Ebook ini memandu jendela kantuk dan checklist rutinitas lima belas menit setiap malam.",
      "Unduh panduan lengkapnya dan mulai terapkan langkah tenang malam ini di rumah.",
    ];

    const sceneKeys = ["scene1", "scene2", "scene3"];
    sceneKeys.forEach((key, idx) => {
      const expectedLine = exactScripts[idx];
      assert.equal(pack.script[key].spokenScript, expectedLine);
      assert.ok(buildNonUgcSceneScriptText(pack.script[key], pack, cfg).includes(expectedLine));
      assert.ok(buildNonUgcSceneVideoPrompt(pack.script[key], pack, cfg).includes(`"${expectedLine}"`));
    });

    const allVideoPrompts = buildNonUgcAllVideoPromptsText(pack, cfg);
    const fullPackText = buildNonUgcFullPackText(pack, cfg);
    for (const line of exactScripts) {
      assert.ok(allVideoPrompts.includes(`"${line}"`));
      assert.ok(fullPackText.includes(line));
    }

    const campaignProject = createBabySleepEbookProject({
      adsInputState: {
        selectedVideoPackMode: mode,
        nonUgcConfigs: { ...configs, [mode]: cfg },
        nonUgcOutputs: { [mode]: pack },
      },
    });
    const campaignPack = buildMetaAdsCampaignPack(campaignProject);
    assert.equal(campaignPack.video_ads.length, 1);
    assert.equal(campaignPack.video_ads[0].production_mode, mode);
    campaignPack.video_ads[0].scenes.forEach((s, idx) => {
      assert.equal(s.spokenScript, exactScripts[idx]);
      assert.ok(s.googleFlowPrompt.includes(`"${exactScripts[idx]}"`));
    });
  }
});

test("MQ08: Music + SFX Only integrity across all 3 Non-UGC modes for baby sleep ebook", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const configs = normalizeNonUgcConfigs({}, snapshot);

  for (const mode of ["product_led", "motion_led", "story_led"]) {
    const mocked = buildBabySleepMockedAiResponse(mode, "benefit_comparison", false);
    const cfg = {
      ...configs[mode],
      creativeStrategy: "benefit_comparison",
      audioMode: "music_sfx_only",
      musicVibe: "Warm soft piano & gentle acoustic lullaby bed",
    };
    const pack = parseAndNormalizeNonUgcPack(mocked, mode, cfg);

    for (const key of ["scene1", "scene2", "scene3"]) {
      assert.equal(pack.script[key].spokenScript, "");
      const scriptText = buildNonUgcSceneScriptText(pack.script[key], pack, cfg);
      const flowText = buildNonUgcSceneVideoPrompt(pack.script[key], pack, cfg);
      assert.match(scriptText, /Tanpa narasi/);
      assert.match(scriptText, /Arahan Musik:/);
      assert.match(scriptText, /Arahan SFX:/);
      assert.doesNotMatch(flowText, /Spoken script/i);
      assert.doesNotMatch(flowText, /\bIndonesian narration\b|\bIndonesian voiceover\b/i);
      assert.match(flowText, /no narrator, no spoken dialogue, no lip-sync/i);
    }

    // Contradictory narration header gets cleaned when formatted as music_sfx_only
    const cleaned = formatNonUgcGoogleFlowPrompt({
      mode,
      audioMode: "music_sfx_only",
      musicVibe: cfg.musicVibe,
      scene: {
        cameraDirection: "Slow vertical pan",
        spokenScript: "",
        googleFlowPrompt:
          "A 9:16 vertical sage-and-cream nursery frame. Camera direction: Slow pan. Audio: Indonesian narration with natural pronunciation. Music direction: Old beat. SFX direction: Soft chime. Duration: 8 seconds.",
      },
    });
    assert.doesNotMatch(cleaned, /Indonesian narration/i);
    assert.match(cleaned, /no narrator, no spoken dialogue, no lip-sync/i);
  }
});

test("MQ09: UGC protected baseline and Human Led flow remain intact", () => {
  const ugcSource = readSource("src/components/workflow/UGCCharacterFlow.tsx");
  for (const requiredSymbol of [
    "function buildSceneScriptText",
    "function buildCharacterDescriptor",
    "function formatNarrativeGoogleFlowPrompt",
    "function buildFallbackGoogleFlowPrompt",
    "function getCharacterImagePrompt",
    "function getSceneImagePrompt",
    "function getAllImagePromptsText",
    "speaking in Indonesian synchronizing to:",
  ]) {
    assert.ok(ugcSource.includes(requiredSymbol), `Missing UGC baseline symbol: ${requiredSymbol}`);
  }

  const project2Scene = createBabySleepEbookProject({
    adsInputState: {
      selectedVideoPackMode: "human_led",
      ugcOutput: {
        formatMode: "2_scene",
        digitalProductTitle: "Ebook Panduan Tidur Nyenyak Bayi 0-12 Bulan",
        characterProfile: { id: "c-ibu", name: "Nadia", gender: "female", ageRange: "26-35", speakingStyle: "Hangat, empatik, tenang" },
        googleFlowPrompts: {
          scene1Prompt: 'A 9:16 vertical close-up shot of Nadia in a warm sage nursery. The creator delivers a realistic monologue directly to the camera with natural mouth movements speaking in Indonesian synchronizing to: "Bayi sudah mengantuk tapi masih rewel malam?". Natural warm lamp lighting, UGC style, 8 seconds.',
          scene2Prompt: 'A 9:16 vertical medium shot of Nadia showing the ebook checklist on a tablet. The creator delivers a realistic monologue directly to the camera with natural mouth movements speaking in Indonesian synchronizing to: "Coba ikuti checklist rutinitas malam lima belas menit ini.". Natural warm lamp lighting, UGC style, 8 seconds.',
        },
        script: {
          scene1: { title: "Scene 1: Hook (8 Detik)", visualDescription: "V1", audioScript: "Bayi sudah mengantuk tapi masih rewel malam?", onScreenText: "Bayi Rewel Malam?" },
          scene2: { title: "Scene 2: Solution (8 Detik)", visualDescription: "V2", audioScript: "Coba ikuti checklist rutinitas malam lima belas menit ini.", onScreenText: "Checklist 15 Menit" },
        },
      },
    },
  });
  const campaignPack = buildMetaAdsCampaignPack(project2Scene);
  assert.equal(campaignPack.video_ads[0].production_mode, "human_led");
  assert.equal(campaignPack.video_ads[0].scenes.length, 2);
  assert.equal(campaignPack.video_ads[0].scenes[0].spokenScript, "Bayi sudah mengantuk tapi masih rewel malam?");
});

test("MQ10: Legacy/existing project normalization, backup roundtrip & Campaign Pack compatibility preserved", async () => {
  const configs = createDefaultNonUgcConfig("product_led");
  const productPack = parseAndNormalizeNonUgcPack(
    buildBabySleepMockedAiResponse("product_led", "product_proof", true),
    "product_led",
    { ...configs, audioMode: "voiceover_id" }
  );
  const outputFingerprint = computeModeOutputFingerprint("product_led", {
    adsInputState: {
      nonUgcOutputs: {
        product_led: productPack,
      },
    },
  });
  const legacyProject = createBabySleepEbookProject({
    adsInputState: {
      activeVideoMode: "product_led",
      selectedVideoPackMode: "product_led",
      nonUgcConfigs: normalizeNonUgcConfigs({ product_led: configs }),
      nonUgcOutputs: {
        product_led: productPack,
      },
      videoProductionStatuses: {
        product_led: "video_rendered",
      },
      videoRenderMetadata: {
        product_led: {
          rendered: true,
          renderedAt: "2026-01-01T00:00:00.000Z",
          outputFingerprint,
        },
      },
    },
  });

  const normalized = normalizeProject(legacyProject);
  assert.ok(normalized);
  assert.equal(resolveInitialVideoMode(normalized.adsInputState), "product_led");
  assert.equal(resolveSelectedVideoPackMode(normalized.adsInputState), "product_led");

  const status = resolveModeProductionStatus("product_led", normalized);
  assert.equal(status, "video_rendered");

  const backupObj = await makeProjectBackup(normalized, "dev-video-test");
  const parsed = await parseProjectBackup(JSON.stringify(backupObj));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].adsInputState.selectedVideoPackMode, "product_led");

  const resolvedPack = resolveCampaignPackVideoAds(normalized);
  assert.equal(resolvedPack.selectedMode, "product_led");
  assert.equal(resolvedPack.hasOutput, true);
  assert.equal(resolvedPack.items.length, 1);
  assert.equal(resolvedPack.items[0].scenes.length, 3);
});

function buildMockedSingleSceneRegenResponse({
  mode,
  sceneKey,
  withVoiceover = true,
  visualTag = "Revisi Tajam",
  spokenOverride,
}) {
  const objective = sceneKey === "scene1" ? "Hook" : sceneKey === "scene2" ? "Solution" : "CTA";
  const title =
    sceneKey === "scene1"
      ? "Scene 1: Hook (8 Detik)"
      : sceneKey === "scene2"
      ? "Scene 2: Solution (8 Detik)"
      : "Scene 3: CTA (8 Detik)";
  const defaultSpoken =
    sceneKey === "scene1"
      ? "Jam sembilan malam bayi masih gelisah karena sinyal kantuk telat terbaca?"
      : sceneKey === "scene2"
      ? "Checklist lima belas menit di ebook ini menuntun urutan lampu redup hingga bayi terlelap."
      : "Buka halaman pratinjau ebook sekarang dan coba alur malam pertamanya di rumah.";
  const spoken = spokenOverride !== undefined ? spokenOverride : withVoiceover ? defaultSpoken : "";

  const visualDesc =
    mode === "product_led"
      ? `[${visualTag}] Concept mockup ilustrasi tablet sage-krem menampilkan halaman checklist tidur bayi di meja kayu kamar hangat dengan fokus lebih dekat.`
      : mode === "motion_led"
      ? `[${visualTag}] Animasi motion graphic tipografi editorial krem dan sage-hijau yang membandingkan jam tidur kacau vs alur tenang tiga langkah.`
      : `[${visualTag}] Adegan situasional ibu berkardigan krem di kamar bayi sage-krem redup menenangkan bayi sebelum memindahkan ke boks kayu.`;

  const visualEn =
    mode === "product_led"
      ? `A 9:16 vertical crisp close-up concept mockup of a sage-green and cream tablet resting on a warm wooden nursery side table showing the updated baby sleep checklist page (${visualTag}), warm lamp glow, clean top safe-zone`
      : mode === "motion_led"
      ? `A 9:16 vertical kinetic editorial motion graphic on a warm soft cream backdrop with sage-green geometric cards illustrating updated baby sleep timing (${visualTag}), crisp safe-zone margin`
      : `A 9:16 vertical cinematic warm shot of an Indonesian mother in a cream cotton cardigan inside the softly lit sage-and-cream nursery gently soothing her sleepy baby beside a warm wooden crib (${visualTag})`;

  const cam =
    sceneKey === "scene1"
      ? "Gentle 3-second push-in keeping upper safe-zone clean"
      : sceneKey === "scene2"
      ? "Smooth 4-second vertical tilt across checklist highlights"
      : "Steady 3-second pull-back holding clean centered CTA space";

  const music =
    sceneKey === "scene1"
      ? "Warm soft piano & gentle acoustic lullaby bed entering subtly in warm calm tempo"
      : sceneKey === "scene2"
      ? "Warm soft piano & gentle acoustic lullaby bed continuing seamlessly with steady chord support"
      : "Warm soft piano & gentle acoustic lullaby bed resolving warmly into a reassuring cadence";

  const sfx =
    sceneKey === "scene1"
      ? "Quiet evening room ambience and soft clock chime accent"
      : sceneKey === "scene2"
      ? "Subtle UI page glide and soft warm chime transition"
      : "Soft paper rustle and warm gentle bell resolution";

  const narrationDirective = withVoiceover
    ? mode === "story_led"
      ? "Off-screen Indonesian narration with natural Indonesian pronunciation, warm empathetic young-mother vocal character and steady calm tempo, synchronized with the visual beats (no forced character lip-sync)"
      : mode === "product_led"
      ? "Indonesian product narration with natural Indonesian pronunciation, warm calm parent-mentor vocal character and steady base tempo, synchronized with the product demonstration (no talking-head lip-sync)"
      : "Indonesian voiceover with natural Indonesian pronunciation, warm clear vocal character and steady base tempo, synchronized with the motion graphic beats (no talking-head lip-sync)"
    : "Instrumental background music and sound effects only, no narrator, no spoken dialogue, no lip-sync";

  const flowPrompt = withVoiceover
    ? `${visualEn}. Camera direction: ${cam}. Audio: ${narrationDirective}. Spoken script (Indonesian): "${spoken}". Music direction: ${music}. SFX direction: ${sfx}. Duration: 8 seconds.`
    : `${visualEn}. Camera direction: ${cam}. Audio: ${narrationDirective}. Music direction: ${music}. SFX direction: ${sfx}. Duration: 8 seconds.`;

  return {
    scene: {
      title,
      objective,
      durationSeconds: 8,
      visualDescription: visualDesc,
      cameraDirection: cam,
      imagePrompt: `${visualEn}, high-craft studio aesthetic --ar 9:16`,
      googleFlowPrompt: flowPrompt,
      spokenScript: spoken,
      audioDirection: withVoiceover
        ? "Suara narator perempuan muda hangat empatik dengan artikulasi Bahasa Indonesia natural dan tempo stabil"
        : "Instrumen piano lembut dan SFX aksen halus tanpa narasi atau dialog lisan",
      musicDirection: music,
      sfxDirection: sfx,
      overlayText: sceneKey === "scene1" ? "Sinyal Kantuk Sering Terlewat?" : sceneKey === "scene2" ? "Alur Checklist 15 Menit" : "Coba Panduan Malam Ini",
      subtitleText: spoken,
      editingNotes: `[${visualTag}] Pasang overlay teks di area safe-zone dengan continuous warm piano music bed.`,
      assetChecklist: ["Mockup / referensi visual sesuai scene", "Continuous piano bed"],
    },
  };
}

test("RG01: Generate ulang semua scene Non-UGC memiliki konfirmasi inline, mempertahankan output lama saat gagal, dan mengganti seluruh paket saat valid", () => {
  const nonUgcSource = readSource("src/components/workflow/NonUgcVideoStudio.tsx");
  const adsStepSource = readSource("src/components/workflow/AdsContentStep.tsx");

  assert.ok(nonUgcSource.includes("Generate Ulang Semua"));
  assert.ok(nonUgcSource.includes("confirmRegenerateAll"));
  assert.ok(nonUgcSource.includes("Ya, Generate Ulang Semua"));
  assert.ok(!nonUgcSource.includes("window.confirm("));
  assert.ok(!adsStepSource.includes("window.confirm("));

  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  for (const mode of ["product_led", "motion_led", "story_led"]) {
    const cfg = {
      ...createDefaultNonUgcConfig(mode, snapshot),
      creativeStrategy: "product_proof",
      audioMode: "voiceover_id",
    };
    const initialPack = parseAndNormalizeNonUgcPack(
      buildBabySleepMockedAiResponse(mode, "product_proof", true),
      mode,
      cfg
    );
    const payload = buildNonUgcPromptPayload({
      mode,
      config: cfg,
      snapshot,
      campaignContext: "KONTEKS",
    });
    assert.ok(payload.prompt.includes(cfg.productTitle));

    const regeneratedRaw = buildBabySleepMockedAiResponse(mode, "problem_solution", true);
    regeneratedRaw.script.scene1.overlayText = `Versi Baru ${mode}`;
    const regeneratedPack = parseAndNormalizeNonUgcPack(regeneratedRaw, mode, {
      ...cfg,
      creativeStrategy: "problem_solution",
    });

    assert.equal(regeneratedPack.mode, mode);
    assert.equal(regeneratedPack.creativeStrategy, "problem_solution");
    assert.equal(regeneratedPack.script.scene1.overlayText, `Versi Baru ${mode}`);
    assert.notEqual(initialPack.script.scene1.overlayText, regeneratedPack.script.scene1.overlayText);
  }
});

test("RG02: Regenerate Scene 1, Scene 2, dan Scene 3 secara individual berjalan pada Product Led, Motion Led, dan Story Led", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);

  for (const mode of ["product_led", "motion_led", "story_led"]) {
    const cfg = {
      ...createDefaultNonUgcConfig(mode, snapshot),
      creativeStrategy: "problem_solution",
      audioMode: "voiceover_id",
    };
    const initialPack = parseAndNormalizeNonUgcPack(
      buildBabySleepMockedAiResponse(mode, "problem_solution", true),
      mode,
      cfg
    );

    for (const sceneKey of ["scene1", "scene2", "scene3"]) {
      const payload = buildNonUgcSceneRegenPayload({
        mode,
        sceneKey,
        config: { ...cfg, [`${sceneKey}Note`]: `Pertajam visual ${sceneKey}` },
        previousPack: initialPack,
        snapshot,
        campaignContext: "KONTEKS PRODUK BAYI",
      });

      assert.ok(payload.systemInstruction.includes(`Regenerate ONLY "${sceneKey}"`));
      assert.ok(payload.prompt.includes(`TARGET SCENE YANG AKAN DI-REGENERATE (${sceneKey.toUpperCase()})`));

      const updatedPack = parseAndNormalizeNonUgcSingleScene({
        raw: buildMockedSingleSceneRegenResponse({
          mode,
          sceneKey,
          withVoiceover: true,
          visualTag: `Regen-${sceneKey}`,
        }),
        mode,
        sceneKey,
        config: cfg,
        previousPack: initialPack,
      });

      assert.ok(updatedPack.script[sceneKey].visualDescription.includes(`Regen-${sceneKey}`));
      assert.equal(updatedPack.script[sceneKey].durationSeconds, 8);
      assert.equal(
        updatedPack.googleFlowPrompts[`${sceneKey}Prompt`],
        updatedPack.script[sceneKey].googleFlowPrompt
      );
    }
  }
});

test("RG03: Integrity scene lain tetap IDENTIK saat melakukan regenerate 1 scene target", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const cfg = createDefaultNonUgcConfig("product_led", snapshot);
  const initialPack = parseAndNormalizeNonUgcPack(
    buildBabySleepMockedAiResponse("product_led", "product_proof", true),
    "product_led",
    cfg
  );

  for (const targetKey of ["scene1", "scene2", "scene3"]) {
    const nextPack = parseAndNormalizeNonUgcSingleScene({
      raw: buildMockedSingleSceneRegenResponse({
        mode: "product_led",
        sceneKey: targetKey,
        withVoiceover: true,
        visualTag: `Only-${targetKey}`,
      }),
      mode: "product_led",
      sceneKey: targetKey,
      config: cfg,
      previousPack: initialPack,
    });

    for (const key of ["scene1", "scene2", "scene3"]) {
      const promptKey = `${key}Prompt`;
      if (key === targetKey) {
        assert.notEqual(nextPack.script[key].visualDescription, initialPack.script[key].visualDescription);
        assert.notEqual(nextPack.googleFlowPrompts[promptKey], initialPack.googleFlowPrompts[promptKey]);
      } else {
        assert.deepEqual(nextPack.script[key], initialPack.script[key]);
        assert.equal(nextPack.googleFlowPrompts[promptKey], initialPack.googleFlowPrompts[promptKey]);
      }
    }
  }
});

test("RG04: Catatan revisi dikirim ke AI jika diisi, meningkatkan kualitas tanpa ubah konsep jika kosong, dan UI memakai config.sceneXNote tanpa state duplikat", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const cfg = {
    ...createDefaultNonUgcConfig("story_led", snapshot),
    creativeStrategy: "problem_solution",
  };
  const pack = parseAndNormalizeNonUgcPack(
    buildBabySleepMockedAiResponse("story_led", "problem_solution", true),
    "story_led",
    cfg
  );

  const withNote = buildNonUgcSceneRegenPayload({
    mode: "story_led",
    sceneKey: "scene2",
    config: { ...cfg, scene2Note: "Buat transisi lampu redup lebih tenang dan fokus ke tablet checklist" },
    previousPack: pack,
    snapshot,
    campaignContext: "KONTEKS",
  });
  assert.ok(withNote.prompt.includes("Buat transisi lampu redup lebih tenang dan fokus ke tablet checklist"));
  assert.ok(withNote.systemInstruction.includes("Terapkan catatan revisi pengguna secara presisi"));

  const withoutNote = buildNonUgcSceneRegenPayload({
    mode: "story_led",
    sceneKey: "scene2",
    config: { ...cfg, scene2Note: "   " },
    previousPack: pack,
    snapshot,
    campaignContext: "KONTEKS",
  });
  assert.ok(withoutNote.systemInstruction.includes("TANPA mengubah konsep utama"));
  assert.ok(withoutNote.prompt.includes("tanpa mengubah konsep utama"));

  const uiSource = readSource("src/components/workflow/NonUgcVideoStudio.tsx");
  assert.ok(uiSource.includes("Revisi &amp; Regenerate Scene"));
  assert.ok(uiSource.includes("Regenerate Scene Ini"));
  assert.ok(uiSource.includes("config.scene1Note"));
  assert.ok(uiSource.includes("config.scene2Note"));
  assert.ok(uiSource.includes("config.scene3Note"));
  assert.ok(!uiSource.includes("useState<Record<NonUgcSceneKey, string>>"));
});

test("RG05: Visual & audio continuity terjaga — neighbor scene context, standalone descriptor, konsistensi narator/musik, creativeStrategy & audioMode terkunci", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const initialCfg = {
    ...createDefaultNonUgcConfig("story_led", snapshot),
    creativeStrategy: "transformation",
    audioMode: "voiceover_id",
    musicVibe: "Warm acoustic lullaby piano",
  };
  const pack = parseAndNormalizeNonUgcPack(
    buildBabySleepMockedAiResponse("story_led", "transformation", true),
    "story_led",
    initialCfg
  );

  // Even if caller config temporarily drifted, single-scene regen preserves pack's creativeStrategy & audioMode
  const driftedCfg = {
    ...initialCfg,
    creativeStrategy: "product_proof",
    audioMode: "music_sfx_only",
  };

  const payload = buildNonUgcSceneRegenPayload({
    mode: "story_led",
    sceneKey: "scene2",
    config: driftedCfg,
    previousPack: pack,
    snapshot,
    campaignContext: "KONTEKS",
  });

  assert.ok(payload.prompt.includes("[SCENE1 — SCENE SEBELUMNYA"));
  assert.ok(payload.prompt.includes("[SCENE3 — SCENE SESUDAHNYA"));
  assert.ok(payload.systemInstruction.includes("NEVER use bare lazy phrases"));
  assert.ok(payload.systemInstruction.includes("EXACT same narrator vocal character"));
  assert.ok(payload.systemInstruction.includes(`creativeStrategy "transformation", audioMode "voiceover_id"`));

  const nextPack = parseAndNormalizeNonUgcSingleScene({
    raw: buildMockedSingleSceneRegenResponse({
      mode: "story_led",
      sceneKey: "scene2",
      withVoiceover: true,
      visualTag: "Continuity-Check",
    }),
    mode: "story_led",
    sceneKey: "scene2",
    config: driftedCfg,
    previousPack: pack,
  });

  assert.equal(nextPack.creativeStrategy, "transformation");
  assert.equal(nextPack.audioMode, "voiceover_id");
  assert.ok(nextPack.script.scene2.spokenScript.length > 0);
  assert.ok(nextPack.script.scene2.imagePrompt.includes("--ar 9:16"));
});

test("RG06: Regenerate 1 scene pada mode Music + SFX Only menjaga spokenScript kosong dan menolak sisipan dialog/lip-sync", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const cfg = {
    ...createDefaultNonUgcConfig("motion_led", snapshot),
    creativeStrategy: "education",
    audioMode: "music_sfx_only",
  };
  const pack = parseAndNormalizeNonUgcPack(
    buildBabySleepMockedAiResponse("motion_led", "education", false),
    "motion_led",
    cfg
  );

  const payload = buildNonUgcSceneRegenPayload({
    mode: "motion_led",
    sceneKey: "scene1",
    config: cfg,
    previousPack: pack,
    snapshot,
    campaignContext: "KONTEKS",
  });
  assert.ok(payload.systemInstruction.includes("no narrator, no spoken dialogue, no lip-sync"));

  const validNext = parseAndNormalizeNonUgcSingleScene({
    raw: buildMockedSingleSceneRegenResponse({
      mode: "motion_led",
      sceneKey: "scene1",
      withVoiceover: false,
      visualTag: "NoVO-Clean",
    }),
    mode: "motion_led",
    sceneKey: "scene1",
    config: cfg,
    previousPack: pack,
  });
  assert.equal(validNext.script.scene1.spokenScript, "");
  assert.ok(validNext.googleFlowPrompts.scene1Prompt.toLowerCase().includes("no narrator"));

  const badWithDialogue = buildMockedSingleSceneRegenResponse({
    mode: "motion_led",
    sceneKey: "scene1",
    withVoiceover: false,
    spokenOverride: "Ini kalimat terlarang saat mode tanpa voiceover.",
  });
  assert.throws(
    () =>
      parseAndNormalizeNonUgcSingleScene({
        raw: badWithDialogue,
        mode: "motion_led",
        sceneKey: "scene1",
        config: cfg,
        previousPack: pack,
      }),
    /Music \+ SFX Only|spokenScript/i
  );
});

test("RG07: Output lama aman saat AI gagal validasi ATAU saat persist ke project gagal", async () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const cfg = createDefaultNonUgcConfig("product_led", snapshot);
  const initialPack = parseAndNormalizeNonUgcPack(
    buildBabySleepMockedAiResponse("product_led", "product_proof", true),
    "product_led",
    cfg
  );

  let committedPack = initialPack;
  const coordinator = createNonUgcMutationCoordinator();
  coordinator.setActiveProject("proj-safe");

  // Case 1: AI throws or returns invalid 12s duration
  await assert.rejects(
    () =>
      coordinator.run({
        projectId: "proj-safe",
        mode: "product_led",
        execute: async () => {
          const invalid = buildMockedSingleSceneRegenResponse({ mode: "product_led", sceneKey: "scene2" });
          invalid.scene.durationSeconds = 12;
          return parseAndNormalizeNonUgcSingleScene({
            raw: invalid,
            mode: "product_led",
            sceneKey: "scene2",
            config: cfg,
            previousPack: committedPack,
          });
        },
        persist: () => true,
        commit: (res) => {
          committedPack = res;
        },
      }),
    /8 detik|durasi/i
  );
  assert.deepEqual(committedPack, initialPack);
  assert.equal(coordinator.isBusy("proj-safe", "product_led"), false);

  // Case 2: Storage persist returns false -> commit MUST NOT run, old pack intact
  let commitCalled = false;
  await assert.rejects(
    () =>
      coordinator.run({
        projectId: "proj-safe",
        mode: "product_led",
        execute: async () =>
          parseAndNormalizeNonUgcSingleScene({
            raw: buildMockedSingleSceneRegenResponse({
              mode: "product_led",
              sceneKey: "scene2",
              visualTag: "Persist-Fail-Test",
            }),
            mode: "product_led",
            sceneKey: "scene2",
            config: cfg,
            previousPack: committedPack,
          }),
        persist: async () => false,
        commit: (res) => {
          commitCalled = true;
          committedPack = res;
        },
      }),
    /menyimpan/i
  );
  assert.equal(commitCalled, false);
  assert.deepEqual(committedPack, initialPack);
  assert.equal(coordinator.isBusy("proj-safe", "product_led"), false);
});

test("RG08: Mencegah request bersamaan dan double-click pada mode & project yang sama", async () => {
  const coordinator = createNonUgcMutationCoordinator();
  coordinator.setActiveProject("proj-lock");

  let releaseFirst;
  const firstGate = new Promise((resolve) => {
    releaseFirst = resolve;
  });

  const firstRun = coordinator.run({
    projectId: "proj-lock",
    mode: "story_led",
    execute: async () => {
      await firstGate;
      return "first-result";
    },
    persist: () => true,
    commit: () => {},
  });

  assert.equal(coordinator.isBusy("proj-lock", "story_led"), true);
  assert.equal(coordinator.isBusy("proj-lock", "product_led"), false);

  let secondExecuted = false;
  const secondRun = await coordinator.run({
    projectId: "proj-lock",
    mode: "story_led",
    execute: async () => {
      secondExecuted = true;
      return "second-result";
    },
    persist: () => true,
    commit: () => {},
  });

  assert.equal(secondRun.status, "ignored_concurrent");
  assert.equal(secondExecuted, false);

  releaseFirst();
  const firstResult = await firstRun;
  assert.equal(firstResult.status, "committed");
  assert.equal(coordinator.isBusy("proj-lock", "story_led"), false);

  const studioSource = readSource("src/components/workflow/NonUgcVideoStudio.tsx");
  assert.ok(studioSource.includes("const isBusy = loading || isAnySceneRegenerating;"));
  assert.ok(studioSource.includes("disabled={isBusy || !onRegenerateScene}"));
});

test("RG09: Isolasi project switch dan mode produksi menjaga state tetap sinkron tanpa cross-contamination", async () => {
  const coordinator = createNonUgcMutationCoordinator();
  coordinator.setActiveProject("proj-A");

  let releaseA;
  const gateA = new Promise((resolve) => {
    releaseA = resolve;
  });
  let committedA = false;
  let persistedA = false;

  const runA = coordinator.run({
    projectId: "proj-A",
    mode: "product_led",
    execute: async () => {
      await gateA;
      return "pack-A";
    },
    persist: () => {
      persistedA = true;
      return true;
    },
    commit: () => {
      committedA = true;
    },
  });

  // Switch active project mid-flight
  coordinator.setActiveProject("proj-B");
  releaseA();
  const resA = await runA;
  assert.equal(resA.status, "ignored_stale");
  assert.equal(persistedA, false);
  assert.equal(committedA, false);

  // Check mode isolation on resolveNonUgcPostMutationState
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const cfgProduct = { ...createDefaultNonUgcConfig("product_led", snapshot), creativeStrategy: "product_proof", audioMode: "voiceover_id" };
  const cfgMotion = { ...createDefaultNonUgcConfig("motion_led", snapshot), creativeStrategy: "education", audioMode: "voiceover_id" };
  const packProduct = parseAndNormalizeNonUgcPack(
    buildBabySleepMockedAiResponse("product_led", "product_proof", true),
    "product_led",
    cfgProduct
  );
  const packMotion = parseAndNormalizeNonUgcPack(
    buildBabySleepMockedAiResponse("motion_led", "education", true),
    "motion_led",
    cfgMotion
  );
  const nextProduct = parseAndNormalizeNonUgcSingleScene({
    raw: buildMockedSingleSceneRegenResponse({ mode: "product_led", sceneKey: "scene1", visualTag: "IsoCheck" }),
    mode: "product_led",
    sceneKey: "scene1",
    config: cfgProduct,
    previousPack: packProduct,
  });

  const postState = resolveNonUgcPostMutationState({
    mode: "product_led",
    nextPack: nextProduct,
    previousOutputs: { product_led: packProduct, motion_led: packMotion },
    previousStatuses: { product_led: "video_rendered", motion_led: "video_rendered", human_led: "video_rendered" },
    previousRenderMetadata: {
      product_led: { rendered: true, renderedAt: "2026-01-01T00:00:00.000Z" },
      motion_led: { rendered: true, renderedAt: "2026-01-01T00:00:00.000Z" },
    },
    project,
  });

  assert.deepEqual(postState.nextOutputs.motion_led, packMotion);
  assert.equal(postState.nextStatuses.motion_led, "video_rendered");
  assert.equal(postState.nextStatuses.human_led, "video_rendered");

  const adsStepSource = readSource("src/components/workflow/AdsContentStep.tsx");
  assert.ok(adsStepSource.includes("latestVideoStateRef"));
  assert.ok(adsStepSource.includes("nonUgcCoordinatorRef.current.setActiveProject"));
});

test("RG10: Output scene hasil regenerate sinkron ke Audio & Narasi, Copy All, Google Flow, Campaign Pack & project backup", async () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const cfg = createDefaultNonUgcConfig("product_led", snapshot);
  const initialPack = parseAndNormalizeNonUgcPack(
    buildBabySleepMockedAiResponse("product_led", "product_proof", true),
    "product_led",
    cfg
  );

  const uniqueSpoken = "Bayi mengucek mata malam ini? Checklist halaman tiga siap memandu Anda tenang.";
  const nextPack = parseAndNormalizeNonUgcSingleScene({
    raw: buildMockedSingleSceneRegenResponse({
      mode: "product_led",
      sceneKey: "scene2",
      withVoiceover: true,
      visualTag: "Sync-Propagate",
      spokenOverride: uniqueSpoken,
    }),
    mode: "product_led",
    sceneKey: "scene2",
    config: cfg,
    previousPack: initialPack,
  });

  const scene2VideoPrompt = buildNonUgcSceneVideoPrompt(nextPack.script.scene2, nextPack, cfg);
  const scene2ScriptText = buildNonUgcSceneScriptText(nextPack.script.scene2, nextPack, cfg);
  const allImgPrompts = buildNonUgcAllImagePromptsText(nextPack);
  const allVidPrompts = buildNonUgcAllVideoPromptsText(nextPack, cfg);
  const fullPackText = buildNonUgcFullPackText(nextPack, cfg);

  assert.ok(scene2VideoPrompt.includes(uniqueSpoken));
  assert.ok(scene2ScriptText.includes(uniqueSpoken));
  assert.ok(allImgPrompts.includes("Sync-Propagate"));
  assert.ok(allVidPrompts.includes(uniqueSpoken));
  assert.ok(fullPackText.includes(uniqueSpoken));

  const updatedProject = normalizeProject({
    ...project,
    adsInputState: {
      activeVideoMode: "product_led",
      selectedVideoPackMode: "product_led",
      nonUgcConfigs: normalizeNonUgcConfigs({ product_led: cfg }),
      nonUgcOutputs: { product_led: nextPack },
    },
  });
  const resolved = resolveCampaignPackVideoAds(updatedProject);
  assert.equal(resolved.items[0].scenes[1].spokenScript, uniqueSpoken);

  const campaignPack = buildMetaAdsCampaignPack(updatedProject);
  assert.equal(campaignPack.video_ads[0].scenes[1].spokenScript, uniqueSpoken);

  const backup = await makeProjectBackup(updatedProject, "dev-rg10");
  const restored = await parseProjectBackup(JSON.stringify(backup));
  assert.equal(restored[0].adsInputState.nonUgcOutputs.product_led.script.scene2.spokenScript, uniqueSpoken);
});

test("RG11: Perubahan scene mereset status rendered & reviewed hanya untuk mode aktif jika fingerprint berubah, dan menjaga mode lain", () => {
  const project = createBabySleepEbookProject();
  const snapshot = extractVideoStrategySnapshot(project);
  const cfg = createDefaultNonUgcConfig("story_led", snapshot);
  const initialPack = parseAndNormalizeNonUgcPack(
    buildBabySleepMockedAiResponse("story_led", "transformation", true),
    "story_led",
    cfg
  );
  const fp = computeModeOutputFingerprint("story_led", {
    ...project,
    adsInputState: { nonUgcOutputs: { story_led: initialPack } },
  });

  // Case A: output fingerprint changed -> reset story_led to prompt_generated, clear renderMetadata
  const changedPack = parseAndNormalizeNonUgcSingleScene({
    raw: buildMockedSingleSceneRegenResponse({
      mode: "story_led",
      sceneKey: "scene3",
      withVoiceover: true,
      visualTag: "Changed-CTA",
    }),
    mode: "story_led",
    sceneKey: "scene3",
    config: cfg,
    previousPack: initialPack,
  });

  const changedState = resolveNonUgcPostMutationState({
    mode: "story_led",
    nextPack: changedPack,
    previousOutputs: { story_led: initialPack },
    previousStatuses: { story_led: "video_rendered", product_led: "video_rendered", human_led: "video_rendered" },
    previousRenderMetadata: {
      story_led: { rendered: true, renderedAt: "2026-01-01T00:00:00.000Z", reviewedAt: "2026-01-01T00:05:00.000Z", outputFingerprint: fp },
      product_led: { rendered: true, renderedAt: "2026-01-01T00:00:00.000Z" },
      human_led: { rendered: true, renderedAt: "2026-01-01T00:00:00.000Z" },
    },
    project,
  });

  assert.equal(changedState.fingerprintChanged, true);
  assert.equal(changedState.nextStatuses.story_led, "prompt_generated");
  assert.equal(changedState.nextRenderMetadata.story_led, undefined);
  assert.equal(changedState.nextStatuses.product_led, "video_rendered");
  assert.equal(changedState.nextStatuses.human_led, "video_rendered");
  assert.ok(changedState.nextRenderMetadata.human_led?.rendered);

  // Case B: identical content -> status & review preserved
  const unchangedState = resolveNonUgcPostMutationState({
    mode: "story_led",
    nextPack: { ...initialPack, generatedAt: "2026-02-02T00:00:00.000Z" },
    previousOutputs: { story_led: initialPack },
    previousStatuses: { story_led: "video_rendered" },
    previousRenderMetadata: {
      story_led: { rendered: true, renderedAt: "2026-01-01T00:00:00.000Z", reviewedAt: "2026-01-01T00:05:00.000Z", outputFingerprint: fp },
    },
    project,
  });
  assert.equal(unchangedState.fingerprintChanged, false);
  assert.equal(unchangedState.nextStatuses.story_led, "video_rendered");
  assert.equal(unchangedState.nextRenderMetadata.story_led?.reviewedAt, "2026-01-01T00:05:00.000Z");
});

test("RG12: Regresi UGC — generator, formatter, single-scene regenerate UGC, dan output 2-scene/3-scene tetap utuh", () => {
  const ugcSource = readSource("src/components/workflow/UGCCharacterFlow.tsx");
  const adsStepSource = readSource("src/components/workflow/AdsContentStep.tsx");
  const nonUgcSource = readSource("src/components/workflow/NonUgcVideoStudio.tsx");

  assert.ok(ugcSource.includes("const renderSceneRevisionBlock = (sceneKey: SceneKey, title: string)"));
  assert.ok(ugcSource.includes("function formatNarrativeGoogleFlowPrompt"));
  assert.ok(ugcSource.includes("speaking in Indonesian synchronizing to:"));
  assert.ok(adsStepSource.includes("const handleRegenerateScene = async (sceneKey: \"scene1\" | \"scene2\" | \"scene3\")"));

  // NonUgcVideoStudio only resets activeSceneIdx on mode change, not generatedAt, keeping single-scene UX clean
  assert.ok(nonUgcSource.includes("}, [mode]);"));
  assert.ok(!nonUgcSource.includes("}, [mode, output?.generatedAt]);"));

  // Verify 3-scene & 2-scene UGC packs remain compatible with Campaign Pack
  const project3Scene = createBabySleepEbookProject({
    adsInputState: {
      selectedVideoPackMode: "human_led",
      ugcOutput: {
        formatMode: "3_scene",
        digitalProductTitle: "Ebook Panduan Tidur Nyenyak Bayi 0-12 Bulan",
        characterProfile: { id: "c-ibu", name: "Nadia", gender: "female", ageRange: "26-35", speakingStyle: "Hangat" },
        googleFlowPrompts: {
          scene1Prompt: 'speaking in Indonesian synchronizing to: "Scene satu UGC tetap utuh."',
          scene2Prompt: 'speaking in Indonesian synchronizing to: "Scene dua UGC tetap utuh."',
          scene3Prompt: 'speaking in Indonesian synchronizing to: "Scene tiga UGC tetap utuh."',
        },
        script: {
          scene1: { title: "Scene 1", visualDescription: "V1", audioScript: "Scene satu UGC tetap utuh.", onScreenText: "T1" },
          scene2: { title: "Scene 2", visualDescription: "V2", audioScript: "Scene dua UGC tetap utuh.", onScreenText: "T2" },
          scene3: { title: "Scene 3", visualDescription: "V3", audioScript: "Scene tiga UGC tetap utuh.", onScreenText: "T3" },
        },
      },
    },
  });
  const pack3 = buildMetaAdsCampaignPack(project3Scene);
  assert.equal(pack3.video_ads[0].production_mode, "human_led");
  assert.equal(pack3.video_ads[0].scenes.length, 3);
});

// =========================================================================
// MQ11 - MQ20: Video Ads Quality Improvement V2 (Multi-Category Grounding,
// Asset Isolation, Continuity, Narrator Profile & Deterministic Validators)
// =========================================================================

function createWorkbookTemplateProject(overrides = {}) {
  return {
    id: "proj-workbook-umkm",
    name: "Template Arus Kas & HPP Kuliner UMKM",
    ecosystemProjectId: "11111111-2222-4333-8444-555555555555",
    productStatus: "has_product",
    initialProductData: {
      brandName: "RapiKas",
      productName: "Workbook & Template Arus Kas + HPP Kuliner",
      productFormat: "template-spreadsheet",
      productCategory: "Template & Workbook Bisnis",
      productTopic: "Pencatatan HPP, Margin Resep, dan Rekap Arus Kas Harian",
      targetMarket: "Pemilik usaha kuliner skala kecil & katering rumahan",
      audiencePainPoint: "Omzet harian terlihat ramai tetapi pemilik usaha sering bingung kenapa sisa kas akhir bulan tipis karena HPP belum tercatat akurat",
      mainPromise: "Membantu merapikan pencatatan HPP dan memantau arus kas harian dalam 10 menit per hari",
      customerAspiration: "Mengambil keputusan harga jual dan stok bahan baku dengan data kas yang lebih jelas",
      productMechanism: "Input belanja bahan & penjualan harian di tab Input Transaksi agar sheet Kalkulator HPP dan Ringkasan Laba Rugi terhitung otomatis",
    },
    validationData: {
      selectedOption: {
        title: "Permintaan pasar tinggi di kalangan UMKM kuliner, belum ada testimoni pelanggan terverifikasi",
        verified: false,
      },
    },
    positioningData: {
      selectedOption: {
        title: "Template spreadsheet siap pakai dengan rumus HPP otomatis dan panduan pengisian ringkas khusus UMKM kuliner",
      },
    },
    offerData: {
      selectedOption: {
        main_offer: "Workbook Arus Kas + Kalkulator HPP",
        pricing_strategy: "Rp 149.000",
        promise: "Membantu menata ulang perhitungan HPP dan arus kas usaha kuliner lebih rapi",
        product_name: "Workbook & Template Arus Kas + HPP Kuliner",
        product_type: "template-spreadsheet",
        finalPrice: 149000,
        mainOffers: [
          {
            id: "main-wb-1",
            name: "Workbook Arus Kas + Kalkulator HPP",
            description: "File spreadsheet dengan tab Input Transaksi, Kalkulator HPP, dan Ringkasan Laba Rugi",
            price: 149000,
          },
        ],
      },
      mainOffers: [
        {
          id: "main-wb-1",
          name: "Workbook Arus Kas + Kalkulator HPP",
          description: "File spreadsheet dengan tab Input Transaksi, Kalkulator HPP, dan Ringkasan Laba Rugi",
          price: 149000,
        },
      ],
    },
    brandFoundationData: {
      brandName: "RapiKas",
      communicationStyle: ["Tegas", "Praktis", "Membumi"],
      visualDirection: "Forest emerald green (#065F46), warm bone cream (#FAF8F5), slate charcoal typography",
    },
    adsInputState: {},
    ...overrides,
  };
}

function createSaasSoftwareProject(overrides = {}) {
  return {
    id: "proj-saas-klinik",
    name: "Software Antrean & Rekam Medis Klinik Ringkas",
    productStatus: "has_product",
    initialProductData: {
      brandName: "KlinikFlow",
      productName: "Aplikasi KlinikFlow Web & Mobile",
      productFormat: "software-saas",
      productCategory: "Software Digital SaaS",
      productTopic: "Manajemen Antrean Pasien, Kasir Klinik, dan Jadwal Praktik",
      targetMarket: "Pemilik klinik pratama dan praktik dokter mandiri",
      audiencePainPoint: "Pendaftaran pasien menumpuk di meja resepsionis dan rekap tagihan harian sering selisih saat pergantian shift",
      mainPromise: "Alur antrean resepsionis dan rekap kasir klinik tersinkron dalam satu dashboard aplikasi",
      productMechanism: "Petugas front-desk mencatat kedatangan di dashboard antrean digital yang langsung terhubung ke ruang periksa dan modul kasir",
    },
    validationData: {
      selectedOption: {
        title: "Hasil uji coba internal di 4 klinik mitra percontohan dengan catatan penurunan waktu tunggu input pendaftaran",
        verified_testimonials: ["Uji coba 4 klinik mitra percontohan menunjukkan proses pendaftaran pasien lebih tertata"],
        verified: true,
      },
    },
    positioningData: {
      selectedOption: {
        title: "Aplikasi web & mobile ringan khusus klinik pratama tanpa instalasi server rumit",
      },
    },
    offerData: {
      expressDraft: true,
      draft: {
        main_offer: "Paket Berlangganan KlinikFlow",
        promise: "Menyatukan antrean resepsionis dan kasir klinik dalam satu layar",
      },
    },
    brandFoundationData: {
      brandName: "KlinikFlow",
      communicationStyle: ["Profesional", "Jelas", "Informatif"],
      visualDirection: "Deep teal (#0F766E), clean white interface, soft sky blue accent",
    },
    adsInputState: {},
    ...overrides,
  };
}

function buildGenericCategoryMockedAi({
  mode,
  strategy,
  productTitle,
  visuals,
  spokens,
  sfxList,
  musicVibe,
  narratorEn = "clear friendly adult Indonesian mentor voice, crisp natural timbre, neutral Indonesian accent, consistent vocal character and steady base tempo",
  narratorId = "Narator dewasa Indonesia ramah dan jelas, timbre natural jernih, aksen netral, tempo stabil",
  overlayTexts = ["Fokus Masalah Utama", "Cara Kerja Produk Nyata", "Pelajari Solusi Ini"],
  withVo = true,
}) {
  const mkScene = (idx, key, objective, title) => {
    const spoken = withVo ? spokens[idx] : "";
    const audioBlock = withVo
      ? `Audio: ${
          mode === "story_led"
            ? "Off-screen Indonesian narration"
            : mode === "product_led"
            ? "Indonesian product narration"
            : "Indonesian voiceover"
        } with natural Indonesian pronunciation, ${narratorEn}, synchronized with the visual beats (${
          mode === "story_led" ? "no forced character lip-sync" : "no talking-head lip-sync"
        }, music kept subtle beneath voice). Spoken script (Indonesian): "${spoken}".`
      : "Audio: Instrumental background music and sound effects only, no narrator, no spoken dialogue, no lip-sync.";
    const cam =
      idx === 0
        ? "Gentle 3-second vertical push-in keeping clean upper safe-zone"
        : idx === 1
        ? "Smooth 4-second vertical glide across the main focal area"
        : "Steady 3-second pull-back leaving clean CTA negative space";
    const music = `${musicVibe} — ${idx === 0 ? "clean opening beat" : idx === 1 ? "steady supportive groove" : "warm resolved cadence"}`;
    return {
      title,
      objective,
      durationSeconds: 8,
      visualDescription: `Adegan visual ${objective} untuk ${productTitle} (ilustrasi concept mockup).`,
      cameraDirection: cam,
      imagePrompt: `${visuals[idx]} --ar 9:16`,
      googleFlowPrompt: `${visuals[idx]}. Camera direction: ${cam}. ${audioBlock} Music direction: ${music}. SFX direction: ${sfxList[idx]}. Duration: 8 seconds.`,
      spokenScript: spoken,
      audioDirection: withVo ? narratorId : "Musik instrumental & SFX terarah tanpa dialog",
      musicDirection: music,
      sfxDirection: sfxList[idx],
      overlayText: overlayTexts[idx],
      subtitleText: spoken,
      editingNotes: "Tambahkan overlay di safe-zone 9:16 dengan satu continuous music bed saat final editing.",
      assetChecklist: [`Referensi visual ${objective} untuk ${productTitle}`],
    };
  };

  return {
    mode,
    creativeStrategy: strategy,
    productTitle,
    summary: {
      messageFocus: `Mekanisme utama ${productTitle}`,
      marketingAngle: `Pendekatan rasional ${productTitle}`,
      hookIdea: overlayTexts[0],
      communicationGoal: "Consideration & demonstrasi mekanisme produk secara jujur",
      ctaText: overlayTexts[2],
      assetRequirements: ["Lampirkan screenshot atau mockup asli produk secara manual bila tersedia"],
      editingGuidance:
        "Satukan 3 klip dengan SATU continuous background music bed di editor karena render terpisah di Google Flow tidak menjamin kesinambungan musik/timbre identik.",
    },
    script: {
      scene1: mkScene(0, "scene1", "Hook", "Scene 1: Hook (8 Detik)"),
      scene2: mkScene(1, "scene2", "Solution", "Scene 2: Solution (8 Detik)"),
      scene3: mkScene(2, "scene3", "CTA", "Scene 3: CTA (8 Detik)"),
    },
  };
}

test("MQ11: Grounding Product Facts vs Marketing Claims & deteksi mekanisme belum rinci across categories", () => {
  const workbookSnapshot = extractVideoStrategySnapshot(createWorkbookTemplateProject());
  assert.equal(workbookSnapshot.productFacts.format, "template-spreadsheet");
  assert.equal(workbookSnapshot.productFacts.hasConcreteMechanism, true);
  assert.match(workbookSnapshot.productFacts.mechanismSummary, /Kalkulator HPP/);
  assert.equal(workbookSnapshot.offerFacts.isApproved, true);
  assert.equal(workbookSnapshot.offerFacts.confirmedPrice, "Rp 149.000");
  assert.deepEqual(workbookSnapshot.offerFacts.confirmedPricesAll, [149000]);
  assert.match(workbookSnapshot.marketingClaims.customerAspiration, /data kas yang lebih jelas/);

  // Negative check: project without detailed mechanism sets hasConcreteMechanism = false and forbids inventing modules
  const thinEbook = createBabySleepEbookProject({
    offerData: { expressDraft: true, draft: { main_offer: "Ebook Panduan", promise: "Panduan 7 hari menata rutinitas" } },
    initialProductData: {
      brandName: "LullabyKecil",
      productName: "Ebook Panduan Tidur",
      productFormat: "ebook-pdf",
    },
    productProductionData: {},
  });
  const thinSnapshot = extractVideoStrategySnapshot(thinEbook);
  assert.equal(thinSnapshot.productFacts.hasConcreteMechanism, false);
  const cfg = createDefaultNonUgcConfig("product_led", thinSnapshot);
  const payload = buildNonUgcPromptPayload({
    mode: "product_led",
    config: cfg,
    snapshot: thinSnapshot,
    campaignContext: "Konteks Ebook",
  });
  assert.match(payload.systemInstruction, /\(A\)\s*Product Facts[\s\S]*\(C\)\s*Marketing Claims/i);
  assert.match(payload.systemInstruction, /BUKAN jaminan hasil pasti/i);
  assert.match(payload.systemInstruction, /JANGAN mengarang nama bab, modul, atau layar fitur fiktif/i);

  // Guaranteed outcome overclaim ("pasti berhasil" / "100% terbukti") rejected deterministically
  const overclaimAi = buildGenericCategoryMockedAi({
    mode: "product_led",
    strategy: "product_proof",
    productTitle: "Ebook Panduan Tidur",
    musicVibe: "Warm calm piano",
    visuals: [
      "A 9:16 vertical close-up concept mockup of a cream tablet on a tidy wooden table displaying a bedtime routine chart",
      "A 9:16 vertical angled concept mockup of the cream tablet on the tidy wooden table showing simple checklist steps",
      "A 9:16 vertical framed shot of the cream tablet ebook cover on the tidy wooden table with soft lamp light",
    ],
    spokens: [
      "Sering bingung menata jam tidur bayi setiap malam di rumah?",
      "Panduan ini pasti tidur nyenyak malam pertama tanpa drama sama sekali.",
      "Pelajari isi panduan praktis ini sekarang sebelum tidur.",
    ],
    sfxList: ["Soft ambient chime", "Subtle touchscreen tap", "Gentle closing bell"],
  });
  assert.throws(
    () => parseAndNormalizeNonUgcPack(overclaimAi, "product_led", cfg, thinSnapshot),
    /klaim hasil terjamin yang berlebihan/i
  );
});

test("MQ12: APF metadata TIDAK dianggap sebagai aset gambar visual dan hasOnlyApfMetadata aktif jujur", async () => {
  const baseWorkbook = createWorkbookTemplateProject({ productStatus: "no_product" });
  const prepared = await prepareProductionPlan(baseWorkbook, {});
  const projectWithPlan = { ...baseWorkbook, productionPlan: prepared.metadata };
  const planPayload = prepared.envelope.payload;
  const mainItem = planPayload.items[0];
  const pkg = planPayload.packages[0];

  const reportRaw = await wrap({
    type: "alco.forge-to-creative",
    version: WIRE_VERSION,
    handoffId: "22222222-3333-4444-8555-666666666666",
    sourceApp: APF,
    targetApp: ACS,
    createdAt: "2026-12-10T01:00:00Z",
    correlationId: prepared.envelope.handoffId,
    payload: {
      ecosystemProjectId: planPayload.ecosystemProjectId,
      productionPlanId: planPayload.productionPlanId,
      offerRevisionId: planPayload.offerRevisionId,
      targetProject: { id: projectWithPlan.id },
      sourceProject: { id: "apf-ws-1" },
      reportId: "33333333-4444-4555-8666-777777777777",
      selectedPackageIds: [pkg.packageId],
      results: [
        {
          itemId: mainItem.itemId,
          status: "ready",
          fulfillment: "produce_apf",
          resultRevisionId: "44444444-5555-4666-8777-888888888888",
          product: { id: "apf-prod-1", title: "Workbook Arus Kas + Kalkulator HPP v2", type: "workbook" },
          productSummary: "3 sheet utama: Input Harian, Kalkulator HPP, Ringkasan Kas",
          scope: "Sheet Input · Kalkulator HPP",
          readiness: { content: true, cover: false, audioPreview: false, marketingKit: false },
        },
      ],
      offerSnapshot: planPayload,
    },
  });
  const received = await readReport(reportRaw);
  const projectWithApfOnly = acceptProductionReport(
    projectWithPlan,
    received,
    await reportFingerprint(received),
    "2026-12-10T01:05:00Z",
    false,
    true
  );

  const snapshot = extractVideoStrategySnapshot(projectWithApfOnly, {}, "product_led");
  assert.equal(snapshot.assetAvailability.hasConfirmedApfAssets, true);
  assert.equal(snapshot.assetAvailability.hasUploadedProductAssets, false);
  assert.equal(snapshot.assetAvailability.hasOnlyApfMetadata, true);

  const cfg = createDefaultNonUgcConfig("product_led", snapshot);
  const assetCtx = resolveNonUgcAssetContext("product_led", cfg, snapshot);
  assert.equal(assetCtx.hasActiveModeVisualAssets, false);
  assert.equal(assetCtx.hasOnlyApfMetadata, true);

  const payload = buildNonUgcPromptPayload({
    mode: "product_led",
    config: cfg,
    snapshot,
    campaignContext: "Konteks Workbook",
  });
  assert.match(payload.systemInstruction, /metadata teks APF tersedia.*BUKAN file gambar visual/i);
  assert.match(payload.systemInstruction, /ASET VISUAL PRODUK AKTUAL BELUM TERSEDIA/i);
  assert.match(payload.prompt, /Hanya metadata APF tanpa visual: YA/);
});

test("MQ13: Isolasi aset lintas mode (upload di Product Led tidak bocor ke Motion Led atau Story Led)", () => {
  const baseWorkbook = createWorkbookTemplateProject({
    adsInputState: {
      nonUgcConfigs: {
        product_led: {
          productAssets: [
            {
              id: "ast-1",
              kind: "screenshot",
              label: "Screenshot Tab Kalkulator HPP",
              imageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
              notes: "Tampilan laptop asli",
              addedAt: "2026-12-10T01:00:00Z",
            },
          ],
        },
        motion_led: { productAssets: [] },
        story_led: { productAssets: [] },
      },
    },
  });

  const productSnap = extractVideoStrategySnapshot(baseWorkbook, baseWorkbook.adsInputState, "product_led");
  const motionSnap = extractVideoStrategySnapshot(baseWorkbook, baseWorkbook.adsInputState, "motion_led");
  const storySnap = extractVideoStrategySnapshot(baseWorkbook, baseWorkbook.adsInputState, "story_led");

  assert.equal(productSnap.assetAvailability.hasUploadedProductAssets, true);
  assert.equal(productSnap.assetAvailability.uploadedAssetsByMode.product_led, 1);
  assert.equal(motionSnap.assetAvailability.hasUploadedProductAssets, false);
  assert.equal(motionSnap.assetAvailability.otherModesUploadedAssetCount, 1);
  assert.equal(storySnap.assetAvailability.hasUploadedProductAssets, false);
  assert.equal(storySnap.assetAvailability.otherModesUploadedAssetCount, 1);

  const motionCfg = createDefaultNonUgcConfig("motion_led", motionSnap);
  const motionPayload = buildNonUgcPromptPayload({
    mode: "motion_led",
    config: motionCfg,
    snapshot: motionSnap,
    campaignContext: "Konteks Workbook Motion",
  });
  assert.match(motionPayload.systemInstruction, /aset pada mode video lain TIDAK boleh diklaim tersedia di mode motion_led/i);
  assert.match(motionPayload.prompt, /Aset dari Mode Lain \(TERISOLASI, JANGAN DIPAKAI\): 1/);

  // Even when Product Led HAS uploaded asset locally, prompt clarifies manual attachment to Google Flow
  const productCfg = {
    ...createDefaultNonUgcConfig("product_led", productSnap),
    productAssets: baseWorkbook.adsInputState.nonUgcConfigs.product_led.productAssets,
  };
  const productPayload = buildNonUgcPromptPayload({
    mode: "product_led",
    config: productCfg,
    snapshot: productSnap,
    campaignContext: "Konteks Workbook Product",
  });
  assert.match(productPayload.systemInstruction, /TIDAK otomatis terkirim ke prompt teks Google Flow/i);
});

test("MQ14: Validasi proof_points permintaan pasar vs bukti pelanggan & penolakan harga/social proof tidak terkonfirmasi", () => {
  // 1. Workbook project has demand-only validation text + verified: false -> MUST stay hasVerifiedSocialProof = false
  const workbookSnap = extractVideoStrategySnapshot(createWorkbookTemplateProject());
  assert.equal(workbookSnap.hasVerifiedSocialProof, false);
  assert.equal(workbookSnap.verifiedEvidence.hasVerifiedSocialProof, false);

  // Even if validationData.selectedOption has proof_points describing market demand (not customer proof)
  const marketDemandProject = createWorkbookTemplateProject({
    validationData: {
      selectedOption: {
        title: "Riset awal kategori bisnis kuliner",
        proof_points: [
          "Permintaan pasar tinggi di kota besar menurut asumsi riset awal",
          "Belum ada testimoni pembeli aktual",
        ],
      },
    },
  });
  const demandSnap = extractVideoStrategySnapshot(marketDemandProject);
  assert.equal(demandSnap.hasVerifiedSocialProof, false);

  // 2. SaaS project WITH explicit verified_testimonials & verified: true -> true
  const saasSnap = extractVideoStrategySnapshot(createSaasSoftwareProject());
  assert.equal(saasSnap.hasVerifiedSocialProof, true);
  assert.ok(saasSnap.verifiedEvidence.verifiedItems.length >= 1);
  assert.equal(saasSnap.offerFacts.isApproved, false);

  // 3. Negative: unapproved SaaS offer inventing "Rp 299.000" or "terjual 10.000" rejected deterministically
  const saasCfg = createDefaultNonUgcConfig("product_led", saasSnap);
  const badPriceAi = buildGenericCategoryMockedAi({
    mode: "product_led",
    strategy: "product_proof",
    productTitle: "Aplikasi KlinikFlow Web & Mobile",
    musicVibe: "Clean modern tech pulse",
    visuals: [
      "A 9:16 vertical close-up concept mockup of a deep-teal clinic reception dashboard on a tablet screen",
      "A 9:16 vertical angled concept mockup of the deep-teal clinic queue and cashier UI flow on a clean desktop monitor",
      "A 9:16 vertical clean UI showcase of the deep-teal clinic application icon and dashboard frame",
    ],
    spokens: [
      "Antrean pasien di meja resepsionis klinik sering menumpuk saat jam ramai?",
      "KlinikFlow menyatukan daftar antrean dan kasir dalam satu dashboard aplikasi rapi.",
      "Ambil paket aplikasi KlinikFlow seharga Rp 299.000 sekarang juga.",
    ],
    sfxList: ["Subtle office reception ambience", "Crisp touchscreen tap and UI swipe", "Clean digital button click chime"],
  });
  assert.throws(
    () => parseAndNormalizeNonUgcPack(badPriceAi, "product_led", saasCfg, saasSnap),
    /nominal harga atau diskon tidak terverifikasi/i
  );

  // 4. Negative: approved Workbook offer (Rp 149.000) with wrong contradictory price (Rp 99.000) rejected
  const wbCfg = createDefaultNonUgcConfig("product_led", workbookSnap);
  const wrongPriceAi = buildGenericCategoryMockedAi({
    mode: "product_led",
    strategy: "product_proof",
    productTitle: "Workbook & Template Arus Kas + HPP Kuliner",
    musicVibe: "Clean upbeat business acoustic",
    visuals: [
      "A 9:16 vertical close-up concept mockup of an emerald-green spreadsheet workbook on a laptop on a clean oak desk",
      "A 9:16 vertical medium concept mockup of the emerald-green HPP calculator spreadsheet updating totals on the laptop screen",
      "A 9:16 vertical clean flat-lay of the emerald-green workbook cover and spreadsheet summary on the oak desk",
    ],
    spokens: [
      "Omzet kuliner ramai tapi akhir bulan kas tetap terasa tipis sekali?",
      "Workbook ini menghitung HPP dan laba harian otomatis setelah input belanja.",
      "Dapatkan workbook lengkapnya hari ini cukup Rp 99.000 saja.",
    ],
    sfxList: ["Soft kitchen cafe ambience", "Crisp keyboard tap and calculation chime", "Warm acoustic resolve chord"],
  });
  assert.throws(
    () => parseAndNormalizeNonUgcPack(wrongPriceAi, "product_led", wbCfg, workbookSnap),
    /bertentangan dengan harga offer resmi/i
  );

  // 5. Negative: unverified social proof claim rejected when hasVerifiedSocialProof = false
  const fakeSocialAi = buildGenericCategoryMockedAi({
    mode: "product_led",
    strategy: "product_proof",
    productTitle: "Workbook & Template Arus Kas + HPP Kuliner",
    musicVibe: "Clean upbeat business acoustic",
    visuals: [
      "A 9:16 vertical close-up concept mockup of an emerald-green spreadsheet workbook on a laptop on a clean oak desk",
      "A 9:16 vertical medium concept mockup of the emerald-green HPP calculator spreadsheet updating totals on the laptop screen",
      "A 9:16 vertical clean flat-lay of the emerald-green workbook cover and spreadsheet summary on the oak desk",
    ],
    spokens: [
      "Sudah terjual 5.000 UMKM kuliner memakai workbook ini setiap hari?",
      "Workbook ini menghitung HPP dan laba harian otomatis setelah input belanja.",
      "Pelajari workbook arus kas kuliner seharga Rp 149.000 sekarang.",
    ],
    sfxList: ["Soft kitchen cafe ambience", "Crisp keyboard tap and calculation chime", "Warm acoustic resolve chord"],
  });
  assert.throws(
    () => parseAndNormalizeNonUgcPack(fakeSocialAi, "product_led", wbCfg, workbookSnap),
    /klaim social proof \/ angka pembeli tidak terverifikasi/i
  );
});

test("MQ15: Creative strategy & production mode preservation menolak mismatch pada full pack dan single scene", () => {
  const saasSnap = extractVideoStrategySnapshot(createSaasSoftwareProject());
  const cfg = {
    ...createDefaultNonUgcConfig("motion_led", saasSnap),
    creativeStrategy: "benefit_comparison",
    audioMode: "voiceover_id",
  };
  const validMotion = buildGenericCategoryMockedAi({
    mode: "motion_led",
    strategy: "benefit_comparison",
    productTitle: "Aplikasi KlinikFlow Web & Mobile",
    musicVibe: "Crisp modern tech pulse",
    visuals: [
      "A 9:16 vertical kinetic editorial motion graphic on clean white canvas with deep-teal split cards contrasting manual queue paper vs digital queue",
      "A 9:16 vertical animated workflow sequence on clean white canvas with deep-teal connected nodes showing reception check-in syncing to clinic cashier",
      "A 9:16 vertical clean deep-teal editorial card on white canvas displaying the KlinikFlow web and mobile emblem with open bottom safe-zone",
    ],
    spokens: [
      "Catat antrean kertas bikin resepsionis kewalahan saat pasien datang bersamaan?",
      "KlinikFlow menghubungkan pendaftaran, ruang periksa, dan kasir dalam satu alur rapi.",
      "Lihat demo alur aplikasi KlinikFlow untuk klinik Anda hari ini.",
    ],
    sfxList: ["Crisp kinetic card whoosh", "Subtle digital node connection tap", "Clean UI resolve chime"],
  });

  // Positive: matching mode & strategy succeeds
  const okPack = parseAndNormalizeNonUgcPack(validMotion, "motion_led", cfg, saasSnap);
  assert.equal(okPack.creativeStrategy, "benefit_comparison");
  assert.equal(okPack.mode, "motion_led");

  // Negative: AI returns problem_solution instead of configured benefit_comparison -> MUST reject
  const driftedStrategyRaw = { ...validMotion, creativeStrategy: "problem_solution" };
  assert.throws(
    () => parseAndNormalizeNonUgcPack(driftedStrategyRaw, "motion_led", cfg, saasSnap),
    /Strategi kreatif output AI.*tidak sesuai/i
  );

  // Negative: AI returns wrong production mode -> MUST reject
  const driftedModeRaw = { ...validMotion, mode: "story_led" };
  assert.throws(
    () => parseAndNormalizeNonUgcPack(driftedModeRaw, "motion_led", cfg, saasSnap),
    /Mode output AI.*tidak sesuai/i
  );

  // Negative: single-scene regen returning drifted creativeStrategy -> MUST reject
  const badSingleScene = buildMockedSingleSceneRegenResponse({
    mode: "motion_led",
    sceneKey: "scene2",
    withVoiceover: true,
    visualTag: "SaaS-Check",
  });
  badSingleScene.creativeStrategy = "direct_offer";
  assert.throws(
    () =>
      parseAndNormalizeNonUgcSingleScene({
        raw: badSingleScene,
        mode: "motion_led",
        sceneKey: "scene2",
        config: cfg,
        previousPack: okPack,
        snapshot: saasSnap,
      }),
    /Strategi kreatif output AI regenerate.*tidak sesuai/i
  );
});

test("MQ16: Standalone continuity descriptors menolak bare 'the same mother/product/room' pada imagePrompt & googleFlowPrompt", () => {
  const wbSnap = extractVideoStrategySnapshot(createWorkbookTemplateProject());
  const cfg = {
    ...createDefaultNonUgcConfig("story_led", wbSnap),
    creativeStrategy: "transformation",
    audioMode: "voiceover_id",
  };

  const bareRefImage = buildGenericCategoryMockedAi({
    mode: "story_led",
    strategy: "transformation",
    productTitle: "Workbook & Template Arus Kas + HPP Kuliner",
    musicVibe: "Warm acoustic focus groove",
    visuals: [
      "A 9:16 vertical cinematic shot of an Indonesian cafe owner in an olive apron checking scattered paper receipts at a bright oak counter",
      "A 9:16 vertical cinematic shot of the same woman looking at a spreadsheet laptop on the same desk",
      "A 9:16 vertical cinematic warm shot of the Indonesian cafe owner in the olive apron smiling calmly beside a clean silver laptop at the bright oak counter",
    ],
    spokens: [
      "Rekap belanja bahan sering tercecer dan bikin pusing setiap tutup warung malam?",
      "Dengan workbook HPP otomatis ini, pemasukan dan modal resep langsung tercatat rapi.",
      "Rapikan pembukuan kuliner Anda dengan workbook praktis seharga Rp 149.000.",
    ],
    sfxList: ["Quiet cafe counter receipt rustle", "Crisp laptop keystroke tap", "Warm acoustic ending strum"],
  });

  assert.throws(
    () => parseAndNormalizeNonUgcPack(bareRefImage, "story_led", cfg, wbSnap),
    /referensi kontinuitas malas/i
  );

  // Negative check specifically for "the same product" inside googleFlowPrompt only
  const validStory = buildGenericCategoryMockedAi({
    mode: "story_led",
    strategy: "transformation",
    productTitle: "Workbook & Template Arus Kas + HPP Kuliner",
    musicVibe: "Warm acoustic focus groove",
    visuals: [
      "A 9:16 vertical cinematic shot of an Indonesian cafe owner in an olive linen apron sorting paper receipts beside a silver laptop on a bright oak counter",
      "A 9:16 vertical cinematic medium shot of the Indonesian cafe owner in the olive linen apron entering ingredient prices into an emerald-green spreadsheet on the silver laptop at the bright oak counter",
      "A 9:16 vertical cinematic warm close-up of the Indonesian cafe owner in the olive linen apron reviewing the tidy emerald-green profit summary on the silver laptop at the bright oak counter",
    ],
    spokens: [
      "Rekap belanja bahan sering tercecer dan bikin pusing setiap tutup warung malam?",
      "Dengan workbook HPP otomatis ini, pemasukan dan modal resep langsung tercatat rapi.",
      "Rapikan pembukuan kuliner Anda dengan workbook praktis seharga Rp 149.000.",
    ],
    sfxList: ["Quiet cafe counter receipt rustle", "Crisp laptop keystroke tap", "Warm acoustic ending strum"],
  });
  validStory.script.scene3.googleFlowPrompt = validStory.script.scene3.googleFlowPrompt.replace(
    "tidy emerald-green profit summary",
    "the same product screen"
  );
  assert.throws(
    () => parseAndNormalizeNonUgcPack(validStory, "story_led", cfg, wbSnap),
    /referensi kontinuitas malas/i
  );
});

test("MQ17: Profil narator konkret dipertahankan oleh formatter dan menolak boilerplate 'consistent vocal character' tanpa detail", () => {
  const wbSnap = extractVideoStrategySnapshot(createWorkbookTemplateProject());
  const cfg = {
    ...createDefaultNonUgcConfig("product_led", wbSnap),
    creativeStrategy: "product_proof",
    audioMode: "voiceover_id",
  };

  // Positive: custom concrete narrator profile survives formatNonUgcGoogleFlowPrompt & parseAndNormalizeNonUgcPack
  const concreteNarrator =
    "Indonesian product narration with natural Indonesian pronunciation, warm authoritative male business mentor voice, deep crisp timbre, neutral Indonesian accent, steady base tempo, synchronized with the visual beats (no talking-head lip-sync, music kept subtle beneath voice)";
  const formattedCustom = formatNonUgcGoogleFlowPrompt({
    mode: "product_led",
    audioMode: "voiceover_id",
    musicVibe: "Clean upbeat corporate acoustic",
    scene: {
      cameraDirection: "Slow vertical push-in",
      spokenScript: "Workbook ini menghitung HPP resep secara otomatis setelah input bahan.",
      audioDirection: "Narator pria mentor bisnis berwibawa, timbre tegas hangat, tempo stabil",
      musicDirection: "Clean upbeat corporate acoustic chord progression",
      sfxDirection: "Crisp keyboard tap and spreadsheet chime",
      googleFlowPrompt: `A 9:16 vertical concept mockup of an emerald-green spreadsheet on a silver laptop at an oak counter. Camera direction: Slow vertical push-in. Audio: ${concreteNarrator}. Spoken script (Indonesian): "Workbook ini menghitung HPP resep secara otomatis setelah input bahan.". Music direction: Clean upbeat corporate acoustic chord progression. SFX direction: Crisp keyboard tap and spreadsheet chime. Duration: 8 seconds.`,
    },
  });
  assert.match(formattedCustom, /warm authoritative male business mentor voice, deep crisp timbre/);
  // Idempotent on second call
  assert.equal(
    formatNonUgcGoogleFlowPrompt({
      mode: "product_led",
      audioMode: "voiceover_id",
      musicVibe: "Clean upbeat corporate acoustic",
      scene: {
        cameraDirection: "Slow vertical push-in",
        spokenScript: "Workbook ini menghitung HPP resep secara otomatis setelah input bahan.",
        audioDirection: "Narator pria mentor bisnis berwibawa, timbre tegas hangat, tempo stabil",
        musicDirection: "Clean upbeat corporate acoustic chord progression",
        sfxDirection: "Crisp keyboard tap and spreadsheet chime",
        googleFlowPrompt: formattedCustom,
      },
    }),
    formattedCustom
  );

  // Negative: bare generic "consistent vocal character" without timbre/age/tone/accent rejected deterministically
  const bareNarratorAi = buildGenericCategoryMockedAi({
    mode: "product_led",
    strategy: "product_proof",
    productTitle: "Workbook & Template Arus Kas + HPP Kuliner",
    musicVibe: "Clean upbeat acoustic",
    narratorEn: "consistent vocal character",
    narratorId: "VO consistent vocal character",
    visuals: [
      "A 9:16 vertical close-up concept mockup of an emerald-green spreadsheet workbook on a laptop on a clean oak desk",
      "A 9:16 vertical medium concept mockup of the emerald-green HPP calculator spreadsheet updating totals on the laptop screen",
      "A 9:16 vertical clean flat-lay of the emerald-green workbook cover and spreadsheet summary on the oak desk",
    ],
    spokens: [
      "Omzet kuliner ramai tapi akhir bulan kas tetap terasa tipis sekali?",
      "Workbook ini menghitung HPP dan laba harian otomatis setelah input belanja.",
      "Dapatkan workbook lengkapnya sekarang seharga Rp 149.000.",
    ],
    sfxList: ["Soft kitchen cafe ambience", "Crisp keyboard tap", "Warm acoustic resolve chord"],
  });
  assert.throws(
    () => parseAndNormalizeNonUgcPack(bareNarratorAi, "product_led", cfg, wbSnap),
    /terlalu generik/i
  );
});

test("MQ18: Konsistensi kamera, blok prompt non-duplikat, dan kesesuaian SFX digital vs kertas fisik", () => {
  const saasSnap = extractVideoStrategySnapshot(createSaasSoftwareProject());
  const cfg = {
    ...createDefaultNonUgcConfig("product_led", saasSnap),
    creativeStrategy: "product_proof",
    audioMode: "voiceover_id",
  };

  const mkValidSaasAi = () =>
    buildGenericCategoryMockedAi({
      mode: "product_led",
      strategy: "product_proof",
      productTitle: "Aplikasi KlinikFlow Web & Mobile",
      musicVibe: "Clean modern tech pulse",
      visuals: [
        "A 9:16 vertical close-up concept mockup of a deep-teal clinic queue screen on a sleek smartphone held at a tidy reception desk",
        "A 9:16 vertical angled concept mockup of the deep-teal clinic dashboard and cashier sync screen on a clean monitor at the reception desk",
        "A 9:16 vertical clean UI showcase of the deep-teal KlinikFlow mobile and desktop dashboard mockup on the reception desk",
      ],
      spokens: [
        "Antrean pasien di meja resepsionis klinik sering menumpuk saat jam ramai?",
        "KlinikFlow menyatukan daftar antrean dan kasir dalam satu dashboard aplikasi rapi.",
        "Pelajari alur lengkap aplikasi KlinikFlow untuk klinik Anda hari ini.",
      ],
      sfxList: [
        "Soft reception desk room tone and subtle notification ping",
        "Crisp touchscreen tap and soft digital UI swipe",
        "Clean digital button click chime",
      ],
    });

  // Positive: SaaS digital UI with touchscreen tap & UI swipe passes cleanly
  const okSaas = parseAndNormalizeNonUgcPack(mkValidSaasAi(), "product_led", cfg, saasSnap);
  assert.match(okSaas.script.scene2.sfxDirection, /touchscreen tap/i);

  // Negative 1: Contradictory static tripod + active zoom/pan inside same 8s scene rejected
  const conflictCamAi = mkValidSaasAi();
  conflictCamAi.script.scene1.cameraDirection = "Locked-off static tripod shot with fast pan left and zoom in";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(conflictCamAi, "product_led", cfg, saasSnap),
    /kamera.*bertentangan/i
  );

  // Negative 2: Paper page-turn SFX on digital software/UI touchscreen scene without physical book/paper rejected
  const paperSfxOnSaasAi = mkValidSaasAi();
  paperSfxOnSaasAi.script.scene2.sfxDirection = "Crisp paper page-turn rustle SFX";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(paperSfxOnSaasAi, "product_led", cfg, saasSnap),
    /SFX.*tidak sesuai aksi visual/i
  );

  // Negative 3: Duplicated Camera direction / Audio headers inside raw AI output rejected deterministically
  const duplicatedHeaderAi = mkValidSaasAi();
  duplicatedHeaderAi.script.scene1.googleFlowPrompt += " Camera direction: Extra duplicate cue.";
  assert.throws(
    () => parseAndNormalizeNonUgcPack(duplicatedHeaderAi, "product_led", cfg, saasSnap),
    /blok instruksi duplikat/i
  );
});

test("MQ19: Output AI invalid ditolak dengan error jelas dan output lama tetap utuh tanpa auto-retry", async () => {
  const wbSnap = extractVideoStrategySnapshot(createWorkbookTemplateProject());
  const cfg = createDefaultNonUgcConfig("product_led", wbSnap);
  const validInitial = parseAndNormalizeNonUgcPack(
    buildGenericCategoryMockedAi({
      mode: "product_led",
      strategy: "product_proof",
      productTitle: "Workbook & Template Arus Kas + HPP Kuliner",
      musicVibe: "Clean upbeat business acoustic",
      visuals: [
        "A 9:16 vertical close-up concept mockup of an emerald-green spreadsheet workbook on a laptop on a clean oak desk",
        "A 9:16 vertical medium concept mockup of the emerald-green HPP calculator spreadsheet updating totals on the laptop screen",
        "A 9:16 vertical clean flat-lay of the emerald-green workbook cover and spreadsheet summary on the oak desk",
      ],
      spokens: [
        "Omzet kuliner ramai tapi akhir bulan kas tetap terasa tipis sekali?",
        "Workbook ini menghitung HPP dan laba harian otomatis setelah input belanja.",
        "Ambil workbook lengkapnya sekarang seharga Rp 149.000.",
      ],
      sfxList: ["Soft kitchen cafe ambience", "Crisp keyboard tap", "Warm acoustic resolve chord"],
    }),
    "product_led",
    cfg,
    wbSnap
  );

  let committed = validInitial;
  let aiCallCount = 0;
  const coordinator = createNonUgcMutationCoordinator();
  coordinator.setActiveProject("proj-workbook-umkm");

  await assert.rejects(
    () =>
      coordinator.run({
        projectId: "proj-workbook-umkm",
        mode: "product_led",
        execute: async () => {
          aiCallCount += 1;
          const badOutput = buildGenericCategoryMockedAi({
            mode: "product_led",
            strategy: "direct_offer", // drifted strategy!
            productTitle: "Workbook & Template Arus Kas + HPP Kuliner",
            musicVibe: "Clean upbeat business acoustic",
            visuals: [
              "A 9:16 vertical close-up concept mockup of an emerald-green spreadsheet workbook on a laptop on a clean oak desk",
              "A 9:16 vertical medium concept mockup of the emerald-green HPP calculator spreadsheet updating totals on the laptop screen",
              "A 9:16 vertical clean flat-lay of the emerald-green workbook cover and spreadsheet summary on the oak desk",
            ],
            spokens: [
              "Omzet kuliner ramai tapi akhir bulan kas tetap terasa tipis sekali?",
              "Workbook ini menghitung HPP dan laba harian otomatis setelah input belanja.",
              "Ambil workbook lengkapnya sekarang seharga Rp 149.000.",
            ],
            sfxList: ["Soft kitchen cafe ambience", "Crisp keyboard tap", "Warm acoustic resolve chord"],
          });
          return parseAndNormalizeNonUgcPack(badOutput, "product_led", cfg, wbSnap);
        },
        persist: () => true,
        commit: (next) => {
          committed = next;
        },
      }),
    /Strategi kreatif output AI.*tidak sesuai/i
  );

  // Exactly 1 execution (no silent auto-retry) and previous output completely intact
  assert.equal(aiCallCount, 1);
  assert.deepEqual(committed, validInitial);
});

test("MQ20: Konsistensi aturan V2 pada generate awal, Generate Ulang Semua, dan Regenerate Per Scene lintas 3 kategori produk", () => {
  const categoryCases = [
    {
      name: "Ebook",
      visualLabel: "baby sleep digital guide mockup",
      project: createBabySleepEbookProject(),
      mode: "story_led",
      strategy: "transformation",
      expectedPriceGuard: /Offer BELUM approved/,
    },
    {
      name: "Template/Workbook",
      visualLabel: "culinary HPP spreadsheet workbook mockup",
      project: createWorkbookTemplateProject(),
      mode: "product_led",
      strategy: "product_proof",
      expectedPriceGuard: /Harga resmi disetujui: Rp 149\.000/,
    },
    {
      name: "Software Digital",
      visualLabel: "clinic queue dashboard interface mockup",
      project: createSaasSoftwareProject(),
      mode: "motion_led",
      strategy: "benefit_comparison",
      expectedPriceGuard: /Offer BELUM approved/,
    },
  ];

  for (const item of categoryCases) {
    const snap = extractVideoStrategySnapshot(item.project, item.project.adsInputState, item.mode);
    const cfg = {
      ...createDefaultNonUgcConfig(item.mode, snap),
      creativeStrategy: item.strategy,
      audioMode: "voiceover_id",
    };

    const fullPayload = buildNonUgcPromptPayload({
      mode: item.mode,
      config: cfg,
      snapshot: snap,
      campaignContext: `Kampanye ${item.name}`,
    });

    const initialPack = parseAndNormalizeNonUgcPack(
      buildGenericCategoryMockedAi({
        mode: item.mode,
        strategy: item.strategy,
        productTitle: snap.productName,
        musicVibe: cfg.musicVibe,
        visuals: [
          `A 9:16 vertical clean ${item.mode} opening scene displaying a ${item.visualLabel} in soft daylight`,
          `A 9:16 vertical clean ${item.mode} solution sequence highlighting the ${item.visualLabel} workflow in soft daylight`,
          `A 9:16 vertical clean ${item.mode} closing frame presenting the ${item.visualLabel} with clean CTA safe-zone`,
        ],
        spokens: [
          "Masalah keseharian ini sering memakan waktu dan membuat keputusan bisnis terlambat?",
          "Solusi terstruktur ini membantu alur kerja lebih rapi dan mudah dipantau harian.",
          snap.offerFacts.confirmedPrice
            ? `Dapatkan akses ${snap.productName} seharga ${snap.offerFacts.confirmedPrice} hari ini.`
            : `Pelajari mekanisme lengkap ${snap.productName} untuk kebutuhan Anda sekarang.`,
        ],
        sfxList: ["Subtle ambient room tone", "Crisp touchscreen tap and UI swipe", "Gentle resolve chime"],
      }),
      item.mode,
      cfg,
      snap
    );

    const regenPayload = buildNonUgcSceneRegenPayload({
      mode: item.mode,
      sceneKey: "scene2",
      config: { ...cfg, scene2Note: "Ubah seluruh konsep video menjadi testimoni viral semua scene" },
      previousPack: initialPack,
      snapshot: snap,
      campaignContext: `Kampanye ${item.name}`,
    });

    // Both full generate & single-scene regen share V2 grounding blocks & rules identically
    for (const payload of [fullPayload, regenPayload]) {
      assert.match(payload.systemInstruction, /GROUNDING DATA & PEMISAHAN FAKTA vs KLAIM/);
      assert.match(payload.systemInstruction, item.expectedPriceGuard);
      assert.match(payload.systemInstruction, /bare (?:lazy )?phrases like/i);
      assert.match(payload.prompt, /=== A\. PRODUCT FACTS/);
      assert.match(payload.prompt, /=== B\. OFFER FACTS/);
      assert.match(payload.prompt, /=== C\. MARKETING CLAIMS/);
      assert.match(payload.prompt, /=== D\. VERIFIED EVIDENCE/);
    }
    assert.match(regenPayload.systemInstruction, /Generate Ulang Semua/);
  }
});






