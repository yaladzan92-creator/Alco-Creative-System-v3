const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const vm = require('node:vm');
const ts = require('typescript');
const { createProjectStorage } = require('../electron/projectStorage.cjs');

function memoryStorage(entries = []) {
  const values = new Map(entries);
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

async function renderer(localStorage, sessionStorage, acsStorage) {
  const input = await fs.readFile(path.join(__dirname, '../src/lib/firebase.ts'), 'utf8');
  const { outputText } = ts.transpileModule(input, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  const errors = [];
  vm.runInNewContext(outputText, {
    exports, localStorage, sessionStorage, window: { acsStorage }, crypto: webcrypto,
    require: name => name === './forgeHandoff' ? require('../src/lib/forgeHandoff.ts') : ({ toast: { error: (...args) => errors.push(args) } }),
  });
  return { api: exports, errors };
}

const dbKey = 'alco_local_db';
const legacy = JSON.stringify({ 'projects/legacy': { name: 'Lama', image: 'data:image/png;base64,AAAA' } });

test('renderer migration is idempotent, keeps browser source and reopens with another origin', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'acs-renderer-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const local = memoryStorage([[dbKey, legacy]]);
  const { api } = await renderer(local, memoryStorage(), createProjectStorage(dir));
  const ref = api.doc(api.db, 'projects', 'legacy');
  assert.equal((await api.getDoc(ref)).data().image, 'data:image/png;base64,AAAA');
  await Promise.all([api.updateDoc(ref, { a: true }), api.updateDoc(ref, { b: true })]);
  const reopened = (await renderer(memoryStorage(), memoryStorage(), createProjectStorage(dir))).api;
  const record = (await reopened.getDoc(ref)).data();
  assert.equal(record.a, true);
  assert.equal(record.b, true);
  assert.equal(local.getItem(dbKey), legacy);
});

test('web quota rejects import and keeps active content intact', async () => {
  const local = memoryStorage([[dbKey, legacy]]);
  const write = local.setItem;
  local.setItem = (key, value) => {
    if (key === dbKey) throw new Error('Quota exceeded');
    write(key, value);
  };
  const { api, errors } = await renderer(local, memoryStorage());
  await assert.rejects(api.restoreProjectCopies([{ name: 'Impor' }]), /Quota exceeded/);
  assert.equal(local.getItem(dbKey), legacy);
  assert.equal(local.getItem('alco_local_db_before_restore'), legacy);
  assert.equal(errors.length, 1);
});

test('web restores copies as a single write and preserves legacy media', async () => {
  const local = memoryStorage([[dbKey, legacy]]);
  const { api } = await renderer(local, memoryStorage());
  await api.restoreProjectCopies([{ name: 'Satu' }, { name: 'Dua' }]);
  const projects = JSON.parse(local.getItem(dbKey));
  assert.equal(Object.keys(projects).length, 3);
  assert.equal(projects['projects/legacy'].image, 'data:image/png;base64,AAAA');
  assert.equal(local.getItem('alco_local_db_before_restore'), legacy);
});

test('portable backup verifies checksum and version while accepting legacy JSON', async () => {
  const input = await fs.readFile(path.join(__dirname, '../src/lib/projectBackup.ts'), 'utf8');
  const { outputText } = ts.transpileModule(input, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, crypto: webcrypto, TextEncoder });
  const project = { name: 'Lama', image: 'data:image/png;base64,AAAA',
    ecosystemProjectId: '12345678-1234-4234-8234-123456789abc', projectOutputBinding: 'Lama' };
  const backup = await exports.makeProjectBackup(project, 'pseudonymous-device');
  for (const candidate of [project, [project], backup]) {
    const restored = await exports.parseProjectBackup(JSON.stringify(candidate));
    assert.equal(JSON.stringify(restored), JSON.stringify([project]));
  }
  await assert.rejects(exports.parseProjectBackup(JSON.stringify({ ...backup, name: 'Changed' })), /Checksum/);
  backup._acsBackup.backupFormatVersion++;
  await assert.rejects(exports.parseProjectBackup(JSON.stringify(backup)), /Versi/);
  await assert.rejects(exports.parseProjectBackup('broken'));
  assert.equal((await exports.parseProjectBackup('{"name":"Legacy"}'))[0].ecosystemProjectId, undefined);
});

