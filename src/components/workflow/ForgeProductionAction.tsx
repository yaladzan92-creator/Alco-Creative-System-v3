import { Button } from "@/components/ui/button";
import { exportOfferHandoff, getForgeReadiness } from "@/lib/forgeHandoff";
import { toast } from "sonner";
import { ProductionPlanAction } from "./ProductionPlanAction";

async function downloadLegacyForgeOffer(project: unknown) {
  const raw = await exportOfferHandoff(project);
  const href = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = "alco-offer-to-forge.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

const labels: Record<string, string> = {
  "sourceProject.id": "ID proyek", "sourceProject.name": "nama proyek", "brand.name": "brand",
  "brand.niche": "niche/topik", "audience.primary": "target audiens",
  "audience.painPoints": "masalah audiens", "offer.title": "judul produk",
  "offer.mainOffer": "penawaran utama", "offer.priceText": "harga",
  "offer.promise/context.benefits": "manfaat/transformasi",
};

export function ForgeProductionAction({ project, onExport, disabled, mode = "approved" }: {
  project: unknown;
  onExport?: () => Promise<void>;
  disabled?: boolean;
  mode?: "approved" | "express";
}) {
  const { eligible, completed, missing, ready } = getForgeReadiness(project, mode);
  if (!eligible) return null;
  if (completed) return mode === "approved" ? <ProductionPlanAction project={project} /> : null;
  if (!ready) return <p className="text-xs text-muted-foreground">Data produksi yang diperlukan: {missing.map(field => labels[field]).join(", ")}.</p>;
  if (mode === "express") return <Button type="button" disabled={disabled} onClick={async () => {
    try { await onExport?.(); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Offer tidak dapat diekspor."); }
  }}>Ekspor Production Plan</Button>;
  return <div className="space-y-2">
    <ProductionPlanAction project={project} />
    <details className="text-xs text-muted-foreground">
      <summary className="cursor-pointer">Kompatibilitas APF lama</summary>
      <Button type="button" variant="ghost" size="sm" onClick={async () => {
        try { await downloadLegacyForgeOffer(project); }
        catch (error) { toast.error(error instanceof Error ? error.message : "Offer legacy tidak dapat diekspor."); }
      }}>Unduh Offer V1.0 (legacy)</Button>
    </details>
  </div>;
}
