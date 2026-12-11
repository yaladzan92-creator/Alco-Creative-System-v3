const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
require('tsx/cjs');

const {
  PRODUCTION_CAPABILITY_CATALOG_VERSION,
  PRODUCTION_CAPABILITY_CATALOG,
  PRODUCTION_CAPABILITY_LIST,
  formatCapabilityPromptContext,
  inferProductTypeFromText,
  isExternalProductText,
  normalizeProductionMode,
  normalizeSuggestedType,
} = require('../src/lib/productionCapabilities.ts');
const { applyProductTypePatch } = require('../src/components/workflow/offer/ProductTypeSelect.tsx');
const { prepareProductionPlan, productionPlanSource, recoverProductionItemIds } = require('../src/lib/productionPlan.ts');
const { readPlan, productTypes, validatePlan } = require('../src/lib/productionWire.ts');
const { exportOfferHandoff } = require('../src/lib/forgeHandoff.ts');
const { createExpressWorkflow, mergeWorkflowStep, readOffer } = require('../src/lib/workflowData.ts');
const { normalizeProject } = require('../src/lib/projectSchema.ts');
const { makeProjectBackup, parseProjectBackup } = require('../src/lib/projectBackup.ts');
const { createProjectStorage } = require('../electron/projectStorage.cjs');

const BASE_PROJECT = {
  id: 'acs-cap-fixture',
  name: 'Fixture Kapabilitas',
  productStatus: 'no_product',
  ecosystemProjectId: '12345678-1234-4234-8234-123456789abc',
  initialProductData: {
    brandName: 'Brand Uji',
    productName: 'Panduan Utama',
    productFormat: '',
    productTopic: 'Bisnis',
    targetMarket: 'Pemilik UMKM',
    audiencePainPoint: 'Pencatatan berantakan',
  },
  offerData: {
    selectedOption: {
      main_offer: 'Paket Penawaran Utama',
      pricing_strategy: 'IDR 99000',
      promise: 'Pembukuan harian lebih tertata',
    },
    mainOffers: [
      {
        id: 'main-1',
        name: 'Ebook Sistem Pembukuan UMKM',
        description: 'Panduan praktis membaca arus kas harian usaha kecil.',
        price: 99000,
        suggestedType: 'ebook',
      },
    ],
    bonuses: [],
  },
};

test('Catalog V1 defines all 8 ProductTypes with exact output formats and prompt context', () => {
  assert.equal(PRODUCTION_CAPABILITY_CATALOG_VERSION, '1.0.0');
  assert.deepEqual(PRODUCTION_CAPABILITY_LIST.map((c) => c.type), [...productTypes]);
  assert.deepEqual(PRODUCTION_CAPABILITY_CATALOG.ebook.outputFormats, ['PDF']);
  assert.deepEqual(PRODUCTION_CAPABILITY_CATALOG.workbook.outputFormats, ['PDF']);
  assert.deepEqual(PRODUCTION_CAPABILITY_CATALOG.checklist.outputFormats, ['PDF']);
  assert.deepEqual(PRODUCTION_CAPABILITY_CATALOG.sop.outputFormats, ['PDF']);
  assert.deepEqual(PRODUCTION_CAPABILITY_CATALOG['prompt-pack'].outputFormats, ['PDF', 'TXT']);
  assert.deepEqual(PRODUCTION_CAPABILITY_CATALOG['template-pack'].outputFormats, ['PDF', 'XLSX', 'DOCX']);
  assert.deepEqual(PRODUCTION_CAPABILITY_CATALOG['mini-course'].outputFormats, ['PDF']);
  assert.deepEqual(PRODUCTION_CAPABILITY_CATALOG['lead-magnet'].outputFormats, ['PDF']);

  const promptText = formatCapabilityPromptContext();
  assert.match(promptText, /KATALOG KEMAMPUAN PRODUKSI APF/);
  assert.match(promptText, /template-pack \(PDF, XLSX, DOCX\)/);
  assert.match(promptText, /prompt-pack \(PDF, TXT\)/);
  assert.match(promptText, /suggestedType: null/);
});

