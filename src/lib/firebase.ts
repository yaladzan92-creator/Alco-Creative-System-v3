// Custom local-first Firebase configuration
// Completely independent of Firebase cloud servers, using localStorage for 100% local operation
import { toast } from "sonner";
import { acceptForgeResult, compareForgeOffer, type ForgeCompletion } from "./forgeHandoff";

// --- TYPES & INTERFACES ---
export interface User {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  getIdToken: () => Promise<string>;
}

// Mock auth token placeholder
const MOCK_TOKEN = "local-mock-token";

class MockAuth {
  private listeners: Set<(user: User | null) => void> = new Set();
  private cachedUser: User | null = null;
  private lastProfileStr: string | null = null;

  get currentUser(): User {
    let profileStr = getBusinessValue("alco_user_profile");
    if (!profileStr) {
      const defaultProfile = { name: "Pengguna ALCO", brandName: "" };
      try {
        if (!desktopStorage()) localStorage.setItem("alco_user_profile", JSON.stringify(defaultProfile));
        profileStr = JSON.stringify(defaultProfile);
      } catch (_) {}
    }

    let name = "Pengguna ALCO";
    let brandName = "";

    if (profileStr) {
      try {
        const profile = JSON.parse(profileStr);
        if (profile.name) name = profile.name;
        if (profile.brandName !== undefined) brandName = profile.brandName;
      } catch (_) {}
    }

    if (this.lastProfileStr === profileStr && this.cachedUser) {
      return this.cachedUser;
    }

    this.lastProfileStr = profileStr;
    this.cachedUser = {
      uid: "local-user-id",
      displayName: name,
      email: brandName,
      photoURL: null,
      getIdToken: async () => MOCK_TOKEN
    };
    return this.cachedUser;
  }

  onAuthStateChanged(callback: (user: User | null) => void) {
    this.listeners.add(callback);
    // Instant callback with current state
    callback(this.currentUser);
    return () => {
      this.listeners.delete(callback);
    };
  }

  async signOut() {
    await saveBusinessValue("alco_user_profile", null);
    localStorage.removeItem("alco_gemini_api_key");
    this.triggerListeners();
    // Dispatch events to let App.tsx know
    window.dispatchEvent(new Event("alco_api_key_changed"));
    window.dispatchEvent(new Event("alco_auth_state_changed"));
    toast.success("Berhasil keluar dari aplikasi.");
  }

  triggerListeners() {
    const user = this.currentUser;
    this.listeners.forEach(cb => {
      try {
        cb(user);
      } catch (e) {
        console.error("Error in onAuthStateChanged listener:", e);
      }
    });
  }
}

// Initialize standard client-side Firebase Auth as mock
export const auth = new MockAuth();
export const googleProvider = {};

// Standard compatibility classes
export class GoogleAuthProvider {}

export const signInWithPopup = async (_authInstance: any, _provider: any) => {
  toast.error("Metode Google Login dinonaktifkan. Silakan gunakan sistem onboarding.");
  throw new Error("Google Login disabled");
};

export const signInWithGoogle = () => signInWithPopup(null, null);

export function onAuthStateChanged(authInstance: any, callback: (user: User | null) => void) {
  if (authInstance && typeof authInstance.onAuthStateChanged === "function") {
    return authInstance.onAuthStateChanged(callback);
  }
  return auth.onAuthStateChanged(callback);
}

// --- LOCAL STORAGE HELPERS FOR COMPLETE OFF-CLOUD DATA ---
type LocalDatabase = Record<string, any>;
type DesktopStorage = {
  migrationStatus?(): Promise<{ failed?: boolean; failures?: number; archived?: number } | null>;
  read(): Promise<string | null>;
  write(expected: string | null, data: string, snapshot: boolean): Promise<void>;
};

const databaseKey = "alco_local_db";
let pending = Promise.resolve();

function newLocalId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}
function desktopStorage(): DesktopStorage | undefined {
  return (window as Window & { acsStorage?: DesktopStorage }).acsStorage;
}

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation);
  pending = result.then(() => {}, () => {});
  return result.catch(error => {
    toast.error("Penyimpanan proyek gagal.", { description: error.message });
    throw error;
  });
}

