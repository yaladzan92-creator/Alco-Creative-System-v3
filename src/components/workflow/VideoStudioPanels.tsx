import React from "react";
import {
  Check,
  CheckCircle2,
  Circle,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  ShieldCheck,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  openGoogleFlowExternal,
  VIDEO_PRODUCTION_MODE_ORDER,
  VIDEO_PRODUCTION_MODES,
  type VideoProductionMode,
  type VideoProductionStatus,
} from "@/lib/videoAdsStudio";
import GoogleFlowGuidePanel from "./GoogleFlowGuidePanel";

export type ProductionSceneViewMode = "workspace" | "overview";

export function formatProductionStatusLabel(
  status: VideoProductionStatus | undefined,
  isReviewed: boolean
): string {
  if (status === "video_rendered" && isReviewed) return "Video Reviewed";
  if (status === "video_rendered") return "Video Rendered";
  if (status === "prompt_generated") return "Prompt Ready";
  if (status === "script_generated") return "Script Ready";
  return "Belum Dibuat";
}

export function getProductionStatusTone(
  status: VideoProductionStatus | undefined,
  isReviewed: boolean
): string {
  if (status === "video_rendered" && isReviewed) {
    return "text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/30";
  }
  if (status === "video_rendered") {
    return "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25";
  }
  if (status === "prompt_generated") {
    return "text-primary bg-primary/10 border-primary/25";
  }
  if (status === "script_generated") {
    return "text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/25";
  }
  return "text-muted-foreground bg-secondary/40 border-border";
}

interface GoogleFlowExecutionWorkflowProps {
  modeLabel: string;
  onCopyAllImages: () => void;
  onCopyAllVideos: () => void;
  hasFlowGuide?: boolean;
  copiedGuideLabel?: string;
  onHideFlowGuide?: () => void;
  imageStepHint?: string;
}

