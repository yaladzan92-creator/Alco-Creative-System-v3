import { exportOfferHandoff, getForgeReadiness } from "./forgeHandoff.ts";
import { inferProductTypeFromText, isExternalProductText, normalizeProductionMode, normalizeSuggestedType } from "./productionCapabilities.ts";
import { canonical, fingerprint, invariant, isUuid, validatePlan, version, wrap,
  type Envelope, type Item, type OfferDetails, type Package, type Plan, type ProductionType, type Role } from "./productionWire.ts";
import { isLegacyBonusId, readOffer, rupiahAmount } from "./workflowData.ts";

type PlacementReview = { signature: string; main: string[]; share: Record<string, string> };
export type TierReviews = Record<string, PlacementReview>;
type ProvenanceEntry = { sourcePath: string; status: "source" | "fallback" | "unverified" };
type SourceItem = { key: string; title: string; description: string; role: Role; suggestedType?: ProductionType; external?: true };
type DraftPackage = { key: string; title: string; signature: string; bonuses: SourceItem[]; priceText?: string };
export type StoredPlan = {
  id: string; itemIds: Record<string, string>; packageIds: Record<string, string>; reviews: TierReviews;
  active: string; revisions: Record<string, { signature: string; envelope: Envelope<Plan> }>;
};

const text = (value: unknown) => typeof value === "string" ? value : "";
const populated = (value: unknown) => !!text(value).trim();
const named = (rows: any[]) => rows.filter(row => populated(row?.name));
const itemKey = (scope: string, role: Role, id: string) => JSON.stringify([scope, role, id]);
const stableId = (role: Role, id: unknown): id is string =>
  typeof id === "string" && !!id.trim() && (role !== "bonus" || !isLegacyBonusId(id.trim()));

export class OfferIdentityConflict extends Error {
  constructor(readonly items: string[]) {
    super("Identitas item Offer perlu diperiksa di editor Paket Penawaran.");
  }
}