test('1-3. Single offer main ebook + template-pack, workbook, and checklist bonuses preserve suggestedType & source provenance', async () => {
  const project = structuredClone(BASE_PROJECT);
  project.offerData.bonuses = [
    {
      id: 'b-tpl',
      name: 'Jurnal Pencatatan Harian Keuangan',
      description: 'Spreadsheet pencatatan pemasukan dan pengeluaran harian.',
      value: 49000,
      suggestedType: 'template-pack',
    },
    {
      id: 'b-wb',
      name: 'Workbook Latihan Audit Arus Kas',
      description: 'Lembar latihan praktik mingguan untuk pemilik usaha.',
      value: 59000,
      suggestedType: 'workbook',
    },
    {
      id: 'b-chk',
      name: 'Checklist Pemeriksaan Tutup Buku Harian',
      description: 'Daftar cek harian sebelum laporan keuangan dikunci.',
      value: 29000,
      suggestedType: 'checklist',
    },
  ];

  const prepared = await prepareProductionPlan(project, {});
  const loaded = await readPlan(prepared.raw);
  const { items, provenance } = loaded.envelope.payload;

  assert.equal(items.length, 4);
  assert.deepEqual(
    items.map((item) => item.suggestedType),
    ['ebook', 'template-pack', 'workbook', 'checklist'],
  );
  for (const item of items) {
    assert.equal(provenance[`items.${item.itemId}.suggestedType`].status, 'source');
  }
});

test('4. Multiple main products carry independent suggestedTypes without overwriting from single offer.productType', async () => {
  const project = structuredClone(BASE_PROJECT);
  project.initialProductData.productFormat = 'ebook';
  project.offerData.mainOffers = [
    {
      id: 'm-1',
      name: 'Buku Panduan Strategi Penjualan',
      description: 'Materi inti strategi konversi toko online.',
      price: 99000,
      suggestedType: 'ebook',
    },
    {
      id: 'm-2',
      name: 'Jurnal Pencatatan Penjualan Harian',
      description: 'Spreadsheet template pencatatan transaksi harian.',
      price: 79000,
      suggestedType: 'template-pack',
    },
    {
      id: 'm-3',
      name: 'Sesi Mentoring 1-on-1 Privat',
      description: 'Konsultasi evaluasi langsung bersama mentor.',
      price: 250000,
    },
  ];

  const prepared = await prepareProductionPlan(project, {});
  const loaded = await readPlan(prepared.raw);
  assert.deepEqual(
    loaded.envelope.payload.items.map((item) => item.suggestedType),
    ['ebook', 'template-pack', undefined],
  );
});

test('5. Tiered bonus & shared asset merge succeeds when types match and blocks conflicting suggestedType merges', async () => {
  const sharedBonus = {
    name: 'Checklist Persiapan Launching',
    description: 'Daftar cek eksekusi sebelum iklan berjalan.',
    value: 35000,
  };
  const tieredProject = {
    ...structuredClone(BASE_PROJECT),
    offerData: {
      structureType: 'tiered',
      selectedOption: BASE_PROJECT.offerData.selectedOption,
      mainOffers: BASE_PROJECT.offerData.mainOffers,
      tierPackages: [
        {
          id: 'tier-starter',
          name: 'Starter',
          features: ['Akses modul inti'],
          bonuses: [{ id: 'tb-1', ...sharedBonus, suggestedType: 'checklist' }],
          finalPrice: 99000,
          isRecommended: true,
        },
        {
          id: 'tier-pro',
          name: 'Pro',
          features: ['Akses lengkap'],
          bonuses: [{ id: 'tb-2', ...sharedBonus, suggestedType: 'checklist' }],
          finalPrice: 179000,
          isRecommended: false,
        },
      ],
    },
  };

  const model = productionPlanSource(tieredProject);
  const [starter, pro] = model.packages;
  const compatibleReviews = {
    [starter.key]: { signature: starter.signature, main: [model.main[0].key], share: {} },
    [pro.key]: {
      signature: pro.signature,
      main: [model.main[0].key],
      share: { [pro.bonuses[0].key]: starter.bonuses[0].key },
    },
  };

  const mergedPlan = await prepareProductionPlan(tieredProject, compatibleReviews);
  assert.equal(mergedPlan.envelope.payload.items.length, 2);
  const mergedBonusItem = mergedPlan.envelope.payload.items.find((i) => i.title === sharedBonus.name);
  assert.equal(mergedBonusItem.suggestedType, 'checklist');

  // Change Pro bonus suggestedType -> signature changes AND explicit conflict blocks merge
  const conflicting = structuredClone(tieredProject);
  conflicting.offerData.tierPackages[1].bonuses[0].suggestedType = 'workbook';

  // Signature invalidation forces tier review
  await assert.rejects(
    prepareProductionPlan({ ...conflicting, productionPlan: mergedPlan.metadata }, compatibleReviews),
    /Review pemetaan/,
  );

  // Even if caller supplies updated signatures but attempts to share mismatched suggestedTypes, merge is blocked
  const conflictModel = productionPlanSource(conflicting);
  const [cStarter, cPro] = conflictModel.packages;
  const forcedConflictReviews = {
    [cStarter.key]: { signature: cStarter.signature, main: [conflictModel.main[0].key], share: {} },
    [cPro.key]: {
      signature: cPro.signature,
      main: [conflictModel.main[0].key],
      share: { [cPro.bonuses[0].key]: cStarter.bonuses[0].key },
    },
  };
  await assert.rejects(
    prepareProductionPlan(conflicting, forcedConflictReviews),
    /format produk yang sama/,
  );

  // Separating the conflicting items succeeds cleanly with distinct itemIds and types
  const separatedReviews = {
    [cStarter.key]: { signature: cStarter.signature, main: [conflictModel.main[0].key], share: {} },
    [cPro.key]: { signature: cPro.signature, main: [conflictModel.main[0].key], share: {} },
  };
  const separatedPlan = await prepareProductionPlan(conflicting, separatedReviews);
  const bonusTypes = separatedPlan.envelope.payload.items
    .filter((item) => item.title === sharedBonus.name)
    .map((item) => item.suggestedType);
  assert.deepEqual(bonusTypes, ['checklist', 'workbook']);
});

