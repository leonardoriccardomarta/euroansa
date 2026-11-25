"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FileWarning,
  Folder,
  FolderOpen,
  History,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  RotateCcw,
  ScanText,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  XCircle,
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

type DemoFolder = "ROSSI DOC" | "PROPERTY" | "BANK" | "COMPLIANCE";

type DemoDoc = {
  id: string;
  folder: DemoFolder;
  fileName: string;
  originalFileName: string;
  category: string;
  checklistKey?: string;
  status: "verified" | "expired";
  summary: string;
  sizeLabel: string;
  sha256Short: string;
  uploadedAt: string;
  isNew?: boolean;
  extracted: {
    holder: string;
    fiscalCode: string;
    expiryDate?: string;
    referencePeriod?: string;
    netSalary?: string;
    loanDeductions?: string;
    grossAnnual?: string;
    bankName?: string;
    issueNote?: string;
  };
};

type AuditLogEntry = {
  id: string;
  timestamp: string;
  action: string;
  detail: string;
  actor: string;
  tone: "primary" | "emerald" | "red";
};

const FOLDERS: Array<{ id: DemoFolder; label: string; emptyHint: string }> = [
  {
    id: "ROSSI DOC",
    label: "ROSSI DOC",
    emptyHint: "Applicant identity, income, and bank statement documents.",
  },
  {
    id: "PROPERTY",
    label: "PROPERTY",
    emptyHint:
      "Cadastral surveys, floor plans, purchase proposals, and APE energy certificates are automatically routed here.",
  },
  {
    id: "BANK",
    label: "BANK",
    emptyHint:
      "Signed bank forms (PIES, DDM, credit approvals, and mortgage deeds) live here separately from the client checklist.",
  },
  {
    id: "COMPLIANCE",
    label: "COMPLIANCE",
    emptyHint:
      "Signed agency privacy notices, AML/KYC adequacy forms, and brokerage mandates.",
  },
];

const INITIAL_DOCS: DemoDoc[] = [
  {
    id: "doc-ci",
    folder: "ROSSI DOC",
    fileName: "ROSSI_NationalID_2031.pdf",
    originalFileName: "IMG_20260412_WA0004.pdf",
    category: "National ID (Front & Back)",
    checklistKey: "national_id",
    status: "verified",
    summary: "Valid until 15/03/2031 · Verified",
    sizeLabel: "1.4 MB",
    sha256Short: "8f4a21c9...d301",
    uploadedAt: "Today, 09:14",
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      expiryDate: "15/03/2031",
    },
  },
  {
    id: "doc-ts",
    folder: "ROSSI DOC",
    fileName: "ROSSI_HealthCard_2029.pdf",
    originalFileName: "tessera_fronte_retro.pdf",
    category: "Health Card / Tax Code",
    checklistKey: "health_card",
    status: "verified",
    summary: "Valid until 31/12/2029 · Verified",
    sizeLabel: "890 KB",
    sha256Short: "2c91e0b7...a842",
    uploadedAt: "Today, 09:14",
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      expiryDate: "31/12/2029",
    },
  },
  {
    id: "doc-bp1",
    folder: "ROSSI DOC",
    fileName: "ROSSI_Payslip_Jan2026.pdf",
    originalFileName: "cedolino_01_26.pdf",
    category: "Payslip (Month 1 of 3)",
    checklistKey: "payslip_1",
    status: "verified",
    summary: "Net: €1,850 · Deduction: €120",
    sizeLabel: "420 KB",
    sha256Short: "71d0f4e2...9b14",
    uploadedAt: "Today, 09:15",
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      referencePeriod: "January 2026",
      netSalary: "€1,850.00",
      loanDeductions: "€120.00 / mo",
    },
  },
  {
    id: "doc-bp2",
    folder: "ROSSI DOC",
    fileName: "ROSSI_Payslip_Feb2026.pdf",
    originalFileName: "cedolino_02_26.pdf",
    category: "Payslip (Month 2 of 3)",
    checklistKey: "payslip_2",
    status: "verified",
    summary: "Net: €1,850 · Deduction: €120",
    sizeLabel: "418 KB",
    sha256Short: "3e55a1c8...02f9",
    uploadedAt: "Today, 09:15",
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      referencePeriod: "February 2026",
      netSalary: "€1,850.00",
      loanDeductions: "€120.00 / mo",
    },
  },
  {
    id: "doc-bp3",
    folder: "ROSSI DOC",
    fileName: "ROSSI_Payslip_Mar2026.pdf",
    originalFileName: "cedolino_03_26.pdf",
    category: "Payslip (Month 3 of 3)",
    checklistKey: "payslip_3",
    status: "verified",
    summary: "Net: €1,850 · Deduction: €120",
    sizeLabel: "425 KB",
    sha256Short: "9a02bc71...5e11",
    uploadedAt: "Today, 09:15",
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      referencePeriod: "March 2026",
      netSalary: "€1,850.00",
      loanDeductions: "€120.00 / mo",
    },
  },
  {
    id: "doc-cud",
    folder: "ROSSI DOC",
    fileName: "ROSSI_CUD_2025.pdf",
    originalFileName: "CU2025_Rossi_Mario.pdf",
    category: "Annual Tax Statement (CUD)",
    checklistKey: "cud_2025",
    status: "verified",
    summary: "Gross Annual: €29,400",
    sizeLabel: "1.1 MB",
    sha256Short: "4f77d190...7c30",
    uploadedAt: "Today, 09:16",
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      referencePeriod: "Tax Year 2025",
      grossAnnual: "€29,400.00",
    },
  },
];

