"use client";

import { useState } from "react";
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
  PenTool,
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
    title: "Riordino & Checklist AI",
    subtitle: "Da foto/PDF sparsi a cartelle studio standardizzate",
  },
  {
    id: "scoring",
    step: "02",
    title: "Redditi, LTV & Banche",
    subtitle: "Calcolo rata sostenibile e confronto policy istituti",
  },
  {
    id: "pdf",
    step: "03",
    title: "PDF a Quadretti & Firma",
    subtitle: "Allineamento caselle comb, crocette e foto firma",
  },
  {
    id: "dispatch",
    step: "04",
    title: "Pacchetto & Multi-Broker",
    subtitle: "Link criptato 7 giorni per segreteria e controllo rogiti",
  },
];

const RAW_FILES = [
  {
    raw: "WhatsApp_Image_2026_19_41.jpeg",
    clean: "ROSSI_Carta_Identita_FronteRetro.pdf",
    folder: "ROSSI DOC",
    badge: "Valido · Scad. 14/08/2033",
    ok: true,
  },
  {
    raw: "scan_finale_2(1).pdf",
    clean: "ROSSI_Busta_Paga_11_2026.pdf",
    folder: "ROSSI DOC",
    badge: "Netto € 2.180 · Indeterminato",
    ok: true,
  },
  {
    raw: "cu_2026_firmata.pdf",
    clean: "ROSSI_Certificazione_Unica_2026.pdf",
    folder: "ROSSI DOC",
    badge: "Imponibile € 34.900 · Coerente CF",
    ok: true,
  },
  {
    raw: "visura_appartamento_via_verdi.pdf",
    clean: "ROSSI_Visura_Catastale_Fg12_Part440.pdf",
    folder: "IMMOBILE",
    badge: "Cat. A/2 · Milano (MI)",
    ok: true,
  },
  {
    raw: "IMG_0089_tessera.jpg",
    clean: "BIANCHI_Tessera_Sanitaria.pdf",
    folder: "BIANCHI DOC",
    badge: "Scaduta il 03/2026 · Sollecito pronto",
    ok: false,
  },
];

const SAMPLE_CF = "RSSMRC88M14F205Z".split("");
const SAMPLE_DAY = ["1", "4"];
const SAMPLE_MONTH = ["0", "8"];
const SAMPLE_YEAR = ["1", "9", "8", "8"];