test('6. Order bump and upsells carry per-item suggestedType when mapped and allow external upsells without suggestedType', async () => {
  const upsellProject = {
    ...structuredClone(BASE_PROJECT),
    offerData: {
      structureType: 'upsell',
      selectedOption: BASE_PROJECT.offerData.selectedOption,
      mainOffers: BASE_PROJECT.offerData.mainOffers,
      orderBump: {
        id: 'bump-1',
        name: 'Prompt Pack Copywriting Meta Ads',
        description: 'Kumpulan prompt AI siap pakai untuk naskah iklan.',
        price: 39000,
        suggestedType: 'prompt-pack',
      },
      upsells: [
        {
          id: 'up-1',
          name: 'Mini Course Funnel Konversi',
          description: 'Seri pembelajaran bertahap membangun funnel produk digital.',
          normalPrice: 299000,
          upsellPrice: 149000,
          suggestedType: 'mini-course',
        },
        {
          id: 'up-2',
          name: 'VIP Mentoring & Audit Iklan 1-on-1',
          description: 'Sesi konsultasi privat meninjau akun iklan Anda.',
          normalPrice: 999000,
          upsellPrice: 499000,
        },
      ],
    },
  };

  const prepared = await prepareProductionPlan(upsellProject, {});
  const loaded = await readPlan(prepared.raw);
  assert.deepEqual(
    loaded.envelope.payload.items.map((i) => ({ title: i.title, suggestedType: i.suggestedType })),
    [
      { title: 'Ebook Sistem Pembukuan UMKM', suggestedType: 'ebook' },
      { title: 'Prompt Pack Copywriting Meta Ads', suggestedType: 'prompt-pack' },
      { title: 'Mini Course Funnel Konversi', suggestedType: 'mini-course' },
      { title: 'VIP Mentoring & Audit Iklan 1-on-1', suggestedType: undefined },
    ],
  );
  // Ensure offerDetails keeps strict V1.1 allowlist (no suggestedType leaked into offerDetails)
  assert.equal('suggestedType' in loaded.envelope.payload.offerDetails.mainOffers[0], false);
  assert.equal('suggestedType' in loaded.envelope.payload.offerDetails.orderBump, false);
  assert.equal('suggestedType' in loaded.envelope.payload.offerDetails.upsells[0], false);
});

