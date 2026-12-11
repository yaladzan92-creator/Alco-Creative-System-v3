const { test } = require('node:test');
const assert = require('node:assert/strict');
require('tsx/cjs');
const { OfferIdentityConflict, prepareProductionPlan, productionPlanSource, recoverProductionItemIds } = require('../src/lib/productionPlan.ts');
const { readPlan, validatePlan } = require('../src/lib/productionWire.ts');
const { readReport, wrap } = require('../src/lib/productionWire.ts');
const { acceptProductionReport, reportFingerprint, reportIsCurrent, hasProductionReceipt, productionAdsOfferContext } = require('../src/lib/productionReport.ts');
const { exportOfferHandoff } = require('../src/lib/forgeHandoff.ts');
const { createExpressWorkflow, readOffer } = require('../src/lib/workflowData.ts');

const source = {
  id: 'acs-local', name: 'Fixture', productStatus: 'no_product', ecosystemProjectId: '12345678-1234-4234-8234-123456789abc',
  initialProductData: { brandName: 'Brand', productName: 'Panduan', productFormat: 'ebook', productTopic: 'Edukasi',
    targetMarket: 'Guru', audiencePainPoint: 'Waktu' },
  offerData: { selectedOption: { main_offer: 'Paket', pricing_strategy: 'IDR 79000', promise: 'Lebih siap' },
    mainOffers: [{ id: 'main-a', name: 'Panduan', description: 'Materi', price: 49000 },
      { id: 'main-b', name: 'Workbook', description: 'Latihan', price: 30000 }] },
};
const bonus = { name: 'Checklist', description: 'Daftar cek', value: 15000 };
const ebookSummary = 'Panduan ini memuat langkah menyiapkan materi pembelajaran dan latihan yang dapat digunakan oleh guru.';
const ebookPreparation = 'Tentukan satu tujuan pembelajaran yang dapat diamati. Pilih contoh yang dekat dengan pengalaman siswa, lalu siapkan pertanyaan pemantik untuk memeriksa pemahaman awal sebelum membagikan lembar latihan.';
const ebookPractice = 'Minta siswa mengerjakan satu contoh secara mandiri. Tinjau jawaban bersama, catat kesalahan yang paling sering muncul, dan gunakan catatan itu untuk merancang latihan berikutnya.';
const ebookContent = ['# Panduan', '## Ringkasan', ebookSummary, '## Persiapan materi', ebookPreparation,
  '### Latihan evaluasi', ebookPractice, '```md', '## Judul contoh dalam kode', '```'].join('\n\n');
const tiered = {
  ...source, offerData: { ...source.offerData, structureType: 'tiered', tierPackages: [
    { id: 'tier-a', name: 'Starter', features: ['Akses dasar'], bonuses: [{ id: 'bonus-a', ...bonus }], finalPrice: 79000, isRecommended: true },
    { id: 'tier-b', name: 'Pro', features: ['Akses pro'], bonuses: [{ id: 'bonus-b', ...bonus }], finalPrice: 119000 },
  ] },
};

test('A.2 single offer maps multiple main items and retries the exact wire transaction', async () => {
  const first = await prepareProductionPlan(source, {});
  const loaded = await readPlan(first.raw);
  assert.equal(loaded.envelope.version, '1.1.0');
  const [firstItem, secondItem] = loaded.envelope.payload.items;
  assert.equal(firstItem.suggestedType, undefined);
  assert.equal(secondItem.suggestedType, 'workbook');
  assert.equal(loaded.envelope.payload.provenance[`items.${secondItem.itemId}.suggestedType`].status, 'fallback');
  assert.equal(loaded.envelope.payload.packages[0].priceText, 'IDR 79000');
  const retried = await prepareProductionPlan({ ...source, productionPlan: first.metadata }, {});
  assert.equal(retried.raw, first.raw);
  assert.throws(() => validatePlan({ ...loaded.envelope.payload, offerDetails: { ...loaded.envelope.payload.offerDetails, extra: true } }), /Schema/);
});

