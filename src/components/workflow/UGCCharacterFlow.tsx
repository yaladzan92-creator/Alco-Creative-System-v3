import React from "react";
import {
  BookOpen,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Copy,
  FileText,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  RefreshCcw,
  Sliders,
  Sparkles,
  Upload,
  User,
  UserPlus,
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
import { type VideoProductionMode, type VideoProductionStatus } from "@/lib/videoAdsStudio";

type SceneKey = "scene1" | "scene2" | "scene3";

type SceneData = {
  title?: string;
  time?: string;
  objective?: string;
  visualDescription?: string;
  audioScript?: string;
  onScreenText?: string;
  subtitleText?: string;
  ctaText?: string;
  emotion?: string;
  cameraDirection?: string;
  googleFlowPrompt?: string;
};

interface UGCCharacterFlowProps {
  activeSubTab: "form" | "output";
  setActiveSubTab: (tab: "form" | "output") => void;
  ugcCharacterSource?: "ai" | "upload" | "library";
  setUgcCharacterSource?: (v: "ai" | "upload" | "library") => void;
  ugcGender?: "female" | "male";
  setUgcGender?: (v: "female" | "male") => void;
  ugcAgeRange?: "20-25" | "26-35" | "36-45" | "auto";
  setUgcAgeRange?: (v: "20-25" | "26-35" | "36-45" | "auto") => void;
  ugcTargetDemographic: string;
  setUgcTargetDemographic: (v: string) => void;
  ugcTopicFocus: string;
  setUgcTopicFocus: (v: string) => void;
  ugcModelImage?: string;
  setUgcModelImage?: (v: string) => void;
  ugcDigitalProductTitle?: string;
  setUgcDigitalProductTitle?: (v: string) => void;
  ugcProductCoverImage?: string;
  setUgcProductCoverImage?: (v: string) => void;
  selectedCharacterId: string;
  setSelectedCharacterId: (v: string) => void;
  characterLibrary: any[];
  ugcOutput: any;
  ugcLoading: boolean;
  handleGenerateUGCCharacterFlow: (customRevision?: string) => Promise<void>;
  handleSaveCharacterToLibrary: (charToSave: any) => void;
  handleDeleteCharacter: (id: string) => void;
  handleDownloadCharacterImage?: (imageUrl: string, fileName?: string) => void;
  hasOutput: boolean;

  // Scene Notes & AI Assistance & Regenerate Props
  scene1Note?: string;
  setScene1Note?: (v: string) => void;
  scene2Note?: string;
  setScene2Note?: (v: string) => void;
  scene3Note?: string;
  setScene3Note?: (v: string) => void;
  handleGetAISceneNoteSuggestion?: (sceneKey: SceneKey) => Promise<void>;
  aiNoteLoading?: Record<string, boolean>;
  handleRegenerateScene?: (sceneKey: SceneKey) => Promise<void>;
  regenerateSceneLoading?: Record<string, boolean>;

  // Multi-format Video Studio integration props (UI wrapper only)
  productionStatus?: VideoProductionStatus;
  isVideoReviewed?: boolean;
  onToggleRendered?: (rendered: boolean) => void;
  onToggleReviewed?: (reviewed: boolean) => void;
  selectedVideoPackMode?: VideoProductionMode;
  onSelectVideoPackMode?: (mode: VideoProductionMode) => void;
  modeStatuses?: Partial<Record<VideoProductionMode, VideoProductionStatus>>;
  modeReviewedMap?: Partial<Record<VideoProductionMode, boolean>>;
  isSelectedForCampaignPack?: boolean;
  onSelectForCampaignPack?: () => void;
}

const SCENE_META: Record<
  SceneKey,
  { title: string; duration: string; objective: string; accent: "rose" | "emerald" | "amber" }
> = {
  scene1: {
    title: "Scene 1: Hook (8 Detik)",
    duration: "8s duration",
    objective: "Hook",
    accent: "rose",
  },
  scene2: {
    title: "Scene 2: Solution (8 Detik)",
    duration: "8s duration",
    objective: "Solution",
    accent: "emerald",
  },
  scene3: {
    title: "Scene 3: CTA (8 Detik)",
    duration: "8s duration",
    objective: "CTA",
    accent: "amber",
  },
};

function toQuotedLine(value?: string, fallback = "[Isi teks belum tersedia]") {
  const text = (value || "").trim();
  if (!text) return `"${fallback}"`;
  return `"${text.replace(/^"+|"+$/g, "")}"`;
}

function normalizeSingleLine(value?: string, fallback = "-") {
  const text = (value || "").trim();
  return text || fallback;
}

function getAccentClasses(accent: "rose" | "emerald" | "amber") {
  if (accent === "rose") {
    return {
      chip: "bg-rose-500/10 text-rose-500 border border-rose-500/20",
      box: "bg-rose-950/20 border border-rose-500/30",
      button: "bg-rose-600 hover:bg-rose-500 text-white",
      label: "text-rose-400",
    };
  }
  if (accent === "emerald") {
    return {
      chip: "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20",
      box: "bg-emerald-950/20 border border-emerald-500/30",
      button: "bg-emerald-600 hover:bg-emerald-500 text-white",
      label: "text-emerald-400",
    };
  }
  return {
    chip: "bg-amber-500/10 text-amber-500 border border-amber-500/20",
    box: "bg-amber-950/20 border border-amber-500/30",
    button: "bg-amber-600 hover:bg-amber-500 text-white",
    label: "text-amber-400",
  };
}

function buildSceneHeading(sceneKey: SceneKey, rawScene: SceneData | undefined) {
  const explicitTitle = (rawScene?.title || "").trim();
  if (explicitTitle.startsWith("Scene ")) return explicitTitle;
  return SCENE_META[sceneKey].title;
}

function buildSceneScriptText(sceneKey: SceneKey, rawScene: SceneData | undefined) {
  const textLine1 = rawScene?.onScreenText || rawScene?.subtitleText;
  const textLine2 = rawScene?.audioScript || rawScene?.ctaText;
  const highlight = rawScene?.ctaText || rawScene?.onScreenText || rawScene?.subtitleText;

  return [
    buildSceneHeading(sceneKey, rawScene),
    "",
    "Teks:",
    toQuotedLine(textLine1),
    toQuotedLine(textLine2),
    `Highlight: ${toQuotedLine(highlight, "Isi highlight belum tersedia")}`,
    `Visual: ${normalizeSingleLine(rawScene?.visualDescription)}`,
    `Emosi: ${normalizeSingleLine(rawScene?.emotion)}`,
  ].join("\n").trim();
}

function buildCharacterDescriptor(ugcOutput: any) {
  const profile = ugcOutput?.characterProfile || {};
  const name = profile.name || "";
  const appearance = profile.faceAndAppearance || profile.appearance || "";
  const clothing = profile.clothing || "";
  const speakingStyle = profile.speakingStyle || "";

  const gender = profile.gender || ugcOutput?.gender || "";
  const ageRange = profile.ageRange || ugcOutput?.ageRange || "";
  const characterSource = ugcOutput?.characterSource || "";

  const isMale = gender === "male" || /pria|male|man|cowok|laki/i.test(`${name} ${appearance}`);
  const isFemale = gender === "female" || /wanita|female|woman|cewek|perempuan/i.test(`${name} ${appearance}`);
  const ageStr = ageRange && ageRange !== "auto" ? `${ageRange} years old ` : "";

  let descriptor = "";
  let possessive = isMale ? "his" : isFemale ? "her" : "their";
  let pronoun = "The creator";

  if (characterSource === "upload" || (!characterSource && (ugcOutput?.productCoverImage || ugcOutput?.modelImage))) {
    descriptor = "the creator from the reference image";
  } else if (name && name !== "Nama Persona Karakter" && name !== "the creator" && name !== "Kreator UGC AI") {
    descriptor = `${name}, a ${ageStr}Southeast Asian ${isMale ? "male " : isFemale ? "female " : ""}creator`.replace(/\s+/g, " ").trim();
  } else {
    descriptor = `a ${ageStr}Southeast Asian ${isMale ? "male " : isFemale ? "female " : ""}creator`.replace(/\s+/g, " ").trim();
  }

  return { name: name || "the creator", descriptor, possessive, pronoun, appearance, clothing, speakingStyle, gender: isMale ? "male" : "female", ageRange };
}

export function formatNarrativeGoogleFlowPrompt(
  sceneKey: SceneKey,
  scene: SceneData | undefined,
  ugcOutput: any,
  rawPrompt?: string
): string {
  if (
    rawPrompt &&
    rawPrompt.startsWith("A 9:16 vertical") &&
    rawPrompt.endsWith("8 seconds.") &&
    rawPrompt.includes("speaking in Indonesian") &&
    !rawPrompt.includes("===") &&
    !rawPrompt.includes("Visual:") &&
    !rawPrompt.includes("Audio:")
  ) {
    return rawPrompt.trim();
  }

  let speechText = (
    scene?.audioScript ||
    scene?.onScreenText ||
    scene?.subtitleText ||
    scene?.ctaText ||
    ""
  )
    .replace(/^"+|"+$/g, "")
    .trim();

  if (!speechText) {
    speechText =
      sceneKey === "scene1"
        ? "Solusi serba praktis yang bikin pekerjaan kamu selesai lebih cepat."
        : sceneKey === "scene2"
        ? "Lihat sendiri gimana fitur ini mempermudah alur kerja harian kamu."
        : "Coba sekarang dan rasakan sendiri kemudahannya lewat tombol di bawah.";
  }

  const { descriptor } = buildCharacterDescriptor(ugcOutput);

  // Controlled shot variation per scene
  // Scene 1: close-up / medium close-up / over-the-shoulder reaction
  // Scene 2: medium shot / medium close-up / insert shot ke product atau screen
  // Scene 3: close-up / medium shot / slight push-in CTA shot
  const cameraDir = (scene?.cameraDirection || "").toLowerCase();
  let shotType = "close-up";
  if (sceneKey === "scene1") {
    if (cameraDir.includes("over-the-shoulder") || cameraDir.includes("shoulder")) {
      shotType = "over-the-shoulder reaction";
    } else if (cameraDir.includes("medium close-up")) {
      shotType = "medium close-up";
    } else {
      shotType = "close-up";
    }
  } else if (sceneKey === "scene2") {
    if (cameraDir.includes("insert") || cameraDir.includes("screen") || cameraDir.includes("product")) {
      shotType = "insert";
    } else if (cameraDir.includes("medium close-up")) {
      shotType = "medium close-up";
    } else {
      shotType = "medium";
    }
  } else {
    if (cameraDir.includes("push-in") || cameraDir.includes("cta")) {
      shotType = "slight push-in CTA";
    } else if (cameraDir.includes("medium")) {
      shotType = "medium";
    } else {
      shotType = "close-up";
    }
  }

  const setting =
    sceneKey === "scene1"
      ? "in front of a laptop"
      : sceneKey === "scene2"
      ? "holding a smartphone demonstrating the solution"
      : "in a bright natural indoor setting";

  return `A 9:16 vertical ${shotType} shot of ${descriptor} ${setting}. The creator delivers a realistic monologue directly to the camera with natural mouth movements speaking in Indonesian synchronizing to: "${speechText}". Natural indoor lighting, UGC style, 8 seconds.`;
}

function buildFallbackGoogleFlowPrompt(sceneKey: SceneKey, scene: SceneData | undefined, ugcOutput: any) {
  return formatNarrativeGoogleFlowPrompt(sceneKey, scene, ugcOutput);
}

function getCharacterImagePrompt(ugcOutput: any): string {
  if (ugcOutput?.characterReferenceImagePrompt) {
    return ugcOutput.characterReferenceImagePrompt;
  }
  const { descriptor, appearance } = buildCharacterDescriptor(ugcOutput);
  const clothing = ugcOutput?.characterProfile?.clothing || "casual modern outfit";
  return `Master Character Reference Photo. Vertical 9:16 aspect ratio (--ar 9:16). Photorealistic headshot portrait of ${descriptor}, wearing ${clothing}. Authentic candid indoor room lighting, natural skin texture with visible pores, realistic eyes, soft daylight, high resolution mobile camera photo --no cgi, 3d render, plastic skin, cartoon, deformed.`;
}

function getSceneImagePrompt(sceneKey: SceneKey, ugcOutput: any): string {
  const mapKey: Record<SceneKey, string> = {
    scene1: "scene1ReferenceImagePrompt",
    scene2: "scene2ReferenceImagePrompt",
    scene3: "scene3ReferenceImagePrompt",
  };
  const specific = ugcOutput?.sceneVisualPrompts?.[mapKey[sceneKey]];
  if (specific) return specific;

  const scene = ugcOutput?.script?.[sceneKey];
  const { descriptor, possessive } = buildCharacterDescriptor(ugcOutput);
  const visual = scene?.visualDescription || "candid room setting";

  if (sceneKey === "scene1") {
    return `Vertical 9:16 realistic photo (--ar 9:16). Medium close-up of ${descriptor}, reacting with concern to ${possessive} smartphone screen. ${visual}, candid mobile camera style, natural window daylight, authentic skin texture, 100% same character facial identity, no CGI.`;
  }
  if (sceneKey === "scene2") {
    return `Vertical 9:16 realistic photo (--ar 9:16). Medium shot of ${descriptor}, smiling warmly while holding ${possessive} smartphone to demonstrate a product solution. ${visual}, bright indoor room lighting, clean candid photo, realistic hands, 100% same character facial identity, no CGI.`;
  }
  return `Vertical 9:16 realistic photo (--ar 9:16). Close-up portrait of ${descriptor}, smiling confidently and gesturing downward toward the bottom screen CTA. ${visual}, warm ambient room lighting, engaging creator photo style, 100% same character facial identity, no CGI.`;
}

function getAllImagePromptsText(ugcOutput: any): string {
  if (!ugcOutput) return "";
  const master = getCharacterImagePrompt(ugcOutput);
  const s1 = getSceneImagePrompt("scene1", ugcOutput);
  const s2 = getSceneImagePrompt("scene2", ugcOutput);
  const isThreeScene = ugcOutput?.formatMode !== "2_scene";
  const s3 = isThreeScene ? getSceneImagePrompt("scene3", ugcOutput) : null;

  return [
    `=== MASTER CHARACTER REFERENCE IMAGE PROMPT ===\n${master}`,
    `=== SCENE 1 IMAGE PROMPT (HOOK PHOTO) ===\n${s1}`,
    `=== SCENE 2 IMAGE PROMPT (SOLUTION PHOTO) ===\n${s2}`,
    s3 ? `=== SCENE 3 IMAGE PROMPT (CTA PHOTO) ===\n${s3}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export default function UGCCharacterFlow({
  activeSubTab,
  setActiveSubTab,
  ugcCharacterSource = "ai",
  setUgcCharacterSource,
  ugcGender = "female",
  setUgcGender,
  ugcAgeRange = "20-25",
  setUgcAgeRange,
  ugcTargetDemographic,
  setUgcTargetDemographic,
  ugcTopicFocus,
  setUgcTopicFocus,
  ugcModelImage = "",
  setUgcModelImage,
  ugcDigitalProductTitle = "",
  setUgcDigitalProductTitle,
  ugcProductCoverImage = "",
  setUgcProductCoverImage,
  selectedCharacterId,
  setSelectedCharacterId,
  characterLibrary,
  ugcOutput,
  ugcLoading,
  handleGenerateUGCCharacterFlow,
  handleSaveCharacterToLibrary,
  handleDeleteCharacter,
  hasOutput,
  scene1Note = "",
  setScene1Note,
  scene2Note = "",
  setScene2Note,
  scene3Note = "",
  setScene3Note,
  handleGetAISceneNoteSuggestion,
  aiNoteLoading = {},
  handleRegenerateScene,
  regenerateSceneLoading = {},
  productionStatus = "not_generated",
  isVideoReviewed = false,
  onToggleRendered,
  onToggleReviewed,
  selectedVideoPackMode,
  onSelectVideoPackMode,
  modeStatuses,
  modeReviewedMap,
  isSelectedForCampaignPack,
  onSelectForCampaignPack,
}: UGCCharacterFlowProps) {
  const [showAdvancedForm, setShowAdvancedForm] = React.useState<boolean>(false);
  const [workspaceView, setWorkspaceView] = React.useState<ProductionSceneViewMode>("workspace");
  const [activeSceneIdx, setActiveSceneIdx] = React.useState<number>(0);
  const [showFullPackPreview, setShowFullPackPreview] = React.useState<boolean>(false);
  const [showMasterImages, setShowMasterImages] = React.useState<boolean>(false);
  const [showCharacterLibrary, setShowCharacterLibrary] = React.useState<boolean>(false);
  const [showSceneRevision, setShowSceneRevision] = React.useState<Record<string, boolean>>({});
  const [flowGuideTarget, setFlowGuideTarget] = React.useState<{ location: string; label: string } | null>(null);

  const handleCopy = async (
    text: string,
    successMessage: string,
    guideTarget?: { location: string; label: string }
  ) => {
    const ok = guideTarget
      ? await copyPromptWithGuide(text, safeCopyToClipboard, () => setFlowGuideTarget(guideTarget))
      : await safeCopyToClipboard(text);
    if (ok) toast.success(successMessage);
    else toast.error("Gagal menyalin teks.");
  };

  const isThreeScene = ugcOutput?.formatMode === "2_scene" ? false : true;
  const sceneKeys: SceneKey[] = isThreeScene ? ["scene1", "scene2", "scene3"] : ["scene1", "scene2"];

  React.useEffect(() => {
    setActiveSceneIdx(0);
  }, [ugcOutput?.digitalProductTitle, sceneKeys.length]);

  const getSceneText = (sceneKey: SceneKey) => buildSceneScriptText(sceneKey, ugcOutput?.script?.[sceneKey]);

  const getSceneVideoPrompt = (sceneKey: SceneKey) => {
    const rawPrompt =
      ugcOutput?.googleFlowPrompts?.[`${sceneKey}Prompt`] ||
      ugcOutput?.script?.[sceneKey]?.googleFlowPrompt;
    return formatNarrativeGoogleFlowPrompt(sceneKey, ugcOutput?.script?.[sceneKey], ugcOutput, rawPrompt);
  };

  const getAllVideoPromptsText = () => {
    if (!ugcOutput) return "";
    return sceneKeys
      .map(
        (sceneKey, idx) =>
          `=== GOOGLE FLOW VIDEO PROMPT SCENE ${idx + 1} (${SCENE_META[sceneKey].objective}) ===\n${getSceneVideoPrompt(
            sceneKey
          )}`
      )
      .join("\n\n");
  };

  const getFullScriptText = () => {
    if (!ugcOutput) return "";

    const productName =
      ugcOutput.digitalProductTitle ||
      ugcDigitalProductTitle ||
      ugcTopicFocus ||
      "Produk Digital / Campaign Meta Ads";

    const characterName = ugcOutput.characterProfile?.name || "Kreator Video";

    const packageHeader = [
      "Berikut adalah paket prompt iklan 3-Scene (masing-masing 8 detik) yang dioptimalkan untuk konten Meta Ads dengan karakter berbicara Bahasa Indonesia.",
      "",
      `Produk: ${productName}`,
      `Karakter: ${characterName}`,
      "",
      "- Paket 1: Gaya Ekspresif & Interaktif (Video Ads Kasual)",
      "",
    ].join("\n");

    const sceneBlocks = sceneKeys
      .map((sceneKey) => {
        const title = buildSceneHeading(sceneKey, ugcOutput?.script?.[sceneKey]);
        return [
          `- ${title}`,
          `  Script:`,
          getSceneText(sceneKey)
            .split("\n")
            .map((line) => `  ${line}`)
            .join("\n"),
          "",
          `  Prompt Image: ${getSceneImagePrompt(sceneKey, ugcOutput)}`,
          "",
          `  Prompt Video: ${getSceneVideoPrompt(sceneKey)}`,
        ].join("\n");
      })
      .join("\n\n");

    return `${packageHeader}${sceneBlocks}`.trim();
  };

  const handleFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter?: (val: string) => void
  ) => {
    if (!setter) return;
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ukuran file maksimal 5MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (evt) => {
      if (evt.target?.result) {
        setter(evt.target.result as string);
        toast.success("Gambar berhasil diunggah!");
      }
    };
    reader.readAsDataURL(file);
  };

  const renderSceneRevisionBlock = (sceneKey: SceneKey, title: string) => {
    const currentNote = sceneKey === "scene1" ? scene1Note : sceneKey === "scene2" ? scene2Note : scene3Note;
    const setNote = sceneKey === "scene1" ? setScene1Note : sceneKey === "scene2" ? setScene2Note : setScene3Note;
    const isRevisionOpen = !!showSceneRevision[sceneKey];

    return (
      <div className="pt-2 border-t border-border/60">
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
          <span className="flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>Revisi & Regenerate {title} {currentNote ? "(Ada Catatan)" : ""}</span>
          </span>
          <ChevronDown className={cn("w-3.5 h-3.5 transition-transform duration-200", isRevisionOpen && "rotate-180")} />
        </button>

        {isRevisionOpen && (
          <div className="mt-2.5 p-3.5 bg-secondary/25 rounded-xl border border-border space-y-3 animate-in fade-in duration-200">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Catatan Revisi ({SCENE_META[sceneKey].objective})
                </span>
                {handleGetAISceneNoteSuggestion && (
                  <button
                    type="button"
                    onClick={() => handleGetAISceneNoteSuggestion(sceneKey)}
                    disabled={aiNoteLoading?.[sceneKey]}
                    className="text-xs font-medium text-primary hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    {aiNoteLoading?.[sceneKey] ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    <span>Saran AI</span>
                  </button>
                )}
              </div>
              <textarea
                value={currentNote}
                onChange={(e) => setNote?.(e.target.value)}
                placeholder={`Masukkan arahan revisi khusus untuk ${title}...`}
                className="w-full min-h-[56px] p-2.5 text-xs bg-background border border-border rounded-lg text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            {handleRegenerateScene && (
              <Button
                size="sm"
                onClick={() => handleRegenerateScene(sceneKey)}
                disabled={regenerateSceneLoading?.[sceneKey]}
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs h-8.5 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {regenerateSceneLoading?.[sceneKey] ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Meregenerasi {title}...</span>
                  </>
                ) : (
                  <>
                    <RefreshCcw className="w-3.5 h-3.5" />
                    <span>Regenerate Scene Ini</span>
                  </>
                )}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderSceneScriptCard = (sceneKey: SceneKey, idx: number) => {
    const scene = ugcOutput?.script?.[sceneKey] || {};
    const meta = SCENE_META[sceneKey];
    const scriptText = getSceneText(sceneKey);
    const title = buildSceneHeading(sceneKey, scene);
    const duration = scene.time || meta.duration;
    const sceneImagePrompt = getSceneImagePrompt(sceneKey, ugcOutput);
    const sceneVideoPrompt = getSceneVideoPrompt(sceneKey);
    const cleanAudioScript = (scene?.audioScript || "").replace(/^"+|"+$/g, "").trim();
    const voiceDelivery =
      [
        ugcOutput?.characterProfile?.speakingStyle,
        scene?.emotion ? `Emosi: ${normalizeSingleLine(scene.emotion)}` : "",
      ]
        .filter(Boolean)
        .join(" · ") || "Dialog langsung ke kamera dengan intonasi natural & meyakinkan";

    return (
      <div key={sceneKey} className="p-4 bg-background/60 border border-border rounded-2xl space-y-3.5 flex flex-col justify-between">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
            <div>
              <h4 className="text-sm font-semibold text-foreground">{title}</h4>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {duration} · {meta.objective}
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

          {/* 1. Audio & Narasi + Overlay */}
          <div className="p-3 rounded-xl bg-card border border-border space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-muted-foreground flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5" /> Audio & Narasi + Overlay
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!cleanAudioScript}
                  onClick={() => handleCopy(cleanAudioScript, `Naskah audio ${title} disalin!`)}
                  className="h-7 px-2 text-[11px] font-medium rounded-lg cursor-pointer"
                >
                  Copy Naskah Audio
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopy(scriptText, `${title} script disalin!`)}
                  className="h-7 px-2 text-[11px] font-medium rounded-lg cursor-pointer"
                >
                  Copy Script
                </Button>
              </div>
            </div>
            <p className="text-foreground line-clamp-3">{normalizeSingleLine(scene?.visualDescription)}</p>
            <p className="text-foreground font-medium bg-secondary/30 p-2 rounded-lg">
              Naskah Audio: "{cleanAudioScript || "Dialog belum tersedia"}"
            </p>
            <p className="text-[11px] text-muted-foreground">
              Arahan Suara: {voiceDelivery}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Musik: Natural ambient (opsional editing) · SFX: Suara natural adegan talent
            </p>
            {scene?.onScreenText && (
              <p className="text-[11px] text-muted-foreground">
                Overlay: <strong className="text-foreground">"{scene.onScreenText}"</strong>
              </p>
            )}
          </div>

          {/* 2. Prompt Video Google Flow */}
          <div className="p-3 rounded-xl bg-card border border-border space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-primary" /> Google Flow Video Prompt
              </span>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  handleCopy(sceneVideoPrompt, `Prompt Video ${title} disalin!`, {
                    location: sceneKey,
                    label: `Video ${title}`,
                  })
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

          {/* 3. Prompt Image Scene */}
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
                  handleCopy(sceneImagePrompt, `Prompt Image ${title} disalin!`, {
                    location: sceneKey,
                    label: `Image ${title}`,
                  })
                }
                className="h-7 px-2.5 text-[11px] font-medium rounded-lg cursor-pointer"
              >
                Copy Image
              </Button>
            </div>
            <div className="p-2.5 rounded-lg bg-secondary/40 dark:bg-slate-950 font-mono text-[10.5px] text-foreground leading-relaxed max-h-24 overflow-y-auto break-words">
              {sceneImagePrompt}
            </div>
          </div>
        </div>

        {flowGuideTarget?.location === sceneKey && (
          <GoogleFlowGuidePanel
            visible
            copiedLabel={flowGuideTarget.label}
            onHide={() => setFlowGuideTarget(null)}
          />
        )}

        {renderSceneRevisionBlock(sceneKey, title)}
      </div>
    );
  };

  const safeSceneIdx = Math.min(activeSceneIdx, Math.max(0, sceneKeys.length - 1));
  const activeSceneKey = sceneKeys[safeSceneIdx];
  const activeSceneData: SceneData = ugcOutput?.script?.[activeSceneKey] || {};
  const activeSceneMeta = SCENE_META[activeSceneKey];
  const activeSceneTitle = buildSceneHeading(activeSceneKey, activeSceneData);

  return (
    <div className="space-y-6 animate-in fade-in duration-300 text-left">
      {/* SECTION C: PRODUCTION CONFIGURATION (HUMAN LED) */}
      {activeSubTab === "form" && (
        <Card className="p-5 md:p-7 border border-border rounded-2xl bg-card space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-primary font-medium">
                <User className="w-4 h-4" />
                <span>Production Configuration · Human Led (9:16 · 3 × 8s)</span>
              </div>
              <h3 className="text-lg font-heading font-bold tracking-tight text-foreground">
                Video Ads dengan Karakter & Google Flow
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Tentukan sumber karakter dan fokus produk. Konsistensi wajah, outfit, dan prompt 3 scene akan dijaga otomatis.
              </p>
            </div>

            {hasOutput && (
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
          <div className="space-y-5" data-testid="ugc-default-config">
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <h4 className="text-xs font-semibold text-foreground">
                Default Configuration
              </h4>
              <span className="text-xs text-muted-foreground">
                Pilih sumber karakter, gender, rentang usia & nama produk
              </span>
            </div>

            {/* 1. Sumber Karakter */}
            <div className="space-y-2.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-primary" />
                <span>1. Sumber Karakter</span>
              </label>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setUgcCharacterSource?.("ai");
                    setSelectedCharacterId("new");
                  }}
                  className={cn(
                    "p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex flex-col gap-1.5",
                    ugcCharacterSource === "ai" && selectedCharacterId === "new"
                      ? "bg-primary/5 border-primary text-foreground ring-1 ring-primary/30"
                      : "bg-background border-border hover:bg-secondary/40 text-muted-foreground"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-primary" />
                      Buat Karakter Baru AI
                    </span>
                    {ugcCharacterSource === "ai" && selectedCharacterId === "new" && (
                      <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-normal">
                    Generate persona, visual look, dan gaya bicara otomatis dengan AI.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setUgcCharacterSource?.("upload");
                    setSelectedCharacterId("upload");
                  }}
                  className={cn(
                    "p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex flex-col gap-1.5",
                    ugcCharacterSource === "upload" || selectedCharacterId === "upload"
                      ? "bg-primary/5 border-primary text-foreground ring-1 ring-primary/30"
                      : "bg-background border-border hover:bg-secondary/40 text-muted-foreground"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5 text-emerald-500" />
                      Unggah Foto Model
                    </span>
                    {(ugcCharacterSource === "upload" || selectedCharacterId === "upload") && (
                      <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-normal">
                    Gunakan foto kreator/model nyata sebagai referensi wajah konsisten.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setUgcCharacterSource?.("library");
                    if (characterLibrary.length > 0 && selectedCharacterId === "new") {
                      setSelectedCharacterId(characterLibrary[0].id);
                    }
                  }}
                  className={cn(
                    "p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex flex-col gap-1.5",
                    ugcCharacterSource === "library" || (selectedCharacterId !== "new" && selectedCharacterId !== "upload")
                      ? "bg-primary/5 border-primary text-foreground ring-1 ring-primary/30"
                      : "bg-background border-border hover:bg-secondary/40 text-muted-foreground"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <BookmarkPlus className="w-3.5 h-3.5 text-amber-500" />
                      Character Library ({characterLibrary.length})
                    </span>
                    {(ugcCharacterSource === "library" ||
                      (selectedCharacterId !== "new" && selectedCharacterId !== "upload")) && (
                      <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-normal">
                    Pilih persona tersimpan untuk menjaga konsistensi lintas iklan.
                  </p>
                </button>
              </div>
            </div>

            {/* SELEKSI DARI CHARACTER LIBRARY */}
            {(ugcCharacterSource === "library" || (selectedCharacterId !== "new" && selectedCharacterId !== "upload")) && (
              <div className="p-4 bg-secondary/20 border border-border rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <BookmarkPlus className="w-4 h-4 text-amber-500" /> Pilih Karakter Tersimpan
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {characterLibrary.length} karakter tersedia
                  </span>
                </div>

                {characterLibrary.length === 0 ? (
                  <div className="p-4 text-center space-y-2 bg-background/60 rounded-xl border border-dashed border-border">
                    <p className="text-xs text-muted-foreground">Belum ada karakter yang tersimpan di Library.</p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setUgcCharacterSource?.("ai");
                        setSelectedCharacterId("new");
                      }}
                      className="text-xs font-medium"
                    >
                      Buat Karakter Baru dengan AI
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {characterLibrary.map((char) => {
                      const isSelected = selectedCharacterId === char.id;
                      return (
                        <div
                          key={char.id}
                          onClick={() => {
                            setSelectedCharacterId(char.id);
                            if (char.gender) setUgcGender?.(char.gender);
                            if (char.ageRange) setUgcAgeRange?.(char.ageRange);
                          }}
                          className={cn(
                            "p-3 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2.5",
                            isSelected
                              ? "bg-primary/5 border-primary text-foreground ring-1 ring-primary/30"
                              : "bg-background border-border hover:bg-secondary/40 text-muted-foreground"
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {char.avatarImageUrl ? (
                              <img src={char.avatarImageUrl} alt={char.name} className="w-9 h-9 rounded-lg object-cover border border-border shrink-0" />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-secondary text-foreground flex items-center justify-center shrink-0">
                                <User className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-foreground truncate">{char.name}</div>
                              <div className="text-[11px] text-muted-foreground truncate">
                                {char.gender === "male" ? "Laki-laki" : "Perempuan"} · {char.ageRange || "20-25"}
                              </div>
                            </div>
                          </div>
                          {isSelected && <Check className="w-4 h-4 text-primary shrink-0" />}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* SELEKSI UPLOAD GAMBAR MODEL */}
            {(ugcCharacterSource === "upload" || selectedCharacterId === "upload") && (
              <div className="p-4 bg-secondary/20 border border-border rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Upload className="w-4 h-4 text-emerald-500" /> Unggah Foto Model Referensi
                  </span>
                  <span className="text-[11px] text-muted-foreground">JPG, PNG, WEBP (maks 5MB)</span>
                </div>

                {ugcModelImage ? (
                  <div className="flex items-center gap-3.5 p-3 bg-card border border-emerald-500/35 rounded-xl">
                    <img src={ugcModelImage} alt="Model Reference" className="w-12 h-12 rounded-lg object-cover border border-border" />
                    <div className="flex-1 space-y-0.5">
                      <span className="text-xs font-medium text-foreground block">Foto model referensi berhasil diunggah</span>
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <Check className="w-3 h-3 shrink-0" /> Prompt video & image akan konsisten merujuk foto ini
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setUgcModelImage?.("")}
                      className="h-8 w-8 p-0 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-border hover:border-primary/50 rounded-xl cursor-pointer bg-background/60 hover:bg-secondary/30 transition-colors text-center">
                    <Upload className="w-5 h-5 text-muted-foreground mb-1" />
                    <span className="text-xs font-medium text-foreground">Klik atau seret foto model ke sini</span>
                    <span className="text-[11px] text-muted-foreground mt-0.5">Wajah model akan dipertahankan konsisten di seluruh 3 scene</span>
                    <input type="file" accept="image/*" onChange={(e) => handleFileUpload(e, setUgcModelImage)} className="hidden" />
                  </label>
                )}
              </div>
            )}

            {/* 2. GENDER & USIA KARAKTER */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-primary" />
                  <span>2. Gender Karakter</span>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setUgcGender?.("female")}
                    className={cn(
                      "h-10 px-3 rounded-xl border text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer",
                      ugcGender === "female"
                        ? "bg-primary/5 border-primary text-primary ring-1 ring-primary/30"
                        : "bg-background border-border hover:bg-secondary/40 text-foreground"
                    )}
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>Perempuan</span>
                    {ugcGender === "female" && <Check className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setUgcGender?.("male")}
                    className={cn(
                      "h-10 px-3 rounded-xl border text-xs font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer",
                      ugcGender === "male"
                        ? "bg-primary/5 border-primary text-primary ring-1 ring-primary/30"
                        : "bg-background border-border hover:bg-secondary/40 text-foreground"
                    )}
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>Laki-laki</span>
                    {ugcGender === "male" && <Check className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-primary" />
                  <span>3. Usia Karakter</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { value: "20-25", label: "20–25 th" },
                    { value: "26-35", label: "26–35 th" },
                    { value: "36-45", label: "36–45 th" },
                    { value: "auto", label: "Auto Audiens" },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setUgcAgeRange?.(opt.value as any)}
                      className={cn(
                        "h-10 px-2 rounded-xl border text-xs font-medium transition-colors flex items-center justify-center text-center cursor-pointer tabular-nums whitespace-nowrap",
                        ugcAgeRange === opt.value
                          ? "bg-primary/5 border-primary text-primary ring-1 ring-primary/30"
                          : "bg-background border-border hover:bg-secondary/40 text-foreground"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* RINGKASAN KARAKTER TERPILIH */}
            {(() => {
              const activeLibraryChar = characterLibrary.find((c) => c.id === selectedCharacterId);
              const isLibrary = ugcCharacterSource === "library" || Boolean(activeLibraryChar);
              const isUpload = ugcCharacterSource === "upload" || selectedCharacterId === "upload";

              const summaryName = isLibrary
                ? activeLibraryChar?.name || "Karakter Library"
                : isUpload
                ? ugcModelImage ? "Model Foto Referensi" : "Foto Model Unggahan"
                : ugcOutput?.characterProfile?.name || `Kreator AI (${ugcGender === "female" ? "Perempuan" : "Laki-laki"})`;

              const summaryGender = isLibrary && activeLibraryChar?.gender
                ? activeLibraryChar.gender === "male" ? "Laki-laki" : "Perempuan"
                : ugcGender === "male" ? "Laki-laki" : "Perempuan";

              const summaryAge = isLibrary && activeLibraryChar?.ageRange
                ? activeLibraryChar.ageRange
                : ugcAgeRange === "auto" ? "Sesuaikan target audiens" : `${ugcAgeRange} tahun`;

              const summaryLook = isLibrary && (activeLibraryChar?.faceAndAppearance || activeLibraryChar?.appearance)
                ? activeLibraryChar.faceAndAppearance || activeLibraryChar.appearance
                : isUpload
                ? "Identitas wajah & ekspresi persis sesuai foto referensi"
                : ugcOutput?.characterProfile?.faceAndAppearance || (ugcGender === "male" ? "Pria Asia Tenggara berpenampilan ramah & profesional" : "Wanita Asia Tenggara berpenampilan ramah & ceria");

              const summaryClothing = isLibrary && activeLibraryChar?.clothing
                ? activeLibraryChar.clothing
                : isUpload
                ? "Kasual rapi sesuai foto referensi"
                : ugcOutput?.characterProfile?.clothing || "Smart casual outfit modern";

              const summarySpeaking = isLibrary && activeLibraryChar?.speakingStyle
                ? activeLibraryChar.speakingStyle
                : "Natural, meyakinkan, dengan intonasi santai berbicara ke kamera";

              return (
                <div className="p-4 bg-secondary/20 border border-border rounded-xl space-y-2.5 text-xs">
                  <div className="flex items-center justify-between border-b border-border/60 pb-2">
                    <span className="font-semibold text-foreground flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      <span>Ringkasan Karakter Terpilih</span>
                    </span>
                    <span className="text-[11px] text-primary font-medium">Konsisten di Seluruh Scene</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <span className="text-[11px] text-muted-foreground block">Nama Karakter</span>
                      <span className="font-semibold text-foreground block truncate">{summaryName}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-muted-foreground block">Gender & Usia</span>
                      <span className="font-semibold text-foreground block">{summaryGender} · {summaryAge}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-muted-foreground block">Gaya Bicara</span>
                      <span className="text-foreground block line-clamp-1">{summarySpeaking}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1.5 border-t border-border/50 text-[11px]">
                    <div>
                      <span className="text-muted-foreground font-medium">Tampilan Wajah: </span>
                      <span className="text-foreground">{summaryLook}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground font-medium">Pakaian: </span>
                      <span className="text-foreground">{summaryClothing}</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 4. Judul Ebook / Nama Produk Digital */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-primary" />
                <span>4. Judul Ebook / Nama Produk Digital (Opsional)</span>
              </label>
              <input
                type="text"
                value={ugcDigitalProductTitle}
                onChange={(e) => setUgcDigitalProductTitle?.(e.target.value)}
                placeholder="Contoh: Ebook 100 Strategi Organic TikTok Ads"
                className="w-full h-10 px-3 text-xs bg-background border border-border rounded-xl text-foreground placeholder:text-muted-foreground/60 font-medium focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          {/* ADVANCED CONFIGURATION (COLLAPSIBLE) */}
          <div className="space-y-3" data-testid="ugc-advanced-config">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAdvancedForm(!showAdvancedForm)}
              className="w-full py-2.5 px-4 rounded-xl border-border text-foreground bg-secondary/20 hover:bg-secondary/40 font-semibold text-xs flex items-center justify-between cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-primary" />
                <span>Advanced Configuration (Upload Referensi, Topik Fokus & Catatan Per Scene)</span>
              </div>
              <ChevronDown className={cn("w-4 h-4 transition-transform duration-200", showAdvancedForm && "rotate-180")} />
            </Button>

            {showAdvancedForm && (
              <div className="space-y-4 p-4 md:p-5 bg-secondary/15 border border-border rounded-xl animate-in fade-in duration-200">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Upload Gambar Model */}
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-foreground block">
                      Upload Gambar Model Referensi (Opsional)
                    </label>
                    {ugcModelImage ? (
                      <div className="flex items-center gap-3 p-2.5 bg-card border border-border rounded-xl">
                        <img src={ugcModelImage} alt="Model Reference" className="w-11 h-11 rounded-lg object-cover border border-border" />
                        <div className="flex-1 min-w-0">
                          <span className="text-xs font-medium text-foreground block truncate">Foto model ter-upload</span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setUgcModelImage?.("")}
                          className="h-8 w-8 p-0 text-rose-500 hover:bg-rose-500/10 rounded-lg"
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center p-3.5 border border-dashed border-border hover:border-primary/50 rounded-xl cursor-pointer bg-background/60 text-center">
                        <Upload className="w-4 h-4 text-muted-foreground mb-1" />
                        <span className="text-xs font-medium text-foreground">Unggah Foto Model (maks 5MB)</span>
                        <input type="file" accept="image/*" onChange={(e) => handleFileUpload(e, setUgcModelImage)} className="hidden" />
                      </label>
                    )}
                  </div>

                  {/* Upload Cover Produk */}
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-foreground block">
                      Upload Cover Image Produk / Ebook (Opsional)
                    </label>
                    {ugcProductCoverImage ? (
                      <div className="flex items-center gap-3 p-2.5 bg-card border border-border rounded-xl">
                        <img src={ugcProductCoverImage} alt="Product Cover" className="w-11 h-11 rounded-lg object-cover border border-border" />
                        <div className="flex-1 min-w-0">
                          <span className="text-xs font-medium text-foreground block truncate">Cover produk ter-upload</span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setUgcProductCoverImage?.("")}
                          className="h-8 w-8 p-0 text-rose-500 hover:bg-rose-500/10 rounded-lg"
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center p-3.5 border border-dashed border-border hover:border-emerald-500/50 rounded-xl cursor-pointer bg-background/60 text-center">
                        <Upload className="w-4 h-4 text-muted-foreground mb-1" />
                        <span className="text-xs font-medium text-foreground">Unggah Cover Produk (maks 5MB)</span>
                        <input type="file" accept="image/*" onChange={(e) => handleFileUpload(e, setUgcProductCoverImage)} className="hidden" />
                      </label>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground block">
                      Target Demografi Audiens (Opsional)
                    </label>
                    <input
                      type="text"
                      value={ugcTargetDemographic}
                      onChange={(e) => setUgcTargetDemographic(e.target.value)}
                      placeholder="Contoh: Pemilik UMKM retail umur 25-35 tahun"
                      className="w-full h-9 px-3 text-xs bg-background border border-border rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground block">
                      Catatan Fokus / Topik Khusus Video Ads (Opsional)
                    </label>
                    <input
                      type="text"
                      value={ugcTopicFocus}
                      onChange={(e) => setUgcTopicFocus(e.target.value)}
                      placeholder="Contoh: Tekankan rasa cepat paham saat melihat hasil..."
                      className="w-full h-9 px-3 text-xs bg-background border border-border rounded-lg"
                    />
                  </div>
                </div>

                {/* Catatan Per Scene */}
                <div className="space-y-3 p-3.5 bg-background border border-border rounded-xl">
                  <div className="space-y-0.5">
                    <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Clapperboard className="w-3.5 h-3.5 text-primary" />
                      <span>Catatan Per Scene dengan Bantuan AI (Opsional)</span>
                    </span>
                    <p className="text-[11px] text-muted-foreground">
                      Usulan catatan otomatis diselaraskan dengan strategi Step 1–8.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {([
                      { key: "scene1", label: "Scene 1 Notes (Hook)", note: scene1Note, setter: setScene1Note, placeholder: "Arahan ekspresi & hook...", color: "text-rose-600 dark:text-rose-400" },
                      { key: "scene2", label: "Scene 2 Notes (Solution)", note: scene2Note, setter: setScene2Note, placeholder: "Arahan demo solusi...", color: "text-emerald-600 dark:text-emerald-400" },
                      { key: "scene3", label: "Scene 3 Notes (CTA)", note: scene3Note, setter: setScene3Note, placeholder: "Arahan penutup & CTA...", color: "text-amber-600 dark:text-amber-400" },
                    ] as const).map((item) => (
                      <div key={item.key} className="p-3 bg-card border border-border rounded-xl space-y-2">
                        <div className="flex items-center justify-between gap-1">
                          <span className={cn("text-xs font-medium", item.color)}>{item.label}</span>
                          {handleGetAISceneNoteSuggestion && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleGetAISceneNoteSuggestion(item.key)}
                              disabled={aiNoteLoading?.[item.key]}
                              className="h-6 px-2 text-[11px] font-medium text-primary hover:bg-primary/10 rounded cursor-pointer flex items-center gap-1"
                            >
                              {aiNoteLoading?.[item.key] ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Sparkles className="w-3 h-3" />
                              )}
                              <span>Saran AI</span>
                            </Button>
                          )}
                        </div>
                        <textarea
                          value={item.note}
                          onChange={(e) => item.setter?.(e.target.value)}
                          placeholder={item.placeholder}
                          className="w-full min-h-[64px] p-2 text-xs bg-secondary/20 border border-border rounded-lg text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <Button
            type="button"
            onClick={() => handleGenerateUGCCharacterFlow()}
            disabled={ugcLoading}
            className="w-full h-11 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs rounded-xl cursor-pointer flex items-center justify-center gap-2"
          >
            {ugcLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menyiapkan Paket Produksi 3 Scene...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Generate Video Ads 3 Scene (Human Led)</span>
              </>
            )}
          </Button>
        </Card>
      )}

      {/* SECTION D, E, F, G: UNIFIED PRODUCTION WORKSPACE FOR HUMAN LED */}
      {activeSubTab === "output" && ugcOutput && (
        <div className="space-y-6">
          {/* SECTION D: PRODUCTION WORKSPACE */}
          <div className="p-5 md:p-7 bg-card border border-border rounded-2xl space-y-6 text-left">
            {/* Top Workspace Header & View Switcher */}
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-border pb-4">
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-primary">Human Led (UGC & Presenter)</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">9:16 · {sceneKeys.length} Scene · {sceneKeys.length * 8}s Total</span>
                </div>
                <h3 className="text-xl font-heading font-bold text-foreground tracking-tight line-clamp-2 break-words [overflow-wrap:anywhere]">
                  {ugcOutput.characterProfile?.name || "Paket Produksi Video Ads"}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {ugcOutput.digitalProductTitle || ugcDigitalProductTitle || "Naskah & Google Flow Prompt siap produksi"}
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
                  onClick={() => handleSaveCharacterToLibrary(ugcOutput.characterProfile)}
                  variant="outline"
                  size="sm"
                  className="h-9 px-3 text-xs font-medium rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 mr-1.5 text-amber-500" />
                  <span>Simpan Karakter</span>
                </Button>

                <Button
                  type="button"
                  onClick={() => setActiveSubTab("form")}
                  variant="outline"
                  size="sm"
                  className="h-9 px-3 text-xs font-medium rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <Sliders className="w-3.5 h-3.5 mr-1.5" />
                  <span>Konfigurasi</span>
                </Button>

                <Button
                  type="button"
                  onClick={() => handleCopy(getFullScriptText(), "Seluruh paket produksi video disalin!")}
                  variant="secondary"
                  size="sm"
                  className="h-9 px-3 text-xs font-medium rounded-xl cursor-pointer whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5 mr-1.5" />
                  <span>Copy All</span>
                </Button>
              </div>
            </div>

            {flowGuideTarget?.location === "top" && (
              <GoogleFlowGuidePanel
                visible
                copiedLabel={flowGuideTarget.label}
                onHide={() => setFlowGuideTarget(null)}
              />
            )}

            {/* VIEW 1: SCENE WORKSPACE */}
            {workspaceView === "workspace" && activeSceneKey && (
              <div className="space-y-5" data-testid="ugc-scene-workspace">
                {/* Scene Navigation Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className={cn("grid gap-2 flex-1", isThreeScene ? "grid-cols-3" : "grid-cols-2")}>
                    {sceneKeys.map((key, idx) => {
                      const isCur = idx === safeSceneIdx;
                      return (
                        <button
                          key={key}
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
                              Scene {idx + 1} — {SCENE_META[key].objective}
                            </span>
                            <span className="tabular-nums text-[11px]">8s</span>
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
                      disabled={safeSceneIdx >= sceneKeys.length - 1}
                      onClick={() => setActiveSceneIdx((i) => Math.min(sceneKeys.length - 1, i + 1))}
                      className="h-9 px-3 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <span>Next Scene</span>
                      <ChevronRight className="w-3.5 h-3.5 ml-1" />
                    </Button>
                  </div>
                </div>

                {/* Focused Scene Content */}
                <div className="rounded-2xl border border-border bg-background/60 p-5 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3.5">
                    <div className="space-y-0.5">
                      <h4 className="text-base font-semibold text-foreground">{activeSceneTitle}</h4>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        Durasi {activeSceneData.time || activeSceneMeta.duration} · Objective: {activeSceneMeta.objective} · Rasio 9:16
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleCopy(getSceneText(activeSceneKey), `${activeSceneTitle} script disalin!`)}
                        className="h-8 px-3 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Copy className="w-3.5 h-3.5 mr-1.5" /> Copy Script
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          handleCopy(
                            getSceneImagePrompt(activeSceneKey, ugcOutput),
                            `Prompt Image ${activeSceneTitle} disalin!`,
                            { location: activeSceneKey, label: `Image ${activeSceneTitle}` }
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
                          handleCopy(
                            getSceneVideoPrompt(activeSceneKey),
                            `Prompt Video ${activeSceneTitle} disalin!`,
                            { location: activeSceneKey, label: `Video ${activeSceneTitle}` }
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
                        onClick={() => handleCopy(getFullScriptText(), "Seluruh paket produksi video disalin!")}
                        className="h-8 px-3 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Copy All
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    {/* Left: Visual, Voiceover Script, Overlay, Editing/Camera/Emotion */}
                    <div className="lg:col-span-6 space-y-3 text-xs">
                      <div className="rounded-xl border border-border bg-card p-3.5 space-y-1.5">
                        <span className="text-[11px] font-medium text-muted-foreground block">
                          Visual Description
                        </span>
                        <p className="text-foreground leading-relaxed">
                          {normalizeSingleLine(activeSceneData.visualDescription)}
                        </p>
                        {activeSceneData.cameraDirection && (
                          <p className="text-[11px] text-muted-foreground pt-1">
                            Kamera: {activeSceneData.cameraDirection}
                          </p>
                        )}
                      </div>

                      {(() => {
                        const exactAudioScript = (activeSceneData.audioScript || "").replace(/^"+|"+$/g, "").trim();
                        const voiceDelivery =
                          [
                            ugcOutput?.characterProfile?.speakingStyle,
                            activeSceneData.emotion ? `Emosi: ${normalizeSingleLine(activeSceneData.emotion)}` : "",
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Dialog langsung ke kamera dengan intonasi natural & meyakinkan";
                        return (
                          <div className="rounded-xl border border-border bg-card p-3.5 space-y-2.5" data-testid="ugc-audio-narasi">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Volume2 className="w-3.5 h-3.5 text-primary shrink-0" />
                                <span className="text-xs font-semibold text-foreground">Audio & Narasi</span>
                                <span className="text-[11px] text-muted-foreground">· Dialog Talent (Lip-Sync ID)</span>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!exactAudioScript}
                                onClick={() =>
                                  handleCopy(exactAudioScript, `Naskah audio ${activeSceneTitle} disalin!`)
                                }
                                className="h-7 px-2.5 text-[11px] font-medium rounded-lg cursor-pointer whitespace-nowrap"
                              >
                                <Copy className="w-3 h-3 mr-1" /> Copy Naskah Audio
                              </Button>
                            </div>

                            <div className="space-y-1">
                              <span className="text-[11px] font-medium text-muted-foreground block">
                                Naskah Audio / Dialog Talent
                              </span>
                              <p className="text-foreground font-medium leading-relaxed bg-secondary/30 p-2.5 rounded-lg border border-border/50">
                                "{exactAudioScript || "Dialog belum tersedia"}"
                              </p>
                            </div>

                            <div className="space-y-1">
                              <span className="text-[11px] font-medium text-muted-foreground block">
                                Arahan Penyampaian Suara
                              </span>
                              <p className="text-foreground leading-relaxed">{voiceDelivery}</p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-border/50">
                              <div className="space-y-0.5">
                                <span className="text-[11px] font-medium text-muted-foreground block">
                                  Background Music
                                </span>
                                <p className="text-[11px] text-foreground leading-relaxed">
                                  Tanpa musik wajib (suara langsung talent ke kamera; musik latar pelan opsional saat editing)
                                </p>
                              </div>
                              <div className="space-y-0.5">
                                <span className="text-[11px] font-medium text-muted-foreground block">
                                  Sound Effects (SFX)
                                </span>
                                <p className="text-[11px] text-foreground leading-relaxed">
                                  Natural ambient ruangan & gerakan talent (lip-sync langsung)
                                </p>
                              </div>
                            </div>

                            {activeSceneData.subtitleText && (
                              <p className="text-[11px] text-muted-foreground pt-1.5 border-t border-border/50">
                                Subtitle: "{activeSceneData.subtitleText}"
                              </p>
                            )}
                          </div>
                        );
                      })()}

                      <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300 block">
                            Text Overlay (Editing)
                          </span>
                          <p className="font-semibold text-foreground break-words">
                            "{normalizeSingleLine(activeSceneData.onScreenText || activeSceneData.ctaText, "-")}"
                          </p>
                        </div>
                        {(activeSceneData.onScreenText || activeSceneData.ctaText) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              handleCopy(
                                activeSceneData.onScreenText || activeSceneData.ctaText || "",
                                "Teks overlay disalin!"
                              )
                            }
                            className="h-7 px-2 text-xs shrink-0 cursor-pointer"
                          >
                            Copy
                          </Button>
                        )}
                      </div>

                      <div className="rounded-xl border border-border bg-card p-3.5 space-y-1">
                        <span className="text-[11px] font-medium text-muted-foreground block">
                          Editing Notes & Emosi Talent
                        </span>
                        <p className="text-foreground leading-relaxed">
                          Emosi: {normalizeSingleLine(activeSceneData.emotion)}
                          {activeSceneData.ctaText ? ` · Highlight CTA: "${activeSceneData.ctaText}"` : ""}
                        </p>
                      </div>
                    </div>

                    {/* Right: Image Reference Prompt & Google Flow Video Prompt */}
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
                              handleCopy(
                                getSceneImagePrompt(activeSceneKey, ugcOutput),
                                `Prompt Image ${activeSceneTitle} disalin!`,
                                { location: activeSceneKey, label: `Image ${activeSceneTitle}` }
                              )
                            }
                            className="h-7 px-2.5 text-xs font-medium rounded-lg cursor-pointer"
                          >
                            <Copy className="w-3 h-3 mr-1" /> Copy Image Prompt
                          </Button>
                        </div>
                        <pre className="whitespace-pre-wrap rounded-lg bg-secondary/40 dark:bg-slate-950 p-3 font-mono text-[11px] text-foreground leading-relaxed max-h-36 overflow-y-auto border border-border/60">
                          {getSceneImagePrompt(activeSceneKey, ugcOutput)}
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
                              handleCopy(
                                getSceneVideoPrompt(activeSceneKey),
                                `Prompt Video ${activeSceneTitle} disalin!`,
                                { location: activeSceneKey, label: `Video ${activeSceneTitle}` }
                              )
                            }
                            className="h-7 px-2.5 bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium rounded-lg cursor-pointer"
                          >
                            <Copy className="w-3 h-3 mr-1" /> Copy Video Prompt
                          </Button>
                        </div>
                        <pre className="whitespace-pre-wrap rounded-lg bg-secondary/40 dark:bg-slate-950 p-3 font-mono text-[11px] text-foreground leading-relaxed max-h-44 overflow-y-auto border border-border/60">
                          {getSceneVideoPrompt(activeSceneKey)}
                        </pre>
                      </div>
                    </div>
                  </div>

                  {flowGuideTarget?.location === activeSceneKey && (
                    <GoogleFlowGuidePanel
                      visible
                      copiedLabel={flowGuideTarget.label}
                      onHide={() => setFlowGuideTarget(null)}
                    />
                  )}

                  {renderSceneRevisionBlock(activeSceneKey, activeSceneTitle)}
                </div>
              </div>
            )}

            {/* VIEW 2: ALL SCENES OVERVIEW */}
            {workspaceView === "overview" && (
              <div
                className={cn("grid grid-cols-1 gap-4", isThreeScene ? "xl:grid-cols-3" : "xl:grid-cols-2")}
                data-testid="ugc-all-scenes-overview"
              >
                {sceneKeys.map((sceneKey, idx) => renderSceneScriptCard(sceneKey, idx))}
              </div>
            )}

            {/* MASTER CHARACTER & SCENE IMAGE PROMPTS (COLLAPSIBLE) */}
            <div className="p-4 bg-background/60 border border-border rounded-xl space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowMasterImages(!showMasterImages)}
                  className="text-xs font-semibold text-foreground flex items-center gap-2 hover:text-primary transition-colors cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 text-emerald-500" />
                  <span>Master Prompt Image Karakter & Scene Referensi</span>
                  <ChevronDown className={cn("w-4 h-4 transition-transform duration-200 text-muted-foreground", showMasterImages && "rotate-180")} />
                </button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    handleCopy(getAllImagePromptsText(ugcOutput), "Seluruh Prompt Image disalin!", {
                      location: "master",
                      label: "Semua Prompt Image",
                    })
                  }
                  className="h-7 px-2.5 text-xs font-medium rounded-lg cursor-pointer"
                >
                  <Copy className="w-3 h-3 mr-1" /> Copy All Images
                </Button>
              </div>

              {showMasterImages && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 animate-in fade-in duration-200">
                  <div className="p-3 bg-card rounded-xl border border-border space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        Character Reference Prompt
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(getCharacterImagePrompt(ugcOutput), "Prompt Character Reference disalin!", {
                            location: "master",
                            label: "Character Reference Image",
                          })
                        }
                        className="text-xs font-medium text-primary hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                    </div>
                    <p className="text-[11px] font-mono text-foreground leading-relaxed max-h-24 overflow-y-auto break-words bg-secondary/40 dark:bg-slate-950 p-2.5 rounded-lg">
                      {getCharacterImagePrompt(ugcOutput)}
                    </p>
                  </div>

                  {sceneKeys.map((sKey) => (
                    <div key={sKey} className="p-3 bg-card rounded-xl border border-border space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-foreground">
                          {SCENE_META[sKey].title} Image Prompt
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(getSceneImagePrompt(sKey, ugcOutput), `Prompt ${SCENE_META[sKey].title} disalin!`, {
                              location: "master",
                              label: `${SCENE_META[sKey].objective} Image`,
                            })
                          }
                          className="text-xs font-medium text-primary hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" /> Copy
                        </button>
                      </div>
                      <p className="text-[11px] font-mono text-foreground leading-relaxed max-h-24 overflow-y-auto break-words bg-secondary/40 dark:bg-slate-950 p-2.5 rounded-lg">
                        {getSceneImagePrompt(sKey, ugcOutput)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {flowGuideTarget?.location === "master" && (
                <GoogleFlowGuidePanel
                  visible
                  copiedLabel={flowGuideTarget.label}
                  onHide={() => setFlowGuideTarget(null)}
                />
              )}
            </div>

            {/* FULL PACK PREVIEW BLOCK (COLLAPSIBLE) */}
            <div className="p-4 bg-background/60 border border-border rounded-xl space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowFullPackPreview(!showFullPackPreview)}
                  className="text-xs font-semibold text-foreground flex items-center gap-2 hover:text-primary transition-colors cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-primary" />
                  <span>Full Package Script & Prompt Summary (Teks Lengkap)</span>
                  <ChevronDown className={cn("w-4 h-4 transition-transform duration-200 text-muted-foreground", showFullPackPreview && "rotate-180")} />
                </button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleCopy(getFullScriptText(), "Seluruh paket produksi video disalin!")}
                  className="h-7 px-2.5 text-xs font-medium rounded-lg cursor-pointer"
                >
                  <Copy className="w-3 h-3 mr-1" /> Copy All Text
                </Button>
              </div>

              {showFullPackPreview && (
                <pre className="text-[11px] leading-relaxed whitespace-pre-wrap max-h-60 overflow-y-auto text-foreground font-mono bg-secondary/40 dark:bg-slate-950 p-3.5 rounded-lg border border-border select-all animate-in fade-in duration-200">
                  {getFullScriptText()}
                </pre>
              )}
            </div>

            {/* CHARACTER LIBRARY MANAGER (COLLAPSIBLE) */}
            {characterLibrary.length > 0 && (
              <div className="p-4 bg-background/60 border border-border rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowCharacterLibrary(!showCharacterLibrary)}
                    className="text-xs font-semibold text-foreground flex items-center gap-2 hover:text-primary transition-colors cursor-pointer"
                  >
                    <BookmarkPlus className="w-4 h-4 text-amber-500" />
                    <span>Character Library ({characterLibrary.length} Tersimpan)</span>
                    <ChevronDown className={cn("w-4 h-4 transition-transform duration-200 text-muted-foreground", showCharacterLibrary && "rotate-180")} />
                  </button>
                </div>

                {showCharacterLibrary && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-border/60 animate-in fade-in duration-200">
                    {characterLibrary.map((char) => (
                      <div key={char.id} className="p-3 border border-border rounded-xl bg-card flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {char.avatarImageUrl ? (
                            <img src={char.avatarImageUrl} alt={char.name} className="w-9 h-9 rounded-lg object-cover border border-border shrink-0" />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-secondary text-foreground flex items-center justify-center shrink-0">
                              <User className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-foreground truncate">{char.name}</div>
                            <div className="text-[11px] text-muted-foreground truncate">{char.faceAndAppearance || char.clothing}</div>
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteCharacter(char.id)}
                          className="text-rose-500 hover:bg-rose-500/10 cursor-pointer h-8 w-8 p-0"
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* SECTION E: GOOGLE FLOW EXECUTION WORKFLOW (7 STEPS) */}
          <GoogleFlowExecutionWorkflow
            modeLabel="Human Led"
            imageStepHint="Gunakan Character Reference Image Prompt atau foto model unggahan agar wajah konsisten di setiap scene."
            onCopyAllImages={() =>
              handleCopy(getAllImagePromptsText(ugcOutput), "Seluruh Prompt Image disalin!", {
                location: "execution",
                label: "Semua Prompt Image",
              })
            }
            onCopyAllVideos={() =>
              handleCopy(getAllVideoPromptsText(), "Seluruh Prompt Video Google Flow disalin!", {
                location: "execution",
                label: "Semua Prompt Google Flow",
              })
            }
            hasFlowGuide={flowGuideTarget?.location === "execution"}
            copiedGuideLabel={flowGuideTarget?.label}
            onHideFlowGuide={() => setFlowGuideTarget(null)}
          />

          {/* SECTION F & G: QUALITY REVIEW / PRODUCTION STATUS & CAMPAIGN PACK SELECTION */}
          {onToggleRendered && (
            <ProductionQualityReviewAndPackPanel
              activeMode="human_led"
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
          )}
        </div>
      )}
    </div>
  );
}
