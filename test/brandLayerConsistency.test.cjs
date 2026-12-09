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
