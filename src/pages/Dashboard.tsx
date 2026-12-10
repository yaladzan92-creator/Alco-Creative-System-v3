import { readApprovedBrand } from "@/lib/workflowData";
import { ForgeProductionAction } from "@/components/workflow/ForgeProductionAction";
import { hasProjectOutput, openProjectOutput } from "@/lib/projectOutput";
import { acceptProductionReport, hasProductionReceipt, productionCheckpoint, reportConflicts, reportFingerprint,
  reportIsCurrent, verifyReportTarget, type IncomingReport } from "@/lib/productionReport";
import { invariant, readReport } from "@/lib/productionWire";
import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import { 
  TrendingUp, 
  Users, 
  Package, 
  Search, 
  ArrowUpRight, 
  Zap, 
  Plus, 
  ChevronRight, 
  Loader2, 
  FileDown, 
  FolderInput, 
  Trash2, 
  X, 
  ChevronDown, 
  ChevronUp, 
  Key,
  MoreHorizontal,
  Edit3,
  Copy,
  Sparkles,
  HelpCircle,
  FolderPlus,
  Layers,
  Archive,
  ArrowRight,
  Play
} from "lucide-react";
import { auth, db, collection, query, getDocs, addDoc, serverTimestamp, doc, deleteDoc, updateDoc, restoreProjectCopies, getDoc, saveForgeResult, getBackupDeviceId, getBusinessValue, saveWorkflowProject } from "../lib/firebase";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Button } from "../components/ui/button";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { cn } from "../lib/utils";
import { useBranding } from "@/contexts/BrandingContext";
import { useProject } from "@/contexts/ProjectContext";
import { saveUserConfig, getUserConfig } from "../services/aiService";
import { makeProjectBackup, parseProjectBackup } from "@/lib/projectBackup";
import { BusinessBackupDialog } from "@/components/BusinessBackupDialog";
import { normalizeProject } from "@/lib/projectSchema";
import { compareForgeOffer, handoffLimit, readForgeCompletion, readLegacyForgeCompletion, type ForgeCompletion } from "@/lib/forgeHandoff";
import { downloadEcosystemBlueprint } from "@/lib/ecosystemBlueprint";
import { downloadMetaAdsCampaignPack } from "@/lib/metaAdsCampaignPack";
import { downloadContentEngineBlueprint } from "@/lib/contentEngineBlueprint";

function getProjectProgressInfo(project: any) {
  const hasValue = (val: any): boolean => {
    if (val === null || val === undefined) return false;
    if (typeof val === "string") return val.trim().length > 0;
    if (typeof val === "number") return true; // 0 is valid
    if (Array.isArray(val)) return val.length > 0;
    if (typeof val === "object") {
      return Object.keys(val).length > 0;
    }
    return !!val;
  };

  // Check completion per step
  const isStep1Done = hasValue(project?.nicheData?.selectedOption);
  
  const isStep2Done = hasValue(project?.audienceData?.selectedOption) || 
                      hasValue(project?.audienceData?.selectedPersona);
                      
  const isStep3Done = hasValue(project?.painPointData?.selectedOption);
  
  const isStep4Done = hasValue(project?.validationData?.selectedOption) || 
                      hasValue(project?.validationData?.score);
                      
  const isStep5Done = hasValue(project?.positioningData?.selectedOption) || 
                      hasValue(project?.positioningData?.selectedPromise);
                      
  const isStep6Done = hasValue(project?.offerData?.selectedOption) || 
                      hasValue(project?.offerData?.selectedOffer);
                      
  const isStep7Done = hasValue(project?.marketingAngles?.selectedOption) || 
                      hasValue(project?.marketingAngles?.selectedAngles);
                      
  const isStep8Done = hasValue(project?.copyDirection?.selectedOption) || 
                      hasValue(project?.copyDirection?.selectedCopy);
                      
  const isStep9Done = !!readApprovedBrand(project);
  
  const isStep10Done = !!(
    project?.adsRecommendationsState || 
    project?.adsGeneratedAngles || 
    project?.adsContentData || 
    project?.adsInputState
  );

  const stratMilestones = [
    isStep1Done, isStep2Done, isStep3Done, isStep4Done,
    isStep5Done, isStep6Done, isStep7Done, isStep8Done
  ].filter(Boolean).length;

  const totalStepsCompleted = stratMilestones + (isStep9Done ? 1 : 0) + (isStep10Done ? 1 : 0);
  const completionPercentage = Math.min(100, Math.round((totalStepsCompleted / 10) * 100));

  const isStrategyDone = stratMilestones >= 8;
  const isBrandDone = isStep9Done;
  const isAdsReady = (isStrategyDone && isBrandDone) || (project?.currentStep || 1) >= 10;
  const hasAdsAssets = isStep10Done || (project?.currentStep || 1) >= 11;
  const isNew = totalStepsCompleted === 0 && (!project?.currentStep || project?.currentStep <= 1);

  let nextStepName = "Riset Niche";
  let nextStepRoute = `/wizard/${project.id}?step=1`;

  if (!isStep1Done) {
    nextStepName = "Riset Niche";
    nextStepRoute = `/wizard/${project.id}?step=1`;
  } else if (!isStep2Done) {
    nextStepName = "Target Audiens";
    nextStepRoute = `/wizard/${project.id}?step=2`;
  } else if (!isStep3Done) {
    nextStepName = "Masalah Audiens";
    nextStepRoute = `/wizard/${project.id}?step=3`;
  } else if (!isStep4Done) {
    nextStepName = "Validasi Ide";
    nextStepRoute = `/wizard/${project.id}?step=4`;
  } else if (!isStep5Done) {
    nextStepName = "Positioning Bisnis";
    nextStepRoute = `/wizard/${project.id}?step=5`;
  } else if (!isStep6Done) {
    nextStepName = "Paket Penawaran";
    nextStepRoute = `/wizard/${project.id}?step=6`;
  } else if (!isStep7Done) {
    nextStepName = "Sudut Iklan";
    nextStepRoute = `/wizard/${project.id}?step=7`;
  } else if (!isStep8Done) {
    nextStepName = "Copywriting";
    nextStepRoute = `/wizard/${project.id}?step=8`;
  } else if (!isStep9Done) {
    nextStepName = "Pondasi Brand";
    nextStepRoute = `/wizard/${project.id}?step=9`;
  } else {
    nextStepName = "Materi Iklan";
    nextStepRoute = `/wizard/${project.id}?mode=ads`;
  }

  let primaryButtonText = `Lanjutkan: ${nextStepName}`;
  let primaryButtonRoute = nextStepRoute;

  if (hasAdsAssets) {
    primaryButtonText = "Buka Hasil Iklan";
    primaryButtonRoute = `/wizard/${project.id}?mode=ads`;
  } else if (isNew) {
    primaryButtonText = "Mulai Menyusun Strategi";
    primaryButtonRoute = `/wizard/${project.id}`;
  }

  return {
    isNew,
    isStrategyDone,
    isBrandDone,
    isAdsReady,
    hasAdsAssets,
    stratMilestones,
    totalStepsCompleted,
    completionPercentage,
    nextStepName,
    primaryButtonText,
    primaryButtonRoute,
  };
}

