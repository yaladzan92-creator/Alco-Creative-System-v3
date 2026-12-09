const { test } = require('node:test');
const assert = require('node:assert/strict');
require('tsx/cjs');
const { readApprovedBrand, readBrandDraft, validateBrandSuggestion, validateBrandReview, brandContextFingerprint,
  brandStrategyContext, selectBrandPreview, applyBrandReviewColors, readBrandReview } = require('../src/lib/workflowData.ts');
const { mergeWorkflowResult } = require('../src/services/brandIntelligence.ts');
const { buildMetaAdsCampaignPack } = require('../src/lib/metaAdsCampaignPack.ts');
const { buildEcosystemBlueprint } = require('../src/lib/ecosystemBlueprint.ts');
const { makeProjectBackup, parseProjectBackup } = require('../src/lib/projectBackup.ts');
const { buildRevisionPromptContext } = require('../src/utils/revisionPromptHelper.ts');

test('Offer context separates Express, approved and revised drafts and survives a legacy project backup', async () => {
  const { createExpressWorkflow, readOffer, offerCampaignContext, mergeWorkflowStep } = require('../src/lib/workflowData.ts');
  const { exportOfferHandoff } = require('../src/lib/forgeHandoff.ts');
  const project = { ...createExpressWorkflow({ title: 'Produk Uji', format: 'Ebook PDF', priceRange: 'IDR 79000',
    topic: 'Edukasi', targetMarket: 'Guru', mainPromise: 'Lebih siap', audiencePainPoint: 'Sulit menyiapkan bahan' },
    { bonuses: [{ id: 'bonus-A', name: 'Checklist', description: 'Deskripsi asli', value: 25000 }], guarantee: '7 hari' }, ''),
  id: 'offer-A', name: 'Fixture' };
  project.initialProductData.brandName = 'Brand';
  project.initialProductData.audiencePainPoint = 'Persiapan lama';
  project.offerData.input.price = 'Rp 299.000 (Early Bird Access)';
  assert.equal(offerCampaignContext(project).status, 'draft_not_approved');
  assert.equal(readOffer(project), null);
  const sent = JSON.parse(await exportOfferHandoff(project, 'express')).envelope.payload.offer;
  assert.deepEqual([sent.priceText, sent.productType, sent.bonuses, sent.guarantee], ['IDR 79000', 'ebook', ['Checklist'], '7 hari']);
  const approved = { ...project, offerData: { ...project.offerData, ...project.offerData.draft,
    selectedOffer: { product_name: 'Produk Uji', main_offer: 'Paket approved', pricing_strategy: 'IDR 79000', promise: 'Lebih siap' } } };
  approved.offerData.draft = null;
  const nextDraft = { ...readOffer(approved), priceText: 'IDR 119000', pricing: { finalPrice: 119000 } };
  const revised = { ...approved, offerData: mergeWorkflowStep(approved.offerData, { draft: nextDraft }, false) };
  assert.equal(readOffer(revised, 'editor').finalPrice, 119000);
  assert.deepEqual(readOffer(revised), readOffer(approved));
  assert.equal(offerCampaignContext(revised).status, 'approved');
  assert.equal(mergeWorkflowResult(revised).offers[0].bonusItems[0].description, 'Deskripsi asli');
  const restored = (await parseProjectBackup(JSON.stringify(await makeProjectBackup(revised, 'device-fixture'))))[0];
  assert.deepEqual(readOffer(restored), readOffer(revised));
  assert.equal(readOffer(restored, 'editor').priceText, 'IDR 119000');
  const legacyFunnel = { ...project, offerData: { selectedOffer: {
    structureType: 'upsell', main_offer: 'Paket legacy', pricing_strategy: 'IDR 79000',
    orderBump: { id: 'b', name: 'Bump', description: 'Rincian bump', price: 9000 },
    upsells: [{ id: 'u', name: 'Upsell', description: 'Rincian upsell', upsellPrice: 25000 }],
  } } };
  const legacyRestored = (await parseProjectBackup('[' + JSON.stringify(legacyFunnel) + ']'))[0];
  assert.equal(readOffer(legacyRestored).orderBump.id, 'b');
  assert.equal(readOffer(legacyRestored).upsells[0].description, 'Rincian upsell');
});