function parseDatabase(raw: string): LocalDatabase {
  const value = JSON.parse(raw);
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.entries(value).some(([key, item]) =>
        !key.includes("/") || !item || typeof item !== "object" || Array.isArray(item))) {
    throw new Error("Format database proyek tidak valid.");
  }
  return value;
}

function initialDatabase(): LocalDatabase {
  return {
    "projects/template-elite-pipeline": {
      userId: "local-user-id",
      name: "Elite Agency Hyper-Growth Pipeline 🚀",
      currentStep: 8,
      nicheData: {
        selectedOption: {
          name: "Premium Digital Agency",
          description: "Strategi digital instan bagi pebisnis digital berskala tinggi dengan konversi copy tingkat lanjut"
        }
      },
      toneOfVoice: "Premium Executive",
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    }
  };
}

async function saveLocalDB(previous: string | null, raw: string, snapshot = false) {
  const desktop = desktopStorage();
  if (desktop) return desktop.write(previous, raw, snapshot);
  if (localStorage.getItem(databaseKey) !== previous) {
    throw new Error("Data berubah di tab lain. Muat ulang sebelum mencoba lagi.");
  }
  if (snapshot && previous !== null) {
    localStorage.setItem("alco_local_db_before_restore", previous);
    if (localStorage.getItem("alco_local_db_before_restore") !== previous) {
      throw new Error("Snapshot sebelum pemulihan tidak terverifikasi.");
    }
  }
  localStorage.setItem(databaseKey, raw);
  if (localStorage.getItem(databaseKey) === raw) return;
  try {
    if (previous === null) localStorage.removeItem(databaseKey);
    else localStorage.setItem(databaseKey, previous);
    if (localStorage.getItem(databaseKey) !== previous) throw new Error();
  } catch {
    throw new Error("Penyimpanan dan rollback gagal.");
  }
  throw new Error("Penyimpanan gagal. Data sebelumnya berhasil dipulihkan.");
}

async function getLocalDB() {
  const desktop = desktopStorage();
  const current = desktop ? await desktop.read() : localStorage.getItem(databaseKey);
  if (current !== null) return { raw: current, data: parseDatabase(current) };

  const legacy = desktop ? localStorage.getItem(databaseKey) : null;
  const session = sessionStorage.getItem("alco_local_db_backup");
  if (legacy !== null && session !== null &&
      JSON.stringify(parseDatabase(legacy)) !== JSON.stringify(parseDatabase(session))) {
    throw new Error("Dua salinan data lama berbeda. Data sumber dipertahankan untuk pemulihan.");
  }
  const raw = legacy ?? session ?? JSON.stringify(initialDatabase());
  const data = parseDatabase(raw);
  await saveLocalDB(null, raw);
  return { raw, data };
}

function mutateDatabase<T>(change: (data: LocalDatabase) => T, snapshot = false) {
  return enqueue(async () => {
    const { raw, data } = await getLocalDB();
    const result = change(data);
    await saveLocalDB(raw, JSON.stringify(data), snapshot);
    return result;
  });
}
const businessCache = new Map<string, string>();
const businessNamespace = "acs-business/";

export async function initializeBusinessStorage() {
  const desktop = desktopStorage();
  if (!desktop) return;
  const { data } = await enqueue(getLocalDB);
  for (const [key, record] of Object.entries(data)) {
    if (key.startsWith(businessNamespace) && typeof record.value === "string") {
      businessCache.set(key.slice(businessNamespace.length), record.value);
    }
  }
  const migration = await desktop.migrationStatus?.();
  if (migration?.failed || migration?.failures || migration?.archived) {
    window.addEventListener("acs-storage-ui-ready", () => {
      toast.warning("Sebagian data legacy ACS perlu diperiksa.", {
        description: "Data sumber tetap disimpan. Lihat startup.log dan profil penyimpanan ACS."
      });
    }, { once: true });
  }
}