export function recoverProductionItemIds(project: any, mode: "approved" | "express" = "approved") {
  const offer = readOffer(project, mode);
  invariant(offer, "Offer belum disetujui atau snapshot Express belum tersedia.");
  const source = mode === "express" ? project.offerData.draft : project.offerData;
  const selection = mode === "approved" ? offer.selection : source.selectedOption ?? source.selectedOffer ?? source.output?.selectedOption;
  const plan: StoredPlan | undefined = project.productionPlan;
  const aliases = new Map<string, string>();
  const conflicts = new Set<string>();
  const changed: Record<string, unknown> = {};
  const tiered = offer.structureType === "tiered";
  const packageTitle = text(offer.mainOffer) || "Paket utama";
  const tierTitles = offer.tierPackages.map((tier: any) => tier.name).filter(populated).join(", ");

  function recoverRows(rows: any[], stored: any[], role: Role, scope: string, title: string) {
    let migrated = false;
    const next = rows.map((row, index) => {
      const original = stored[index];
      if (!populated(row?.name)) return original;
      const label = `${row.name} (${title})`;
      const hasId = stableId(role, row.id);
      const duplicateId = populated(row.id) && rows.some((other, i) =>
        i !== index && populated(other?.name) && text(other.id).trim() === row.id.trim());
      const duplicateName = !hasId && rows.some((other, i) => i !== index &&
        text(other?.name).trim().toLocaleLowerCase("id") === row.name.trim().toLocaleLowerCase("id"));
      if (duplicateId || duplicateName) {
        conflicts.add(label);
        return original;
      }
      if (hasId) return original;
      const id = crypto.randomUUID();
      const oldKey = itemKey(scope, role, text(row.id));
      const wireId = plan?.itemIds[oldKey];
      if (wireId) {
        const prior = plan?.revisions[plan.active]?.envelope.payload.items.find(item => item.itemId === wireId);
        if (prior?.title !== row.name || prior?.description !== text(row.description)) {
          conflicts.add(label);
          return original;
        }
        aliases.set(oldKey, itemKey(scope, role, id));
      }
      migrated = true;
      return { ...(typeof original === "string" ? row : original), id };
    });
    return migrated ? next : stored;
  }

  const main = source.mainOffers ?? selection?.mainOffers;
  if (Array.isArray(main)) {
    const next = recoverRows(offer.mainOffers, main, "main", "", tiered ? tierTitles || packageTitle : packageTitle);
    if (next !== main) changed.mainOffers = next;
  }
  const bonuses = Array.isArray(source.bonuses) ? source.bonuses : selection?.bonuses;
  if (Array.isArray(bonuses)) {
    const next = recoverRows(offer.bonuses, bonuses, "bonus", "", tiered ? "Bonus penawaran umum" : packageTitle);
    if (next !== bonuses) changed.bonuses = next;
  }
  if (tiered) {
    const tiers = source.tierPackages ?? selection?.tierPackages;
    const next = offer.tierPackages.map((tier: any, index: number) => {
      const original = tiers[index];
      const title = text(tier.name) || `Paket ${index + 1}`;
      if (!populated(tier.id) || !populated(tier.name) ||
          offer.tierPackages.some((other: any, i: number) => i !== index && text(other.id).trim() === tier.id.trim())) {
        conflicts.add(title);
        return original;
      }
      if (!Array.isArray(original.bonuses)) return original;
      const bonuses = recoverRows(tier.bonuses, original.bonuses, "bonus", "tier:" + tier.id, title);
      return bonuses === original.bonuses ? original : { ...original, bonuses };
    });
    if (next.some((tier: any, i: number) => tier !== tiers[i])) changed.tierPackages = next;
  }
  if (offer.structureType === "upsell") {
    if (populated(offer.orderBump?.name)) {
      const bump = [offer.orderBump];
      const next = recoverRows(bump, bump, "bump", "", packageTitle);
      if (next !== bump) changed.orderBump = next[0];
    }
    const upsells = offer.upsells;
    const next = recoverRows(upsells, upsells, "upsell", "", packageTitle);
    if (next !== upsells) changed.upsells = next;
  }
  if (conflicts.size) throw new OfferIdentityConflict([...conflicts]);
  if (!Object.keys(changed).length) return project;

  const offerData = mode === "express" ? { ...project.offerData, draft: { ...source, ...changed } } : { ...source, ...changed };
  if (!plan || !aliases.size) return { ...project, offerData };
  const itemIds = { ...plan.itemIds };
  for (const [oldKey, newKey] of aliases) itemIds[newKey] = itemIds[oldKey];
  const keyFor = (key: string) => aliases.get(key) ?? key;
  const reviews = Object.fromEntries(Object.entries(plan.reviews).map(([key, review]) => [key, {
    ...review, main: review.main.map(keyFor),
    share: Object.fromEntries(Object.entries(review.share).map(([from, to]) => [keyFor(from), keyFor(to)])),
  }]));
  return { ...project, offerData, productionPlan: { ...plan, itemIds, reviews } };
}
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
  const sourcePath = mode === "express" ? "offerData.draft" : "offerData";
  const source = mode === "express" ? project.offerData?.draft : project.offerData;
  const legacyOffer = getForgeReadiness(project, mode).result;
  const legacyProductType = normalizeSuggestedType(legacyOffer.offer.productType);
  const legacyProductProvenance = legacyOffer.provenance["offer.productType"];
  const namedMain = named(offer.mainOffers);
  invariant(namedMain.length > 0, "Produk utama belum tersedia.");
  const typeProvenance = new Map<string, ProvenanceEntry>();

  const resolveItem = (role: Role, row: any, fieldPath: string, scope = "") => {
    const isExternal = normalizeProductionMode(row?.productionMode) === "external";
    const explicit = isExternal ? undefined : normalizeSuggestedType(row?.suggestedType);
    let suggestedType: ProductionType | undefined;
    let provenanceEntry: ProvenanceEntry | undefined;
    if (!isExternal) {
      if (explicit) {
        suggestedType = explicit;
        provenanceEntry = {
          sourcePath: fieldPath,
          status: mode === "express" && project.offerData?.output ? "unverified" : "source",
        };
      } else if (role === "main" && namedMain.length === 1 && legacyProductType && !isExternalProductText(row.name, row.description)) {
        suggestedType = legacyProductType;
        provenanceEntry = legacyProductProvenance ?? { sourcePath, status: "source" };
      } else {
        const inferred = inferProductTypeFromText(row.name, row.description);
        if (inferred) {
          suggestedType = inferred;
          provenanceEntry = { sourcePath: `${fieldPath}.inferred`, status: "fallback" };
        }
      }
    }
    const built = sourceItem(role, row, scope, suggestedType, isExternal);
    if (provenanceEntry) typeProvenance.set(built.key, provenanceEntry);
    return built;
  };

  const mainSourcePath = Array.isArray(source?.mainOffers) ? `${sourcePath}.mainOffers` : sourcePath;
  const bonusSourcePath = Array.isArray(source?.bonuses) ? `${sourcePath}.bonuses` : `${sourcePath}.selectedOption`;
  const main = namedMain.map((row: any) => resolveItem("main", row, mainSourcePath));
  const standardBonuses = named(offer.bonuses).map(row => resolveItem("bonus", row, bonusSourcePath));
  const orderBump = populated(offer.orderBump?.name) ? offer.orderBump : undefined;
  const extras = offer.structureType === "upsell" ? [
    ...(orderBump ? [resolveItem("bump", orderBump, `${sourcePath}.orderBump`)] : []),
    ...named(offer.upsells).map(row => resolveItem("upsell", row, `${sourcePath}.upsells`)),
  ] : [];
  const selection = offer.selection;
  // readOffer may format numeric legacy prices; carry only genuine text into priceText.
  const storedText = [selection?.pricing_strategy, selection?.price_point, source?.priceText].find(populated);
  const activeTier = offer.tierPackages.find((tier: any) => tier.isRecommended) ?? offer.tierPackages[0];
  const packages: DraftPackage[] = offer.structureType === "tiered"
    ? offer.tierPackages.map((tier: any) => {
      invariant(populated(tier.id) && populated(tier.name), "Lengkapi ID dan nama setiap tier.");
      const key = "tier:" + tier.id;
      const bonuses = named(tier.bonuses).map(row => resolveItem("bonus", row, `${sourcePath}.tierPackages`, key));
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
  return { main, packages, extras, all, offerDetails, tiered: offer.structureType === "tiered", typeProvenance };
}

function sourceItem(role: Role, row: any, scope = "", suggestedType?: ProductionType, isExternal = false): SourceItem {
  invariant(stableId(role, row.id),
    "Item legacy belum memiliki ID stabil. Simpan ulang item yang ambigu di editor sebelum ekspor.");
  return {
    key: itemKey(scope, role, row.id),
    title: row.name,
    description: text(row.description),
    role,
    ...(suggestedType ? { suggestedType } : {}),
    ...(isExternal ? { external: true } : {}),
  };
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
      invariant(
        target?.role === entry.role &&
          target.title === entry.title &&
          target.description === entry.description &&
          target.suggestedType === entry.suggestedType &&
          Boolean(target.external) === Boolean(entry.external),
        "Aset bersama harus merujuk bonus lain dengan judul, brief, dan format produk yang sama.",
      );
      const targetOwner = source.packages.find(other => other.bonuses.some(bonus => bonus.key === shared));
      invariant(!targetOwner || !Object.hasOwn(reviews[targetOwner.key]?.share ?? {}, shared) ||
        reviews[targetOwner.key].share[shared] === shared, "Rujuk langsung bonus asal aset bersama.");
      used.add(key);
      const itemId = itemIds[shared] ??= crypto.randomUUID();
      const suggestedType = target.suggestedType;
      items.set(itemId, { itemId, title: target.title, description: target.description, ...(suggestedType ? { suggestedType } : {}) });
      provenance[`items.${itemId}.description`] = { sourcePath, status: target.description ? "source" : "unverified" };
      if (suggestedType) {
        provenance[`items.${itemId}.suggestedType`] = source.typeProvenance.get(target.key) ?? { sourcePath, status: "source" };
      }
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
