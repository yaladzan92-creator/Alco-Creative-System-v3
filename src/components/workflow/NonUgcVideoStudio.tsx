import React from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  Copy,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Package,
  Sliders,
  Sparkles,
  Upload,
  Video,
  Volume2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn, safeCopyToClipboard } from "@/lib/utils";
import GoogleFlowGuidePanel, { copyPromptWithGuide } from "./GoogleFlowGuidePanel";
import {
  buildNonUgcAllImagePromptsText,
  buildNonUgcAllVideoPromptsText,
  buildNonUgcFullPackText,
  buildNonUgcSceneScriptText,
  CREATIVE_STRATEGIES,
  CREATIVE_STRATEGY_ORDER,
  VIDEO_PRODUCTION_MODES,
  type CreativeStrategyId,
  type NonUgcAudioMode,
  type NonUgcModeConfig,
  type NonUgcProductionMode,
  type NonUgcProductionPack,
  type VideoProductAssetItem,
  type VideoProductionStatus,
  type VideoStrategySnapshot,
} from "@/lib/videoAdsStudio";

interface NonUgcVideoStudioProps {
  mode: NonUgcProductionMode;
  activeSubTab: "form" | "output";
  setActiveSubTab: (tab: "form" | "output") => void;
  config: NonUgcModeConfig;
  onChangeConfig: (updater: (prev: NonUgcModeConfig) => NonUgcModeConfig) => void;
  output: NonUgcProductionPack | null;
  loading: boolean;
  onGenerate: () => Promise<void>;
  strategySnapshot: VideoStrategySnapshot;
  productionStatus: VideoProductionStatus;
  onToggleRendered: (rendered: boolean) => void;
  isSelectedForCampaignPack: boolean;
  onSelectForCampaignPack: () => void;
  coverImage?: string;
  error?: string | null;
  onDismissError?: () => void;
}

