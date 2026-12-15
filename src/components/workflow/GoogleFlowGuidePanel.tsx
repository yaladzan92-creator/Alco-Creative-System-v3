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
      className="p-4 rounded-xl bg-primary/5 border border-primary/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left"
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
          <CheckCircle2 className="w-4 h-4" />
        </div>
        <div className="space-y-0.5 min-w-0">
          <h5 className="text-xs font-semibold text-foreground">
            Langkah berikutnya: Google Flow
          </h5>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {copiedLabel ? `${copiedLabel} telah disalin.` : "Prompt telah disalin."} Buka Google Flow untuk menempel prompt dan menghasilkan video.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Button
          type="button"
          size="sm"
          onClick={() => openGoogleFlowExternal()}
          className="h-8 px-3.5 bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-xs rounded-lg cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Buka Google Flow</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onHide}
          className="h-8 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground rounded-lg cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>Sembunyikan</span>
        </Button>
      </div>
    </div>
  );
}
