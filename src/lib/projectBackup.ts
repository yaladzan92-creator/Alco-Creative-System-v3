const appId = "com.alco.creative.system";
const schemaVersion = 1;
const backupFormatVersion = 1;

function stripLocalCredentials(value: any): any {
  const secret = /^(?:.*(?:password|passphrase|apikey|tokens?|clientsecret|privatekey|licensekey|recoverykey|credentials?|authorization|secret|encryptionkey|accesskey)|license)$/;
  if (Array.isArray(value)) return value.map(stripLocalCredentials);
  if (typeof value === "string" && /^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (url.username || url.password || [...url.searchParams.keys()].some(key =>
        secret.test(key.toLowerCase().replace(/[^a-z]/g, "")) || /^(?:(?:key|sig|signature)$|x-(?:amz|goog)-)/i.test(key))) return "";
    } catch {}
  }
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !["__proto__", "constructor", "prototype"].includes(key) &&
      !secret.test(key.toLowerCase().replace(/[^a-z]/g, "")))
    .map(([key, item]) => [key, stripLocalCredentials(item)]));
}

async function checksum(project: unknown) {
  const raw = new TextEncoder().encode(JSON.stringify(project));
  const digest = await crypto.subtle.digest("SHA-256", raw);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function makeProjectBackup({ _acsBackup, ...source }: Record<string, any>, deviceId: string) {
  const project = stripLocalCredentials(source);
  return {
    ...project,
    _acsBackup: {
      appId, schemaVersion, backupFormatVersion,
      createdAt: new Date().toISOString(),
      backupId: crypto.randomUUID(),
      deviceId,
      checksum: await checksum(project),
    }
  };
}

export async function parseProjectBackup(raw: string) {
  const parsed = JSON.parse(raw);
  const records = Array.isArray(parsed) ? parsed : [parsed];
  if (!records.length) throw new Error("Berkas tidak memuat proyek.");
  return Promise.all(records.map(async item => {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        typeof item.name !== "string" || !item.name.trim() ||
        (item.currentStep != null && (!Number.isInteger(item.currentStep) || item.currentStep < 1))) {
      throw new Error("Berkas harus memuat proyek ACS yang valid.");
    }
    const { _acsBackup: metadata, ...project } = item;
    if (Object.prototype.hasOwnProperty.call(item, "_acsBackup")) {
      if (!metadata || metadata.appId !== appId || metadata.schemaVersion !== schemaVersion ||
          metadata.backupFormatVersion !== backupFormatVersion ||
          typeof metadata.backupId !== "string" || typeof metadata.deviceId !== "string" ||
          typeof metadata.createdAt !== "string" || !Number.isFinite(Date.parse(metadata.createdAt))) {
        throw new Error("Versi atau identitas backup ACS tidak didukung.");
      }
      if (metadata.checksum !== await checksum(project)) throw new Error("Checksum backup ACS tidak cocok.");
    }
    return project;
  }));
}