export default function NonUgcVideoStudio({
  mode,
  activeSubTab,
  setActiveSubTab,
  config,
  onChangeConfig,
  output,
  loading,
  onGenerate,
  strategySnapshot,
  productionStatus,
  onToggleRendered,
  isSelectedForCampaignPack,
  onSelectForCampaignPack,
  coverImage,
  error,
  onDismissError,
}: NonUgcVideoStudioProps) {
  const [showAdvanced, setShowAdvanced] = React.useState(false);
  const [flowGuideTarget, setFlowGuideTarget] = React.useState<{ location: string; label: string } | null>(null);
  const modeMeta = VIDEO_PRODUCTION_MODES[mode];

  const handleCopyTextOnly = async (text: string, msg: string) => {
    const ok = await safeCopyToClipboard(text);
    if (ok) toast.success(msg);
    else toast.error("Gagal menyalin teks ke clipboard.");
  };

  const handleCopyPrompt = async (text: string, msg: string, location: string, label: string) => {
    const ok = await copyPromptWithGuide(text, safeCopyToClipboard, () => {
      setFlowGuideTarget({ location, label });
    });
    if (ok) toast.success(msg);
    else toast.error("Gagal menyalin prompt ke clipboard.");
  };

  const handleAssetUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: VideoProductAssetItem["kind"]
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ukuran file aset maksimal 5MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (evt) => {
      const dataUrl = evt.target?.result;
      if (typeof dataUrl === "string") {
        const nextItem: VideoProductAssetItem = {
          id: `asset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label: file.name.replace(/\.[^.]+$/, "") || "Aset Produk",
          kind,
          imageDataUrl: dataUrl,
        };
        onChangeConfig((prev) => ({
          ...prev,
          productAssets: [...prev.productAssets, nextItem],
        }));
        toast.success("Aset produk berhasil ditambahkan!");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const removeAsset = (id: string) => {
    onChangeConfig((prev) => ({
      ...prev,
      productAssets: prev.productAssets.filter((a) => a.id !== id),
    }));
  };

  const ModeIcon = mode === "product_led" ? Package : mode === "motion_led" ? Layers : Film;
  const assetsInfo = strategySnapshot.assetAvailability;

  return (
    <div className="space-y-6 animate-in fade-in duration-300 text-left">
      {error && (
        <div
          role="alert"
          data-testid="non-ugc-error-banner"
          className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                Output AI Ditolak Validasi (Hasil Produksi Sebelumnya Dipertahankan)
              </p>
              <p className="text-xs text-foreground leading-relaxed break-words">{error}</p>
            </div>
          </div>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
              aria-label="Tutup pesan error"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
      {/* FORM TAB */}
      {activeSubTab === "form" && (
        <Card className="p-6 md:p-8 border border-indigo-500/30 rounded-[2rem] bg-card shadow-xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 bg-indigo-500/10 text-indigo-500 border border-indigo-500/20 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest">
                <Clapperboard className="w-3.5 h-3.5" /> GOOGLE FLOW NON-UGC PACK • 9:16 (3 × 8 DETIK)
              </div>
              <h3 className="text-xl font-heading font-black uppercase tracking-tight text-foreground flex items-center gap-2">
                <ModeIcon className="w-5 h-5 text-indigo-500 shrink-0" /> {modeMeta.label}
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {modeMeta.description}
              </p>
            </div>

            {output && (
              <Button
                type="button"
                onClick={() => setActiveSubTab("output")}
                variant="outline"
                size="sm"
                className="border-indigo-500/30 text-indigo-500 hover:bg-indigo-500/10 text-xs font-bold uppercase tracking-wider shrink-0 cursor-pointer"
              >
                Lihat Hasil Pack
              </Button>
            )}
          </div>

          {/* 1. Strategi Kreatif */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs uppercase font-black tracking-wider text-foreground flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-500" />
                1. Strategi Kreatif Video
              </label>
              <span className="text-[10px] text-muted-foreground">
                Dipisahkan dari mode produksi agar bebas dikombinasikan
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {CREATIVE_STRATEGY_ORDER.map((stratId) => {
                const meta = CREATIVE_STRATEGIES[stratId];
                const isSelected = config.creativeStrategy === stratId;
                const isSocialProofBlocked =
                  stratId === "social_proof" && !strategySnapshot.hasVerifiedSocialProof;
                return (
                  <button
                    key={stratId}
                    type="button"
                    disabled={isSocialProofBlocked}
                    onClick={() =>
                      onChangeConfig((prev) => ({ ...prev, creativeStrategy: stratId as CreativeStrategyId }))
                    }
                    className={cn(
                      "p-3 rounded-2xl border text-left transition-all flex flex-col justify-between gap-1.5",
                      isSocialProofBlocked
                        ? "bg-secondary/15 border-border/40 text-muted-foreground/50 cursor-not-allowed"
                        : isSelected
                        ? "bg-indigo-500/10 border-indigo-500 text-foreground ring-2 ring-indigo-500/30 cursor-pointer"
                        : "bg-secondary/25 border-border/70 hover:bg-secondary/50 text-foreground cursor-pointer"
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-black tracking-tight">{meta.label}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-indigo-500 shrink-0" />}
                    </div>
                    <p className="text-[10px] text-muted-foreground leading-snug line-clamp-2">
                      {isSocialProofBlocked
                        ? "Memerlukan bukti/testimoni nyata di Step 4 Validasi."
                        : meta.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Inti Pesan & Offer */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs uppercase font-black tracking-wider text-foreground block">
                2. Nama / Judul Produk yang Ditampilkan
              </label>
              <input
                type="text"
                value={config.productTitle}
                onChange={(e) => onChangeConfig((prev) => ({ ...prev, productTitle: e.target.value }))}
                placeholder="Nama produk digital aktif..."
                className="w-full h-11 px-3.5 text-xs bg-background border border-border/80 rounded-xl text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs uppercase font-black tracking-wider text-foreground block">
                3. CTA Utama (Scene 3)
              </label>
              <input
                type="text"
                value={config.ctaText}
                onChange={(e) => onChangeConfig((prev) => ({ ...prev, ctaText: e.target.value }))}
                placeholder="Contoh: Akses Ebook Sekarang"
                className="w-full h-11 px-3.5 text-xs bg-background border border-border/80 rounded-xl text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs uppercase font-black tracking-wider text-foreground block">
                Fokus Pesan Utama
              </label>
              <textarea
                value={config.messageFocus}
                onChange={(e) => onChangeConfig((prev) => ({ ...prev, messageFocus: e.target.value }))}
                className="w-full min-h-[72px] p-3 text-xs bg-background border border-border/80 rounded-xl text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs uppercase font-black tracking-wider text-foreground block">
                Ide Hook 3 Detik Pertama (Scene 1)
              </label>
              <textarea
                value={config.hookIdea}
                onChange={(e) => onChangeConfig((prev) => ({ ...prev, hookIdea: e.target.value }))}
                className="w-full min-h-[72px] p-3 text-xs bg-background border border-border/80 rounded-xl text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* 3. Audio & Kehadiran Talent Opsional */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-secondary/20 border border-border/70 rounded-2xl">
            <div className="space-y-2">
              <label className="text-xs uppercase font-black tracking-wider text-foreground flex items-center gap-1.5">
                <Volume2 className="w-4 h-4 text-indigo-500" />
                Pengaturan Audio & Voiceover
              </label>
              <div className="grid grid-cols-2 gap-2">
                {([
                  { id: "voiceover_id", label: "Voiceover Indonesia" },
                  { id: "music_sfx_only", label: "Tanpa VO (Musik + SFX)" },
                ] as Array<{ id: NonUgcAudioMode; label: string }>).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeConfig((prev) => ({ ...prev, audioMode: opt.id }))}
                    className={cn(
                      "h-10 px-3 rounded-xl border text-[11px] font-bold transition-all cursor-pointer",
                      config.audioMode === opt.id
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                        : "bg-background border-border/80 text-foreground hover:bg-secondary/40"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={config.musicVibe}
                onChange={(e) => onChangeConfig((prev) => ({ ...prev, musicVibe: e.target.value }))}
                placeholder="Nuansa musik / SFX..."
                className="w-full h-9 px-3 text-[11px] bg-background border border-border/70 rounded-xl text-foreground"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs uppercase font-black tracking-wider text-foreground block">
                Kehadiran Talent (Opsional)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: "none", label: "Tanpa Talent" },
                  { id: "hands_only", label: "Tangan / Demo" },
                  { id: "optional_character", label: "Subjek Situasi" },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeConfig((prev) => ({ ...prev, talentPresence: opt.id }))}
                    className={cn(
                      "h-10 px-2 rounded-xl border text-[10.5px] font-bold transition-all cursor-pointer",
                      config.talentPresence === opt.id
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                        : "bg-background border-border/80 text-foreground hover:bg-secondary/40"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {config.talentPresence !== "none" && (
                <input
                  type="text"
                  value={config.talentDescription}
                  onChange={(e) => onChangeConfig((prev) => ({ ...prev, talentDescription: e.target.value }))}
                  placeholder="Contoh: Pemilik UMKM bekerja di meja rapi (bukan monologue kamera)"
                  className="w-full h-9 px-3 text-[11px] bg-background border border-border/70 rounded-xl text-foreground"
                />
              )}
            </div>
          </div>

          {/* 4. Kesiapan Aset Produk & Upload Screenshot/Halaman */}
          <div className="p-4 bg-secondary/15 border border-border/70 rounded-2xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <span className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-emerald-500" />
                  Kesiapan Aset Visual Produk (Opsional)
                </span>
                <p className="text-[11px] text-muted-foreground">
                  {assetsInfo.hasConfirmedApfAssets
                    ? `Terkonfirmasi dari APF: ${assetsInfo.confirmedApfItems.map((i) => i.title).join(", ")}`
                    : "Belum ada konfirmasi file hasil APF — Anda dapat mengunggah cover/screenshot produk langsung di sini sebagai referensi visual."}
                </p>
              </div>
              {coverImage && (
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 text-[10px] font-bold shrink-0">
                  ✓ Cover Produk Tersedia
                </span>
              )}
            </div>

            {mode === "product_led" && !assetsInfo.hasUploadedProductAssets && !assetsInfo.hasConfirmedApfAssets && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2 text-[11px] text-amber-700 dark:text-amber-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Mode Product Led tetap dapat menghasilkan prompt konsep mockup, namun disarankan mengunggah cover atau 1–2 screenshot halaman produk agar visual akhir di Google Flow dan editing tetap akurat.
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-emerald-500/40 bg-background hover:bg-emerald-500/5 text-xs font-bold text-foreground cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-emerald-500" />
                <span>Tambah Screenshot / Preview Produk</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleAssetUpload(e, mode === "product_led" ? "screenshot" : "mockup")}
                  className="hidden"
                />
              </label>

              {config.productAssets.map((asset) => (
                <div
                  key={asset.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-card border border-border/80 text-[11px]"
                >
                  <img
                    src={asset.imageDataUrl}
                    alt={asset.label}
                    className="w-7 h-7 rounded object-cover border border-border"
                  />
                  <span className="font-bold max-w-[140px] truncate">{asset.label}</span>
                  <button
                    type="button"
                    onClick={() => removeAsset(asset.id)}
                    className="text-rose-500 hover:bg-rose-500/10 rounded p-0.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 5. Pengaturan Lanjutan (Collapsible) */}
          <div className="space-y-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="w-full py-3 px-4 rounded-2xl border-indigo-500/30 text-foreground bg-indigo-500/5 hover:bg-indigo-500/10 font-black text-xs uppercase tracking-wider flex items-center justify-between cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-indigo-500" />
                <span>Pengaturan Visual, Angle & Catatan Per Scene (Opsional)</span>
              </div>
              <ChevronDown className={cn("w-4 h-4 transition-transform duration-200", showAdvanced && "rotate-180")} />
            </Button>

            {showAdvanced && (
              <div className="p-4 bg-secondary/15 border border-border/70 rounded-2xl space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10.5px] font-black uppercase text-muted-foreground block">
                      Angle Iklan
                    </label>
                    <input
                      type="text"
                      value={config.marketingAngle}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, marketingAngle: e.target.value }))}
                      className="w-full h-10 px-3 text-xs bg-background border border-border/70 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10.5px] font-black uppercase text-muted-foreground block">
                      Gaya Visual
                    </label>
                    <input
                      type="text"
                      value={config.visualStyle}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, visualStyle: e.target.value }))}
                      className="w-full h-10 px-3 text-xs bg-background border border-border/70 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10.5px] font-black uppercase text-muted-foreground block">
                      Arahan Kamera / Gerak
                    </label>
                    <input
                      type="text"
                      value={config.cameraDirection}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, cameraDirection: e.target.value }))}
                      className="w-full h-10 px-3 text-xs bg-background border border-border/70 rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-rose-500 block">
                      Catatan Scene 1 (Hook)
                    </label>
                    <textarea
                      value={config.scene1Note}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, scene1Note: e.target.value }))}
                      placeholder="Arahan spesifik scene 1..."
                      className="w-full min-h-[60px] p-2.5 text-xs bg-background border border-border/70 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-emerald-500 block">
                      Catatan Scene 2 (Solution)
                    </label>
                    <textarea
                      value={config.scene2Note}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, scene2Note: e.target.value }))}
                      placeholder="Arahan spesifik scene 2..."
                      className="w-full min-h-[60px] p-2.5 text-xs bg-background border border-border/70 rounded-xl"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-amber-500 block">
                      Catatan Scene 3 (CTA)
                    </label>
                    <textarea
                      value={config.scene3Note}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, scene3Note: e.target.value }))}
                      placeholder="Arahan spesifik scene 3..."
                      className="w-full min-h-[60px] p-2.5 text-xs bg-background border border-border/70 rounded-xl"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <Button
            type="button"
            onClick={onGenerate}
            disabled={loading}
            className="w-full h-13 bg-indigo-600 hover:bg-indigo-500 text-white font-black uppercase tracking-[0.15em] text-xs rounded-2xl shadow-xl cursor-pointer flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4.5 h-4.5 animate-spin" />
                <span>MENYUSUN PACK 3 SCENE ({modeMeta.shortLabel})...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4.5 h-4.5 text-amber-300" />
                <span>Generate Paket Produksi {modeMeta.shortLabel} (3 Scene)</span>
              </>
            )}
          </Button>
        </Card>
      )}

      {/* OUTPUT TAB */}
      {activeSubTab === "output" && (
        <div className="space-y-6">
          {output ? (
            <div className="p-6 md:p-8 bg-card border border-indigo-500/40 rounded-[2rem] shadow-xl space-y-6">
              {/* Top Output Header */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border/60 pb-5">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 bg-indigo-500/10 text-indigo-500 border border-indigo-500/25 px-3 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest">
                      <CheckCircle2 className="w-3.5 h-3.5" /> {modeMeta.shortLabel} • 3 SCENE (9:16 • 24 DETIK)
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-secondary text-foreground border border-border text-[10px] font-bold">
                      Strategi: {CREATIVE_STRATEGIES[output.creativeStrategy]?.label || output.creativeStrategy}
                    </span>
                  </div>
                  <h3 className="text-xl font-heading font-black text-foreground uppercase tracking-tight">
                    {output.productTitle}
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {output.summary.editingGuidance}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant={isSelectedForCampaignPack ? "default" : "outline"}
                    onClick={onSelectForCampaignPack}
                    className={cn(
                      "h-9 px-3 text-[10px] font-black uppercase tracking-wider rounded-xl cursor-pointer",
                      isSelectedForCampaignPack
                        ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                        : "border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/10"
                    )}
                  >
                    <Check className="w-3.5 h-3.5 mr-1" />
                    {isSelectedForCampaignPack ? "Aktif di Campaign Pack" : "Pakai untuk Campaign Pack"}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onToggleRendered(productionStatus !== "video_rendered")}
                    className={cn(
                      "h-9 px-3 text-[10px] font-bold uppercase tracking-wider rounded-xl cursor-pointer",
                      productionStatus === "video_rendered"
                        ? "border-emerald-500 bg-emerald-500/10 text-emerald-500"
                        : "border-border text-muted-foreground"
                    )}
                  >
                    {productionStatus === "video_rendered" ? "✓ Video Dirender" : "Tandai Video Dirender"}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => handleCopyTextOnly(buildNonUgcFullPackText(output), "Seluruh paket produksi disalin!")}
                    className="h-9 px-3 text-[10px] font-black uppercase tracking-wider rounded-xl cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 mr-1" /> Copy Semua
                  </Button>
                </div>
              </div>

              {/* Bulk Prompt Actions */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Button
                  type="button"
                  onClick={() =>
                    handleCopyPrompt(
                      buildNonUgcAllImagePromptsText(output),
                      "Seluruh Prompt Image (3 Scene) disalin!",
                      "top",
                      "Semua Prompt Image"
                    )
                  }
                  className="h-10 bg-emerald-600 hover:bg-emerald-500 text-white font-black uppercase text-[10.5px] tracking-wider rounded-xl cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>Copy All Image Prompts (3 Scene)</span>
                </Button>

                <Button
                  type="button"
                  onClick={() =>
                    handleCopyPrompt(
                      buildNonUgcAllVideoPromptsText(output),
                      "Seluruh Prompt Video Google Flow (3 Scene) disalin!",
                      "top",
                      "Semua Prompt Google Flow"
                    )
                  }
                  className="h-10 bg-indigo-600 hover:bg-indigo-500 text-white font-black uppercase text-[10.5px] tracking-wider rounded-xl cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Video className="w-4 h-4" />
                  <span>Copy All Video Prompts Google Flow</span>
                </Button>
              </div>

              {flowGuideTarget?.location === "top" && (
                <GoogleFlowGuidePanel
                  visible
                  copiedLabel={flowGuideTarget.label}
                  onHide={() => setFlowGuideTarget(null)}
                />
              )}

              {/* 3 Canonical Scene Cards */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
                {([output.script.scene1, output.script.scene2, output.script.scene3] as const).map((scene) => {
                  const accentChip =
                    scene.sceneKey === "scene1"
                      ? "bg-rose-500/10 text-rose-500 border-rose-500/20"
                      : scene.sceneKey === "scene2"
                      ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                      : "bg-amber-500/10 text-amber-500 border-amber-500/20";

                  return (
                    <div
                      key={scene.sceneKey}
                      className="p-5 bg-background/60 border border-border/80 rounded-3xl space-y-4 flex flex-col justify-between"
                    >
                      <div className="space-y-4">
                        <div className="flex items-center justify-between border-b border-border/50 pb-3">
                          <span className={cn("px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider border", accentChip)}>
                            {scene.title}
                          </span>
                          <span className="text-[10px] font-mono bg-secondary/60 text-muted-foreground px-2.5 py-1 rounded-lg font-bold">
                            {scene.durationSeconds}s
                          </span>
                        </div>

                        {/* 1. Script & Overlay Editing */}
                        <div className="p-3.5 rounded-2xl bg-secondary/25 border border-border/70 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-indigo-500" />
                              Naskah & Teks Overlay
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleCopyTextOnly(buildNonUgcSceneScriptText(scene), `${scene.title} disalin!`)}
                              className="h-7 px-2.5 text-[10px] font-bold uppercase rounded-lg cursor-pointer"
                            >
                              <Copy className="w-3 h-3 mr-1" /> Copy Script
                            </Button>
                          </div>

                          <div className="space-y-1.5 text-[11px]">
                            <p className="text-foreground font-medium leading-relaxed">
                              <span className="font-bold text-muted-foreground">Visual: </span>
                              {scene.visualDescription}
                            </p>
                            {scene.spokenScript ? (
                              <p className="text-foreground font-semibold bg-card/80 p-2 rounded-lg border border-border/50">
                                <span className="font-bold text-indigo-500">VO (ID): </span>
                                "{scene.spokenScript}"
                              </p>
                            ) : (
                              <p className="text-muted-foreground italic">
                                Audio: {scene.audioDirection}
                              </p>
                            )}
                            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[9.5px] font-black uppercase text-amber-600 dark:text-amber-400 block">
                                  Teks Overlay (Editing):
                                </span>
                                <span className="font-bold text-foreground break-words">
                                  "{scene.overlayText}"
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopyTextOnly(scene.overlayText, "Teks overlay disalin!")}
                                className="text-[10px] font-bold text-amber-500 hover:underline shrink-0 cursor-pointer"
                              >
                                Copy
                              </button>
                            </div>
                            <p className="text-[10.5px] text-muted-foreground">
                              <span className="font-bold">Catatan Editing: </span>
                              {scene.editingNotes}
                            </p>
                          </div>
                        </div>

                        {/* 2. Prompt Video Google Flow */}
                        <div className="p-3.5 rounded-2xl bg-indigo-950/20 border border-indigo-500/30 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black uppercase tracking-wider text-indigo-400 flex items-center gap-1.5">
                              <Video className="w-3.5 h-3.5" /> Prompt Google Flow (9:16, 8s)
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                handleCopyPrompt(
                                  scene.googleFlowPrompt,
                                  `Prompt Video ${scene.title} disalin!`,
                                  scene.sceneKey,
                                  `Video ${scene.title}`
                                )
                              }
                              className="h-7 px-2.5 bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-black uppercase rounded-lg cursor-pointer"
                            >
                              <Copy className="w-3 h-3 mr-1" /> Copy Video
                            </Button>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-950 border border-indigo-900/50 font-mono text-[10px] text-indigo-100/90 leading-relaxed max-h-32 overflow-y-auto break-words">
                            {scene.googleFlowPrompt}
                          </div>
                        </div>

                        {/* 3. Prompt Image Reference */}
                        <div className="p-3.5 rounded-2xl bg-emerald-950/20 border border-emerald-500/30 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                              <ImageIcon className="w-3.5 h-3.5" /> Prompt Image Referensi (9:16)
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                handleCopyPrompt(
                                  scene.imagePrompt,
                                  `Prompt Image ${scene.title} disalin!`,
                                  scene.sceneKey,
                                  `Image ${scene.title}`
                                )
                              }
                              className="h-7 px-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black uppercase rounded-lg cursor-pointer"
                            >
                              <Copy className="w-3 h-3 mr-1" /> Copy Image
                            </Button>
                          </div>
                          <div className="p-2.5 rounded-xl bg-slate-950 border border-emerald-900/50 font-mono text-[10px] text-emerald-100/90 leading-relaxed max-h-28 overflow-y-auto break-words">
                            {scene.imagePrompt}
                          </div>
                        </div>
                      </div>

                      {flowGuideTarget?.location === scene.sceneKey && (
                        <GoogleFlowGuidePanel
                          visible
                          copiedLabel={flowGuideTarget.label}
                          onHide={() => setFlowGuideTarget(null)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <Card className="p-8 md:p-10 text-center border border-border bg-card rounded-3xl max-w-2xl mx-auto space-y-5 shadow-md">
              <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center mx-auto border border-indigo-500/20">
                <ModeIcon className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-heading font-black uppercase tracking-tight text-foreground">
                  {modeMeta.label}
                </h3>
                <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                  {modeMeta.description}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                <Button
                  type="button"
                  onClick={onGenerate}
                  disabled={loading}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-black uppercase tracking-wider text-xs h-11 px-6 rounded-xl cursor-pointer flex items-center gap-2"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-amber-300" />}
                  <span>Generate {modeMeta.shortLabel} (3 Scene)</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setActiveSubTab("form")}
                  className="h-11 px-5 text-xs font-bold uppercase tracking-wider rounded-xl cursor-pointer"
                >
                  Buka Pengaturan Mode
                </Button>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