test('7-8. External products and ambiguous titles resolve to suggestedType undefined deterministically', () => {
  const externalCases = [
    ['VIP Mentoring & Audit Iklan 1-on-1', 'Sesi konsultasi privat via Zoom'],
    ['Video Course Meta Ads Mastery', 'Rekaman kursus video 12 modul'],
    ['Akses Komunitas Grup WA VIP', 'Networking harian sesama seller'],
    ['Software Kalkulator Profit SaaS', 'Aplikasi web tool hitung margin iklan'],
    ['100+ Template Canva Desain Feed', 'Desain konten siap edit di Canva'],
    ['Template Notion Content Planner', 'Workspace Notion siap duplikasi'],
    ['Paket Buku Cetak Hardcover', 'Produk fisik dikirim via ekspedisi'],
  ];
  for (const [title, desc] of externalCases) {
    assert.equal(inferProductTypeFromText(title, desc), undefined, title);
  }

  const ambiguousCases = [
    ['Checklist', ''], // bare single keyword without functional context
    ['Template', ''],
    ['Workbook', ''],
    ['Paket Bundle Ebook dan Workbook Lengkap', 'Berisi buku panduan lengkap sekaligus lembar latihan praktik harian'],
    ['Bonus Spesial Akselerasi', 'Materi tambahan bernilai tinggi untuk pembeli'],
  ];
  for (const [title, desc] of ambiguousCases) {
    assert.equal(inferProductTypeFromText(title, desc), undefined, title);
  }

  assert.equal(inferProductTypeFromText('Jurnal Pencatatan Harian', 'Format pencatatan transaksi usaha'), 'template-pack');
  assert.equal(inferProductTypeFromText('Daftar Pemeriksaan Launching', 'Poin persiapan sebelum peluncuran produk'), 'checklist');
  assert.equal(inferProductTypeFromText('SOP Operasional Customer Service', 'Alur kerja baku tim balas chat harian'), 'sop');
  assert.equal(inferProductTypeFromText('Lead Magnet Panduan Pemula', 'Materi gratis penarik calon pembeli iklan'), 'lead-magnet');
  assert.equal(normalizeSuggestedType(' TEMPLATE-PACK '), 'template-pack');
  assert.equal(normalizeSuggestedType('video-course'), undefined);
});

test('9. Legacy projects differentiate source vs fallback provenance and never silently mutate Approved Offer', async () => {
  const legacyProject = {
    id: 'legacy-1',
    name: 'Proyek Legacy',
    productStatus: 'no_product',
    ecosystemProjectId: '12345678-1234-4234-8234-123456789abc',
    initialProductData: {
      brandName: 'Brand Legacy',
      productName: 'Panduan Utama',
      productFormat: 'ebook',
      productTopic: 'Edukasi',
      targetMarket: 'Guru',
      audiencePainPoint: 'Kurang materi terstruktur',
    },
    offerData: {
      selectedOption: {
        main_offer: 'Paket Panduan Utama',
        pricing_strategy: 'IDR 79000',
        promise: 'Persiapan mengajar lebih cepat',
        bonuses: [
          'Checklist',
          { id: 'b-jurnal', name: 'Jurnal Pencatatan Harian', description: 'Pencatatan harian kelas', value: 15000 },
          { id: 'b-explicit', name: 'Materi Tambahan', description: 'Lampiran', value: 20000, suggestedType: 'workbook' },
          { id: 'b-ext', name: 'Sesi Konsultasi Privat 1-on-1', description: 'Bimbingan tatap muka', value: 100000 },
        ],
      },
    },
  };
  const snapshotBefore = JSON.parse(JSON.stringify(legacyProject));
  const recovered = recoverProductionItemIds(legacyProject);
  // Approved offer & legacy project object must remain untouched
  assert.deepEqual(legacyProject, snapshotBefore);

  const prepared = await prepareProductionPlan(recovered, {});
  const loaded = await readPlan(prepared.raw);
  const { items, provenance } = loaded.envelope.payload;

  const mainItem = items.find((i) => i.title === 'Paket Panduan Utama');
  const bareChecklist = items.find((i) => i.title === 'Checklist');
  const inferredJurnal = items.find((i) => i.title === 'Jurnal Pencatatan Harian');
  const explicitBonus = items.find((i) => i.title === 'Materi Tambahan');
  const externalBonus = items.find((i) => i.title === 'Sesi Konsultasi Privat 1-on-1');

  assert.equal(mainItem.suggestedType, 'ebook');
  assert.equal(provenance[`items.${mainItem.itemId}.suggestedType`].status, 'source');

  assert.equal(bareChecklist.suggestedType, undefined);
  assert.equal(provenance[`items.${bareChecklist.itemId}.suggestedType`], undefined);

  assert.equal(inferredJurnal.suggestedType, 'template-pack');
  assert.equal(provenance[`items.${inferredJurnal.itemId}.suggestedType`].status, 'fallback');
  assert.match(provenance[`items.${inferredJurnal.itemId}.suggestedType`].sourcePath, /\.inferred$/);

  assert.equal(explicitBonus.suggestedType, 'workbook');
  assert.equal(provenance[`items.${explicitBonus.itemId}.suggestedType`].status, 'source');

  assert.equal(externalBonus.suggestedType, undefined);

  // Legacy V1 export remains compatible
  const v1Raw = await exportOfferHandoff(legacyProject);
  const v1 = JSON.parse(v1Raw);
  assert.equal(v1.envelope.version, '1.0.0');
  assert.equal(v1.envelope.payload.offer.productType, 'ebook');
});

