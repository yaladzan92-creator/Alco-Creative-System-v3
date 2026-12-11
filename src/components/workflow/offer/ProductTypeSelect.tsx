import React from "react";
import { Label } from "@/components/ui/label";
import {
  PRODUCTION_CAPABILITY_CATALOG,
  PRODUCTION_CAPABILITY_LIST,
  normalizeSuggestedType,
} from "@/lib/productionCapabilities";
import type { ProductionType } from "@/lib/productionWire";

interface ProductTypeSelectProps {
  value?: ProductionType;
  onChange: (next: ProductionType | undefined) => void;
  label?: string;
  ariaLabel?: string;
}

export default function ProductTypeSelect({
  value,
  onChange,
  label = "Format Produksi APF (Opsional)",
  ariaLabel,
}: ProductTypeSelectProps) {
  const normalized = normalizeSuggestedType(value);
  const selected = normalized ? PRODUCTION_CAPABILITY_CATALOG[normalized] : undefined;

  return (
    <div className="space-y-1">
      <Label className="text-[11px] font-bold text-foreground">{label}</Label>
      <select
        aria-label={ariaLabel || label}
        value={normalized ?? ""}
        onChange={(event) => onChange(normalizeSuggestedType(event.target.value))}
        className="w-full h-9 px-2.5 bg-background border border-border rounded-xl text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
      >
        <option value="">Otomatis / Produk Eksternal</option>
        {PRODUCTION_CAPABILITY_LIST.map((cap) => (
          <option key={cap.type} value={cap.type}>
            {cap.label} ({cap.outputFormats.join(", ")})
          </option>
        ))}
      </select>
      {selected && (
        <p className="text-[10px] text-muted-foreground">
          Output APF: {selected.outputFormats.join(", ")} — {selected.limitations}
        </p>
      )}
    </div>
  );
}
