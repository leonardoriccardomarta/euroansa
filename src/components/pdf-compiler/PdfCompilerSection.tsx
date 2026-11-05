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
  ExternalLink,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import {
  getClientFoldersForCompilerAction,
  getMasterRecordForCompilerAction,
  compilePdfUniversalAction,
  type ClientFolderSummary,
  type ClientMasterRecord,
} from "@/actions/pdf-compiler";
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
    id: "banca_questionario",
    name: "Questionario Anagrafico & Reddituale Mutuo",
    description: "Modulo bancario con coordinate anagrafiche, reddito e garanzie",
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

  // Master record cliente caricato istantaneamente da Postgres
  const [masterRecord, setMasterRecord] = useState<ClientMasterRecord | null>(null);
  const [loadingMaster, setLoadingMaster] = useState(false);

  // File PDF caricato
  const [pdfFileName, setPdfFileName] = useState<string>("");
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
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

  // 2. Recupero istantaneo Master Record quando cambia cliente
  useEffect(() => {
    if (!selectedClientId) {
      setMasterRecord(null);
      return;
    }
    setLoadingMaster(true);
    getMasterRecordForCompilerAction(selectedClientId)
      .then((res) => {
        setLoadingMaster(false);
        if (res.ok) {
          setMasterRecord(res.record);
        } else {
          toast.error(res.error || "Errore recupero anagrafica cliente");
        }
      })
      .catch((err) => {
        setLoadingMaster(false);
        console.error("Failed to load master record:", err);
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

  // Upload file PDF dall'utente
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Seleziona un file PDF valido");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const res = reader.result as string;
      const b64 = res.split(",")[1] || res;
      setPdfBase64(b64);
      setPdfFileName(file.name);
      setCompiledPdfUrl(null);
      setCompiledFields({});
      setCompileMethod(null);
      setCompileCount(0);

      // Crea preview URL iniziale
      const blob = new Blob([file], { type: "application/pdf" });
      setPdfPreviewUrl(URL.createObjectURL(blob));
      toast.success(`Caricato modulo: ${file.name}`);
    };
    reader.readAsDataURL(file);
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
          // Template AcroForm nativo
          page.drawText("EUROANSA - MODULO IDD / INFORMATIVA INTERMEDIARIO", {
            x: 50,
            y: 790,
            size: 14,
            font: fontBold,
            color: rgb(0.1, 0.2, 0.4),
          });
          page.drawText("Compilazione dati anagrafici e finanziari del cliente richiedente:", {
            x: 50,
            y: 765,
            size: 10,
            font,
            color: rgb(0.3, 0.3, 0.3),
          });

          const form = doc.getForm();

          // Campi testo nativi
          page.drawText("Nome e Cognome:", { x: 50, y: 720, size: 10, font });
          const tfNome = form.createTextField("richiedente_nome_cognome");
          tfNome.addToPage(page, { x: 180, y: 710, width: 350, height: 22 });

          page.drawText("Codice Fiscale:", { x: 50, y: 680, size: 10, font });
          const tfCf = form.createTextField("codice_fiscale");
          tfCf.addToPage(page, { x: 180, y: 670, width: 200, height: 22 });

          page.drawText("Data di Nascita:", { x: 50, y: 640, size: 10, font });
          const tfNascita = form.createTextField("data_nascita");
          tfNascita.addToPage(page, { x: 180, y: 630, width: 140, height: 22 });

          page.drawText("Telefono:", { x: 50, y: 600, size: 10, font });
          const tfTel = form.createTextField("telefono");
          tfTel.addToPage(page, { x: 180, y: 590, width: 180, height: 22 });

          page.drawText("Email:", { x: 50, y: 560, size: 10, font });
          const tfMail = form.createTextField("email");
          tfMail.addToPage(page, { x: 180, y: 550, width: 250, height: 22 });

          page.drawText("Netto Mensile (€):", { x: 50, y: 520, size: 10, font });
          const tfNetto = form.createTextField("netto_mensile");
          tfNetto.addToPage(page, { x: 180, y: 510, width: 140, height: 22 });

          page.drawText("Rata Massima Sostenibile (35%):", { x: 50, y: 480, size: 10, font });
          const tfRata = form.createTextField("rata_massima");
          tfRata.addToPage(page, { x: 220, y: 470, width: 140, height: 22 });

          page.drawText("Importo Mutuo Richiesto (€):", { x: 50, y: 440, size: 10, font });
          const tfMutuo = form.createTextField("importo_mutuo");
          tfMutuo.addToPage(page, { x: 220, y: 430, width: 140, height: 22 });

          setPdfFileName("Modulo_IDD_Euroansa_Template.pdf");
        } else {
          // Template Statico con righe di puntini
          page.drawText("BANCA PARTNER - QUESTIONARIO REDDITO & MUTUO (PDF STATICO)", {
            x: 50,
            y: 790,
            size: 13,
            font: fontBold,
            color: rgb(0.1, 0.1, 0.2),
          });
          page.drawText("Il presente modulo cartaceo viene compilato tramite rilevamento visivo AI:", {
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
        const b64 = Buffer.from(bytes).toString("base64");
        setPdfBase64(b64);
        const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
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

  // Esecuzione Compilazione Universale
  const handleCompile = () => {
    if (!selectedClientId) {
      toast.error("Seleziona una cartella cliente");
      return;
    }
    if (!pdfBase64) {
      toast.error("Carica un file PDF da compilare o scegli un template");
      return;
    }

    startTransition(async () => {
      try {
        const res = await compilePdfUniversalAction({
          applicationId: selectedClientId,
          pdfBase64,
          fileName: pdfFileName || "modulo.pdf",
          manualOverrides: Object.keys(manualOverrides).length > 0 ? manualOverrides : undefined,
        });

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
                Compilatore Moduli PDF
              </h1>
              <p className="text-xs text-slate-500">
                Workspace per la compilazione automatica istantanea di polizze IDD, moduli Euroansa e questionari bancari.
              </p>
            </div>
          </div>
        </div>

        {/* Status Pill Badge */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            Zero Chiamate R2/OCR a Caldo (Postgres Cache)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-primary-200 bg-primary-50 px-3 py-1.5 font-medium text-primary-800">
            <Sparkles className="h-3.5 w-3.5 text-primary-600" />
            Branching Ibrido: AcroForm & Coordinate Overlay
          </span>
        </div>
      </div>

      {/* Controlli Operativi Principali */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Sezione Sinistra: Selettore Cliente & Dati Master */}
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

            {/* Scheda Sintetica Dati Master Estratti */}
            {loadingMaster ? (
              <div className="mt-4 flex items-center justify-center p-6 text-xs text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-primary-600" />
                Caricamento Master Record da PostgreSQL...
              </div>
            ) : masterRecord ? (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                  <span className="font-semibold text-slate-800">Dati Master Pratica</span>
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    Fonte: {masterRecord.finanziario.fonte_calcolo}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-slate-600">
                  <div>
                    <span className="text-[11px] text-slate-500">Codice Fiscale:</span>
                    <p className="font-mono font-bold text-slate-800">
                      {masterRecord.richiedente.codice_fiscale || "-"}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500">Data Nascita & Sesso:</span>
                    <p className="font-medium text-slate-800">
                      {masterRecord.richiedente.data_nascita || "-"} ({masterRecord.richiedente.sesso || "-"})
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500">Netto Mensile Calcolato:</span>
                    <p className="font-bold text-slate-900">
                      {masterRecord.finanziario.netto_mensile_formattato}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500">Rata Max 35%:</span>
                    <p className="font-bold text-primary-700">
                      {masterRecord.finanziario.rata_max_formattata}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500">CUD Lordo Annuale:</span>
                    <p className="font-medium text-slate-800">
                      {masterRecord.finanziario.cud_lordo_formattato}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500">Importo Mutuo / LTC:</span>
                    <p className="font-medium text-slate-800">
                      {masterRecord.pratica.importo_mutuo || "-"} {masterRecord.pratica.ltc ? `(${masterRecord.pratica.ltc})` : ""}
                    </p>
                  </div>
                </div>

                {masterRecord.cointestatario && (
                  <div className="border-t border-slate-200/60 pt-2 text-[11px] text-slate-600">
                    <span className="font-semibold text-slate-800">Cointestatario:</span>{" "}
                    {masterRecord.cointestatario.nome_completo} ({masterRecord.cointestatario.codice_fiscale})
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                disabled={isPending || !selectedClientId || !pdfBase64}
                onClick={handleCompile}
                className="w-full h-11 gap-2 bg-gradient-to-r from-primary-600 to-indigo-600 text-sm font-bold text-white shadow-md hover:from-primary-500 hover:to-indigo-500 disabled:opacity-50"
              >
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                    <span>Compilazione Universale in corso...</span>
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
                    {compileCount} Campi Compilati ({compileMethod === "acroform" ? "AcroForm Nativo" : "Overlay Coordinate"})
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

          {/* Viewer PDF */}
          <div className="relative min-h-[650px] w-full rounded-2xl border border-slate-200 bg-slate-900 shadow-sm overflow-hidden flex items-center justify-center">
            {currentIframeSrc ? (
              <iframe
                key={currentIframeSrc}
                title="Anteprima PDF Compilatore"
                src={currentIframeSrc}
                className="h-[750px] w-full bg-white"
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-8 text-center text-slate-400">
                <FileText className="h-16 w-16 mb-3 text-slate-600" />
                <p className="text-sm font-semibold text-slate-300">Nessun file PDF caricato</p>
                <p className="text-xs text-slate-500 max-w-sm mt-1">
                  Seleziona un template rapido a sinistra o carica un file PDF dal tuo computer per visualizzarlo e autocompilarlo.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