test('A.2 requires review per tier and only shares explicit bonus mapping, preserving numeric tier price', async () => {
  const model = productionPlanSource(tiered);
  const [starter, pro] = model.packages;
  await assert.rejects(prepareProductionPlan(tiered, {}), /Review pemetaan/);
  const decisions = {
    [starter.key]: { signature: starter.signature, main: [model.main[0].key], share: {} },
    [pro.key]: { signature: pro.signature, main: model.main.map(item => item.key), share: {} },
  };
  const separate = await prepareProductionPlan(tiered, decisions);
  assert.equal(separate.envelope.payload.items.length, 4);
  decisions[pro.key].share[pro.bonuses[0].key] = starter.bonuses[0].key;
  const shared = await prepareProductionPlan({ ...tiered, productionPlan: separate.metadata }, decisions);
  const { packages, offerDetails, items, offerRevisionId } = shared.envelope.payload;
  assert.equal(items.length, 3);
  assert.equal(packages[0].placements.at(-1).itemId, packages[1].placements.at(-1).itemId);
  assert.equal(packages[1].priceText, undefined);
  assert.equal(offerDetails.tierPackages[1].finalPrice, 119000);
  assert.notEqual(offerRevisionId, separate.envelope.payload.offerRevisionId);
  const edited = structuredClone(tiered);
  edited.offerData.tierPackages[1].bonuses[0].description = 'Deskripsi baru';
  await assert.rejects(prepareProductionPlan({ ...edited, productionPlan: shared.metadata }, decisions), /Review pemetaan/);
});

test('A.3 accepts exact plan, resumes one reserved Product, and preserves the old revision',
  { skip: !process.env.ALCO_APF_FIXTURE }, async t => {
    const path = require('node:path');
    const fs = require('node:fs/promises');
    const os = require('node:os');
    const apf = leaf => require(path.join(process.env.ALCO_APF_FIXTURE, leaf));
    const work = apf('src/lib/productionWorkspace.ts');
    const { createDatabase, APP_ID } = apf('electron/forgeDatabase.cjs');
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'apf-workspace-test-'));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const prepared = await prepareProductionPlan(source, {});
    const preview = await work.previewPlan(prepared.raw);
    const [first, second] = preview.envelope.payload.items;
    const decisions = {
      [first.itemId]: { fulfillment: 'produce_apf', productType: 'ebook' },
      [second.itemId]: { fulfillment: 'external', externalNote: 'Akses sudah diverifikasi.' },
    };
    let project = work.acceptPlan(preview, [], [], decisions);
    assert.equal(work.acceptPlan(preview, [project], [], {}).id, project.id);
    const revision = project.productionWorkspace.active;
    project = work.updateWorkItem(project, revision, first.itemId, work.startProduction);
    await createDatabase(root).save({ appId: APP_ID, schemaVersion: 1, projects: [project], products: [] });
    let stored = await createDatabase(root).load(async () => []);
    const item = stored.projects[0].productionWorkspace.revisions[revision].items[first.itemId];
    assert.equal(work.startProduction(item).reservedProductId, item.reservedProductId);
    const product = { id: item.reservedProductId, projectId: project.id, title: 'Panduan', type: 'ebook', content: ebookContent };
    await assert.rejects(work.confirmResult(stored.projects[0], item, [{ ...product, content: 'Hasil aktual' }]),
      /Konten produk tidak memuat teks materi yang memadai/);
    await createDatabase(root).save({ ...stored, products: [product] });
    stored = await createDatabase(root).load(async () => []);
    const ready = await work.confirmResult(stored.projects[0], item, stored.products);
    project = work.updateWorkItem(stored.projects[0], revision, first.itemId, () => ready);
    assert.equal(ready.status, 'ready');
    const external = await work.confirmResult(project, project.productionWorkspace.revisions[revision].items[second.itemId], stored.products);
    project = work.updateWorkItem(project, revision, second.itemId, () => external);
    const priceOnly = structuredClone(source);
    priceOnly.offerData.mainOffers[0].price += 1000;
    priceOnly.offerData.selectedOption.pricing_strategy = 'IDR 80000';
    const pricePlan = await prepareProductionPlan({ ...priceOnly, productionPlan: prepared.metadata }, {});
    const pricePreview = await work.previewPlan(pricePlan.raw);
    const repriced = work.acceptPlan(pricePreview, [project], stored.products, decisions);
    await createDatabase(root).save({ ...stored, projects: [repriced] });
    stored = await createDatabase(root).load(async () => []);
    const resumed = stored.projects[0];
    assert.notEqual(resumed.productionWorkspace.active, revision);
    assert.deepEqual(resumed.productionWorkspace.revisions[resumed.productionWorkspace.active].items, {
      [first.itemId]: ready, [second.itemId]: external,
    });
    assert.deepEqual(stored.products, [product]);
    const changed = structuredClone(priceOnly);
    changed.offerData.mainOffers[0].description = 'Brief baru';
    const revised = await prepareProductionPlan({ ...changed, productionPlan: pricePlan.metadata }, {});
    const revisionPreview = await work.previewPlan(revised.raw);
    const retained = work.acceptPlan(revisionPreview, [resumed], stored.products, decisions);
    const retainedItems = retained.productionWorkspace.revisions[retained.productionWorkspace.active].items;
    assert.deepEqual(retainedItems[first.itemId], { ...ready, status: 'needs_review' });
    assert.deepEqual(retainedItems[second.itemId], external);
    const replacement = work.startReplacement(retainedItems[first.itemId]);
    assert.notEqual(replacement.reservedProductId, product.id);
    assert.equal(replacement.productId, undefined);
    assert.equal(retained.productionWorkspace.revisions[revision].items[first.itemId].productId, product.id);
    const next = work.acceptPlan(revisionPreview, [project], stored.products, {
      ...decisions, [first.itemId]: { fulfillment: 'existing_apf', productId: product.id, productType: 'ebook' },
    });
    assert.equal(next.id, project.id);
    assert.equal(next.productionWorkspace.revisions[revision].items[first.itemId].productId, product.id);
    assert.equal(next.productionWorkspace.revisions[next.productionWorkspace.active].items[first.itemId].status, 'needs_review');
    assert.throws(() => work.matchPlan(preview, [next]), /historis/);
});