test('ACS independent copies get a fresh UUID while restores preserve existing identity and binding', async () => {
  const { api } = await renderer(memoryStorage(), memoryStorage());
  const original = { name: 'Sama', ecosystemProjectId: '12345678-1234-4234-8234-123456789abc', projectOutputBinding: 'Sama' };
  await api.restoreProjectCopies([original]);
  const independent = await api.addDoc(api.collection(api.db, 'projects'), original);
  const rows = (await api.getDocs(api.collection(api.db, 'projects'))).docs;
  const restoredRow = rows.find(row => row.data().ecosystemProjectId === original.ecosystemProjectId);
  assert.ok(restoredRow);
  assert.notEqual(restoredRow.id, independent.id);
  const restored = restoredRow.data();
  assert.equal(restored.ecosystemProjectId, original.ecosystemProjectId);
  assert.equal(restored.projectOutputBinding, original.projectOutputBinding);
  const copy = (await api.getDoc(api.doc(api.db, 'projects', independent.id))).data();
  assert.match(copy.ecosystemProjectId, /^[0-9a-f-]{36}$/);
  assert.notEqual(copy.ecosystemProjectId, original.ecosystemProjectId);
  assert.equal(copy.projectOutputBinding, undefined);
});

test('APF completion saves a separate result, survives reopening and rejects a missing target', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'acs-forge-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const core = require('../src/lib/forgeHandoff.ts');
  const api = (await renderer(memoryStorage(), memoryStorage(), createProjectStorage(dir))).api;
  const ref = api.doc(api.db, 'projects', 'ACS:01');
  const active = { name: 'Proyek', productStatus: 'no_product', offerData: { selectedOption: { pricing_strategy: 'IDR 79000' } },
    angleData: { index: 1 }, campaign: { id: 'campaign' } };
  await api.setDoc(ref, active);
  const envelope = { type: 'alco.forge-to-creative', version: '1.0.0',
    handoffId: '11111111-1111-4111-8111-111111111111', sourceApp: 'ai.alco.productforge',
    targetApp: 'com.alco.creative.system', createdAt: '2026-12-08T11:00:00Z',
    payload: { targetProject: { id: 'ACS:01' }, sourceProject: { id: 'APF:01' },
      product: { id: 'product', title: 'Panduan', type: 'sop' },
      readiness: { content: true, cover: false, audioPreview: false, marketingKit: false },
      offerSnapshot: { priceText: 'IDR 99000' } } };
  const checksum = require('node:crypto').createHash('sha256').update(JSON.stringify(envelope)).digest('hex');
  const completion = await core.readForgeCompletion(JSON.stringify({ envelope, checksum }));
  const conflicts = core.compareForgeOffer(active, completion);
  assert.deepEqual(conflicts, [{ field: 'priceText', current: 'IDR 79000', proposed: 'IDR 99000' }]);
  await assert.rejects(api.saveForgeResult('missing', completion, undefined, []), /tidak tersedia/);
  await assert.rejects(api.saveForgeResult('ACS:01', completion, undefined, []), /Strategi berubah/);
  await api.saveForgeResult('ACS:01', completion, undefined, conflicts);
  const reopened = (await renderer(memoryStorage(), memoryStorage(), createProjectStorage(dir))).api;
  await reopened.saveForgeResult('ACS:01', completion, undefined, conflicts);
  const saved = JSON.parse(JSON.stringify((await reopened.getDoc(ref)).data()));
  const { productionHandoffs, ...preserved } = saved;
  assert.deepEqual(preserved, active);
  assert.equal(Object.keys(productionHandoffs).length, 1);
  assert.equal(productionHandoffs[completion.key].receipts[completion.handoffId], checksum);
  assert.equal(core.getForgeReadiness(saved).completed, false);
  await reopened.saveForgeResult('ACS:01', completion, undefined, conflicts, true);
  const restarted = (await renderer(memoryStorage(), memoryStorage(), createProjectStorage(dir))).api;
  const confirmed = (await restarted.getDoc(ref)).data();
  assert.equal(confirmed.productStatus, 'no_product');
  assert.equal(core.getForgeReadiness(confirmed).completed, true);
  assert.equal(Object.keys(confirmed.productionHandoffs).length, 1);
});

