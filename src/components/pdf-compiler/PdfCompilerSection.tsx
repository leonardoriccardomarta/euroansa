"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Download,
  Eye,
  FileBadge,
  FileCheck,
  FileText,
  FolderCheck,
  FolderOpen,
  Grid,
  Home,
  ImagePlus,
  Landmark,
  Loader2,
  Move,
  PenTool,
  Phone,
  Plus,
  RefreshCw,
  RotateCw,
  Save,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Trash2,
  Upload,
  User,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  analyzePdfForCompilationAction,
  deletePracticeSignatureAction,
  getClientFoldersForCompilerAction,
  getPracticeDossierAction,
  getPracticePdfTemplatesAction,
  getPracticeSavedSignaturesAction,
  loadPracticeDocumentPdfAction,
  renderCompiledPdfAction,
  saveCompiledPdfToPracticeAction,
  savePracticeSignatureAction,
  type ClientFolderSummary,
  type CompileSubjectMode,
  type DetectedPdfField,
  type DetectedSignatureSlot,
  type PracticeExistingPdfItem,
  type SignatureRole,
} from "@/actions/pdf-compiler";
import { InteractivePdfCanvasEditor } from "@/components/pdf-compiler/InteractivePdfCanvasEditor";
import {
  rasterizePdfToPages,
  recompressPageJpegForAi,
  snapAllFieldsWithRasterizedPages,
  type RasterizedPdfPage,
} from "@/lib/pdf/browser-pdf-rasterizer";
import type { PracticeMasterDossier } from "@/lib/pdf/dossier-aggregator";
import { resolveFieldEffectiveFontPt } from "@/lib/pdf/pdf-compiler-engine";
import {
  processSignaturePhotoToPng,
  type SignatureInkMode,
} from "@/lib/pdf/signature-cleaner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type FieldFilterTab =
  | "ALL"
  | "MANUAL_REVIEW"
  | "CHECKBOXES"
  | "Richiedente"
  | "Cointestatario"
  | "Garante & Terzi"
  | "IMMOBILE_MUTUO";

interface SignaturePhotoState {
  rawFile: File | null;
  cleanedPngBase64: string;
  previewDataUrl: string;
  sensitivity: number;
  contrast: number;
  inkMode: SignatureInkMode;
  rotationDeg: 0 | 90 | 180 | 270;
  isProcessing: boolean;
  savedInDb: boolean;
}

function createInitialSignatureState(): SignaturePhotoState {
  return {
    rawFile: null,
    cleanedPngBase64: "",
    previewDataUrl: "",
    sensitivity: 55,
    contrast: 68,
    inkMode: "original",
    rotationDeg: 0,
    isProcessing: false,
    savedInDb: false,
  };
}

function base64PngToFile(pngBase64: string, fileName: string): File | null {
  try {
    const clean = pngBase64.trim().replace(/^data:image\/png;base64,/, "");
    const byteChars = atob(clean);
    const byteArray = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteArray[i] = byteChars.charCodeAt(i);
    }
    return new File([byteArray], fileName, { type: "image/png" });
  } catch {
    return null;
  }
}

function sanitizeFileSegment(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
}

function buildCompiledOutputNames(params: {
  pdfFileName: string;
  compileSubject: CompileSubjectMode;
  dossier: PracticeMasterDossier | null;
  selectedClient?: ClientFolderSummary;
}): { outName: string; customLabel: string } {
  const cleanBase = params.pdfFileName
    ? params.pdfFileName
        .replace(/\.pdf$/i, "")
        .replace(/_compilat[oa]$/i, "")
        .trim() || "Modulo"
    : "Modulo";

  if (params.compileSubject === "both") {
    const outName = cleanBase.toLowerCase().includes("compilat")
      ? `${cleanBase}.pdf`
      : `${cleanBase}_Compilato.pdf`;
    return {
      outName,
      customLabel: `${cleanBase} (Compilato)`,
    };
  }

  const appLast = sanitizeFileSegment(
    params.dossier?.applicant.lastName || "",
  );
  const appFirst = sanitizeFileSegment(
    params.dossier?.applicant.firstName || "",
  );
  const coLast = sanitizeFileSegment(
    params.dossier?.coApplicant?.lastName || "",
  );
  const coFirst = sanitizeFileSegment(
    params.dossier?.coApplicant?.firstName || "",
  );
  const sameSurname = Boolean(appLast && coLast && appLast === coLast);

  if (params.compileSubject === "applicant") {
    const fullLabel =
      params.dossier?.applicant.fullName ||
      params.selectedClient?.clientName ||
      "1° Richiedente";
    const tag =
      sameSurname && appFirst
        ? `${appLast}_${appFirst}`
        : appLast || sanitizeFileSegment(fullLabel) || "RICHIEDENTE_1";
    return {
      outName: `${cleanBase}_${tag}_Compilato.pdf`,
      customLabel: `${cleanBase} (${fullLabel})`,
    };
  }

  const coFullLabel =
    params.dossier?.coApplicant?.fullName ||
    params.selectedClient?.coApplicantName ||
    "Cointestatario";
  const coTag =
    sameSurname && coFirst
      ? `${coLast}_${coFirst}`
      : coLast || sanitizeFileSegment(coFullLabel) || "COINTESTATARIO";
  return {
    outName: `${cleanBase}_${coTag}_Compilato.pdf`,
    customLabel: `${cleanBase} (${coFullLabel})`,
  };
}

function base64ToPdfBlob(b64: string): Blob {
  const byteChars = atob(b64);
  const byteArray = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteArray[i] = byteChars.charCodeAt(i);
  }
  return new Blob([byteArray], { type: "application/pdf" });
}

function base64ToPdfBlobUrl(b64: string): string {
  return URL.createObjectURL(base64ToPdfBlob(b64));
}

function isCheckboxChecked(f: DetectedPdfField): boolean {
  const v = (f.value ?? "").trim().toLowerCase();
  return (
    v === "true" ||
    v === "1" ||
    v === "si" ||
    v === "sì" ||
    v === "x" ||
    v === "yes"
  );
}

function isFieldFilled(f: DetectedPdfField): boolean {
  if (f.enabled === false) return false;
  if (f.kind === "checkbox") {
    return isCheckboxChecked(f);
  }
  return (f.value ?? "").trim().length > 0;
}

