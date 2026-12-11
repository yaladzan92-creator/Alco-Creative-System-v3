import React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { db, doc, getDoc, saveWorkflowProject } from "@/lib/firebase";
import { readOffer } from "@/lib/workflowData";
import { Link } from "react-router-dom";
import { getForgeReadiness } from "@/lib/forgeHandoff";
import { OfferIdentityConflict, prepareProductionPlan, productionPlanSource, recoverProductionItemIds, type TierReviews } from "@/lib/productionPlan";
import { canonical, invariant, isUuid } from "@/lib/productionWire";
import { toast } from "sonner";

const identityCheckpoint = (project: any) => canonical([project.offerData, project.productionPlan]);

async function persistRecoveredIds(current: any, mode: "approved" | "express") {
  const recovered = recoverProductionItemIds(current, mode);
  if (recovered === current) return current;
  const expected = identityCheckpoint(current);
  await saveWorkflowProject(current.id, latest => {
    invariant(identityCheckpoint(latest) === expected, "Offer telah berubah. Ulangi pemeriksaan ID sebelum ekspor.");
    return { ...latest, offerData: recovered.offerData, ...(recovered.productionPlan ? { productionPlan: recovered.productionPlan } : {}) };
  });
  const snapshot = await getDoc(doc(db, "projects", current.id));
  invariant(snapshot.exists() && identityCheckpoint(snapshot.data()) === identityCheckpoint(recovered),
    "ID item yang dipulihkan belum terverifikasi pada penyimpanan.");
  return { ...snapshot.data(), id: current.id };
}