test('historical APF completion URL yields only preview data', async () => {
  const { readForgeCompletion, readLegacyForgeCompletion } = require('../src/lib/forgeHandoff.ts');
  // Mirrors the sender in APF c2f4f0d, including UTF-8 before Base64.
  const payload = {
    blueprint_type: 'product_forge_completion_handoff', schema_version: '1.0.0',
    source_app: 'alco-product-forge', source_creative_project_id: 'ACS:01',
    completed_at: '2026-12-08T11:00:00.000Z',
    product: { id: 'P:01', title: 'Panduan Belajar 📘', type: 'sop', content_ready: true,
      cover_ready: false, audio_preview_ready: false, marketing_kit_ready: true },
    offer_blueprint: { price: 'IDR 99000' }, brand_context: { brand_name: 'Brand' },
  };
  const query = data => new URLSearchParams('product_handoff=' +
    encodeURIComponent(Buffer.from(JSON.stringify(data), 'utf8').toString('base64')) + '&source=product-forge');
  assert.deepEqual(readLegacyForgeCompletion(query(payload)), {
    targetProjectId: 'ACS:01', product: { id: 'P:01', title: 'Panduan Belajar 📘', type: 'sop' },
    readiness: { content: true, cover: false, audioPreview: false, marketingKit: true },
  });
  assert.throws(() => readLegacyForgeCompletion(query({ ...payload, source_creative_project_id: '' })), /tidak valid/);
  assert.throws(() => readLegacyForgeCompletion(query({ ...payload, schema_version: '2.0.0' })), /tidak valid/);
  assert.throws(() => readLegacyForgeCompletion(query({ ...payload, product: { ...payload.product, cover_ready: 'false' } })), /tidak valid/);
  assert.throws(() => readLegacyForgeCompletion(new URLSearchParams('product_handoff=%%%&source=product-forge')), /tidak valid/);
  const duplicate = query(payload);
  duplicate.append('product_handoff', duplicate.get('product_handoff'));
  assert.throws(() => readLegacyForgeCompletion(duplicate), /tidak valid/);
  const wrongSender = query(payload);
  wrongSender.set('source', 'other');
  assert.throws(() => readLegacyForgeCompletion(wrongSender), /tidak valid/);
  await assert.rejects(readForgeCompletion(JSON.stringify(payload)), /Envelope/);
  const blueprint = await readForgeCompletion(JSON.stringify({
    blueprint_type: 'product_forge_blueprint', schema_version: '1.0.0',
    project: { id: 'APF:01' },
    product: { id: 'P:01', title: 'Panduan Belajar', type: 'sop', content_markdown: 'Konten' },
  }));
  assert.equal(blueprint.targetProjectId, '');
  assert.equal(blueprint.sourceProjectId, 'APF:01');
  assert.equal(blueprint.readiness.content, true);
});

test('production gate uses actual Express and regular workflow fields and rejects incomplete or existing products', async () => {
  const { exportOfferHandoff, getForgeReadiness } = require('../src/lib/forgeHandoff.ts');
  const { adaptLegacyExpress } = require('../src/lib/workflowData.ts');
  const express = adaptLegacyExpress({
    id: 'CaseSensitive:Express', name: 'Proyek Express', productStatus: 'no_product',
    initialProductData: { brandName: 'Brand Asli', productName: 'Panduan Nyata', productTopic: 'Literasi',
      productFormat: 'PDF Guide / Video', mainBenefit: 'Anak lancar membaca', targetMarket: 'Orang tua',
      price: 'IDR 79000', audiencePainPoint: 'Anak sulit memahami kata' },
    sharedBusinessContext: { brandName: 'Panduan Nyata', primaryPainPoint: 'Kesulitan dalam Literasi' },
    offerData: { input: { offerName: 'Panduan Nyata', price: 'IDR 79000' },
      output: { offerName: 'Panduan Nyata', price: 'Rp 299.000 (Early Bird Access)', selectedOption: { title: 'Paket Hemat' } } },
  });
  const regular = {
    id: 'CaseSensitive:Regular', name: 'Proyek Reguler', productStatus: 'no_product',
    nicheData: { selectedOption: { name: 'Edukasi' } },
    audienceData: { selectedOption: { persona_name: 'Wali Murid' } },
    painPointData: { selectedOption: { top_pain_points: ['Sulit memahami bahan ajar'] } },
    brandFoundationData: { brandName: 'Brand Reguler' },
    offerData: { selectedOption: { product_name: 'Produk Reguler', main_offer: 'Paket Reguler',
      pricing_strategy: 'Harga Promo Rp 79.000 (Normal Rp 99.000)', benefits: ['Orang tua lebih siap'] } },
  };
  const existing = { ...express, productStatus: 'has_product' };
  assert.equal(getForgeReadiness(existing).ready, false);
  await assert.rejects(exportOfferHandoff(existing), /belum memiliki produk/);
  const incomplete = { ...express, initialProductData: { ...express.initialProductData, audiencePainPoint: '' } };
  assert.deepEqual(getForgeReadiness(incomplete, 'express').missing, ['audience.painPoints']);
  await assert.rejects(exportOfferHandoff(incomplete, 'express'), /audience.painPoints/);
  assert.equal(getForgeReadiness(express).ready, false);
  const offer = JSON.parse(await exportOfferHandoff(express, 'express')).envelope.payload;
  assert.equal(offer.sourceProject.id, express.id);
  assert.equal(offer.sourceProject.name, express.name);
  assert.equal(offer.brand.name, 'Brand Asli');
  assert.equal(offer.offer.priceText, 'IDR 79000');
  assert.equal(offer.offer.title, 'Panduan Nyata');
  assert.equal(offer.offer.productType, undefined);
  assert.equal(offer.provenance['offer.priceText'].sourcePath, 'offerData.draft');
  const restored = JSON.parse(JSON.stringify(regular));
  assert.equal(getForgeReadiness(restored).ready, true);
  const fromRegular = JSON.parse(await exportOfferHandoff(restored)).envelope.payload;
  assert.equal(fromRegular.offer.priceText, regular.offerData.selectedOption.pricing_strategy);
  assert.deepEqual(fromRegular.context.benefits, ['Orang tua lebih siap']);
  assert.equal(getForgeReadiness({ ...restored, productStatus: undefined }).ready, false);
  assert.equal(getForgeReadiness({ ...restored, productionHandoffs: { result: { readiness: { content: true } } } }).ready, true);
  assert.equal(getForgeReadiness({ ...restored, productionHandoffs: { result: { confirmedAt: '2026-12-08T10:00:00Z' } } }).ready, false);
});