export default function Dashboard() {
  const user = auth.currentUser;
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const { config } = useBranding();
  const { activeProjectId, setActiveProjectId, setActiveProject } = useProject();
  const [projects, setProjects] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [creating, setCreating] = React.useState(false);
  const [isDevActive, setIsDevActive] = React.useState(localStorage.getItem("alco_developer_mode_active") === "true");
  
  // Collapsible beginner guide: collapsed by default
  const [isOnboardingCollapsed, setIsOnboardingCollapsed] = React.useState(() => {
    const saved = localStorage.getItem("isOnboardingCollapsed");
    return saved === null ? true : saved === "true";
  });
  
  const [localApiKey, setLocalApiKey] = React.useState<string>(() => localStorage.getItem("alco_gemini_api_key") || "");
  const [keyInput, setKeyInput] = React.useState("");
  const [showActivationPanel, setShowActivationPanel] = React.useState(false);
  
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [selectedProjectIds, setSelectedProjectIds] = React.useState<string[]>([]);
  const [bulkDeleteStep, setBulkDeleteStep] = React.useState<0 | 1 | 2>(0);
  const [bulkDeleting, setBulkDeleting] = React.useState(false);
  const [contentEngineModalProject, setContentEngineModalProject] = React.useState<any | null>(null);

  // Context Menu State (3 Dots Menu)
  const [activeMenuProjectId, setActiveMenuProjectId] = React.useState<string | null>(null);

  // Close context menu on outside click
  React.useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest(".project-actions-menu")) {
        setActiveMenuProjectId(null);
      }
    };
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, []);

  const toggleProjectSelection = (projectId: string) => {
    setSelectedProjectIds(prev => {
      if (prev.includes(projectId)) {
        return prev.filter(id => id !== projectId);
      } else {
        return [...prev, projectId];
      }
    });
    setBulkDeleteStep(0);
  };

  const [pendingImport, setPendingImport] = React.useState<any[] | null>(null);
  const [restoring, setRestoring] = React.useState(false);

  const completionFileRef = React.useRef<HTMLInputElement>(null);
  const [completion, setCompletion] = React.useState<ForgeCompletion | null>(null);
  const [productionReport, setProductionReport] = React.useState<IncomingReport | null>(null);
  const [missingReportTarget, setMissingReportTarget] = React.useState(false);
  const [reviewedReport, setReviewedReport] = React.useState(false);
  const [legacyCompletion, setLegacyCompletion] = React.useState<ReturnType<typeof readLegacyForgeCompletion> | null>(null);
  const completionPreview = completion ?? legacyCompletion;
  const consumedLegacyQuery = React.useRef("");
  const [confirmProductFinished, setConfirmProductFinished] = React.useState(false);
  const [completionTarget, setCompletionTarget] = React.useState("");
  const [completionProject, setCompletionProject] = React.useState<any>(null);
  const [savingCompletion, setSavingCompletion] = React.useState(false);
  const [loadingCompletionTarget, setLoadingCompletionTarget] = React.useState(false);
  const completionLookup = React.useRef(0);

  React.useEffect(() => {
    const params = new URLSearchParams(search);
    if (!params.has("product_handoff")) {
      consumedLegacyQuery.current = "";
      return;
    }
    if (consumedLegacyQuery.current === search) return;
    consumedLegacyQuery.current = search;
    try {
      setLegacyCompletion(readLegacyForgeCompletion(params));
    } catch {
      toast.error("URL completion Product Forge tidak valid.");
    }
    params.delete("product_handoff");
    if (params.getAll("source").includes("product-forge")) params.delete("source");
    const remaining = params.toString();
    navigate({ pathname, search: remaining ? "?" + remaining : "", hash }, { replace: true });
  }, [pathname, search, hash, navigate]);

  async function selectCompletionTarget(id: string) {
    const lookup = ++completionLookup.current;
    setCompletionTarget(id);
    setCompletionProject(null);
    setLoadingCompletionTarget(!!id);
    try {
      if (!id || id.includes("/")) return;
      const snapshot = await getDoc(doc(db, "projects", id));
      if (completionLookup.current === lookup && snapshot.exists()) setCompletionProject(snapshot.data());
    } catch (error) {
      if (completionLookup.current === lookup) toast.error(error instanceof Error ? error.message : "Proyek ACS gagal dibaca.");
    } finally {
      if (completionLookup.current === lookup) setLoadingCompletionTarget(false);
    }
  }

  async function importCompletion(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > handoffLimit) throw new Error("Handoff melebihi batas 10 MiB.");
      const raw = await file.text();
      if (JSON.parse(raw)?.envelope?.version === "1.1.0") {
        const report = await readReport(raw);
        const target = report.envelope.payload.targetProject.id;
        invariant(!target.includes("/") && !target.includes("\\"), "ID proyek sumber tidak valid.");
        const initial = await getDoc(doc(db, "projects", target));
        if (initial.exists()) verifyReportTarget({ ...initial.data(), id: target }, report);
        setMissingReportTarget(!initial.exists());
        setReviewedReport(false);
        setCompletion(null);
        setLegacyCompletion(null);
        setProductionReport(report);
        await selectCompletionTarget(initial.exists() ? target : "");
        return;
      }
      const result = await readForgeCompletion(raw);
      setProductionReport(null);
      setConfirmProductFinished(false);
      setLegacyCompletion(null);
      setCompletion(result);
      await selectCompletionTarget(result.targetProjectId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Completion gagal dibaca.");
    }
  }

  async function confirmProductionReport() {
    if (!productionReport || !reviewedReport || !completionProject || savingCompletion) return;
    const incoming = productionReport;
    const selectedId = completionTarget;
    const replacement = selectedId !== incoming.envelope.payload.targetProject.id;
    setSavingCompletion(true);
    try {
      if (replacement) invariant(missingReportTarget &&
        !(await getDoc(doc(db, "projects", incoming.envelope.payload.targetProject.id))).exists(),
      "Proyek asal tersedia kembali. Tinjau ulang pilihan.");
      const initial = { ...completionProject, id: selectedId };
      const expected = productionCheckpoint(initial);
      const current = await reportIsCurrent(initial, incoming, replacement);
      const hash = await reportFingerprint(incoming);
      const saved = await saveWorkflowProject(selectedId, latest => {
        invariant(productionCheckpoint(latest) === expected, "Offer atau plan berubah. Buka kembali report.");
        return acceptProductionReport(latest, incoming, hash, new Date().toISOString(), replacement, current);
      });
      invariant(hasProductionReceipt(saved, incoming), "Receipt report belum terverifikasi.");
      setProductionReport(null);
      if (current && hasProductionReceipt(saved, incoming, true)) navigate(`/wizard/${encodeURIComponent(selectedId)}?mode=ads`);
      else toast.success("Report disimpan dalam riwayat produksi.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Production Report gagal disimpan.");
    } finally { setSavingCompletion(false); }
  }

  async function confirmCompletion() {
    if (!completion || !completionProject || !completionTarget || savingCompletion) return;
    setSavingCompletion(true);
    try {
      await saveForgeResult(completionTarget, completion, completionProject.productionHandoffs?.[completion.key],
        compareForgeOffer(completionProject, completion), confirmProductFinished);
      const saved = await getDoc(doc(db, "projects", completionTarget));
      const result = saved.data()?.productionHandoffs?.[completion.key];
      if (result?.receipts?.[completion.handoffId] !== completion.checksum || (confirmProductFinished && !result.confirmedAt)) {
        throw new Error("Hasil belum dapat diverifikasi. Buka kembali completion untuk memeriksa status.");
      }
      setCompletion(null);
      navigate(`/wizard/${encodeURIComponent(completionTarget)}?mode=ads`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Hasil produksi gagal disimpan.");
    } finally {
      setSavingCompletion(false);
    }
  }

  const previewProjectImport = async (raw: string) => {
    const projects = await parseProjectBackup(raw);
    setPendingImport(projects.map(normalizeProject));
  };

  const handleImportProjectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      if (file.size > 128 * 1024 * 1024) throw new Error("Ukuran backup proyek melebihi batas 128 MiB.");
      await previewProjectImport(await file.text());
    } catch (error) {
      toast.error("Impor dibatalkan.", { description: error instanceof Error ? error.message : "Berkas tidak dapat dibaca." });
    }
  };

  const confirmImport = async () => {
    if (!pendingImport || restoring) return;
    setRestoring(true);
    try {
      const projects = pendingImport.map(({ id, ...project }) => ({
        ...project,
        userId: user?.uid || "mock-userId",
        currentStep: project.currentStep || 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }));
      await restoreProjectCopies(projects);
      toast.success(`Berhasil mengimpor ${projects.length} proyek.`);
      setPendingImport(null);
      setSelectedProjectIds([]);
      void fetchProjects();
    } catch {
      // The storage layer reports the failure and any rollback error.
    } finally {
      setRestoring(false);
    }
  };
  const handleDownloadBlueprint = (project: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setActiveMenuProjectId(null);
    try {
      const success = downloadEcosystemBlueprint(project);
      if (success) {
        toast.success(`Blueprint untuk "${project.name}" berhasil diunduh!`);
      }
    } catch (err) {
      console.error(err);
      toast.error("Gagal mengunduh Blueprint.");
    }
  };

  const handleDownloadContentEngineBlueprint = (project: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setActiveMenuProjectId(null);
    try {
      const success = downloadContentEngineBlueprint(project);
      if (success) {
        toast.success("Blueprint Content Engine berhasil diunduh. Upload file ini di ALCO Content Engine.");
      } else {
        toast.error("Gagal mengunduh Blueprint Content Engine.");
      }
    } catch (err) {
      console.error(err);
      toast.error("Gagal mengunduh Blueprint Content Engine.");
    }
  };

  const writeProjectBackup = async (project: any) => {
    const backup = await makeProjectBackup(project, await getBackupDeviceId());
    if (window.acsBusinessBackup) return window.acsBusinessBackup.exportProject(JSON.stringify(backup));
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.href = url;
    downloadAnchor.download = `${project.name.toLowerCase().replace(/\s+/g, "_")}_backup.json`;
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    toast.info("Unduhan backup dimulai. Periksa berkas di folder unduhan.");
  };

  const handleExportProject = async (project: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setActiveMenuProjectId(null);
    try {
      const saved = await writeProjectBackup(project);
      if (saved) toast.success("Backup proyek tersimpan.", { description: saved });
    } catch (err) {
      toast.error("Gagal membuat backup proyek.", { description: err instanceof Error ? err.message : undefined });
    }
  };

  // -------------------------------------------------------------
  // Data Handoff Foundations (Preserved for future Electron-to-Electron IPC integration)
  // -------------------------------------------------------------
  const buildContentEnginePayload = (project: any) => {
    const bi = project.brandIntelligence || {};
    const brandIdentity = bi.brandIdentity || {};
    const audience = bi.audience || {};
    const positioning = bi.positioning || {};
    const offers = Array.isArray(bi.offers) ? bi.offers : [];
    const messaging = bi.messaging || {};
    const contentStrategy = bi.contentStrategy || {};

    return {
      nicheData: {
        brandName: readApprovedBrand(project)?.brandName || brandIdentity.brandName || project.name || "Brand Baru",
        niche: brandIdentity.niche || project.nicheData?.selectedOption?.name || "Niche Bisnis",
        mission: brandIdentity.mission || positioning.corePromise || project.positioningData?.selectedPositioning?.statement || "Membantu audiens mendapatkan hasil terbaik.",
      },
      audienceData: {
        segments: [
          audience.primaryAudience,
          audience.secondaryAudience,
          project.audienceData?.selectedSegment?.name,
        ].filter(Boolean),
        painPoints: audience.painPoints || project.painPointData?.selectedPainPoints || [],
        desires: audience.desires || audience.emotionalTriggers || contentStrategy.contentAngles || [],
      },
      positioningData: {
        corePromise: positioning.corePromise || project.positioningData?.selectedPositioning?.statement || "Solusi yang jelas dan relevan untuk audiens.",
        tagline: positioning.tagline || brandIdentity.tagline || project.brandFoundationData?.tagline || "Solusi Praktis",
        differentiation: positioning.differentiation || brandIdentity.brandValues || [],
      },
      offerData: {
        name: offers[0]?.name || project.offerData?.selectedOffer?.name || "Penawaran Utama",
        benefits: offers[0]?.benefits || project.offerData?.selectedOffer?.benefits || [],
        price: offers[0]?.price || project.offerData?.selectedOffer?.price || "Hubungi Kami",
        ctaText: offers[0]?.ctaText || messaging.primaryCta || "Mulai Sekarang",
      },
      copyDirection: {
        voice: messaging.toneOfVoice?.style || project.copyDirection?.voice || "Edukasi bersahabat",
        tone: messaging.toneOfVoice?.tone || project.copyDirection?.tone || "Empatik dan jelas",
        doRules: messaging.copyGuidelines || project.copyDirection?.doRules || [],
        dontRules: messaging.avoidRules || project.copyDirection?.dontRules || [],
      },
    };
  };

  const encodeHandoffPayload = (payload: any) => {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    let binary = "";
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    return btoa(binary);
  };

  const openContentEngine = (project: any) => {
    try {
      const payload = buildContentEnginePayload(project);
      const handoff = encodeHandoffPayload(payload);
      const metaObj: any = import.meta;
      const baseUrl =
        getBusinessValue("alco_content_engine_url") ||
        metaObj.env?.VITE_ALCO_CONTENT_ENGINE_URL;

      if (baseUrl) {
        const separator = baseUrl.includes("?") ? "&" : "?";
        window.open(`${baseUrl}${separator}handoff=${encodeURIComponent(handoff)}&source=creative-system`, "_blank", "noopener,noreferrer");
      } else {
        toast.info("ALCO Content Engine adalah aplikasi desktop terpisah.", {
          description: "Gunakan tombol 'Download Blueprint Content Engine' untuk mengimpor strategi proyek ini ke aplikasi Content Engine (kelola via ALCO Hub)."
        });
      }
    } catch (err) {
      console.error(err);
      toast.error("Gagal membuka Content Engine untuk proyek ini.");
    }
  };

  const openContentEngineModal = (project: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setActiveMenuProjectId(null);
    setContentEngineModalProject(project);
  };

  const handleExportSelectedProjects = () => {
    if (selectedProjectIds.length === 0) {
      toast.error("Silakan pilih minimal satu proyek untuk diekspor.");
      return;
    }

    try {
      const selectedProjectsList = projects.filter(p => selectedProjectIds.includes(p.id));
      const exportData = selectedProjectsList.length === 1 ? selectedProjectsList[0] : selectedProjectsList;
      
      const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(
        JSON.stringify(exportData, null, 2)
      )}`;
      
      const downloadAnchor = document.createElement("a");
      downloadAnchor.setAttribute("href", jsonString);
      
      const filename = selectedProjectsList.length === 1 
         ? `${selectedProjectsList[0].name.toLowerCase().replace(/\s+/g, "_")}_progress.json`
         : `export_${selectedProjectsList.length}_proyek.json`;
         
      downloadAnchor.setAttribute("download", filename);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      toast.success(`Berhasil mengekspor ${selectedProjectsList.length} proyek terpilih!`);
    } catch (err) {
      console.error(err);
      toast.error("Gagal mengekspor proyek terpilih.");
    }
  };

  const handleBulkDelete = async () => {
    if (selectedProjectIds.length === 0) return;

    if (bulkDeleteStep === 0) {
      setBulkDeleteStep(1);
      toast.info("Konfirmasi Penghapusan", {
        description: `Apakah Anda yakin ingin menghapus ${selectedProjectIds.length} proyek terpilih? Klik sekali lagi untuk konfirmasi.`
      });
      return;
    }

    if (bulkDeleteStep === 1) {
      setBulkDeleteStep(2);
      toast.warning("Peringatan Penghapusan!", {
        description: `Seluruh (${selectedProjectIds.length}) proyek terpilih akan dihapus permanen!`
      });
      return;
    }

    setBulkDeleting(true);
    try {
      let deletedCount = 0;
      for (const id of selectedProjectIds) {
        await deleteDoc(doc(db, "projects", id));
        deletedCount++;
      }
      toast.success(`${deletedCount} proyek berhasil dihapus.`);
      setSelectedProjectIds([]);
      setBulkDeleteStep(0);
      fetchProjects();
    } catch (err) {
      console.error(err);
      toast.error("Gagal menghapus beberapa proyek terpilih.");
      setBulkDeleteStep(0);
    } finally {
      setBulkDeleting(false);
    }
  };

  const fetchProjects = React.useCallback(async () => {
    if (!user) return;
    try {
      const q = query(collection(db, "projects"));
      const querySnapshot = await getDocs(q);
      const data = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setProjects(data);

      if (data.length > 0) {
        const found = activeProjectId ? data.find((p: any) => p.id === activeProjectId) : null;
        if (found) {
          setActiveProject(found);
        } else {
          setActiveProjectId(data[0].id);
          setActiveProject(data[0]);
        }
      } else {
        setActiveProjectId(null);
        setActiveProject(null);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }, [user?.uid, activeProjectId, setActiveProjectId, setActiveProject]);

  React.useEffect(() => {
    fetchProjects();

    const checkAuth = () => {
      setIsDevActive(localStorage.getItem("alco_developer_mode_active") === "true");
      fetchProjects();
    };

    window.addEventListener("alco_developer_auth_changed", checkAuth);
    return () => {
      window.removeEventListener("alco_developer_auth_changed", checkAuth);
    };
  }, [fetchProjects]);

  const handleEditProjectName = async (projectId: string, currentName: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setActiveMenuProjectId(null);
    const newName = prompt("Masukkan nama proyek baru:", currentName);
    if (!newName || newName.trim() === "") return;
    try {
      const docRef = doc(db, "projects", projectId);
      await updateDoc(docRef, { name: newName.trim() });
      toast.success("Nama proyek berhasil diperbarui!");
      fetchProjects();
    } catch (error) {
      console.error(error);
      toast.error("Gagal mengganti nama proyek");
    }
  };

  const handleDeleteProject = async (projectId: string, projectName: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setActiveMenuProjectId(null);
    if (!confirm(`Apakah Anda yakin ingin menghapus proyek "${projectName}"?`)) return;
    try {
      await deleteDoc(doc(db, "projects", projectId));
      if (projectId === activeProjectId) {
        const remaining = projects.filter(p => p.id !== projectId);
        if (remaining.length > 0) {
          setActiveProjectId(remaining[0].id);
          setActiveProject(remaining[0]);
        } else {
          setActiveProjectId(null);
          setActiveProject(null);
        }
      }
      toast.success("Proyek berhasil dihapus.");
      fetchProjects();
    } catch (error) {
      console.error(error);
      toast.error("Gagal menghapus proyek");
    }
  };

  // Remix Wizard States
  const [remixingProject, setRemixingProject] = React.useState<any | null>(null);
  const [wizardStep, setWizardStep] = React.useState(1);
  const [wizardName, setWizardName] = React.useState("");
  const [wizardApiKey, setWizardApiKey] = React.useState("");
  const [hasExistingKey, setHasExistingKey] = React.useState(false);

  const openRemixWizard = async (project: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setActiveMenuProjectId(null);
    setRemixingProject(project);
    setWizardStep(1);
    setWizardName(`${project.name} (Salinan)`);
    setWizardApiKey("");
    setHasExistingKey(false);

    try {
      const configRes = await getUserConfig();
      if (configRes && configRes.hasApiKey) {
        setHasExistingKey(true);
        setWizardApiKey("••••••••••••••••••••••••••••••••");
      }
    } catch (err) {
      console.warn("Gagal memeriksa konfigurasi:", err);
    }
  };

  const executeRemixWorkflow = async () => {
    if (!remixingProject || !user) return;
    setCreating(true);
    try {
      if (wizardApiKey && wizardApiKey !== "••••••••••••••••••••••••••••••••") {
        await saveUserConfig({ geminiApiKey: wizardApiKey, isDemoMode: false });
      }

      const cloned = JSON.parse(JSON.stringify(remixingProject));
      cloned.name = wizardName || `${remixingProject.name} (Salinan)`;
      cloned.userId = user.uid;
      cloned.createdAt = new Date().toISOString();
      cloned.updatedAt = new Date().toISOString();
      delete cloned.id;

      await addDoc(collection(db, "projects"), cloned);
      toast.success("Proyek berhasil diduplikasi!");
      setRemixingProject(null);
      fetchProjects();
    } catch (error) {
      console.error(error);
      toast.error("Gagal menduplikat proyek");
    } finally {
      setCreating(false);
    }
  };

  const handleCreateProject = async () => {
    if (!user) return;
    setCreating(true);
    try {
      const name = `Proyek ${projects.length + 1}`;
      const docRef = await addDoc(collection(db, "projects"), {
        userId: user.uid,
        name: name,
        currentStep: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActiveProjectId(docRef.id);
      toast.success("Proyek Baru Berhasil Dibuat");
      navigate(`/wizard/${docRef.id}`);
    } catch (error) {
      console.error(error);
      toast.error("Gagal membuat proyek baru");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Hidden File Input for JSON Import */}
      <input 
        type="file" 
        ref={fileInputRef} 
        className="hidden" 
        accept=".json" 
        onChange={handleImportProjectFile} 
      />
      <Dialog open={pendingImport !== null} onOpenChange={open => {
        if (!open && !restoring) setPendingImport(null);
      }}>
        <DialogContent showCloseButton={false}>
          <DialogTitle>Pulihkan proyek</DialogTitle>
          <DialogDescription>Impor {pendingImport?.length} proyek sebagai salinan baru. Data aktif akan dicadangkan sebelum perubahan.</DialogDescription>
          <ul className="max-h-40 list-disc overflow-auto pl-5">
            {pendingImport?.map((project, index) => <li key={index}>{project.name}</li>)}
          </ul>
          <DialogFooter>
            <Button variant="outline" disabled={restoring} onClick={() => setPendingImport(null)}>Batal</Button>
            <Button disabled={restoring} onClick={confirmImport}>{restoring ? "Memulihkan…" : "Pulihkan"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <input type="file" accept=".json,application/json" ref={completionFileRef} className="hidden" onChange={importCompletion} />
      <Dialog open={!!productionReport} onOpenChange={open => { if (!open && !savingCompletion) setProductionReport(null); }}>
        <DialogContent className="max-h-[85vh] overflow-auto">
          <DialogTitle>Review Production Report APF</DialogTitle>
          <DialogDescription>Tinjau kesiapan, cakupan, dan konflik sebelum menyimpan ke proyek ACS.</DialogDescription>
          {productionReport && <>
            <p>Paket: {productionReport.envelope.payload.offerSnapshot.packages
              .filter(pkg => productionReport.envelope.payload.selectedPackageIds.includes(pkg.packageId)).map(pkg => pkg.title).join(", ")}</p>
            {missingReportTarget && <label>Proyek asal tidak ditemukan. Pilih proyek dengan binding yang sama.
              <select value={completionTarget} disabled={savingCompletion} onChange={event => {
                setReviewedReport(false);
                void selectCompletionTarget(event.target.value);
              }}>
                <option value="">Pilih proyek</option>
                {projects.filter(p => p.ecosystemProjectId === productionReport.envelope.payload.ecosystemProjectId)
                  .map(p => <option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}
              </select>
            </label>}
            <ul>{productionReport.envelope.payload.results.map(result => {
              const item = productionReport.envelope.payload.offerSnapshot.items.find(i => i.itemId === result.itemId);
              return <li key={result.itemId}>{item?.title} · {result.status} · {result.fulfillment}
                {result.product ? " · " + result.product.title : ""}
                {result.externalNote ? " · " + result.externalNote : ""}
                {(result.scope || result.productSummary) ? " · " + [result.scope, result.productSummary].filter(Boolean).join(" · ") : ""}
                {result.status === "ready" && result.fulfillment !== "external" && (!result.scope || !result.productSummary)
                  ? " · Ringkasan atau cakupan belum lengkap. Periksa manual." : ""}
              </li>;
            })}</ul>
            {completionProject && reportConflicts(completionProject, productionReport).map(conflict =>
              <p key={conflict.field}>{conflict.field}: ACS {conflict.current || "kosong"} · Snapshot {conflict.original || "kosong"}</p>)}
            <label><input type="checkbox" checked={reviewedReport} disabled={savingCompletion} onChange={e => setReviewedReport(e.target.checked)} />
              {" "}Saya sudah memeriksa kesiapan dan cakupan untuk paket terpilih.</label>
          </>}
          <DialogFooter>
            <Button variant="outline" disabled={savingCompletion} onClick={() => setProductionReport(null)}>Batal</Button>
            <Button disabled={!completionProject || !reviewedReport || savingCompletion || loadingCompletionTarget}
              onClick={() => void confirmProductionReport()}>{savingCompletion ? "Memverifikasi…" : "Konfirmasi dan simpan"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={completionPreview !== null} onOpenChange={open => {
        if (!open && !savingCompletion) { completionLookup.current++; setCompletion(null); setLegacyCompletion(null); }
      }}>
        <DialogContent showCloseButton={false}>
          <DialogTitle>Review Hasil Product Forge</DialogTitle>
          <DialogDescription>{completionPreview?.product.title} · {completionPreview?.product.type} · {completionPreview?.product.id}</DialogDescription>
          {!completion && legacyCompletion && <div className="space-y-2 text-sm">
            <p>Proyek ACS asal: {legacyCompletion.targetProjectId}</p>
            <p>Konten: {legacyCompletion.readiness.content ? "Ada" : "Belum tersedia"} · Cover: {legacyCompletion.readiness.cover ? "Ada" : "Belum tersedia"} · Audio: {legacyCompletion.readiness.audioPreview ? "Ada" : "Belum tersedia"} · Marketing kit: {legacyCompletion.readiness.marketingKit ? "Ada" : "Belum tersedia"}</p>
            <p>Tautan lama hanya menyediakan pratinjau. Impor file hasil dari Product Forge untuk meninjau dan menyimpan hasil ke proyek.</p>
          </div>}
          {completion && <div className="space-y-2 text-sm">
            <p>Proyek ACS asal: {completion.targetProjectId || "Tidak disertakan"}</p>
            <p>Proyek Product Forge: {completion.sourceProjectId}</p>
            <p>Konten: {completion.readiness.content ? "Ada" : "Belum tersedia"} · Cover: {completion.readiness.cover ? "Ada" : "Belum tersedia"} · Audio: {completion.readiness.audioPreview ? "Ada" : "Belum tersedia"} · Marketing kit: {completion.readiness.marketingKit ? "Ada" : "Belum tersedia"}</p>
            {loadingCompletionTarget && <p>Memeriksa proyek ACS...</p>}
            {!loadingCompletionTarget && completionTarget === completion.targetProjectId && !completionProject &&
              <p role="alert">Proyek sumber tidak ditemukan. Pilih proyek tujuan secara eksplisit.</p>}
            <label className="block">Proyek tujuan
              <select disabled={savingCompletion} className="ml-2 rounded border bg-background p-1"
                value={completionTarget} onChange={event => void selectCompletionTarget(event.target.value)}>
                <option value="">Pilih proyek</option>
                {completionTarget && !projects.some(project => project.id === completionTarget) &&
                  <option value={completionTarget}>{completionTarget}</option>}
                {projects.map(project => <option key={project.id} value={project.id}>{project.name} ({project.id})</option>)}
              </select>
            </label>
            {completionProject && compareForgeOffer(completionProject, completion).map(conflict =>
              <p key={conflict.field}>{conflict.field}: ACS {conflict.current || "kosong"} · APF {conflict.proposed}</p>)}
            <label className="flex items-center gap-2"><input type="checkbox" checked={confirmProductFinished}
              disabled={savingCompletion} onChange={event => setConfirmProductFinished(event.target.checked)} />
              Saya mengonfirmasi produk ini sudah selesai.</label>
            <p>Hasil disimpan di proyek tujuan. Strategi dan kampanye aktif tetap tersedia.</p>
          </div>}
          <DialogFooter>
            <Button variant="outline" disabled={savingCompletion} onClick={() => {
              completionLookup.current++; setCompletion(null); setLegacyCompletion(null);
            }}>{completion ? "Batal" : "Tutup"}</Button>
            {completion ? <Button disabled={!completionProject || loadingCompletionTarget || savingCompletion}
              onClick={confirmCompletion}>{savingCompletion ? "Memverifikasi..." : "Simpan dan buka Ads"}</Button> :
              <Button onClick={() => completionFileRef.current?.click()}>Impor Hasil APF</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Main Header with Primary CTA */}
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-border/50 pb-5">
        <div className="space-y-1 text-left">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-primary/10 border border-primary/20 rounded-full">
            <Sparkles className="w-3 h-3 text-primary" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-primary">Asisten Strategi & Iklan</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-black tracking-tight text-foreground leading-tight">
            Dashboard Proyek
          </h1>
          <p className="text-muted-foreground text-xs sm:text-sm font-medium">
            Kelola strategi produk digital dan produksi iklan Meta Ads Anda dengan terstruktur.
          </p>
        </div>

        {/* Primary CTA + Secondary Import */}
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
          <Button variant="outline" onClick={() => completionFileRef.current?.click()}>Impor Hasil APF</Button>
          <BusinessBackupDialog projects={projects} onExportProject={writeProjectBackup} onImportProject={previewProjectImport} />
          <Button 
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            title="Impor proyek dari file backup .JSON"
            className="h-10 px-3.5 bg-card hover:bg-secondary border-border/80 text-foreground rounded-xl font-bold flex items-center gap-1.5 text-xs cursor-pointer transition-all"
          >
            <FolderInput className="w-4 h-4 text-muted-foreground" />
            <span className="hidden md:inline">Impor Proyek</span>
          </Button>

          <Button 
            disabled={creating}
            onClick={handleCreateProject}
            id="btn-create-new-project-main"
            className="h-10 px-5 bg-primary text-white hover:bg-primary/95 rounded-xl font-black shadow-md shadow-primary/25 flex items-center gap-2 text-xs sm:text-sm cursor-pointer transition-all active:scale-98"
          >
            {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4 stroke-[3]" />}
            <span>Buat Proyek Baru</span>
          </Button>
        </div>
      </header>

      {/* Collapsible Beginner Guide ("Butuh panduan?") */}
      <div className="bg-card/70 border border-border/80 rounded-2xl p-4 sm:p-5 text-left transition-all duration-300 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
              <HelpCircle className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs sm:text-sm font-heading font-black text-foreground">
                Panduan Cepat Pemula
              </h2>
              <p className="text-[11px] text-muted-foreground font-medium">
                Buka jika Anda belum yakin harus lanjut ke bagian mana.
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const nextVal = !isOnboardingCollapsed;
              setIsOnboardingCollapsed(nextVal);
              localStorage.setItem("isOnboardingCollapsed", String(nextVal));
            }}
            className="h-8 px-3 rounded-xl border border-border/70 hover:bg-secondary text-foreground text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <span>{isOnboardingCollapsed ? "Butuh panduan?" : "Tutup panduan"}</span>
            {isOnboardingCollapsed ? (
              <ChevronDown className="w-3.5 h-3.5 text-primary" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-primary" />
            )}
          </Button>
        </div>

        {/* Expanded Guide Content */}
        <AnimatePresence>
          {!isOnboardingCollapsed && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="pt-4 overflow-hidden"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 border-t border-border/50">
                {/* Step 1 */}
                <div className="p-3.5 bg-secondary/30 border border-border/60 rounded-xl space-y-1.5 text-left">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-lg bg-blue-500/10 text-blue-600 font-black text-[11px] flex items-center justify-center border border-blue-500/20 shrink-0">
                      1
                    </span>
                    <h3 className="text-xs font-bold text-foreground">Riset & Validasi Pasar</h3>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Tentukan niche spesifik, bedah masalah calon pembeli, dan uji potensi pasar.
                  </p>
                </div>

                {/* Step 2 */}
                <div className="p-3.5 bg-secondary/30 border border-border/60 rounded-xl space-y-1.5 text-left">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-lg bg-pink-500/10 text-pink-600 font-black text-[11px] flex items-center justify-center border border-pink-500/20 shrink-0">
                      2
                    </span>
                    <h3 className="text-xs font-bold text-foreground">Pondasi Brand & Penawaran</h3>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Susun positioning produk, paket penawaran (offers), serta brand voice yang meyakinkan.
                  </p>
                </div>

                {/* Step 3 */}
                <div className="p-3.5 bg-secondary/30 border border-border/60 rounded-xl space-y-1.5 text-left">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-lg bg-emerald-500/10 text-emerald-600 font-black text-[11px] flex items-center justify-center border border-emerald-500/20 shrink-0">
                      3
                    </span>
                    <h3 className="text-xs font-bold text-foreground">Produksi Iklan Meta Ads</h3>
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Generate naskah copywriting, video ads dengan karakter, format carousel, dan materi visual iklan.
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Catalog Title & Bulk Action Bar */}
      <div className="space-y-4 pt-1">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="text-left">
            <h2 className="text-lg font-heading font-black tracking-tight text-foreground">
              Daftar Proyek Anda
            </h2>
            <p className="text-xs text-muted-foreground font-medium">
              Lanjutkan progres atau buka materi iklan proyek yang sudah selesai.
            </p>
          </div>

          {/* Bulk Action Bar (When items selected) */}
          <AnimatePresence>
            {selectedProjectIds.length > 0 && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -6 }}
                className="flex items-center gap-2 bg-primary/10 border border-primary/20 px-3.5 py-1.5 rounded-xl shadow-md shrink-0 w-full sm:w-auto justify-between sm:justify-start"
              >
                <div className="flex items-center gap-1.5 text-left">
                  <span className="w-2 h-2 bg-primary rounded-full animate-pulse" />
                  <span className="text-[11px] font-black uppercase tracking-wider text-primary">
                    {selectedProjectIds.length} Proyek Dipilih
                  </span>
                </div>

                <div className="h-4 w-px bg-primary/20 mx-1 hidden sm:block" />

                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleExportSelectedProjects}
                    className="h-7 px-2.5 rounded-lg border-primary/30 text-[10px] font-black uppercase tracking-wider text-primary hover:bg-primary/15 flex items-center gap-1 cursor-pointer transition-all"
                  >
                    <FileDown className="w-3 h-3" />
                    Ekspor
                  </Button>

                  {/* Bulk Delete Confirm */}
                  {bulkDeleteStep === 0 ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleBulkDelete}
                      className="h-7 px-2.5 rounded-lg border-rose-500/25 text-[10px] font-black uppercase tracking-wider text-rose-600 hover:bg-rose-500/10 flex items-center gap-1 cursor-pointer transition-all"
                    >
                      <Trash2 className="w-3 h-3" />
                      Hapus
                    </Button>
                  ) : (
                    <div className="flex items-center gap-1.5 bg-rose-500/10 border border-rose-500/25 px-1 py-0.5 rounded-lg">
                      <button
                        onClick={handleBulkDelete}
                        disabled={bulkDeleting}
                        className={cn(
                          "h-6 px-2 rounded text-[9px] font-black uppercase tracking-wider text-white transition-all cursor-pointer flex items-center justify-center gap-1 shadow-sm",
                          bulkDeleteStep === 1 ? "bg-amber-600 hover:bg-amber-500" : "bg-red-600 hover:bg-red-500 animate-pulse"
                        )}
                      >
                        {bulkDeleting ? (
                          <Loader2 className="w-2.5 h-2.5 animate-spin" />
                        ) : bulkDeleteStep === 1 ? (
                          <span>Yakin Hapus?</span>
                        ) : (
                          <span>Benar-benar Yakin?</span>
                        )}
                      </button>
                      <button
                        onClick={() => setBulkDeleteStep(0)}
                        className="w-5 h-5 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <button
                    onClick={() => setSelectedProjectIds([])}
                    className="text-[10px] font-bold text-muted-foreground hover:text-foreground px-1.5 cursor-pointer transition-colors"
                  >
                    Batal
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Project Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 pb-10">
          {loading ? (
            [1, 2, 3].map((i) => (
              <div key={i} className="h-64 bg-secondary/30 rounded-2xl animate-pulse border border-border/50" />
            ))
          ) : projects.length > 0 ? (
            projects.map((project, idx) => {
              const progressInfo = getProjectProgressInfo(project);
              const isMenuOpen = activeMenuProjectId === project.id;

              return (
                <motion.div
                  key={project.id}
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: idx * 0.04 }}
                  className="relative group"
                >
                  <Card className={cn(
                    "bg-card border-border/90 shadow-sm hover:shadow-md transition-all duration-200 rounded-2xl overflow-visible text-left flex flex-col justify-between h-full relative",
                    selectedProjectIds.includes(project.id) 
                      ? "ring-2 ring-primary/40 bg-primary/[0.02]" 
                      : "hover:border-primary/40"
                  )}>
                    {/* Card Header: Checkbox + Name + Menu ⋯ */}
                    <CardHeader className="p-5 pb-3 space-y-3">
                      <div className="flex items-start justify-between gap-3 w-full min-w-0">
                        <div className="flex items-start gap-2.5 flex-1 min-w-0 overflow-hidden">
                          {/* Multi-select checkbox */}
                          <div 
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleProjectSelection(project.id);
                            }}
                            className={cn(
                              "w-4 h-4 rounded border flex items-center justify-center transition-all cursor-pointer shrink-0 mt-0.5",
                              selectedProjectIds.includes(project.id) 
                                ? "bg-primary border-primary text-white scale-105 shadow-sm" 
                                : "border-muted-foreground/40 hover:border-primary bg-background"
                            )}
                          >
                            {selectedProjectIds.includes(project.id) && (
                              <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </div>

                          <div className="flex-1 min-w-0 max-w-full overflow-hidden">
                            <h3 
                              onClick={() => navigate(progressInfo.primaryButtonRoute)}
                              className="font-heading font-black text-base text-foreground cursor-pointer hover:text-primary transition-colors leading-snug"
                              title={project.name}
                              style={{
                                display: "-webkit-box",
                                WebkitBoxOrient: "vertical",
                                WebkitLineClamp: 2,
                                overflow: "hidden",
                                overflowWrap: "anywhere",
                                wordBreak: "break-word",
                                maxWidth: "100%",
                              }}
                            >
                              {project.name}
                            </h3>
                            <p className="text-[11px] text-muted-foreground font-medium truncate mt-0.5">
                              {project.nicheData?.selectedOption?.name || "Strategi Produk Digital"}
                            </p>
                          </div>
                        </div>

                        {/* Top Right: Progress badge & Menu ⋯ */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className={cn(
                            "px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border",
                            progressInfo.completionPercentage >= 100
                              ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                              : progressInfo.completionPercentage > 0
                              ? "bg-primary/10 text-primary border-primary/20"
                              : "bg-secondary text-muted-foreground border-border"
                          )}>
                            {progressInfo.completionPercentage}%
                          </span>

                          {/* Action Menu (⋯) Dropdown Container */}
                          <div className="relative project-actions-menu">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveMenuProjectId(isMenuOpen ? null : project.id);
                              }}
                              className="w-8 h-8 rounded-xl bg-secondary/60 hover:bg-secondary text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
                              title="Tindakan lainnya"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>

                            {/* Dropdown Menu Popup */}
                            {isMenuOpen && (
                              <div 
                                className="absolute right-0 top-9 z-50 w-56 bg-card border border-border rounded-2xl shadow-2xl p-1.5 space-y-0.5 animate-in fade-in zoom-in-95 duration-150 text-left"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => handleDownloadBlueprint(project, e)}
                                  className="w-full px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary rounded-xl flex items-center gap-2.5 transition-colors cursor-pointer"
                                >
                                  <FileDown className="w-3.5 h-3.5 text-emerald-500" />
                                  <span>Unduh Blueprint Ekosistem (.JSON)</span>
                                </button>
                                <ForgeProductionAction project={project} />
                                {hasProjectOutput() && <button type="button"
                                  className="w-full rounded-xl px-3 py-2 text-left text-xs font-semibold hover:bg-secondary"
                                  onClick={async () => {
                                    setActiveMenuProjectId(null);
                                    try { toast.success((await openProjectOutput(project.id)).location); }
                                    catch (error) { toast.error(error instanceof Error ? error.message : "Folder proyek gagal dibuka."); }
                                  }}>Buka Folder Proyek</button>}

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActiveMenuProjectId(null);
                                    const blocked = downloadMetaAdsCampaignPack(project);
                                    if (blocked) { toast.error(blocked); return; }
                                    toast.success("Campaign Pack (.JSON) berhasil diunduh untuk Meta Ads!");
                                  }}
                                  className="w-full px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary rounded-xl flex items-center gap-2.5 transition-colors cursor-pointer"
                                >
                                  <Layers className="w-3.5 h-3.5 text-blue-500" />
                                  <span>Export Campaign Pack</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => handleExportProject(project, e)}
                                  className="w-full px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary rounded-xl flex items-center gap-2.5 transition-colors cursor-pointer"
                                >
                                  <Archive className="w-3.5 h-3.5 text-amber-500" />
                                  <span>Backup Proyek (.json)</span>
                                </button>

                                <div className="h-px bg-border/60 my-1" />

                                <button
                                  type="button"
                                  onClick={(e) => handleEditProjectName(project.id, project.name, e)}
                                  className="w-full px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary rounded-xl flex items-center gap-2.5 transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5 text-muted-foreground" />
                                  <span>Ganti Nama Proyek</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => openRemixWizard(project, e)}
                                  className="w-full px-3 py-2 text-xs font-semibold text-foreground hover:bg-secondary rounded-xl flex items-center gap-2.5 transition-colors cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5 text-indigo-500" />
                                  <span>Duplikasi (Remix)</span>
                                </button>

                                <div className="h-px bg-border/60 my-1" />

                                <button
                                  type="button"
                                  onClick={(e) => handleDeleteProject(project.id, project.name, e)}
                                  className="w-full px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-500/10 rounded-xl flex items-center gap-2.5 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                  <span>Hapus Proyek</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Progress Bar Line */}
                      <div className="space-y-1">
                        <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                          <div 
                            className="h-full bg-primary transition-all duration-300 rounded-full" 
                            style={{ width: `${progressInfo.completionPercentage}%` }}
                          />
                        </div>
                      </div>
                    </CardHeader>

                    {/* Card Content & Action Buttons */}
                    <CardContent className="p-5 pt-0 space-y-4">
                      {/* Step Indicator Badges (Strategy, Brand, Ads) */}
                      <div className="grid grid-cols-3 gap-1.5 p-2 bg-secondary/30 rounded-xl border border-border/50 text-[10px]">
                        <div className="space-y-0.5 text-center">
                          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Riset</span>
                          <span className={cn("font-bold text-[10px]", progressInfo.stratMilestones >= 8 ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground")}>
                            {progressInfo.stratMilestones}/8 {progressInfo.stratMilestones >= 8 && "✓"}
                          </span>
                        </div>

                        <div className="space-y-0.5 text-center border-x border-border/50">
                          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Brand</span>
                          <span className={cn("font-bold text-[10px]", progressInfo.isBrandDone ? "text-pink-600 dark:text-pink-400" : "text-muted-foreground")}>
                            {progressInfo.isBrandDone ? "Siap ✓" : "Draf"}
                          </span>
                        </div>

                        <div className="space-y-0.5 text-center">
                          <span className="text-[9px] font-bold text-muted-foreground uppercase tracking-wider block">Konten Iklan</span>
                          <span className={cn("font-bold text-[10px]", progressInfo.hasAdsAssets ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
                            {progressInfo.hasAdsAssets ? "Siap" : "Belum"}
                          </span>
                        </div>
                      </div>

                      {/* Action Area: Single Progress Button + Dedicated Ads Shortcut */}
                      <div className="space-y-2 pt-1 border-t border-border/50">
                        {/* 1. Single Primary Action Button according to progress */}
                        <Button
                          onClick={() => navigate(progressInfo.primaryButtonRoute)}
                          className={cn(
                            "w-full h-10 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-all active:scale-98",
                            progressInfo.hasAdsAssets
                              ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-500/20"
                              : progressInfo.isNew
                              ? "bg-primary hover:bg-primary/95 text-white shadow-primary/20"
                              : "bg-primary hover:bg-primary/95 text-white shadow-primary/20"
                          )}
                        >
                          {progressInfo.hasAdsAssets ? (
                            <>
                              <Sparkles className="w-4 h-4" />
                              <span>{progressInfo.primaryButtonText}</span>
                            </>
                          ) : progressInfo.isNew ? (
                            <>
                              <Play className="w-3.5 h-3.5 fill-white" />
                              <span>{progressInfo.primaryButtonText}</span>
                            </>
                          ) : (
                            <>
                              <ArrowRight className="w-4 h-4" />
                              <span>{progressInfo.primaryButtonText}</span>
                            </>
                          )}
                        </Button>

                        {/* 2. Dedicated Shortcut "Ads" Button */}
                        <div className="flex items-center gap-1.5">
                          {progressInfo.isAdsReady ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => navigate(`/wizard/${project.id}?mode=ads`)}
                              className="w-full h-8 text-[11px] font-extrabold uppercase tracking-wider rounded-xl border-emerald-500/30 text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                              title={progressInfo.hasAdsAssets ? "Buka kembali & buat ulang aset iklan (Regenerate Ads)" : "Langsung buka Step 10 Generator Iklan Meta"}
                            >
                              <Zap className="w-3.5 h-3.5 text-emerald-600 fill-emerald-500/20 shrink-0" />
                              <span className="hidden md:inline">{progressInfo.hasAdsAssets ? "Generate Ulang Iklan" : "Buat Konten Iklan"}</span>
                              <span className="md:hidden">{progressInfo.hasAdsAssets ? "Buat Ulang Iklan" : "Buka Generator Iklan"}</span>
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled
                              title="Selesaikan strategi dulu untuk membuka generator iklan"
                              className="w-full h-8 text-[11px] font-bold uppercase tracking-wider rounded-xl border-border/50 text-muted-foreground/60 bg-secondary/40 cursor-not-allowed flex items-center justify-center gap-1.5"
                            >
                              <Zap className="w-3.5 h-3.5 text-muted-foreground/40 shrink-0" />
                              <span className="hidden md:inline">Selesaikan Strategi Dulu</span>
                              <span className="md:hidden">Strategi Belum Siap</span>
                            </Button>
                          )}
                        </div>

                        {/* 3. Secondary Action: Lanjutkan ke Content Engine (Hanya jika Strategi & Brand Selesai) */}
                        {progressInfo.isStrategyDone && progressInfo.isBrandDone && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openContentEngineModal(project, e);
                            }}
                            className="w-full py-1.5 px-3 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-secondary rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer border border-border/50"
                          >
                            <ArrowUpRight className="w-3.5 h-3.5 text-primary shrink-0" />
                            <span>Lanjutkan ke Content Engine</span>
                          </button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })
          ) : (
            /* Clean Empty State */
            <div className="col-span-full py-16 px-4 text-center space-y-4 bg-card/50 border border-dashed border-border rounded-3xl">
              <div className="w-16 h-16 bg-primary/10 text-primary rounded-2xl flex items-center justify-center mx-auto mb-2 border border-primary/20">
                <FolderPlus className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-heading font-black text-foreground">Belum Ada Proyek</h3>
                <p className="text-muted-foreground text-xs font-medium max-w-sm mx-auto">
                  Mulai buat strategi produk digital dan materi iklan Meta Ads pertama Anda sekarang.
                </p>
              </div>
              <Button 
                onClick={handleCreateProject} 
                className="h-10 px-6 rounded-xl bg-primary text-white font-bold text-xs uppercase tracking-wider shadow-md shadow-primary/25 cursor-pointer"
              >
                <Plus className="w-4 h-4 mr-1.5 stroke-[3]" />
                Buat Proyek Baru
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <footer className="pt-8 border-t border-border/40 text-center pb-8">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">{config.footerText}</p>
        <p className="text-[9px] text-muted-foreground/50 mt-0.5">{config.companyName} &copy; {new Date().getFullYear()}</p>
      </footer>

      {/* Content Engine Modal (Contextual Project Handoff via Blueprint) */}
      {contentEngineModalProject && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className="w-full max-w-md bg-card border border-border rounded-3xl shadow-2xl p-6 space-y-4 text-left relative"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                  <Zap className="w-5 h-5 fill-primary/15" />
                </div>
                <div>
                  <h3 className="text-base font-heading font-black text-foreground">
                    ALCO Content Engine
                  </h3>
                  <p className="text-xs text-muted-foreground font-medium truncate max-w-[220px]">
                    {contentEngineModalProject.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setContentEngineModalProject(null)}
                className="w-8 h-8 rounded-xl bg-secondary hover:bg-secondary/80 text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-foreground font-medium leading-relaxed">
              Strategi project ini sudah siap digunakan untuk produksi konten.
            </p>

            <div className="space-y-2.5 pt-1">
              <Button
                onClick={(e) => {
                  handleDownloadContentEngineBlueprint(contentEngineModalProject, e);
                  setContentEngineModalProject(null);
                }}
                className="w-full h-10 bg-primary hover:bg-primary/95 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer shadow-sm shadow-primary/20"
              >
                <FileDown className="w-4 h-4 shrink-0" />
                <span>Unduh Blueprint Content Engine (.JSON)</span>
              </Button>

              <p className="text-[11px] text-muted-foreground text-center leading-relaxed px-1">
                Impor file Blueprint ini melalui ALCO Content Engine. Aplikasi Content Engine dikelola melalui ALCO Hub.
              </p>
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setContentEngineModalProject(null)}
                className="rounded-xl text-xs font-bold cursor-pointer"
              >
                Tutup
              </Button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Duplicate / Remix Modal */}
      {remixingProject && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[100] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-card border border-border w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-4 text-left relative">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] font-bold uppercase text-primary tracking-wider bg-primary/10 px-2.5 py-0.5 rounded-full border border-primary/20">
                  Duplikasi Proyek
                </span>
                <h3 className="text-lg font-heading font-black text-foreground mt-2">
                  Salin Data Proyek
                </h3>
              </div>
              <button 
                onClick={() => setRemixingProject(null)}
                className="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-secondary transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 pt-1">
              <label className="text-[11px] font-bold text-foreground">Nama Proyek Hasil Salinan</label>
              <input 
                type="text" 
                value={wizardName}
                onChange={(e) => setWizardName(e.target.value)}
                className="w-full bg-secondary border border-border rounded-xl px-3.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all text-foreground"
                placeholder="Masukkan nama salinan proyek..."
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button 
                variant="outline" 
                onClick={() => setRemixingProject(null)}
                className="rounded-xl h-9 px-4 text-xs font-bold border-border cursor-pointer"
              >
                Batal
              </Button>
              <Button 
                onClick={executeRemixWorkflow}
                disabled={creating || !wizardName.trim()}
                className="rounded-xl h-9 px-5 bg-primary text-white hover:bg-primary/95 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Duplikat Sekarang</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
