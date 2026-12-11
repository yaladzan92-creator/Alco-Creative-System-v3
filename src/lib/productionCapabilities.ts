import { productTypes, type ProductionType } from "./productionWire.ts";

export const PRODUCTION_CAPABILITY_CATALOG_VERSION = "1.0.0";

export type OutputFormat = "PDF" | "TXT" | "XLSX" | "DOCX";

export interface ProductionCapability {
  type: ProductionType;
  label: string;
  functionSummary: string;
  outputFormats: readonly OutputFormat[];
  limitations: string;
  supportStatus: "supported";
}

export const PRODUCTION_CAPABILITY_CATALOG: Record<ProductionType, ProductionCapability> = {
  ebook: {
    type: "ebook",
    label: "Ebook / Panduan",
    functionSummary: "Panduan tertulis terstruktur untuk menjelaskan konsep, strategi, dan langkah solusi secara mendalam.",
    outputFormats: ["PDF"],
    limitations: "Dokumen teks/tata letak PDF saja; tidak memproduksi buku cetak fisik, video, atau klaim siap jual otomatis tanpa peninjauan pemilik.",
    supportStatus: "supported",
  },
  workbook: {
    type: "workbook",
    label: "Workbook / Lembar Latihan",
    functionSummary: "Buku kerja dan lembar latihan praktik berisi pertanyaan reflektif, studi kasus, dan ruang kerja terarah.",
    outputFormats: ["PDF"],
    limitations: "Dokumen latihan berbasis PDF; bukan aplikasi kuis interaktif atau formulir web dinamis.",
    supportStatus: "supported",
  },
  checklist: {
    type: "checklist",
    label: "Checklist",
    functionSummary: "Daftar pemeriksaan ringkas dan poin verifikasi berurutan agar eksekusi bebas langkah terlewat.",
    outputFormats: ["PDF"],
    limitations: "Daftar cek statis berformat PDF; bukan aplikasi manajemen tugas real-time.",
    supportStatus: "supported",
  },
  sop: {
    type: "sop",
    label: "SOP / Prosedur Kerja",
    functionSummary: "Standar operasional prosedur yang merinci peran, urutan kerja baku, dan kriteria hasil tim.",
    outputFormats: ["PDF"],
    limitations: "Dokumen prosedur berbasis PDF; tidak terhubung ke sistem otomasi alur kerja eksternal.",
    supportStatus: "supported",
  },
  "prompt-pack": {
    type: "prompt-pack",
    label: "Prompt Pack",
    functionSummary: "Kumpulan perintah AI siap pakai beserta variabel pengisian untuk mempercepat tugas spesifik.",
    outputFormats: ["PDF", "TXT"],
    limitations: "Berisi teks prompt terstruktur dalam PDF atau TXT; pengguna tetap menjalankan prompt pada alat AI masing-masing.",
    supportStatus: "supported",
  },
  "template-pack": {
    type: "template-pack",
    label: "Template Pack",
    functionSummary: "Kumpulan kerangka kerja, jurnal pencatatan, lembar hitung, atau draf dokumen siap isi.",
    outputFormats: ["PDF", "XLSX", "DOCX"],
    limitations: "Menghasilkan dokumen PDF, XLSX, atau DOCX; tidak membuat tautan cloud Canva, Notion, Figma, atau aplikasi pihak ketiga.",
    supportStatus: "supported",
  },
  "mini-course": {
    type: "mini-course",
    label: "Mini Course (Modul Teks)",
    functionSummary: "Kurikulum pembelajaran singkat berbasis modul tertulis bertahap dari dasar hingga praktik.",
    outputFormats: ["PDF"],
    limitations: "Modul pembelajaran tertulis berformat PDF saja; tidak memproduksi rekaman video, platform LMS, atau sesi live.",
    supportStatus: "supported",
  },
  "lead-magnet": {
    type: "lead-magnet",
    label: "Lead Magnet",
    functionSummary: "Materi pembuka ringkas bernilai praktis untuk menarik minat prospek sebelum penawaran utama.",
    outputFormats: ["PDF"],
    limitations: "Dokumen pengantar berformat PDF; tidak mencakup halaman opt-in web atau sistem pengiriman email otomatis.",
    supportStatus: "supported",
  },
};

export const PRODUCTION_CAPABILITY_LIST: readonly ProductionCapability[] = productTypes.map(
  (type) => PRODUCTION_CAPABILITY_CATALOG[type],
);

const productTypeSet = new Set<string>(productTypes);

export function isProductionType(value: unknown): value is ProductionType {
  return typeof value === "string" && productTypeSet.has(value);
}

export type ItemProductionMode = "external";

export function normalizeProductionMode(value: unknown): ItemProductionMode | undefined {
  if (typeof value !== "string") return undefined;
  return value.trim().toLowerCase() === "external" ? "external" : undefined;
}

export function normalizeSuggestedType(value: unknown): ProductionType | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toLowerCase();
  return isProductionType(normalized) ? normalized : undefined;
}

