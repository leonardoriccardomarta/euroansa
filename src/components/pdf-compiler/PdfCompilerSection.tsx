"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  FileText,
  Sparkles,
  Upload,
  Download,
  User,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ChevronDown,
  RefreshCw,
  FileCheck,
  Building,
  CreditCard,
  Percent,
  Check,
  Edit3,
  Phone,
  Mail,
  Home,
  FileBadge,
  Calendar,
  MapPin,
  Landmark,
  BadgeCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  getClientFoldersForCompilerAction,
  getPracticeDossierAction,
  compilePdfUniversalAction,
  type ClientFolderSummary,
} from "@/actions/pdf-compiler";
import type { PracticeMasterDossier } from "@/lib/pdf/dossier-aggregator";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Template mock / predefiniti pronti per test immediato
const PRESET_TEMPLATES = [
  {
    id: "idd_euroansa",
    name: "Allegato 3/4 IDD Euroansa (AcroForm)",
    description: "Modulo informativo intermediario assicurativo con campi compilabili nativi",
    type: "acroform",
  },
  {
    id: "consap_prima_casa",
    name: "Modulo CONSAP Fondo Prima Casa (AcroForm)",
    description: "Accesso al fondo di garanzia statale per giovani under 36 e acquisto prima casa",
    type: "acroform",
  },
  {
    id: "banca_questionario",
    name: "Questionario Anagrafico & Reddituale Mutuo",
    description: "Modulo statico/scansione compilato con overlay coordinate cartesiane 72pt",
    type: "static",
  },
];