const INGESTED_DOCS: DemoDoc[] = [
  {
    id: "doc-ec",
    folder: "ROSSI DOC",
    fileName: "ROSSI_BankStatement_Q1_2026.pdf",
    originalFileName: "Movimenti_Conto_Trimestre.pdf",
    category: "3-Month Bank Statement",
    checklistKey: "bank_statement",
    status: "verified",
    summary: "Intesa Sanpaolo · Q1 2026 · Verified",
    sizeLabel: "2.3 MB",
    sha256Short: "c61a09e4...b718",
    uploadedAt: "Just now",
    isNew: true,
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      bankName: "Intesa Sanpaolo",
      referencePeriod: "Jan – Mar 2026",
    },
  },
  {
    id: "doc-pass-expired",
    folder: "ROSSI DOC",
    fileName: "ROSSI_Passport_2022.pdf",
    originalFileName: "scan_passaporto_vecchio.pdf",
    category: "Passport (Additional ID)",
    status: "expired",
    summary: "Expired on 10/04/2022 · Excluded from Bank Package",
    sizeLabel: "1.6 MB",
    sha256Short: "e918f3b2...41aa",
    uploadedAt: "Just now",
    isNew: true,
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      expiryDate: "10/04/2022",
      issueNote:
        "Document expired on 10/04/2022 — automatically excluded from bank export bundle.",
    },
  },
];

const CHECKLIST_ITEMS = [
  {
    key: "national_id",
    label: "National ID Card (Front & Back)",
    sub: "Exp. 15/03/2031",
  },
  {
    key: "health_card",
    label: "Health Card / Tax Code",
    sub: "Exp. 31/12/2029",
  },
  {
    key: "payslip_1",
    label: "Payslip — January 2026",
    sub: "€1,850 net · -€120 deduction",
  },
  {
    key: "payslip_2",
    label: "Payslip — February 2026",
    sub: "€1,850 net · -€120 deduction",
  },
  {
    key: "payslip_3",
    label: "Payslip — March 2026",
    sub: "€1,850 net · -€120 deduction",
  },
  {
    key: "cud_2025",
    label: "Annual Tax Statement (CUD 2025)",
    sub: "€29,400 gross annual",
  },
  {
    key: "bank_statement",
    label: "3-Month Bank Statement",
    sub: "Latest official Q1 statement",
  },
];

const SCAN_STAGES = [
  "Fetching Gmail attachments & verifying SHA-256 hashes…",
  "Running multimodal AI OCR & Italian document classification…",
  "Validating expiry dates, tax codes & routing into ROSSI DOC…",
];

