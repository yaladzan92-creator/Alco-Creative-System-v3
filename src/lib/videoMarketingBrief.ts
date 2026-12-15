import type { VideoProductionMode, VideoStrategySnapshot } from './videoAdsStudio.ts';

type Provenance = 'VERIFIED' | 'INFERRED' | 'MISSING';
type BriefFact = { value: unknown; provenance: Provenance; source: string };

function fact(value: unknown, source: string, provenance: Provenance = 'INFERRED'): BriefFact {
  const missing = value == null || value === '' || value === 'Belum ditentukan' ||
    (Array.isArray(value) && value.length === 0);
  return { value: missing ? null : value, provenance: missing ? 'MISSING' : provenance, source };
}

export function buildVideoMarketingBrief(project: any, snapshot: Omit<VideoStrategySnapshot, 'marketingBrief'>,
  mode: VideoProductionMode | undefined, mechanismSource: string, evidence: BriefFact[], ads: any) {
  const assets = snapshot.assetAvailability;
  const inventory: BriefFact[] = [];
  if (assets.hasProductCover) inventory.push(fact({ kind: 'cover', label: 'Cover produk' }, 'adsInputState.ugcProductCoverImage', 'VERIFIED'));
  if (mode && mode !== 'human_led') {
    for (const [source, list] of [
      ['adsInputState.videoProductAssets', ads?.videoProductAssets],
      [`adsInputState.nonUgcConfigs.${mode}.productAssets`, ads?.nonUgcConfigs?.[mode]?.productAssets],
    ]) {
      if (!Array.isArray(list)) continue;
      list.forEach((asset, index) => {
        if (typeof asset?.imageDataUrl !== 'string' || !asset.imageDataUrl.trim()) return;
        inventory.push(fact({ kind: asset.kind, label: asset.label, notes: asset.notes }, `${source}[${index}]`, 'VERIFIED'));
      });
    }
  }
  const forKinds = (...kinds: string[]) => inventory.filter(asset => kinds.includes((asset.value as { kind: string }).kind));
  return {
    niche: fact(snapshot.niche, 'nicheData / sharedBusinessContext / initialProductData'),
    audience: fact(snapshot.audience, 'audienceData / sharedBusinessContext.targetAudience / initialProductData.targetMarket'),
    problems: [fact(snapshot.painPoint, 'painPointData / sharedBusinessContext.primaryPainPoint / initialProductData.audiencePainPoint'),
      fact(project?.audienceData?.input?.topPain, 'audienceData.input.topPain')],
    desires: [fact(project?.audienceData?.input?.desires, 'audienceData.input.desires'),
      fact(project?.audienceData?.selectedOption?.desires, 'audienceData.selectedOption.desires'),
      fact(project?.audienceData?.input?.audienceGoal, 'audienceData.input.audienceGoal'),
      fact(snapshot.marketingClaims.customerAspiration, 'initialProductData.customerAspiration / sharedBusinessContext.desiredOutcome')],
    objections: fact(project?.audienceData?.input?.fears, 'audienceData.input.fears'),
    product: project?.initialProductData?.productName
      ? fact(project.initialProductData.productName, 'initialProductData.productName', 'VERIFIED')
      : fact(snapshot.productName, 'readOffer / project.name'),
    mechanism: fact(snapshot.productFacts.hasConcreteMechanism ? snapshot.productFacts.mechanismSummary : null, mechanismSource, 'VERIFIED'),
    deliverables: fact(snapshot.productFacts.deliverables, 'approved offer.mainOffers / confirmed APF results', 'VERIFIED'),
    benefits: fact([...snapshot.marketingClaims.benefitClaims, snapshot.offerPromise].filter(Boolean), 'initialProductData / approved offer', 'INFERRED'),
    differentiation: fact(snapshot.positioning, 'positioningData / sharedBusinessContext.uniqueSellingProposition'),
    evidence,
    marketResearch: fact(snapshot.validation, 'validationData'),
    angle: fact(snapshot.marketingAngle, 'marketingAngles / sharedBusinessContext.primaryMarketingAngle'),
    copy: fact(snapshot.copyDirection, 'copyDirection / sharedBusinessContext.campaign.copyDirection'),
    communicationGoal: fact(ads?.nonUgcConfigs?.[mode || '']?.communicationGoal, `adsInputState.nonUgcConfigs.${mode || 'active'}.communicationGoal`),
    offer: fact(snapshot.offerFacts.isApproved ? { title: snapshot.offerTitle, ...snapshot.offerFacts } : null,
      'offerCampaignContext / readOffer', 'VERIFIED'),
    cta: fact(snapshot.offerCtaDefault, 'copyDirection / adsInputState / offer readiness default'),
    brand: fact([snapshot.brandName, snapshot.brandVisualDirection, ...snapshot.brandCommunicationStyle].filter(Boolean),
      'readApprovedBrand / initialProductData.brandName'),
    assets: {
      hook: inventory,
      demonstration: forKinds('screenshot', 'page_preview'),
      proof: fact(null, 'Tidak ada penanda aset bukti terverifikasi'),
      cta: forKinds('cover', 'mockup'),
    },
  };
}