export function getBusinessValue(key: string) {
  return desktopStorage() ? businessCache.get(key) ?? null : localStorage.getItem(key);
}

export async function saveBusinessValue(key: string, value: string | null) {
  if (!desktopStorage()) {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return;
  }
  await mutateDatabase(data => {
    const document = businessNamespace + key;
    // A deletion is recorded so that a legacy value cannot reappear.
    data[document] = { value };
  });
  if (value === null) businessCache.delete(key);
  else businessCache.set(key, value);
}
function deepMerge(target: any, source: any): any {
  const merged = { ...target };
  for (const key of Object.keys(source)) {
    if (source[key] && typeof source[key] === "object" && !Array.isArray(source[key])) {
      merged[key] = deepMerge(merged[key] || {}, source[key]);
    } else {
      merged[key] = source[key];
    }
  }
  return merged;
}

// --- FIRESTORE DATABASE MOCK (COMPLETELY LOCAL & HIGH SPEED) ---
class MockFirestore {
  type = "firestore";
}

export const db = new MockFirestore();

export function initializeApp(_config?: any) {
  return {};
}

export function getAuth(_app?: any) {
  return auth;
}

export function getFirestore(_app?: any, _databaseId?: string) {
  return db;
}

export interface DocumentReference {
  path: string;
}

export interface CollectionReference {
  path: string;
  constraints?: any[];
}

export function doc(_database: MockFirestore, collectionPath: string, ...documentPaths: string[]): DocumentReference {
  const fullPath = [collectionPath, ...documentPaths].filter(Boolean).join("/");
  return { path: fullPath };
}

export function collection(_database: MockFirestore, collectionPath: string, ...documentPaths: string[]): CollectionReference {
  const fullPath = [collectionPath, ...documentPaths].filter(Boolean).join("/");
  return { path: fullPath };
}

export function query(collectionRef: CollectionReference, ...constraints: any[]): CollectionReference {
  return {
    path: collectionRef.path,
    constraints: [...(collectionRef.constraints || []), ...constraints]
  };
}

export function where(field: string, op: string, value: any) {
  return { type: "where", field, op, value };
}

export function serverTimestamp() {
  return new Date().toISOString();
}

// Snapshot listeners registry
const snapshotSubscribers: Record<string, Set<(doc: any) => void>> = {};

export function onSnapshot(docRef: DocumentReference, callback: (snapshot: any) => void, onError?: (error: unknown) => void) {
  const { path } = docRef;
  if (!snapshotSubscribers[path]) {
    snapshotSubscribers[path] = new Set();
  }
  snapshotSubscribers[path].add(callback);

  void enqueue(getLocalDB).then(({ data }) => {
    if (!snapshotSubscribers[path]?.has(callback)) return;
    const value = data[path] ?? null;
    callback({ id: path.split("/").pop(), exists: () => value !== null, data: () => value });
  }).catch(error => {
    onError?.(error);
  });
  return () => {
    snapshotSubscribers[path]?.delete(callback);
  };
}

function triggerSnapshot(path: string, data: any) {
  const subscribers = snapshotSubscribers[path];
  if (subscribers) {
    const docId = path.split("/").pop();
    const snapshot = {
      id: docId,
      exists: () => data !== null,
      data: () => data
    };
    subscribers.forEach(cb => {
      try {
        cb(snapshot);
      } catch (e) {
        console.error("Error in onSnapshot subscriber:", e);
      }
    });
  }
}

export async function getDoc(docRef: DocumentReference) {
  const { path } = docRef;
  const { data: dbState } = await enqueue(getLocalDB);
  const data = dbState[path] || null;
  const docId = path.split("/").pop();

  return Promise.resolve({
    id: docId,
    exists: () => data !== null,
    data: () => data
  });
}

export const getDocFromServer = getDoc;

export async function setDoc(docRef: DocumentReference, data: any, options?: { merge?: boolean }) {
  const { path } = docRef;
  const value = await mutateDatabase(dbState => {
    const value = options?.merge && dbState[path] ? deepMerge(dbState[path], data) : { ...data };
    dbState[path] = value;
    return value;
  });
  triggerSnapshot(path, value);
}