test('workflow approval is a verified single write and draft edits preserve approved and downstream data', async t => {
  const { mergeWorkflowStep } = require('../src/lib/workflowData.ts');
  const initial = { name: 'Administrasi Guru', currentStep: 6,
    offerData: { selectedOption: { main_offer: 'Paket lama', pricing_strategy: 'IDR 79000' } },
    adsInputState: { headlines: ['Versi lama'] } };
  const local = memoryStorage([[dbKey, JSON.stringify({ 'projects/guru': initial })]]);
  let writes = 0;
  let fail = false;
  const originalSet = local.setItem;
  local.setItem = (key, value) => {
    if (key === dbKey) {
      writes++;
      if (fail) throw Error('Write denied');
    }
    originalSet(key, value);
  };
  const { api } = await renderer(local, memoryStorage());
  await api.saveWorkflowProject('guru', current => ({ ...current, offerData: mergeWorkflowStep(current.offerData, {
    draft: { priceText: 'IDR 99000' },
  }, false) }));
  assert.equal(writes, 1);
  let saved = JSON.parse(local.getItem(dbKey))['projects/guru'];
  assert.deepEqual(saved.offerData.selectedOption, initial.offerData.selectedOption);
  fail = true;
  await assert.rejects(api.saveWorkflowProject('guru', current => ({ ...current, currentStep: 7 })), /Write denied/);
  assert.equal(JSON.parse(local.getItem(dbKey))['projects/guru'].currentStep, 6);
  fail = false;
  await api.saveWorkflowProject('guru', current => ({ ...current, currentStep: 7,
    offerData: mergeWorkflowStep(current.offerData, { draft: null,
      selectedOption: { main_offer: 'Paket disetujui', pricing_strategy: 'IDR 99000' } }, true) }));
  const reopened = (await renderer(local, memoryStorage())).api;
  saved = (await reopened.getDoc(reopened.doc(reopened.db, 'projects', 'guru'))).data();
  assert.equal(saved.currentStep, 7);
  assert.equal(saved.offerData.selectedOption.pricing_strategy, 'IDR 99000');
  assert.equal(saved.offerData.draft, null);
  assert.equal(saved.adsInputState.headlines[0], 'Versi lama');
  assert.equal(writes, 3);
});

