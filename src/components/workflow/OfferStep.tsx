import { formatCapabilityPromptContext, normalizeProductionMode, normalizeSuggestedType } from "@/lib/productionCapabilities";
import { readOffer, readOfferDraft, rupiahAmount } from "@/lib/workflowData";
import React from "react";
import { 
  Gift, 
  Sparkles, 
  Brain, 
  CheckCircle2, 
  Zap, 
  ShieldCheck, 
  Plus, 
  Trash2, 
  Tag, 
  Calculator, 
  Package, 
  Clock, 
  ArrowRight,
  Flame,
  Check,
  RotateCcw,
  ShoppingBag,
  Layers,
  GitFork,
  LayoutGrid
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { generateAIContent, AGENT_PROMPTS } from "@/services/aiService";
import { toast } from "sonner";
import { buildRevisionPromptContext } from "@/utils/revisionPromptHelper";
import StepWrapper from "./StepWrapper";
import SmartInput from "./SmartInput";
import StepAiDraftBar from "./StepAiDraftBar";
import { cn } from "@/lib/utils";

import { 
  OfferStructureType, 
  MainOfferItem, 
  BonusItem, 
  GuaranteeItem, 
  PricingStructure, 
  TierPackage, 
  OrderBumpItem, 
  UpsellItem,
  formatRp
} from "@/types/offer";

import SingleOfferForm from "./offer/SingleOfferForm";
import TieredPackagesForm from "./offer/TieredPackagesForm";
import UpsellFunnelForm from "./offer/UpsellFunnelForm";
import LiveOfferPreview from "./offer/LiveOfferPreview";

export default function OfferStep({ project, onSave }: any) {
  const [loading, setLoading] = React.useState(false);
  const [extraContext, setExtraContext] = React.useState("");
  const source = React.useMemo(() => {
    const offer = readOffer(project, "editor")!;
    return { ...offer, pricing: { ...offer.pricing, finalPrice: offer.structureType === "tiered" ? offer.pricing.finalPrice : offer.finalPrice ?? 0 } };
  }, [project?.id, project?.offerData, project?.initialProductData]);
  const [structureType, setStructureType] = React.useState<OfferStructureType>(source.structureType);
  const [mainOffers, setMainOffers] = React.useState<MainOfferItem[]>(source.mainOffers);
  const [bonuses, setBonuses] = React.useState<BonusItem[]>(source.bonuses);
  const [guarantees, setGuarantees] = React.useState<GuaranteeItem[]>(source.guarantees);
  const [pricing, setPricing] = React.useState<PricingStructure>(source.pricing);
  const [tierPackages, setTierPackages] = React.useState<TierPackage[]>(source.tierPackages);
  const [orderBump, setOrderBump] = React.useState<OrderBumpItem>(source.orderBump);
  const [upsells, setUpsells] = React.useState<UpsellItem[]>(source.upsells);

  React.useEffect(() => {
    setStructureType(source.structureType);
    setMainOffers(source.mainOffers);
    setBonuses(source.bonuses);
    setGuarantees(source.guarantees);
    setPricing(source.pricing);
    setTierPackages(source.tierPackages);
    setOrderBump(source.orderBump);
    setUpsells(source.upsells);
  }, [source]);

  // AI Generator based on selected structureType
  const handleAIGenerate = async () => {
    setLoading(true);
    try {
      const context = `
NAMA PROYEK: ${project?.name || "Digital Marketing Offer"}
DESKRIPSI: ${project?.description || ""}
AUDIENCE TARGET: ${project?.targetAudience || JSON.stringify(project?.painPointData?.selectedOption || {})}
POSITIONING: ${JSON.stringify(project?.positioningData?.selectedOption || {})}
STRUKTUR YANG DIINGINKAN: ${structureType.toUpperCase()}
EXTRA CONTEXT: ${extraContext || "Buat penawaran yang sangat persuasif, harga realistis rupiah, bonus bernilai nyata, dan garansi kuat."}
${formatCapabilityPromptContext()}
      `;

      let prompt = "";
      if (structureType === "single") {
        prompt = `
Hasilkan struktur Single Offer Stack dalam format JSON:
{
  "mainOffers": [
    { "name": "...", "description": "...", "price": 299000, "suggestedType": "ebook | workbook | checklist | sop | prompt-pack | template-pack | mini-course | lead-magnet | null" }
  ],
  "bonuses": [
    { "name": "...", "description": "...", "value": 99000, "suggestedType": "checklist | template-pack | workbook | prompt-pack | null" },
    { "name": "...", "description": "...", "value": 149000, "suggestedType": "template-pack | checklist | null" }
  ],
  "guarantees": [
    { "title": "Garansi 100% Kepuasan & Uang Kembali", "duration": "30 Hari", "description": "..." }
  ],
  "pricing": {
    "normalPrice": 299000,
    "discountType": "percentage",
    "discountValue": 50,
    "finalPrice": 149000,
    "urgencyNote": "Harga Promo Spesial Hanya untuk 50 Pembeli Pertama",
    "ctaText": "Ambil Paket Penawaran Spesial Sekarang 👉"
  }
}
Kembalikan HANYA JSON murni tanpa markdown pembuka/penutup.
        `;
      } else if (structureType === "tiered") {
        prompt = `
Hasilkan struktur Tiered Packages (minimal 3 tingkatan paket: Starter, Pro, Complete/VIP) dalam format JSON:
{
  "tierPackages": [
    {
      "name": "Paket Starter",
      "tagline": "...",
      "isRecommended": false,
      "features": ["Fitur 1", "Fitur 2", "Fitur 3"],
      "bonuses": [{ "name": "...", "description": "...", "value": 49000, "suggestedType": "checklist | template-pack | workbook | null" }],
      "guarantee": { "title": "Garansi 14 Hari", "duration": "14 Hari", "description": "..." },
      "totalValue": 299000,
      "normalPrice": 199000,
      "discountType": "percentage",
      "discountValue": 50,
      "finalPrice": 99000,
      "ctaText": "Pilih Paket Starter 👉"
    },
    {
      "name": "Paket Pro (Paling Populer)",
      "tagline": "...",
      "isRecommended": true,
      "features": ["Semua fitur Starter", "Fitur Pro 1", "Fitur Pro 2", "Fitur Pro 3"],
      "bonuses": [{ "name": "...", "description": "...", "value": 99000, "suggestedType": "workbook | template-pack | null" }, { "name": "...", "description": "...", "value": 149000, "suggestedType": "template-pack | prompt-pack | null" }],
      "guarantee": { "title": "Garansi 30 Hari Uang Kembali", "duration": "30 Hari", "description": "..." },
      "totalValue": 599000,
      "normalPrice": 399000,
      "discountType": "percentage",
      "discountValue": 50,
      "finalPrice": 199000,
      "ctaText": "Ambil Paket Pro Sekarang 👉"
    },
    {
      "name": "Paket VIP / Masterclass",
      "tagline": "...",
      "isRecommended": false,
      "features": ["Semua fitur Pro", "1-on-1 Konsultasi", "Akses VIP Circle"],
      "bonuses": [{ "name": "...", "description": "...", "value": 299000, "suggestedType": null }],
      "guarantee": { "title": "Garansi 60 Hari Kepuasan Penuh", "duration": "60 Hari", "description": "..." },
      "totalValue": 1199000,
      "normalPrice": 799000,
      "discountType": "percentage",
      "discountValue": 40,
      "finalPrice": 479000,
      "ctaText": "Daftar Paket VIP Sekarang 👉"
    }
  ]
}
Kembalikan HANYA JSON murni tanpa markdown pembuka/penutup.
        `;
      } else {
        prompt = `
Hasilkan struktur Main Offer + Order Bump + Upsells dalam format JSON:
{
  "mainOffers": [
    { "name": "...", "description": "...", "price": 299000, "suggestedType": "ebook | workbook | mini-course | template-pack | null" }
  ],
  "pricing": {
    "normalPrice": 299000,
    "discountType": "percentage",
    "discountValue": 50,
    "finalPrice": 149000,
    "urgencyNote": "Harga Promo Spesial Terbatas",
    "ctaText": "Beli Sekarang 👉"
  },
  "orderBump": {
    "name": "...",
    "description": "...",
    "price": 49000,
    "normalPrice": 149000,
    "suggestedType": "checklist | template-pack | prompt-pack | null"
  },
  "upsells": [
    {
      "name": "...",
      "description": "...",
      "normalPrice": 499000,
      "upsellPrice": 199000,
      "suggestedType": "workbook | mini-course | null"
    }
  ]
}
Kembalikan HANYA JSON murni tanpa markdown pembuka/penutup.
        `;
      }

      const response = await generateAIContent(
        `${context}\n\n${prompt}`,
        AGENT_PROMPTS.STEP_6_OFFER || AGENT_PROMPTS.OFFER
      );

      let cleanRes = response.trim();
      if (cleanRes.startsWith("```json")) {
        cleanRes = cleanRes.replace(/^```json/, "").replace(/```$/, "").trim();
      } else if (cleanRes.startsWith("```")) {
        cleanRes = cleanRes.replace(/^```/, "").replace(/```$/, "").trim();
      }

      const parsed = JSON.parse(cleanRes);

      const recommendation = Array.isArray(parsed.options) ? parsed.options[0] : parsed;
      if (!recommendation || typeof recommendation !== "object") throw new Error("Draft offer kosong.");
      const draft = readOfferDraft({ offerData: recommendation });
      if (Array.isArray(recommendation.mainOffers)) setMainOffers(draft.mainOffers.map((item: any, index: number) => {
        const productionMode = normalizeProductionMode(item.productionMode);
        const suggestedType = productionMode ? undefined : normalizeSuggestedType(item.suggestedType);
        return {
          id: item.id || "ai-main-" + index, name: item.name || "", description: item.description || "",
          price: rupiahAmount(item.price) ?? 0,
          ...(productionMode ? { productionMode } : {}),
          ...(suggestedType ? { suggestedType } : {}),
        };
      }));
      if (Array.isArray(recommendation.bonuses)) setBonuses(draft.bonuses.map((item: any, index: number) => ({
        ...item, id: item.id || "ai-bonus-" + index, value: rupiahAmount(item.value) ?? 0,
      })));
      if (Array.isArray(recommendation.guarantees)) setGuarantees(draft.guarantees.map((item: any, index: number) => ({
        ...item, id: item.id || "ai-guarantee-" + index, duration: item.duration || "", description: item.description || "",
      })));
      if (recommendation.pricing) setPricing(prev => ({
        ...prev,
        finalPrice: prev.finalPrice || draft.pricing.finalPrice,
        urgencyNote: prev.urgencyNote || draft.pricing.urgencyNote,
        ctaText: prev.ctaText || draft.pricing.ctaText,
      }));
      if (Array.isArray(recommendation.tierPackages)) setTierPackages(draft.tierPackages.map((item: any, index: number) => ({
        id: item.id || "ai-tier-" + index, name: item.name || "", tagline: item.tagline || "",
        isRecommended: !!item.isRecommended, features: Array.isArray(item.features) ? item.features : [],
        bonuses: Array.isArray(item.bonuses) ? item.bonuses.map((bonus: BonusItem) => ({
          ...bonus, id: bonus.id || crypto.randomUUID(),
        })) : [],
        guarantee: item.guarantee || { id: "", title: "", duration: "", description: "" },
        totalValue: rupiahAmount(item.totalValue) ?? 0, normalPrice: rupiahAmount(item.normalPrice) ?? 0,
        discountType: item.discountType === "fixed" ? "fixed" : "percentage",
        discountValue: rupiahAmount(item.discountValue) ?? 0, finalPrice: rupiahAmount(item.finalPrice) ?? 0,
        ctaText: item.ctaText || "",
      })));
      if (recommendation.orderBump) setOrderBump({ ...draft.orderBump, id: "ai-bump" });
      if (Array.isArray(recommendation.upsells)) setUpsells(draft.upsells.map((item: any, index: number) => ({
        ...item, id: item.id || "ai-upsell-" + index,
      })));

      toast.success("Rekomendasi Penawaran berhasil dibuat!");
    } catch (err: any) {
      console.error(err);
      toast.error("Gagal men-generate penawaran AI, silakan gunakan form manual.");
    } finally {
      setLoading(false);
    }
  };

  const [saving, setSaving] = React.useState(false);
  async function handleSaveStep(approve: boolean) {
    if (saving) return;
    const namedMain = mainOffers.filter(item => item.name?.trim());
    const namedBonuses = bonuses.filter(item => item.name?.trim());
    const namedGuarantees = guarantees.filter(item => item.title?.trim());
    const activeTier = structureType === "tiered" ? tierPackages.find(t => t.isRecommended) ?? tierPackages[0] : undefined;
    const price = activeTier?.finalPrice ?? pricing.finalPrice;
    const name = activeTier?.name || namedMain[0]?.name;
    if (approve && (!name || !Number.isSafeInteger(price) || price <= 0 ||
        (structureType === "tiered" && !activeTier))) {
      toast.error("Lengkapi penawaran utama dan isi satu harga jual numerik sebelum menyetujui.");
      return;
    }
    const original = source.priceText;
    const priceText = price > 0
      ? (rupiahAmount(original) === price ? original : "Rp " + formatRp(price))
      : original;
    const draft = { structureType, mainOffers, bonuses, guarantees, pricing, tierPackages, orderBump, upsells, priceText,
      productName: source.title, productFormat: source.format };
    setSaving(true);
    try {
      if (!approve) {
        if (await onSave?.({ draft }, false)) toast.success("Draft penawaran disimpan.");
        return;
      }
      const sellingBonuses = activeTier ? activeTier.bonuses.filter(b => b.name?.trim()) : namedBonuses;
      const sellingGuarantees = activeTier ? (activeTier.guarantee?.title?.trim() ? [activeTier.guarantee] : []) : namedGuarantees;
      const productName = source.title || namedMain[0]?.name || name;
      await onSave?.({ ...draft, draft: null, mainOffers: namedMain, bonuses: namedBonuses, guarantees: namedGuarantees,
        orderBump: orderBump.name?.trim() ? orderBump : null, upsells: upsells.filter(item => item.name?.trim()),
        selectedOption: { structureType, product_name: productName, ...(source.format ? { product_type: source.format } : {}),
          main_offer: name, price, pricing: price,
          price_point: priceText, pricing_strategy: priceText, bonuses: sellingBonuses.map(b => b.name),
          ...(sellingGuarantees.length ? { guarantee: sellingGuarantees[0].title } : {}), guarantees: sellingGuarantees,
          urgency: pricing.urgencyNote, cta: activeTier?.ctaText || pricing.ctaText,
          ...(project?.initialProductData?.mainBenefit ? { promise: project.initialProductData.mainBenefit } : {}),
          deliverables: namedMain.map(m => m.name), benefits: namedMain.map(m => m.description).filter(Boolean),
          tierPackages, orderBump: orderBump.name?.trim() ? orderBump : null, upsells: upsells.filter(item => item.name?.trim()) },
      }, true);
    } finally {
      setSaving(false);
    }
  }


  return (
    <StepWrapper
      loading={loading || saving}
      onGenerate={handleAIGenerate}
      onFixAndContinue={() => void handleSaveStep(true)}
      onSaveProject={() => void handleSaveStep(false)}
      hasResult={true}
      activeStep={6}
    >
      <div className="space-y-10">
        {source.priceText && rupiahAmount(source.priceText) === undefined && <p role="status" className="text-sm text-muted-foreground">
          Harga sumber: {source.priceText}. Isi satu harga jual numerik sebelum melakukan perhitungan atau menyetujui.
        </p>}
        {/* Level 1: Step-Level AI Draft Fill with Preview & Confirmation */}
        <StepAiDraftBar
          stepNumber={6}
          stepName="Paket Penawaran & Pricing"
          project={project}
          currentValues={{
            mainOfferName: mainOffers[0]?.name || "",
            mainOfferDesc: mainOffers[0]?.description || "",
            bonus1Name: bonuses[0]?.name || "",
            bonus1Desc: bonuses[0]?.description || "",
            guaranteeName: guarantees[0]?.title || "",
            guaranteeDesc: guarantees[0]?.description || "",
            urgencyNote: pricing.urgencyNote || "",
            ctaText: pricing.ctaText || ""
          }}
          fieldLabels={{
            mainOfferName: "Nama Produk / Paket Utama",
            mainOfferDesc: "Deskripsi Singkat Penawaran Utama",
            bonus1Name: "Nama Bonus Utama",
            bonus1Desc: "Deskripsi Manfaat Bonus",
            guaranteeName: "Nama Garansi Bebas Risiko",
            guaranteeDesc: "Ketentuan Garansi",
            urgencyNote: "Trigger Urgensi / Batas Promo",
            ctaText: "Teks Tombol CTA Menarik"
          }}
          extraInstruction={formatCapabilityPromptContext()}
          onApplyAll={(newVals) => {
            if (newVals.mainOfferName || newVals.mainOfferDesc) {
              setMainOffers(prev => [
                {
                  ...prev[0],
                  id: prev[0]?.id || "draft-main", price: prev[0]?.price ?? 0,
                  name: newVals.mainOfferName || prev[0]?.name || "",
                  description: newVals.mainOfferDesc || prev[0]?.description || ""
                },
                ...prev.slice(1)
              ]);
            }
            if (newVals.bonus1Name || newVals.bonus1Desc) {
              setBonuses(prev => [
                {
                  ...prev[0],
                  id: prev[0]?.id || "draft-bonus", value: prev[0]?.value ?? 0,
                  name: newVals.bonus1Name || prev[0]?.name || "",
                  description: newVals.bonus1Desc || prev[0]?.description || ""
                },
                ...prev.slice(1)
              ]);
            }
            if (newVals.guaranteeName || newVals.guaranteeDesc) {
              setGuarantees(prev => [
                {
                  id: prev[0]?.id || "draft-guarantee", duration: prev[0]?.duration || "",
                  title: newVals.guaranteeName || prev[0]?.title || "",
                  description: newVals.guaranteeDesc || prev[0]?.description || ""
                },
                ...prev.slice(1)
              ]);
            }
            if (newVals.urgencyNote || newVals.ctaText) {
              setPricing(prev => ({
                ...prev,
                urgencyNote: newVals.urgencyNote || prev.urgencyNote,
                ctaText: newVals.ctaText || prev.ctaText
              }));
            }
          }}
        />

        {/* ========================================================= */}
        {/* 1. TOP SELECTOR: PILIH STRUKTUR PENAWARAN */}
        {/* ========================================================= */}
        <div className="p-6 md:p-8 bg-card rounded-3xl border border-border shadow-sm space-y-5">
          <div>
            <span className="text-[10px] font-black uppercase tracking-wider text-primary px-2.5 py-1 rounded-full bg-primary/10">
              Langkah 1: Tentukan Model Penawaran
            </span>
            <h3 className="text-base md:text-lg font-heading font-black text-foreground mt-2">
              Pilih Struktur Penawaran (Offer Structure)
            </h3>
            <p className="text-xs text-muted-foreground font-medium">
              Sesuaikan arsitektur penawaran dengan tujuan konversi landing page Anda.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Card 1: Single Offer */}
            <button
              type="button"
              onClick={() => setStructureType("single")}
              className={cn(
                "p-5 rounded-2xl border-2 text-left transition-all relative space-y-3 cursor-pointer",
                structureType === "single"
                  ? "bg-primary/5 border-primary shadow-md ring-2 ring-primary/20"
                  : "bg-secondary/30 border-border hover:border-primary/40 hover:bg-secondary/60"
              )}
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                  <Package className="w-5 h-5" />
                </div>
                {structureType === "single" && (
                  <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-black">
                    ✓
                  </span>
                )}
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h4 className="text-sm font-heading font-black text-foreground">
                    1. Single Offer
                  </h4>
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                    Default
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground font-medium mt-1 leading-relaxed">
                  1 paket penawaran utama dengan tumpukan bonus, garansi kuat, dan harga promo coret.
                </p>
              </div>
            </button>

            {/* Card 2: Tiered Packages */}
            <button
              type="button"
              onClick={() => setStructureType("tiered")}
              className={cn(
                "p-5 rounded-2xl border-2 text-left transition-all relative space-y-3 cursor-pointer",
                structureType === "tiered"
                  ? "bg-indigo-500/5 border-indigo-500 shadow-md ring-2 ring-indigo-500/20"
                  : "bg-secondary/30 border-border hover:border-indigo-500/40 hover:bg-secondary/60"
              )}
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/10 flex items-center justify-center text-indigo-600">
                  <Layers className="w-5 h-5" />
                </div>
                {structureType === "tiered" && (
                  <span className="w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-black">
                    ✓
                  </span>
                )}
              </div>
              <div>
                <h4 className="text-sm font-heading font-black text-foreground">
                  2. Tiered Packages
                </h4>
                <p className="text-[11px] text-muted-foreground font-medium mt-1 leading-relaxed">
                  2-3 pilihan paket bertingkat (misal: Starter, Pro, VIP) dengan tabel perbandingan harga & badge rekomendasi.
                </p>
              </div>
            </button>

            {/* Card 3: Main Offer + Upsell / Order Bump */}
            <button
              type="button"
              onClick={() => setStructureType("upsell")}
              className={cn(
                "p-5 rounded-2xl border-2 text-left transition-all relative space-y-3 cursor-pointer",
                structureType === "upsell"
                  ? "bg-amber-500/5 border-amber-500 shadow-md ring-2 ring-amber-500/20"
                  : "bg-secondary/30 border-border hover:border-amber-500/40 hover:bg-secondary/60"
              )}
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-600">
                  <GitFork className="w-5 h-5" />
                </div>
                {structureType === "upsell" && (
                  <span className="w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center text-xs font-black">
                    ✓
                  </span>
                )}
              </div>
              <div>
                <h4 className="text-sm font-heading font-black text-foreground">
                  3. Main Offer + Upsell
                </h4>
                <p className="text-[11px] text-muted-foreground font-medium mt-1 leading-relaxed">
                  Funnel konversi maksimal: Produk Utama + Order Bump (checkout) + One-Time Offer (Upsell).
                </p>
              </div>
            </button>
          </div>

          {/* AI Generator Helper Bar */}
          <div className="p-4 bg-secondary/30 rounded-2xl border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              <span className="text-xs font-bold text-foreground">
                Butuh inspirasi formulasi harga & penawaran?
              </span>
            </div>

            <Button
              type="button"
              onClick={handleAIGenerate}
              disabled={loading}
              className="h-9 px-4 rounded-xl font-bold text-xs gap-2 cursor-pointer bg-primary text-primary-foreground shadow-xs"
            >
              {loading ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                  Merancang Penawaran...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Generate Rekomendasi Penawaran (AI)
                </>
              )}
            </Button>
          </div>
        </div>

        {/* ========================================================= */}
        {/* 2. DYNAMIC FORM ACCORDING TO SELECTED STRUCTURE */}
        {/* ========================================================= */}
        {structureType === "single" && (
          <SingleOfferForm
            mainOffers={mainOffers}
            setMainOffers={setMainOffers}
            bonuses={bonuses}
            setBonuses={setBonuses}
            guarantees={guarantees}
            setGuarantees={setGuarantees}
            pricing={pricing}
            setPricing={setPricing}
          />
        )}

        {structureType === "tiered" && (
          <TieredPackagesForm
            packages={tierPackages}
            setPackages={setTierPackages}
          />
        )}

        {structureType === "upsell" && (
          <UpsellFunnelForm
            mainOffers={mainOffers}
            setMainOffers={setMainOffers}
            bonuses={bonuses}
            setBonuses={setBonuses}
            guarantee={guarantees[0] || { id: "g1", title: "Garansi 30 Hari", duration: "30 Hari", description: "" }}
            setGuarantee={(val) => setGuarantees([typeof val === "function" ? (val as any)(guarantees[0]) : val])}
            pricing={pricing}
            setPricing={setPricing}
            orderBump={orderBump}
            setOrderBump={setOrderBump}
            upsells={upsells}
            setUpsells={setUpsells}
          />
        )}

        {/* ========================================================= */}
        {/* 3. LIVE OFFER PREVIEW */}
        {/* ========================================================= */}
        <div className="p-6 md:p-8 bg-card rounded-3xl border border-border shadow-sm space-y-6">
          <LiveOfferPreview
            structureType={structureType}
            mainOffers={mainOffers}
            bonuses={bonuses}
            guarantees={guarantees}
            pricing={pricing}
            tierPackages={tierPackages}
            orderBump={orderBump}
            upsells={upsells}
          />
        </div>
      </div>
    </StepWrapper>
  );
}
