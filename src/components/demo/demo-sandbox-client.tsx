"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileCheck2,
  FileSignature,
  FileText,
  FileWarning,
  FolderOpen,
  Loader2,
  MapPin,
  MessageSquare,
  RotateCcw,
  Scale,
  ScanText,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  Wallet,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type DossierFile = {
  id: string;
  fileName: string;
  docLabel: string;
  sizeLabel: string;
  extractedSummary: string;
  sourcePreviewTitle: string;
  sourcePreviewLines: Array<{ label: string; value: string; alert?: boolean }>;
  isSellerId?: boolean;
};

const INITIAL_FILES: DossierFile[] = [
  {
    id: "visura",
    fileName: "Land_Registry_Record_Milan_Sub7.pdf",
    docLabel: "Land Registry Record (Catasto)",
    sizeLabel: "640 KB",
    extractedSummary:
      "Milan, Via Torino 18 · Cat. A/2, Foglio 42, Part. 118, Sub. 7 · Assessed Value €1,120.50",
    sourcePreviewTitle: "Italian Land Registry Extract (Catasto)",
    sourcePreviewLines: [
      { label: "Municipality", value: "Milan (MI) — Via Torino 18" },
      { label: "Category", value: "A/2 (Residential Apartment)" },
      {
        label: "Registry Refs",
        value: "Foglio 42 · Particella 118 · Subalterno 7",
      },
      { label: "Assessed Value (Rendita)", value: "€1,120.50" },
      { label: "Registered Owner", value: "Marco Rossi (100% full ownership)" },
    ],
  },
  {
    id: "provenienza",
    fileName: "Previous_Ownership_Deed_2014.pdf",
    docLabel: "Previous Ownership Deed (Atto di Provenienza)",
    sizeLabel: "2.1 MB",
    extractedSummary:
      "Purchased 18/05/2014 (Notary Bianchi, Milan) · 10-year chain verified, zero liens",
    sourcePreviewTitle: "Previous Ownership Deed — Reg. 41,208 (2014)",
    sourcePreviewLines: [
      { label: "Deed Date", value: "18/05/2014 — Notary A. Bianchi (Milan)" },
      {
        label: "Current Owner",
        value: "Marco Rossi (Codice Fiscale: RSSMRC80A01F205X)",
      },
      {
        label: "Property Match",
        value: "Foglio 42 · Particella 118 · Subalterno 7",
      },
      { label: "Liens / Encumbrances", value: "None recorded — Free & Clear" },
    ],
  },
  {
    id: "proposta",
    fileName: "Signed_Purchase_Offer_320k.pdf",
    docLabel: "Signed Purchase Offer (Proposta d'Acquisto)",
    sizeLabel: "890 KB",
    extractedSummary:
      "Buyer: Giulia Bianchi · Price €320,000 · Deposit €20,000 paid · Balance €300,000",
    sourcePreviewTitle: "Signed Purchase Offer — Countersigned",
    sourcePreviewLines: [
      {
        label: "Seller",
        value: "Marco Rossi (Codice Fiscale: RSSMRC80A01F205X)",
      },
      {
        label: "Buyer",
        value: "Giulia Bianchi (Codice Fiscale: BNCGLI88M45F205Z)",
      },
      { label: "Agreed Price", value: "€320,000.00" },
      { label: "Deposit Paid", value: "€20,000.00 (Binding Deposit)" },
      { label: "Balance at Closing", value: "€300,000.00" },
    ],
  },
  {
    id: "seller-id",
    fileName: "Seller_ID_Card_2021.pdf",
    docLabel: "Seller ID Card (Carta d'Identità)",
    sizeLabel: "1.3 MB",
    extractedSummary: "Marco Rossi · Expired on 12/06/2021 — Invalid for closing",
    sourcePreviewTitle: "National ID Card — Marco Rossi",
    sourcePreviewLines: [
      { label: "Holder", value: "Marco Rossi" },
      { label: "Tax Code (Codice Fiscale)", value: "RSSMRC80A01F205X" },
      { label: "Issued", value: "12/06/2011 — City of Milan" },
      { label: "Expiry Date", value: "12/06/2021 (EXPIRED)", alert: true },
    ],
    isSellerId: true,
  },
];

