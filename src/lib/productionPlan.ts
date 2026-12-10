import { exportOfferHandoff } from "./forgeHandoff.ts";
import { canonical, fingerprint, invariant, isUuid, validatePlan, version, wrap,
  type Envelope, type Item, type OfferDetails, type Package, type Plan, type Role } from "./productionWire.ts";
import { readOffer, rupiahAmount } from "./workflowData.ts";

type PlacementReview = { signature: string; main: string[]; share: Record<string, string> };
export type TierReviews = Record<string, PlacementReview>;
type SourceItem = { key: string; title: string; description: string; role: Role };
type DraftPackage = { key: string; title: string; signature: string; bonuses: SourceItem[]; priceText?: string };
export type StoredPlan = {
  id: string; itemIds: Record<string, string>; packageIds: Record<string, string>; reviews: TierReviews;
  active: string; revisions: Record<string, { signature: string; envelope: Envelope<Plan> }>;
};

const text = (value: unknown) => typeof value === "string" ? value : "";
const populated = (value: unknown) => !!text(value).trim();
const named = (rows: any[]) => rows.filter(row => populated(row?.name));
function pick(row: any, keys: readonly string[]) {
  return Object.fromEntries(keys.filter(key => row?.[key] !== undefined && row[key] !== null).map(key => [key, row[key]]));
}

const commercial = ["id", "name", "description"] as const;
const pricing = ["normalPrice", "finalPrice", "discountType", "discountValue", "urgencyNote", "ctaText",
  "totalMainOffersValue", "totalBonusesValue", "totalValueStack"] as const;
const bonusDetails = (rows: any[]) => named(rows).map(row => pick(row, [...commercial, "value"]));
const guaranteeDetails = (row: any) => ({
  ...pick(row, ["title", "duration", "description"]), ...(populated(row.id) ? { id: row.id } : {}),
});

export function productionPlanSource(project: any, mode: "approved" | "express" = "approved") {
  const offer = readOffer(project, mode);
  invariant(offer, "Offer belum disetujui atau snapshot Express belum tersedia.");
  const main = named(offer.mainOffers).map((row: any) => sourceItem("main", row));
  invariant(main.length > 0, "Produk utama belum tersedia.");
  const standardBonuses = named(offer.bonuses).map(row => sourceItem("bonus", row));
  const orderBump = populated(offer.orderBump?.name) ? offer.orderBump : undefined;
  const extras = offer.structureType === "upsell" ? [
    ...(orderBump ? [sourceItem("bump", orderBump)] : []),
    ...named(offer.upsells).map(row => sourceItem("upsell", row)),
  ] : [];
  const selection = offer.selection;
  // readOffer may format numeric legacy prices; carry only genuine text into priceText.
  const source = mode === "express" ? project.offerData?.draft : project.offerData;
  const storedText = [selection?.pricing_strategy, selection?.price_point, source?.priceText].find(populated);
  const activeTier = offer.tierPackages.find((tier: any) => tier.isRecommended) ?? offer.tierPackages[0];
  const packages: DraftPackage[] = offer.structureType === "tiered"
    ? offer.tierPackages.map((tier: any) => {
      invariant(populated(tier.id) && populated(tier.name), "Lengkapi ID dan nama setiap tier.");
      const key = "tier:" + tier.id;
      const bonuses = named(tier.bonuses).map(row => sourceItem("bonus", row, key));
      const priceText = populated(tier.priceText) ? tier.priceText
        : tier.id === activeTier?.id && storedText && rupiahAmount(storedText) === tier.finalPrice ? storedText : undefined;
      return {
        key, title: tier.name, bonuses,
        signature: canonical({ main: main.map(i => i.key).sort(), features: tier.features, bonuses }),
        priceText,
      };
    }) : [{ key: "primary", title: offer.mainOffer, bonuses: standardBonuses, priceText: storedText, signature: "" }];
  invariant(packages.length > 0 && new Set(packages.map(pkg => pkg.key)).size === packages.length, "ID paket tidak unik.");
  const all = [...main, ...extras, ...packages.flatMap(pkg => pkg.bonuses)];
  invariant(new Set(all.map(i => i.key)).size === all.length, "ID item Offer berulang atau ambigu.");
  const offerDetails = {
    structureType: offer.structureType, ...(offer.promise ? { promise: offer.promise } : {}),
    ...(storedText ? { priceText: storedText } : {}), pricing: {
      ...pick(source?.pricing, pricing), ...(offer.finalPrice !== undefined ? { finalPrice: offer.finalPrice } : {}),
    },
    mainOffers: named(offer.mainOffers).map(row => pick(row, [...commercial, "price"])),
    bonuses: bonusDetails(offer.bonuses), guarantees: offer.guarantees.filter((g: any) => populated(g?.title)).map(guaranteeDetails),
    tierPackages: offer.tierPackages.map((tier: any) => ({
      ...pick(tier, ["id", "name", "tagline", "totalValue", ...pricing]), isRecommended: !!tier.isRecommended,
      features: (tier.features ?? []).filter(populated), bonuses: bonusDetails(tier.bonuses ?? []),
      ...(populated(tier.guarantee?.title) ? { guarantee: guaranteeDetails(tier.guarantee) } : {}),
    })),
    ...(orderBump ? { orderBump: pick(orderBump, [...commercial, "price", "normalPrice"]) } : {}),
    upsells: named(offer.upsells).map(row => pick(row, [...commercial, "normalPrice", "upsellPrice"])),
  } as OfferDetails;
  return { main, packages, extras, all, offerDetails, tiered: offer.structureType === "tiered" };
}