test('bonus description-only approval invalidates a stored carousel and requires review before final export', () => {
  const { readOffer } = require('../src/lib/workflowData.ts');
  const { buildProjectUpdatePayload } = require('../src/lib/projectSchema.ts');
  const { carouselOfferReview, outdatedCarouselReason, downloadMetaAdsCampaignPack } = require('../src/lib/metaAdsCampaignPack.ts');
  const project = { id: 'offer-A', name: 'Fixture', offerData: {
    selectedOption: { main_offer: 'Paket approved', pricing_strategy: 'IDR 79000' },
    bonuses: [{ id: 'bonus-A', name: 'Checklist', description: 'Asli', value: 25000 }],
  }, adsInputState: { generatedCarousel: [{ id: 'stored', slides: [{ headline: 'Konten lama' }] }] } };
  const newData = { ...project.offerData, bonuses: [{ ...project.offerData.bonuses[0], description: 'Direvisi' }] };
  assert.notDeepEqual(readOffer(project), readOffer({ ...project, offerData: newData }));
  const changed = buildProjectUpdatePayload(project, { offerData: newData }, 'manual');
  assert.deepEqual(changed.adsInputState.generatedCarousel, project.adsInputState.generatedCarousel);
  assert.match(outdatedCarouselReason(changed), /validasi ulang/);
  assert.equal(downloadMetaAdsCampaignPack(changed), outdatedCarouselReason(changed));
  assert.equal(buildMetaAdsCampaignPack(changed).carousel_ads[0].slides[0].headline, 'Konten lama');
  const reviewed = { ...changed, outputRegistry: carouselOfferReview(changed) };
  assert.equal(outdatedCarouselReason(reviewed), '');
  assert.match(outdatedCarouselReason({ ...reviewed, offerData: project.offerData }), /telah berubah/);
});

test('carousel requires current evidence and fingerprints campaign inputs rather than registry or draft metadata', () => {
  const { carouselOfferReview, carouselReviewFingerprint, outdatedCarouselReason } = require('../src/lib/metaAdsCampaignPack.ts');
  const project = {
    generatedCarousel: [{ slides: [{ headline: 'Fixture' }] }],
    offerData: { selectedOption: { main_offer: 'Paket', pricing_strategy: 'IDR 79000' } },
    audienceData: { selectedOption: { persona_name: 'Guru' } },
    marketingAngles: { selectedOption: { title: 'Angle A' } },
    copyDirection: { selectedOption: { headline: 'Copy A' } },
    brandFoundationData: { brandName: 'Brand A' },
  };
  assert.match(outdatedCarouselReason(project), /belum dapat diverifikasi/);
  assert.equal(outdatedCarouselReason({ ...project, generatedCarousel: [] }), '');
  const old = { carouselOfferReview: { metadata: { fingerprint: 'v1:legacy' } } };
  assert.match(outdatedCarouselReason({ ...project, outputRegistry: old }), /belum dapat diverifikasi/);
  const reviewed = { ...project, outputRegistry: carouselOfferReview(project) };
  assert.equal(outdatedCarouselReason(reviewed), '');
  for (const update of [
    { audienceData: { selectedOption: { persona_name: 'Dosen' } } },
    { marketingAngles: { selectedOption: { title: 'Angle B' } } },
    { copyDirection: { selectedOption: { headline: 'Copy B' } } },
    { adsInputState: { headlines: ['Legacy copy dipakai kampanye'] } },
    { brandFoundationData: { brandName: 'Brand B' } },
    { adsInputState: { carouselSlidesCount: 6 } },
  ]) assert.match(outdatedCarouselReason({ ...reviewed, ...update }), /telah berubah/);
  const cosmetic = { ...reviewed, updatedAt: 'new', adsInputState: { activeFormat: 'video', carouselSlidesCount: { value: '5 slides' } },
    offerData: { ...project.offerData, draft: { priceText: 'IDR 99000' }, upsells: [{ name: 'Inactive' }] },
    copyDirection: { ...project.copyDirection, options: [{ headline: 'Candidate' }] },
    outputRegistry: { ...reviewed.outputRegistry, adsInputState: { status: 'outdated' } } };
  assert.equal(carouselReviewFingerprint(cosmetic), carouselReviewFingerprint(reviewed));
  assert.equal(outdatedCarouselReason(cosmetic), '');
});