test('A.4 actual APF export and ACS receiver gate packages, bind snapshot, and handle retries and revisions',
  { skip: !process.env.ALCO_APF_FIXTURE }, async () => {
    const path = require('node:path');
    const apf = leaf => require(path.join(process.env.ALCO_APF_FIXTURE, leaf));
    const work = apf('src/lib/productionWorkspace.ts');
    const { prepareReport } = apf('src/lib/productionReport.ts');
    const prepared = await prepareProductionPlan(source, {});
    const project = { ...source, productionPlan: prepared.metadata };
    const preview = await work.previewPlan(prepared.raw);
    const [first, second] = preview.envelope.payload.items;
    const existing = { id: 'prod-1', projectId: 'old-library', title: 'Panduan', type: 'ebook',
      content: ebookContent };
    let workspace = work.acceptPlan(preview, [], [existing], {
      [first.itemId]: { fulfillment: 'existing_apf', productId: existing.id, productType: 'ebook' },
      [second.itemId]: { fulfillment: 'external', externalNote: 'Pemenuhan dikonfirmasi.' },
    });
    const id = workspace.productionWorkspace.active;
    const packages = preview.envelope.payload.packages.map(pkg => pkg.packageId);
    await assert.rejects(prepareReport(workspace, [existing], packages), /belum siap/);
    const shortEbook = { ...existing, content: ['# Panduan', '## Ringkasan', ebookSummary,
      '## Persiapan materi', '### Latihan evaluasi'].join('\n\n') };
    await assert.rejects(work.confirmResult(workspace, workspace.productionWorkspace.revisions[id].items[first.itemId], [shortEbook]),
      /Isi bacaan Ebook Premium masih terlalu singkat/);
    for (const item of [first, second]) {
      const confirmed = await work.confirmResult(workspace, workspace.productionWorkspace.revisions[id].items[item.itemId], [existing]);
      workspace = work.updateWorkItem(workspace, id, item.itemId, () => confirmed);
    }
    const report = await prepareReport(workspace, [existing], packages);
    assert.equal((await prepareReport(report.project, [existing], packages)).raw, report.raw);
    const received = await readReport(report.raw);
    const result = received.envelope.payload.results.find(row => row.itemId === first.itemId);
    assert.equal(result.productSummary, ebookSummary);
    assert.equal(result.scope, 'Persiapan materi · Latihan evaluasi');
    const external = received.envelope.payload.results.find(row => row.itemId === second.itemId);
    assert.equal(external.productSummary, undefined);
    assert.equal(external.scope, undefined);
    assert.equal(await reportIsCurrent(project, received), true);
    const hash = await reportFingerprint(received);
    const saved = acceptProductionReport(project, received, hash, '2026-12-10T00:00:00Z', false, true);
    assert.equal(hasProductionReceipt(saved, received, true), true);
    assert.equal(productionAdsOfferContext(saved).production.packages[0].items.length, 2);
    assert.deepEqual(saved.offerData, source.offerData);
    assert.equal(acceptProductionReport(saved, received, hash, '2026-12-10T00:01:00Z'), saved);
    assert.throws(() => acceptProductionReport({ ...project, id: 'same-name-other-id' }, received, hash, 'ok'), /binding/);
    const changedSource = structuredClone(saved);
    changedSource.offerData.selectedOption.promise = 'Revisi strategi';
    assert.equal(await reportIsCurrent(changedSource, received), false);
    assert.equal(productionAdsOfferContext(changedSource).production.status, 'not_confirmed_for_current_offer');
    const revisedSummary = 'Panduan ini menambahkan penilaian berpasangan agar siswa dapat memberi umpan balik sebelum guru meninjau hasil latihan.';
    const changedProduct = { ...existing, content: ebookContent.replace(ebookSummary, revisedSummary)
      .replace('### Latihan evaluasi', '### Penilaian berpasangan') };
    await assert.rejects(prepareReport(report.project, [changedProduct], packages), /belum siap/);
    const changedResult = await work.confirmResult(report.project, report.project.productionWorkspace.revisions[id].items[first.itemId], [changedProduct]);
    const changedWorkspace = work.updateWorkItem(report.project, id, first.itemId, () => changedResult);
    const revised = await readReport((await prepareReport(changedWorkspace, [changedProduct], packages)).raw);
    const revisedItem = revised.envelope.payload.results.find(row => row.itemId === first.itemId);
    assert.equal(revisedItem.productSummary, revisedSummary);
    assert.equal(revisedItem.scope, result.scope.replace('Latihan evaluasi', 'Penilaian berpasangan'));
    const accepted = acceptProductionReport(saved, revised, await reportFingerprint(revised), '2026-12-10T00:02:00Z', false, true);
    assert.notEqual(revised.envelope.payload.results[0].resultRevisionId, received.envelope.payload.results[0].resultRevisionId);
    assert.equal(Object.values(accepted.productionReports)[0].latest.confirmedAt, '2026-12-10T00:02:00Z');
    assert.equal(hasProductionReceipt(accepted, received, true), false);
    const tampered = await readReport(await wrap({ ...revised.envelope, correlationId: crypto.randomUUID() }));
    assert.throws(() => acceptProductionReport(saved, tampered, hash, 'ok'), /correlation/);
  });