export function PdfCompilerSection({
  initialApplicationId,
}: {
  initialApplicationId?: string;
}) {
  const [clients, setClients] = useState<ClientFolderSummary[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);
  const [selectedClientId, setSelectedClientId] = useState<string>(initialApplicationId || "");
  const [clientSearch, setClientSearch] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);

  // Dossier Master Pratica caricato istantaneamente da Postgres
  const [dossier, setDossier] = useState<PracticeMasterDossier | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);

  // File PDF caricato (Blob o File per streaming diretto)
  const [pdfFileName, setPdfFileName] = useState<string>("");
  const [selectedPdfBlob, setSelectedPdfBlob] = useState<Blob | File | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);

  // Esito compilazione
  const [compiledPdfUrl, setCompiledPdfUrl] = useState<string | null>(null);
  const [compiledFields, setCompiledFields] = useState<Record<string, string>>({});
  const [compileMethod, setCompileMethod] = useState<"acroform" | "overlay" | null>(null);
  const [compileCount, setCompileCount] = useState<number>(0);

  // Override manuali sui campi compilati
  const [manualOverrides, setManualOverrides] = useState<Record<string, string>>({});
  const [isEditingOverrides, setIsEditingOverrides] = useState(false);

  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // 1. Carica lista cartelle clienti
  useEffect(() => {
    let mounted = true;
    getClientFoldersForCompilerAction()
      .then((data) => {
        if (!mounted) return;
        setClients(data);
        setLoadingClients(false);
        if (!selectedClientId && data.length > 0) {
          if (initialApplicationId && data.some((c) => c.id === initialApplicationId)) {
            setSelectedClientId(initialApplicationId);
          } else {
            setSelectedClientId(data[0].id);
          }
        }
      })
      .catch((err) => {
        console.error("Failed to load client folders:", err);
        if (mounted) setLoadingClients(false);
      });
    return () => {
      mounted = false;
    };
  }, [initialApplicationId]);

  // 2. Recupero istantaneo PracticeMasterDossier quando cambia cliente
  useEffect(() => {
    if (!selectedClientId) {
      setDossier(null);
      return;
    }
    setLoadingDossier(true);
    getPracticeDossierAction(selectedClientId)
      .then((res) => {
        setLoadingDossier(false);
        if (res.ok) {
          setDossier(res.dossier);
        } else {
          toast.error(res.error || "Errore recupero dossier pratica");
        }
      })
      .catch((err) => {
        setLoadingDossier(false);
        console.error("Failed to load master dossier:", err);
      });
  }, [selectedClientId]);

  // Chiudi dropdown al click esterno
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const selectedClient = useMemo(() => {
    return clients.find((c) => c.id === selectedClientId);
  }, [clients, selectedClientId]);

  const filteredClients = useMemo(() => {
    if (!clientSearch.trim()) return clients;
    const q = clientSearch.toLowerCase().trim();
    return clients.filter(
      (c) =>
        c.clientName.toLowerCase().includes(q) ||
        (c.clientFiscalCode && c.clientFiscalCode.toLowerCase().includes(q)) ||
        (c.coApplicantName && c.coApplicantName.toLowerCase().includes(q)),
    );
  }, [clients, clientSearch]);

  // Drag & drop sul viewer di destra
  const [isDraggingOverViewer, setIsDraggingOverViewer] = useState(false);

  const processSelectedPdf = (file: File | Blob, name: string) => {
    setSelectedPdfBlob(file);
    setPdfFileName(name);
    setCompiledPdfUrl(null);
    setCompiledFields({});
    setCompileMethod(null);
    setCompileCount(0);

    const blobUrl = URL.createObjectURL(file);
    setPdfPreviewUrl(blobUrl);
    toast.success(`Modulo PDF caricato: ${name}`);
  };

  // Upload file PDF dall'utente (memorizza il File direttamente senza overhead base64)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Seleziona un file PDF valido");
      return;
    }
    processSelectedPdf(file, file.name);
  };

  const handleViewerDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOverViewer(false);

    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      toast.error("Trascina un file PDF valido (AcroForm o modulo compilabile)");
      return;
    }
    processSelectedPdf(file, file.name);
  };

  const handleViewerDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingOverViewer) setIsDraggingOverViewer(true);
  };

  const handleViewerDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOverViewer(false);
  };

  // Creazione di un PDF di esempio al volo se l'utente sceglie un preset
  const handleSelectPreset = async (presetId: string) => {
    startTransition(async () => {
      try {
        const { PDFDocument, rgb, StandardFonts } = await import("pdf-lib");
        const doc = await PDFDocument.create();
        const page = doc.addPage([595.28, 841.89]); // A4
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

        if (presetId === "idd_euroansa") {
          // Template AcroForm nativo IDD
          page.drawText("EUROANSA - MODULO IDD / INFORMATIVA INTERMEDIARIO", {
            x: 50,
            y: 790,
            size: 13,
            font: fontBold,
            color: rgb(0.1, 0.2, 0.4),
          });
          page.drawText("Compilazione automatica dati richiedente e operazione creditizia:", {
            x: 50,
            y: 765,
            size: 9,
            font,
            color: rgb(0.3, 0.3, 0.3),
          });

          const form = doc.getForm();

          page.drawText("Nome e Cognome:", { x: 50, y: 720, size: 9, font });
          form.createTextField("richiedente_nome_cognome").addToPage(page, { x: 170, y: 710, width: 360, height: 20 });

          page.drawText("Codice Fiscale:", { x: 50, y: 680, size: 9, font });
          form.createTextField("codice_fiscale").addToPage(page, { x: 170, y: 670, width: 180, height: 20 });

          page.drawText("Cellulare (reale):", { x: 50, y: 640, size: 9, font });
          form.createTextField("telefono").addToPage(page, { x: 170, y: 630, width: 180, height: 20 });

          page.drawText("Email verificata:", { x: 50, y: 600, size: 9, font });
          form.createTextField("email").addToPage(page, { x: 170, y: 590, width: 250, height: 20 });

          page.drawText("Comune Residenza:", { x: 50, y: 560, size: 9, font });
          form.createTextField("comune_residenza").addToPage(page, { x: 170, y: 550, width: 180, height: 20 });

          page.drawText("Importo Mutuo (€):", { x: 50, y: 520, size: 9, font });
          form.createTextField("importo_mutuo").addToPage(page, { x: 170, y: 510, width: 140, height: 20 });

          page.drawText("Luogo e Data Firma:", { x: 50, y: 480, size: 9, font });
          form.createTextField("luogo_firma").addToPage(page, { x: 170, y: 470, width: 140, height: 20 });
          form.createTextField("data_firma").addToPage(page, { x: 320, y: 470, width: 120, height: 20 });

          setPdfFileName("Modulo_IDD_Euroansa_AcroForm.pdf");
        } else if (presetId === "consap_prima_casa") {
          // Template CONSAP Fondo Prima Casa
          page.drawText("FONDO DI GARANZIA PRIMA CASA (CONSAP) - DOMANDA DI ACCESSO", {
            x: 50,
            y: 790,
            size: 12,
            font: fontBold,
            color: rgb(0.1, 0.3, 0.2),
          });
          page.drawText("Modulo per l'accesso prioritario Fondo Prima Casa (under 36 / giovani coppie)", {
            x: 50,
            y: 765,
            size: 9,
            font,
            color: rgb(0.3, 0.3, 0.3),
          });

          const form = doc.getForm();

          page.drawText("Richiedente:", { x: 50, y: 720, size: 9, font });
          form.createTextField("richiedente_nome_cognome").addToPage(page, { x: 170, y: 710, width: 360, height: 20 });

          page.drawText("Codice Fiscale:", { x: 50, y: 680, size: 9, font });
          form.createTextField("codice_fiscale").addToPage(page, { x: 170, y: 670, width: 180, height: 20 });

          page.drawText("Finalità: Acquistare", { x: 50, y: 640, size: 9, font });
          const cbAcquisto = form.createCheckBox("finalita_acquistare");
          cbAcquisto.addToPage(page, { x: 170, y: 638, width: 14, height: 14 });

          page.drawText("Categoria Prioritaria: Under 36", { x: 50, y: 600, size: 9, font });
          const cbUnder36 = form.createCheckBox("giovane_under_36");
          cbUnder36.addToPage(page, { x: 220, y: 598, width: 14, height: 14 });

          page.drawText("Prezzo Acquisto Imm.:", { x: 50, y: 560, size: 9, font });
          form.createTextField("prezzo_acquisto").addToPage(page, { x: 170, y: 550, width: 140, height: 20 });

          page.drawText("Luogo e Data Firma:", { x: 50, y: 520, size: 9, font });
          form.createTextField("luogo_firma").addToPage(page, { x: 170, y: 510, width: 120, height: 20 });
          form.createTextField("data_firma").addToPage(page, { x: 300, y: 510, width: 120, height: 20 });

          setPdfFileName("Domanda_Fondo_Prima_Casa_CONSAP.pdf");
        } else {
          // Template Statico con righe di puntini
          page.drawText("QUESTIONARIO MUTUO & REDDITO (PDF STATICO SCANSIONE)", {
            x: 50,
            y: 790,
            size: 13,
            font: fontBold,
            color: rgb(0.1, 0.1, 0.2),
          });
          page.drawText("Modulo cartaceo compilato con intelligenza multimodale gemini-3.8-flash:", {
            x: 50,
            y: 765,
            size: 9,
            font,
            color: rgb(0.4, 0.4, 0.4),
          });

          page.drawText("Nome e Cognome: ..........................................................................................", { x: 50, y: 710, size: 10, font });
          page.drawText("Codice Fiscale: ........................................... Data Nascita: .............................", { x: 50, y: 670, size: 10, font });
          page.drawText("Telefono: .................................................... Email: .............................................", { x: 50, y: 630, size: 10, font });
          page.drawText("Netto Mensile Stimato: .............................. Rata Max 35%: ............................", { x: 50, y: 590, size: 10, font });
          page.drawText("Importo Mutuo: ........................................ Valore Immobile: ........................", { x: 50, y: 550, size: 10, font });

          setPdfFileName("Questionario_Bancario_Statico.pdf");
        }

        const bytes = await doc.save();
        const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
        setSelectedPdfBlob(blob);
        setPdfPreviewUrl(URL.createObjectURL(blob));
        setCompiledPdfUrl(null);
        setCompiledFields({});
        setCompileMethod(null);
        setCompileCount(0);
        toast.success(`Caricato template: ${presetId}`);
      } catch (err) {
        console.error("Preset creation failed:", err);
        toast.error("Impossibile caricare il template");
      }
    });
  };

  // Esecuzione Compilazione Universale con FormData
  const handleCompile = () => {
    if (!selectedClientId) {
      toast.error("Seleziona una cartella cliente");
      return;
    }
    if (!selectedPdfBlob) {
      toast.error("Carica un file PDF da compilare o scegli un template");
      return;
    }

    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.append("applicationId", selectedClientId);
        fd.append("fileName", pdfFileName || "modulo.pdf");
        fd.append("file", selectedPdfBlob, pdfFileName || "modulo.pdf");
        if (Object.keys(manualOverrides).length > 0) {
          fd.append("manualOverrides", JSON.stringify(manualOverrides));
        }

        const res = await compilePdfUniversalAction(fd);

        if (!res.ok) {
          toast.error(res.message || "Errore durante la compilazione");
          return;
        }

        const byteChars = atob(res.pdfBase64);
        const byteNumbers = new Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) {
          byteNumbers[i] = byteChars.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: "application/pdf" });
        const blobUrl = URL.createObjectURL(blob);

        setCompiledPdfUrl(blobUrl);
        setCompiledFields(res.filledFields);
        setCompileMethod(res.method);
        setCompileCount(res.count);

        toast.success(
          res.method === "acroform"
            ? `Compilati ${res.count} campi interattivi nativi con flatten()`
            : `Posizionati ${res.count} campi via overlay coordinate!`,
        );
      } catch (err) {
        console.error("Compilation error:", err);
        toast.error("Errore durante l'elaborazione del PDF");
      }
    });
  };

  const currentIframeSrc = compiledPdfUrl || pdfPreviewUrl;

  return (
    <div className="flex flex-col gap-6">
      {/* Header Workspace */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-600 border border-primary-100">
              <Sparkles className="h-5 w-5 animate-pulse" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight">
                Compilatore Moduli PDF & Dossier Master
              </h1>
              <p className="text-xs text-slate-500">
                Aggregatore multi-fonte Postgres con motore di compilazione resiliente gemini-3.8-flash (CONSAP, IDD, Polizze).
              </p>
            </div>
          </div>
        </div>

        {/* Status Pill Badge */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            PostgreSQL Multi-Source Cache (Zero R2 a caldo)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-primary-200 bg-primary-50 px-3 py-1.5 font-medium text-primary-800">
            <Sparkles className="h-3.5 w-3.5 text-primary-600" />
            gemini-3.8-flash: AcroForms & 72pt Overlay
          </span>
        </div>
      </div>

      {/* Controlli Operativi Principali */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Sezione Sinistra: Selettore Cliente & Dossier Master Estratto */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          {/* Card Selettore Cartella Cliente */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              1. Seleziona Cartella Cliente
            </label>
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                disabled={loadingClients || isPending}
                onClick={() => setDropdownOpen((prev) => !prev)}
                className="flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-800 shadow-xs transition hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <div className="flex items-center gap-2.5 truncate">
                  <User className="h-4 w-4 shrink-0 text-primary-600" />
                  {loadingClients ? (
                    <span className="text-slate-400">Caricamento pratiche...</span>
                  ) : selectedClient ? (
                    <span className="truncate">
                      {selectedClient.clientName}
                      {selectedClient.clientFiscalCode ? ` · ${selectedClient.clientFiscalCode}` : ""}
                    </span>
                  ) : (
                    <span className="text-slate-400">Seleziona cartella...</span>
                  )}
                </div>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
              </button>

              {dropdownOpen && (
                <div className="absolute left-0 top-full z-50 mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-2 shadow-xl animate-in fade-in-0 zoom-in-95">
                  <div className="relative mb-2">
                    <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Cerca cliente per nome o CF..."
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 focus:border-primary-500 focus:bg-white focus:outline-none"
                      autoFocus
                    />
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-1">
                    {filteredClients.length === 0 ? (
                      <p className="p-3 text-center text-xs text-slate-500">Nessun cliente trovato</p>
                    ) : (
                      filteredClients.map((c) => {
                        const isSel = c.id === selectedClientId;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedClientId(c.id);
                              setDropdownOpen(false);
                              setCompiledPdfUrl(null);
                              setCompiledFields({});
                            }}
                            className={cn(
                              "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition",
                              isSel
                                ? "bg-primary-50 font-semibold text-primary-800"
                                : "text-slate-700 hover:bg-slate-100",
                            )}
                          >
                            <div className="truncate">
                              <p className="truncate font-semibold text-slate-900">{c.clientName}</p>
                              <p className="text-xs text-slate-500">
                                {c.clientFiscalCode || "Senza CF"} · {c.statusLabel}
                              </p>
                            </div>
                            {isSel ? <Check className="h-4 w-4 shrink-0 text-primary-600" /> : null}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Dossier Master Contextual Summary */}
            {loadingDossier ? (
              <div className="mt-4 flex items-center justify-center p-6 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary-600" />
                Aggregazione Dossier Master da PostgreSQL in corso...
              </div>
            ) : dossier ? (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <BadgeCheck className="h-4 w-4 text-emerald-600" />
                    <span>Dossier Master Pratica</span>
                  </div>
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    {dossier.loan.isUnder36 ? "Under 36 (Fondo Prima Casa)" : "Standard"}
                  </span>
                </div>

                {/* Sezione Contatti Verificati */}
                <div className="space-y-1.5 rounded-lg bg-white p-2.5 border border-slate-100">
                  <div className="flex items-center gap-1 font-semibold text-slate-800 text-[11px]">
                    <Phone className="h-3 w-3 text-primary-600" />
                    <span>Contatti Verificati:</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-slate-600 text-[11px]">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Cellulare:</span>
                      <p className="font-mono font-bold text-slate-800">
                        {dossier.applicant.phone || (selectedClient?.phone && selectedClient.phone.trim() ? selectedClient.phone : "Non presente")}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Email reale:</span>
                      <p className="font-medium text-slate-800 truncate" title={dossier.applicant.email || selectedClient?.clientEmail}>
                        {dossier.applicant.email && !dossier.applicant.email.toLowerCase().includes("prontopratica.local")
                          ? dossier.applicant.email
                          : selectedClient?.clientEmail && !selectedClient.clientEmail.toLowerCase().includes("prontopratica.local")
                            ? selectedClient.clientEmail
                            : "Non presente"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Sezione Anagrafica & Documento */}
                <div className="space-y-1.5 rounded-lg bg-white p-2.5 border border-slate-100 text-[11px]">
                  <div className="flex items-center gap-1 font-semibold text-slate-800">
                    <FileBadge className="h-3 w-3 text-indigo-600" />
                    <span>Anagrafica & Documento:</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-slate-600">
                    <div>
                      <span className="text-[10px] text-slate-400 block">CF / Nascita:</span>
                      <p className="font-mono font-bold text-slate-800">{dossier.applicant.fiscalCode || selectedClient?.clientFiscalCode || "-"}</p>
                      <p className="text-[10px] text-slate-500">
                        {dossier.applicant.birthDate} {dossier.applicant.birthPlace ? `(${dossier.applicant.birthPlace})` : ""}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Documento Identità:</span>
                      <p className="font-medium text-slate-800">
                        {dossier.applicant.identityDocument.number
                          ? `${dossier.applicant.identityDocument.type} ${dossier.applicant.identityDocument.number}`
                          : "Non allegato"}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {dossier.applicant.identityDocument.issuedBy ? `Ril: ${dossier.applicant.identityDocument.issuedBy}` : ""}
                        {dossier.applicant.identityDocument.expiryDate ? ` · Scad: ${dossier.applicant.identityDocument.expiryDate}` : ""}
                      </p>
                    </div>
                    <div className="col-span-2">
                      <span className="text-[10px] text-slate-400 block">Residenza Anagrafica:</span>
                      <p className="font-medium text-slate-800">{dossier.applicant.residence.fullAddress || "Da documento/dichiarazione"}</p>
                    </div>
                  </div>
                </div>

                {/* Sezione Immobile & Catasto */}
                <div className="space-y-1.5 rounded-lg bg-white p-2.5 border border-slate-100 text-[11px]">
                  <div className="flex items-center gap-1 font-semibold text-slate-800">
                    <Home className="h-3 w-3 text-amber-600" />
                    <span>Immobile & Dati Catastali:</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-slate-600">
                    <div className="col-span-2">
                      <span className="text-[10px] text-slate-400 block">Indirizzo Acquisto:</span>
                      <p className="font-medium text-slate-800">
                        {dossier.property.address
                          ? `${dossier.property.address} ${dossier.property.civicNumber}, ${dossier.property.city} (${dossier.property.province})`.trim()
                          : "In attesa proposta/rogito"}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Prezzo / Valore Immobile:</span>
                      <p className="font-bold text-slate-900">
                        {dossier.property.purchasePrice > 0
                          ? `€ ${dossier.property.purchasePrice.toLocaleString("it-IT")}`
                          : "In valutazione"}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Catasto:</span>
                      <p className="text-[10px] text-slate-700">
                        {dossier.property.cadastralData.foglio
                          ? `Fg. ${dossier.property.cadastralData.foglio} · Part. ${dossier.property.cadastralData.particella || "-"} · Sub. ${dossier.property.cadastralData.subalterno || "-"} (${dossier.property.cadastralData.category})`
                          : "Visura in corso"}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Sezione Mutuo & Operazione */}
                <div className="space-y-1.5 rounded-lg bg-white p-2.5 border border-slate-100 text-[11px]">
                  <div className="flex items-center gap-1 font-semibold text-slate-800">
                    <Landmark className="h-3 w-3 text-emerald-600" />
                    <span>Dati Mutuo & Operazione:</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-slate-600">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Importo Mutuo / LTV:</span>
                      <p className="font-bold text-emerald-800">
                        {dossier.loan.requestedAmount > 0
                          ? `€ ${dossier.loan.requestedAmount.toLocaleString("it-IT")}${dossier.loan.ltvPercentage > 0 ? ` (${dossier.loan.ltvPercentage}%)` : ""}`
                          : "Richiesta da definire"}
                      </p>
                      <p className="text-[10px] text-slate-500">Banca: {dossier.loan.targetBank}</p>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Netto Mensile / Rata Max:</span>
                      <p className="font-medium text-slate-800">
                        {dossier.loan.netMonthlyIncome ? `€ ${dossier.loan.netMonthlyIncome.toFixed(2)}/m` : "Calcolo buste"}
                      </p>
                      <p className="font-bold text-primary-700">
                        {dossier.loan.maxInstallment ? `Rata: € ${dossier.loan.maxInstallment.toFixed(2)}` : "-"}
                      </p>
                    </div>
                    <div className="col-span-2 border-t border-slate-100 pt-1 text-[10px] text-slate-500 flex justify-between">
                      <span>Firma: {dossier.operation.signLocation} - {dossier.operation.signDate}</span>
                      <span>Broker: {dossier.operation.brokerName}</span>
                    </div>
                  </div>
                </div>

                {dossier.coApplicant && (
                  <div className="rounded-lg bg-slate-100/70 p-2 text-[11px] text-slate-700">
                    <span className="font-semibold">Cointestatario:</span> {dossier.coApplicant.fullName} ({dossier.coApplicant.fiscalCode})
                  </div>
                )}
              </div>
            ) : null}
          </div>

          {/* Card Selezione o Caricamento PDF */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              2. Documento PDF Target
            </label>

            {/* Template pronti */}
            <div className="space-y-2 mb-3">
              <span className="text-[11px] font-semibold text-slate-600">Template Rapidi Predefiniti:</span>
              <div className="grid grid-cols-1 gap-2">
                {PRESET_TEMPLATES.map((tmpl) => (
                  <button
                    key={tmpl.id}
                    type="button"
                    onClick={() => handleSelectPreset(tmpl.id)}
                    className="flex flex-col items-start p-3 text-left rounded-xl border border-slate-200 hover:border-primary-400 hover:bg-primary-50/40 transition active:scale-[0.98]"
                  >
                    <span className="font-semibold text-xs text-slate-900">{tmpl.name}</span>
                    <span className="text-[10px] text-slate-500 mt-0.5">{tmpl.description}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Drag & drop o Carica PDF da file */}
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf"
              onChange={handleFileUpload}
              className="hidden"
            />

            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 p-5 text-center cursor-pointer hover:border-primary-500 hover:bg-slate-50 transition"
            >
              <Upload className="h-6 w-6 text-slate-400" />
              <div>
                <p className="text-xs font-bold text-slate-800">
                  {pdfFileName ? pdfFileName : "Carica un PDF dal tuo computer"}
                </p>
                <p className="text-[11px] text-slate-500">
                  Trascina qui o clicca per sfogliare (polizze, questionari, moduli interni)
                </p>
              </div>
            </div>

            {/* Pulsante di Compilazione */}
            <div className="mt-4">
              <Button
                type="button"
                disabled={isPending || !selectedClientId || !selectedPdfBlob}
                onClick={handleCompile}
                className="w-full h-11 gap-2 bg-gradient-to-r from-primary-600 to-indigo-600 text-sm font-bold text-white shadow-md hover:from-primary-500 hover:to-indigo-500 disabled:opacity-50"
              >
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                    <span>Compilazione con gemini-3.8-flash in corso...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 text-amber-300" />
                    <span>Compila Documento PDF</span>
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Riepilogo Campi Valorizzati & Override Manuali */}
          {compileCount > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span className="font-bold text-xs text-slate-900">
                    {compileCount} Campi Compilati ({compileMethod === "acroform" ? "AcroForm Nativo con flatten()" : "Overlay Coordinate 72pt"})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditingOverrides((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 hover:underline"
                >
                  <Edit3 className="h-3 w-3" />
                  {isEditingOverrides ? "Chiudi Modifiche" : "Modifica Valori"}
                </button>
              </div>

              <div className="max-h-56 overflow-y-auto space-y-2 pr-1 text-xs">
                {Object.entries(compiledFields).map(([fKey, fVal]) => (
                  <div key={fKey} className="flex flex-col gap-1 rounded-lg bg-slate-50 p-2 border border-slate-100">
                    <span className="font-mono text-[10px] text-slate-500 truncate">{fKey}</span>
                    {isEditingOverrides ? (
                      <input
                        type="text"
                        value={manualOverrides[fKey] ?? fVal}
                        onChange={(e) =>
                          setManualOverrides((prev) => ({
                            ...prev,
                            [fKey]: e.target.value,
                          }))
                        }
                        className="h-7 w-full rounded border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-primary-500 focus:outline-none"
                      />
                    ) : (
                      <span className="font-semibold text-slate-800">{manualOverrides[fKey] ?? fVal}</span>
                    )}
                  </div>
                ))}
              </div>

              {isEditingOverrides && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCompile}
                  disabled={isPending}
                  className="w-full text-xs font-semibold gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Riapplica Modifiche al PDF
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Sezione Destra: Live Preview & Download Bar */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
            <div className="flex items-center gap-2 truncate">
              <FileCheck className="h-4 w-4 text-primary-600 shrink-0" />
              <span className="text-xs font-bold text-slate-800 truncate">
                {compiledPdfUrl ? `Compilato: ${pdfFileName}` : pdfFileName ? `Anteprima: ${pdfFileName}` : "Nessun documento aperto"}
              </span>
            </div>

            {compiledPdfUrl && (
              <a
                href={compiledPdfUrl}
                download={pdfFileName ? pdfFileName.replace(/\.pdf$/i, "") + "_compilato.pdf" : "documento_compilato.pdf"}
                className="inline-flex h-9 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-500 active:scale-95"
              >
                <Download className="h-4 w-4" />
                <span>Scarica PDF Compilato</span>
              </a>
            )}
          </div>

          {/* Viewer PDF con Drag & Drop Universale */}
          <div
            onDragOver={handleViewerDragOver}
            onDragLeave={handleViewerDragLeave}
            onDrop={handleViewerDrop}
            className={cn(
              "relative min-h-[650px] w-full rounded-2xl border bg-slate-900 shadow-sm overflow-hidden flex items-center justify-center transition-all duration-200",
              isDraggingOverViewer
                ? "border-2 border-dashed border-primary-400 bg-primary-950/40 ring-4 ring-primary-500/20"
                : "border-slate-200",
            )}
          >
            {isDraggingOverViewer && (
              <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-900/80 backdrop-blur-xs text-white p-6 pointer-events-none">
                <Upload className="h-16 w-16 text-primary-400 animate-bounce mb-3" />
                <p className="text-base font-bold text-white">Rilascia qui qualsiasi PDF</p>
                <p className="text-xs text-slate-300 mt-1 text-center max-w-sm">
                  Verranno analizzati i campi AcroForm o coordinate 72pt per la compilazione automatica con il Dossier Master
                </p>
              </div>
            )}

            {currentIframeSrc ? (
              <iframe
                key={currentIframeSrc}
                title="Anteprima PDF Compilatore"
                src={currentIframeSrc}
                className="h-[750px] w-full bg-white"
              />
            ) : (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center justify-center p-8 text-center text-slate-400 cursor-pointer group"
              >
                <div className="h-16 w-16 rounded-2xl bg-slate-800 flex items-center justify-center mb-4 group-hover:bg-slate-700 transition">
                  <FileText className="h-8 w-8 text-slate-400 group-hover:text-primary-400 transition" />
                </div>
                <p className="text-sm font-semibold text-slate-200">Trascina qui qualsiasi modulo PDF</p>
                <p className="text-xs text-slate-400 max-w-sm mt-1.5 leading-relaxed">
                  Trascina qualsiasi documento arbitrario in quest&apos;area (o clicca per sfogliare). Il motore estrarrà tutti i campi AcroForm o cartacei e li compilerà istantaneamente dal Dossier Master.
                </p>
                <div className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-[11px] font-medium text-slate-300 group-hover:border-slate-600 transition">
                  <Upload className="h-3.5 w-3.5 text-primary-400" />
                  Sfoglia PDF dal computer
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