test('APF exporter maps explicit ebooks and enum values, leaving ambiguous gateway formats unset', async () => {
  const { exportOfferHandoff } = require('../src/lib/forgeHandoff.ts');
  const project = { id: 'offer-format', name: 'Uji', productStatus: 'no_product',
    initialProductData: { productName: 'Produk', brandName: 'Brand', productTopic: 'Topik', targetMarket: 'Guru', audiencePainPoint: 'Waktu' },
    offerData: { selectedOption: { main_offer: 'Paket', pricing_strategy: 'IDR 79000', promise: 'Manfaat' } } };
  const formats = new Map([
    ...['Ebook / Panduan PDF', 'Ebook PDF', 'Ebook PDF Guide', 'Ebook PDF + Checksheet Bonus', 'E-book'].map(value => [value, 'ebook']),
    ...['ebook', 'workbook', 'checklist', 'sop', 'prompt-pack', 'template-pack', 'mini-course', 'lead-magnet'].map(value => [value, value]),
    ...['Kursus Online / Video Guide', 'Template / Asset Pack (Canva/Notion/Design)', 'Membership / Akses Komunitas',
      'Software / Mini Web Tool', 'Produk Fisik / Barang Retail', 'Fashion & Aksesoris', 'Skincare & Kosmetik',
      'Kuliner / Food & Beverage', 'Jasa / Konsultasi / Agency Services', 'Event / Workshop / Seminar On-site',
      'Lainnya', 'PDF', ''].map(value => [value, undefined]),
  ]);
  for (const [format, expected] of formats) {
    const raw = await exportOfferHandoff({ ...project, initialProductData: { ...project.initialProductData, productFormat: format } });
    assert.equal(JSON.parse(raw).envelope.payload.offer.productType, expected, format);
  }
});

test('draft-only remains distinct, and approved and legacy identities survive editing and backup', async () => {
  const draft = { brandName: 'Proposed' };
  assert.equal(readApprovedBrand({ brandFoundationData: { draft, input: { brandName: 'Seed' } } }), null);
  assert.equal(readApprovedBrand({ brandFoundationData: { selectedOption: { brand_name: 'Legacy' } } }).brandName, 'Legacy');
  const project = { id: 'fixture', name: 'Project', brandFoundationData: {
    brandName: 'Approved', draft, aiReview: { analysis: { recommendedVisualStyle: 'Old' }, fingerprint: 'saved' },
  } };
  const restored = (await parseProjectBackup(JSON.stringify(await makeProjectBackup(project, 'test-device'))))[0];
  assert.equal(readApprovedBrand(restored).brandName, 'Approved');
  assert.equal(readBrandDraft(restored).brandName, 'Proposed');
  assert.equal(readBrandReview(restored), null);
  assert.equal(restored.brandFoundationData.aiReview.fingerprint, 'saved');
});