function sourceItem(role: Role, row: any, scope = ""): SourceItem {
  invariant(populated(row.id) && (role !== "bonus" || !/^(?:bonus-\d{1,3}|ai-bonus-\d+|legacy-tier-\d+-bonus-\d+)$/.test(row.id)),
    "Item legacy belum memiliki ID stabil. Simpan ulang item yang ambigu di editor sebelum ekspor.");
  return { key: JSON.stringify([scope, role, row.id]), title: row.name, description: text(row.description), role };
}

export async function prepareProductionPlan(project: any, reviews: TierReviews, mode: "approved" | "express" = "approved") {
  invariant(isUuid(project.ecosystemProjectId), "Identitas ekosistem proyek belum tersimpan.");
  const source = productionPlanSource(project, mode);
  // The V1 strategy/provenance projection remains the compatibility summary.
  const legacy = JSON.parse(await exportOfferHandoff({ ...project, productionHandoffs: undefined }, mode)).envelope as Envelope<Plan>;
  const saved: StoredPlan | undefined = project.productionPlan;
  const itemIds = { ...saved?.itemIds };
  const packageIds = { ...saved?.packageIds };
  const provenance = { ...legacy.payload.provenance };
  const sourcePath = mode === "express" ? "offerData.draft" : "offerData";
  const map = new Map(source.all.map(item => [item.key, item]));
  const items = new Map<string, Item>();
  const used = new Set<string>();
  const packages: Package[] = source.packages.map(pkg => {
    const review = reviews[pkg.key];
    invariant(!source.tiered || review?.signature === pkg.signature, "Review pemetaan item tier sebelum ekspor.");
    const mainKeys = source.tiered ? review.main : source.main.map(i => i.key);
    invariant(mainKeys.length && mainKeys.every(key => source.main.some(i => i.key === key)), "Pilih produk utama untuk setiap tier.");
    const placements = [...mainKeys, ...pkg.bonuses.map(i => i.key), ...source.extras.map(i => i.key)].map(key => {
      const entry = map.get(key)!;
      const shared = source.tiered && entry.role === "bonus" && Object.hasOwn(review.share, key) ? review.share[key] : key;
      const target = map.get(shared);
      invariant(target?.role === entry.role && target.title === entry.title && target.description === entry.description,
        "Aset bersama harus merujuk bonus lain dengan judul dan brief yang sama.");
      const targetOwner = source.packages.find(other => other.bonuses.some(bonus => bonus.key === shared));
      invariant(!targetOwner || !Object.hasOwn(reviews[targetOwner.key]?.share ?? {}, shared) ||
        reviews[targetOwner.key].share[shared] === shared, "Rujuk langsung bonus asal aset bersama.");
      used.add(key);
      const itemId = itemIds[shared] ??= crypto.randomUUID();
      const suggestedType = source.main.length === 1 && entry.role === "main" ? legacy.payload.offer.productType as Item["suggestedType"] : undefined;
      items.set(itemId, { itemId, title: target.title, description: target.description, ...(suggestedType ? { suggestedType } : {}) });
      provenance[`items.${itemId}.description`] = { sourcePath, status: target.description ? "source" : "unverified" };
      if (suggestedType) provenance[`items.${itemId}.suggestedType`] = legacy.payload.provenance["offer.productType"];
      return { itemId, role: entry.role, required: entry.role === "main" || entry.role === "bonus" };
    });
    const packageId = packageIds[pkg.key] ??= crypto.randomUUID();
    provenance[`packages.${packageId}.placements`] = { sourcePath: source.tiered ? "productionPlan.reviews" : sourcePath, status: "source" };
    if (pkg.priceText) provenance[`packages.${packageId}.priceText`] = { sourcePath, status: "source" };
    return { packageId, title: pkg.title, placements, ...(pkg.priceText ? { priceText: pkg.priceText } : {}) };
  });
  invariant(used.size === source.all.length, "Seluruh produk utama harus dipetakan ke setidaknya satu tier.");
  const activePrice = source.offerDetails.priceText;
  const { priceText: _projectedPrice, ...offer } = legacy.payload.offer;
  const base: Omit<Plan, "offerRevisionId"> = {
    ...legacy.payload, ecosystemProjectId: project.ecosystemProjectId,
    productionPlanId: saved?.id ?? crypto.randomUUID(), offerMode: mode === "express" ? "express_confirmed" : "approved",
    offer: { ...offer, ...(activePrice ? { priceText: activePrice } : {}) },
    items: [...items.values()], packages, offerDetails: source.offerDetails, provenance,
  };
  if (!activePrice) delete provenance["offer.priceText"];
  const signature = await fingerprint(base);
  const previous = saved?.revisions[saved.active];
  const envelope: Envelope<Plan> = previous?.signature === signature ? previous.envelope : {
    ...legacy, version, handoffId: crypto.randomUUID(),
    createdAt: new Date(Math.max(Date.now(), previous ? Date.parse(previous.envelope.createdAt) + 1 : 0)).toISOString(),
    payload: { ...base, offerRevisionId: crypto.randomUUID() },
  };
  validatePlan(envelope.payload);
  const raw = await wrap(envelope);
  return { raw, envelope, metadata: {
    id: base.productionPlanId, active: envelope.payload.offerRevisionId, itemIds, packageIds, reviews,
    revisions: { ...saved?.revisions, [envelope.payload.offerRevisionId]: { signature, envelope } },
  } satisfies StoredPlan };
}