export type VideoMarketingBrief = ReturnType<typeof buildVideoMarketingBrief>;

export function formatVideoMarketingBrief(brief: VideoMarketingBrief, strategy?: string, goal?: string): string {
  const question = brief.problems.find(problem => problem.provenance !== 'MISSING')?.value || brief.desires.find(desire => desire.value)?.value;
  const narrative = {
    hook: { audience: brief.audience.value, tension: question || null, angle: brief.angle.value },
    development: { mechanism: brief.mechanism.value, deliverables: brief.deliverables.value, evidence: brief.evidence.map(item => item.value) },
    close: { value: brief.benefits.value, offer: brief.offer.value, action: brief.cta.value },
  };
  return `=== VIDEO MARKETING BRIEF ===
${JSON.stringify(brief)}
Strategi kreatif: ${strategy || 'ikuti angle proyek dan gaya yang dipilih'}. Tujuan komunikasi: ${goal || brief.communicationGoal.value || 'ikuti copy direction dan kesiapan offer'}.
Rencana pesan dari brief: ${JSON.stringify(narrative)}
Susun rencana pesan sebelum menulis adegan. Hook menautkan masalah/kebutuhan dengan emosi audiens; bagian tengah meneruskan topik yang sama lewat isi, mekanisme yang tercatat, pembeda dan bukti yang diizinkan; penutup merangkum nilai dan satu CTA relevan. Terapkan fungsi ini pada struktur scene yang diminta dan pertahankan strategi kreatif aktif.
Gunakan VERIFIED hanya sebatas isi sumber. INFERRED boleh mengarahkan pesan, bukan menjadi fitur, hasil, jaminan atau bukti. Untuk fakta MISSING, hilangkan klaim terkait. Deliverable bukan mekanisme. Jika mekanisme kosong, perlihatkan hanya format/isi yang tersedia. Offer belum approved hanya boleh memakai CTA eksplorasi. APF metadata tidak menyediakan visual asli. Gunakan aset mode aktif dan beri label ilustrasi untuk mockup. Selaraskan image, aksi visual, dialog/audio, dan CTA dengan pesan setiap scene.`;
}

const STOP_WORDS = new Set('yang untuk dengan dari pada dalam atau ini itu kamu anda agar bisa akan tidak lebih juga lewat jadi tentang this that with from your scene shot vertical product produk'.split(' '));
const CONCEPTS: Record<string, string> = {
  ebook: 'guide', panduan: 'guide', guide: 'guide', buku: 'guide', book: 'guide',
  tidur: 'sleep', sleep: 'sleep', begadang: 'sleep', night: 'sleep',
  pembelajaran: 'teach', belajar: 'teach', learning: 'teach', teaching: 'teach', guru: 'teach', teacher: 'teach',
  software: 'app', aplikasi: 'app', application: 'app', dashboard: 'app', antarmuka: 'app',
  latihan: 'practice', practice: 'practice', exercise: 'practice',
};

function concepts(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/[\p{L}]+/gu) || [])
    .filter(word => word.length >= 3 && !STOP_WORDS.has(word)).map(word => CONCEPTS[word] || word));
}

function overlaps(left: Set<string>, right: Set<string>): boolean {
  return [...left].some(word => right.has(word));
}

