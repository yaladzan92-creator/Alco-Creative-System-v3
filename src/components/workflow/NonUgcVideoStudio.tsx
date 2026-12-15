import React from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Loader2,
  Package,
  RefreshCcw,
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
  GoogleFlowExecutionWorkflow,
  ProductionQualityReviewAndPackPanel,
  type ProductionSceneViewMode,
} from "./VideoStudioPanels";
import {
  buildNonUgcAllImagePromptsText,
  buildNonUgcAllVideoPromptsText,
  buildNonUgcFullPackText,
  buildNonUgcSceneScriptText,
  buildNonUgcSceneVideoPrompt,
  CREATIVE_STRATEGIES,
  CREATIVE_STRATEGY_ORDER,
  resolveNonUgcSceneAudioCues,
  VIDEO_PRODUCTION_MODES,
  type CreativeStrategyId,
  type NonUgcAudioMode,
  type NonUgcModeConfig,
  type NonUgcProductionMode,
  type NonUgcProductionPack,
  type NonUgcSceneKey,
  type NonUgcSceneOutput,
  type VideoProductAssetItem,
  type VideoProductionMode,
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
  onRegenerateScene?: (sceneKey: NonUgcSceneKey) => Promise<void>;
  regenerateSceneLoading?: Partial<Record<NonUgcSceneKey, boolean>>;
  regenerateSceneErrors?: Partial<Record<NonUgcSceneKey, string | null>>;
  onDismissSceneError?: (sceneKey: NonUgcSceneKey) => void;
  strategySnapshot: VideoStrategySnapshot;
  productionStatus: VideoProductionStatus;
  isVideoReviewed?: boolean;
  onToggleRendered: (rendered: boolean) => void;
  onToggleReviewed?: (reviewed: boolean) => void;
  selectedVideoPackMode?: VideoProductionMode;
  onSelectVideoPackMode?: (mode: VideoProductionMode) => void;
  modeStatuses?: Partial<Record<VideoProductionMode, VideoProductionStatus>>;
  modeReviewedMap?: Partial<Record<VideoProductionMode, boolean>>;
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
  onRegenerateScene,
  regenerateSceneLoading,
  regenerateSceneErrors,
  onDismissSceneError,
  strategySnapshot,
  productionStatus,
  isVideoReviewed = false,
  onToggleRendered,
  onToggleReviewed,
  selectedVideoPackMode,
  onSelectVideoPackMode,
  modeStatuses,
  modeReviewedMap,
  isSelectedForCampaignPack,
  onSelectForCampaignPack,
  coverImage,
  error,
  onDismissError,
}: NonUgcVideoStudioProps) {
  const [showAdvanced, setShowAdvanced] = React.useState(false);
  const [workspaceView, setWorkspaceView] = React.useState<ProductionSceneViewMode>("workspace");
  const [activeSceneIdx, setActiveSceneIdx] = React.useState<number>(0);
  const [showSceneRevision, setShowSceneRevision] = React.useState<Partial<Record<NonUgcSceneKey, boolean>>>({});
  const [confirmRegenerateAll, setConfirmRegenerateAll] = React.useState<boolean>(false);
  const [flowGuideTarget, setFlowGuideTarget] = React.useState<{ location: string; label: string } | null>(null);
  const modeMeta = VIDEO_PRODUCTION_MODES[mode];

  React.useEffect(() => {
    setActiveSceneIdx(0);
    setConfirmRegenerateAll(false);
  }, [mode]);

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

  const scenes: NonUgcSceneOutput[] = output
    ? [output.script.scene1, output.script.scene2, output.script.scene3]
    : [];
  const safeSceneIdx = Math.min(activeSceneIdx, Math.max(0, scenes.length - 1));
  const activeScene = scenes[safeSceneIdx];

  const isAnySceneRegenerating = Boolean(
    regenerateSceneLoading?.scene1 || regenerateSceneLoading?.scene2 || regenerateSceneLoading?.scene3
  );
  const isBusy = loading || isAnySceneRegenerating;

  const getSceneNoteValue = (sceneKey: NonUgcSceneKey): string =>
    sceneKey === "scene1"
      ? config.scene1Note
      : sceneKey === "scene2"
      ? config.scene2Note
      : config.scene3Note;

  const updateSceneNoteValue = (sceneKey: NonUgcSceneKey, value: string) => {
    onChangeConfig((prev) => ({
      ...prev,
      ...(sceneKey === "scene1"
        ? { scene1Note: value }
        : sceneKey === "scene2"
        ? { scene2Note: value }
        : { scene3Note: value }),
    }));
  };

  const renderSceneRevisionBlock = (scene: NonUgcSceneOutput) => {
    const sceneKey = scene.sceneKey;
    const currentNote = getSceneNoteValue(sceneKey);
    const isRevisionOpen = Boolean(showSceneRevision[sceneKey]);
    const isSceneLoading = Boolean(regenerateSceneLoading?.[sceneKey]);
    const sceneError = regenerateSceneErrors?.[sceneKey] ?? null;

    return (
      <div className="pt-2 border-t border-border/60" data-testid={`non-ugc-scene-revision-${sceneKey}`}>
        <button
          type="button"
          onClick={() =>
            setShowSceneRevision((prev) => ({
              ...prev,
              [sceneKey]: !prev[sceneKey],
            }))
          }
          className="w-full flex items-center justify-between text-xs font-medium text-muted-foreground hover:text-foreground py-1.5 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5 min-w-0 text-left">
            <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
            <span className="truncate">
              Revisi &amp; Regenerate Scene · {scene.title} {currentNote.trim() ? "(Ada Catatan)" : ""}
            </span>
          </span>
          <ChevronDown
            className={cn("w-3.5 h-3.5 shrink-0 transition-transform duration-200", isRevisionOpen && "rotate-180")}
          />
        </button>

        {isRevisionOpen && (
          <div className="mt-2.5 p-3.5 bg-secondary/25 rounded-xl border border-border space-y-3 animate-in fade-in duration-200">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Catatan Revisi ({scene.objective})
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Kosongkan untuk tingkatkan kualitas tanpa ubah konsep
                </span>
              </div>
              <textarea
                value={currentNote}
                onChange={(e) => updateSceneNoteValue(sceneKey, e.target.value)}
                disabled={isBusy}
                placeholder={`Masukkan catatan revisi khusus untuk ${scene.title} (opsional)...`}
                className="w-full min-h-[60px] p-2.5 text-xs bg-background border border-border rounded-lg text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-60"
              />
            </div>

            {sceneError && (
              <div
                role="alert"
                data-testid={`non-ugc-scene-error-${sceneKey}`}
                className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-start justify-between gap-2 text-xs"
              >
                <div className="flex items-start gap-2 min-w-0">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-rose-600 dark:text-rose-400">
                      Regenerasi {scene.title} Gagal (Output Lama Dipertahankan)
                    </p>
                    <p className="text-[11px] text-foreground leading-relaxed break-words">{sceneError}</p>
                  </div>
                </div>
                {onDismissSceneError && (
                  <button
                    type="button"
                    onClick={() => onDismissSceneError(sceneKey)}
                    className="text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
                    aria-label={`Tutup error ${scene.title}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            <Button
              type="button"
              size="sm"
              onClick={() => onRegenerateScene?.(sceneKey)}
              disabled={isBusy || !onRegenerateScene}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-8.5 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isSceneLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Meregenerasi {scene.title}...</span>
                </>
              ) : (
                <>
                  <RefreshCcw className="w-3.5 h-3.5" />
                  <span>Regenerate Scene Ini</span>
                </>
              )}
            </Button>
          </div>
        )}
      </div>
    );
  };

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
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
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

      {/* SECTION C: PRODUCTION CONFIGURATION (DEFAULT VS PROGRESSIVE ADVANCED) */}
      {activeSubTab === "form" && (
        <Card className="p-5 md:p-7 border border-border rounded-2xl bg-card space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-primary font-medium">
                <ModeIcon className="w-4 h-4" />
                <span>Production Configuration · Google Flow 9:16 (3 × 8s)</span>
              </div>
              <h3 className="text-lg font-heading font-bold tracking-tight text-foreground">
                {modeMeta.label}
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
                className="border-border text-foreground hover:bg-secondary/50 text-xs font-medium shrink-0 cursor-pointer whitespace-nowrap"
              >
                Buka Production Workspace
              </Button>
            )}
          </div>

          {/* DEFAULT CONFIGURATION */}
          <div className="space-y-5" data-testid="non-ugc-default-config">
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <h4 className="text-xs font-semibold text-foreground">
                Default Configuration
              </h4>
              <span className="text-xs text-muted-foreground">
                Pengaturan inti yang siap pakai untuk semua level pengguna
              </span>
            </div>

            {/* 1. Creative Strategy */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  <span>Creative Strategy</span>
                </label>
                <span className="text-[11px] text-muted-foreground">
                  Kombinasi bebas dengan mode produksi pilihan Anda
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
                        onChangeConfig((prev) => ({
                          ...prev,
                          creativeStrategy: stratId as CreativeStrategyId,
                        }))
                      }
                      className={cn(
                        "p-3 rounded-xl border text-left transition-colors flex flex-col justify-between gap-1.5",
                        isSocialProofBlocked
                          ? "bg-secondary/15 border-border/50 text-muted-foreground/50 cursor-not-allowed"
                          : isSelected
                          ? "bg-primary/5 border-primary text-foreground ring-1 ring-primary/30 cursor-pointer"
                          : "bg-background border-border hover:bg-secondary/40 text-foreground cursor-pointer"
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold">{meta.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-snug line-clamp-2">
                        {isSocialProofBlocked
                          ? "Memerlukan bukti/testimoni nyata di Step 4 Validasi."
                          : meta.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Product Information & CTA */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground block">
                  Product Information (Nama / Judul Produk)
                </label>
                <input
                  type="text"
                  value={config.productTitle}
                  onChange={(e) => onChangeConfig((prev) => ({ ...prev, productTitle: e.target.value }))}
                  placeholder="Nama produk digital aktif..."
                  className="w-full h-10 px-3 text-xs bg-background border border-border rounded-xl text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground block">
                  CTA (Scene 3)
                </label>
                <input
                  type="text"
                  value={config.ctaText}
                  onChange={(e) => onChangeConfig((prev) => ({ ...prev, ctaText: e.target.value }))}
                  placeholder="Contoh: Akses Ebook Sekarang"
                  className="w-full h-10 px-3 text-xs bg-background border border-border rounded-xl text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* 3. Main Message & Hook */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground block">
                  Main Message (Fokus Pesan Utama)
                </label>
                <textarea
                  value={config.messageFocus}
                  onChange={(e) => onChangeConfig((prev) => ({ ...prev, messageFocus: e.target.value }))}
                  className="w-full min-h-[72px] p-3 text-xs bg-background border border-border rounded-xl text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground block">
                  Hook (3 Detik Pertama Scene 1)
                </label>
                <textarea
                  value={config.hookIdea}
                  onChange={(e) => onChangeConfig((prev) => ({ ...prev, hookIdea: e.target.value }))}
                  className="w-full min-h-[72px] p-3 text-xs bg-background border border-border rounded-xl text-foreground font-medium focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* 4. Audio Preference */}
            <div className="p-4 bg-secondary/20 border border-border rounded-xl space-y-2.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <Volume2 className="w-4 h-4 text-primary" />
                <span>Audio Preference</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {([
                  {
                    id: "voiceover_id",
                    label: "Voiceover Bahasa Indonesia",
                    desc: "Narasi natural berbahasa Indonesia + musik & SFX",
                  },
                  {
                    id: "music_sfx_only",
                    label: "Tanpa Voiceover (Musik + SFX)",
                    desc: "Mengandalkan musik latar, SFX & teks overlay Bahasa Indonesia",
                  },
                ] as Array<{ id: NonUgcAudioMode; label: string; desc: string }>).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeConfig((prev) => ({ ...prev, audioMode: opt.id }))}
                    className={cn(
                      "p-3 rounded-xl border text-left transition-colors cursor-pointer",
                      config.audioMode === opt.id
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background border-border text-foreground hover:bg-secondary/40"
                    )}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div
                      className={cn(
                        "text-[11px] mt-0.5",
                        config.audioMode === opt.id ? "text-primary-foreground/85" : "text-muted-foreground"
                      )}
                    >
                      {opt.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* 5. Visual Asset Readiness */}
            <div className="p-4 bg-secondary/15 border border-border rounded-xl space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-emerald-500" />
                    <span>Visual Asset Readiness (Opsional)</span>
                  </span>
                  <p className="text-xs text-muted-foreground">
                    {assetsInfo.hasConfirmedApfAssets
                      ? `Terkonfirmasi dari APF: ${assetsInfo.confirmedApfItems.map((i) => i.title).join(", ")}`
                      : "Unggah cover atau screenshot halaman produk sebagai referensi visual agar hasil lebih akurat."}
                  </p>
                </div>
                {coverImage && (
                  <span className="px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 text-xs font-medium shrink-0">
                    Cover Produk Tersedia
                  </span>
                )}
              </div>

              {mode === "product_led" && !assetsInfo.hasUploadedProductAssets && !assetsInfo.hasConfirmedApfAssets && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Mode Product Led tetap dapat menghasilkan prompt konsep mockup, namun disarankan mengunggah cover atau 1–2 screenshot halaman produk agar visual akhir tetap akurat.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-emerald-500/40 bg-background hover:bg-emerald-500/5 text-xs font-medium text-foreground cursor-pointer">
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
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-card border border-border text-xs"
                  >
                    <img
                      src={asset.imageDataUrl}
                      alt={asset.label}
                      className="w-7 h-7 rounded object-cover border border-border"
                    />
                    <span className="font-medium max-w-[140px] truncate">{asset.label}</span>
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
          </div>

          {/* ADVANCED CONFIGURATION (COLLAPSIBLE) */}
          <div className="space-y-3" data-testid="non-ugc-advanced-config">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="w-full py-2.5 px-4 rounded-xl border-border text-foreground bg-secondary/20 hover:bg-secondary/40 font-semibold text-xs flex items-center justify-between cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-primary" />
                <span>Advanced Configuration (Angle, Gaya Visual, Kamera, Pacing, Talent, Musik & Catatan Scene)</span>
              </div>
              <ChevronDown className={cn("w-4 h-4 transition-transform duration-200", showAdvanced && "rotate-180")} />
            </Button>

            {showAdvanced && (
              <div className="p-4 md:p-5 bg-secondary/15 border border-border rounded-xl space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground block">
                      Marketing Angle
                    </label>
                    <input
                      type="text"
                      value={config.marketingAngle}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, marketingAngle: e.target.value }))}
                      className="w-full h-9 px-3 text-xs bg-background border border-border rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground block">
                      Visual Style
                    </label>
                    <input
                      type="text"
                      value={config.visualStyle}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, visualStyle: e.target.value }))}
                      className="w-full h-9 px-3 text-xs bg-background border border-border rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground block">
                      Camera Direction
                    </label>
                    <input
                      type="text"
                      value={config.cameraDirection}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, cameraDirection: e.target.value }))}
                      className="w-full h-9 px-3 text-xs bg-background border border-border rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground block">
                      Pacing
                    </label>
                    <input
                      type="text"
                      value={config.pacing}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, pacing: e.target.value }))}
                      placeholder="Contoh: Steady 8s per scene, fokus jelas"
                      className="w-full h-9 px-3 text-xs bg-background border border-border rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground block">
                      Music Vibe & Nuansa SFX
                    </label>
                    <input
                      type="text"
                      value={config.musicVibe}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, musicVibe: e.target.value }))}
                      placeholder="Nuansa musik / SFX..."
                      className="w-full h-9 px-3 text-xs bg-background border border-border rounded-lg text-foreground"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-muted-foreground block">
                      Talent Presence & Talent Description (Opsional)
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        { id: "none", label: "Tanpa Talent" },
                        { id: "hands_only", label: "Hands-Only" },
                        { id: "optional_character", label: "Subjek Situasi" },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeConfig((prev) => ({ ...prev, talentPresence: opt.id }))}
                          className={cn(
                            "h-9 px-2 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap",
                            config.talentPresence === opt.id
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-background border-border text-foreground hover:bg-secondary/40"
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
                        onChange={(e) =>
                          onChangeConfig((prev) => ({ ...prev, talentDescription: e.target.value }))
                        }
                        placeholder="Deskripsi talent / situasi (misal: Pemilik UMKM di meja kerja rapi)"
                        className="w-full h-9 px-3 text-xs bg-background border border-border rounded-lg text-foreground mt-1.5"
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-rose-600 dark:text-rose-400 block">
                      Scene 1 Notes (Hook)
                    </label>
                    <textarea
                      value={config.scene1Note}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, scene1Note: e.target.value }))}
                      placeholder="Arahan spesifik scene 1..."
                      className="w-full min-h-[64px] p-2.5 text-xs bg-background border border-border rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-emerald-600 dark:text-emerald-400 block">
                      Scene 2 Notes (Solution)
                    </label>
                    <textarea
                      value={config.scene2Note}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, scene2Note: e.target.value }))}
                      placeholder="Arahan spesifik scene 2..."
                      className="w-full min-h-[64px] p-2.5 text-xs bg-background border border-border rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-amber-600 dark:text-amber-400 block">
                      Scene 3 Notes (CTA)
                    </label>
                    <textarea
                      value={config.scene3Note}
                      onChange={(e) => onChangeConfig((prev) => ({ ...prev, scene3Note: e.target.value }))}
                      placeholder="Arahan spesifik scene 3..."
                      className="w-full min-h-[64px] p-2.5 text-xs bg-background border border-border rounded-lg"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <Button
            type="button"
            onClick={onGenerate}
            disabled={isBusy}
            className="w-full h-11 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs rounded-xl cursor-pointer flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menyusun Paket 3 Scene ({modeMeta.shortLabel})...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Generate Paket Produksi {modeMeta.shortLabel} (3 Scene)</span>
              </>
            )}
          </Button>
        </Card>
      )}

      {/* SECTION D, E, F, G: PRODUCTION WORKSPACE + GOOGLE FLOW EXECUTION + QUALITY REVIEW & CAMPAIGN PACK */}
      {activeSubTab === "output" && output && (
        <div className="space-y-6">
          {/* SECTION D: PRODUCTION WORKSPACE */}
          <div className="p-5 md:p-7 bg-card border border-border rounded-2xl space-y-6">
            {/* Top Output Header & View Switcher */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border pb-4">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-primary">{modeMeta.shortLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Strategi: <strong className="text-foreground">{CREATIVE_STRATEGIES[output.creativeStrategy]?.label || output.creativeStrategy}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">9:16 · 3 Scene · 24s Total</span>
                </div>
                <h3 className="text-xl font-heading font-bold text-foreground tracking-tight">
                  {output.productTitle}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {output.summary.editingGuidance}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 bg-secondary/50 p-1 rounded-xl border border-border">
                  <button
                    type="button"
                    onClick={() => setWorkspaceView("workspace")}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap",
                      workspaceView === "workspace"
                        ? "bg-card text-foreground shadow-sm border border-border/60"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Scene Workspace
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkspaceView("overview")}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap",
                      workspaceView === "overview"
                        ? "bg-card text-foreground shadow-sm border border-border/60"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>All Scenes Overview</span>
                  </button>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setActiveSubTab("form")}
                  className="h-9 px-3 text-xs font-medium rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <Sliders className="w-3.5 h-3.5 mr-1.5" />
                  <span>Konfigurasi</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isBusy}
                  onClick={() => setConfirmRegenerateAll((prev) => !prev)}
                  data-testid="non-ugc-regenerate-all-button"
                  className="h-9 px-3 text-xs font-medium rounded-xl cursor-pointer whitespace-nowrap border-primary/30 text-primary hover:bg-primary/5"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      <span>Meregenerasi...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCcw className="w-3.5 h-3.5 mr-1.5" />
                      <span>Generate Ulang Semua</span>
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    handleCopyTextOnly(buildNonUgcFullPackText(output, config), "Seluruh paket produksi disalin!")
                  }
                  className="h-9 px-3 text-xs font-medium rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5 mr-1.5" />
                  <span>Copy All</span>
                </Button>
              </div>
            </div>

            {confirmRegenerateAll && !loading && (
              <div
                role="region"
                aria-label="Konfirmasi Generate Ulang Semua"
                data-testid="non-ugc-regenerate-all-confirm"
                className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in duration-200"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-semibold text-foreground">
                    Generate ulang seluruh 3 scene {modeMeta.shortLabel}?
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Output lama tetap ditampilkan selama proses dan hanya akan diganti setelah hasil baru lolos validasi dan tersimpan. Jika gagal, output sebelumnya tetap aman.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmRegenerateAll(false)}
                    disabled={isBusy}
                    className="h-8 px-3 text-xs rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => {
                      setConfirmRegenerateAll(false);
                      void onGenerate();
                    }}
                    className="h-8 px-3 text-xs rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCcw className="w-3.5 h-3.5 mr-1.5" />
                    <span>Ya, Generate Ulang Semua</span>
                  </Button>
                </div>
              </div>
            )}

            {flowGuideTarget?.location === "top" && (
              <GoogleFlowGuidePanel
                visible
                copiedLabel={flowGuideTarget.label}
                onHide={() => setFlowGuideTarget(null)}
              />
            )}

            {/* VIEW 1: SCENE WORKSPACE */}
            {workspaceView === "workspace" && activeScene && (() => {
              const sceneVideoPrompt = buildNonUgcSceneVideoPrompt(activeScene, output, config);
              const exactSpokenScript = (activeScene.spokenScript || "").replace(/^"+|"+$/g, "").trim();
              const effectiveAudioMode = output.audioMode || config.audioMode || (exactSpokenScript ? "voiceover_id" : "music_sfx_only");
              const hasSpokenAudio = effectiveAudioMode === "voiceover_id" && Boolean(exactSpokenScript);
              const sceneAudioCues = resolveNonUgcSceneAudioCues({
                mode: output.mode,
                audioMode: effectiveAudioMode,
                audioDirection: activeScene.audioDirection,
                musicDirection: activeScene.musicDirection,
                sfxDirection: activeScene.sfxDirection,
                musicVibe: output.musicVibe || config.musicVibe,
              });
              const audioModeBadge = !hasSpokenAudio
                ? "Musik + SFX Only"
                : output.mode === "product_led"
                ? "Narasi Produk (ID)"
                : output.mode === "story_led"
                ? "Narasi Cerita (ID)"
                : "Voiceover (ID)";
              return (
                <div className="space-y-5" data-testid="non-ugc-scene-workspace">
                  {/* Scene Navigation Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="grid grid-cols-3 gap-2 flex-1">
                      {scenes.map((sc, idx) => {
                        const isCur = idx === safeSceneIdx;
                        return (
                          <button
                            key={sc.sceneKey}
                            type="button"
                            onClick={() => setActiveSceneIdx(idx)}
                            className={cn(
                              "px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer",
                              isCur
                                ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary/30"
                                : "border-border bg-background hover:bg-secondary/40 text-muted-foreground"
                            )}
                          >
                            <div className="flex items-center justify-between gap-1 text-xs font-semibold">
                              <span className="truncate">
                                Scene {idx + 1} — {sc.objective}
                              </span>
                              <span className="tabular-nums text-[11px]">{sc.durationSeconds}s</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={safeSceneIdx === 0}
                        onClick={() => setActiveSceneIdx((i) => Math.max(0, i - 1))}
                        className="h-9 px-3 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                        <span>Previous Scene</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={safeSceneIdx >= scenes.length - 1}
                        onClick={() => setActiveSceneIdx((i) => Math.min(scenes.length - 1, i + 1))}
                        className="h-9 px-3 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <span>Next Scene</span>
                        <ChevronRight className="w-3.5 h-3.5 ml-1" />
                      </Button>
                    </div>
                  </div>

                  {/* Active Scene Detail Panel */}
                  <div className="rounded-2xl border border-border bg-background/60 p-5 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3.5">
                      <div className="space-y-0.5">
                        <h4 className="text-base font-semibold text-foreground">
                          {activeScene.title}
                        </h4>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          Durasi {activeScene.durationSeconds} detik · Objective: {activeScene.objective} · Rasio 9:16
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleCopyTextOnly(
                              buildNonUgcSceneScriptText(activeScene, output, config),
                              `${activeScene.title} script disalin!`
                            )
                          }
                          className="h-8 px-3 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <Copy className="w-3.5 h-3.5 mr-1.5" /> Copy Script
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            handleCopyPrompt(
                              activeScene.imagePrompt,
                              `Prompt Image ${activeScene.title} disalin!`,
                              activeScene.sceneKey,
                              `Image ${activeScene.title}`
                            )
                          }
                          className="h-8 px-3 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <ImageIcon className="w-3.5 h-3.5 mr-1.5 text-emerald-500" /> Copy Image Prompt
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            handleCopyPrompt(
                              sceneVideoPrompt,
                              `Prompt Video ${activeScene.title} disalin!`,
                              activeScene.sceneKey,
                              `Video ${activeScene.title}`
                            )
                          }
                          className="h-8 px-3 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <Video className="w-3.5 h-3.5 mr-1.5" /> Copy Video Prompt
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            handleCopyTextOnly(
                              buildNonUgcFullPackText(output, config),
                              "Seluruh paket produksi disalin!"
                            )
                          }
                          className="h-8 px-3 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          Copy All
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                      {/* Left Column: Script, Visual, Overlay, Editing Notes */}
                      <div className="lg:col-span-6 space-y-3 text-xs">
                        <div className="rounded-xl border border-border bg-card p-3.5 space-y-1.5">
                          <span className="text-[11px] font-medium text-muted-foreground block">
                            Visual Description
                          </span>
                          <p className="text-foreground leading-relaxed">{activeScene.visualDescription}</p>
                          <p className="text-[11px] text-muted-foreground pt-1">
                            Kamera: {activeScene.cameraDirection}
                          </p>
                        </div>

                        <div className="rounded-xl border border-border bg-card p-3.5 space-y-2.5" data-testid="non-ugc-audio-narasi">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Volume2 className="w-3.5 h-3.5 text-primary shrink-0" />
                              <span className="text-xs font-semibold text-foreground">Audio & Narasi</span>
                              <span className="text-[11px] text-muted-foreground">· {audioModeBadge}</span>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!hasSpokenAudio}
                              onClick={() =>
                                handleCopyTextOnly(
                                  exactSpokenScript,
                                  `Naskah audio ${activeScene.title} disalin!`
                                )
                              }
                              title={hasSpokenAudio ? "Salin kalimat naskah audio persis" : "Mode Musik + SFX Only: Tanpa narasi"}
                              className="h-7 px-2.5 text-[11px] font-medium rounded-lg cursor-pointer whitespace-nowrap"
                            >
                              <Copy className="w-3 h-3 mr-1" /> Copy Naskah Audio
                            </Button>
                          </div>

                          <div className="space-y-1">
                            <span className="text-[11px] font-medium text-muted-foreground block">
                              Naskah Audio / Voiceover
                            </span>
                            {hasSpokenAudio ? (
                              <p className="text-foreground font-medium leading-relaxed bg-secondary/30 p-2.5 rounded-lg border border-border/50">
                                "{exactSpokenScript}"
                              </p>
                            ) : (
                              <p className="text-muted-foreground font-medium bg-secondary/20 p-2 rounded-lg border border-border/40">
                                Tanpa narasi
                              </p>
                            )}
                          </div>

                          <div className="space-y-1">
                            <span className="text-[11px] font-medium text-muted-foreground block">
                              Arahan Penyampaian Suara
                            </span>
                            <p className="text-foreground leading-relaxed">
                              {hasSpokenAudio
                                ? sceneAudioCues.audioDirectionSummary
                                : "Tanpa narasi atau dialog lisan — fokus pada musik latar dan SFX."}
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-border/50">
                            <div className="space-y-0.5">
                              <span className="text-[11px] font-medium text-muted-foreground block">
                                Background Music
                              </span>
                              <p className="text-[11px] text-foreground leading-relaxed">
                                {sceneAudioCues.musicDirection}
                              </p>
                            </div>
                            <div className="space-y-0.5">
                              <span className="text-[11px] font-medium text-muted-foreground block">
                                Sound Effects (SFX)
                              </span>
                              <p className="text-[11px] text-foreground leading-relaxed">
                                {sceneAudioCues.sfxDirection}
                              </p>
                            </div>
                          </div>

                          {activeScene.subtitleText && (
                            <p className="text-[11px] text-muted-foreground pt-1.5 border-t border-border/50">
                              Subtitle: "{activeScene.subtitleText}"
                            </p>
                          )}
                        </div>

                        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 flex items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300 block">
                              Text Overlay (Editing)
                            </span>
                            <p className="font-semibold text-foreground break-words">
                              "{activeScene.overlayText}"
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleCopyTextOnly(activeScene.overlayText, "Teks overlay disalin!")}
                            className="h-7 px-2 text-xs shrink-0 cursor-pointer"
                          >
                            Copy
                          </Button>
                        </div>

                        <div className="rounded-xl border border-border bg-card p-3.5 space-y-1.5">
                          <span className="text-[11px] font-medium text-muted-foreground block">
                            Editing Notes
                          </span>
                          <p className="text-foreground leading-relaxed">{activeScene.editingNotes}</p>
                        </div>
                      </div>

                      {/* Right Column: Image Reference Prompt & Google Flow Video Prompt */}
                      <div className="lg:col-span-6 space-y-3">
                        <div className="rounded-xl border border-border bg-card p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                              <ImageIcon className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Image Reference Prompt (9:16)</span>
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleCopyPrompt(
                                  activeScene.imagePrompt,
                                  `Prompt Image ${activeScene.title} disalin!`,
                                  activeScene.sceneKey,
                                  `Image ${activeScene.title}`
                                )
                              }
                              className="h-7 px-2.5 text-xs font-medium rounded-lg cursor-pointer"
                            >
                              <Copy className="w-3 h-3 mr-1" /> Copy Image Prompt
                            </Button>
                          </div>
                          <pre className="whitespace-pre-wrap rounded-lg bg-secondary/40 dark:bg-slate-950 p-3 font-mono text-[11px] text-foreground leading-relaxed max-h-36 overflow-y-auto border border-border/60">
                            {activeScene.imagePrompt}
                          </pre>
                        </div>

                        <div className="rounded-xl border border-primary/25 bg-card p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                              <Video className="w-3.5 h-3.5 text-primary" />
                              <span>Google Flow Video Prompt (9:16 · 8s)</span>
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                handleCopyPrompt(
                                  sceneVideoPrompt,
                                  `Prompt Video ${activeScene.title} disalin!`,
                                  activeScene.sceneKey,
                                  `Video ${activeScene.title}`
                                )
                              }
                              className="h-7 px-2.5 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium rounded-lg cursor-pointer"
                            >
                              <Copy className="w-3 h-3 mr-1" /> Copy Video Prompt
                            </Button>
                          </div>
                          <pre className="whitespace-pre-wrap rounded-lg bg-secondary/40 dark:bg-slate-950 p-3 font-mono text-[11px] text-foreground leading-relaxed max-h-44 overflow-y-auto border border-border/60">
                            {sceneVideoPrompt}
                          </pre>
                        </div>
                      </div>
                    </div>

                    {flowGuideTarget?.location === activeScene.sceneKey && (
                      <GoogleFlowGuidePanel
                        visible
                        copiedLabel={flowGuideTarget.label}
                        onHide={() => setFlowGuideTarget(null)}
                      />
                    )}

                    {renderSceneRevisionBlock(activeScene)}
                  </div>
                </div>
              );
            })()}

            {/* VIEW 2: ALL SCENES OVERVIEW */}
            {workspaceView === "overview" && (
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-4" data-testid="non-ugc-all-scenes-overview">
                {([output.script.scene1, output.script.scene2, output.script.scene3] as const).map((scene, idx) => {
                  const sceneVideoPrompt = buildNonUgcSceneVideoPrompt(scene, output, config);
                  const cleanSpoken = (scene.spokenScript || "").replace(/^"+|"+$/g, "").trim();
                  const effectiveAudioMode = output.audioMode || config.audioMode || (cleanSpoken ? "voiceover_id" : "music_sfx_only");
                  const hasSpokenAudio = effectiveAudioMode === "voiceover_id" && Boolean(cleanSpoken);
                  const sceneCues = resolveNonUgcSceneAudioCues({
                    mode: output.mode,
                    audioMode: effectiveAudioMode,
                    audioDirection: scene.audioDirection,
                    musicDirection: scene.musicDirection,
                    sfxDirection: scene.sfxDirection,
                    musicVibe: output.musicVibe || config.musicVibe,
                  });
                  return (
                    <div
                      key={scene.sceneKey}
                      className="p-4 bg-background/60 border border-border rounded-2xl space-y-3.5 flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
                          <div>
                            <h4 className="text-sm font-semibold text-foreground">{scene.title}</h4>
                            <span className="text-[11px] text-muted-foreground tabular-nums">
                              {scene.durationSeconds}s · {scene.objective}
                            </span>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setActiveSceneIdx(idx);
                              setWorkspaceView("workspace");
                            }}
                            className="h-7 px-2 text-xs text-primary cursor-pointer"
                          >
                            Buka Scene
                          </Button>
                        </div>

                        <div className="p-3 rounded-xl bg-card border border-border space-y-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-muted-foreground flex items-center gap-1">
                              <FileText className="w-3.5 h-3.5" /> Audio & Narasi + Overlay
                            </span>
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!hasSpokenAudio}
                                onClick={() =>
                                  handleCopyTextOnly(cleanSpoken, `Naskah audio ${scene.title} disalin!`)
                                }
                                className="h-7 px-2 text-[11px] font-medium rounded-lg cursor-pointer"
                              >
                                Copy Naskah Audio
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  handleCopyTextOnly(buildNonUgcSceneScriptText(scene, output, config), `${scene.title} disalin!`)
                                }
                                className="h-7 px-2 text-[11px] font-medium rounded-lg cursor-pointer"
                              >
                                Copy Script
                              </Button>
                            </div>
                          </div>
                          <p className="text-foreground line-clamp-3">{scene.visualDescription}</p>
                          {hasSpokenAudio ? (
                            <p className="text-foreground font-medium bg-secondary/30 p-2 rounded-lg">
                              Naskah Audio: "{cleanSpoken}"
                            </p>
                          ) : (
                            <p className="text-muted-foreground font-medium bg-secondary/20 p-2 rounded-lg">
                              Naskah Audio: Tanpa narasi
                            </p>
                          )}
                          <p className="text-[11px] text-muted-foreground">
                            Arahan Suara: {hasSpokenAudio ? sceneCues.audioDirectionSummary : "Fokus instrumen & SFX"}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Musik: {sceneCues.musicDirection} · SFX: {sceneCues.sfxDirection}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Overlay: <strong className="text-foreground">"{scene.overlayText}"</strong>
                          </p>
                        </div>

                        <div className="p-3 rounded-xl bg-card border border-border space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                              <Video className="w-3.5 h-3.5 text-primary" /> Google Flow Video Prompt
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                handleCopyPrompt(
                                  sceneVideoPrompt,
                                  `Prompt Video ${scene.title} disalin!`,
                                  scene.sceneKey,
                                  `Video ${scene.title}`
                                )
                              }
                              className="h-7 px-2.5 bg-primary hover:bg-primary/90 text-primary-foreground text-[11px] font-medium rounded-lg cursor-pointer"
                            >
                              Copy Video Prompt
                            </Button>
                          </div>
                          <div className="p-2.5 rounded-lg bg-secondary/40 dark:bg-slate-950 font-mono text-[10.5px] text-foreground leading-relaxed max-h-28 overflow-y-auto break-words">
                            {sceneVideoPrompt}
                          </div>
                        </div>

                        <div className="p-3 rounded-xl bg-card border border-border space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                              <ImageIcon className="w-3.5 h-3.5 text-emerald-500" /> Image Prompt
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleCopyPrompt(
                                  scene.imagePrompt,
                                  `Prompt Image ${scene.title} disalin!`,
                                  scene.sceneKey,
                                  `Image ${scene.title}`
                                )
                              }
                              className="h-7 px-2.5 text-[11px] font-medium rounded-lg cursor-pointer"
                            >
                              Copy Image
                            </Button>
                          </div>
                          <div className="p-2.5 rounded-lg bg-secondary/40 dark:bg-slate-950 font-mono text-[10.5px] text-foreground leading-relaxed max-h-24 overflow-y-auto break-words">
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

                      {renderSceneRevisionBlock(scene)}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* SECTION E: GOOGLE FLOW EXECUTION WORKFLOW (7 STEPS) */}
          <GoogleFlowExecutionWorkflow
            modeLabel={modeMeta.shortLabel}
            onCopyAllImages={() =>
              handleCopyPrompt(
                buildNonUgcAllImagePromptsText(output),
                "Seluruh Prompt Image (3 Scene) disalin!",
                "execution",
                "Semua Prompt Image"
              )
            }
            onCopyAllVideos={() =>
              handleCopyPrompt(
                buildNonUgcAllVideoPromptsText(output, config),
                "Seluruh Prompt Video Google Flow (3 Scene) disalin!",
                "execution",
                "Semua Prompt Google Flow"
              )
            }
            hasFlowGuide={flowGuideTarget?.location === "execution"}
            copiedGuideLabel={flowGuideTarget?.label}
            onHideFlowGuide={() => setFlowGuideTarget(null)}
          />

          {/* SECTION F & G: QUALITY REVIEW / PRODUCTION STATUS & CAMPAIGN PACK SELECTION */}
          <ProductionQualityReviewAndPackPanel
            activeMode={mode}
            productionStatus={productionStatus}
            isVideoReviewed={isVideoReviewed}
            onToggleRendered={onToggleRendered}
            onToggleReviewed={onToggleReviewed}
            selectedVideoPackMode={selectedVideoPackMode}
            onSelectVideoPackMode={onSelectVideoPackMode}
            isSelectedForCampaignPack={isSelectedForCampaignPack}
            onSelectForCampaignPack={onSelectForCampaignPack}
            modeStatuses={modeStatuses}
            modeReviewedMap={modeReviewedMap}
          />
        </div>
      )}
    </div>
  );
}
