"use client";

import { useState } from "react";
import { submitDemoRequestAction } from "@/actions/demo-request";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  FilePenLine,
  FolderOpen,
  Lock,
  Mail,
  Send,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

type StageId = "ocr" | "scoring" | "pdf" | "dispatch";

const STAGES: Array<{
  id: StageId;
  step: string;
  title: string;
  subtitle: string;
}> = [
  {
    id: "ocr",
    step: "01",
    title: "File & Checklist",
    subtitle: "Rinomina standard e smistamento nelle cartelle",
  },
  {
    id: "scoring",
    step: "02",
    title: "Pre-scoring Banche",
    subtitle: "Rata max, sussistenza ed età sulle policy di ogni banca",
  },
  {
    id: "pdf",
    step: "03",
    title: "Compila documenti",
    subtitle: "Moduli PDF compilati e salvati in cartella",
  },
  {
    id: "dispatch",
    step: "04",
    title: "Segreteria & Rogitate",
    subtitle: "Pacchetto 7 giorni, account broker e quote",
  },
];

const COUPLE_FOLDERS = [
  "ROSSI DOC",
  "BIANCHI DOC",
  "BANCA",
  "IMMOBILE",
  "MODULI STUDIO",
];

const RAW_FILES = [
  {
    raw: "WhatsApp_Image_2026_19_41.jpeg",
    clean: "ROSSI_CartaIdentita.jpg",
    folder: "ROSSI DOC",
    badge: "Valido · Scad. 14/08/2033",
    ok: true,
  },
  {
    raw: "scan_finale_10_2026(1).pdf",
    clean: "ROSSI_BustaPaga_Ottobre_2026.pdf",
    folder: "ROSSI DOC",
    badge: "Valido · Netto € 2.180",
    ok: true,
  },
  {
    raw: "contratto_integrazione.pdf",
    clean: "ROSSI_Contratto_Lavoro_2.pdf",
    folder: "ROSSI DOC",
    badge: "Valido · Indeterminato",
    ok: true,
  },
  {
    raw: "estratto_intesa_10_12.pdf",
    clean: "ROSSI_EC_Intesa_Ottobre_Dicembre_2026.pdf",
    folder: "ROSSI DOC",
    badge: "Valido · Intesa Sanpaolo",
    ok: true,
  },
  {
    raw: "preliminare_via_verdi.pdf",
    clean: "ROSSI_Preliminare_Compravendita.pdf",
    folder: "IMMOBILE",
    badge: "Valido · Via G. Verdi 18",
    ok: true,
  },
  {
    raw: "IMG_0089_tessera.jpg",
    clean: "BIANCHI_TesseraSanitaria.jpg",
    folder: "BIANCHI DOC",
    badge: "Scaduta · Sollecito pronto",
    ok: false,
  },
];