const REPLACED_SELLER_ID: DossierFile = {
  id: "seller-id",
  fileName: "Seller_ID_Card_2034.pdf",
  docLabel: "Seller ID Card — Renewed (Carta d'Identità)",
  sizeLabel: "1.1 MB",
  extractedSummary: "Marco Rossi · ID No. CA94821KL · Valid until 12/06/2034",
  sourcePreviewTitle: "Renewed National ID Card — Marco Rossi",
  sourcePreviewLines: [
    { label: "Holder", value: "Marco Rossi" },
    { label: "Tax Code (Codice Fiscale)", value: "RSSMRC80A01F205X" },
    { label: "Document Number", value: "CA94821KL" },
    { label: "Expiry Date", value: "12/06/2034 (VALID)" },
  ],
  isSellerId: true,
};

const SCAN_STEPS = [
  "Reading Land Registry...",
  "Verifying 10-Year Ownership...",
  "Checking IDs & Tax Codes...",
  "Drafting Deed...",
];

function buildPlainDeedText(idFixed: boolean): string {
  const sellerIdLine = idFixed
    ? "verified via National ID Card No. CA94821KL issued by the City of Milan, valid until 12/06/2034"
    : "[ACTION REQUIRED: SELLER ID CARD EXPIRED ON 12/06/2021 — AWAITING VALID ID BEFORE SIGNING]";

  return [
    "PROPERTY TRANSFER DEED — AUTO-FILLED DRAFT",
    "Dossier #2026-MI-084 — Via Torino 18, Milan",
    "================================================================",
    "",
    "NOTARIAL DEED OF REAL ESTATE SALE (MILAN)",
    "In the year 2026, before the undersigned Public Notary in Milan, the following parties personally appeared:",
    "",
    "1. SELLER:",
    `MARCO ROSSI, Tax Code (Codice Fiscale) RSSMRC80A01F205X, ${sellerIdLine};`,
    "",
    "2. BUYER:",
    "GIULIA BIANCHI, Tax Code (Codice Fiscale) BNCGLI88M45F205Z;",
    "",
    "ARTICLE 1 — PROPERTY DESCRIPTION & LAND REGISTRY (CATASTO)",
    "The Seller, Marco Rossi, sells and transfers full ownership to the Buyer, Giulia Bianchi, who accepts and purchases the residential apartment located in Milan, Via Torino 18, registered in the Milan Building Land Registry (Catasto Fabbricati) as follows:",
    "- Category: A/2 (Residential Apartment)",
    "- Foglio: 42 | Particella: 118 | Subalterno: 7",
    "- Assessed Tax Value (Rendita): €1,120.50",
    "",
    "ARTICLE 2 — OWNERSHIP HISTORY & CLEAR TITLE",
    "The Seller declares ownership under the previous deed of sale dated 18/05/2014 (Reg. 41,208, Notary A. Bianchi of Milan). Continuous 10-year ownership chain has been verified; the property is transferred completely free and clear of any liens, encumbrances, or adverse claims.",
    "",
    "ARTICLE 3 — PURCHASE PRICE & PAYMENT TERMS",
    "The agreed total purchase price is €320,000.00 (Three Hundred Twenty Thousand Euros), settled as follows:",
    "- €20,000.00 already paid as a binding deposit upon signing the purchase offer;",
    "- €300,000.00 balance paid in full upon execution of this deed.",
    "",
    "--- Draft automatically prepared by ProntoPratica (Simulated Demo) ---",
  ].join("\n");
}

function HighlightToken({
  children,
  source,
  tone = "primary",
}: {
  children: React.ReactNode;
  source: string;
  tone?: "primary" | "red" | "emerald";
}) {
  return (
    <span
      title={`Extracted from: ${source}`}
      className={cn(
        "inline rounded-md border px-1.5 py-0.5 font-semibold transition-colors",
        tone === "red"
          ? "border-red-200 bg-red-50 text-red-800"
          : tone === "emerald"
            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
            : "border-primary-200 bg-primary-50 text-primary-800",
      )}
    >
      {children}
    </span>
  );
}

