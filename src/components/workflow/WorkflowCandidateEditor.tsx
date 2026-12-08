import React from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const fields: Record<string, [string, string, boolean?][]> = {
  nicheData: [["name", "Nama niche"], ["summary", "Ringkasan niche"]],
  audienceData: [["persona_name", "Target audiens"], ["desires", "Keinginan audiens"]],
  painPointData: [["profitable_problem", "Masalah utama"], ["top_pain_points", "Daftar masalah (satu per baris)", true]],
  validationData: [["market_gap", "Celah pasar dari bukti yang tersedia"], ["opportunity_recommendation", "Catatan validasi"]],
  positioningData: [["positioning_statement", "Positioning"], ["USP", "Keunggulan produk"], ["value_proposition", "Manfaat"]],
  marketingAngles: [["angle_set_title", "Judul kelompok angle"]],
  copyDirection: [["name", "Nama arah copywriting"], ["tone", "Nada komunikasi"], ["style", "Gaya penulisan"],
    ["hooks", "Hook (satu per baris)", true], ["headlines", "Headline (satu per baris)", true],
    ["adCopies", "Copy iklan (satu per baris)", true], ["ctas", "CTA (satu per baris)", true]],
};

export function WorkflowCandidateEditor({ stepKey, step, onApprove }: {
  stepKey: string; step: any; onApprove: (value: any) => Promise<boolean>;
}) {
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const schema = fields[stepKey];
  if (!schema) return null;
  const current = step?.selectedOption ?? step?.options?.[0] ?? {};
  const edits = Object.fromEntries(schema.map(([field, , multiple]) => {
    const value = values[field] ?? (Array.isArray(current[field]) ? current[field].join("\n") : current[field] ?? "");
    return [field, multiple ? String(value).split("\n").map(item => item.trim()).filter(Boolean) : String(value).trim()];
  }));
  return <details className="mb-4 rounded-xl border border-border p-3">
    <summary className="cursor-pointer text-sm font-semibold">Tinjau atau isi strategi secara manual</summary>
    <div className="mt-3 space-y-3">
      {!step?.selectedOption && <p className="text-xs text-muted-foreground">Data awal langkah ini belum disetujui.</p>}
      {schema.map(([field, label]) => <label key={field} className="block text-xs font-medium">
        {label}
        <Textarea value={values[field] ?? (Array.isArray(current[field]) ? current[field].join("\n") : current[field] ?? "")}
          onChange={event => setValues(previous => ({ ...previous, [field]: event.target.value }))} />
      </label>)}
      <Button type="button" disabled={saving || !Object.values(edits).some(value => value.length)} onClick={async () => {
        const selectedOption = { ...current, ...edits, id: current.id || "manual-" + stepKey };
        const options = [selectedOption, ...(step?.options ?? []).filter((option: any) => option.id !== selectedOption.id)];
        setSaving(true);
        try { await onApprove({ options, selectedOption }); }
        finally { setSaving(false); }
      }}>Setujui dan lanjut</Button>
    </div>
  </details>;
}