test('A.4 shared bonus counts once and readiness is scoped to selected tier; optional funnel items do not block',
  { skip: !process.env.ALCO_APF_FIXTURE }, async () => {
    const path = require('node:path');
    const apf = leaf => require(path.join(process.env.ALCO_APF_FIXTURE, leaf));
    const work = apf('src/lib/productionWorkspace.ts');
    const { prepareReport } = apf('src/lib/productionReport.ts');
    const model = productionPlanSource(tiered);
    const [starter, pro] = model.packages;
    const plan = await prepareProductionPlan(tiered, {
      [starter.key]: { signature: starter.signature, main: [model.main[0].key], share: {} },
      [pro.key]: { signature: pro.signature, main: model.main.map(item => item.key), share: {
        [pro.bonuses[0].key]: starter.bonuses[0].key,
      } },
    });
    const choices = items => Object.fromEntries(items.map(item => [
      item.itemId, { fulfillment: 'external', externalNote: 'Aset tersedia dan diperiksa.' },
    ]));
    const confirm = async (workspace, itemId) => {
      const revision = workspace.productionWorkspace.active;
      const item = workspace.productionWorkspace.revisions[revision].items[itemId];
      const ready = await work.confirmResult(workspace, item, []);
      return work.updateWorkItem(workspace, revision, itemId, () => ready);
    };
    const preview = await work.previewPlan(plan.raw);
    const [first, second] = preview.envelope.payload.packages;
    let workspace = work.acceptPlan(preview, [], [], choices(preview.envelope.payload.items));
    workspace = await confirm(workspace, first.placements[0].itemId);
    await assert.rejects(prepareReport(workspace, [], [first.packageId]), /belum siap/);
    const shared = first.placements.find(p => p.role === 'bonus').itemId;
    workspace = await confirm(workspace, shared);
    const selected = await readReport((await prepareReport(workspace, [], [first.packageId])).raw);
    assert.equal(selected.envelope.payload.results.filter(item => item.itemId === shared).length, 1);
    assert.equal(selected.envelope.payload.results.filter(item => item.status === 'pending').length, 1);
    await assert.rejects(prepareReport(workspace, [], [first.packageId, second.packageId]), /belum siap/);
    const funnel = { ...source, offerData: { ...source.offerData, structureType: 'upsell',
      orderBump: { id: 'bump-a', name: 'Bump', description: 'Tambahan', price: 12000 },
      upsells: [{ id: 'up-a', name: 'Upsell', description: 'Tambahan', normalPrice: 20000, upsellPrice: 12000 }],
    } };
    const funnelPreview = await work.previewPlan((await prepareProductionPlan(funnel, {})).raw);
    const [pkg] = funnelPreview.envelope.payload.packages;
    workspace = work.acceptPlan(funnelPreview, [], [], choices(funnelPreview.envelope.payload.items));
    for (const item of pkg.placements.filter(p => p.required)) workspace = await confirm(workspace, item.itemId);
    const report = await readReport((await prepareReport(workspace, [], [pkg.packageId])).raw);
    assert.equal(report.envelope.payload.results.filter(i => i.status === 'pending').length, 2);
  });