test('10-11. Express & Approved modes preserve suggestedType across readOffer, mergeWorkflowStep, normalizeProject, backup, and desktop storage', async (t) => {
  const express = createExpressWorkflow(
    {
      title: 'Kit Audit Konten',
      topic: 'Konten Kreator',
      format: 'Workbook PDF',
      suggestedType: 'workbook',
      targetMarket: 'Kreator Pemula',
      mainPromise: 'Konsisten upload setiap hari',
      priceRange: 'Rp 89000',
      audiencePainPoint: 'Kehabisan ide konten',
    },
    {
      bonuses: [
        { id: 'exp-b1', name: 'Bank Prompt Ide Konten', description: 'Kumpulan prompt AI siap pakai', suggestedType: 'prompt-pack', value: 49000 },
        { id: 'exp-b2', name: 'Sesi Mentoring Live Zoom', description: 'Tanya jawab grup live', value: 99000 },
      ],
      guarantee: 'Garansi 14 hari',
    },
    '',
  );

  const expressProject = {
    ...express,
    id: 'exp-cap-1',
    name: 'Express Cap',
    ecosystemProjectId: '12345678-1234-4234-8234-123456789abc',
    initialProductData: { ...express.initialProductData, brandName: 'Brand Express', audiencePainPoint: 'Kehabisan ide konten' },
  };

  const expressOffer = readOffer(expressProject, 'express');
  assert.equal(expressOffer.mainOffers[0].suggestedType, 'workbook');
  assert.equal(expressOffer.bonuses[0].suggestedType, 'prompt-pack');
  assert.equal(expressOffer.bonuses[1].suggestedType, undefined);

  const expressPlan = await prepareProductionPlan(expressProject, {}, 'express');
  assert.equal(expressPlan.envelope.payload.offerMode, 'express_confirmed');
  assert.deepEqual(
    expressPlan.envelope.payload.items.map((i) => i.suggestedType),
    ['workbook', 'prompt-pack', undefined],
  );

  // Save/approve via mergeWorkflowStep, normalizeProject, backup, and desktop storage
  const approvedOfferData = mergeWorkflowStep(
    expressProject.offerData,
    {
      ...expressProject.offerData.draft,
      draft: null,
      selectedOption: {
        main_offer: 'Kit Audit Konten',
        pricing_strategy: 'Rp 89000',
        promise: 'Konsisten upload setiap hari',
      },
    },
    true,
  );
  const approvedProject = normalizeProject({ ...expressProject, offerData: approvedOfferData });
  assert.equal(readOffer(approvedProject).mainOffers[0].suggestedType, 'workbook');
  assert.equal(readOffer(approvedProject).bonuses[0].suggestedType, 'prompt-pack');

  const backupRaw = JSON.stringify(await makeProjectBackup(approvedProject, 'dev-1'));
  const restoredFromBackup = (await parseProjectBackup(backupRaw))[0];
  assert.equal(readOffer(restoredFromBackup).mainOffers[0].suggestedType, 'workbook');
  assert.equal(readOffer(restoredFromBackup).bonuses[0].suggestedType, 'prompt-pack');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acs-cap-storage-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const storage = createProjectStorage(dir);
  const recordKey = `projects/${restoredFromBackup.id}`;
  await storage.write(null, JSON.stringify({ [recordKey]: restoredFromBackup }));
  const loadedRaw = await storage.read();
  const loadedProject = JSON.parse(loadedRaw)[recordKey];
  assert.equal(readOffer(loadedProject).mainOffers[0].suggestedType, 'workbook');
  assert.equal(readOffer(loadedProject).bonuses[0].suggestedType, 'prompt-pack');
});

