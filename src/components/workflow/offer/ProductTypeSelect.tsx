import React from "react";
import { Label } from "@/components/ui/label";
import {
  PRODUCTION_CAPABILITY_CATALOG,
  PRODUCTION_CAPABILITY_LIST,
  normalizeProductionMode,
  normalizeSuggestedType,
  type ItemProductionMode,
} from "@/lib/productionCapabilities";
import type { ProductionType } from "@/lib/productionWire";

export type ProductTypePatch = {
  suggestedType?: ProductionType;
  productionMode?: ItemProductionMode;
};

export function applyProductTypePatch<
  T extends { suggestedType?: ProductionType; productionMode?: ItemProductionMode },
>(item: T, patch: ProductTypePatch): T {
  const { suggestedType: _ignoredType, productionMode: _ignoredMode, ...rest } = item;
  if (normalizeProductionMode(patch.productionMode) === "external") {
    return { ...rest, productionMode: "external" } as T;
  }
  const nextType = normalizeSuggestedType(patch.suggestedType);
  return (nextType ? { ...rest, suggestedType: nextType } : rest) as T;
}

interface ProductTypeSelectProps {
  suggestedType?: ProductionType;
  productionMode?: ItemProductionMode;
  onChange: (patch: ProductTypePatch) => void;
  label?: string;
  ariaLabel?: string;
}

export default function ProductTypeSelect({
  suggestedType,
  productionMode,
  onChange,
  label = "Format Produksi APF (Opsional)",
  ariaLabel,
}: ProductTypeSelectProps) {
  const isExternal = normalizeProductionMode(productionMode) === "external";
  const normalized = isExternal ? undefined : normalizeSuggestedType(suggestedType);
  const selectValue = isExternal ? "external" : normalized ?? "";
  const selected = normalized ? PRODUCTION_CAPABILITY_CATALOG[normalized] : undefined;

  return (
    <div className="space-y-1">
      <Label className="text-[11px] font-bold text-foreground">{label}</Label>
      <select
        aria-label={ariaLabel || label}
        value={selectValue}
        onChange={(event) => {
          const raw = event.target.value;
          if (raw === "external") {
            onChange({ productionMode: "external", suggestedType: undefined });
            return;
          }
          onChange({
            productionMode: undefined,
            suggestedType: normalizeSuggestedType(raw),
          });
        }}
        className="w-full h-9 px-2.5 bg-background border border-border rounded-xl text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
      >
        <option value="">Otomatis (deteksi dari deskripsi/legacy)</option>
        <option value="external">Produk eksternal (tidak diproduksi APF)</option>
        {PRODUCTION_CAPABILITY_LIST.map((cap) => (
          <option key={cap.type} value={cap.type}>
            {cap.label} ({cap.outputFormats.join(", ")})
          </option>
        ))}
      </select>
      {isExternal ? (
        <p className="text-[10px] text-muted-foreground">
          Ditandai sebagai produk eksternal — tidak akan diproduksi oleh APF dan tetap ditinjau pemenuhannya di APF.
        </p>
      ) : (
        selected && (
          <p className="text-[10px] text-muted-foreground">
            Output APF: {selected.outputFormats.join(", ")} — {selected.limitations}
          </p>
        )
      )}
    </div>
  );
}