export async function downloadProductionPlan(project: any, choices: TierReviews, mode: "approved" | "express" = "approved") {
  const current = await persistRecoveredIds(project, mode);
  const candidate = { ...current, ecosystemProjectId: current.ecosystemProjectId ?? crypto.randomUUID() };
  invariant(isUuid(candidate.ecosystemProjectId), "Identitas ekosistem proyek tidak valid.");
  const checkpoint = (value: any) => canonical([
      value.ecosystemProjectId, value.offerData, value.productionPlan, getForgeReadiness(value, mode).result,
  ]);
  const expected = checkpoint(current);
  const next = await prepareProductionPlan(candidate, choices, mode);
  const saved = await saveWorkflowProject(current.id, latest => {
    invariant(checkpoint(latest) === expected, "Offer telah berubah. Buka kembali review Production Plan.");
    return { ...latest, ecosystemProjectId: candidate.ecosystemProjectId, productionPlan: next.metadata };
  });
  invariant(canonical(saved.productionPlan) === canonical(next.metadata) &&
    saved.ecosystemProjectId === candidate.ecosystemProjectId, "Production Plan belum terverifikasi pada penyimpanan.");
  const url = URL.createObjectURL(new Blob([next.raw], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "alco-production-plan.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return saved;
}

export function ProductionPlanAction({ project }: { project: any }) {
  const [review, setReview] = React.useState<{ project: any; choices: TierReviews } | null>(null);
  const [conflicts, setConflicts] = React.useState<string[]>([]);
  const busy = React.useRef(false);
  const approved = readOffer(project);
  if (!project?.id || project.productStatus !== "no_product" || !approved) return null;
  const id = project.id;
  const source = review ? productionPlanSource(review.project) : null;
  const run = async (action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setConflicts([]);
    try { await action(); }
    catch (error) {
      if (error instanceof OfferIdentityConflict) setConflicts(error.items);
      else toast.error(error instanceof Error ? error.message : "Production Plan gagal diekspor.");
    }
    finally { busy.current = false; }
  };
  const exportPlan = async (current: any, choices: TierReviews) => {
    await downloadProductionPlan(current, choices);
    setReview(null);
  };
  const openPlan = (forceReview: boolean) => void run(async () => {
      const snapshot = await getDoc(doc(db, "projects", id));
      invariant(snapshot.exists(), "Proyek tidak ditemukan.");
      const current = await persistRecoveredIds({ ...snapshot.data(), id }, "approved");
      const model = productionPlanSource(current);
      const choices = current.productionPlan?.reviews ?? {};
      if (model.tiered && (forceReview || model.packages.some(pkg => choices[pkg.key]?.signature !== pkg.signature))) {
        setReview({ project: current, choices });
      } else await exportPlan(current, choices);
  });
  return <>
    <Button type="button" onClick={() => openPlan(false)}>Ekspor Production Plan</Button>
    {!!conflicts.length && <div role="alert" className="space-y-2 rounded-xl border border-amber-500/40 p-3 text-sm">
      <p>Identitas item belum bisa dipastikan. Periksa item dan paket berikut sebelum ekspor.</p>
      <ul className="list-disc pl-5">{conflicts.map(item => <li key={item}>{item}</li>)}</ul>
      <p>Jika item ganda adalah satu produk, sisakan satu entri. Jika berbeda, beri nama yang membedakan dan tambahkan entri baru melalui editor. Setujui kembali perubahan sebelum ekspor.</p>
      <Button asChild variant="outline" size="sm"><Link to={`/wizard/${encodeURIComponent(id)}?step=6`}>Buka editor Paket Penawaran</Link></Button>
    </div>}
    {approved.structureType === "tiered" && <Button type="button" variant="ghost" onClick={() => openPlan(true)}>Tinjau pemetaan</Button>}
    <Dialog open={!!review} onOpenChange={open => { if (!open && !busy.current) setReview(null); }}>
      <DialogContent className="max-h-[85vh] overflow-auto">
        <DialogTitle>Pemetaan item per tier</DialogTitle>
        <DialogDescription>Pilih produk utama setiap tier dan konfirmasi bonus yang benar-benar memakai aset bersama.</DialogDescription>
        {review && source?.packages.map(pkg => {
          const selected = review.choices[pkg.key] ?? { signature: "", main: [], share: {} };
          const needsReview = selected.signature !== pkg.signature;
          const update = (choice: typeof selected) => setReview(current => current && { ...current,
            choices: { ...current.choices, [pkg.key]: choice },
          });
          return <fieldset key={pkg.key} className="space-y-2 rounded border p-3">
            <legend>{pkg.title}</legend>
            {!needsReview ? <Button type="button" variant="ghost" onClick={() => update({ ...selected, signature: "" })}>Edit pemetaan terkonfirmasi</Button> : <>
              {source.main.map(item => <label key={item.key} className="block">
                <input type="checkbox" checked={selected.main.includes(item.key)} onChange={event =>
                  update({ ...selected, main: event.target.checked ? [...selected.main, item.key] : selected.main.filter(key => key !== item.key) })} />
                {" "}{item.title}
              </label>)}
              {pkg.bonuses.map(item => {
                const sameNameDiffType = source.packages
                  .filter(other => other.key !== pkg.key)
                  .some(other => other.bonuses.some(candidate =>
                    candidate.title === item.title &&
                    candidate.description === item.description &&
                    (candidate.suggestedType !== item.suggestedType || Boolean(candidate.external) !== Boolean(item.external))
                  ));
                const compatibleCandidates = source.packages
                  .filter(other => other.key !== pkg.key)
                  .flatMap(other =>
                    other.bonuses
                      .filter(candidate =>
                        candidate.title === item.title &&
                        candidate.description === item.description &&
                        candidate.suggestedType === item.suggestedType &&
                        Boolean(candidate.external) === Boolean(item.external)
                      )
                      .map(candidate => ({ pkgTitle: other.title, candidate }))
                  );
                const currentShare = selected.share[item.key] ?? "";
                const validValue = compatibleCandidates.some(({ candidate }) => candidate.key === currentShare) ? currentShare : "";
                return <div key={item.key} className="space-y-1">
                  <label className="block">{item.title}
                    <select className="ml-2 border" value={validValue} onChange={event => {
                      const share = { ...selected.share };
                      if (event.target.value) share[item.key] = event.target.value;
                      else delete share[item.key];
                      update({ ...selected, share });
                    }}>
                      <option value="">Aset terpisah</option>
                      {compatibleCandidates.map(({ pkgTitle, candidate }) => (
                        <option key={candidate.key} value={candidate.key}>{pkgTitle} · {candidate.title}</option>
                      ))}
                    </select>
                  </label>
                  {sameNameDiffType && (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Bonus serupa pada tier lain memiliki format produk berbeda sehingga tidak dapat digabung sebagai aset bersama.
                    </p>
                  )}
                </div>;
              })}
              <Button type="button" variant="outline" disabled={!selected.main.length}
                onClick={() => {
                  const cleanedShare = Object.fromEntries(
                    Object.entries(selected.share).filter(([fromKey, targetKey]) => {
                      const entry = pkg.bonuses.find(b => b.key === fromKey);
                      if (!entry) return false;
                      return source.packages.some(other =>
                        other.key !== pkg.key &&
                        other.bonuses.some(candidate =>
                          candidate.key === targetKey &&
                          candidate.title === entry.title &&
                          candidate.description === entry.description &&
                          candidate.suggestedType === entry.suggestedType &&
                          Boolean(candidate.external) === Boolean(entry.external)
                        )
                      );
                    })
                  );
                  update({ ...selected, share: cleanedShare, signature: pkg.signature });
                }}>Konfirmasi pemetaan tier</Button>
            </>}
          </fieldset>;
        })}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => { if (!busy.current) setReview(null); }}>Batal</Button>
          <Button type="button" disabled={!review || !source || source.packages.some(pkg => review.choices[pkg.key]?.signature !== pkg.signature)}
            onClick={() => review && void run(() => exportPlan(review.project, review.choices))}>Simpan dan unduh</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