test('12. Retry stability preserves itemId, packageId, fingerprint, offerRevisionId, and passes Wire V1.1 validation', async () => {
  const project = structuredClone(BASE_PROJECT);
  project.offerData.bonuses = [
    {
      id: 'b-1',
      name: 'Template Kalender Konten',
      description: 'Spreadsheet jadwal posting bulanan.',
      value: 35000,
      suggestedType: 'template-pack',
    },
  ];
  const first = await prepareProductionPlan(project, {});
  const retry = await prepareProductionPlan({ ...project, productionPlan: first.metadata }, {});

  assert.equal(retry.raw, first.raw);
  assert.equal(retry.envelope.payload.offerRevisionId, first.envelope.payload.offerRevisionId);
  assert.deepEqual(
    retry.envelope.payload.items.map((i) => i.itemId),
    first.envelope.payload.items.map((i) => i.itemId),
  );
  assert.deepEqual(
    retry.envelope.payload.packages.map((p) => p.packageId),
    first.envelope.payload.packages.map((p) => p.packageId),
  );
  assert.equal(validatePlan(retry.envelope.payload).offerRevisionId, first.envelope.payload.offerRevisionId);
});

test('13. Legacy classifier distinguishes product form from topic conservatively without AI calls', () => {
  // APF product form with potentially external topic words -> classified by product form
  assert.equal(isExternalProductText('Ebook Panduan Canva'), false);
  assert.equal(inferProductTypeFromText('Ebook Panduan Canva'), 'ebook');

  assert.equal(isExternalProductText('Checklist Audit Iklan'), false);
  assert.equal(inferProductTypeFromText('Checklist Audit Iklan'), 'checklist');

  assert.equal(isExternalProductText('Workbook Bisnis Fashion'), false);
  assert.equal(inferProductTypeFromText('Workbook Bisnis Fashion'), 'workbook');

  assert.equal(isExternalProductText('Template Konsultasi Klien'), false);
  assert.equal(inferProductTypeFromText('Template Konsultasi Klien'), 'template-pack');

  // True external deliverables remain excluded -> undefined
  assert.equal(isExternalProductText('Jasa konsultasi langsung'), true);
  assert.equal(inferProductTypeFromText('Jasa konsultasi langsung'), undefined);

  assert.equal(isExternalProductText('Kursus video'), true);
  assert.equal(inferProductTypeFromText('Kursus video'), undefined);

  // Ambiguous / vague item remains undefined
  assert.equal(isExternalProductText('Produk ambigu'), false);
  assert.equal(inferProductTypeFromText('Produk ambigu'), undefined);

  // External templates on non-APF platforms remain external
  assert.equal(isExternalProductText('100+ Template Canva Desain Feed'), true);
  assert.equal(inferProductTypeFromText('100+ Template Canva Desain Feed'), undefined);
});

