import { db, doc, getDoc, saveWorkflowProject } from "./firebase";

type Category = "Produk" | "Media Iklan" | "Media Konten";
type Resolution = { location: string; binding: string };
type Bridge = {
  resolve(projectId: string, category?: Category): Promise<Resolution>;
  open(projectId: string): Promise<Resolution>;
};

const bridge = () => typeof window === "undefined" ? undefined :
  (window as Window & { acsProjectOutput?: Bridge }).acsProjectOutput;

export const hasProjectOutput = () => Boolean(bridge());

export async function openProjectOutput(projectId: string) {
  const output = bridge();
  if (!output) throw new Error("Folder proyek tersedia di aplikasi desktop.");
  const snapshot = await getDoc(doc(db, "projects", projectId));
  if (!snapshot.exists()) throw new Error("HOLD: Proyek tidak ditemukan.");
  let project = snapshot.data();
  if (project.ecosystemProjectId === undefined && project.projectOutputBinding === undefined) {
    project = await saveWorkflowProject(projectId, current => current.ecosystemProjectId === undefined &&
      current.projectOutputBinding === undefined ? { ...current, ecosystemProjectId: crypto.randomUUID() } : current);
  }
  const result = await output.resolve(projectId);
  if (result.binding !== project.projectOutputBinding) {
    await saveWorkflowProject(projectId, current => {
      if (current.ecosystemProjectId !== project.ecosystemProjectId || current.projectOutputBinding !== project.projectOutputBinding) {
        throw new Error("HOLD: Identitas atau binding proyek berubah. Buka folder kembali.");
      }
      return { ...current, projectOutputBinding: result.binding };
    });
  }
  return output.open(projectId);
}