export function assertVideoMarketingQuality(params: {
  brief?: VideoMarketingBrief;
  script: Record<string, any>;
  hasProductAsset: boolean;
  promptOverrides?: Record<string, string>;
}): void {
  const { brief, script, hasProductAsset, promptOverrides } = params;
  if (!brief) return;
  const keys = ['scene1', 'scene2', 'scene3'].filter(key => script?.[key]);
  if (keys.length < 2 || keys[0] !== 'scene1' || keys[1] !== 'scene2') {
    throw new Error('Paket video kehilangan scene Hook atau Solusi.');
  }
  const beats = keys.map(key => {
    const scene = script[key];
    const speech = String(scene.spokenScript || scene.audioScript || '').replace(/^"+|"+$/g, '').trim();
    const caption = String(scene.overlayText || scene.onScreenText || '').trim();
    const visual = String(scene.visualDescription || '').trim();
    const flow = String(promptOverrides?.[`${key}Prompt`] || scene.googleFlowPrompt || '');
    const image = String(scene.imagePrompt || scene.imageGenerationPrompt || '');
    if (!speech && !caption && !visual) throw new Error(`${key}: isi komunikasi dan visual kosong.`);
    if (speech && flow && !flow.replace(/\s+/g, ' ').includes(speech.replace(/\s+/g, ' '))) {
      throw new Error(`${key}: dialog naskah dan prompt video berbeda.`);
    }
    const visuals = `${image} ${flow} ${visual}`;
    if ((!brief.assets.demonstration.length && /\b(?:actual|real|verified) (?:product screenshot|product interface)|\bscreenshot asli\b/i.test(visuals)) ||
      (!hasProductAsset && /\b(?:actual|real) product cover|\bcover asli\b/i.test(visuals)) ||
      /\b(?:real|verified) customer footage|\brekaman pelanggan asli\b/i.test(visuals)) {
      throw new Error(`${key}: sumber aset untuk visual yang diklaim asli belum tersedia.`);
    }
    const subject = (text: string) => /\b(?:smartphone|ponsel|phone|tablet|laptop|interface|antarmuka|dashboard)\b/i.test(text)
      ? 'screen' : /\b(?:printed book|paper workbook|buku cetak|lembar kertas)\b/i.test(text) ? 'print' : '';
    const imageSubject = subject(image);
    const videoSubject = subject(flow.split(/\b(?:Audio|Music direction|SFX direction):/i)[0]);
    if (imageSubject && videoSubject && imageSubject !== videoSubject) {
      throw new Error(`${key}: media utama berbeda antara prompt gambar dan prompt video.`);
    }
    return { message: concepts(`${speech} ${caption}`), visual: concepts(visual), text: `${speech} ${caption} ${visual}` };
  });
  const anchor = concepts([brief.audience.value, ...brief.problems.map(p => p.value), brief.product.value,
    brief.mechanism.value, brief.deliverables.value, brief.angle.value].filter(Boolean).join(' '));
  if (anchor.size >= 3 && beats.every(beat => beat.message.size >= 5) &&
      !overlaps(beats[0].message, beats[1].message) &&
      beats.slice(0, 2).some(beat => !overlaps(beat.message, anchor) && !overlaps(beat.visual, anchor))) {
    throw new Error('Hook dan solusi tidak terhubung dengan kebutuhan audiens atau produk pada brief.');
  }
  if (brief.mechanism.provenance === 'MISSING' && /\b(?:menghitung otomatis|tersinkron otomatis|mendeteksi otomatis|auto[- ]sync|automatically calculates)\b/i.test(beats[1].text)) {
    throw new Error('Scene 2 mengklaim kemampuan otomatis, tetapi mekanisme produk belum tercatat.');
  }
  const finalBeat = beats.at(-1)!;
  if (keys.length === 3 && brief.offer.provenance === 'MISSING' && /\b(?:beli|checkout|pesan|order)\s+(?:sekarang|langsung|di|now)\b/i.test(finalBeat.text)) {
    throw new Error('CTA transaksi memerlukan offer yang sudah disetujui.');
  }
  if (keys.length === 3 && finalBeat.message.size >= 6 && anchor.size >= 3 &&
      !overlaps(finalBeat.message, anchor) && !overlaps(finalBeat.message, beats[1].message) &&
      !overlaps(finalBeat.visual, anchor)) {
    throw new Error('CTA membahas topik yang berbeda dari manfaat produk atau adegan solusi.');
  }
}