test('14. Three-state selection (auto vs APF vs external) blocks fallback/legacy reclassification and persists across lifecycle', async (t) => {
  // Atomic editor patch helper enforces mutual exclusion between suggestedType and productionMode
  let editorRow = { id: 'm-1', name: 'Ebook Panduan Canva', description: 'Panduan desain untuk UMKM', price: 99000 };
  editorRow = applyProductTypePatch(editorRow, { suggestedType: 'ebook' });
  assert.equal(editorRow.suggestedType, 'ebook');
  assert.equal(editorRow.productionMode, undefined);

  editorRow = applyProductTypePatch(editorRow, { productionMode: 'external' });
  assert.equal(editorRow.productionMode, 'external');
  assert.equal(editorRow.suggestedType, undefined);

  // Even when title infers ebook AND legacy initialProductData.productFormat is ebook,
  // explicit productionMode: 'external' MUST NOT be reclassified by fallback or legacy productType.
  const externalOverrideProject = {
    ...structuredClone(BASE_PROJECT),
    initialProductData: {
      ...BASE_PROJECT.initialProductData,
      productFormat: 'ebook',
    },
    offerData: {
      selectedOption: {
        main_offer: 'Ebook Panduan Canva',
        pricing_strategy: 'IDR 99000',
        promise: 'Materi desain siap pakai',
      },
      mainOffers: [
        {
          id: 'main-ext',
          name: 'Ebook Panduan Canva',
          description: 'Produk eksternal yang disediakan mitra.',
          price: 99000,
          productionMode: 'external',
          suggestedType: 'ebook', // stale field must be stripped on read/prepare
        },
      ],
      bonuses: [
        {
          id: 'b-chk-auto',
          name: 'Checklist Audit Iklan',
          description: 'Daftar cek sebelum kampanye aktif.',
          value: 25000,
        },
      ],
    },
  };

  assert.equal(normalizeProductionMode(' EXTERNAL '), 'external');
  const readApproved = readOffer(externalOverrideProject, 'approved');
  assert.equal(readApproved.mainOffers[0].productionMode, 'external');
  assert.equal(readApproved.mainOffers[0].suggestedType, undefined);

  const prepared = await prepareProductionPlan(externalOverrideProject, {});
  const loaded = await readPlan(prepared.raw);
  const [mainItem, bonusItem] = loaded.envelope.payload.items;

  assert.equal(mainItem.title, 'Ebook Panduan Canva');
  assert.equal(mainItem.suggestedType, undefined);
  assert.equal(loaded.envelope.payload.provenance[`items.${mainItem.itemId}.suggestedType`], undefined);
  assert.equal('productionMode' in mainItem, false);
  assert.equal('external' in mainItem, false);
  assert.equal('productionMode' in loaded.envelope.payload.offerDetails.mainOffers[0], false);

  // Meanwhile bonus left on Otomatis still infers checklist via form-vs-topic classifier
  assert.equal(bonusItem.title, 'Checklist Audit Iklan');
  assert.equal(bonusItem.suggestedType, 'checklist');
  assert.equal(loaded.envelope.payload.provenance[`items.${bonusItem.itemId}.suggestedType`].status, 'fallback');

  // Switching main item back to Otomatis restores legacy/inferred classification
  const restoredAutoRow = applyProductTypePatch(readApproved.mainOffers[0], { productionMode: undefined, suggestedType: undefined });
  assert.equal(restoredAutoRow.productionMode, undefined);
  assert.equal(restoredAutoRow.suggestedType, undefined);
  const autoPlan = await prepareProductionPlan({
    ...externalOverrideProject,
    offerData: { ...externalOverrideProject.offerData, mainOffers: [restoredAutoRow], bonuses: [] },
  }, {});
  assert.equal(autoPlan.envelope.payload.items[0].suggestedType, 'ebook');

  // Persistence across Express -> Editor Draft -> Approved -> normalizeProject -> Backup -> Desktop Storage
  const expressExt = createExpressWorkflow(
    {
      title: 'Ebook Panduan Canva',
      topic: 'Desain',
      format: 'Ebook PDF',
      productionMode: 'external',
      suggestedType: 'ebook',
      targetMarket: 'UMKM',
      mainPromise: 'Desain cepat',
      priceRange: 'Rp 99000',
      audiencePainPoint: 'Sulit mendesain',
    },
    { bonuses: [{ id: 'eb-1', name: 'Bonus Eksternal', description: 'Layanan', productionMode: 'external', value: 50000 }] },
    '',
  );
  const expressExtProj = {
    ...expressExt,
    id: 'exp-ext-1',
    name: 'Express External',
    ecosystemProjectId: '12345678-1234-4234-8234-123456789abc',
    initialProductData: { ...expressExt.initialProductData, brandName: 'Brand Ext', audiencePainPoint: 'Sulit mendesain' },
  };
  assert.equal(readOffer(expressExtProj, 'express').mainOffers[0].productionMode, 'external');
  assert.equal(readOffer(expressExtProj, 'express').mainOffers[0].suggestedType, undefined);
  assert.equal(readOffer(expressExtProj, 'editor').mainOffers[0].productionMode, 'external');

  const expPlan = await prepareProductionPlan(expressExtProj, {}, 'express');
  assert.deepEqual(expPlan.envelope.payload.items.map((i) => i.suggestedType), [undefined, undefined]);

  const approvedExtData = mergeWorkflowStep(
    expressExtProj.offerData,
    {
      ...expressExtProj.offerData.draft,
      draft: null,
      selectedOption: {
        main_offer: 'Ebook Panduan Canva',
        pricing_strategy: 'Rp 99000',
        promise: 'Desain cepat',
      },
    },
    true,
  );
  const normalizedExt = normalizeProject({ ...expressExtProj, offerData: approvedExtData });
  assert.equal(readOffer(normalizedExt).mainOffers[0].productionMode, 'external');
  assert.equal(readOffer(normalizedExt).bonuses[0].productionMode, 'external');

  const backupRaw = JSON.stringify(await makeProjectBackup(normalizedExt, 'dev-1'));
  const backupRestored = (await parseProjectBackup(backupRaw))[0];
  assert.equal(readOffer(backupRestored).mainOffers[0].productionMode, 'external');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acs-ext-storage-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const storage = createProjectStorage(dir);
  const key = `projects/${backupRestored.id}`;
  await storage.write(null, JSON.stringify({ [key]: backupRestored }));
  const storedProject = JSON.parse(await storage.read())[key];
  assert.equal(readOffer(storedProject).mainOffers[0].productionMode, 'external');
  assert.equal(readOffer(storedProject).mainOffers[0].suggestedType, undefined);
});