export function GoogleFlowExecutionWorkflow({
  modeLabel,
  onCopyAllImages,
  onCopyAllVideos,
  hasFlowGuide,
  copiedGuideLabel,
  onHideFlowGuide,
  imageStepHint,
}: GoogleFlowExecutionWorkflowProps) {
  const [completedSteps, setCompletedSteps] = React.useState<Record<number, boolean>>({});

  const toggleStep = (stepNumber: number) => {
    setCompletedSteps((prev) => ({ ...prev, [stepNumber]: !prev[stepNumber] }));
  };

  const steps = [
    {
      num: 1,
      title: "Siapkan image reference",
      detail:
        imageStepHint ||
        "Siapkan cover, preview produk, atau foto referensi sesuai konsep visual yang diinginkan.",
    },
    {
      num: 2,
      title: "Copy image prompt",
      detail: "Salin prompt gambar per scene atau seluruh scene sekaligus.",
      actionLabel: "Copy Image Prompts",
      onAction: onCopyAllImages,
      icon: ImageIcon,
    },
    {
      num: 3,
      title: "Buat image reference",
      detail: "Generate gambar awal (9:16) di generator gambar pilihan Anda bila belum tersedia.",
    },
    {
      num: 4,
      title: "Copy video prompt",
      detail: "Salin prompt Google Flow (8 detik, 9:16) lengkap dengan arahan audio.",
      actionLabel: "Copy Video Prompts",
      onAction: onCopyAllVideos,
      icon: Video,
    },
    {
      num: 5,
      title: "Buka Google Flow",
      detail: "Masuk ke Google Flow di tab baru untuk memulai proses render video.",
      actionLabel: "Buka Google Flow",
      onAction: () => openGoogleFlowExternal(),
      icon: ExternalLink,
    },
    {
      num: 6,
      title: "Generate video",
      detail: "Tempel image reference dan prompt video per scene (Hook, Solution, CTA).",
    },
    {
      num: 7,
      title: "Periksa hasil",
      detail: "Cek visual, ritme 8 detik, audio, dan teks sebelum menandai status selesai.",
    },
  ];

  const doneCount = Object.values(completedSteps).filter(Boolean).length;

  return (
    <section
      aria-label="Alur Eksekusi Google Flow"
      data-testid="google-flow-execution-workflow"
      className="rounded-2xl border border-border bg-card p-5 space-y-4 text-left"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3.5">
        <div className="space-y-0.5">
          <h4 className="text-sm font-semibold text-foreground">
            Google Flow Execution · {modeLabel}
          </h4>
          <p className="text-xs text-muted-foreground">
            Ikuti 7 langkah produksi dari persiapan visual hingga pengecekan hasil video.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {doneCount}/7 langkah ditandai
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => openGoogleFlowExternal()}
            className="h-8 px-3 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium rounded-lg cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Buka Google Flow</span>
          </Button>
        </div>
      </div>

      {hasFlowGuide && onHideFlowGuide && (
        <GoogleFlowGuidePanel
          visible
          copiedLabel={copiedGuideLabel}
          onHide={onHideFlowGuide}
        />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
        {steps.map((step) => {
          const isChecked = Boolean(completedSteps[step.num]);
          const ActionIcon = step.icon;
          return (
            <div
              key={step.num}
              className={cn(
                "rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition-colors",
                isChecked
                  ? "border-emerald-500/40 bg-emerald-500/5"
                  : "border-border bg-background/70"
              )}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold text-primary tabular-nums">
                    Langkah {step.num}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleStep(step.num)}
                    aria-label={`Tandai Langkah ${step.num}`}
                    className="text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    {isChecked ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Circle className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <p className="text-xs font-medium text-foreground leading-snug">
                  {step.title}
                </p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {step.detail}
                </p>
              </div>

              {step.onAction && ActionIcon && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={step.onAction}
                  className="h-7 px-2.5 text-[11px] font-medium rounded-lg w-full justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <ActionIcon className="w-3 h-3 shrink-0" />
                  <span className="truncate">{step.actionLabel}</span>
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

interface ProductionQualityReviewAndPackPanelProps {
  activeMode: VideoProductionMode;
  productionStatus: VideoProductionStatus;
  isVideoReviewed: boolean;
  onToggleRendered: (rendered: boolean) => void;
  onToggleReviewed?: (reviewed: boolean) => void;
  selectedVideoPackMode?: VideoProductionMode;
  onSelectVideoPackMode?: (mode: VideoProductionMode) => void;
  isSelectedForCampaignPack?: boolean;
  onSelectForCampaignPack?: () => void;
  modeStatuses?: Partial<Record<VideoProductionMode, VideoProductionStatus>>;
  modeReviewedMap?: Partial<Record<VideoProductionMode, boolean>>;
}

export function ProductionQualityReviewAndPackPanel({
  activeMode,
  productionStatus,
  isVideoReviewed,
  onToggleRendered,
  onToggleReviewed,
  selectedVideoPackMode,
  onSelectVideoPackMode,
  isSelectedForCampaignPack,
  onSelectForCampaignPack,
  modeStatuses,
  modeReviewedMap,
}: ProductionQualityReviewAndPackPanelProps) {
  const effectivePackMode =
    selectedVideoPackMode ?? (isSelectedForCampaignPack ? activeMode : undefined);
  const isCurrentActiveInPack = Boolean(
    isSelectedForCampaignPack || (selectedVideoPackMode && selectedVideoPackMode === activeMode)
  );

  const stages = [
    {
      id: "script",
      label: "Script Ready",
      active:
        productionStatus === "script_generated" ||
        productionStatus === "prompt_generated" ||
        productionStatus === "video_rendered",
    },
    {
      id: "prompt",
      label: "Prompt Ready",
      active: productionStatus === "prompt_generated" || productionStatus === "video_rendered",
    },
    {
      id: "rendered",
      label: "Video Rendered",
      active: productionStatus === "video_rendered",
    },
    {
      id: "reviewed",
      label: "Video Reviewed",
      active: productionStatus === "video_rendered" && isVideoReviewed,
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-left">
      {/* SECTION F: QUALITY REVIEW / PRODUCTION STATUS */}
      <section
        aria-label="Status Produksi dan Quality Review"
        data-testid="video-quality-review-panel"
        className="lg:col-span-6 rounded-2xl border border-border bg-card p-5 space-y-4 flex flex-col justify-between"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div className="space-y-0.5">
              <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-primary" />
                <span>Quality Review & Status Produksi</span>
              </h4>
              <p className="text-xs text-muted-foreground">
                Menyalin prompt hanya berarti Prompt Ready. Konfirmasi Video Rendered dan Video Reviewed setelah video dicek.
              </p>
            </div>
            <span
              className={cn(
                "px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap shrink-0",
                getProductionStatusTone(productionStatus, isVideoReviewed)
              )}
            >
              {formatProductionStatusLabel(productionStatus, isVideoReviewed)}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {stages.map((stage) => (
              <div
                key={stage.id}
                className={cn(
                  "rounded-lg border px-2.5 py-2 flex items-center gap-1.5 text-xs font-medium",
                  stage.active
                    ? "border-emerald-500/35 bg-emerald-500/10 text-foreground"
                    : "border-border bg-background/60 text-muted-foreground"
                )}
              >
                {stage.active ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                ) : (
                  <Circle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">{stage.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="button"
            size="sm"
            variant={productionStatus === "video_rendered" ? "default" : "outline"}
            onClick={() => onToggleRendered(productionStatus !== "video_rendered")}
            className={cn(
              "h-8.5 px-3 text-xs font-medium rounded-lg cursor-pointer flex items-center gap-1.5 whitespace-nowrap",
              productionStatus === "video_rendered"
                ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                : "border-border text-foreground hover:bg-secondary/50"
            )}
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              {productionStatus === "video_rendered"
                ? "Video Rendered (Terkonfirmasi)"
                : "Tandai Video Rendered"}
            </span>
          </Button>

          {onToggleReviewed && (
            <Button
              type="button"
              size="sm"
              variant={isVideoReviewed ? "default" : "outline"}
              disabled={productionStatus !== "video_rendered"}
              onClick={() => onToggleReviewed(!isVideoReviewed)}
              className={cn(
                "h-8.5 px-3 text-xs font-medium rounded-lg cursor-pointer flex items-center gap-1.5 whitespace-nowrap",
                productionStatus !== "video_rendered"
                  ? "opacity-50 cursor-not-allowed"
                  : isVideoReviewed
                  ? "bg-primary hover:bg-primary/90 text-primary-foreground"
                  : "border-border text-foreground hover:bg-secondary/50"
              )}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {isVideoReviewed ? "Video Reviewed (Lolos QC)" : "Tandai Video Reviewed"}
              </span>
            </Button>
          )}
        </div>
      </section>

      {/* SECTION G: CAMPAIGN PACK SELECTION */}
      <section
        aria-label="Pemilihan Sumber Campaign Pack"
        data-testid="campaign-pack-selection-panel"
        className="lg:col-span-6 rounded-2xl border border-border bg-card p-5 space-y-4 flex flex-col justify-between"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div className="space-y-0.5">
              <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-primary" />
                <span>Campaign Pack Selection</span>
              </h4>
              <p className="text-xs text-muted-foreground">
                Pilih mode yang dikirim ke Campaign Pack. Mode lain tetap tersimpan aman dan tidak terhapus.
              </p>
            </div>
            <span
              className={cn(
                "px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap shrink-0",
                isCurrentActiveInPack
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "border-border bg-secondary/40 text-muted-foreground"
              )}
            >
              {isCurrentActiveInPack ? "Selected for Campaign Pack" : "Not Selected"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-border bg-background/60 px-3 py-2">
              <span className="text-[11px] text-muted-foreground block">Active Production Mode</span>
              <span className="font-semibold text-foreground">
                {VIDEO_PRODUCTION_MODES[activeMode].shortLabel}
              </span>
            </div>
            <div className="rounded-lg border border-border bg-background/60 px-3 py-2">
              <span className="text-[11px] text-muted-foreground block">Campaign Pack Source</span>
              <span className="font-semibold text-foreground">
                {effectivePackMode ? VIDEO_PRODUCTION_MODES[effectivePackMode].shortLabel : "Belum dipilih"}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          {onSelectVideoPackMode ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {VIDEO_PRODUCTION_MODE_ORDER.map((modeId) => {
                const isPackSource = effectivePackMode === modeId;
                const modeSt = modeStatuses?.[modeId];
                const modeRev = Boolean(modeReviewedMap?.[modeId]);
                return (
                  <button
                    key={modeId}
                    type="button"
                    onClick={() => onSelectVideoPackMode(modeId)}
                    className={cn(
                      "rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer",
                      isPackSource
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-border bg-background hover:bg-secondary/50 text-foreground"
                    )}
                  >
                    <div className="text-xs font-semibold flex items-center justify-between gap-1">
                      <span className="truncate">{VIDEO_PRODUCTION_MODES[modeId].shortLabel}</span>
                      {isPackSource && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </div>
                    <div
                      className={cn(
                        "text-[10.5px] truncate mt-0.5",
                        isPackSource ? "text-emerald-100" : "text-muted-foreground"
                      )}
                    >
                      {formatProductionStatusLabel(modeSt, modeRev)}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            onSelectForCampaignPack && (
              <Button
                type="button"
                size="sm"
                variant={isCurrentActiveInPack ? "default" : "outline"}
                onClick={onSelectForCampaignPack}
                className={cn(
                  "h-8.5 px-3 text-xs font-medium rounded-lg cursor-pointer",
                  isCurrentActiveInPack
                    ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                    : "border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                )}
              >
                <Check className="w-3.5 h-3.5 mr-1.5" />
                {isCurrentActiveInPack ? "Selected for Campaign Pack" : "Pakai Mode Ini di Campaign Pack"}
              </Button>
            )
          )}
        </div>
      </section>
    </div>
  );
}
