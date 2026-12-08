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
  const project = { name: 'Lama', image: 'data:image/png;base64,AAAA' };
  const backup = await exports.makeProjectBackup(project, 'pseudonymous-device');
  for (const candidate of [project, [project], backup]) {
    const restored = await exports.parseProjectBackup(JSON.stringify(candidate));
    assert.equal(JSON.stringify(restored), JSON.stringify([project]));
  }
  await assert.rejects(exports.parseProjectBackup(JSON.stringify({ ...backup, name: 'Changed' })), /Checksum/);
  backup._acsBackup.backupFormatVersion++;
  await assert.rejects(exports.parseProjectBackup(JSON.stringify(backup)), /Versi/);
  await assert.rejects(exports.parseProjectBackup('broken'));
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

test('production gate uses actual Express and regular workflow fields and rejects incomplete or existing products', async () => {
  const { exportOfferHandoff, getForgeReadiness } = require('../src/lib/forgeHandoff.ts');
  const express = {
    id: 'CaseSensitive:Express', name: 'Proyek Express', productStatus: 'no_product',
    initialProductData: { brandName: 'Brand Asli', productName: 'Panduan Nyata', productTopic: 'Literasi',
      productFormat: 'Ebook PDF Guide', mainBenefit: 'Anak lancar membaca', targetMarket: 'Orang tua',
      price: 'IDR 79000', audiencePainPoint: 'Anak sulit memahami kata' },
    sharedBusinessContext: { brandName: 'Panduan Nyata', primaryPainPoint: 'Kesulitan dalam Literasi' },
    offerData: { input: { offerName: 'Panduan Nyata', price: 'IDR 79000' },
      output: { offerName: 'Panduan Nyata', price: 'IDR 79000', selectedOption: { title: 'Paket Hemat' } } },
  };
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
  assert.deepEqual(getForgeReadiness(incomplete).missing, ['audience.painPoints']);
  await assert.rejects(exportOfferHandoff(incomplete), /audience.painPoints/);
  const offer = JSON.parse(await exportOfferHandoff(express)).envelope.payload;
  assert.equal(offer.sourceProject.id, express.id);
  assert.equal(offer.sourceProject.name, express.name);
  assert.equal(offer.brand.name, 'Brand Asli');
  assert.equal(offer.offer.priceText, 'IDR 79000');
  assert.equal(offer.offer.title, 'Panduan Nyata');
  assert.equal(offer.offer.productType, undefined);
  assert.equal(offer.provenance['offer.priceText'].status, 'unverified');
  const restored = JSON.parse(JSON.stringify(regular));
  assert.equal(getForgeReadiness(restored).ready, true);
  const fromRegular = JSON.parse(await exportOfferHandoff(restored)).envelope.payload;
  assert.equal(fromRegular.offer.priceText, regular.offerData.selectedOption.pricing_strategy);
  assert.deepEqual(fromRegular.context.benefits, ['Orang tua lebih siap']);
  assert.equal(getForgeReadiness({ ...restored, productStatus: undefined }).ready, false);
  assert.equal(getForgeReadiness({ ...restored, productionHandoffs: { result: { readiness: { content: true } } } }).ready, true);
  assert.equal(getForgeReadiness({ ...restored, productionHandoffs: { result: { confirmedAt: '2026-12-08T10:00:00Z' } } }).ready, false);
});