test('15. Tiered shared assets distinguish auto vs explicit external mode in signature and merge validation', async () => {
  const sharedVagueBonus = {
    name: 'Bonus Spesial Akselerasi',
    description: 'Materi tambahan untuk peserta.',
    value: 50000,
  };
  const tierProject = {
    ...structuredClone(BASE_PROJECT),
    offerData: {
      structureType: 'tiered',
      selectedOption: BASE_PROJECT.offerData.selectedOption,
      mainOffers: BASE_PROJECT.offerData.mainOffers,
      tierPackages: [
        {
          id: 't-1',
          name: 'Starter',
          features: ['Akses modul'],
          bonuses: [{ id: 'tb-auto', ...sharedVagueBonus }],
          finalPrice: 99000,
          isRecommended: true,
        },
        {
          id: 't-2',
          name: 'Pro',
          features: ['Akses modul lengkap'],
          bonuses: [{ id: 'tb-ext', ...sharedVagueBonus, productionMode: 'external' }],
          finalPrice: 179000,
          isRecommended: false,
        },
      ],
    },
  };

  const mixedModel = productionPlanSource(tierProject);
  const [t1, t2] = mixedModel.packages;
  assert.equal(t1.bonuses[0].suggestedType, undefined);
  assert.equal(t1.bonuses[0].external, undefined);
  assert.equal(t2.bonuses[0].suggestedType, undefined);
  assert.equal(t2.bonuses[0].external, true);

  // Sharing auto bonus with external bonus MUST be blocked even when both have suggestedType undefined
  await assert.rejects(
    prepareProductionPlan(tierProject, {
      [t1.key]: { signature: t1.signature, main: [mixedModel.main[0].key], share: {} },
      [t2.key]: {
        signature: t2.signature,
        main: [mixedModel.main[0].key],
        share: { [t2.bonuses[0].key]: t1.bonuses[0].key },
      },
    }),
    /format produk yang sama/,
  );

  // Flipping t1 bonus to external changes signature and allows sharing two matching external items
  const bothExternal = structuredClone(tierProject);
  bothExternal.offerData.tierPackages[0].bonuses[0].productionMode = 'external';
  const bothModel = productionPlanSource(bothExternal);
  const [e1, e2] = bothModel.packages;
  assert.notEqual(e1.signature, t1.signature);

  const sharedExtPlan = await prepareProductionPlan(bothExternal, {
    [e1.key]: { signature: e1.signature, main: [bothModel.main[0].key], share: {} },
    [e2.key]: {
      signature: e2.signature,
      main: [bothModel.main[0].key],
      share: { [e2.bonuses[0].key]: e1.bonuses[0].key },
    },
  });
  assert.equal(sharedExtPlan.envelope.payload.items.length, 2);
  const sharedExtBonus = sharedExtPlan.envelope.payload.items.find((i) => i.title === sharedVagueBonus.name);
  assert.equal(sharedExtBonus.suggestedType, undefined);
});

