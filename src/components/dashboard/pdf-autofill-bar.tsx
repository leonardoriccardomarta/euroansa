"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Sparkles,
  Download,
  Search,
  User,
  CheckCircle2,
  FileText,
  Upload,
  AlertCircle,
  Loader2,
  ChevronDown,
  X,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import {
  getClientFoldersAction,
  fillUniversalPdfAction,
  type ClientFolderOption,
} from "@/actions/pdf-autofill";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface PdfAutofillBarProps {
  pdfUrl?: string;
  pdfBase64?: string;
  fileName?: string;
  defaultApplicationId?: string;
  onPdfUpdated?: (newPdfBlobUrl: string, newBase64: string) => void;
  className?: string;
}

export function PdfAutofillBar({
  pdfUrl,
  pdfBase64: initialPdfBase64,
  fileName = "documento.pdf",
  defaultApplicationId,
  onPdfUpdated,
  className,
}: PdfAutofillBarProps) {
  const [clients, setClients] = useState<ClientFolderOption[]>([]);
  const [loadingClients, setLoadingClients] = useState(true);
  const [selectedClientId, setSelectedClientId] = useState<string>(defaultApplicationId || "");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [activePdfBase64, setActivePdfBase64] = useState<string | null>(initialPdfBase64 || null);
  const [activeFileName, setActiveFileName] = useState<string>(fileName);
  const [filledPdfUrl, setFilledPdfUrl] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<{
    method: "acroform" | "overlay";
    count: number;
    message: string;
  } | null>(null);

  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Carica elenco cartelle/clienti in background
  useEffect(() => {
    let mounted = true;
    getClientFoldersAction()
      .then((data) => {
        if (!mounted) return;
        setClients(data);
        setLoadingClients(false);
        if (!selectedClientId && data.length > 0) {
          if (defaultApplicationId && data.some((c) => c.id === defaultApplicationId)) {
            setSelectedClientId(defaultApplicationId);
          } else {
            setSelectedClientId(data[0].id);
          }
        }
      })
      .catch((err) => {
        console.error("Load clients for autofill failed:", err);
        if (mounted) setLoadingClients(false);
      });
    return () => {
      mounted = false;
    };
  }, [defaultApplicationId]);

  // Se viene fornito un pdfUrl esterno e non abbiamo base64, convertilo in base64 in background
  useEffect(() => {
    if (pdfUrl && !activePdfBase64) {
      fetch(pdfUrl)
        .then((res) => res.arrayBuffer())
        .then((buf) => {
          const b64 = Buffer.from(buf).toString("base64");
          setActivePdfBase64(b64);
        })
        .catch((err) => {
          console.warn("Fetch current PDF url into base64 failed:", err);
        });
    }
  }, [pdfUrl, activePdfBase64]);

  // Chiudi dropdown al click fuori
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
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
    if (!searchQuery.trim()) return clients;
    const q = searchQuery.toLowerCase().trim();
    return clients.filter(
      (c) =>
        c.clientName.toLowerCase().includes(q) ||
        (c.clientFiscalCode && c.clientFiscalCode.toLowerCase().includes(q)) ||
        (c.coApplicantName && c.coApplicantName.toLowerCase().includes(q)),
    );
  }, [clients, searchQuery]);

  // Gestione caricamento PDF da disco locale
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Seleziona un file in formato PDF valido");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const b64 = result.split(",")[1] || result;
      setActivePdfBase64(b64);
      setActiveFileName(file.name);
      setFilledPdfUrl(null);
      setLastResult(null);
      toast.success(`Caricato modulo: ${file.name}`);
    };
    reader.readAsDataURL(file);
  };

  // Esecuzione dell'autocompilazione universale
  const handleAutofill = () => {
    if (!selectedClientId) {
      toast.error("Seleziona una cartella cliente");
      return;
    }
    if (!activePdfBase64) {
      toast.error("Carica o apri un file PDF da compilare");
      return;
    }

    startTransition(async () => {
      try {
        const res = await fillUniversalPdfAction({
          applicationId: selectedClientId,
          pdfBase64: activePdfBase64,
          fileName: activeFileName,
        });

        if (!res.ok) {
          toast.error(res.error || "Compilazione fallita");
          return;
        }

        // Converti base64 in Blob URL per preview e download
        const byteCharacters = atob(res.pdfBase64);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: "application/pdf" });
        const blobUrl = URL.createObjectURL(blob);

        setFilledPdfUrl(blobUrl);
        setLastResult({
          method: res.method,
          count: res.fieldsFilledCount,
          message: res.message,
        });

        toast.success(
          res.method === "acroform"
            ? `Compilati ${res.fieldsFilledCount} campi nativi!`
            : `Posizionati ${res.fieldsFilledCount} campi con overlay intelligente!`,
        );

        if (onPdfUpdated) {
          onPdfUpdated(blobUrl, res.pdfBase64);
        }
      } catch (err) {
        console.error("Autofill error:", err);
        toast.error("Si è verificato un errore durante l'autocompilazione.");
      }
    });
  };

  return (
    <div
      className={cn(
        "relative flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/95 px-4 py-3 text-slate-100 shadow-xl backdrop-blur-md",
        className,
      )}
    >
      {/* Sezione Sinistra: Titolo e Cartella Cliente */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600/20 text-primary-400">
            <Sparkles className="h-4 w-4 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Autocompilazione Universale PDF
              </span>
              <span className="rounded bg-primary-950 px-1.5 py-0.2 text-[10px] font-semibold text-primary-300 border border-primary-800/40">
                Gemini Flash
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Collega la cartella cliente e popola qualsiasi modulo o scansione
            </p>
          </div>
        </div>

        {/* Dropdown Selezione Cartella Cliente */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            disabled={loadingClients || isPending}
            onClick={() => setDropdownOpen((prev) => !prev)}
            className="flex h-9 min-w-[240px] max-w-[320px] items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-800/90 px-3 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
          >
            <div className="flex items-center gap-2 truncate">
              <User className="h-3.5 w-3.5 shrink-0 text-primary-400" />
              {loadingClients ? (
                <span className="text-slate-400">Caricamento clienti...</span>
              ) : selectedClient ? (
                <span className="truncate font-semibold text-white">
                  {selectedClient.clientName}
                  {selectedClient.clientFiscalCode ? ` · ${selectedClient.clientFiscalCode}` : ""}
                </span>
              ) : (
                <span className="text-slate-400">Seleziona cartella cliente...</span>
              )}
            </div>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </button>

          {/* Menù di ricerca e selezione */}
          {dropdownOpen ? (
            <div className="absolute left-0 top-full z-50 mt-1.5 w-[320px] rounded-xl border border-slate-700 bg-slate-900 p-2 shadow-2xl animate-in fade-in-0 zoom-in-95">
              <div className="relative mb-2">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cerca per nome o CF..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-8 w-full rounded-lg border border-slate-700 bg-slate-800/90 pl-8 pr-3 text-xs text-white placeholder-slate-400 focus:border-primary-500 focus:outline-none"
                  autoFocus
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-1">
                {filteredClients.length === 0 ? (
                  <p className="p-3 text-center text-xs text-slate-500">
                    Nessun cliente trovato
                  </p>
                ) : (
                  filteredClients.map((c) => {
                    const isSelected = c.id === selectedClientId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedClientId(c.id);
                          setDropdownOpen(false);
                          setFilledPdfUrl(null);
                          setLastResult(null);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition",
                          isSelected
                            ? "bg-primary-600/20 text-primary-300 font-semibold"
                            : "text-slate-300 hover:bg-slate-800 hover:text-white",
                        )}
                      >
                        <div className="truncate">
                          <p className="truncate font-medium">{c.clientName}</p>
                          <p className="text-[10px] text-slate-500">
                            {c.clientFiscalCode || "Senza CF"} · {c.statusLabel}
                          </p>
                        </div>
                        {isSelected ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-primary-400" />
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Sezione Destra: Caricamento custom, Azione Compila e Download */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf"
          onChange={handleFileUpload}
          className="hidden"
        />

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          title="Carica un PDF diverso dal tuo dispositivo da autocompilare"
          className="h-9 gap-1.5 border-slate-700 bg-slate-800 text-xs font-medium text-slate-300 hover:bg-slate-700 hover:text-white"
        >
          <Upload className="h-3.5 w-3.5 text-slate-400" />
          <span className="hidden sm:inline">Carica altro PDF</span>
        </Button>

        {/* Tasto Primario Autocompila */}
        <Button
          type="button"
          disabled={isPending || !selectedClientId || !activePdfBase64}
          onClick={handleAutofill}
          className="h-9 gap-2 bg-gradient-to-r from-primary-600 to-indigo-600 px-4 text-xs font-semibold text-white shadow-md hover:from-primary-500 hover:to-indigo-500 disabled:opacity-50"
        >
          {isPending ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
              <span>Elaborazione in corso...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>Autocompila PDF</span>
            </>
          )}
        </Button>

        {/* Tasto Download se compilato con successo */}
        {filledPdfUrl ? (
          <a
            href={filledPdfUrl}
            download={activeFileName.replace(/\.pdf$/i, "") + "_compilato.pdf"}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 animate-in fade-in-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Scarica Compilato</span>
          </a>
        ) : null}
      </div>

      {/* Badge di esito compilazione */}
      {lastResult ? (
        <div className="flex w-full items-center justify-between rounded-lg border border-emerald-800/60 bg-emerald-950/40 px-3 py-1.5 text-[11px] text-emerald-300">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>
              {lastResult.method === "acroform"
                ? `AcroForm Rilevato: popolati ${lastResult.count} campi interattivi nativi.`
                : `PDF Statico: posizionati ${lastResult.count} campi via overlay coordinate.`}
            </span>
          </div>
          <span className="font-semibold text-emerald-200">
            {selectedClient?.clientName}
          </span>
        </div>
      ) : null}
    </div>
  );
}