export function DemoSandboxClient() {
  const [phase, setPhase] = React.useState<"idle" | "scanning" | "complete">(
    "idle",
  );
  const [scanStage, setScanStage] = React.useState(0);
  const [idFixed, setIdFixed] = React.useState(false);

  // Modals & copy state
  const [reminderOpen, setReminderOpen] = React.useState(false);
  const [reminderChannel, setReminderChannel] = React.useState<
    "whatsapp" | "email"
  >("whatsapp");
  const [copiedReminder, setCopiedReminder] = React.useState(false);
  const [copiedDeed, setCopiedDeed] = React.useState(false);
  const [inspectedFile, setInspectedFile] = React.useState<DossierFile | null>(
    null,
  );

  const timersRef = React.useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  };

  React.useEffect(() => {
    return () => clearTimers();
  }, []);

  const currentFiles = React.useMemo(() => {
    return INITIAL_FILES.map((file) =>
      file.isSellerId && idFixed ? REPLACED_SELLER_ID : file,
    );
  }, [idFixed]);

  const handleRunCheck = () => {
    if (phase === "scanning") return;
    clearTimers();
    setIdFixed(false);
    setPhase("scanning");
    setScanStage(0);

    const t1 = window.setTimeout(() => setScanStage(1), 375);
    const t2 = window.setTimeout(() => setScanStage(2), 750);
    const t3 = window.setTimeout(() => setScanStage(3), 1125);
    const t4 = window.setTimeout(() => {
      setPhase("complete");
      toast.success("Document check & deed draft ready", {
        description:
          "3 files verified, 1 expired seller ID flagged before signing.",
      });
    }, 1520);

    timersRef.current = [t1, t2, t3, t4];
  };

  const handleReset = () => {
    clearTimers();
    setPhase("idle");
    setScanStage(0);
    setIdFixed(false);
    setReminderOpen(false);
    setInspectedFile(null);
    toast("Demo reset to initial 4-file folder");
  };

  const handleSimulateIdReplaced = () => {
    setIdFixed(true);
    setReminderOpen(false);
    toast.success("Seller ID replaced — Dossier is now 100% Ready for Signing", {
      description:
        "Marco Rossi's valid ID (exp. 12/06/2034) verified and inserted into the deed draft.",
    });
  };

  const reminderMessage = React.useMemo(() => {
    if (reminderChannel === "email") {
      return [
        "Subject: Action Required Before Closing — Renewed ID Needed (Via Torino 18, Milan)",
        "",
        "Dear Marco Rossi,",
        "",
        "We completed the preliminary document check for the sale of your Milan apartment (Via Torino 18 — €320,000). The land registry record, 2014 ownership deed, and signed purchase offer are all verified.",
        "",
        "However, the ID card on file (Seller_ID_Card_2021.pdf) expired on 12/06/2021. To proceed with signing the property transfer deed, please reply with a clear photo or scan of your valid National ID Card or Passport.",
        "",
        "Thank you,",
        "Notary & Closing Desk — ProntoPratica",
      ].join("\n");
    }

    return [
      "Hi Marco, quick update on the sale of Via Torino 18 (Milan).",
      "",
      "Good news: your land registry sheet, 2014 ownership deed, and purchase offer are all verified.",
      "",
      "One quick thing before signing day: the ID card you sent expired on 12/06/2021. Could you please send a clear photo of your valid ID card or passport so we can finalize the deed?",
      "",
      "Thank you!",
    ].join("\n");
  }, [reminderChannel]);

  const handleCopyReminder = async () => {
    try {
      await navigator.clipboard.writeText(reminderMessage);
      setCopiedReminder(true);
      toast.success("Client reminder copied to clipboard");
      window.setTimeout(() => setCopiedReminder(false), 1800);
    } catch {
      toast.error("Could not copy automatically — select the text manually.");
    }
  };

  const handleCopyDeed = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainDeedText(idFixed));
      setCopiedDeed(true);
      toast.success("Deed draft copied to clipboard", {
        description: "Ready to paste into Word or your notarial editor.",
      });
      window.setTimeout(() => setCopiedDeed(false), 1800);
    } catch {
      toast.error("Could not copy automatically — select the text manually.");
    }
  };

  const scanProgressPercent =
    phase === "complete"
      ? 100
      : phase === "scanning"
        ? [25, 52, 78, 96][scanStage] ?? 25
        : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Sandbox Banner */}
      <div className="border-b border-primary-200 bg-primary-50">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 md:px-8">
          <div className="flex items-center gap-2 text-xs font-medium text-primary-900">
            <ShieldCheck className="h-4 w-4 shrink-0 text-primary-600" />
            <span>
              <strong className="font-semibold">
                INTERACTIVE PRODUCT DEMO
              </strong>{" "}
              — Sample Property Sale (Milan Apartment, €320,000). Simulated
              workflow.
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {phase === "complete" && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary-200 bg-white px-2.5 text-xs font-semibold text-primary-800 transition-colors hover:bg-primary-100/60 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Demo</span>
              </button>
            )}
            <Link
              href="/pitch"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Slides</span>
            </Link>
          </div>
        </div>
      </div>

      {/* App Header Matching ProntoPratica UI */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 md:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <Image
              src="/icon-192.png"
              alt="ProntoPratica"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0 rounded-xl shadow-xs"
              priority
            />
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-bold text-slate-900 whitespace-nowrap">
                ProntoPratica
              </span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="hidden text-slate-500 sm:inline whitespace-nowrap">
                Property Dossiers
              </span>
              <span
                className="hidden text-slate-300 sm:inline"
                aria-hidden="true"
              >
                /
              </span>
              <span className="truncate font-semibold text-slate-800">
                #2026-MI-084
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 shrink-0">
            <Scale className="h-3.5 w-3.5 text-primary-600" />
            <span className="hidden sm:inline font-medium text-slate-700">
              Notarial &amp; Real Estate Desk
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 md:px-8 md:py-7">
        {/* PRE-LOADED FOLDER VIEW & ACTION BAR */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-primary-50 px-2.5 py-0.5 text-xs font-bold text-primary-700">
                  <FolderOpen className="h-3.5 w-3.5" />
                  Property Transfer Dossier
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-bold uppercase",
                    phase === "idle"
                      ? "border-slate-200 bg-slate-100 text-slate-700"
                      : phase === "scanning"
                        ? "border-primary-200 bg-primary-50 text-primary-700"
                        : idFixed
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-red-200 bg-red-50 text-red-800",
                  )}
                >
                  {phase === "idle" && (
                    <>
                      <Clock className="h-3.5 w-3.5" />
                      <span>4 Files Pending Check</span>
                    </>
                  )}
                  {phase === "scanning" && (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Checking Folder…</span>
                    </>
                  )}
                  {phase === "complete" && !idFixed && (
                    <>
                      <ShieldAlert className="h-3.5 w-3.5 text-red-600" />
                      <span>1 Red Flag Found</span>
                    </>
                  )}
                  {phase === "complete" && idFixed && (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      <span>100% Ready for Signing</span>
                    </>
                  )}
                </span>
              </div>

              <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900">
                Dossier #2026-MI-084 — Property Sale: Via Torino 18, Milan
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Milan Residential Apartment · Sale Price{" "}
                <strong className="font-semibold text-slate-900 tabular-nums">
                  €320,000
                </strong>{" "}
                · 4 source documents queued in folder
              </p>
            </div>

            {/* Primary CTA + Reset */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {phase !== "complete" ? (
                <button
                  type="button"
                  onClick={handleRunCheck}
                  disabled={phase === "scanning"}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-primary-700 active:scale-[0.99] disabled:opacity-75 whitespace-nowrap"
                >
                  {phase === "scanning" ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{SCAN_STEPS[scanStage]}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      <span>Run AI Check &amp; Generate Deed Draft</span>
                    </>
                  )}
                </button>
              ) : (
                <>
                  <div className="inline-flex h-11 items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm font-semibold text-emerald-800 whitespace-nowrap">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>Audit &amp; Draft Generated</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset Demo</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 1.5-Second Step-by-Step Scanning Strip */}
          {phase === "scanning" && (
            <div className="mt-5 rounded-xl border border-primary-200 bg-primary-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-primary-900">
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-primary-600" />
                  <span>{SCAN_STEPS[scanStage]}</span>
                </div>
                <span className="font-mono text-primary-700 tabular-nums">
                  {scanProgressPercent}%
                </span>
              </div>

              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-primary-100">
                <div
                  className="h-full rounded-full bg-primary-600 transition-all duration-300"
                  style={{ width: `${scanProgressPercent}%` }}
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SCAN_STEPS.map((label, idx) => {
                  const done = idx < scanStage;
                  const active = idx === scanStage;
                  return (
                    <div
                      key={label}
                      className={cn(
                        "flex items-center gap-1.5 text-[11px] font-medium",
                        done
                          ? "text-emerald-700"
                          : active
                            ? "font-semibold text-primary-800"
                            : "text-slate-400",
                      )}
                    >
                      {done ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : active ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary-600" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span className="truncate">{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4 Queued Property Documents Grid */}
          <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            {currentFiles.map((file, idx) => {
              const isScanned =
                phase === "complete" ||
                (phase === "scanning" && idx < scanStage);
              const isCurrentlyScanning =
                phase === "scanning" && idx === scanStage;
              const isRedFlag =
                phase === "complete" && file.isSellerId && !idFixed;

              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => setInspectedFile(file)}
                  className={cn(
                    "group flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all",
                    isRedFlag
                      ? "border-red-200 bg-red-50/70 hover:bg-red-50"
                      : isCurrentlyScanning
                        ? "border-primary-400 bg-primary-50/70 ring-1 ring-primary-400/30"
                        : isScanned
                          ? "border-emerald-200 bg-emerald-50/40 hover:bg-emerald-50/70"
                          : "border-slate-200 bg-slate-50/70 hover:border-slate-300 hover:bg-white",
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                          isRedFlag
                            ? "bg-red-100 text-red-600"
                            : isScanned
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-white text-primary-600 border border-slate-200",
                        )}
                      >
                        {isRedFlag ? (
                          <FileWarning className="h-4 w-4" />
                        ) : (
                          <FileText className="h-4 w-4" />
                        )}
                      </div>

                      <span
                        className={cn(
                          "inline-flex items-center gap-1 text-[11px] font-bold uppercase",
                          isRedFlag
                            ? "text-red-700"
                            : isCurrentlyScanning
                              ? "text-primary-700"
                              : isScanned
                                ? "text-emerald-700"
                                : "text-slate-500",
                        )}
                      >
                        {isRedFlag ? (
                          <>
                            <AlertTriangle className="h-3 w-3" />
                            <span>Expired</span>
                          </>
                        ) : isCurrentlyScanning ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>Reading</span>
                          </>
                        ) : isScanned ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Verified</span>
                          </>
                        ) : (
                          <span>Pending</span>
                        )}
                      </span>
                    </div>

                    <p className="mt-3 truncate font-mono text-xs font-bold text-slate-900">
                      {file.fileName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {file.docLabel}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-slate-200/60 pt-2 text-[11px] text-slate-500">
                    <span className="tabular-nums">{file.sizeLabel}</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-primary-700 group-hover:underline">
                      <Eye className="h-3 w-3" />
                      Preview
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* IDLE PROMPT HELPER (Before user clicks Run) */}
        {phase === "idle" && (
          <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-xs">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-50 text-primary-600">
              <ScanText className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-slate-900">
              Ready to Audit This Milan Property Sale
            </h2>
            <p className="mt-1.5 max-w-lg text-sm text-slate-600">
              Click{" "}
              <strong className="text-slate-900">
                &ldquo;Run AI Check &amp; Generate Deed Draft&rdquo;
              </strong>{" "}
              above to watch ProntoPratica read all 4 documents, catch an
              expired Seller ID before closing day, and auto-fill the property
              transfer deed draft.
            </p>
          </section>
        )}

        {/* 3-PANEL RESULT WORKSPACE (Revealed after 1.5s scan completes) */}
        {phase === "complete" && (
          <div className="space-y-6 pitch-stagger-1">
            {/* TOP ROW: PANEL 1 (Deal Summary) + PANEL 2 (Traffic-Light Audit) */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* PANEL 1 — EXTRACTED DEAL SUMMARY */}
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary-600" />
                    <h2 className="text-sm font-bold text-slate-900">
                      1. Extracted Deal Summary
                    </h2>
                  </div>
                  <span className="text-xs font-medium text-slate-400">
                    Auto-extracted from 4 files
                  </span>
                </div>

                <div className="mt-4 space-y-3.5">
                  {/* Seller & Buyer */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                        <User className="h-3.5 w-3.5 text-primary-600" />
                        Seller
                      </div>
                      <p className="mt-1.5 text-sm font-bold text-slate-900">
                        Marco Rossi
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-slate-600">
                        Codice Fiscale: RSSMRC80A01F205X
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                        <User className="h-3.5 w-3.5 text-primary-600" />
                        Buyer
                      </div>
                      <p className="mt-1.5 text-sm font-bold text-slate-900">
                        Giulia Bianchi
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-slate-600">
                        Codice Fiscale: BNCGLI88M45F205Z
                      </p>
                    </div>
                  </div>

                  {/* Property Card */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                      <MapPin className="h-3.5 w-3.5 text-primary-600" />
                      Property &amp; Land Registry (Catasto)
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-slate-900">
                      Milan, Via Torino 18
                    </p>
                    <p className="mt-1 font-mono text-xs text-slate-700 tabular-nums">
                      Cat. A/2 · Foglio 42 · Particella 118 · Subalterno 7 ·
                      Assessed Value €1,120.50
                    </p>
                  </div>

                  {/* Price & Deposit */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-xl border border-primary-200 bg-primary-50/60 p-3">
                      <div className="flex items-center gap-1 text-[10px] font-bold tracking-wider text-primary-700 uppercase">
                        <Wallet className="h-3 w-3" />
                        Price
                      </div>
                      <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                        €320,000
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                        Deposit Paid
                      </p>
                      <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                        €20,000
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                        Balance
                      </p>
                      <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                        €300,000
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* PANEL 2 — AUTOMATIC DOCUMENT CHECK (TRAFFIC-LIGHT AUDIT) */}
              <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6">
                <div>
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                    <div className="flex items-center gap-2">
                      <FileCheck2 className="h-4 w-4 text-primary-600" />
                      <h2 className="text-sm font-bold text-slate-900">
                        2. Automatic Document Check (Traffic-Light Audit)
                      </h2>
                    </div>
                    <span
                      className={cn(
                        "font-mono text-xs font-bold tabular-nums",
                        idFixed ? "text-emerald-700" : "text-red-700",
                      )}
                    >
                      {idFixed ? "3 / 3 Passed" : "2 Passed · 1 Stop"}
                    </span>
                  </div>

                  <div className="mt-4 space-y-3">
                    {/* Green Badge 1 */}
                    <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                      <div>
                        <p className="text-sm font-bold text-emerald-900">
                          10-Year Ownership Chain Verified (No Liens or
                          Encumbrances)
                        </p>
                        <p className="mt-0.5 text-xs text-emerald-800">
                          Confirmed continuous ownership since 18/05/2014 via{" "}
                          <span className="font-mono">
                            Previous_Ownership_Deed_2014.pdf
                          </span>
                          .
                        </p>
                      </div>
                    </div>

                    {/* Green Badge 2 */}
                    <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                      <div>
                        <p className="text-sm font-bold text-emerald-900">
                          Land Registry Numbers Match Across All 4 Files
                        </p>
                        <p className="mt-0.5 text-xs text-emerald-800">
                          Foglio 42, Particella 118, Subalterno 7 and seller tax
                          code{" "}
                          <span className="font-mono">RSSMRC80A01F205X</span>{" "}
                          match identically.
                        </p>
                      </div>
                    </div>

                    {/* Red Alert Badge OR Fixed Green Badge */}
                    {!idFixed ? (
                      <div
                        role="alert"
                        className="rounded-xl border border-red-200 bg-red-50 p-4"
                      >
                        <div className="flex items-start gap-3">
                          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-red-900">
                              STOP: Seller ID Card Expired on 12/06/2021 —
                              Request Valid ID Before Signing
                            </p>
                            <p className="mt-1 text-xs text-red-800">
                              Caught automatically from{" "}
                              <span className="font-mono font-semibold">
                                Seller_ID_Card_2021.pdf
                              </span>
                              . Discovering this at the signing table would
                              cancel the closing.
                            </p>

                            <div className="mt-3.5 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setReminderOpen(true)}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-red-700 whitespace-nowrap"
                              >
                                <MessageSquare className="h-3.5 w-3.5" />
                                <span>Generate Client Reminder</span>
                              </button>
                              <button
                                type="button"
                                onClick={handleSimulateIdReplaced}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100/60 whitespace-nowrap"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Simulate ID Replaced (Fix Issue)</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                        <div className="flex items-start gap-3">
                          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                          <div>
                            <p className="text-sm font-bold text-emerald-900">
                              Seller Identity Verified — Renewed ID Valid Until
                              12/06/2034
                            </p>
                            <p className="mt-0.5 text-xs text-emerald-800">
                              Replaced expired 2021 card with{" "}
                              <span className="font-mono font-semibold">
                                Seller_ID_Card_2034.pdf
                              </span>{" "}
                              (ID No. CA94821KL). Dossier is 100% cleared for
                              signing.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>

            {/* PANEL 3 — AUTO-FILLED NOTARIAL DEED DRAFT */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
                <div>
                  <div className="flex items-center gap-2">
                    <FileSignature className="h-4 w-4 text-primary-600" />
                    <h2 className="text-base font-bold text-slate-900">
                      3. Auto-Filled Notarial Deed Draft
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Every highlighted name, tax code, cadastral number, and
                    price is automatically linked back to its source document
                    (hover any highlighted value to inspect source).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCopyDeed}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 whitespace-nowrap"
                >
                  {copiedDeed ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-400" />
                      <span>Copied Deed Draft</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copy Deed Draft</span>
                    </>
                  )}
                </button>
              </div>

              {/* Clean Paper-Like Deed Draft View */}
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-5 font-serif text-sm leading-7 text-slate-800 md:p-7">
                <div className="mb-5 border-b border-slate-200 pb-3 text-center font-sans">
                  <p className="text-xs font-bold tracking-widest text-slate-500 uppercase">
                    Property Transfer Deed · Auto-Filled Closing Draft
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Dossier #2026-MI-084 — City of Milan
                  </p>
                </div>

                <p>
                  In the year 2026, before the undersigned Public Notary in
                  Milan, the following parties personally appeared to execute
                  this property transfer deed:
                </p>

                <p className="mt-3">
                  <strong className="font-sans text-xs uppercase text-slate-500">
                    1. Seller:
                  </strong>{" "}
                  <HighlightToken source="Previous_Ownership_Deed_2014.pdf & Signed_Purchase_Offer_320k.pdf">
                    Marco Rossi
                  </HighlightToken>
                  , Tax Code (Codice Fiscale){" "}
                  <HighlightToken source="Signed_Purchase_Offer_320k.pdf">
                    RSSMRC80A01F205X
                  </HighlightToken>
                  ,{" "}
                  {idFixed ? (
                    <HighlightToken
                      source="Seller_ID_Card_2034.pdf"
                      tone="emerald"
                    >
                      verified via National ID Card No. CA94821KL (valid until
                      12/06/2034)
                    </HighlightToken>
                  ) : (
                    <HighlightToken
                      source="Seller_ID_Card_2021.pdf"
                      tone="red"
                    >
                      [ACTION REQUIRED: Seller ID expired on 12/06/2021 —
                      request valid ID before signing]
                    </HighlightToken>
                  )}
                  ;
                </p>

                <p className="mt-3">
                  <strong className="font-sans text-xs uppercase text-slate-500">
                    2. Buyer:
                  </strong>{" "}
                  <HighlightToken source="Signed_Purchase_Offer_320k.pdf">
                    Giulia Bianchi
                  </HighlightToken>
                  , Tax Code (Codice Fiscale){" "}
                  <HighlightToken source="Signed_Purchase_Offer_320k.pdf">
                    BNCGLI88M45F205Z
                  </HighlightToken>
                  ;
                </p>

                <p className="mt-4">
                  <strong className="font-sans text-xs uppercase text-slate-900">
                    Article 1 — Property &amp; Land Registry (Catasto):
                  </strong>{" "}
                  The Seller{" "}
                  <HighlightToken source="Previous_Ownership_Deed_2014.pdf">
                    Marco Rossi
                  </HighlightToken>{" "}
                  sells and transfers full ownership to the Buyer{" "}
                  <HighlightToken source="Signed_Purchase_Offer_320k.pdf">
                    Giulia Bianchi
                  </HighlightToken>
                  , who accepts and purchases the residential apartment located
                  at{" "}
                  <HighlightToken source="Land_Registry_Record_Milan_Sub7.pdf">
                    Via Torino 18, Milan
                  </HighlightToken>
                  , recorded in the Milan Building Land Registry (Catasto) under{" "}
                  <HighlightToken source="Land_Registry_Record_Milan_Sub7.pdf">
                    Cat. A/2, Foglio 42, Particella 118, Subalterno 7
                  </HighlightToken>
                  , with an assessed cadastral value of{" "}
                  <HighlightToken source="Land_Registry_Record_Milan_Sub7.pdf">
                    €1,120.50
                  </HighlightToken>
                  .
                </p>

                <p className="mt-4">
                  <strong className="font-sans text-xs uppercase text-slate-900">
                    Article 2 — Ownership History &amp; Clear Title:
                  </strong>{" "}
                  The property was acquired by the Seller under the previous
                  deed of sale dated{" "}
                  <HighlightToken source="Previous_Ownership_Deed_2014.pdf">
                    18/05/2014 (Notary A. Bianchi, Milan)
                  </HighlightToken>
                  . The continuous 10-year ownership chain has been verified;
                  the apartment is transferred completely free and clear of
                  liens, encumbrances, or adverse claims.
                </p>

                <p className="mt-4">
                  <strong className="font-sans text-xs uppercase text-slate-900">
                    Article 3 — Purchase Price &amp; Payment Terms:
                  </strong>{" "}
                  The agreed total purchase price is{" "}
                  <HighlightToken source="Signed_Purchase_Offer_320k.pdf">
                    €320,000
                  </HighlightToken>{" "}
                  (Three Hundred Twenty Thousand Euros), of which{" "}
                  <HighlightToken source="Signed_Purchase_Offer_320k.pdf">
                    €20,000
                  </HighlightToken>{" "}
                  was previously paid as a binding deposit and the remaining{" "}
                  <HighlightToken source="Signed_Purchase_Offer_320k.pdf">
                    €300,000
                  </HighlightToken>{" "}
                  balance is settled in full upon signing of this deed.
                </p>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* MODAL 1 — CLIENT REMINDER (Ask Marco Rossi for valid ID + Simulate ID Replaced) */}
      <Dialog open={reminderOpen} onOpenChange={setReminderOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-4 w-4 text-primary-600" />
              <span>Client Reminder — Request Renewed Seller ID</span>
            </DialogTitle>
            <DialogDescription>
              Ready-to-send message asking Marco Rossi for a valid ID before
              signing day.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(["whatsapp", "email"] as const).map((channel) => (
              <button
                key={channel}
                type="button"
                onClick={() => setReminderChannel(channel)}
                className={cn(
                  "flex-1 rounded-md py-1.5 text-xs font-semibold transition-all",
                  reminderChannel === channel
                    ? "bg-white text-primary-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                {channel === "whatsapp" ? "WhatsApp Message" : "Email Draft"}
              </button>
            ))}
          </div>

          <textarea
            readOnly
            value={reminderMessage}
            rows={10}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-sans text-xs leading-relaxed text-slate-800 focus:outline-none"
          />

          <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-between">
            <button
              type="button"
              onClick={handleCopyReminder}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedReminder ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Message</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSimulateIdReplaced}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Simulate ID Replaced (Fix Issue)</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2 — SOURCE DOCUMENT PREVIEW */}
      <Dialog
        open={Boolean(inspectedFile)}
        onOpenChange={(open) => {
          if (!open) setInspectedFile(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {inspectedFile && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base">
                  <FileText className="h-4 w-4 text-primary-600" />
                  <span className="truncate font-mono text-sm">
                    {inspectedFile.fileName}
                  </span>
                </DialogTitle>
                <DialogDescription>
                  {inspectedFile.sourcePreviewTitle}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                {inspectedFile.sourcePreviewLines.map((row) => (
                  <div
                    key={row.label}
                    className={cn(
                      "flex items-baseline justify-between gap-4 rounded-lg px-2.5 py-2",
                      row.alert
                        ? "bg-red-100/80 text-red-900"
                        : "bg-white text-slate-800 border border-slate-100",
                    )}
                  >
                    <span className="text-slate-500">{row.label}</span>
                    <span
                      className={cn(
                        "text-right font-semibold",
                        row.alert ? "text-red-800" : "text-slate-900",
                      )}
                    >
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>

              <DialogFooter showCloseButton />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
