"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Landmark,
  Loader2,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import {
  ingestBankPolicyUpdateAction,
  type BankCatalogUpdateReportItem,
} from "@/actions/bank-catalog-intelligence";
import { Button } from "@/components/ui/button";

export type CatalogRecentUpdateItem = {
  slug: string;
  bankName: string;
  lastSourceFile: string | null;
  lastChangeNote: string | null;
  updatedAtIso: string;
};

export function CentraleBankIntelligencePanel({
  recentUpdates = [],
}: {
  recentUpdates?: CatalogRecentUpdateItem[];
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [notes, setNotes] = useState("");
  const [showTextNote, setShowTextNote] = useState(false);
  const [lastResult, setLastResult] = useState<{
    hasUsefulUpdates: boolean;
    explanation: string;
    updatedBanks: BankCatalogUpdateReportItem[];
  } | null>(null);

  function handleFilesChange(e: React.ChangeEvent<HTMLInputElement>) {
    const list = Array.from(e.target.files ?? []);
    if (list.length > 0) {
      setSelectedFiles(list);
      setLastResult(null);
    }
    e.target.value = "";
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedFiles.length === 0 && !notes.trim()) {
      toast.error("Seleziona un file di aggiornamento o incolla una nota.");
      return;
    }

    const fd = new FormData();
    for (const f of selectedFiles) {
      fd.append("files", f);
    }
    if (notes.trim()) {
      fd.append("notes", notes.trim());
    }

    startTransition(async () => {
      const res = await ingestBankPolicyUpdateAction(fd);
      if ("error" in res) {
        toast.error(res.error);
        return;
      }

      setLastResult({
        hasUsefulUpdates: res.hasUsefulUpdates,
        explanation: res.explanation,
        updatedBanks: res.updatedBanks,
      });

      if (res.hasUsefulUpdates) {
        toast.success(
          `Aggiornate ${res.updatedBanks.length} schede banca e regole Pre-scoring!`,
        );
        setSelectedFiles([]);
        setNotes("");
        router.refresh();
      } else {
        toast.info("Analisi completata: nessuna modifica policy rilevata.");
      }
    });
  }

  return (
    <section className="rounded-2xl border border-indigo-200/90 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
            <Sparkles className="h-3 w-3" />
            Aggiornamento Intelligente Policy &amp; Pre-scoring Banche
          </div>
          <h2 className="mt-1.5 text-lg font-extrabold text-slate-900 sm:text-xl">
            Carica qualsiasi circolare o tabella banche
          </h2>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600 sm:text-sm">
            Carica PDF, fogli Excel/CSV, documenti Word o screenshot ricevuti dagli istituti: il sistema verifica da solo se ci sono variazioni utili (tassi, LTV, R/R, sussistenza, età, prodotti) e aggiorna automaticamente sia le <strong>Schede Banche</strong> sia i <strong>calcoli di Pre-scoring</strong> di tutti gli studi, senza sovrascrivere i contatti locali.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowTextNote((v) => !v)}
          className="self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
        >
          {showTextNote ? "Nascondi campo testo" : "Oppure incolla testo"}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.xlsx,.xls,.csv,.tsv,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"
            onChange={handleFilesChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={isPending}
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-12 flex-1 items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 px-4 py-3 text-xs font-semibold text-indigo-950 transition hover:border-indigo-400 hover:bg-indigo-50/80 sm:text-sm"
          >
            <Upload className="h-4 w-4 shrink-0 text-indigo-600" />
            {selectedFiles.length > 0 ? (
              <span className="truncate">
                {selectedFiles.length} file pront{selectedFiles.length === 1 ? "o" : "i"}:{" "}
                {selectedFiles.map((f) => f.name).join(", ")}
              </span>
            ) : (
              <span>
                Scegli file di aggiornamento (PDF, Excel, Word, CSV, Immagine…)
              </span>
            )}
          </button>

          <Button
            type="submit"
            disabled={isPending || (selectedFiles.length === 0 && !notes.trim())}
            className="h-12 shrink-0 gap-2 rounded-xl bg-indigo-600 px-5 font-bold text-white shadow-xs hover:bg-indigo-700"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Analisi e aggiornamento…
              </>
            ) : (
              <>
                <Landmark className="h-4 w-4" />
                Analizza e Aggiorna Banche
              </>
            )}
          </Button>
        </div>

        {showTextNote ? (
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Incolla qui eventuali comunicazioni email, variazioni tassi o nuove regole di policy…"
            className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 focus:border-indigo-600 focus:outline-none sm:text-sm"
          />
        ) : null}
      </form>

      {lastResult ? (
        <div
          className={`mt-4 rounded-xl border p-4 text-xs sm:text-sm ${
            lastResult.hasUsefulUpdates
              ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
              : "border-amber-200 bg-amber-50/70 text-amber-950"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {lastResult.hasUsefulUpdates ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <p className="font-semibold">{lastResult.explanation}</p>
              {lastResult.updatedBanks.length > 0 ? (
                <ul className="space-y-1.5 pt-1">
                  {lastResult.updatedBanks.map((b) => (
                    <li
                      key={b.slug}
                      className="rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-xs text-slate-800"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {b.bankName}
                          {b.isNewBank ? " (Nuova banca aggiunta)" : ""}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-emerald-700">
                          Propagata a {b.studiosUpdated} studi
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-600">{b.changeSummary}</p>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {recentUpdates.length > 0 ? (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Ultimi aggiornamenti catalogo centrale
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {recentUpdates.slice(0, 6).map((u) => (
              <div
                key={u.slug}
                className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-bold text-slate-900">
                    <FileSpreadsheet className="h-3.5 w-3.5 text-indigo-600" />
                    {u.bankName}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {new Date(u.updatedAtIso).toLocaleDateString("it-IT")}
                  </span>
                </div>
                {u.lastChangeNote ? (
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-600">
                    {u.lastChangeNote}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