test('A.5 routes V1 and V1.1 through one importer while keeping strict version and schema checks',
  { skip: !process.env.ALCO_APF_FIXTURE }, async () => {
    const path = require('node:path');
    const apf = leaf => require(path.join(process.env.ALCO_APF_FIXTURE, leaf));
    const { readImportJson } = apf('src/lib/jsonImport.ts');
    const { acceptPlan } = apf('src/lib/productionWorkspace.ts');
    const offer = structuredClone(tiered);
    offer.offerData.tierPackages[1].bonuses.push({ id: 'bonus-c', name: 'Template Pro', description: 'Template aktual', value: 22000 });
    const legacy = await exportOfferHandoff(offer);
    assert.equal((await readImportJson(legacy)).kind, 'offer');
    const model = productionPlanSource(offer);
    const [starter, pro] = model.packages;
    const prepared = await prepareProductionPlan(offer, {
      [starter.key]: { signature: starter.signature, main: [model.main[0].key], share: {} },
      [pro.key]: { signature: pro.signature, main: model.main.map(item => item.key), share: {
        [pro.bonuses[0].key]: starter.bonuses[0].key,
      } },
    });
    const routed = await readImportJson(prepared.raw);
    assert.equal(routed.kind, 'plan');
    const { items, packages } = routed.preview.envelope.payload;
    assert.equal(items.filter(item => item.title === 'Checklist').length, 1);
    assert.equal(packages[0].placements.find(item => item.role === 'bonus').itemId,
      packages[1].placements.find(item => item.role === 'bonus').itemId);
    const accepted = acceptPlan(routed.preview, [], [], Object.fromEntries(items.map(item =>
      [item.itemId, { fulfillment: 'external', externalNote: 'Diverifikasi.' }])));
    assert.deepEqual(accepted.brandIntelligence.offer_blueprint.bonuses, ['Checklist', 'Template Pro']);
    assert.equal((await readImportJson('{"brand_name":"Fixture BI"}')).kind, 'local');
    await assert.rejects(readImportJson('{oops'), /Sintaks JSON/);
    await assert.rejects(readImportJson('{"envelope":null}'), /objek envelope/);
    await assert.rejects(readImportJson(JSON.stringify({ envelope: { type: 'alco.forge-to-creative' } })), /ditujukan untuk ACS/);
    await assert.rejects(readImportJson(JSON.stringify({ envelope: { ...prepared.envelope, version: '2.0.0' } })), /Versi handoff tidak didukung/);
    await assert.rejects(readImportJson(JSON.stringify({ envelope: prepared.envelope, checksum: '0'.repeat(64) })), /Checksum/);
    const invalid = await wrap({ ...prepared.envelope, payload: { ...prepared.envelope.payload, items: [] } });
    await assert.rejects(readImportJson(invalid), /Schema|item/i);
  });

test('A.5 confirmed Express exports all generated bonuses with persistent plan item IDs', async () => {
  const express = createExpressWorkflow({
    title: 'Toolkit', topic: 'Edukasi', format: 'ebook', targetMarket: 'Guru', audiencePainPoint: 'Waktu',
    mainPromise: 'Lebih siap', priceRange: 'Rp 79000',
  }, { bonuses: ['Daftar cek', { name: 'Contoh', description: 'Lampiran', value: 10000 }] }, '');
  const project = { ...source, ...express,
    initialProductData: { ...express.initialProductData, brandName: 'Brand', audiencePainPoint: 'Waktu' } };
  const first = await prepareProductionPlan(project, {}, 'express');
  const plan = first.envelope.payload;
  assert.equal(plan.offerMode, 'express_confirmed');
  assert.deepEqual(plan.items.map(item => item.title), ['Toolkit', 'Daftar cek', 'Contoh']);
  assert.equal(new Set(plan.offerDetails.bonuses.map(item => item.id)).size, 2);
  assert.equal((await prepareProductionPlan({ ...project, productionPlan: first.metadata }, {}, 'express')).raw, first.raw);
});

