import React from "react";
import { CheckCircle2, ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { openGoogleFlowExternal } from "@/lib/videoAdsStudio";

interface GoogleFlowGuidePanelProps {
  visible: boolean;
  copiedLabel?: string;
  onHide: () => void;
}

export async function copyPromptWithGuide(
  text: string,
  copyFn: (value: string) => Promise<boolean>,
  onSuccess: () => void
): Promise<boolean> {
  const ok = await copyFn(text);
  if (ok) {
    onSuccess();
  }
  return ok;
}

export default function GoogleFlowGuidePanel({
  visible,
  copiedLabel,
  onHide,
}: GoogleFlowGuidePanelProps) {
  if (!visible) return null;

  return (
    <div
      role="status"
      data-testid="google-flow-guide-panel"
      className="p-4 rounded-2xl bg-indigo-950/30 border border-indigo-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left animate-in fade-in duration-200"
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0 mt-0.5">
          <CheckCircle2 className="w-4 h-4" />
        </div>
        <div className="space-y-0.5">
          <h5 className="text-xs font-black uppercase tracking-wider text-foreground">
            Langkah berikutnya: Google Flow
          </h5>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            Prompt telah disalin{copiedLabel ? ` (${copiedLabel})` : ""}. Buka Google Flow dan tempel prompt untuk melanjutkan produksi.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Button
          type="button"
          size="sm"
          onClick={() => openGoogleFlowExternal()}
          className="h-8.5 px-3.5 bg-indigo-600 hover:bg-indigo-500 text-white font-black uppercase text-[10px] tracking-wider rounded-xl cursor-pointer flex items-center gap-1.5"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Buka Google Flow</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onHide}
          className="h-8.5 px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground rounded-xl cursor-pointer flex items-center gap-1"
        >
          <X className="w-3.5 h-3.5" />
          <span>Sembunyikan</span>
        </Button>
      </div>
    </div>
  );
}