export function updateDoc(docRef: DocumentReference, data: any) {
  return setDoc(docRef, data, { merge: true });
}

// Exact workflow field updates use the existing serialized database writer.
export async function saveWorkflowProject(projectId: string, change: (project: any) => any) {
  const path = "projects/" + projectId;
  const verified = await mutateDatabase(dbState => {
    const project = dbState[path];
    if (!project) throw new Error("Proyek tidak ditemukan.");
    const next = change({ ...project, id: projectId });
    dbState[path] = next;
    return next;
  });
  triggerSnapshot(path, verified);
  return verified;
}

export async function saveForgeResult(projectId: string, completion: ForgeCompletion, expected: unknown,
  expectedConflicts: ReturnType<typeof compareForgeOffer>, confirmFinished = false) {
  if (!projectId || projectId.includes("/")) throw new Error("ID proyek ACS tidak valid.");
  const path = "projects/" + projectId;
  const verified = await mutateDatabase(dbState => {
    const project = dbState[path];
    if (!project) throw new Error("Proyek ACS sudah tidak tersedia.");
    if (JSON.stringify(compareForgeOffer(project, completion)) !== JSON.stringify(expectedConflicts)) {
      throw new Error("Strategi berubah setelah preview. Buka kembali completion.");
    }
    const result = acceptForgeResult(project, completion, expected, confirmFinished ? new Date().toISOString() : undefined);
    dbState[path] = result;
    return result;
  });
  triggerSnapshot(path, verified);
}

export async function deleteDoc(docRef: DocumentReference) {
  const { path } = docRef;
  await mutateDatabase(dbState => { delete dbState[path]; });
  triggerSnapshot(path, null);
}

export async function addDoc(collectionRef: CollectionReference, data: any) {
  const { path } = collectionRef;
  let record = data;
  if (path === "projects") {
    const { ecosystemProjectId, projectOutputBinding, ...independent } = data;
    record = { ...independent, ecosystemProjectId: crypto.randomUUID() };
  }
  const id = await mutateDatabase(dbState => {
    const id = newLocalId();
    dbState[path + "/" + id] = record;
    return id;
  });
  triggerSnapshot(path + "/" + id, record);
  return { id };
}

let sessionBackupDeviceId: string | undefined;
export function getBackupDeviceId(): Promise<string> {
  return enqueue(async () => {
    const { raw, data } = await getLocalDB();
    const key = "settings/backup-device";
    if (typeof data[key]?.id === "string") return data[key].id;
    const id = sessionBackupDeviceId ??= newLocalId();
    data[key] = { id };
    try {
      await saveLocalDB(raw, JSON.stringify(data));
    } catch {
      // Preserve the ability to export when persistent storage is full.
    }
    return id;
  });
}

export async function restoreProjectCopies(projects: any[]) {
  const added = await mutateDatabase(dbState => projects.map(project => {
    const path = "projects/" + newLocalId();
    dbState[path] = project;
    return { path, project };
  }), true);
  for (const { path, project } of added) triggerSnapshot(path, project);
}
export async function getDocs(queryOrRef: CollectionReference) {
  const { path, constraints = [] } = queryOrRef;
  const { data: dbState } = await enqueue(getLocalDB);
  let results: Array<{ id: string; data: any }> = [];

  for (const key of Object.keys(dbState)) {
    if (key.startsWith(path + "/") && key.slice(path.length + 1).indexOf("/") === -1) {
      const docId = key.split("/").pop()!;
      results.push({ id: docId, data: dbState[key] });
    }
  }

  for (const constraint of constraints) {
    if (constraint.type === "where") {
      results = results.filter(item => {
        const val = item.data[constraint.field];
        if (constraint.op === "==") return val === constraint.value;
        if (constraint.op === "!=") return val !== constraint.value;
        return true;
      });
    }
  }

  return Promise.resolve({
    empty: results.length === 0,
    size: results.length,
    docs: results.map(item => ({
      id: item.id,
      exists: () => true,
      data: () => item.data
    }))
  });
}