test('A.5 recovers three legacy bonus IDs while preserving offer content, approval and retry identity', async () => {
  const project = structuredClone(source);
  project.offerData.selectedOption.bonuses = [
    'Checklist',
    { name: 'Template', description: 'Template asli', value: 12500, note: 'Metadata owner' },
    { id: 'bonus-345329934552', name: 'Workbook', description: 'Latihan asli', value: 45000 },
  ];
  project.offerData.draft = { bonuses: [{ id: 'bonus-0', name: 'Draft terpisah' }] };
  const before = structuredClone(project);
  const recovered = recoverProductionItemIds(project);
  const content = offer => offer.bonuses.map(({ id, ...bonus }) => bonus);
  assert.deepEqual(content(readOffer(recovered)), content(readOffer(project)));
  assert.deepEqual(recovered.offerData.selectedOption, project.offerData.selectedOption);
  assert.deepEqual(recovered.offerData.draft, project.offerData.draft);
  assert.deepEqual(project, before);
  assert.equal(recovered.offerData.bonuses[2].id, 'bonus-345329934552');
  assert.notEqual(recovered.offerData.bonuses[0].id, 'bonus-0');
  assert.equal(new Set(recovered.offerData.bonuses.map(item => item.id)).size, 3);
  const first = await prepareProductionPlan(recovered, {});
  assert.equal(first.envelope.payload.packages[0].placements.filter(item => item.role === 'bonus').length, 3);
  const fromDisk = JSON.parse(JSON.stringify({ ...recovered, productionPlan: first.metadata }));
  assert.equal(recoverProductionItemIds(fromDisk), fromDisk);
  assert.equal((await prepareProductionPlan(fromDisk, {})).raw, first.raw);
});

test('A.5 preserves a proven historical item mapping and holds ambiguous or conflicting mappings', async () => {
  const project = structuredClone(source);
  project.offerData.bonuses = [{ id: 'known-bonus', name: 'Template', description: 'Isi', value: 10000 }];
  const first = await prepareProductionPlan(project, {});
  const oldKey = JSON.stringify(['', 'bonus', 'ai-bonus-0']);
  const wireId = first.metadata.itemIds[JSON.stringify(['', 'bonus', 'known-bonus'])];
  project.productionPlan = { ...first.metadata, itemIds: { ...first.metadata.itemIds, [oldKey]: wireId } };
  project.offerData.bonuses[0].id = 'ai-bonus-0';
  const recovered = recoverProductionItemIds(project);
  const next = await prepareProductionPlan(recovered, {});
  assert.equal(next.envelope.payload.items.find(item => item.title === 'Template').itemId, wireId);
  assert.deepEqual(recovered.productionPlan.revisions, first.metadata.revisions);
  assert.equal(recovered.productionPlan.itemIds[oldKey], wireId);
  const mismatch = structuredClone(project);
  mismatch.offerData.bonuses[0].description = 'Berbeda dari revisi tersimpan';
  assert.throws(() => recoverProductionItemIds(mismatch), error => error instanceof OfferIdentityConflict &&
    error.items.includes('Template (Paket)'));
  const ambiguous = structuredClone(tiered);
  ambiguous.offerData.tierPackages[0].bonuses = ['Checklist', { name: 'Checklist', id: 'stable-id' }];
  const copy = structuredClone(ambiguous);
  assert.throws(() => recoverProductionItemIds(ambiguous), error => error instanceof OfferIdentityConflict &&
    error.items.includes('Checklist (Starter)'));
  assert.deepEqual(ambiguous, copy);
  ambiguous.offerData.tierPackages[0].bonuses[1].name = 'Checklist lanjutan';
  const repaired = recoverProductionItemIds(ambiguous);
  assert.equal(repaired.offerData.tierPackages[0].bonuses[1].id, 'stable-id');
  assert.equal(repaired.offerData.tierPackages[0].bonuses[0].name, 'Checklist');
  assert.equal(repaired.offerData.tierPackages[1], ambiguous.offerData.tierPackages[1]);
});