export function PdfCompilerSection({
  initialApplicationId,
  initialClients = [],
  initialDossier = null,
  defaultOfficeFolder = "MODULI STUDIO",
  signaturesEnabled = false,
}: {
  initialApplicationId?: string;
  initialClients?: ClientFolderSummary[];
  initialDossier?: PracticeMasterDossier | null;
  defaultOfficeFolder?: string;
  /** Foto firma scontornata: solo Euroansa Inzago */
  signaturesEnabled?: boolean;
}) {
  const defaultSelectedId =
    (initialApplicationId &&
      initialClients.find((c) => c.id === initialApplicationId)?.id) ||
    initialClients[0]?.id ||
    initialApplicationId ||
    "";

  const [clients, setClients] = useState<ClientFolderSummary[]>(initialClients);
  const [loadingClients, setLoadingClients] = useState(
    initialClients.length === 0,
  );
  const [selectedClientId, setSelectedClientId] =
    useState<string>(defaultSelectedId);
  const [clientSearch, setClientSearch] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [dossier, setDossier] = useState<PracticeMasterDossier | null>(
    initialDossier,
  );
  const [loadingDossier, setLoadingDossier] = useState(
    Boolean(defaultSelectedId && !initialDossier),
  );
  const [refreshingDossier, setRefreshingDossier] = useState(false);

  // PDF già presenti nelle cartelle della pratica + cartella destinazione salvataggio
  const [practicePdfs, setPracticePdfs] = useState<PracticeExistingPdfItem[]>(
    [],
  );
  const [targetFolders, setTargetFolders] = useState<string[]>([
    defaultOfficeFolder,
    "BANCA",
  ]);
  const [selectedTargetFolder, setSelectedTargetFolder] =
    useState<string>(defaultOfficeFolder);
  const [loadingPracticePdfId, setLoadingPracticePdfId] = useState<
    string | null
  >(null);
  const [isSavingToPractice, setIsSavingToPractice] = useState(false);
  const [lastSavedInfo, setLastSavedInfo] = useState<{
    fileName: string;
    subfolder: string;
  } | null>(null);

  // PDF sorgente
  const [pdfFileName, setPdfFileName] = useState<string>("");
  const [selectedPdfBlob, setSelectedPdfBlob] = useState<Blob | File | null>(
    null,
  );
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [isDraggingOverViewer, setIsDraggingOverViewer] = useState(false);

  // Risultato Analisi & Rendering
  const [hasAnalyzed, setHasAnalyzed] = useState(false);
  const [compiledPdfBase64, setCompiledPdfBase64] = useState<string>("");
  const [compiledPdfUrl, setCompiledPdfUrl] = useState<string | null>(null);
  const [, setCompileMethod] = useState<
    "acroform" | "overlay" | null
  >(null);
  const [pageCount, setPageCount] = useState<number>(1);
  const [fields, setFields] = useState<DetectedPdfField[]>([]);
  const [signatureSlots, setSignatureSlots] = useState<DetectedSignatureSlot[]>(
    [],
  );
  const [expandedSlotId, setExpandedSlotId] = useState<string | null>(null);
  const [fieldFilter, setFieldFilter] = useState<FieldFilterTab>("ALL");
  const [hasDirtyEdits, setHasDirtyEdits] = useState(false);

  // Pagine rasterizzate 1:1 (pdf.js) per analisi visiva + posizionamento campi
  const [rasterizedPages, setRasterizedPages] = useState<RasterizedPdfPage[]>(
    [],
  );
  const [viewerTab, setViewerTab] = useState<"canvas" | "pdf">("pdf");
  const [selectedCanvasItemId, setSelectedCanvasItemId] = useState<
    string | null
  >(null);

  // Modalità soggetto per pratiche di coppia ("both" | "applicant" | "co_applicant")
  const [compileSubject, setCompileSubject] =
    useState<CompileSubjectMode>("both");

  // Foto firme (Richiedente, Cointestatario, eventuale Garante)
  const [applicantSig, setApplicantSig] = useState<SignaturePhotoState>(
    createInitialSignatureState,
  );
  const [coApplicantSig, setCoApplicantSig] = useState<SignaturePhotoState>(
    createInitialSignatureState,
  );
  const [guarantorSig, setGuarantorSig] = useState<SignaturePhotoState>(
    createInitialSignatureState,
  );
  const [showManualGuarantorSig, setShowManualGuarantorSig] = useState(false);

  const [isAnalyzing, startAnalyzeTransition] = useTransition();
  const [isRendering, startRenderTransition] = useTransition();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const applicantSigInputRef = useRef<HTMLInputElement>(null);
  const coApplicantSigInputRef = useRef<HTMLInputElement>(null);
  const guarantorSigInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const fontRenderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Carica asincrono il dossier della pratica iniziale se non era già in cache SSR
  useEffect(() => {
    if (!defaultSelectedId || initialDossier || initialClients.length === 0) {
      return;
    }
    let mounted = true;
    getPracticeDossierAction(defaultSelectedId, false)
      .then((res) => {
        if (!mounted) return;
        if (res.ok) setDossier(res.dossier);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingDossier(false);
      });
    return () => {
      mounted = false;
    };
  }, [defaultSelectedId, initialDossier, initialClients.length]);

  // Carica lista PDF già presenti nelle cartelle della pratica selezionata
  useEffect(() => {
    if (!selectedClientId) return;
    let mounted = true;
    getPracticePdfTemplatesAction(selectedClientId)
      .then((res) => {
        if (!mounted || !res.ok) return;
        setPracticePdfs(res.existingPdfs);
        if (res.targetFolders.length > 0) {
          setTargetFolders(res.targetFolders);
          setSelectedTargetFolder((prev) =>
            res.targetFolders.includes(prev) ? prev : res.targetFolders[0]!,
          );
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [selectedClientId]);

  // Carica automaticamente le firme già salvate nella pratica (Euroansa Inzago)
  useEffect(() => {
    if (!signaturesEnabled || !selectedClientId) return;

    let mounted = true;
    getPracticeSavedSignaturesAction(selectedClientId)
      .then((res) => {
        if (!mounted || !res.ok) return;
        const hydrate = (
          b64: string | undefined,
          roleName: string,
        ): SignaturePhotoState => {
          const clean = b64?.trim();
          if (!clean) return createInitialSignatureState();
          return {
            rawFile: base64PngToFile(clean, `firma-${roleName}.png`),
            cleanedPngBase64: clean,
            previewDataUrl: `data:image/png;base64,${clean}`,
            sensitivity: 55,
            contrast: 68,
            inkMode: "original",
            rotationDeg: 0,
            isProcessing: false,
            savedInDb: true,
          };
        };

        setApplicantSig(hydrate(res.signatures.applicant, "richiedente"));
        setCoApplicantSig(
          hydrate(res.signatures.co_applicant, "cointestatario"),
        );
        const guarHydrated = hydrate(res.signatures.guarantor, "garante");
        setGuarantorSig(guarHydrated);
        if (guarHydrated.cleanedPngBase64) {
          setShowManualGuarantorSig(true);
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [selectedClientId, signaturesEnabled]);

  // Fallback load se il componente viene montato senza initialClients
  useEffect(() => {
    if (initialClients.length > 0) return;
    let mounted = true;
    getClientFoldersForCompilerAction()
      .then((list) => {
        if (!mounted) return;
        setClients(list);
        setLoadingClients(false);
        const targetId =
          (initialApplicationId &&
            list.find((c) => c.id === initialApplicationId)?.id) ||
          list[0]?.id ||
          "";
        if (targetId) {
          setSelectedClientId(targetId);
          setLoadingDossier(true);
          getPracticeDossierAction(targetId)
            .then((res) => {
              if (!mounted) return;
              setLoadingDossier(false);
              if (res.ok) setDossier(res.dossier);
            })
            .catch(() => {
              if (mounted) setLoadingDossier(false);
            });
        }
      })
      .catch(() => {
        if (mounted) setLoadingClients(false);
      });
    return () => {
      mounted = false;
    };
  }, [initialClients.length, initialApplicationId]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedClient = clients.find((c) => c.id === selectedClientId);
  const normalizedQuery = clientSearch.toLowerCase().trim();
  const filteredClients = normalizedQuery
    ? clients.filter(
        (c) =>
          c.clientName.toLowerCase().includes(normalizedQuery) ||
          Boolean(
            c.clientFiscalCode &&
              c.clientFiscalCode.toLowerCase().includes(normalizedQuery),
          ) ||
          Boolean(
            c.coApplicantName &&
              c.coApplicantName.toLowerCase().includes(normalizedQuery),
          ),
      )
    : clients;

  const activeTextFields = fields.filter(
    (f) => f.kind !== "checkbox" && f.enabled !== false,
  );
  const filledActiveTextCount = activeTextFields.filter(isFieldFilled).length;
  const checkboxFields = fields.filter((f) => f.kind === "checkbox");
  const checkedCheckboxCount = checkboxFields.filter(
    (f) => f.enabled !== false && isCheckboxChecked(f),
  ).length;
  const manualReviewFieldsCount = fields.filter(
    (f) => f.needsManualReview,
  ).length;
  const guarantorFields = fields.filter(
    (f) => f.category === "Garante & Terzi",
  );
  const anyGuarantorFieldEnabled = guarantorFields.some(
    (f) => f.enabled !== false,
  );

  const completionPercent =
    activeTextFields.length > 0
      ? Math.round((filledActiveTextCount / activeTextFields.length) * 100)
      : 100;

  const filteredFields = fields.filter((f) => {
    if (fieldFilter === "ALL") return true;
    if (fieldFilter === "MANUAL_REVIEW") {
      return Boolean(f.needsManualReview) || (!isFieldFilled(f) && f.kind !== "checkbox" && f.enabled !== false);
    }
    if (fieldFilter === "CHECKBOXES") {
      return f.kind === "checkbox";
    }
    if (fieldFilter === "Richiedente") {
      return f.category === "Richiedente" || f.category === "Firma & Data";
    }
    if (fieldFilter === "Cointestatario") {
      return f.category === "Cointestatario";
    }
    if (fieldFilter === "Garante & Terzi") {
      return f.category === "Garante & Terzi";
    }
    if (fieldFilter === "IMMOBILE_MUTUO") {
      return (
        f.category === "Immobile" ||
        f.category === "Mutuo & Reddito" ||
        (f.category === "Crocette & Consensi" && f.kind !== "checkbox")
      );
    }
    return true;
  });

  const needsCoApplicantSignature =
    Boolean(dossier?.coApplicant) ||
    Boolean(selectedClient?.isCouple) ||
    signatureSlots.some((s) => s.role === "co_applicant");

  const needsGuarantorSignature =
    showManualGuarantorSig ||
    Boolean(dossier?.guarantor) ||
    signatureSlots.some((s) => s.role === "guarantor");

  const activeApplicantSlotsCount = signatureSlots.filter(
    (s) => s.enabled && s.role === "applicant",
  ).length;
  const activeCoApplicantSlotsCount = signatureSlots.filter(
    (s) => s.enabled && s.role === "co_applicant",
  ).length;
  const activeGuarantorSlotsCount = signatureSlots.filter(
    (s) => s.enabled && s.role === "guarantor",
  ).length;

  const isCouplePractice = Boolean(
    selectedClient?.isCouple ||
      dossier?.coApplicant ||
      selectedClient?.coApplicantName,
  );

  async function handleSelectClient(nextId: string) {
    setSelectedClientId(nextId);
    setDropdownOpen(false);
    setCompileSubject("both");
    setShowManualGuarantorSig(false);
    setApplicantSig(createInitialSignatureState());
    setCoApplicantSig(createInitialSignatureState());
    setGuarantorSig(createInitialSignatureState());
    setCompiledPdfUrl(null);
    setCompiledPdfBase64("");
    setLastSavedInfo(null);
    setHasAnalyzed(false);
    setFields([]);
    setSignatureSlots([]);
    setHasDirtyEdits(false);
    setLoadingDossier(true);
    try {
      const res = await getPracticeDossierAction(nextId, false);
      if (res.ok) {
        setDossier(res.dossier);
      } else {
        setDossier(null);
        toast.error(res.error || "Errore nel caricamento dei dati della pratica");
      }
    } catch {
      toast.error("Errore di rete nel caricamento dei dati della pratica");
    } finally {
      setLoadingDossier(false);
    }
  }

  async function handleForceRefreshDossier() {
    if (!selectedClientId || refreshingDossier) return;
    setRefreshingDossier(true);
    try {
      const res = await getPracticeDossierAction(selectedClientId, true);
      if (res.ok) {
        setDossier(res.dossier);
        const foldersCount =
          res.dossier.sourcesSummary?.foldersRead.length ?? 0;
        const docsCount =
          res.dossier.sourcesSummary?.totalDocumentsRead ?? 0;
        toast.success(
          `Riletti ${docsCount} documenti in ${foldersCount} cartelle${res.dossier.sourcesSummary?.hasRelazione ? " + Relazione Broker" : ""}!`,
        );
      } else {
        toast.error(res.error || "Impossibile rileggere le cartelle della pratica.");
      }
    } catch {
      toast.error("Errore durante la rilettura di cartelle e relazione.");
    } finally {
      setRefreshingDossier(false);
    }
  }

  function processSelectedPdf(file: File | Blob, name: string) {
    setSelectedPdfBlob(file);
    setPdfFileName(name);
    setCompiledPdfUrl(null);
    setCompiledPdfBase64("");
    setLastSavedInfo(null);
    setHasAnalyzed(false);
    setFields([]);
    setSignatureSlots([]);
    setCompileMethod(null);
    setHasDirtyEdits(false);
    setSelectedCanvasItemId(null);
    setViewerTab("pdf");
    setRasterizedPages([]);

    const blobUrl = URL.createObjectURL(file);
    setPdfPreviewUrl(blobUrl);
    toast.success(`Modulo PDF caricato: ${name}`);

    // Pre-renderizza in background le pagine con pdf.js per coordinate 1:1 e posizionamento interattivo
    void rasterizePdfToPages(file)
      .then((pages) => {
        setRasterizedPages(pages);
      })
      .catch(() => {
        // Fallback silenzioso se pdf.js non riesce su un file esotico
      });
  }

  async function renderPdfNowPromise(): Promise<string | null> {
    if (!selectedPdfBlob) return compiledPdfBase64 || null;
    const fd = new FormData();
    fd.append("file", selectedPdfBlob, pdfFileName || "modulo.pdf");
    fd.append("fields", JSON.stringify(fields));
    fd.append("signatureSlots", JSON.stringify(signatureSlots));
    if (applicantSig.cleanedPngBase64) {
      fd.append("applicantSignaturePngBase64", applicantSig.cleanedPngBase64);
    }
    if (coApplicantSig.cleanedPngBase64) {
      fd.append(
        "coApplicantSignaturePngBase64",
        coApplicantSig.cleanedPngBase64,
      );
    }
    if (guarantorSig.cleanedPngBase64) {
      fd.append("guarantorSignaturePngBase64", guarantorSig.cleanedPngBase64);
    }

    const res = await renderCompiledPdfAction(fd);
    if (!res.ok) {
      toast.error(res.error);
      return null;
    }
    setCompiledPdfBase64(res.pdfBase64);
    setCompiledPdfUrl(base64ToPdfBlobUrl(res.pdfBase64));
    setHasDirtyEdits(false);
    return res.pdfBase64;
  }

  async function handleDownloadFinalPdf() {
    let targetB64 = compiledPdfBase64;
    if (hasDirtyEdits || !targetB64) {
      const fresh = await renderPdfNowPromise();
      if (!fresh) return;
      targetB64 = fresh;
    }
    const { outName } = buildCompiledOutputNames({
      pdfFileName,
      compileSubject: isCouplePractice ? compileSubject : "both",
      dossier,
      selectedClient,
    });
    const url = base64ToPdfBlobUrl(targetB64);
    const a = document.createElement("a");
    a.href = url;
    a.download = outName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function handleLoadExistingPracticePdf(item: PracticeExistingPdfItem) {
    if (!selectedClientId) return;
    setLoadingPracticePdfId(item.id);
    try {
      const res = await loadPracticeDocumentPdfAction(
        selectedClientId,
        item.id,
      );
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      const blob = base64ToPdfBlob(res.pdfBase64);
      if (targetFolders.includes(res.subfolder)) {
        setSelectedTargetFolder(res.subfolder);
      }
      processSelectedPdf(blob, res.fileName);
    } catch {
      toast.error("Impossibile aprire il PDF dalla cartella della pratica.");
    } finally {
      setLoadingPracticePdfId(null);
    }
  }

  async function handleSaveToPracticeFolder() {
    if (!selectedClientId || (!compiledPdfBase64 && !selectedPdfBlob)) {
      toast.error("Compila prima il modulo PDF per salvarlo nella pratica.");
      return;
    }
    setIsSavingToPractice(true);
    try {
      let targetB64 = compiledPdfBase64;
      if (hasDirtyEdits || !targetB64) {
        const fresh = await renderPdfNowPromise();
        if (!fresh) {
          setIsSavingToPractice(false);
          return;
        }
        targetB64 = fresh;
      }

      const { outName, customLabel } = buildCompiledOutputNames({
        pdfFileName,
        compileSubject: isCouplePractice ? compileSubject : "both",
        dossier,
        selectedClient,
      });

      const res = await saveCompiledPdfToPracticeAction({
        applicationId: selectedClientId,
        targetSubfolder: selectedTargetFolder || defaultOfficeFolder,
        fileName: outName,
        customLabel,
        pdfBase64: targetB64,
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      setLastSavedInfo({
        fileName: res.savedFileName,
        subfolder: res.subfolder,
      });
      toast.success(
        `Salvato nella pratica! Cartella "${res.subfolder}" → ${res.savedFileName}`,
      );

      const refreshed = await getPracticePdfTemplatesAction(selectedClientId);
      if (refreshed.ok) {
        setPracticePdfs(refreshed.existingPdfs);
      }
    } catch {
      toast.error("Errore durante il salvataggio nella cartella della pratica.");
    } finally {
      setIsSavingToPractice(false);
    }
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset immediato del value così lo stesso file PDF (es. Modulo Privacy caricato 2 volte) può essere riselezionato subito!
    e.target.value = "";
    if (!file) return;
    if (
      !file.name.toLowerCase().endsWith(".pdf") &&
      file.type !== "application/pdf"
    ) {
      toast.error("Seleziona un file PDF valido.");
      return;
    }
    processSelectedPdf(file, file.name);
  }

  function handleViewerDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOverViewer(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (
      !file.name.toLowerCase().endsWith(".pdf") &&
      file.type !== "application/pdf"
    ) {
      toast.error("Trascina un file PDF valido.");
      return;
    }
    processSelectedPdf(file, file.name);
  }

  function triggerInstantRender(params?: {
    overrideFields?: DetectedPdfField[];
    overrideSlots?: DetectedSignatureSlot[];
    overrideApplicantPng?: string;
    overrideCoApplicantPng?: string;
    overrideGuarantorPng?: string;
    switchToPdfPreview?: boolean;
    silent?: boolean;
  }) {
    if (!selectedPdfBlob) return;
    const targetFields = params?.overrideFields ?? fields;
    const targetSlots = params?.overrideSlots ?? signatureSlots;
    const appPng =
      params?.overrideApplicantPng !== undefined
        ? params.overrideApplicantPng
        : applicantSig.cleanedPngBase64;
    const coPng =
      params?.overrideCoApplicantPng !== undefined
        ? params.overrideCoApplicantPng
        : coApplicantSig.cleanedPngBase64;
    const guarPng =
      params?.overrideGuarantorPng !== undefined
        ? params.overrideGuarantorPng
        : guarantorSig.cleanedPngBase64;

    startRenderTransition(async () => {
      try {
        const fd = new FormData();
        fd.append("file", selectedPdfBlob, pdfFileName || "modulo.pdf");
        fd.append("fields", JSON.stringify(targetFields));
        fd.append("signatureSlots", JSON.stringify(targetSlots));
        if (appPng) fd.append("applicantSignaturePngBase64", appPng);
        if (coPng) fd.append("coApplicantSignaturePngBase64", coPng);
        if (guarPng) fd.append("guarantorSignaturePngBase64", guarPng);

        const res = await renderCompiledPdfAction(fd);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        setCompiledPdfBase64(res.pdfBase64);
        setCompiledPdfUrl(base64ToPdfBlobUrl(res.pdfBase64));
        setHasDirtyEdits(false);
        setLastSavedInfo(null);
        if (params?.switchToPdfPreview) {
          setViewerTab("pdf");
        }
        if (!params?.silent) {
          toast.success(
            res.stampedSignaturesCount > 0
              ? `PDF aggiornato (${res.filledFieldsCount} spazi/crocette e ${res.stampedSignaturesCount} firme applicate).`
              : `PDF aggiornato (${res.filledFieldsCount} spazi/crocette compilati).`,
          );
        }
      } catch {
        toast.error("Errore durante l'aggiornamento dell'anteprima PDF.");
      }
    });
  }

  function getSignatureSetter(target: SignatureRole) {
    if (target === "applicant") return setApplicantSig;
    if (target === "co_applicant") return setCoApplicantSig;
    return setGuarantorSig;
  }

  async function runSignatureCleanup(
    target: SignatureRole,
    file: File,
    opts: {
      sensitivity: number;
      contrast: number;
      inkMode: SignatureInkMode;
      rotationDeg: 0 | 90 | 180 | 270;
    },
  ) {
    const setter = getSignatureSetter(target);
    setter((prev) => ({ ...prev, isProcessing: true }));

    try {
      const cleaned = await processSignaturePhotoToPng(file, {
        sensitivity: opts.sensitivity,
        contrast: opts.contrast,
        inkMode: opts.inkMode,
        rotationDeg: opts.rotationDeg,
      });

      if (!cleaned.hasInk) {
        toast.warning(
          "Firma molto chiara: prova ad abbassare lo slider 'Pulizia sfondo' per catturare meglio il tratto.",
        );
      }

      let persisted = false;
      if (signaturesEnabled && selectedClientId) {
        try {
          const saveRes = await savePracticeSignatureAction({
            applicationId: selectedClientId,
            role: target,
            pngBase64: cleaned.pngBase64,
          });
          persisted = saveRes.ok;
        } catch {
          persisted = false;
        }
      }

      setter({
        rawFile: file,
        cleanedPngBase64: cleaned.pngBase64,
        previewDataUrl: cleaned.dataUrl,
        sensitivity: opts.sensitivity,
        contrast: opts.contrast,
        inkMode: opts.inkMode,
        rotationDeg: opts.rotationDeg,
        isProcessing: false,
        savedInDb: persisted,
      });

      if (hasAnalyzed && selectedPdfBlob) {
        triggerInstantRender({
          ...(target === "applicant"
            ? { overrideApplicantPng: cleaned.pngBase64 }
            : target === "co_applicant"
              ? { overrideCoApplicantPng: cleaned.pngBase64 }
              : { overrideGuarantorPng: cleaned.pngBase64 }),
          silent: false,
        });
      } else {
        toast.success(
          persisted
            ? "Firma scontornata e salvata nella pratica! Verrà usata automaticamente su tutti i moduli."
            : "Firma scontornata! Verrà inserita automaticamente appena compili il PDF.",
        );
      }
    } catch (err) {
      setter((prev) => ({ ...prev, isProcessing: false }));
      toast.error(
        err instanceof Error
          ? err.message
          : "Impossibile elaborare la foto della firma.",
      );
    }
  }

  async function handleRemoveSavedSignature(target: SignatureRole) {
    const setter = getSignatureSetter(target);
    setter(createInitialSignatureState());

    if (signaturesEnabled && selectedClientId) {
      try {
        await deletePracticeSignatureAction({
          applicationId: selectedClientId,
          role: target,
        });
      } catch {
        // ignore network hiccup
      }
    }

    if (hasAnalyzed && selectedPdfBlob) {
      triggerInstantRender({
        ...(target === "applicant"
          ? { overrideApplicantPng: "" }
          : target === "co_applicant"
            ? { overrideCoApplicantPng: "" }
            : { overrideGuarantorPng: "" }),
        silent: false,
      });
    } else {
      toast.success("Firma rimossa dalla pratica.");
    }
  }

  function handleAnalyzeAndCompile(overrideSubject?: CompileSubjectMode) {
    if (!selectedClientId) {
      toast.error("Seleziona una pratica cliente.");
      return;
    }
    if (!selectedPdfBlob) {
      toast.error(
        "Carica un modulo PDF o sceglilo dalle cartelle della pratica.",
      );
      return;
    }

    const effectiveSubject: CompileSubjectMode = isCouplePractice
      ? (overrideSubject ?? compileSubject)
      : "both";

    startAnalyzeTransition(async () => {
      try {
        // Assicuriamoci di avere le immagini 2D nitide per pagina (pdf.js) per coordinate 0..1000 e quadretti precisi
        let pages = rasterizedPages;
        if (pages.length === 0) {
          try {
            pages = await rasterizePdfToPages(selectedPdfBlob);
            setRasterizedPages(pages);
          } catch {
            pages = [];
          }
        }

        const fd = new FormData();
        fd.append("applicationId", selectedClientId);
        fd.append("fileName", pdfFileName || "modulo.pdf");
        fd.append("compileSubject", effectiveSubject);
        fd.append("file", selectedPdfBlob, pdfFileName || "modulo.pdf");

        // Allega le pagine JPEG fino a un budget totale sicuro di 3.8 MB (sotto il limite body Vercel di 4.5 MB)
        let payloadBytes = selectedPdfBlob.size;
        const MAX_SAFE_BODY_BYTES = 3.8 * 1024 * 1024;
        const targetPages = pages.slice(0, 12);
        const totalRawJpegs = targetPages.reduce((acc, p) => acc + p.jpegBlob.size, 0);
        const needCompact =
          selectedPdfBlob.size > 1.8 * 1024 * 1024 ||
          payloadBytes + totalRawJpegs > MAX_SAFE_BODY_BYTES;

        for (const p of targetPages) {
          let imgBlob = needCompact
            ? await recompressPageJpegForAi(p, 1020, 0.62)
            : p.jpegBlob;
          if (payloadBytes + imgBlob.size > MAX_SAFE_BODY_BYTES) {
            imgBlob = await recompressPageJpegForAi(p, 840, 0.5);
          }
          if (payloadBytes + imgBlob.size > MAX_SAFE_BODY_BYTES) break;
          fd.append("pageImages", imgBlob, `page-${p.pageNumber}.jpg`);
          payloadBytes += imgBlob.size;
        }

        if (applicantSig.cleanedPngBase64) {
          fd.append(
            "applicantSignaturePngBase64",
            applicantSig.cleanedPngBase64,
          );
        }
        if (coApplicantSig.cleanedPngBase64) {
          fd.append(
            "coApplicantSignaturePngBase64",
            coApplicantSig.cleanedPngBase64,
          );
        }
        if (guarantorSig.cleanedPngBase64) {
          fd.append(
            "guarantorSignaturePngBase64",
            guarantorSig.cleanedPngBase64,
          );
        }

        const res = await analyzePdfForCompilationAction(fd);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }

        // Aggancio sub-millimetrico alle tacche |__|__|, date |__|__| / |__|__| / |__|__|__|__ e righe reali del PDF!
        let alignedFields = res.fields;
        let finalPdfB64 = res.pdfBase64;

        if (res.method === "overlay" && pages.length > 0) {
          try {
            alignedFields = snapAllFieldsWithRasterizedPages(res.fields, pages);
            const snapFd = new FormData();
            snapFd.append("file", selectedPdfBlob, pdfFileName || "modulo.pdf");
            snapFd.append("fields", JSON.stringify(alignedFields));
            snapFd.append("signatureSlots", JSON.stringify(res.signatureSlots));
            if (applicantSig.cleanedPngBase64) {
              snapFd.append(
                "applicantSignaturePngBase64",
                applicantSig.cleanedPngBase64,
              );
            }
            if (coApplicantSig.cleanedPngBase64) {
              snapFd.append(
                "coApplicantSignaturePngBase64",
                coApplicantSig.cleanedPngBase64,
              );
            }
            if (guarantorSig.cleanedPngBase64) {
              snapFd.append(
                "guarantorSignaturePngBase64",
                guarantorSig.cleanedPngBase64,
              );
            }
            const snappedRender = await renderCompiledPdfAction(snapFd);
            if (snappedRender.ok) {
              finalPdfB64 = snappedRender.pdfBase64;
            }
          } catch {
            // fallback ai campi AI originali
          }
        }

        setCompiledPdfBase64(finalPdfB64);
        setCompiledPdfUrl(base64ToPdfBlobUrl(finalPdfB64));
        setCompileMethod(res.method);
        setPageCount(res.pageCount);
        setFields(alignedFields);
        setSignatureSlots(signaturesEnabled ? res.signatureSlots : []);
        setHasAnalyzed(true);
        setHasDirtyEdits(false);
        setLastSavedInfo(null);
        setSelectedCanvasItemId(null);

        // Sui PDF statici/scansioni apri subito l'editor visivo Drag & Quadretti così puoi verificare e rifinire al volo qualsiasi campo!
        if (res.method === "overlay" && pages.length > 0) {
          setViewerTab("canvas");
        } else {
          setViewerTab("pdf");
        }

        if (res.manualReviewCount > 0) {
          setFieldFilter("MANUAL_REVIEW");
        } else {
          setFieldFilter("ALL");
        }

        toast.success(res.message);
      } catch {
        toast.error("Errore imprevisto durante l'analisi del PDF.");
      }
    });
  }

  function handleFieldValueChange(fieldId: string, nextValue: string) {
    const nextFields = fields.map((f) =>
      f.id === fieldId
        ? {
            ...f,
            value: nextValue,
            // Se l'operatore scrive manualmente in uno spazio disattivato (es. Garante), lo attiva subito!
            enabled: nextValue.trim().length > 0 ? true : f.enabled,
          }
        : f,
    );
    setFields(nextFields);
    setHasDirtyEdits(true);
  }

  function handleFieldEnabledToggle(fieldId: string, enabled: boolean) {
    const nextFields = fields.map((f) =>
      f.id === fieldId ? { ...f, enabled } : f,
    );
    setFields(nextFields);
    triggerInstantRender({ overrideFields: nextFields, silent: true });
  }

  function handleToggleAllGuarantorFields(enableGuarantor: boolean) {
    const nextFields = fields.map((f) =>
      f.category === "Garante & Terzi" ? { ...f, enabled: enableGuarantor } : f,
    );
    const nextSlots = signatureSlots.map((s) =>
      s.role === "guarantor" ? { ...s, enabled: enableGuarantor } : s,
    );
    setFields(nextFields);
    setSignatureSlots(nextSlots);
    triggerInstantRender({
      overrideFields: nextFields,
      overrideSlots: nextSlots,
      silent: false,
    });
  }

  function handleFieldCheckboxToggle(fieldId: string, checked: boolean) {
    const nextFields = fields.map((f) =>
      f.id === fieldId
        ? {
            ...f,
            enabled: true,
            value: checked ? "true" : "false",
            needsManualReview: false,
          }
        : f,
    );
    setFields(nextFields);
    triggerInstantRender({ overrideFields: nextFields, silent: true });
  }

  function handleUpdateSignatureSlot(
    slotId: string,
    patch: Partial<DetectedSignatureSlot>,
    autoRender = true,
  ) {
    const nextSlots = signatureSlots.map((s) =>
      s.id === slotId ? { ...s, ...patch } : s,
    );
    setSignatureSlots(nextSlots);
    if (autoRender) {
      triggerInstantRender({ overrideSlots: nextSlots, silent: true });
    } else {
      setHasDirtyEdits(true);
    }
  }

  function handleAddManualSignatureSlot() {
    const newSlot: DetectedSignatureSlot = {
      id: `manual_sig_${Date.now()}`,
      label: `Firma Richiedente (Pag. ${pageCount})`,
      role: "applicant",
      page: pageCount,
      xmin: 560,
      ymin: 760,
      xmax: 880,
      ymax: 830,
      enabled: true,
      scalePercent: 100,
      offsetXPt: 0,
      offsetYPt: 0,
    };
    const nextSlots = [...signatureSlots, newSlot];
    setSignatureSlots(nextSlots);
    setExpandedSlotId(newSlot.id);
    if (applicantSig.cleanedPngBase64) {
      triggerInstantRender({ overrideSlots: nextSlots, silent: false });
    } else {
      toast.info(
        "Spazio firma aggiunto! Carica la foto della firma su sfondo bianco per visualizzarla.",
      );
    }
  }

  function handleRemoveSignatureSlot(slotId: string) {
    const nextSlots = signatureSlots.filter((s) => s.id !== slotId);
    setSignatureSlots(nextSlots);
    triggerInstantRender({ overrideSlots: nextSlots, silent: true });
  }

  function getFieldEffectivePtForList(field: DetectedPdfField): number {
    const pg =
      rasterizedPages.find((p) => p.pageNumber === (field.page ?? 1)) ??
      rasterizedPages[0];
    const ptW =
      pg?.ptWidth && pg.ptWidth > 50
        ? pg.ptWidth
        : pg && pg.width > pg.height
          ? 841.89
          : 595.28;
    const ptH =
      pg?.ptHeight && pg.ptHeight > 50
        ? pg.ptHeight
        : pg && pg.width > pg.height
          ? 595.28
          : 841.89;
    return resolveFieldEffectiveFontPt(field, ptW, ptH);
  }

  function handleFieldFontSizeStep(field: DetectedPdfField, delta: number) {
    const currentPt = getFieldEffectivePtForList(field);
    const nextPt = Math.max(
      5.5,
      Math.min(24, Number((currentPt + delta).toFixed(1))),
    );
    const nextFields = fields.map((f) =>
      f.id === field.id ? { ...f, fontSize: nextPt } : f,
    );
    setFields(nextFields);

    if (viewerTab === "pdf" && selectedPdfBlob) {
      if (fontRenderTimerRef.current) {
        clearTimeout(fontRenderTimerRef.current);
      }
      fontRenderTimerRef.current = setTimeout(() => {
        triggerInstantRender({ overrideFields: nextFields, silent: true });
      }, 260);
    } else {
      setHasDirtyEdits(true);
    }
  }

  const currentIframeSrc = compiledPdfUrl || pdfPreviewUrl;
  const isBusy = isAnalyzing || isRendering;

  function renderSignaturePhotoUploader(
    target: SignatureRole,
    title: string,
    subtitle: string,
    state: SignaturePhotoState,
    inputRef: React.RefObject<HTMLInputElement | null>,
  ) {
    const setter = getSignatureSetter(target);
    return (
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-slate-900">{title}</p>
            <p className="text-[11px] text-slate-500">{subtitle}</p>
          </div>
          {state.cleanedPngBase64 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
              <CheckCircle2 className="h-3 w-3" />
              {signaturesEnabled && state.savedInDb
                ? "Salvata nella pratica"
                : "Scontornata"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
              Da caricare
            </span>
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            void runSignatureCleanup(target, f, {
              sensitivity: state.sensitivity,
              contrast: state.contrast,
              inkMode: state.inkMode,
              rotationDeg: 0,
            });
          }}
        />

        {state.previewDataUrl ? (
          <div className="space-y-2.5">
            <div
              className="relative flex min-h-[84px] items-center justify-center rounded-lg border border-slate-200 p-3"
              style={{
                backgroundImage:
                  "linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)",
                backgroundSize: "14px 14px",
                backgroundPosition: "0 0, 0 7px, 7px -7px, -7px 0px",
                backgroundColor: "#ffffff",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={state.previewDataUrl}
                alt={title}
                className="max-h-16 max-w-full object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={state.isProcessing || isBusy}
                onClick={() => inputRef.current?.click()}
                className="h-7 px-2.5 text-[11px]"
              >
                <ImagePlus className="mr-1 h-3 w-3" />
                Cambia foto
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={state.isProcessing || !state.rawFile || isBusy}
                onClick={() => {
                  if (!state.rawFile) return;
                  const nextRot = ((state.rotationDeg + 90) % 360) as
                    | 0
                    | 90
                    | 180
                    | 270;
                  void runSignatureCleanup(target, state.rawFile, {
                    sensitivity: state.sensitivity,
                    contrast: state.contrast,
                    inkMode: state.inkMode,
                    rotationDeg: nextRot,
                  });
                }}
                className="h-7 px-2.5 text-[11px]"
              >
                <RotateCw className="mr-1 h-3 w-3" />
                Ruota 90°
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={state.isProcessing || isBusy}
                onClick={() => void handleRemoveSavedSignature(target)}
                title="Rimuovi firma salvata dalla pratica"
                className="h-7 border-red-200 px-2 text-[11px] text-red-600 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="mr-1 h-3 w-3" />
                Rimuovi
              </Button>

              <div className="ml-auto flex items-center gap-1 rounded-md border border-slate-200 bg-white p-0.5">
                {(
                  [
                    ["original", "Originale"],
                    ["blue_pen", "Biro Blu"],
                    ["black_pen", "Nero"],
                  ] as const
                ).map(([mode, lbl]) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={state.isProcessing || !state.rawFile}
                    onClick={() => {
                      if (!state.rawFile) return;
                      void runSignatureCleanup(target, state.rawFile, {
                        sensitivity: state.sensitivity,
                        contrast: state.contrast,
                        inkMode: mode,
                        rotationDeg: state.rotationDeg,
                      });
                    }}
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-semibold transition",
                      state.inkMode === mode
                        ? "bg-primary-600 text-white"
                        : "text-slate-600 hover:bg-slate-100",
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-[10px] text-slate-600">
              <label className="flex flex-col gap-1">
                <span>Pulizia sfondo ({state.sensitivity}%)</span>
                <input
                  type="range"
                  min={15}
                  max={90}
                  value={state.sensitivity}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setter((prev) => ({ ...prev, sensitivity: val }));
                  }}
                  onMouseUp={() => {
                    if (!state.rawFile) return;
                    void runSignatureCleanup(target, state.rawFile, {
                      sensitivity: state.sensitivity,
                      contrast: state.contrast,
                      inkMode: state.inkMode,
                      rotationDeg: state.rotationDeg,
                    });
                  }}
                  onTouchEnd={() => {
                    if (!state.rawFile) return;
                    void runSignatureCleanup(target, state.rawFile, {
                      sensitivity: state.sensitivity,
                      contrast: state.contrast,
                      inkMode: state.inkMode,
                      rotationDeg: state.rotationDeg,
                    });
                  }}
                  className="accent-primary-600"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span>Intensità tratto ({state.contrast}%)</span>
                <input
                  type="range"
                  min={20}
                  max={95}
                  value={state.contrast}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setter((prev) => ({ ...prev, contrast: val }));
                  }}
                  onMouseUp={() => {
                    if (!state.rawFile) return;
                    void runSignatureCleanup(target, state.rawFile, {
                      sensitivity: state.sensitivity,
                      contrast: state.contrast,
                      inkMode: state.inkMode,
                      rotationDeg: state.rotationDeg,
                    });
                  }}
                  onTouchEnd={() => {
                    if (!state.rawFile) return;
                    void runSignatureCleanup(target, state.rawFile, {
                      sensitivity: state.sensitivity,
                      contrast: state.contrast,
                      inkMode: state.inkMode,
                      rotationDeg: state.rotationDeg,
                    });
                  }}
                  className="accent-primary-600"
                />
              </label>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={state.isProcessing}
            onClick={() => inputRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary-300 bg-white px-4 py-3.5 text-xs font-bold text-primary-700 transition hover:border-primary-500 hover:bg-primary-50/40"
          >
            {state.isProcessing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Rimozione sfondo bianco in corso...
              </>
            ) : (
              <>
                <ImagePlus className="h-4 w-4" />
                Carica Foto Firma su Sfondo Bianco
              </>
            )}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      {/* Header allineato alle altre pagine dashboard */}
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
          Compilazione documenti
        </h1>
        <p className="mt-1 text-xs text-slate-600 sm:mt-2 sm:text-sm">
          Scegli la pratica e il modulo PDF: Prontopratica compila i campi con i
          dati della pratica e salva il file nella cartella del cliente.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12">
        {/* Colonna Sinistra: Step 1..4 */}
        <div className="flex flex-col gap-3.5 sm:gap-5 lg:col-span-5">
          {/* STEP 1: Pratica Cliente, Cartelle & Relazione Broker */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:rounded-2xl sm:p-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 sm:text-xs">
                1. Pratica, Cartelle & Relazione
              </label>
              {selectedClientId ? (
                <button
                  type="button"
                  disabled={loadingDossier || refreshingDossier || isBusy}
                  onClick={() => void handleForceRefreshDossier()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 transition hover:border-primary-300 hover:bg-primary-50 hover:text-primary-700 disabled:opacity-50 sm:px-2.5 sm:text-[11px]"
                  title="Rilegge tutti i documenti nelle cartelle e la Relazione della pratica"
                >
                  <RefreshCw
                    className={cn(
                      "h-3 w-3",
                      refreshingDossier ? "animate-spin text-primary-600" : "",
                    )}
                  />
                  {refreshingDossier
                    ? "Lettura cartelle..."
                    : "Rileggi Cartelle & Relazione"}
                </button>
              ) : null}
            </div>

            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                disabled={loadingClients || isBusy}
                onClick={() => setDropdownOpen((prev) => !prev)}
                className="flex h-9 w-full items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 shadow-xs transition hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500 sm:h-11 sm:px-3.5 sm:text-sm"
              >
                <div className="flex items-center gap-2.5 truncate">
                  {selectedClient?.isCouple ? (
                    <Users className="h-4 w-4 shrink-0 text-primary-600" />
                  ) : (
                    <User className="h-4 w-4 shrink-0 text-primary-600" />
                  )}
                  {loadingClients ? (
                    <span className="text-slate-400">
                      Caricamento pratiche...
                    </span>
                  ) : selectedClient ? (
                    <span className="truncate">
                      {selectedClient.clientName}
                      {selectedClient.clientFiscalCode
                        ? ` · ${selectedClient.clientFiscalCode}`
                        : ""}
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      Seleziona pratica cliente...
                    </span>
                  )}
                </div>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
              </button>

              {dropdownOpen ? (
                <div className="absolute left-0 top-full z-50 mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                  <div className="relative mb-2">
                    <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Cerca pratica nuova o storica per nome, cointestatario o CF..."
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-primary-500 focus:bg-white focus:outline-none"
                      autoFocus
                    />
                  </div>
                  <div className="max-h-60 space-y-1 overflow-y-auto">
                    {filteredClients.length === 0 ? (
                      <p className="p-3 text-center text-xs text-slate-500">
                        Nessuna pratica trovata
                      </p>
                    ) : (
                      filteredClients.map((c) => {
                        const isSel = c.id === selectedClientId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => void handleSelectClient(c.id)}
                            className={cn(
                              "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition",
                              isSel
                                ? "bg-primary-50 font-semibold text-primary-800"
                                : "text-slate-700 hover:bg-slate-100",
                            )}
                          >
                            <div className="truncate">
                              <p className="truncate font-semibold text-slate-900">
                                {c.clientName}
                                {c.isCouple ? " (Coppia)" : ""}
                              </p>
                              <p className="text-xs text-slate-500">
                                {c.clientFiscalCode || "Senza CF"} ·{" "}
                                {c.statusLabel}
                                {c.hasRelazione ? " · Relazione ✓" : ""}
                              </p>
                            </div>
                            {isSel ? (
                              <Check className="h-4 w-4 shrink-0 text-primary-600" />
                            ) : null}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            {loadingDossier ? (
              <div className="mt-4 flex items-center justify-center p-5 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary-600" />
                Lettura documenti dalle cartelle e dalla Relazione Broker...
              </div>
            ) : dossier ? (
              <div className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <BadgeCheck className="h-4 w-4 text-emerald-600" />
                    <span>Dati estratti dalla pratica</span>
                  </div>
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    {dossier.loan.isUnder36
                      ? "Under 36 (Fondo Prima Casa)"
                      : "Standard"}
                  </span>
                </div>

                {/* Riepilogo visivo delle cartelle e della sezione Relazione effettivamente lette */}
                {dossier.sourcesSummary ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold",
                        dossier.sourcesSummary.hasRelazione
                          ? "border border-emerald-200 bg-emerald-100/80 text-emerald-900"
                          : "border border-amber-200 bg-amber-50 text-amber-900",
                      )}
                    >
                      <FileText className="h-2.5 w-2.5" />
                      {dossier.sourcesSummary.hasRelazione
                        ? `Relazione letta${dossier.sourcesSummary.relazioneFileName ? ` (${dossier.sourcesSummary.relazioneFileName})` : ""}`
                        : "Nessuna Relazione caricata"}
                    </span>
                    {dossier.sourcesSummary.foldersRead.map((f) => (
                      <span
                        key={f.folderName}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                      >
                        <FolderOpen className="h-2.5 w-2.5 text-primary-600" />
                        {f.folderName} ({f.fileCount})
                      </span>
                    ))}
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-100 bg-white p-2.5 text-[11px]">
                  <div>
                    <span className="block text-[10px] text-slate-400">
                      Richiedente & CF:
                    </span>
                    <p className="truncate font-bold text-slate-800">
                      {dossier.applicant.fullName}
                    </p>
                    <p className="font-mono text-[10px] text-slate-600">
                      {dossier.applicant.fiscalCode || "-"}
                    </p>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400">
                      <Phone className="mr-1 inline h-2.5 w-2.5 text-primary-600" />
                      Contatti reali:
                    </span>
                    <p className="font-mono font-semibold text-slate-800">
                      {dossier.applicant.phone || "Non presente"}
                    </p>
                    <p className="truncate text-[10px] text-slate-600">
                      {dossier.applicant.email &&
                      !dossier.applicant.email
                        .toLowerCase()
                        .includes("prontopratica.local")
                        ? dossier.applicant.email
                        : "Email non presente"}
                    </p>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400">
                      <FileBadge className="mr-1 inline h-2.5 w-2.5 text-indigo-600" />
                      Documento & Residenza:
                    </span>
                    <p className="truncate text-slate-700">
                      {dossier.applicant.identityDocument.number || "Doc. N/D"}
                    </p>
                    <p className="truncate text-[10px] text-slate-500">
                      {dossier.applicant.residence.fullAddress ||
                        "Residenza N/D"}
                    </p>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-400">
                      <Landmark className="mr-1 inline h-2.5 w-2.5 text-emerald-600" />
                      Mutuo &{" "}
                      <Home className="inline h-2.5 w-2.5 text-amber-600" />{" "}
                      Immobile:
                    </span>
                    <p className="font-bold text-emerald-800">
                      {dossier.loan.requestedAmount > 0
                        ? `€ ${dossier.loan.requestedAmount.toLocaleString("it-IT")}`
                        : "Mutuo da definire"}
                    </p>
                    <p className="truncate text-[10px] text-slate-500">
                      {dossier.property.city || "Immobile in definizione"}
                    </p>
                  </div>
                </div>

                {dossier.coApplicant ? (
                  <div className="flex items-center justify-between rounded-lg border border-indigo-100 bg-indigo-50/70 px-2.5 py-2 text-[11px] text-indigo-950">
                    <div className="truncate">
                      <span className="font-bold">Cointestatario:</span>{" "}
                      {dossier.coApplicant.fullName}
                    </div>
                    <span className="shrink-0 font-mono text-[10px] font-semibold">
                      {dossier.coApplicant.fiscalCode || ""}
                    </span>
                  </div>
                ) : null}

                {dossier.guarantor ? (
                  <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-[11px] text-amber-950">
                    <div className="truncate">
                      <UserCheck className="mr-1 inline h-3.5 w-3.5 text-amber-700" />
                      <span className="font-bold">
                        Garante rilevato
                        {dossier.guarantor.relationship
                          ? ` (${dossier.guarantor.relationship})`
                          : ""}
                        :
                      </span>{" "}
                      {dossier.guarantor.fullName}
                    </div>
                    <span className="shrink-0 font-mono text-[10px] font-semibold">
                      {dossier.guarantor.fiscalCode || ""}
                    </span>
                  </div>
                ) : null}

                {dossier.extraNotesFromRelazione ? (
                  <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] text-slate-700">
                    <span className="font-bold text-slate-900">
                      Note da Relazione:
                    </span>{" "}
                    {dossier.extraNotesFromRelazione}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* STEP 2: Modulo PDF Target (da PC oppure già presente nelle cartelle della pratica) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-500">
              2. Scegli o Carica il Modulo PDF da Compilare
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf"
              onChange={handleFileUpload}
              className="hidden"
            />

            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-5 text-center transition hover:border-primary-500 hover:bg-slate-50"
            >
              <Upload className="h-6 w-6 text-primary-600" />
              <div>
                <p className="text-xs font-bold text-slate-800">
                  {pdfFileName || "Seleziona o trascina qui un modulo PDF dal PC"}
                </p>
                <p className="text-[11px] text-slate-500">
                  Moduli bancari, CONSAP, Informativa IDD, Privacy, Adeguata Verifica o scansioni
                </p>
              </div>
            </div>

            {/* Scelta rapida di un PDF già presente nelle cartelle della pratica (es. BANCA / EUROANSA) */}
            {practicePdfs.length > 0 ? (
              <details className="mt-3 rounded-xl border border-primary-200 bg-primary-50/40 px-3 py-2 text-xs">
                <summary className="cursor-pointer font-semibold text-primary-900">
                  Oppure apri un PDF già presente nelle cartelle della pratica (
                  {practicePdfs.length})
                </summary>
                <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto">
                  {practicePdfs.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={Boolean(loadingPracticePdfId) || isBusy}
                      onClick={() => void handleLoadExistingPracticePdf(item)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left transition hover:border-primary-400 hover:bg-primary-50/50"
                    >
                      <div className="min-w-0 truncate">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {item.fileName}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          Cartella: <strong>{item.subfolder}</strong>
                          {item.customLabel ? ` · ${item.customLabel}` : ""}
                        </p>
                      </div>
                      {loadingPracticePdfId === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary-600" />
                      ) : (
                        <span className="shrink-0 rounded bg-primary-100 px-2 py-0.5 text-[10px] font-bold text-primary-800">
                          Usa PDF
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </details>
            ) : null}


            {/* Selettore soggetto per pratiche di Coppia (es. Modulo Privacy compilato singolarmente per Richiedente 1 e poi per Cointestatario) */}
            {isCouplePractice ? (
              <div className="mt-3.5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
                <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-indigo-950">
                  <Users className="h-3.5 w-3.5 text-indigo-600" />
                  Per chi stai compilando questo modulo?
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  {(
                    [
                      {
                        mode: "both" as const,
                        title: "Entrambi",
                        sub: "Modulo cointestato",
                      },
                      {
                        mode: "applicant" as const,
                        title: "1° Richiedente",
                        sub:
                          dossier?.applicant.fullName ||
                          selectedClient?.clientName ||
                          "Titolare",
                      },
                      {
                        mode: "co_applicant" as const,
                        title: "2° Cointestatario",
                        sub:
                          dossier?.coApplicant?.fullName ||
                          selectedClient?.coApplicantName ||
                          "Coniuge / 2°",
                      },
                    ]
                  ).map((opt) => {
                    const active = compileSubject === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setCompileSubject(opt.mode);
                          if (
                            opt.mode !== compileSubject &&
                            hasAnalyzed &&
                            selectedPdfBlob &&
                            !isBusy
                          ) {
                            handleAnalyzeAndCompile(opt.mode);
                          }
                        }}
                        className={cn(
                          "flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition",
                          active
                            ? "border-indigo-600 bg-indigo-600 text-white shadow-xs"
                            : "border-indigo-200 bg-white text-slate-800 hover:border-indigo-400 hover:bg-indigo-50/60",
                        )}
                      >
                        <span className="text-[11px] font-bold leading-tight">
                          {opt.title}
                        </span>
                        <span
                          className={cn(
                            "mt-0.5 w-full truncate text-[10px]",
                            active ? "text-indigo-100" : "text-slate-500",
                          )}
                        >
                          {opt.sub}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[10px] leading-snug text-indigo-900/80">
                  Per moduli singoli (es. <strong>Privacy</strong>,{" "}
                  <strong>Adeguata Verifica</strong>), compila e salva prima per{" "}
                  <strong>1° Richiedente</strong> e poi passa a{" "}
                  <strong>2° Cointestatario</strong> (oppure ricarica il modulo
                  una seconda volta): i file salvati avranno i rispettivi cognomi
                  senza sovrascriversi.
                </p>
              </div>
            ) : null}

            <div className="mt-4">
              <Button
                type="button"
                disabled={isBusy || !selectedClientId || !selectedPdfBlob}
                onClick={() => handleAnalyzeAndCompile()}
                className="h-10 w-full gap-2 rounded-lg bg-primary-600 text-sm font-semibold text-white shadow-sm hover:bg-primary-700"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                    <span>Compilazione documento in corso...</span>
                  </>
                ) : (
                  <>
                    <FileCheck className="h-4 w-4" />
                    <span>
                      {hasAnalyzed
                        ? "Ricompila documento"
                        : isCouplePractice && compileSubject === "co_applicant"
                          ? `Compila come Cointestatario`
                          : isCouplePractice && compileSubject === "applicant"
                            ? `Compila come 1° Richiedente`
                            : "Compila documento"}
                    </span>
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* STEP 3: FIRME SALVATE NELLA PRATICA & FOTO FIRMA SU SFONDO BIANCO (Euroansa Inzago) */}
          {signaturesEnabled && Boolean(selectedClientId) ? (
            <div className="space-y-4 rounded-2xl border border-primary-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <PenTool className="h-4 w-4 text-primary-600" />
                    <h2 className="text-sm font-bold text-slate-900">
                      3. Firme Salvate nella Pratica
                      {hasAnalyzed
                        ? ` (${signatureSlots.length} spazi sul PDF)`
                        : ""}
                    </h2>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Carica una sola volta la foto della firma su carta bianca:
                    resta salvata nella pratica Euroansa Inzago per tutti i
                    moduli successivi.
                  </p>
                </div>
                {hasAnalyzed ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddManualSignatureSlot}
                    className="h-8 shrink-0 gap-1 px-2.5 text-[11px]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Spazio firma
                  </Button>
                ) : null}
              </div>

              {hasAnalyzed &&
              activeApplicantSlotsCount > 0 &&
              !applicantSig.cleanedPngBase64 ? (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    Rilevati{" "}
                    <strong>
                      {activeApplicantSlotsCount}{" "}
                      {activeApplicantSlotsCount === 1
                        ? "spazio firma"
                        : "spazi firma"}
                    </strong>{" "}
                    per{" "}
                    <strong>
                      {dossier?.applicant.fullName || "il Richiedente"}
                    </strong>
                    : carica la foto della firma per apporla automaticamente!
                  </span>
                </div>
              ) : null}

              {/* Uploader Firma Richiedente */}
              {renderSignaturePhotoUploader(
                "applicant",
                `Firma Richiedente${dossier?.applicant.fullName ? ` — ${dossier.applicant.fullName}` : ""}`,
                "Foto o scansione della firma su carta bianca (resta salvata nella pratica)",
                applicantSig,
                applicantSigInputRef,
              )}

              {/* Uploader Firma Cointestatario */}
              {needsCoApplicantSignature ? (
                <>
                  {hasAnalyzed &&
                  activeCoApplicantSlotsCount > 0 &&
                  !coApplicantSig.cleanedPngBase64 ? (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>
                        Rilevato spazio per la{" "}
                        <strong>Firma del Cointestatario</strong>: carica la seconda foto firma.
                      </span>
                    </div>
                  ) : null}
                  {renderSignaturePhotoUploader(
                    "co_applicant",
                    `Firma Cointestatario${dossier?.coApplicant?.fullName ? ` — ${dossier.coApplicant.fullName}` : selectedClient?.coApplicantName ? ` — ${selectedClient.coApplicantName}` : ""}`,
                    "Foto della firma del secondo richiedente / coniuge (resta salvata nella pratica)",
                    coApplicantSig,
                    coApplicantSigInputRef,
                  )}
                </>
              ) : null}

              {/* Uploader Firma Garante (se rilevato o attivato manualmente) */}
              {needsGuarantorSignature ? (
                <>
                  {hasAnalyzed &&
                  activeGuarantorSlotsCount > 0 &&
                  !guarantorSig.cleanedPngBase64 ? (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>
                        Spazio <strong>Firma Garante</strong> attivo: carica la foto della firma del garante.
                      </span>
                    </div>
                  ) : null}
                  {renderSignaturePhotoUploader(
                    "guarantor",
                    `Firma Garante${dossier?.guarantor?.fullName ? ` — ${dossier.guarantor.fullName}` : ""}`,
                    "Foto della firma del garante / fideiussore su foglio bianco",
                    guarantorSig,
                    guarantorSigInputRef,
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowManualGuarantorSig(true)}
                  className="text-left text-[11px] font-semibold text-primary-700 hover:underline"
                >
                  + Aggiungi anche foto firma per un Garante / Terzo firmatario
                </button>
              )}

              {/* Lista degli slot firma rilevati con toggle e micro-regolazione */}
              {!hasAnalyzed ? null : signatureSlots.length === 0 ? (
                <p className="rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-500">
                  Nessuna riga firma cliente rilevata automaticamente su questo PDF. Clicca{" "}
                  <strong>+ Spazio firma</strong> in alto a destra per posizionarla manualmente.
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Punti firma sul PDF (spunta dove apporre la firma):
                  </p>
                  {signatureSlots.map((slot) => {
                    const isExpanded = expandedSlotId === slot.id;
                    return (
                      <div
                        key={slot.id}
                        className={cn(
                          "rounded-xl border p-3 text-xs transition",
                          slot.enabled
                            ? "border-slate-200 bg-white"
                            : "border-slate-100 bg-slate-50 opacity-60",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={slot.enabled}
                              onChange={(e) =>
                                handleUpdateSignatureSlot(slot.id, {
                                  enabled: e.target.checked,
                                })
                              }
                              className="h-4 w-4 rounded accent-primary-600"
                            />
                            <span className="truncate font-semibold text-slate-900">
                              {slot.label}
                            </span>
                            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              Pag. {slot.page}
                            </span>
                          </label>

                          <div className="flex shrink-0 items-center gap-1">
                            <select
                              value={slot.role}
                              onChange={(e) => {
                                const val = e.target.value as SignatureRole;
                                if (val === "guarantor") {
                                  setShowManualGuarantorSig(true);
                                }
                                handleUpdateSignatureSlot(slot.id, {
                                  role: val,
                                });
                              }}
                              className="h-7 rounded-md border border-slate-200 bg-slate-50 px-1.5 text-[10px] font-semibold text-slate-700"
                            >
                              <option value="applicant">Richiedente</option>
                              <option value="co_applicant">
                                Cointestatario
                              </option>
                              <option value="guarantor">Garante</option>
                            </select>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSlotId(isExpanded ? null : slot.id)
                              }
                              title="Regola posizione e grandezza firma"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                            </button>

                            {slot.id.startsWith("manual_") ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveSignatureSlot(slot.id)
                                }
                                title="Rimuovi spazio firma"
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-red-200 text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </div>

                        {isExpanded ? (
                          <div className="mt-3 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-2.5 text-[10px] text-slate-600">
                            <label className="flex flex-col gap-1">
                              <span>
                                Dimensione ({slot.scalePercent ?? 100}%)
                              </span>
                              <input
                                type="range"
                                min={50}
                                max={180}
                                value={slot.scalePercent ?? 100}
                                onChange={(e) =>
                                  handleUpdateSignatureSlot(
                                    slot.id,
                                    { scalePercent: Number(e.target.value) },
                                    false,
                                  )
                                }
                                onMouseUp={() =>
                                  triggerInstantRender({ silent: true })
                                }
                                onTouchEnd={() =>
                                  triggerInstantRender({ silent: true })
                                }
                                className="accent-primary-600"
                              />
                            </label>

                            <label className="flex flex-col gap-1">
                              <span>Pagina PDF (1..{pageCount})</span>
                              <input
                                type="number"
                                min={1}
                                max={Math.max(1, pageCount)}
                                value={slot.page}
                                onChange={(e) =>
                                  handleUpdateSignatureSlot(slot.id, {
                                    page: Math.max(
                                      1,
                                      Math.min(
                                        pageCount,
                                        Number(e.target.value) || 1,
                                      ),
                                    ),
                                  })
                                }
                                className="h-6 rounded border border-slate-200 px-2 text-xs"
                              />
                            </label>

                            <label className="flex flex-col gap-1">
                              <span>
                                Sposta Orizzontale ({slot.offsetXPt ?? 0} pt)
                              </span>
                              <input
                                type="range"
                                min={-160}
                                max={160}
                                value={slot.offsetXPt ?? 0}
                                onChange={(e) =>
                                  handleUpdateSignatureSlot(
                                    slot.id,
                                    { offsetXPt: Number(e.target.value) },
                                    false,
                                  )
                                }
                                onMouseUp={() =>
                                  triggerInstantRender({ silent: true })
                                }
                                onTouchEnd={() =>
                                  triggerInstantRender({ silent: true })
                                }
                                className="accent-primary-600"
                              />
                            </label>

                            <label className="flex flex-col gap-1">
                              <span>
                                Sposta Verticale ({slot.offsetYPt ?? 0} pt)
                              </span>
                              <input
                                type="range"
                                min={-160}
                                max={160}
                                value={slot.offsetYPt ?? 0}
                                onChange={(e) =>
                                  handleUpdateSignatureSlot(
                                    slot.id,
                                    { offsetYPt: Number(e.target.value) },
                                    false,
                                  )
                                }
                                onMouseUp={() =>
                                  triggerInstantRender({ silent: true })
                                }
                                onTouchEnd={() =>
                                  triggerInstantRender({ silent: true })
                                }
                                className="accent-primary-600"
                              />
                            </label>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {/* STEP 3/4: TUTTI GLI SPAZI & TUTTE LE CROCETTE */}
          {hasAnalyzed && fields.length > 0 ? (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <h2 className="text-sm font-bold text-slate-900">
                      {signaturesEnabled ? "4" : "3"}. Verifica e modifica i campi compilati
                    </h2>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                    {filledActiveTextCount}/{activeTextFields.length} campi ·{" "}
                    {checkedCheckboxCount}/{checkboxFields.length} crocette [X]
                  </span>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={cn(
                      "h-full transition-all duration-300",
                      completionPercent === 100
                        ? "bg-emerald-500"
                        : "bg-primary-500",
                    )}
                    style={{ width: `${completionPercent}%` }}
                  />
                </div>
              </div>

              {/* Banner rapido Garante se il PDF presenta spazi Garante / Terzi */}
              {guarantorFields.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-950">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" />
                    <span>
                      Rilevati <strong>{guarantorFields.length} spazi Garante/Terzi</strong> sul modulo. Vuoi compilarli?
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleAllGuarantorFields(true)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                        anyGuarantorFieldEnabled
                          ? "bg-amber-700 text-white"
                          : "border border-amber-300 bg-white text-amber-900 hover:bg-amber-100",
                      )}
                    >
                      Sì, compila Garante
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleAllGuarantorFields(false)}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                        !anyGuarantorFieldEnabled
                          ? "bg-slate-800 text-white"
                          : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                      )}
                    >
                      No, lascia vuoti
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Tab filtro spazi e crocette */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["ALL", `Tutti (${fields.length})`],
                    [
                      "MANUAL_REVIEW",
                      `A tua scelta (${manualReviewFieldsCount})`,
                    ],
                    ["CHECKBOXES", `Crocette [X] (${checkboxFields.length})`],
                    ["Richiedente", "Richiedente"],
                    ...(fields.some((f) => f.category === "Cointestatario")
                      ? ([["Cointestatario", "Cointestatario"]] as const)
                      : []),
                    ...(guarantorFields.length > 0
                      ? ([
                          [
                            "Garante & Terzi",
                            `Garante (${guarantorFields.length})`,
                          ],
                        ] as const)
                      : []),
                    ["IMMOBILE_MUTUO", "Mutuo & Immobile"],
                  ] as const
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFieldFilter(tab)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-[11px] font-semibold transition",
                      fieldFilter === tab
                        ? tab === "MANUAL_REVIEW"
                          ? "bg-amber-600 text-white"
                          : "bg-primary-600 text-white"
                        : tab === "MANUAL_REVIEW" && manualReviewFieldsCount > 0
                          ? "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="max-h-96 space-y-2 overflow-y-auto pr-1 text-xs">
                {filteredFields.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500">
                    Nessuno spazio o crocetta in questo filtro.
                  </p>
                ) : (
                  filteredFields.map((field) => {
                    const isEnabled = field.enabled !== false;
                    const checked = isCheckboxChecked(field);
                    const isOverlay = field.source === "overlay";
                    const isComb =
                      field.kind !== "checkbox" &&
                      (field.layout === "comb" ||
                        Boolean(field.boxCount && field.boxCount >= 2));
                    const isSelectedOnCanvas =
                      selectedCanvasItemId === field.id &&
                      viewerTab === "canvas";

                    return (
                      <div
                        key={field.id}
                        className={cn(
                          "rounded-xl border p-2.5 transition",
                          isSelectedOnCanvas
                            ? "border-primary-500 bg-primary-50/50 ring-1 ring-primary-400"
                            : !isEnabled
                              ? "border-slate-200 bg-slate-100/70 opacity-65"
                              : field.needsManualReview
                                ? "border-amber-200 bg-amber-50/40"
                                : "border-slate-100 bg-slate-50/70",
                        )}
                      >
                        <div className="mb-1.5 flex items-center justify-between gap-1.5">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isEnabled}
                              onChange={(e) =>
                                handleFieldEnabledToggle(
                                  field.id,
                                  e.target.checked,
                                )
                              }
                              title="Spunta per compilare questo spazio sul PDF, togli la spunta per lasciarlo in bianco"
                              className="h-3.5 w-3.5 rounded accent-emerald-600"
                            />
                            <span
                              className={cn(
                                "truncate font-semibold",
                                isEnabled
                                  ? "text-slate-900"
                                  : "text-slate-500 line-through",
                              )}
                            >
                              {field.label}
                            </span>
                          </label>

                          <div className="flex shrink-0 items-center gap-1">
                            {isOverlay && field.kind === "text" && isEnabled ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const nextFields = fields.map((f) => {
                                    if (f.id !== field.id) return f;
                                    if (isComb) {
                                      return {
                                        ...f,
                                        layout: "line" as const,
                                        boxCount: undefined,
                                        charPositions: undefined,
                                      };
                                    }
                                    return {
                                      ...f,
                                      layout: "comb" as const,
                                      boxCount: Math.max(
                                        2,
                                        Math.min(
                                          35,
                                          f.value.trim().length || 16,
                                        ),
                                      ),
                                      charPositions: undefined,
                                    };
                                  });
                                  setFields(nextFields);
                                  setHasDirtyEdits(true);
                                }}
                                title="Distribuisci un carattere per casella (es. Codice Fiscale, Data, IBAN)"
                                className={cn(
                                  "inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold transition",
                                  isComb
                                    ? "bg-indigo-600 text-white"
                                    : "border border-slate-200 bg-white text-slate-600 hover:border-indigo-400",
                                )}
                              >
                                <Grid className="h-2.5 w-2.5" />
                                {isComb
                                  ? `${field.boxCount || 16} caselle`
                                  : "Caselle"}
                              </button>
                            ) : null}

                            {isOverlay &&
                            isEnabled &&
                            rasterizedPages.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setViewerTab("canvas");
                                  setSelectedCanvasItemId(field.id);
                                }}
                                title="Evidenzia e trascina questo campo direttamente sopra la pagina PDF"
                                className="inline-flex items-center gap-0.5 rounded border border-primary-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-primary-700 hover:bg-primary-50"
                              >
                                <Move className="h-2.5 w-2.5" />
                                Sposta
                              </button>
                            ) : null}

                            <span className="text-[10px] text-slate-400">
                              {field.page
                                ? `P.${field.page}`
                                : field.category === "Firma & Data" &&
                                    !signaturesEnabled
                                  ? "Luogo & Data"
                                  : field.category}
                            </span>
                          </div>
                        </div>

                        {field.reviewReason && isEnabled ? (
                          <p className="mb-1.5 text-[10px] font-medium text-amber-800">
                            • {field.reviewReason}
                          </p>
                        ) : null}

                        {field.kind === "checkbox" ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleFieldCheckboxToggle(field.id, !checked)
                              }
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition",
                                isEnabled && checked
                                  ? "border-primary-600 bg-primary-600 text-white shadow-xs"
                                  : "border-slate-300 bg-white text-slate-700 hover:border-primary-400",
                              )}
                            >
                              {isEnabled && checked ? (
                                <>
                                  <CheckSquare className="h-3.5 w-3.5" />
                                  Crocetta Barrata [X]
                                </>
                              ) : (
                                <>
                                  <Square className="h-3.5 w-3.5 text-slate-400" />
                                  Lascia casella vuota [ ]
                                </>
                              )}
                            </button>
                            {isOverlay && isEnabled && checked ? (
                              <div
                                title="Dimensione crocetta in punti PDF (anteprima live)"
                                className="inline-flex h-7 items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-1.5 text-[10px] font-semibold text-slate-700"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleFieldFontSizeStep(field, -0.5)
                                  }
                                  className="rounded px-1 hover:bg-slate-100"
                                >
                                  -
                                </button>
                                <span className="min-w-[30px] text-center font-mono">
                                  {getFieldEffectivePtForList(field).toFixed(1)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleFieldFontSizeStep(field, 0.5)
                                  }
                                  className="rounded px-1 hover:bg-slate-100"
                                >
                                  +
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ) : field.options && field.options.length > 0 ? (
                          <select
                            value={field.value}
                            disabled={!isEnabled}
                            onChange={(e) =>
                              handleFieldValueChange(field.id, e.target.value)
                            }
                            className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900 disabled:bg-slate-100"
                          >
                            <option value="">-- Lascia vuoto / Seleziona --</option>
                            {field.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={field.value}
                              disabled={!isEnabled}
                              placeholder={
                                isEnabled
                                  ? `Scrivi qui per riempire "${field.label}"...`
                                  : "Spazio disattivato — rimarrà vuoto sul PDF"
                              }
                              onChange={(e) =>
                                handleFieldValueChange(field.id, e.target.value)
                              }
                              className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 focus:border-primary-500 focus:outline-none disabled:bg-slate-100"
                            />
                            {isComb && isEnabled ? (
                              <input
                                type="number"
                                min={2}
                                max={50}
                                value={field.boxCount || 16}
                                title="Numero di caselle stampate sul modulo"
                                onChange={(e) => {
                                  const cnt = Math.max(
                                    2,
                                    Math.min(50, Number(e.target.value) || 2),
                                  );
                                  const nextFields = fields.map((f) =>
                                    f.id === field.id
                                      ? {
                                          ...f,
                                          layout: "comb" as const,
                                          boxCount: cnt,
                                          charPositions: undefined,
                                        }
                                      : f,
                                  );
                                  setFields(nextFields);
                                  setHasDirtyEdits(true);
                                }}
                                className="h-8 w-12 rounded-lg border border-indigo-200 bg-indigo-50 px-1 text-center text-xs font-bold text-indigo-900"
                              />
                            ) : null}
                            {isEnabled ? (
                              <div
                                title="Grandezza testo in punti PDF (si aggiorna subito)"
                                className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-lg border border-slate-200 bg-white px-1.5 text-[10px] font-semibold text-slate-700"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleFieldFontSizeStep(field, -0.5)
                                  }
                                  className="rounded px-1 py-0.5 hover:bg-slate-100"
                                >
                                  -
                                </button>
                                <span className="min-w-[28px] text-center font-mono">
                                  {getFieldEffectivePtForList(field).toFixed(1)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleFieldFontSizeStep(field, 0.5)
                                  }
                                  className="rounded px-1 py-0.5 hover:bg-slate-100"
                                >
                                  +
                                </button>
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <Button
                type="button"
                variant={hasDirtyEdits ? "default" : "outline"}
                disabled={isBusy}
                onClick={() => triggerInstantRender({ silent: false })}
                className={cn(
                  "h-10 w-full gap-1.5 text-xs font-bold",
                  hasDirtyEdits
                    ? "bg-primary-600 text-white hover:bg-primary-700"
                    : "",
                )}
              >
                {isRendering ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Aggiornamento PDF...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Applica modifiche all&apos;anteprima
                  </>
                )}
              </Button>
            </div>
          ) : null}
        </div>

        {/* Colonna Destra: Posizionamento sul PDF + Anteprima PDF Finale + Salva in Pratica */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              {hasAnalyzed && rasterizedPages.length > 0 ? (
                <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setViewerTab("canvas")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition",
                      viewerTab === "canvas"
                        ? "bg-white text-primary-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    <Move className="h-3.5 w-3.5" />
                    Posiziona sul PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (hasDirtyEdits) {
                        triggerInstantRender({
                          switchToPdfPreview: true,
                          silent: true,
                        });
                      } else {
                        setViewerTab("pdf");
                      }
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition",
                      viewerTab === "pdf"
                        ? "bg-white text-emerald-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Anteprima PDF Finale
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 truncate">
                  <FileCheck className="h-4 w-4 shrink-0 text-primary-600" />
                  <span className="truncate text-xs font-bold text-slate-800">
                    {compiledPdfUrl
                      ? `Compilato: ${pdfFileName}`
                      : pdfFileName
                        ? `Originale: ${pdfFileName}`
                        : "Nessun documento aperto"}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasDirtyEdits && viewerTab === "pdf" ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => triggerInstantRender({ silent: false })}
                  disabled={isBusy}
                  className="h-9 bg-amber-600 px-3 text-xs font-bold text-white hover:bg-amber-700"
                >
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  Applica modifiche
                </Button>
              ) : null}

              {/* Salvataggio diretto nella cartella della Pratica */}
              {hasAnalyzed && selectedClientId ? (
                <div className="flex items-center gap-1 rounded-xl border border-primary-200 bg-primary-50/70 p-1">
                  <select
                    value={selectedTargetFolder}
                    onChange={(e) => setSelectedTargetFolder(e.target.value)}
                    disabled={isSavingToPractice}
                    title="Cartella della pratica in cui salvare il PDF compilato"
                    className="h-7 max-w-[160px] truncate rounded-lg border border-primary-200 bg-white px-2 text-[11px] font-bold text-slate-800 focus:outline-none"
                  >
                    {targetFolders.map((folder) => (
                      <option key={folder} value={folder}>
                        Cartella: {folder}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSavingToPractice || isBusy}
                    onClick={() => void handleSaveToPracticeFolder()}
                    title="Rigenera il PDF con le posizioni attuali e lo salva direttamente nella cartella cliente su Prontopratica"
                    className="h-7 gap-1.5 rounded-lg bg-primary-600 px-3 text-[11px] font-bold text-white hover:bg-primary-700"
                  >
                    {isSavingToPractice ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Salvataggio...
                      </>
                    ) : (
                      <>
                        <Save className="h-3.5 w-3.5" />
                        Salva in Pratica
                      </>
                    )}
                  </Button>
                </div>
              ) : null}

              {hasAnalyzed ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleDownloadFinalPdf()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-500 active:scale-95 disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  <span>Scarica PDF</span>
                </button>
              ) : null}
            </div>
          </div>

          {lastSavedInfo ? (
            <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
              <div className="flex items-center gap-2">
                <FolderCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Documento salvato nella pratica:{" "}
                  <strong>{lastSavedInfo.subfolder}</strong> /{" "}
                  <strong>{lastSavedInfo.fileName}</strong>
                </span>
              </div>
              <a
                href={`/dashboard/files/${selectedClientId}`}
                className="font-bold text-emerald-800 underline hover:text-emerald-950"
              >
                Apri cartella pratica →
              </a>
            </div>
          ) : null}

          {hasAnalyzed &&
          viewerTab === "canvas" &&
          rasterizedPages.length > 0 ? (
            <InteractivePdfCanvasEditor
              pages={rasterizedPages}
              fields={fields}
              signatureSlots={signatureSlots}
              selectedItemId={selectedCanvasItemId}
              onSelectItem={setSelectedCanvasItemId}
              onFieldsChange={(nextFields, immediate) => {
                setFields(nextFields);
                if (immediate) {
                  triggerInstantRender({
                    overrideFields: nextFields,
                    silent: true,
                  });
                } else {
                  setHasDirtyEdits(true);
                }
              }}
              onSignatureSlotsChange={(nextSlots, immediate) => {
                setSignatureSlots(nextSlots);
                if (immediate) {
                  triggerInstantRender({
                    overrideSlots: nextSlots,
                    silent: true,
                  });
                } else {
                  setHasDirtyEdits(true);
                }
              }}
              onApplyAndPreviewPdf={() =>
                triggerInstantRender({
                  switchToPdfPreview: true,
                  silent: false,
                })
              }
              isRendering={isRendering}
              signaturesEnabled={signaturesEnabled}
              signaturePreviews={{
                applicant: applicantSig.previewDataUrl || undefined,
                co_applicant: coApplicantSig.previewDataUrl || undefined,
                guarantor: guarantorSig.previewDataUrl || undefined,
              }}
            />
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!isDraggingOverViewer) setIsDraggingOverViewer(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingOverViewer(false);
              }}
              onDrop={handleViewerDrop}
              className={cn(
                "relative flex min-h-[320px] w-full items-center justify-center overflow-hidden rounded-2xl border bg-white shadow-sm transition-all duration-200 sm:min-h-[680px]",
                isDraggingOverViewer
                  ? "border-2 border-dashed border-primary-400 bg-primary-50/40 ring-4 ring-primary-500/15"
                  : "border-slate-200",
              )}
            >
              {isDraggingOverViewer ? (
                <div className="pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center bg-white/90 p-6 text-slate-900 backdrop-blur-xs">
                  <Upload className="mb-3 h-14 w-14 animate-bounce text-primary-600" />
                  <p className="text-base font-bold text-slate-900">
                    Rilascia qui qualsiasi modulo PDF
                  </p>
                  <p className="mt-1 max-w-sm text-center text-xs text-slate-600">
                    I campi e le caselle verranno compilati con i dati già presenti nella pratica.
                  </p>
                </div>
              ) : null}

              {currentIframeSrc ? (
                <iframe
                  key={currentIframeSrc}
                  title="Anteprima PDF Compilatore"
                  src={currentIframeSrc}
                  className="h-[780px] w-full bg-white"
                />
              ) : (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="group flex cursor-pointer flex-col items-center justify-center p-8 text-center"
                >
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 transition group-hover:border-primary-200 group-hover:bg-primary-50">
                    <FileText className="h-7 w-7 text-slate-400 transition group-hover:text-primary-600" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900">
                    Trascina qui un modulo PDF o sceglilo dalle cartelle della pratica
                  </p>
                  <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">
                    Incrocia i documenti delle cartelle e la Relazione Broker, compila automaticamente spazi e caselle e ti permette di salvare il PDF direttamente nella cartella cliente.
                  </p>
                  <div className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-2xs transition group-hover:border-primary-300 group-hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5 text-primary-600" />
                    Sfoglia PDF dal computer
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
