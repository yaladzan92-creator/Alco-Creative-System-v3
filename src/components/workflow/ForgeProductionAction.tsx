import { Button } from "@/components/ui/button";
import { exportOfferHandoff, getForgeReadiness } from "@/lib/forgeHandoff";
import { toast } from "sonner";
import { ProductionPlanAction } from "./ProductionPlanAction";

export async function downloadForgeOffer(project: unknown, mode: "approved" | "express" = "approved") {
  const raw = await exportOfferHandoff(project, mode);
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
  const plan = mode === "approved" && <ProductionPlanAction project={project} />;
  if (completed) return plan;
  if (!ready) return <p className="text-xs text-muted-foreground">Data produksi yang diperlukan: {missing.map(field => labels[field]).join(", ")}.</p>;
  return <>{plan}<Button type="button" variant="outline" disabled={disabled} onClick={async () => {
    try { await (onExport ? onExport() : downloadForgeOffer(project, mode)); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Offer tidak dapat diekspor."); }
  }}>Buat Produk di APF</Button></>;
}