test('Express workflow hydration keeps real prices and unapproved candidates for three product categories', async () => {
  const { createExpressWorkflow, readOfferDraft, rupiahAmount, readBrandDraft, mergeBrandRecommendation,
    brandStrategyContext, adaptLegacyExpress } = require('../src/lib/workflowData.ts');
  const { exportOfferHandoff } = require('../src/lib/forgeHandoff.ts');
  for (const [name, price] of [['Ebook Parenting', 'IDR 79000'], ['Administrasi Guru', 'Rp 129.000'],
      ['Software Digital', 'Rp 250.000–300.000']]) {
    const generated = name === 'Administrasi Guru' ? { bonuses: ['Daftar cek PDF'], guarantee: 'Revisi format sesuai ketentuan' } : {};
    const express = createExpressWorkflow({ title: name, topic: name + ' topik', targetMarket: 'Pembeli ' + name,
      mainPromise: 'Mempermudah pekerjaan', priceRange: price, audiencePainPoint: 'Persiapan terlalu lama' }, generated, '');
    const project = { ...express, id: 'ID:' + name, name: 'Proyek ' + name, initialProductData: {
      ...express.initialProductData, brandName: 'Brand ' + name, audiencePainPoint: 'Persiapan terlalu lama',
    } };
    assert.equal(project.nicheData.options[0].name, name + ' topik');
    assert.equal(project.audienceData.options[0].persona_name, 'Pembeli ' + name);
    assert.equal(project.painPointData.options[0].profitable_problem, 'Persiapan terlalu lama');
    assert.equal(project.offerData.selectedOption, undefined);
    assert.deepEqual(project.validationData.options, []);
    const offer = readOfferDraft(project);
    assert.equal(offer.priceText, price);
    assert.equal(offer.pricing.finalPrice, rupiahAmount(price) ?? 0);
    assert.equal(offer.pricing.normalPrice, 0);
    assert.equal(offer.pricing.discountValue, 0);
    assert.deepEqual(offer.bonuses.map(b => b.name), generated.bonuses ?? []);
    assert.deepEqual(offer.guarantees.map(g => g.title), generated.guarantee ? [generated.guarantee] : []);
    const brand = readBrandDraft(project);
    assert.deepEqual(brand.brandPersonality, []);
    assert.equal(brand.visualDirection, '');
    assert.equal(brand.colors.primary, '');
    assert.equal(brandStrategyContext(project).offerData.status, 'draft_not_approved');
    const mocked = mergeBrandRecommendation(brand, { brandName: 'Bukan brand proyek', visualDirection: 'Warm Human',
      colors: { primary: '#123456' } });
    assert.equal(mocked.brandName, brand.brandName);
    assert.equal(mocked.colors.primary, '#123456');
    assert.equal(mocked.visualDirection, 'Warm Human');
    const sent = JSON.parse(await exportOfferHandoff(project, 'express')).envelope.payload.offer;
    assert.equal(sent.priceText, price);
    assert.deepEqual(sent.bonuses, generated.bonuses);
    assert.equal(sent.guarantee, generated.guarantee);
    await assert.rejects(exportOfferHandoff({ ...project, productStatus: 'has_product' }), /belum memiliki produk/);
    const restored = JSON.parse(JSON.stringify(project));
    assert.deepEqual(readOfferDraft(restored), offer);
  }
  const legacy = { productStatus: 'no_product', initialProductData: { productName: 'Lama', productTopic: 'Topik' },
    offerData: { output: { price: 'IDR 50000', selectedOption: { title: 'Paket' } } } };
  const migrated = adaptLegacyExpress(legacy);
  assert.equal(migrated.offerData.draft.pricing.finalPrice, 50000);
  assert.equal(migrated.offerData.selectedOption, undefined);
  assert.deepEqual(migrated.offerData.output, legacy.offerData.output);
  assert.equal(legacy.offerData.draft, undefined);
});

test('Step 9 approval and candidate review reopen separately in desktop project storage', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'acs-brand-reopen-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const active = (await renderer(memoryStorage(), memoryStorage(), createProjectStorage(dir))).api;
  const ref = active.doc(active.db, 'projects', 'brand');
  await active.setDoc(ref, { name: 'Brand project', brandFoundationData: { brandName: 'Approved' } });
  await active.saveWorkflowProject('brand', project => ({ ...project, brandFoundationData: {
    ...project.brandFoundationData, draft: { brandName: 'Candidate', aiReview: { fingerprint: 'v1:saved',
      analysis: { recommendedVisualStyle: 'Review' } }, aiReviewHistory: [] },
  } }));
  const reopened = (await renderer(memoryStorage(), memoryStorage(), createProjectStorage(dir))).api;
  const project = (await reopened.getDoc(ref)).data();
  const { readApprovedBrand, readBrandDraft, readBrandReview } = require('../src/lib/workflowData.ts');
  assert.equal(readApprovedBrand(project).brandName, 'Approved');
  assert.equal(readBrandDraft(project).brandName, 'Candidate');
  assert.equal(readBrandReview(project).fingerprint, 'v1:saved');
});