export function LandingWorkflowSimulator() {
  const [activeStage, setActiveStage] = useState<StageId>("ocr");
  const [showStructuredFiles, setShowStructuredFiles] = useState(true);
  const [scoringProfile, setScoringProfile] = useState<"single" | "couple">(
    "couple",
  );
  const [consapPriority, setConsapPriority] = useState(true);
  const [privacyAccepted, setPrivacyAccepted] = useState(true);
  const [signatureApplied, setSignatureApplied] = useState(true);

  return (
    <div className="space-y-6">
      {/* Selettore fasi orizzontale responsive */}
      <div
        role="tablist"
        aria-label="Fasi del flusso operativo Prontopratica"
        className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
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
              className={`rounded-xl border px-4 py-3.5 text-left transition ${
                active
                  ? "border-blue-700 bg-white shadow-sm ring-1 ring-blue-700/15"
                  : "border-slate-200/90 bg-white/70 hover:border-slate-300 hover:bg-white"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-blue-700">
                  FASE {stage.step}
                </span>
                {active ? (
                  <span className="h-2 w-2 rounded-full bg-blue-700" />
                ) : null}
              </div>
              <p className="mt-1 text-sm font-bold text-slate-900">
                {stage.title}
              </p>
              <p className="mt-0.5 text-xs leading-snug text-slate-600">
                {stage.subtitle}
              </p>
            </button>
          );
        })}
      </div>

      {/* Contenuto interattivo della fase selezionata */}
      <div className="pp-stage-surface p-5 sm:p-8">
        {activeStage === "ocr" ? (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
            <div className="space-y-4 lg:col-span-5">
              <p className="pp-eyebrow">01 · Acquisizione & Controllo</p>
              <h3 className="pp-heading text-2xl font-bold text-slate-950">
                Carica i file così come li manda il cliente. Al resto pensa lo
                studio virtuale.
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Trascina in blocco PDF multipagina o foto scattate da WhatsApp:
                Prontopratica riconosce oltre 40 documenti mutuo, li rinomina
                con lo standard del tuo studio, li divide per cointestatario e
                prepara già il messaggio di sollecito per ciò che manca o è
                scaduto.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  id="btn-toggle-raw-files"
                  type="button"
                  onClick={() => setShowStructuredFiles(false)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    !showStructuredFiles
                      ? "bg-slate-900 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Prima: File grezzi cliente (5)
                </button>
                <button
                  id="btn-toggle-clean-files"
                  type="button"
                  onClick={() => setShowStructuredFiles(true)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    showStructuredFiles
                      ? "bg-blue-700 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Dopo: Fascicolo ordinato AI
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-amber-600" />
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
                    Pratica Coppia · Rossi Marco &amp; Bianchi Giulia
                  </span>
                </div>
                <span className="rounded-md bg-emerald-50 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-800">
                  {showStructuredFiles
                    ? "Checklist 14/15 · 1 anomalia rilevata"
                    : "In coda upload diretto R2"}
                </span>
              </div>

              <ul className="mt-3 divide-y divide-slate-100">
                {RAW_FILES.map((item) => (
                  <li
                    key={item.raw}
                    className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-semibold text-slate-900">
                        {showStructuredFiles ? item.clean : item.raw}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {showStructuredFiles
                          ? `Cartella: ${item.folder}`
                          : "Allegato grezzo non classificato"}
                      </p>
                    </div>
                    {showStructuredFiles ? (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                          item.ok
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-amber-50 text-amber-900"
                        }`}
                      >
                        {item.ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        )}
                        {item.badge}
                      </span>
                    ) : (
                      <span className="shrink-0 font-mono text-xs text-slate-400">
                        Da analizzare
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}

        {activeStage === "scoring" ? (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
            <div className="space-y-4 lg:col-span-5">
              <p className="pp-eyebrow">02 · Istruttoria Reddituale</p>
              <h3 className="pp-heading text-2xl font-bold text-slate-950">
                Netto mensile, trattenute, LTV e fattibilità bancaria estratti
                dai documenti reali.
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Niente più somme manuali tra cedolini, tredicesime, CU e
                finanziamenti in corso: la scheda pratica calcola rata massima
                sostenibile e rapporto rata/reddito, affiancando le policy
                aggiornate delle banche attive per il tuo studio.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  id="btn-profile-couple"
                  type="button"
                  onClick={() => setScoringProfile("couple")}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    scoringProfile === "couple"
                      ? "bg-blue-700 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Scenario Coppia Cointestata
                </button>
                <button
                  id="btn-profile-single"
                  type="button"
                  onClick={() => setScoringProfile("single")}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    scoringProfile === "single"
                      ? "bg-blue-700 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Scenario Singolo Under 36 CONSAP
                </button>
              </div>
            </div>

            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-7">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
                  <p className="text-xs font-medium text-slate-500">
                    Netto mensile
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-950">
                    {scoringProfile === "couple" ? "€ 3.840" : "€ 1.960"}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
                  <p className="text-xs font-medium text-slate-500">
                    Impegni rilevati
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-950">
                    {scoringProfile === "couple" ? "€ 210" : "€ 0"}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
                  <p className="text-xs font-medium text-slate-500">
                    Rata max (35%)
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold text-blue-700">
                    {scoringProfile === "couple" ? "€ 1.270" : "€ 686"}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
                  <p className="text-xs font-medium text-slate-500">
                    LTV Operazione
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold text-emerald-700">
                    {scoringProfile === "couple" ? "78,5%" : "95,0%"}
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Riscontro rapido Schede Policy Banche dello Studio
                </p>
                <div className="mt-2.5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50/70 px-3 py-2 text-emerald-950">
                    <span className="font-semibold">
                      {scoringProfile === "couple"
                        ? "Intesa Sanpaolo / Crédit Agricole — Tasso Fisso 30 anni"
                        : "BPER / Banco BPM — Fondo Prima Casa CONSAP Under 36"}
                    </span>
                    <span className="font-mono font-semibold text-emerald-800">
                      RRR &le; 33% · Compatibile
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
                    <span>
                      Verifica coerenza anagrafica tra CU, buste paga e
                      preliminare
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      100% Verificata
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {activeStage === "pdf" ? (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
            <div className="space-y-4 lg:col-span-5">
              <p className="pp-eyebrow">03 · Compilazione Millimetrica</p>
              <h3 className="pp-heading text-2xl font-bold text-slate-950">
                Quadretti del Codice Fiscale, date divise, crocette e foto firma
                scontornata.
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Funziona sia su moduli PDF AcroForm sia su scansioni piatte
                (CONSAP, Privacy, Adeguata Verifica, Mandato, moduli banca).
                Incrocia le cartelle della pratica con la Relazione Broker,
                centra una lettera per casella e ti lascia spostare o
                ricalibrare ogni campo col mouse prima di salvare in cartella.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  id="btn-toggle-signature-preview"
                  type="button"
                  onClick={() => setSignatureApplied((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    signatureApplied
                      ? "bg-blue-700 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <PenTool className="h-3.5 w-3.5" />
                  {signatureApplied
                    ? "Foto firma scontornata: ON"
                    : "Applica foto firma cliente"}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-300 bg-white p-4 sm:p-6 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <p className="font-mono text-xs font-semibold uppercase text-slate-500">
                    MODULO DOMANDA / ADEGUATA VERIFICA &amp; CONSAP
                  </p>
                  <p className="text-xs text-slate-600">
                    Aggancio geometrico vettoriale alle caselle del PDF
                  </p>
                </div>
                <span className="rounded bg-blue-50 px-2.5 py-1 font-mono text-xs font-semibold text-blue-800">
                  16/16 caselle allineate
                </span>
              </div>

              <div className="mt-4 space-y-4">
                {/* Riga Codice Fiscale a pettine */}
                <div>
                  <p className="mb-1.5 font-mono text-xs font-semibold text-slate-600">
                    CODICE FISCALE RICHIEDENTE (Griglia Comb 16 caselle)
                  </p>
                  <div className="overflow-x-auto pb-1">
                    <div className="pp-comb-strip" aria-label="Codice Fiscale compilato nei quadretti">
                      {SAMPLE_CF.map((ch, idx) => (
                        <span key={`${ch}-${idx}`} className="pp-comb-cell">
                          {ch}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Riga Data Nascita separata GG / MM / AAAA */}
                <div className="flex flex-wrap items-end gap-4">
                  <div>
                    <p className="mb-1.5 font-mono text-xs font-semibold text-slate-600">
                      DATA DI NASCITA (GG / MM / AAAA)
                    </p>
                    <div className="flex items-center gap-1.5">
                      <div className="pp-comb-strip">
                        {SAMPLE_DAY.map((d, i) => (
                          <span key={`d-${i}`} className="pp-comb-cell">
                            {d}
                          </span>
                        ))}
                      </div>
                      <span className="font-mono text-sm text-slate-400">/</span>
                      <div className="pp-comb-strip">
                        {SAMPLE_MONTH.map((m, i) => (
                          <span key={`m-${i}`} className="pp-comb-cell">
                            {m}
                          </span>
                        ))}
                      </div>
                      <span className="font-mono text-sm text-slate-400">/</span>
                      <div className="pp-comb-strip">
                        {SAMPLE_YEAR.map((y, i) => (
                          <span key={`y-${i}`} className="pp-comb-cell">
                            {y}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="min-w-[160px] flex-1">
                    <p className="mb-1 font-mono text-xs font-semibold text-slate-600">
                      COMUNE RESIDENZA
                    </p>
                    <div className="border-b border-slate-400 px-1 py-1 font-mono text-xs font-semibold text-slate-900">
                      MILANO (MI) — VIA G. VERDI 18
                    </div>
                  </div>
                </div>

                {/* Crocette interattive */}
                <div className="grid gap-2 pt-1 sm:grid-cols-2">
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
                      Richiesta garanzia prioritaria Prima Casa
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
                      Presa visione informativa Privacy &amp; IDD
                    </span>
                  </button>
                </div>

                {/* Riga Firma con scontorno automatico */}
                <div className="flex flex-wrap items-end justify-between gap-4 border-t border-slate-100 pt-3">
                  <div>
                    <p className="font-mono text-xs text-slate-500">
                      LUOGO E DATA
                    </p>
                    <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                      MILANO, 21/12/2026
                    </p>
                  </div>
                  <div className="w-56">
                    <div className="flex h-11 items-end justify-center border-b border-slate-500 pb-1">
                      {signatureApplied ? (
                        <svg
                          viewBox="0 0 210 44"
                          className="h-9 w-44 text-blue-900"
                          aria-label="Firma autografa scontornata Marco Rossi"
                        >
                          <path
                            d="M12 33 C24 10, 34 10, 37 31 C40 19, 49 14, 55 29 C63 24, 71 21, 79 28 C89 27, 98 18, 108 11 C112 9, 110 34, 118 30 C128 24, 141 18, 154 27 C167 34, 183 22, 198 20"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      ) : (
                        <span className="text-xs italic text-slate-400">
                          Spazio firma richiedente
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-center font-mono text-[11px] text-slate-500">
                      FIRMA DEL RICHIEDENTE
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {activeStage === "dispatch" ? (
          <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
            <div className="space-y-4 lg:col-span-5">
              <p className="pp-eyebrow">04 · Segreteria & Direzione Studio</p>
              <h3 className="pp-heading text-2xl font-bold text-slate-950">
                Fascicolo criptato per la segreteria e controllo completo di
                broker, rogiti e provvigioni.
              </h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Invia il dossier completo con link crittografato a scadenza 7
                giorni (via Gmail di studio oppure con Outlook, Aruba o PEC).
                L&apos;Admin dello studio crea in autonomia gli account dei
                propri broker e monitora in tempo reale pipeline, rogitato e
                compensi.
              </p>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-emerald-700" />
                  <span className="text-xs font-semibold text-emerald-950">
                    Pacchetto Segreteria · Valido 7 giorni (ZIP + Anteprima
                    singoli PDF)
                  </span>
                </div>
                <span className="font-mono text-xs font-semibold text-emerald-800">
                  16 file + Relazione
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 font-semibold">Collaboratore</th>
                      <th className="py-2 font-semibold">Pratiche Attive</th>
                      <th className="py-2 font-semibold">Stato Istruttoria</th>
                      <th className="py-2 text-right font-semibold">
                        Pay-in Stimato
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    <tr>
                      <td className="py-2.5 font-semibold">Laura Ferri</td>
                      <td className="py-2.5 font-mono">8 pratiche</td>
                      <td className="py-2.5 text-emerald-700">
                        3 deliberate · 2 a rogito
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold">
                        € 28.400
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 font-semibold">Davide Conti</td>
                      <td className="py-2.5 font-mono">6 pratiche</td>
                      <td className="py-2.5 text-blue-700">
                        4 inviate in banca
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold">
                        € 19.850
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 font-semibold">Sara Riva</td>
                      <td className="py-2.5 font-mono">5 pratiche</td>
                      <td className="py-2.5 text-slate-600">
                        2 pronte da inoltrare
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

  // Stima conservativa: ~2.2 ore risparmiate per pratica (rinomina/controllo 50m + ricalcolo/solleciti 30m + compilazione PDF/firme/pacchetto 52m)
  const hoursSavedMonth = Math.round(practicesPerMonth * 2.2);
  const workDaysRecovered = (hoursSavedMonth / 8).toFixed(1).replace(".", ",");
  const pdfModulesCompiled = practicesPerMonth * 4;
  const hoursPerBroker = (hoursSavedMonth / Math.max(1, brokers))
    .toFixed(1)
    .replace(".", ",");

  return (
    <div className="pp-paper-surface p-6 sm:p-8">
      <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
        <div className="space-y-5 lg:col-span-6">
          <div>
            <p className="pp-eyebrow">Simulazione Impatto Operativo</p>
            <h3 className="pp-heading mt-1.5 text-2xl font-bold text-slate-950">
              Quanto tempo recupera il tuo studio ogni mese?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Sposta i cursori in base alla dimensione del tuo studio per
              stimare le ore di data-entry, rinomina file e compilazione moduli
              eliminate.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-sm">
                <label
                  htmlFor="input-calc-brokers"
                  className="font-semibold text-slate-800"
                >
                  Broker attivi nello studio
                </label>
                <span className="font-mono font-bold text-blue-700">
                  {brokers} {brokers === 1 ? "broker" : "broker"}
                </span>
              </div>
              <input
                id="input-calc-brokers"
                type="range"
                min={1}
                max={25}
                value={brokers}
                onChange={(e) => setBrokers(Number(e.target.value))}
                className="mt-2 w-full accent-blue-700"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-sm">
                <label
                  htmlFor="input-calc-practices"
                  className="font-semibold text-slate-800"
                >
                  Pratiche mutuo istruite al mese (totale studio)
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
                className="mt-2 w-full accent-blue-700"
              />
            </div>
          </div>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:col-span-6">
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Back-office risparmiato
            </p>
            <p className="mt-2 font-mono text-3xl font-extrabold text-slate-950">
              {hoursSavedMonth} ore
              <span className="text-sm font-medium text-slate-500"> / mese</span>
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Circa {hoursPerBroker} ore al mese liberate per ogni collaboratore
            </p>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">
              Tempo commerciale recuperato
            </p>
            <p className="mt-2 font-mono text-3xl font-extrabold text-blue-900">
              {workDaysRecovered} giorni
            </p>
            <p className="mt-1 text-xs text-blue-900/80">
              Giornate lavorative piene da dedicare a clienti e agenzie partner
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-5 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Moduli PDF compilati senza ricopiare dati
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  Circa{" "}
                  <span className="font-mono text-blue-700">
                    {pdfModulesCompiled} moduli/mese
                  </span>{" "}
                  tra Privacy, IDD, Adeguata Verifica, CONSAP e questionari
                  banca
                </p>
              </div>
              <FileCheck2 className="h-6 w-6 shrink-0 text-emerald-600" />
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

  const mailtoUrl = `mailto:aiorchestratoor@gmail.com?subject=${encodeURIComponent(
    `Richiesta Demo Prontopratica — ${studioName.trim() || "Nuovo Studio"}`,
  )}&body=${encodeURIComponent(summaryText)}`;

  return (
    <form
      id="form-richiesta-demo"
      className="pp-paper-surface space-y-4 p-6 sm:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        window.location.href = mailtoUrl;
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="input-demo-studio"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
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
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
          />
        </div>

        <div>
          <label
            htmlFor="input-demo-city"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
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
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="select-demo-brokers"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
          >
            Numero di Broker nello Studio
          </label>
          <select
            id="select-demo-brokers"
            value={teamSize}
            onChange={(e) => setTeamSize(e.target.value)}
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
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
            className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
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
            className="mt-1.5 h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="textarea-demo-notes"
          className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
        >
          Personalizzazioni desiderate (opzionale)
        </label>
        <textarea
          id="textarea-demo-notes"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Es. struttura sottocartelle attuale, moduli PDF da automatizzare, banche principali…"
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white p-3.5 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <button
          id="btn-submit-demo-email"
          type="submit"
          className="pp-btn-primary w-full sm:w-auto"
        >
          <Send className="h-4 w-4" />
          Richiedi Demo &amp; Setup Studio
          <ArrowRight className="h-4 w-4" />
        </button>

        <button
          id="btn-copy-demo-request"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(summaryText);
              setCopied(true);
              toast.success(
                "Riepilogo copiato! Puoi incollarlo via email a aiorchestratoor@gmail.com",
              );
              setTimeout(() => setCopied(false), 2500);
            } catch {
              toast.error("Impossibile copiare automaticamente");
            }
          }}
          className="pp-btn-secondary w-full text-xs sm:w-auto"
        >
          {copied ? (
            <>
              <Check className="h-4 w-4 text-emerald-600" />
              Riepilogo copiato
            </>
          ) : (
            <>
              <Copy className="h-4 w-4 text-slate-500" />
              Copia dati richiesta
            </>
          )}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
          Configurazione iniziale chiavi in mano del tuo studio
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Mail className="h-3.5 w-3.5 text-blue-700" />
          Contatto diretto: aiorchestratoor@gmail.com
        </span>
        <span className="inline-flex items-center gap-1.5">
          <FilePenLine className="h-3.5 w-3.5 text-slate-600" />
          Sottocartelle, checklist e banche su misura
        </span>
      </div>
    </form>
  );
}
