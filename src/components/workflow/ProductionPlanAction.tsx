import React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { db, doc, getDoc, saveWorkflowProject } from "@/lib/firebase";
import { readOffer } from "@/lib/workflowData";
import { getForgeReadiness } from "@/lib/forgeHandoff";
import { prepareProductionPlan, productionPlanSource, type TierReviews } from "@/lib/productionPlan";
import { canonical, invariant, isUuid } from "@/lib/productionWire";
import { toast } from "sonner";

export async function downloadProductionPlan(current: any, choices: TierReviews, mode: "approved" | "express" = "approved") {
  const candidate = { ...current, ecosystemProjectId: current.ecosystemProjectId ?? crypto.randomUUID() };
  invariant(isUuid(candidate.ecosystemProjectId), "Identitas ekosistem proyek tidak valid.");
  const checkpoint = (value: any) => canonical([
    value.ecosystemProjectId, value.productionPlan, productionPlanSource(value, mode), getForgeReadiness(value, mode).result,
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
  const busy = React.useRef(false);
  const approved = readOffer(project);
  if (!project?.id || project.productStatus !== "no_product" || !approved) return null;
  const id = project.id;
  const source = review ? productionPlanSource(review.project) : null;
  const run = async (action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try { await action(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Production Plan gagal diekspor."); }
    finally { busy.current = false; }
  };
  const exportPlan = async (current: any, choices: TierReviews) => {
    await downloadProductionPlan(current, choices);
    setReview(null);
  };
  const openPlan = (forceReview: boolean) => void run(async () => {
      const snapshot = await getDoc(doc(db, "projects", id));
      invariant(snapshot.exists(), "Proyek tidak ditemukan.");
      const current = { ...snapshot.data(), id };
      const model = productionPlanSource(current);
      const choices = current.productionPlan?.reviews ?? {};
      if (model.tiered && (forceReview || model.packages.some(pkg => choices[pkg.key]?.signature !== pkg.signature))) {
        setReview({ project: current, choices });
      } else await exportPlan(current, choices);
  });
  return <>
    <Button type="button" onClick={() => openPlan(false)}>Ekspor Production Plan</Button>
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
              {pkg.bonuses.map(item => <label key={item.key} className="block">{item.title}
                <select className="ml-2 border" value={selected.share[item.key] ?? ""} onChange={event => {
                  const share = { ...selected.share };
                  if (event.target.value) share[item.key] = event.target.value;
                  else delete share[item.key];
                  update({ ...selected, share });
                }}>
                  <option value="">Aset terpisah</option>
                  {source.packages.filter(other => other.key !== pkg.key).flatMap(other =>
                    other.bonuses.filter(candidate => candidate.title === item.title && candidate.description === item.description)
                      .map(candidate => <option key={candidate.key} value={candidate.key}>{other.title} · {candidate.title}</option>))}
                </select>
              </label>)}
              <Button type="button" variant="outline" disabled={!selected.main.length}
                onClick={() => update({ ...selected, signature: pkg.signature })}>Konfirmasi pemetaan tier</Button>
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
