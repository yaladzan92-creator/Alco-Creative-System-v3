import { prepareProductionPlan, productionPlanSource, type StoredPlan } from "./productionPlan.ts";
import { canonical, fingerprint, invariant, readReport } from "./productionWire.ts";
import { getForgeReadiness } from "./forgeHandoff.ts";
import { contextFingerprint, offerCampaignContext, readOffer } from "./workflowData.ts";

export type IncomingReport = Awaited<ReturnType<typeof readReport>>;
type ResultEntry = { received: IncomingReport; confirmedAt: string; fingerprint: string; campaignKey?: string };
type ReportRecord = { latest: ResultEntry; history: Record<string, ResultEntry> };

export function verifyReportTarget(project: any, received: IncomingReport, explicitReplacement = false) {
  const report = received.envelope.payload;
  const plan = project?.productionPlan as StoredPlan | undefined;
  invariant(project?.ecosystemProjectId === report.ecosystemProjectId && plan?.id === report.productionPlanId &&
    (project.id === report.targetProject.id || explicitReplacement), "HOLD: Proyek asal atau binding ekosistem tidak cocok.");
  const sent = plan.revisions[report.offerRevisionId]?.envelope;
  invariant(sent?.handoffId === received.envelope.correlationId &&
    canonical(sent.payload) === canonical(report.offerSnapshot), "HOLD: Snapshot, revisi atau correlation ID tidak cocok dengan ekspor ACS.");
  return plan;
}

export function reportConflicts(project: any, received: IncomingReport) {
  const approved = readOffer(project);
  return (["priceText", "promise", "mainOffer"] as const).flatMap(field => {
    const original = received.envelope.payload.offerSnapshot.offer[field] ?? "";
    const current = approved?.[field] ?? "";
    return original === current ? [] : [{ field, original, current }];
  });
}

export function productionCheckpoint(project: any) {
  let source;
  try { source = productionPlanSource(project); } catch { source = null; }
  return canonical([project?.id, project?.ecosystemProjectId, project?.productionPlan, source, getForgeReadiness(project).result]);
}

function campaignKey(project: any) {
  return contextFingerprint([project.productionPlan?.active, productionCheckpoint(project)]);
}

export async function reportIsCurrent(project: any, received: IncomingReport, explicitReplacement = false) {
  const plan = verifyReportTarget(project, received, explicitReplacement);
  const original = received.envelope.payload;
  if (plan.active !== original.offerRevisionId || original.offerSnapshot.offerMode !== "approved") return false;
  try {
    const current = await prepareProductionPlan({ ...project, id: original.targetProject.id }, plan.reviews);
    return current.envelope.payload.offerRevisionId === original.offerRevisionId;
  } catch {
    return false;
  }
}

export const reportFingerprint = (report: IncomingReport) => {
  const { reportId, ...business } = report.envelope.payload;
  return fingerprint(business);
};

export function acceptProductionReport(project: any, received: IncomingReport, hash: string, confirmedAt: string,
  explicitReplacement = false, eligibleForAds = false) {
  verifyReportTarget(project, received, explicitReplacement);
  const envelope = received.envelope;
  const payload = envelope.payload;
  const key = JSON.stringify([envelope.sourceApp, payload.sourceProject.id, payload.productionPlanId, payload.offerRevisionId]);
  const records: Record<string, ReportRecord> = project.productionReports ?? {};
  const all = Object.values(records).flatMap(entry => Object.values(entry.history));
  for (const entry of all) {
    const previous = entry.received.envelope;
    invariant(previous.payload.productionPlanId !== payload.productionPlanId ||
      previous.payload.sourceProject.id === payload.sourceProject.id, "HOLD: Plan terhubung ke workspace APF berbeda.");
    if (previous.handoffId === envelope.handoffId || previous.payload.reportId === payload.reportId) {
      invariant(entry.received.checksum === received.checksum && previous.handoffId === envelope.handoffId &&
        previous.payload.reportId === payload.reportId, "HOLD: ID report digunakan untuk isi berbeda.");
      return project;
    }
  }
  const previous = records[key];
  const entry = { received, fingerprint: hash, confirmedAt, ...(eligibleForAds ? { campaignKey: campaignKey(project) } : {}) };
  const latest = previous?.latest.fingerprint === hash ? previous.latest : entry;
  if (previous && latest === entry) {
    invariant(Date.parse(envelope.createdAt) >= Date.parse(previous.latest.received.envelope.createdAt),
      "HOLD: Report lebih lama dari hasil yang sudah dikonfirmasi.");
  }
  return { ...project, productionReports: {
    ...records, [key]: { latest, history: { ...previous?.history, [payload.reportId]: entry } },
  } };
}

export function productionAdsOfferContext(project: any) {
  const commercial = offerCampaignContext(project);
  if (!project?.productionPlan) return commercial;
  const offer = commercial?.offer;
  const strategy = offer ? { title: offer.title, format: offer.format, mainOffer: offer.mainOffer,
    promise: offer.promise, priceText: offer.priceText } : null;
  const key = campaignKey(project);
  const records: Record<string, ReportRecord> = project.productionReports ?? {};
  const entry = Object.values(records).map(record => record.latest).find(item => item.campaignKey === key &&
    item.received.envelope.payload.offerRevisionId === project.productionPlan.active);
  if (!entry || !commercial) return { status: "strategy_only", strategy, production: { status: "not_confirmed_for_current_offer" } };
  const report = entry.received.envelope.payload;
  const results = new Map(report.results.filter(result => result.status === "ready").map(result => [result.itemId, result]));
  const packages = report.offerSnapshot.packages.filter(pkg => report.selectedPackageIds.includes(pkg.packageId)).map(pkg => ({
    title: pkg.title, priceText: pkg.priceText,
    items: pkg.placements.filter(p => results.has(p.itemId)).map(p => {
      const result = results.get(p.itemId)!;
      return { role: p.role, title: result.product?.title ?? report.offerSnapshot.items.find(item => item.itemId === p.itemId)?.title,
        scope: result.scope, productSummary: result.productSummary, fulfillment: result.fulfillment };
    }),
  }));
  return { status: "approved", strategy, production: { status: "confirmed_packages", packages } };
}

export function hasProductionReceipt(project: any, received: IncomingReport, currentResult = false) {
  const records: Record<string, ReportRecord> = project?.productionReports ?? {};
  return Object.values(records).some(record => {
    const entry = record.history[received.envelope.payload.reportId];
    return entry?.received.checksum === received.checksum && (!currentResult ||
      (record.latest.fingerprint === entry.fingerprint && record.latest.campaignKey === campaignKey(project)));
  });
}