export function formatCapabilityPromptContext(): string {
  const rows = PRODUCTION_CAPABILITY_LIST.map(
    (item) =>
      `- ${item.type} (${item.outputFormats.join(", ")}): ${item.functionSummary} Batas: ${item.limitations}`,
  ).join("\n");

  return [
    `KATALOG KEMAMPUAN PRODUKSI APF (Versi ${PRODUCTION_CAPABILITY_CATALOG_VERSION}):`,
    rows,
    "ATURAN PENENTUAN FORMAT & PRODUK:",
    "- Sesuaikan jenis produk utama, bonus, order bump, dan upsell dengan masalah konsumen serta fungsi nyata produk.",
    "- Hanya gunakan format output yang benar-benar didukung oleh tipe APF di atas (PDF, TXT, XLSX, DOCX sesuai jenisnya).",
    "- Jangan menjanjikan format yang tidak didukung APF (misalnya tautan Canva/Notion/Figma, kursus video, software, atau sesi live) seolah-olah dapat diproduksi oleh APF.",
    "- Pemetaan fungsi umum: jurnal pencatatan/spreadsheet -> template-pack; lembar latihan -> workbook; daftar pemeriksaan -> checklist; panduan mendalam -> ebook.",
    "- Produk atau layanan eksternal (konsultasi, mentoring 1-on-1, video course, komunitas, software, produk fisik) tetap boleh ditawarkan, tetapi JANGAN dipaksakan memakai tipe APF (isi suggestedType: null).",
    "- Jangan mengklaim kualitas output telah tervalidasi atau siap jual otomatis tanpa peninjauan pemilik.",
  ].join("\n");
}

const cleanText = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const ALWAYS_EXTERNAL_PATTERNS: readonly RegExp[] = [
  /\b(jasa|agency|done for you|dfy|1-on-1|1 on 1|one-on-one|layanan privat|audit privat|konsultasi privat|konsultasi langsung|sesi konsultasi|sesi audit|pendampingan|mentoring|coaching|tatap muka|bimbingan privat)\b/i,
  /\b(video course|kursus video|video tutorial|video panduan|video pembelajaran|video guide|rekaman webinar|webinar|zoom|live session|live class|kelas live|seminar|workshop on-site|bootcamp|audio course|podcast)\b/i,
  /\b(komunitas|community|membership|member area|vip circle|akses grup|grup vip|grup wa|grup whatsapp|grup telegram|discord)\b/i,
  /\b(software|aplikasi|saas|web app|web tool|plugin|chrome extension|mobile app)\b/i,
  /\b(produk fisik|barang fisik|barang retail|buku cetak|hardcover|merchandise|pengiriman|ongkir|tiket fisik|voucher fisik|fashion\s*&\s*aksesoris|skincare\s*&\s*kosmetik|kuliner\s*\/\s*food\s*&\s*beverage|produk\s+(?:skincare|kosmetik|kuliner|fashion))\b/i,
  /\b(?:template|asset|aset|kit|link|tautan|workspace|file|preset|mockup)\b[^.]{0,40}\b(?:canva|notion|figma|capcut)\b/i,
  /\b(?:canva|notion|figma|capcut)\b[^.]{0,30}\b(?:template|workspace|preset|planner|siap edit|siap duplikasi|desain)\b/i,
];

const STANDALONE_EXTERNAL_TOPIC_PATTERN = /\b(konsultasi|consultation|audit iklan|canva|notion|figma|capcut)\b/i;

const APF_FORM_HINT_PATTERN = /\b(ebook|e-book|buku digital|buku panduan|workbook|buku kerja|worksheet|lembar latihan|lembar kerja praktik|buku latihan|checklist|checksheet|check-list|daftar cek|daftar periksa|daftar pemeriksaan|sop|standard operating procedure|standar operasional|prosedur operasional|prosedur kerja|prompt-pack|prompt pack|prompt library|kumpulan prompt|paket prompt|koleksi prompt|bank prompt|perintah ai|template-pack|template pack|kumpulan template|paket template|koleksi template|jurnal pencatatan|template jurnal|lembar pencatatan|spreadsheet|excel|xlsx|docx|tracker|template|mini-course|mini course|kursus mini|kursus singkat|seri pembelajaran|modul belajar|lead-magnet|lead magnet)\b/i;

interface ClassifierRule {
  type: ProductionType;
  primary: RegExp;
  context: RegExp;
}