export function LandingWorkflowSimulator() {
  const [activeStage, setActiveStage] = useState<StageId>("ocr");
  const [showStructuredFiles, setShowStructuredFiles] = useState(true);
  const [showAllMobileFiles, setShowAllMobileFiles] = useState(false);
  const [scoringProfile, setScoringProfile] = useState<"single" | "couple">(
    "couple",
  );
  const [consapPriority, setConsapPriority] = useState(true);
  const [privacyAccepted, setPrivacyAccepted] = useState(true);

  return (
    <div className="space-y-3.5 sm:space-y-6">
      {/* Selettore fasi: griglia 2x2 super compatta su mobile, 4 colonne su desktop */}
      <div
        role="tablist"
        aria-label="Fasi del flusso operativo Prontopratica"
        className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-2.5"
      >
        {STAGES.map((stage) => {
          const active = stage.id === activeStage;
          return (
            <button
              key={stage.id}
              id={`btn-stage-${stage.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveStage(stage.id)}
              className={`rounded-xl border px-3 py-2.5 text-left transition sm:px-4 sm:py-3.5 ${
                active
                  ? "border-blue-700 bg-white shadow-sm ring-1 ring-blue-700/15"
                  : "border-slate-200/90 bg-white/70 hover:border-slate-300 hover:bg-white"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono text-[11px] font-semibold text-blue-700 sm:text-xs">
                  FASE {stage.step}
                </span>
                {active ? (
                  <span className="h-2 w-2 rounded-full bg-blue-700" />
                ) : null}
              </div>
              <p className="mt-0.5 text-xs font-bold text-slate-900 sm:mt-1 sm:text-sm">
                {stage.title}
              </p>
              <p className="mt-0.5 hidden text-xs leading-snug text-slate-600 sm:block">
                {stage.subtitle}
              </p>
            </button>
          );
        })}
      </div>

      {/* Contenuto interattivo della fase selezionata */}
      <div className="pp-stage-surface p-3.5 sm:p-8">
        {activeStage === "ocr" ? (
          <div className="grid gap-5 lg:grid-cols-12 lg:items-start lg:gap-6">
            <div className="space-y-3 sm:space-y-4 lg:col-span-5">
              <p className="pp-eyebrow">01 · File &amp; Checklist</p>
              <h3 className="pp-heading text-lg font-bold text-slate-950 sm:text-2xl">
                Carica i file così come arrivano dal cliente. Vanno già al loro posto.
              </h3>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                Trascina PDF o foto da WhatsApp: Prontopratica riconosce il
                documento, scrive sempre il mese per esteso (es.{" "}
                <span className="font-mono text-[11px] text-slate-800 sm:text-xs">
                  ROSSI_BustaPaga_Ottobre_2026.pdf
                </span>
                ), numera in automatico più file dello stesso tipo (
                <span className="font-mono text-[11px] text-slate-800 sm:text-xs">
                  _1
                </span>
                ,{" "}
                <span className="font-mono text-[11px] text-slate-800 sm:text-xs">
                  _2
                </span>
                ) e aggiorna checklist e sollecito.
              </p>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <button
                  id="btn-toggle-raw-files"
                  type="button"
                  onClick={() => setShowStructuredFiles(false)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:px-3.5 sm:py-2 ${
                    !showStructuredFiles
                      ? "bg-slate-900 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Prima: grezzi (6)
                </button>
                <button
                  id="btn-toggle-clean-files"
                  type="button"
                  onClick={() => setShowStructuredFiles(true)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:px-3.5 sm:py-2 ${
                    showStructuredFiles
                      ? "bg-blue-700 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Dopo: ordinati in cartella
                </button>
              </div>
            </div>

            <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 sm:pb-3">
                <div className="flex min-w-0 items-center gap-2">
                  <FolderOpen className="h-4 w-4 shrink-0 text-amber-600" />
                  <span className="truncate text-xs font-bold uppercase tracking-wide text-slate-800">
                    Coppia · Rossi Marco &amp; Bianchi Giulia
                  </span>
                </div>
                <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800 sm:px-2.5 sm:py-1 sm:text-xs">
                  {showStructuredFiles
                    ? "Checklist 14/15 · 1 scaduto"
                    : "In caricamento"}
                </span>
              </div>

              {showStructuredFiles ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5 border-b border-slate-100 pb-2.5">
                  {COUPLE_FOLDERS.map((folder) => (
                    <span
                      key={folder}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 sm:text-[11px]"
                    >
                      <FolderOpen className="h-3 w-3 text-slate-400" />
                      {folder}
                    </span>
                  ))}
                </div>
              ) : null}

              <ul className="mt-1.5 divide-y divide-slate-100">
                {RAW_FILES.map((item, idx) => (
                  <li
                    key={item.raw}
                    className={`${
                      idx >= 4 && !showAllMobileFiles ? "hidden sm:flex" : "flex"
                    } flex-col justify-between gap-1 py-2 sm:flex-row sm:items-center sm:gap-3 sm:py-2.5`}
                  >
                    <div className="min-w-0">
                      <p className="break-all font-mono text-[11px] font-semibold text-slate-900 sm:truncate sm:text-xs">
                        {showStructuredFiles ? item.clean : item.raw}
                      </p>
                      <p className="text-[11px] text-slate-500 sm:text-xs">
                        {showStructuredFiles
                          ? `Cartella: ${item.folder}`
                          : "Allegato grezzo non classificato"}
                      </p>
                    </div>
                    {showStructuredFiles ? (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 self-start rounded-md px-2 py-0.5 text-[11px] font-medium sm:self-auto sm:px-2.5 sm:py-1 sm:text-xs ${
                          item.ok
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-amber-50 text-amber-900"
                        }`}
                      >
                        {item.ok ? (
                          <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600 sm:h-3.5 sm:w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600 sm:h-3.5 sm:w-3.5" />
                        )}
                        {item.badge}
                      </span>
                    ) : (
                      <span className="shrink-0 font-mono text-[11px] text-slate-400">
                        Da analizzare
                      </span>
                    )}
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => setShowAllMobileFiles((v) => !v)}
                className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-center text-xs font-semibold text-slate-700 sm:hidden"
              >
                {showAllMobileFiles ? "Mostra meno file" : "Mostra tutti i 6 file"}
              </button>
            </div>
          </div>
        ) : null}

        {activeStage === "scoring" ? (
          <div className="grid gap-5 lg:grid-cols-12 lg:items-start lg:gap-6">
            <div className="space-y-3 sm:space-y-4 lg:col-span-5">
              <p className="pp-eyebrow">02 · Pre-scoring &amp; Policy Banche</p>
              <h3 className="pp-heading text-lg font-bold text-slate-950 sm:text-2xl">
                Rata massima, sussistenza ed età calcolate sulle policy di ogni banca.
              </h3>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                Ogni istituto ha regole diverse: la pratica estrae netto,
                trattenute, CU ed età dal Codice Fiscale e confronta in tempo
                reale rapporto rata/reddito (30%–45%), soglie di sussistenza e
                durata massima sulle banche del tuo studio.
              </p>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <button
                  id="btn-profile-couple"
                  type="button"
                  onClick={() => setScoringProfile("couple")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:px-3.5 sm:py-2 ${
                    scoringProfile === "couple"
                      ? "bg-blue-700 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Pratica Coppia
                </button>
                <button
                  id="btn-profile-single"
                  type="button"
                  onClick={() => setScoringProfile("single")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:px-3.5 sm:py-2 ${
                    scoringProfile === "single"
                      ? "bg-blue-700 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Pratica Singolo
                </button>
              </div>
            </div>

            <div className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 lg:col-span-7">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
                <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 sm:p-3">
                  <p className="text-[11px] font-medium text-slate-500 sm:text-xs">
                    Netto mensile
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-slate-950 sm:mt-1 sm:text-lg">
                    {scoringProfile === "couple" ? "€ 3.840" : "€ 1.960"}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 sm:p-3">
                  <p className="text-[11px] font-medium text-slate-500 sm:text-xs">
                    Impegni in corso
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-slate-950 sm:mt-1 sm:text-lg">
                    {scoringProfile === "couple" ? "€ 210" : "€ 0"}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 sm:p-3">
                  <p className="text-[11px] font-medium text-slate-500 sm:text-xs">
                    Rata max policy
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-blue-700 sm:mt-1 sm:text-lg">
                    {scoringProfile === "couple" ? "€ 1.057–1.518" : "€ 588–784"}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 sm:p-3">
                  <p className="text-[11px] font-medium text-slate-500 sm:text-xs">
                    Lordo annuo CU
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-emerald-700 sm:mt-1 sm:text-lg">
                    {scoringProfile === "couple" ? "€ 54.200" : "€ 28.400"}
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 sm:text-xs">
                  Compatibilità Policy Banche (Mutuo {scoringProfile === "couple" ? "€ 210.000" : "€ 135.000"} · 30 anni)
                </p>
                <div className="mt-2 grid gap-2 text-xs sm:grid-cols-3">
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5">
                    <div className="flex items-center justify-between font-bold text-emerald-950">
                      <span>BNL</span>
                      <span className="font-mono text-[11px]">OK · {scoringProfile === "couple" ? "45%" : "40%"}</span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-emerald-800">
                      Max {scoringProfile === "couple" ? "€ 1.518/m" : "€ 784/m"} · Suss. OK
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2.5">
                    <div className="flex items-center justify-between font-bold text-emerald-950">
                      <span>INTESA</span>
                      <span className="font-mono text-[11px]">OK · 33%</span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-emerald-800">
                      Max {scoringProfile === "couple" ? "€ 1.057/m" : "€ 647/m"} · Fino 40a
                    </p>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-2.5">
                    <div className="flex items-center justify-between font-bold text-amber-950">
                      <span>CR ASTI</span>
                      <span className="font-mono text-[11px]">{scoringProfile === "couple" ? "OK · 40%" : "Limite · 30%"}</span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-amber-900">
                      Max {scoringProfile === "couple" ? "€ 1.326/m" : "€ 588/m"} · Max 80a
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {activeStage === "pdf" ? (
          <div className="grid gap-5 lg:grid-cols-12 lg:items-start lg:gap-6">
            <div className="space-y-3 sm:space-y-4 lg:col-span-5">
              <p className="pp-eyebrow">03 · Compilazione documenti</p>
              <h3 className="pp-heading text-lg font-bold text-slate-950 sm:text-2xl">
                I dati della pratica e della Relazione riportati nei moduli PDF.
              </h3>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                Da <strong>Compila documenti</strong> scegli la pratica e carichi
                un modulo PDF (oppure ne apri uno già in cartella). Prontopratica
                incrocia documenti e Relazione Broker, compila campi e caselle,
                ti permette di ritoccare ogni voce e salva il PDF nella cartella
                scelta.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 sm:pb-3">
                <div>
                  <p className="font-mono text-[11px] font-semibold uppercase text-slate-500 sm:text-xs">
                    Dati Pratica + Relazione letta
                  </p>
                  <p className="text-xs text-slate-600">
                    ROSSI MARCO · RSSMRC88M14F205Z
                  </p>
                </div>
                <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-800 sm:px-2.5 sm:py-1 sm:text-xs">
                  Salva in: MODULI STUDIO
                </span>
              </div>

              <div className="mt-3.5 grid grid-cols-2 gap-3 sm:mt-4 sm:gap-4">
                {[
                  ["Cognome e nome", "ROSSI MARCO"],
                  ["Codice fiscale", "RSSMRC88M14F205Z"],
                  ["Data di nascita", "14/08/1988"],
                  ["Residenza", "Via G. Verdi 18, Milano"],
                ].map(([label, value]) => (
                  <div key={label}>
                    <p className="mb-0.5 font-mono text-[10px] font-semibold text-slate-500 sm:mb-1 sm:text-xs">
                      {label.toUpperCase()}
                    </p>
                    <div className="truncate border-b border-slate-300 px-1 py-1 font-mono text-[11px] font-semibold text-slate-900 sm:text-xs">
                      {value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 grid gap-2 sm:mt-5 sm:grid-cols-2">
                <button
                  id="btn-checkbox-consap"
                  type="button"
                  onClick={() => setConsapPriority((v) => !v)}
                  className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs transition hover:bg-slate-100"
                >
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center border border-slate-500 bg-white font-mono text-xs font-bold text-blue-800">
                    {consapPriority ? "X" : ""}
                  </span>
                  <span className="font-medium text-slate-800">
                    Richiesta garanzia Prima Casa
                  </span>
                </button>

                <button
                  id="btn-checkbox-privacy"
                  type="button"
                  onClick={() => setPrivacyAccepted((v) => !v)}
                  className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs transition hover:bg-slate-100"
                >
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center border border-slate-500 bg-white font-mono text-xs font-bold text-blue-800">
                    {privacyAccepted ? "X" : ""}
                  </span>
                  <span className="font-medium text-slate-800">
                    Presa visione informativa privacy
                  </span>
                </button>
              </div>

              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700 sm:mt-4 sm:text-xs">
                <span className="break-all font-mono font-semibold text-slate-900">
                  MODULI STUDIO / ROSSI_Studio_Allegato_1_Privacy.pdf
                </span>
                <span className="font-semibold text-emerald-700">
                  Salvato in pratica
                </span>
              </div>
            </div>
          </div>
        ) : null}

        {activeStage === "dispatch" ? (
          <div className="grid gap-5 lg:grid-cols-12 lg:items-start lg:gap-6">
            <div className="space-y-3 sm:space-y-4 lg:col-span-5">
              <p className="pp-eyebrow">04 · Segreteria, CRM &amp; Rogitate</p>
              <h3 className="pp-heading text-lg font-bold text-slate-950 sm:text-2xl">
                Pacchetto per la segreteria, CRM per ogni broker e quote sul rogitato.
              </h3>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                Allegata la Relazione Broker, invii il pacchetto (anteprima PDF
                singoli + ZIP ordinato con scadenza 7 giorni) via Gmail dello
                studio oppure copiando il link per la tua email abituale. Ogni
                broker lavora nel proprio spazio con Lead, Appuntamenti,
                Sviluppo agenzie e pratiche rogitate.
              </p>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span className="text-xs font-semibold text-emerald-950">
                    Pacchetto Segreteria · Link 7 giorni (Anteprima + ZIP)
                  </span>
                </div>
                <span className="font-mono text-xs font-semibold text-emerald-800">
                  14 file + Relazione
                </span>
              </div>

              {/* Mobile: lista compatta */}
              <div className="space-y-2 sm:hidden">
                {[
                  ["Laura Ferri", "8 pratiche", "3 Deliberate · 2 Rogitate", "€ 28.400"],
                  ["Davide Conti", "6 pratiche", "4 Istruttoria banca", "€ 19.850"],
                  ["Sara Riva", "5 pratiche", "2 Completa da inoltrare", "€ 16.200"],
                ].map(([name, count, state, payin]) => (
                  <div
                    key={name}
                    className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold text-slate-900">
                      <span>{name}</span>
                      <span className="font-mono">{payin}</span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-600">
                      <span className="font-mono">{count}</span>
                      <span>{state}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop/Tablet: tabella */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 font-semibold">Broker</th>
                      <th className="py-2 font-semibold">Pratiche</th>
                      <th className="py-2 font-semibold">Stato in dashboard</th>
                      <th className="py-2 text-right font-semibold">
                        Pay-in / Rogitato
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    <tr>
                      <td className="py-2.5 font-semibold">Laura Ferri</td>
                      <td className="py-2.5 font-mono">8 pratiche</td>
                      <td className="py-2.5 text-emerald-700">
                        3 Deliberate · 2 Rogitate
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold">
                        € 28.400
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 font-semibold">Davide Conti</td>
                      <td className="py-2.5 font-mono">6 pratiche</td>
                      <td className="py-2.5 text-blue-700">
                        4 Istruttoria banca
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold">
                        € 19.850
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 font-semibold">Sara Riva</td>
                      <td className="py-2.5 font-mono">5 pratiche</td>
                      <td className="py-2.5 text-slate-600">
                        2 Completa da inoltrare
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold">
                        € 16.200
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function LandingRoiCalculator() {
  const [brokers, setBrokers] = useState(5);
  const [practicesPerMonth, setPracticesPerMonth] = useState(25);

  const hoursSavedMonth = Math.round(practicesPerMonth * 2.2);
  const workDaysRecovered = (hoursSavedMonth / 8).toFixed(1).replace(".", ",");
  const pdfModulesCompiled = practicesPerMonth * 4;
  const hoursPerBroker = (hoursSavedMonth / Math.max(1, brokers))
    .toFixed(1)
    .replace(".", ",");

  return (
    <div className="pp-paper-surface p-4 sm:p-8">
      <div className="grid gap-6 sm:gap-8 lg:grid-cols-12 lg:items-center">
        <div className="space-y-4 sm:space-y-5 lg:col-span-6">
          <div>
            <p className="pp-eyebrow">Risparmio di Tempo</p>
            <h3 className="pp-heading mt-1 text-lg font-bold text-slate-950 sm:mt-1.5 sm:text-2xl">
              Quanto tempo recupera il tuo studio ogni mese?
            </h3>
            <p className="mt-1.5 text-xs text-slate-600 sm:mt-2 sm:text-sm">
              Sposta i cursori in base alla dimensione del tuo studio per
              stimare le ore di rinomina file, controlli manuali e compilazione
              moduli risparmiate.
            </p>
          </div>

          <div className="space-y-3.5 sm:space-y-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1 text-xs sm:text-sm">
                <label
                  htmlFor="input-calc-brokers"
                  className="font-semibold text-slate-800"
                >
                  Broker attivi nello studio
                </label>
                <span className="font-mono font-bold text-blue-700">
                  {brokers} broker
                </span>
              </div>
              <input
                id="input-calc-brokers"
                type="range"
                min={1}
                max={25}
                value={brokers}
                onChange={(e) => setBrokers(Number(e.target.value))}
                className="mt-1.5 h-2 w-full cursor-pointer accent-blue-700"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-1 text-xs sm:text-sm">
                <label
                  htmlFor="input-calc-practices"
                  className="font-semibold text-slate-800"
                >
                  Pratiche mutuo al mese (totale studio)
                </label>
                <span className="font-mono font-bold text-blue-700">
                  {practicesPerMonth} pratiche / mese
                </span>
              </div>
              <input
                id="input-calc-practices"
                type="range"
                min={5}
                max={120}
                step={5}
                value={practicesPerMonth}
                onChange={(e) => setPracticesPerMonth(Number(e.target.value))}
                className="mt-1.5 h-2 w-full cursor-pointer accent-blue-700"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:col-span-6">
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 sm:p-5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
              Back-office risparmiato
            </p>
            <p className="mt-1.5 font-mono text-2xl font-extrabold text-slate-950 sm:mt-2 sm:text-3xl">
              {hoursSavedMonth}h
              <span className="text-xs font-medium text-slate-500 sm:text-sm"> / mese</span>
            </p>
            <p className="mt-1 text-[11px] text-slate-600 sm:text-xs">
              ~{hoursPerBroker} ore/mese per collaboratore
            </p>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 sm:p-5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-800 sm:text-xs">
              Tempo recuperato
            </p>
            <p className="mt-1.5 font-mono text-2xl font-extrabold text-blue-900 sm:mt-2 sm:text-3xl">
              {workDaysRecovered} gg
            </p>
            <p className="mt-1 text-[11px] text-blue-900/80 sm:text-xs">
              Giornate piene per clienti e agenzie
            </p>
          </div>

          <div className="col-span-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
                  Moduli PDF compilati senza ricopiare dati
                </p>
                <p className="mt-1 text-xs font-semibold text-slate-900 sm:text-sm">
                  Circa{" "}
                  <span className="font-mono text-blue-700">
                    {pdfModulesCompiled} moduli/mese
                  </span>{" "}
                  tra Privacy, IDD, Adeguata Verifica, CONSAP e banche
                </p>
              </div>
              <FileCheck2 className="h-5 w-5 shrink-0 text-emerald-600 sm:h-6 sm:w-6" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LandingDemoRequestForm() {
  const [studioName, setStudioName] = useState("");
  const [city, setCity] = useState("");
  const [teamSize, setTeamSize] = useState("2 - 5 broker");
  const [contact, setContact] = useState("");
  const [notes, setNotes] = useState("");
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [honeypot, setHoneypot] = useState("");

  const summaryText = [
    `Richiesta Demo & Preventivo Studio — Prontopratica`,
    `Studio / Società: ${studioName.trim() || "Da indicare"}`,
    `Città: ${city.trim() || "Da indicare"}`,
    `Dimensione team: ${teamSize}`,
    `Contatto (Email / Telefono): ${contact.trim() || "Da indicare"}`,
    notes.trim() ? `Esigenze specifiche: ${notes.trim()}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const mailtoUrl = `mailto:supporto@prontopratica.app?subject=${encodeURIComponent(
    `Richiesta Demo Prontopratica — ${studioName.trim() || "Nuovo Studio"}`,
  )}&body=${encodeURIComponent(summaryText)}`;

  return (
    <form
      id="form-richiesta-demo"
      className="pp-paper-surface space-y-2.5 p-3.5 sm:space-y-4 sm:p-7"
      onSubmit={async (e) => {
        e.preventDefault();
        if (sending) return;
        setSending(true);
        try {
          const res = await submitDemoRequestAction({
            studioName,
            city,
            teamSize,
            contact,
            notes,
            website: honeypot,
          });
          if (res.ok) {
            setSent(true);
            toast.success("Richiesta inviata! Ti ricontattiamo a breve.");
          } else {
            toast.error(res.error);
            window.location.href = mailtoUrl;
          }
        } catch {
          window.location.href = mailtoUrl;
        } finally {
          setSending(false);
        }
      }}
    >
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        className="hidden"
      />
      {sent ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800 sm:p-3.5 sm:text-sm">
          Grazie! Abbiamo ricevuto la tua richiesta e ti contatteremo presto.
        </div>
      ) : null}
      <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-4">
        <div>
          <label
            htmlFor="input-demo-studio"
            className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 sm:text-xs sm:text-slate-700"
          >
            Nome Studio / Agenzia
          </label>
          <input
            id="input-demo-studio"
            type="text"
            required
            value={studioName}
            onChange={(e) => setStudioName(e.target.value)}
            placeholder="Es. Studio Credito Milano"
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-xs placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 sm:h-10 sm:px-3.5 sm:text-sm sm:placeholder:text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="input-demo-city"
            className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 sm:text-xs sm:text-slate-700"
          >
            Città
          </label>
          <input
            id="input-demo-city"
            type="text"
            required
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Es. Milano, Roma, Torino…"
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-xs placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 sm:h-10 sm:px-3.5 sm:text-sm sm:placeholder:text-sm"
          />
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-4">
        <div>
          <label
            htmlFor="select-demo-brokers"
            className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 sm:text-xs sm:text-slate-700"
          >
            Numero di Broker nello Studio
          </label>
          <select
            id="select-demo-brokers"
            value={teamSize}
            onChange={(e) => setTeamSize(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 sm:h-10 sm:px-3 sm:text-sm"
          >
            <option value="1 broker (Studio singolo)">
              1 broker (Studio singolo)
            </option>
            <option value="2 - 5 broker">2 - 5 broker</option>
            <option value="6 - 15 broker">6 - 15 broker</option>
            <option value="Oltre 15 broker / Rete multi-sede">
              Oltre 15 broker / Rete multi-sede
            </option>
          </select>
        </div>

        <div>
          <label
            htmlFor="input-demo-contact"
            className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 sm:text-xs sm:text-slate-700"
          >
            Email o Telefono di riferimento
          </label>
          <input
            id="input-demo-contact"
            type="text"
            required
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder="nome@tuostudio.it · +39 333…"
            className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-xs placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 sm:h-10 sm:px-3.5 sm:text-sm sm:placeholder:text-sm"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="textarea-demo-notes"
          className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 sm:text-xs sm:text-slate-700"
        >
          Personalizzazioni desiderate (opzionale)
        </label>
        <textarea
          id="textarea-demo-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Es. struttura sottocartelle, moduli PDF da automatizzare, banche principali…"
          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-xs placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 sm:p-3 sm:text-sm sm:placeholder:text-sm"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 sm:gap-3 sm:pt-2">
        <button
          id="btn-submit-demo-email"
          type="submit"
          className="pp-btn-primary w-full sm:w-auto"
        >
          <Send className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          {sending ? "Invio in corso…" : "Richiedi una demo"}
          <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>

        <button
          id="btn-copy-demo-request"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(summaryText);
              setCopied(true);
              toast.success(
                "Riepilogo copiato! Puoi incollarlo via email a supporto@prontopratica.app",
              );
              setTimeout(() => setCopied(false), 2500);
            } catch {
              toast.error("Impossibile copiare automaticamente");
            }
          }}
          className="pp-btn-secondary w-full sm:w-auto sm:text-xs"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600 sm:h-4 sm:w-4" />
              Riepilogo copiato
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5 text-slate-500 sm:h-4 sm:w-4" />
              Copia dati richiesta
            </>
          )}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-500 sm:gap-x-4 sm:pt-2.5 sm:text-xs">
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="h-3 w-3 text-emerald-600 sm:h-3.5 sm:w-3.5" />
          Configurazione chiavi in mano
        </span>
        <span className="inline-flex items-center gap-1">
          <Mail className="h-3 w-3 text-blue-700 sm:h-3.5 sm:w-3.5" />
          supporto@prontopratica.app
        </span>
        <span className="hidden items-center gap-1.5 sm:inline-flex">
          <FilePenLine className="h-3.5 w-3.5 text-slate-600" />
          Sottocartelle, checklist e banche su misura
        </span>
      </div>
    </form>
  );
}