function generateDemoHexToken(): string {
  const chars = "0123456789abcdef";
  let out = "";
  for (let i = 0; i < 48; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function DemoSandboxClient() {
  const [docs, setDocs] = React.useState<DemoDoc[]>(INITIAL_DOCS);
  const [activeFolder, setActiveFolder] = React.useState<DemoFolder>("ROSSI DOC");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [intakeCompleted, setIntakeCompleted] = React.useState(false);
  const [isScanning, setIsScanning] = React.useState(false);
  const [scanStageIdx, setScanStageIdx] = React.useState(0);

  // Modals
  const [inspectedDoc, setInspectedDoc] = React.useState<DemoDoc | null>(null);
  const [reminderOpen, setReminderOpen] = React.useState(false);
  const [reminderChannel, setReminderChannel] = React.useState<
    "whatsapp" | "email"
  >("whatsapp");
  const [copiedReminder, setCopiedReminder] = React.useState(false);

  const [exportOpen, setExportOpen] = React.useState(false);
  const [packageToken, setPackageToken] = React.useState<string | null>(null);
  const [packageExpiryLabel, setPackageExpiryLabel] = React.useState<string>("");
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [downloadingZip, setDownloadingZip] = React.useState(false);

  const [auditLogs, setAuditLogs] = React.useState<AuditLogEntry[]>([
    {
      id: "log-init",
      timestamp: "Today, 09:16",
      action: "Initial AI Intake Complete",
      detail: "6 files verified · CF RSSMRA85M01H501Z matched across all docs",
      actor: "Automated Pipeline",
      tone: "emerald",
    },
  ]);

  const expiredDocs = React.useMemo(
    () => docs.filter((d) => d.status === "expired"),
    [docs],
  );
  const validDocs = React.useMemo(
    () => docs.filter((d) => d.status === "verified"),
    [docs],
  );

  const satisfiedKeys = React.useMemo(() => {
    return new Set(
      validDocs
        .map((d) => d.checklistKey)
        .filter((k): k is string => Boolean(k)),
    );
  }, [validDocs]);

  const completedChecklistCount = CHECKLIST_ITEMS.filter((item) =>
    satisfiedKeys.has(item.key),
  ).length;
  const isReadyForBank = completedChecklistCount === CHECKLIST_ITEMS.length;

  const folderDocs = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docs.filter((d) => {
      if (d.folder !== activeFolder) return false;
      if (!q) return true;
      return (
        d.fileName.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.summary.toLowerCase().includes(q)
      );
    });
  }, [docs, activeFolder, searchQuery]);

  // 1. Simulate Email Intake & AI OCR (1.2s animation)
  const handleSimulateIntake = () => {
    if (isScanning || intakeCompleted) return;
    setActiveFolder("ROSSI DOC");
    setIsScanning(true);
    setScanStageIdx(0);

    const t1 = window.setTimeout(() => setScanStageIdx(1), 400);
    const t2 = window.setTimeout(() => setScanStageIdx(2), 820);
    const t3 = window.setTimeout(() => {
      setDocs((prev) => [...INGESTED_DOCS, ...prev]);
      setIntakeCompleted(true);
      setIsScanning(false);
      setAuditLogs((prev) => [
        {
          id: `log-alert-${Date.now()}`,
          timestamp: "Just now",
          action: "Compliance Alert Triggered",
          detail:
            "ROSSI_Passport_2022.pdf flagged expired (10/04/2022) and excluded",
          actor: "Deterministic Audit",
          tone: "red",
        },
        {
          id: `log-intake-${Date.now() + 1}`,
          timestamp: "Just now",
          action: "Email Intake & AI OCR",
          detail:
            "Ingested ROSSI_BankStatement_Q1_2026.pdf · Checklist 7/7 READY FOR BANK",
          actor: "Gmail OAuth Cron",
          tone: "emerald",
        },
        ...prev,
      ]);
      toast.success("AI OCR complete: 3-Month Bank Statement verified (7/7)", {
        description:
          "1 expired document (ROSSI_Passport_2022.pdf) was quarantined and excluded from the bank bundle.",
      });
    }, 1220);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  };

  // 2. Dynamic Client Reminder text
  const reminderText = React.useMemo(() => {
    const missingItems = CHECKLIST_ITEMS.filter(
      (item) => !satisfiedKeys.has(item.key),
    );
    const lines: string[] = [];

    if (reminderChannel === "email") {
      lines.push("Subject: Mortgage Application Update — Missing / Expired Documents (Mario Rossi)");
      lines.push("");
    }

    lines.push("Hi Mario,");
    lines.push("");
    lines.push(
      "We reviewed the documents for your €180,000 First-Home Mortgage application. To finalize your underwriting package for the bank, please send us:",
    );
    lines.push("");

    for (const item of missingItems) {
      lines.push(`• [MISSING] ${item.label} (${item.sub})`);
    }

    for (const exp of expiredDocs) {
      lines.push(
        `• [EXPIRED] ${exp.category} — the file uploaded (${exp.fileName}) expired on ${exp.extracted.expiryDate ?? "10/04/2022"}. Please provide a valid copy if required.`,
      );
    }

    if (missingItems.length === 0 && expiredDocs.length === 0) {
      lines.push("• All required documents are currently verified.");
    }

    lines.push("");
    lines.push(
      "You can reply directly to this message with the PDF or clear photo attached — our system will verify and file it automatically.",
    );
    lines.push("");
    lines.push("Best regards,");
    lines.push("ProntoPratica Underwriting Desk");
    return lines.join("\n");
  }, [satisfiedKeys, expiredDocs, reminderChannel]);

  const handleCopyReminder = async () => {
    try {
      await navigator.clipboard.writeText(reminderText);
      setCopiedReminder(true);
      toast.success("Reminder copied to clipboard");
      window.setTimeout(() => setCopiedReminder(false), 1800);
    } catch {
      toast.error("Could not copy automatically — select the text manually.");
    }
  };

  // 3. Export Bank Package (7-Day Link & ZIP)
  const handleOpenExport = () => {
    const token = packageToken ?? generateDemoHexToken();
    if (!packageToken) {
      setPackageToken(token);
      const exp = new Date();
      exp.setDate(exp.getDate() + 7);
      const formatted = exp.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
      setPackageExpiryLabel(`${formatted} · 7d 00h remaining`);
      setAuditLogs((prev) => [
        {
          id: `log-pkg-${Date.now()}`,
          timestamp: "Just now",
          action: "7-Day Bank Package Created",
          detail: `${validDocs.length} verified files bundled (expired excluded) · Token ${token.slice(0, 10)}…`,
          actor: "Demo Broker",
          tone: "primary",
        },
        ...prev,
      ]);
    }
    setExportOpen(true);
  };

  const shareUrl = packageToken
    ? `https://prontopratica.app/package/demo-9f8a7b?t=${packageToken}`
    : "";

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      toast.success("7-day encrypted share link copied");
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      toast.error("Copy failed — select the link manually.");
    }
  };

  const handleSimulateZipDownload = () => {
    if (downloadingZip) return;
    setDownloadingZip(true);
    window.setTimeout(() => {
      setDownloadingZip(false);
      toast.success("ROSSI_Mario_BankPackage.zip ready (Simulated Sandbox)", {
        description: `${validDocs.length} verified files structured in ROSSI DOC/ — expired passport excluded.`,
      });
      setAuditLogs((prev) => [
        {
          id: `log-zip-${Date.now()}`,
          timestamp: "Just now",
          action: "ZIP Archive Exported",
          detail: `ROSSI_Mario_BankPackage.zip (${validDocs.length} verified files)`,
          actor: "Demo Broker",
          tone: "primary",
        },
        ...prev,
      ]);
    }, 650);
  };

  const handleResetDemo = () => {
    setDocs(INITIAL_DOCS);
    setActiveFolder("ROSSI DOC");
    setSearchQuery("");
    setIntakeCompleted(false);
    setIsScanning(false);
    setPackageToken(null);
    setPackageExpiryLabel("");
    setAuditLogs([
      {
        id: "log-init",
        timestamp: "Today, 09:16",
        action: "Initial AI Intake Complete",
        detail: "6 files verified · CF RSSMRA85M01H501Z matched across all docs",
        actor: "Automated Pipeline",
        tone: "emerald",
      },
    ]);
    toast("Sandbox reset to initial state");
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Sandbox Notice Bar */}
      <div className="border-b border-primary-200 bg-primary-50">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 md:px-8">
          <div className="flex items-center gap-2 text-xs font-medium text-primary-900">
            <ShieldCheck className="h-4 w-4 shrink-0 text-primary-600" />
            <span>
              <strong className="font-semibold">SANDBOX DEMO MODE</strong> —
              Synthetic client data (Mario Rossi). Zero connection to production
              studio databases.
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary-200 bg-white px-2.5 text-xs font-semibold text-primary-800 transition-colors hover:bg-primary-100/60 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
            <Link
              href="/pitch"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Pitch Deck</span>
            </Link>
          </div>
        </div>
      </div>

      {/* App Shell Header (Matches ProntoPratica AppShell) */}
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
                Applications
              </span>
              <span
                className="hidden text-slate-300 sm:inline"
                aria-hidden="true"
              >
                /
              </span>
              <span className="truncate font-semibold text-slate-800">
                Mario Rossi
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
            <span className="hidden sm:inline">Demo Broker Workspace</span>
            <span className="font-mono font-semibold text-slate-700">
              EU-R2 Isolated
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 md:px-8 md:py-7">
        {/* Case Summary Header Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Mario Rossi
                </h1>
                <span className="font-mono text-sm font-medium text-slate-500">
                  RSSMRA85M01H501Z
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-600">
                <span className="font-semibold text-slate-900 tabular-nums">
                  First-Home Mortgage: €180,000
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="tabular-nums">Property Value: €225,000</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="tabular-nums">LTV 80%</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span>Permanent Employee</span>
              </div>
            </div>

            {/* Dynamic Case Status Indicator (Not hue-only: explicit icon + label) */}
            <div className="flex items-center gap-3 shrink-0">
              <div
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-bold tracking-wide uppercase transition-colors",
                  isReadyForBank
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-amber-200 bg-amber-50 text-amber-800",
                )}
              >
                {isReadyForBank ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Clock className="h-4 w-4 text-amber-600" />
                )}
                <span>
                  {isReadyForBank ? "READY FOR BANK" : "INCOMPLETE DOCS"}
                </span>
              </div>
            </div>
          </div>

          {/* Interactive Live Demo Controls Toolbar */}
          <div className="mt-5 border-t border-slate-100 pt-5">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Live Demo Controls
              </span>
              <span className="text-xs text-slate-400">
                45-second walkthrough actions
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {/* Action 1: Simulate Email Intake & AI OCR */}
              <button
                type="button"
                onClick={handleSimulateIntake}
                disabled={isScanning || intakeCompleted}
                className={cn(
                  "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-all whitespace-nowrap",
                  intakeCompleted
                    ? "border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-default"
                    : "bg-primary-600 text-white shadow-sm hover:bg-primary-700 active:scale-[0.99] disabled:opacity-70",
                )}
              >
                {isScanning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Scanning with AI OCR…</span>
                  </>
                ) : intakeCompleted ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>Email Intake &amp; AI OCR Completed</span>
                  </>
                ) : (
                  <>
                    <ScanText className="h-4 w-4" />
                    <span>Simulate Email Intake &amp; AI OCR</span>
                  </>
                )}
              </button>

              {/* Action 2: Generate Client Reminder */}
              <button
                type="button"
                onClick={() => setReminderOpen(true)}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 shadow-xs transition-colors hover:bg-slate-50 active:scale-[0.99] whitespace-nowrap"
              >
                <MessageSquare className="h-4 w-4 text-primary-600" />
                <span>Generate Client Reminder</span>
              </button>

              {/* Action 3: Export Bank Package */}
              <button
                type="button"
                onClick={handleOpenExport}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-900 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 active:scale-[0.99] whitespace-nowrap"
              >
                <Archive className="h-4 w-4" />
                <span>Export Bank Package (7-Day Link &amp; ZIP)</span>
              </button>
            </div>

            {/* Scanning Progress Strip */}
            {isScanning && (
              <div className="mt-4 rounded-xl border border-primary-200 bg-primary-50/70 p-4">
                <div className="flex items-center justify-between gap-3 text-xs font-semibold text-primary-900">
                  <div className="flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-primary-600" />
                    <span>{SCAN_STAGES[scanStageIdx]}</span>
                  </div>
                  <span className="font-mono text-primary-700 tabular-nums">
                    {scanStageIdx === 0
                      ? "33%"
                      : scanStageIdx === 1
                        ? "68%"
                        : "95%"}
                  </span>
                </div>
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-primary-100">
                  <div
                    className="h-full bg-primary-600 transition-all duration-300"
                    style={{
                      width:
                        scanStageIdx === 0
                          ? "33%"
                          : scanStageIdx === 1
                            ? "68%"
                            : "95%",
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Red Compliance Alert Banner (Appears when expired passport is ingested) */}
        {expiredDocs.length > 0 && (
          <section
            role="alert"
            className="flex flex-col justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900 shadow-xs sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div>
                <p className="text-sm font-bold text-red-900">
                  Expired Document Detected (Exp: 10/04/2022) — Excluded from
                  Bank Package
                </p>
                <p className="mt-0.5 text-xs text-red-700">
                  <span className="font-mono font-semibold">
                    ROSSI_Passport_2022.pdf
                  </span>{" "}
                  failed deterministic date validation against today&apos;s date
                  (Europe/Rome). It stays quarantined for audit review and will
                  not be included in the bank ZIP.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setInspectedDoc(expiredDocs[0] ?? null)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100/60 whitespace-nowrap"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Inspect OCR</span>
              </button>
              <button
                type="button"
                onClick={() => setReminderOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-red-700 whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Notify Client</span>
              </button>
            </div>
          </section>
        )}

        {/* Main 2-Column Workspace Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* LEFT COLUMN (8 cols): Folders & Document List */}
          <div className="space-y-6 lg:col-span-8">
            <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
              {/* Folder Tabs + Search Header */}
              <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
                <div
                  role="tablist"
                  aria-label="Application document folders"
                  className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
                >
                  {FOLDERS.map((folder) => {
                    const count = docs.filter(
                      (d) => d.folder === folder.id,
                    ).length;
                    const active = activeFolder === folder.id;
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveFolder(folder.id)}
                        className={cn(
                          "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all whitespace-nowrap",
                          active
                            ? "bg-white text-primary-700 shadow-xs"
                            : "text-slate-600 hover:text-slate-900",
                        )}
                      >
                        {active ? (
                          <FolderOpen className="h-3.5 w-3.5 text-primary-600" />
                        ) : (
                          <Folder className="h-3.5 w-3.5 text-slate-400" />
                        )}
                        <span>{folder.label}</span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter files…"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-primary-600 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Document Rows */}
              {folderDocs.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                    <Folder className="h-5 w-5" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-slate-800">
                    No files in {activeFolder}
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-500">
                    {FOLDERS.find((f) => f.id === activeFolder)?.emptyHint}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {folderDocs.map((doc) => {
                    const isExpired = doc.status === "expired";
                    return (
                      <div
                        key={doc.id}
                        className={cn(
                          "flex flex-col justify-between gap-3 px-4 py-3.5 transition-colors sm:flex-row sm:items-center",
                          isExpired
                            ? "bg-red-50/50 hover:bg-red-50"
                            : doc.isNew
                              ? "bg-emerald-50/40 hover:bg-emerald-50/70"
                              : "hover:bg-slate-50",
                        )}
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <div
                            className={cn(
                              "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                              isExpired
                                ? "bg-red-100 text-red-600"
                                : "bg-primary-50 text-primary-600",
                            )}
                          >
                            {isExpired ? (
                              <FileWarning className="h-4 w-4" />
                            ) : (
                              <FileText className="h-4 w-4" />
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {doc.fileName}
                              </p>
                              {doc.isNew && (
                                <span
                                  className={cn(
                                    "text-[11px] font-bold uppercase",
                                    isExpired
                                      ? "text-red-700"
                                      : "text-emerald-700",
                                  )}
                                >
                                  · New Intake
                                </span>
                              )}
                            </div>

                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                              <span>{doc.category}</span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={cn(
                                  "font-medium tabular-nums",
                                  isExpired
                                    ? "text-red-700"
                                    : "text-slate-700",
                                )}
                              >
                                {doc.summary}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {doc.sizeLabel}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 sm:justify-end shrink-0">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap",
                              isExpired ? "text-red-700" : "text-emerald-700",
                            )}
                          >
                            {isExpired ? (
                              <>
                                <XCircle className="h-3.5 w-3.5" />
                                <span>Expired</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Verified</span>
                              </>
                            )}
                          </span>

                          <button
                            type="button"
                            onClick={() => setInspectedDoc(doc)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
                          >
                            <Eye className="h-3.5 w-3.5 text-slate-500" />
                            <span>OCR Data</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Simulated Audit Trail Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-primary-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Underwriting Audit Log
                  </h2>
                </div>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {auditLogs.length} events
                </span>
              </div>

              <div className="mt-3 space-y-2.5">
                {auditLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-col justify-between gap-1 rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p
                        className={cn(
                          "text-xs font-semibold",
                          entry.tone === "red"
                            ? "text-red-700"
                            : entry.tone === "emerald"
                              ? "text-emerald-800"
                              : "text-primary-800",
                        )}
                      >
                        {entry.action}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {entry.detail}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                      <span>{entry.actor}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {entry.timestamp}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* RIGHT COLUMN (4 cols): Deterministic Pre-Scoring + Dynamic Checklist */}
          <div className="space-y-6 lg:col-span-4">
            {/* Deterministic Pre-Scoring Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-primary-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Deterministic Pre-Scoring
                  </h2>
                </div>
                <span className="text-xs font-semibold text-emerald-700">
                  35% DTI Rule
                </span>
              </div>

              <div className="mt-4 space-y-3">
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-slate-600">Avg. Net Monthly Income</span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    €1,850
                  </span>
                </div>

                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-slate-600">
                    Existing Debt Deductions
                  </span>
                  <span className="font-semibold text-red-600 tabular-nums">
                    -€120 / mo
                  </span>
                </div>

                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-slate-600">
                    Annual Gross (CUD 2025)
                  </span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    €29,400
                  </span>
                </div>

                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-800">
                      Max Sustainable Installment
                    </span>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div className="mt-1 text-2xl font-bold text-emerald-900 tabular-nums">
                    €527 / mo
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-emerald-700 tabular-nums">
                    (€1,850 × 35%) − €120 = €527.50
                  </p>
                </div>
              </div>
            </section>

            {/* Dynamic Checklist Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="h-4 w-4 text-primary-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Underwriting Checklist
                  </h2>
                </div>
                <span
                  className={cn(
                    "font-mono text-xs font-bold tabular-nums",
                    isReadyForBank ? "text-emerald-700" : "text-amber-700",
                  )}
                >
                  {completedChecklistCount} / {CHECKLIST_ITEMS.length}
                </span>
              </div>

              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={cn(
                    "h-full transition-all duration-500",
                    isReadyForBank ? "bg-emerald-600" : "bg-primary-600",
                  )}
                  style={{
                    width: `${(completedChecklistCount / CHECKLIST_ITEMS.length) * 100}%`,
                  }}
                />
              </div>

              <ul className="mt-4 divide-y divide-slate-100">
                {CHECKLIST_ITEMS.map((item) => {
                  const done = satisfiedKeys.has(item.key);
                  return (
                    <li
                      key={item.key}
                      className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {done ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">
                            {item.label}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {item.sub}
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "text-[11px] font-semibold whitespace-nowrap shrink-0",
                          done ? "text-emerald-700" : "text-amber-700",
                        )}
                      >
                        {done ? "Verified" : "Missing"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </div>
      </main>

      {/* MODAL 1: OCR Extraction Inspector */}
      <Dialog
        open={Boolean(inspectedDoc)}
        onOpenChange={(open) => {
          if (!open) setInspectedDoc(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {inspectedDoc && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base">
                  <ScanText className="h-4 w-4 text-primary-600" />
                  <span className="truncate">{inspectedDoc.fileName}</span>
                </DialogTitle>
                <DialogDescription>
                  Structured JSON fields extracted automatically by AI OCR &amp;
                  deterministic validation rules.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-xs">
                {inspectedDoc.extracted.issueNote && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <span>{inspectedDoc.extracted.issueNote}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <div>
                    <p className="text-[11px] text-slate-500">Original Name</p>
                    <p className="mt-0.5 truncate font-mono font-medium text-slate-900">
                      {inspectedDoc.originalFileName}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">SHA-256 Hash</p>
                    <p className="mt-0.5 font-mono font-medium text-slate-900">
                      {inspectedDoc.sha256Short}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Holder</p>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {inspectedDoc.extracted.holder}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Tax Code (CF)</p>
                    <p className="mt-0.5 font-mono font-semibold text-slate-900">
                      {inspectedDoc.extracted.fiscalCode}
                    </p>
                  </div>
                  {inspectedDoc.extracted.expiryDate && (
                    <div>
                      <p className="text-[11px] text-slate-500">Expiry Date</p>
                      <p
                        className={cn(
                          "mt-0.5 font-mono font-semibold",
                          inspectedDoc.status === "expired"
                            ? "text-red-700"
                            : "text-emerald-700",
                        )}
                      >
                        {inspectedDoc.extracted.expiryDate}
                      </p>
                    </div>
                  )}
                  {inspectedDoc.extracted.referencePeriod && (
                    <div>
                      <p className="text-[11px] text-slate-500">Period</p>
                      <p className="mt-0.5 font-semibold text-slate-900">
                        {inspectedDoc.extracted.referencePeriod}
                      </p>
                    </div>
                  )}
                  {inspectedDoc.extracted.netSalary && (
                    <div>
                      <p className="text-[11px] text-slate-500">Net Salary</p>
                      <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                        {inspectedDoc.extracted.netSalary}
                      </p>
                    </div>
                  )}
                  {inspectedDoc.extracted.loanDeductions && (
                    <div>
                      <p className="text-[11px] text-slate-500">
                        Debt Deductions
                      </p>
                      <p className="mt-0.5 font-semibold text-red-700 tabular-nums">
                        {inspectedDoc.extracted.loanDeductions}
                      </p>
                    </div>
                  )}
                  {inspectedDoc.extracted.grossAnnual && (
                    <div>
                      <p className="text-[11px] text-slate-500">Gross Annual</p>
                      <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                        {inspectedDoc.extracted.grossAnnual}
                      </p>
                    </div>
                  )}
                  {inspectedDoc.extracted.bankName && (
                    <div>
                      <p className="text-[11px] text-slate-500">Bank</p>
                      <p className="mt-0.5 font-semibold text-slate-900">
                        {inspectedDoc.extracted.bankName}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              <DialogFooter showCloseButton />
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL 2: Generate Client Reminder */}
      <Dialog open={reminderOpen} onOpenChange={setReminderOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-4 w-4 text-primary-600" />
              <span>Auto-Drafted Client Reminder</span>
            </DialogTitle>
            <DialogDescription>
              Dynamically generated exclusively from missing checklist items and
              flagged expired documents.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setReminderChannel("whatsapp")}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors",
                  reminderChannel === "whatsapp"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={() => setReminderChannel("email")}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors",
                  reminderChannel === "email"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900",
                )}
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Email</span>
              </button>
            </div>

            <textarea
              readOnly
              rows={11}
              value={reminderText}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-800 focus:outline-none"
            />
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setReminderOpen(false)}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleCopyReminder}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary-600 px-4 text-xs font-semibold text-white hover:bg-primary-700"
            >
              {copiedReminder ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Message</span>
                </>
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: Export Bank Package (7-Day Link & ZIP) */}
      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Archive className="h-4 w-4 text-primary-600" />
              <span>Bank Package Ready for Dispatch</span>
            </DialogTitle>
            <DialogDescription>
              Encrypted 7-day share link and folder-structured ZIP archive.
              Expired or unverified files are automatically excluded.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 text-xs">
            {/* Encrypted Link Box */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold text-slate-800">
                  <Link2 className="h-3.5 w-3.5 text-primary-600" />
                  <span>7-Day Expiring Share Link</span>
                </span>
                <span className="font-mono text-[11px] font-semibold text-emerald-700 tabular-nums">
                  TTL: {packageExpiryLabel || "7d 00h"}
                </span>
              </div>

              <div className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="h-9 flex-1 rounded-md border border-slate-200 bg-white px-2.5 font-mono text-[11px] text-slate-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Included Valid Files Summary */}
            <div className="rounded-lg border border-slate-200 bg-white p-3.5">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="font-semibold text-slate-900">
                  Included Verified Files ({validDocs.length})
                </span>
                {expiredDocs.length > 0 && (
                  <span className="font-semibold text-red-700">
                    {expiredDocs.length} expired excluded
                  </span>
                )}
              </div>
              <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto">
                {validDocs.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center justify-between text-slate-700"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span className="truncate font-mono text-[11px]">
                        {d.folder}/{d.fileName}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {d.sizeLabel}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <DialogFooter>
            <button
              type="button"
              onClick={() => setExportOpen(false)}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleSimulateZipDownload}
              disabled={downloadingZip}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary-600 px-4 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
            >
              {downloadingZip ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Bundling ZIP…</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  <span>Download ZIP Archive</span>
                </>
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