const CLASSIFIER_RULES: readonly ClassifierRule[] = [
  {
    type: "workbook",
    primary: /\b(workbook|buku kerja|worksheet|lembar latihan|lembar kerja praktik|buku latihan)\b/i,
    context: /\b(latihan|praktik|praktek|isian|evaluasi|refleksi|studi kasus|tugas|soal|mandiri|aktivitas|langkah kerja|lembar|harian|peserta)\b/i,
  },
  {
    type: "checklist",
    primary: /\b(checklist|checksheet|check-list|daftar cek|daftar periksa|daftar pemeriksaan)\b/i,
    context: /\b(cek|periksa|pemeriksaan|verifikasi|audit|persiapan|langkah|poin|sebelum|harian|mingguan|item|daftar|eksekusi|peluncuran|launching|onboarding|kelayakan)\b/i,
  },
  {
    type: "sop",
    primary: /\b(sop|standard operating procedure|standar operasional|prosedur operasional|prosedur kerja)\b/i,
    context: /\b(prosedur|operasional|alur kerja|tahapan kerja|standar|eksekusi|tim|harian|panduan kerja|langkah baku)\b/i,
  },
  {
    type: "prompt-pack",
    primary: /\b(prompt-pack|prompt pack|prompt library|kumpulan prompt|paket prompt|koleksi prompt|bank prompt|perintah ai|prompt)\b/i,
    context: /\b(ai|chatgpt|claude|gemini|midjourney|kumpulan|paket|library|koleksi|perintah|copywriting|txt)\b/i,
  },
  {
    type: "template-pack",
    primary: /\b(template-pack|template pack|kumpulan template|paket template|koleksi template|jurnal pencatatan|template jurnal|lembar pencatatan|spreadsheet|excel|xlsx|docx|tracker|template)\b/i,
    context: /\b(pencatatan|jurnal|dokumen|anggaran|keuangan|jadwal|kalender|laporan|tabel|form|isian|spreadsheet|excel|xlsx|docx|pack|kumpulan|paket|format|harian|mingguan|bulanan|transaksi|penjualan|pemasukan|pengeluaran|bisnis|pribadi|kas|inventaris|stok)\b/i,
  },
  {
    type: "mini-course",
    primary: /\b(mini-course|mini course|kursus mini|kursus singkat|seri pembelajaran|modul belajar)\b/i,
    context: /\b(modul|pelajaran|lesson|kurikulum|materi belajar|sesi tertulis|panduan belajar|bertahap|step-by-step|hari|minggu)\b/i,
  },
  {
    type: "lead-magnet",
    primary: /\b(lead-magnet|lead magnet|opt-in|freebie|materi gratis|umpan prospek)\b/i,
    context: /\b(prospek|leads|calon pembeli|email list|penarik|unduh gratis|pembuka|konversi|landing page|iklan)\b/i,
  },
  {
    type: "ebook",
    primary: /\b(ebook|e-book|buku digital|buku panduan|panduan mendalam|panduan lengkap|panduan komprehensif)\b/i,
    context: /\b(pdf|baca|pembaca|bab|halaman|panduan|materi|strategi|langkah|cara|komprehensif|mendalam|digital)\b/i,
  },
];

const GENERIC_FILLER_WORDS = new Set([
  "bonus", "gratis", "free", "tambahan", "spesial", "special", "eksklusif", "exclusive",
  "lengkap", "praktis", "paket", "pack", "bundle", "materi", "produk", "item", "file",
  "aksi", "dan", "untuk", "yang", "dari", "di", "ke", "pada", "serta", "atau", "dengan",
  "siap", "pakai", "ini", "anda", "kita", "pemula", "ambigu",
]);

function hasTopicContext(remainder: string): boolean {
  const words = remainder
    .toLowerCase()
    .replace(/[^\p{L}\p{N}-]+/gu, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 2 && !GENERIC_FILLER_WORDS.has(word));
  return words.length >= 2;
}

export function isExternalProductText(title: unknown, description: unknown = ""): boolean {
  const combined = `${cleanText(title)} ${cleanText(description)}`.trim();
  if (!combined) return false;
  if (ALWAYS_EXTERNAL_PATTERNS.some((pattern) => pattern.test(combined))) {
    return true;
  }
  return STANDALONE_EXTERNAL_TOPIC_PATTERN.test(combined) && !APF_FORM_HINT_PATTERN.test(combined);
}

/**
 * Conservative deterministic classifier for legacy items without explicit suggestedType.
 * Distinguishes product form from topic, requires functional/topic context,
 * and returns undefined when ambiguous or external.
 */
export function inferProductTypeFromText(title: unknown, description: unknown = ""): ProductionType | undefined {
  const titleText = cleanText(title);
  const descText = cleanText(description);
  const combined = `${titleText} ${descText}`.trim();
  if (!combined) return undefined;

  if (isExternalProductText(titleText, descText)) {
    return undefined;
  }

  const matches: ProductionType[] = [];
  for (const rule of CLASSIFIER_RULES) {
    const primaryMatch = combined.match(rule.primary);
    if (!primaryMatch) continue;

    // Require functional or multi-word topic context beyond a bare keyword.
    const remainder = combined.replace(primaryMatch[0], " ").trim();
    if (!remainder) continue;
    if (rule.context.test(remainder) || hasTopicContext(remainder)) {
      matches.push(rule.type);
    }
  }

  return matches.length === 1 ? matches[0] : undefined;
}