test('identity suggestions are complete, filtered, editable through preview, and protect occupied values', () => {
  const candidate = validateBrandSuggestion({ brandName: 'AI', brandPersonality: ['Calm'], communicationStyle: ['Educational'],
    visualDirection: 'Warm Human', brandFeel: 'Hangat', colors: { primary: '#123456', secondary: '#abcdef', accent: '#445566' },
    companyName: 'Invented Ltd', advertiserFigure: 'Invented endorsement' });
  assert.equal(Object.keys(candidate).length, 6);
  assert.equal(candidate.companyName, undefined);
  assert.equal(candidate.advertiserFigure, undefined);
  assert.equal(candidate.colors.accent, '#445566');
  const edited = { brandName: 'Edited', brandFeel: 'Fresh' };
  assert.deepEqual(selectBrandPreview({ brandName: 'Manual' }, edited, {}), { brandFeel: 'Fresh' });
  assert.deepEqual(selectBrandPreview({ brandName: 'Manual' }, edited, { brandName: true }), edited);
  for (const value of [null, [], { brandPersonality: ['Unrecognized'] }, { visualDirection: 'Unknown' }, { colors: { primary: 'red' } }]) {
    assert.throws(() => validateBrandSuggestion(value));
  }
  assert.throws(() => validateBrandReview({ recommendedVisualStyle: { value: 'bad' } }));
});

test('review validates, leaves identity intact until applied, and becomes stale when context or colors change', () => {
  const identity = readBrandDraft({ brandFoundationData: { brandName: 'Manual', colors: { primary: '#111111' } } });
  const strategy = brandStrategyContext({ validationData: { selectedOption: { score: 50 } }, marketingAngles: { selectedAngles: ['old alias'] } });
  assert.equal(strategy.validationData.status, 'selected');
  assert.deepEqual(strategy.marketingAngles.value, ['old alias']);
  const analysis = validateBrandReview({ recommendedVisualStyle: 'Advice', suggestedColors: { primary: '#222222' } });
  const review = { analysis, fingerprint: brandContextFingerprint(identity, strategy) };
  assert.equal(identity.colors.primary, '#111111');
  const applied = applyBrandReviewColors(identity, strategy, review);
  assert.equal(applied.colors.primary, '#222222');
  assert.throws(() => applyBrandReviewColors(applied, strategy, review), /diperbarui/);
  assert.throws(() => applyBrandReviewColors(identity, { ...strategy, audienceData: 'changed' }, review), /diperbarui/);
  assert.match(buildRevisionPromptContext({ previousOutput: analysis, revision: 'Tinjau ulang' }), /Tinjau ulang/);
});

test('BI replaces owned contributions, preserves manual and ambiguous legacy entries, and passes latest visuals downstream', () => {
  const base = { id: 'fixture', name: 'Project', brandFoundationData: { brandName: 'Approved',
    visualDirection: 'Warm Human', advertiserFigure: 'A' } };
  const legacy = mergeWorkflowResult({ id: base.id, name: base.name });
  delete legacy.step9Contributions;
  legacy.brandRules = ['Manual rule'];
  legacy.messaging.copyGuidelines = ['Imported guide'];
  const previous = mergeWorkflowResult({ ...base, brandIntelligence: legacy });
  const next = { ...base, brandIntelligence: previous, brandFoundationData: { ...base.brandFoundationData,
    visualDirection: 'Clean Corporate', advertiserFigure: 'B', colors: { primary: '#123456' },
    aiReview: { analysis: { recommendedVisualStyle: 'Review only' } },
    aiAnalysis: { brandConsistencyWarning: 'Never a rule' }, draft: { visualDirection: 'Draft' } } };
  const merged = mergeWorkflowResult(next);
  assert.deepEqual(merged.contentStrategy.contentPillars, ['Clean Corporate']);
  assert.deepEqual(merged.messaging.messagingRules, ['Advertiser Figure: B']);
  assert.deepEqual(merged.messaging.copyGuidelines, ['Imported guide']);
  assert.deepEqual(merged.brandRules, ['Manual rule']);
  assert.equal(merged.step9LegacyReview, true);
  assert.deepEqual(mergeWorkflowResult({ ...next, brandIntelligence: merged }).step9Contributions, merged.step9Contributions);
  assert.equal(buildMetaAdsCampaignPack(next).creative_strategy.brand.colors.primary, '#123456');
  assert.equal(buildEcosystemBlueprint(next).brand_visual_identity.visual_style, 'Clean Corporate');
});
