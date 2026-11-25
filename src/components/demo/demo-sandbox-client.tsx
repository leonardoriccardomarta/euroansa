"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import JSZip from "jszip";
import { toast } from "sonner";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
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
  Inbox,
  Landmark,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  Paperclip,
  RotateCcw,
  ScanText,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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
  uploadedAt: string;
  isNew?: boolean;
  docPreviewType: "id" | "health" | "payslip" | "cud" | "bank" | "passport";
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
    emptyHint:
      "Run Step 1 above to watch Mario Rossi's messy email attachments get renamed, verified, and sorted here automatically.",
  },
  {
    id: "PROPERTY",
    label: "PROPERTY",
    emptyHint:
      "Property deeds, floor plans, purchase offers, and energy certificates are automatically routed here when received.",
  },
  {
    id: "BANK",
    label: "BANK",
    emptyHint:
      "Signed bank forms (PIES, credit approvals, mortgage deeds) are stored here separately from the client checklist.",
  },
  {
    id: "COMPLIANCE",
    label: "COMPLIANCE",
    emptyHint:
      "Signed privacy consent, AML/KYC forms, and brokerage mandates live here for legal audit readiness.",
  },
];

const FIRST_EMAIL_BATCH: DemoDoc[] = [
  {
    id: "doc-pass-expired",
    folder: "ROSSI DOC",
    fileName: "ROSSI_Passport_2022.pdf",
    originalFileName: "passaporto_vecchio_scan.pdf",
    category: "Identity Document (Passport)",
    status: "expired",
    summary: "Expired 10/04/2022 · Rejected & Blocked from Bank ZIP",
    sizeLabel: "1.6 MB",
    uploadedAt: "Just now",
    docPreviewType: "passport",
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      expiryDate: "10/04/2022",
      issueNote:
        "Document expired on 10/04/2022. Quarantined automatically and flagged so the broker requests a valid ID.",
    },
  },
  {
    id: "doc-ts",
    folder: "ROSSI DOC",
    fileName: "ROSSI_HealthCard_2029.pdf",
    originalFileName: "tessera_fronte_retro.pdf",
    category: "Health Card / Italian Tax Code",
    checklistKey: "health_card",
    status: "verified",
    summary: "Valid until 31/12/2029 · Verified",
    sizeLabel: "890 KB",
    uploadedAt: "Just now",
    docPreviewType: "health",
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
    summary: "Net €1,850 · Existing Loan -€120",
    sizeLabel: "420 KB",
    uploadedAt: "Just now",
    docPreviewType: "payslip",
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
    summary: "Net €1,850 · Existing Loan -€120",
    sizeLabel: "418 KB",
    uploadedAt: "Just now",
    docPreviewType: "payslip",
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
    summary: "Net €1,850 · Existing Loan -€120",
    sizeLabel: "425 KB",
    uploadedAt: "Just now",
    docPreviewType: "payslip",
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
    originalFileName: "CU2025_scan.pdf",
    category: "Annual Tax Statement (CUD 2025)",
    checklistKey: "cud_2025",
    status: "verified",
    summary: "Annual Gross: €29,400",
    sizeLabel: "1.1 MB",
    uploadedAt: "Just now",
    docPreviewType: "cud",
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      referencePeriod: "Tax Year 2025",
      grossAnnual: "€29,400.00",
    },
  },
];

const REPLY_EMAIL_DOCS: DemoDoc[] = [
  {
    id: "doc-ci",
    folder: "ROSSI DOC",
    fileName: "ROSSI_NationalID_2031.pdf",
    originalFileName: "IMG_20260412_WA0004.jpg",
    category: "Valid Identity Document (National ID)",
    checklistKey: "national_id",
    status: "verified",
    summary: "Valid until 15/03/2031 · Verified (Replaces Expired Passport)",
    sizeLabel: "1.4 MB",
    uploadedAt: "Just now",
    isNew: true,
    docPreviewType: "id",
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      expiryDate: "15/03/2031",
    },
  },
  {
    id: "doc-ec",
    folder: "ROSSI DOC",
    fileName: "ROSSI_BankStatement_Q1_2026.pdf",
    originalFileName: "Movimenti_Conto_Q1.pdf",
    category: "3-Month Bank Statement",
    checklistKey: "bank_statement",
    status: "verified",
    summary: "Intesa Sanpaolo · Jan–Mar 2026 · Verified",
    sizeLabel: "2.3 MB",
    uploadedAt: "Just now",
    isNew: true,
    docPreviewType: "bank",
    extracted: {
      holder: "Mario Rossi",
      fiscalCode: "RSSMRA85M01H501Z",
      bankName: "Intesa Sanpaolo",
      referencePeriod: "Jan – Mar 2026",
    },
  },
];

const CHECKLIST_ITEMS = [
  { key: "national_id", label: "Valid Identity Document", sub: "Unexpired National ID or Passport" },
  { key: "health_card", label: "Health Card / Tax Code", sub: "Italian Codice Fiscale" },
  { key: "payslip_1", label: "Payslip — Jan 2026", sub: "Net salary & deductions" },
  { key: "payslip_2", label: "Payslip — Feb 2026", sub: "Net salary & deductions" },
  { key: "payslip_3", label: "Payslip — Mar 2026", sub: "Net salary & deductions" },
  { key: "cud_2025", label: "Annual Tax Statement (CUD)", sub: "Tax year 2025" },
  { key: "bank_statement", label: "3-Month Bank Statement", sub: "Latest Q1 bank activity" },
];

const SAMPLE_BANKS = [
  { name: "Intesa Sanpaolo", maxLtv: "80% (100% Consap)", dtiRule: "35% net income", note: "Requires 3 payslips + Q1 bank statement" },
  { name: "UniCredit", maxLtv: "80%", dtiRule: "33–35% net income", note: "CUD + 3 recent payslips + valid ID" },
  { name: "Banco BPM", maxLtv: "80%", dtiRule: "35% net income", note: "Strict expiry check on all IDs" },
  { name: "Crédit Agricole Italia", maxLtv: "80% (100% Green)", dtiRule: "35% net income", note: "Energy class A/B discount available" },
  { name: "BNL BNP Paribas", maxLtv: "80%", dtiRule: "35% net income", note: "Mandatory 3-month statement check" },
];

function generateDemoHexToken(): string {
  const chars = "0123456789abcdef";
  let out = "";
  for (let i = 0; i < 48; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

/* Realistic Visual Document Preview inside the Inspector Modal */
function DocumentVisualMock({ doc }: { doc: DemoDoc }) {
  if (doc.docPreviewType === "passport") {
    return (
      <div className="relative flex h-full min-h-[250px] flex-col justify-between rounded-xl border border-red-200 bg-gradient-to-br from-rose-50 to-white p-5">
        <div className="flex items-center justify-between border-b border-red-100 pb-3">
          <div>
            <p className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
              Repubblica Italiana · Passaporto
            </p>
            <p className="mt-0.5 text-sm font-bold text-slate-900">
              ROSSI / MARIO
            </p>
          </div>
          <span className="rounded-md border border-red-300 bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700 uppercase">
            Expired
          </span>
        </div>

        <div className="my-4 space-y-2 text-xs text-slate-600">
          <div className="flex justify-between">
            <span className="text-slate-400">Tax Code</span>
            <span className="font-mono font-semibold text-slate-800">
              RSSMRA85M01H501Z
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Issued</span>
            <span className="font-mono">10/04/2012</span>
          </div>
          <div className="flex justify-between rounded-md bg-red-100/80 px-2 py-1 text-red-800">
            <span className="font-semibold">Expiry Date</span>
            <span className="font-mono font-bold">10/04/2022</span>
          </div>
        </div>

        <p className="font-mono text-[10px] text-slate-400">
          Raw attachment: {doc.originalFileName}
        </p>
      </div>
    );
  }

  if (doc.docPreviewType === "payslip") {
    return (
      <div className="flex h-full min-h-[250px] flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
        <div className="border-b border-slate-100 pb-3">
          <p className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
            Cedolino Paga · {doc.extracted.referencePeriod}
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900">
            Mario Rossi — Permanent Employee
          </p>
        </div>

        <div className="my-3 space-y-2 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Gross Monthly Salary</span>
            <span className="font-mono tabular-nums">€2,450.00</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Taxes &amp; Social Security</span>
            <span className="font-mono tabular-nums">-€480.00</span>
          </div>
          <div className="flex justify-between rounded-md bg-amber-50 px-2 py-1 text-amber-900">
            <span className="font-medium">Payroll Loan Deduction</span>
            <span className="font-mono font-bold tabular-nums">-€120.00</span>
          </div>
          <div className="flex justify-between rounded-md bg-emerald-50 px-2 py-1.5 text-emerald-900">
            <span className="font-bold">Net Paid to Bank</span>
            <span className="font-mono font-bold tabular-nums">€1,850.00</span>
          </div>
        </div>

        <p className="font-mono text-[10px] text-slate-400">
          Raw attachment: {doc.originalFileName}
        </p>
      </div>
    );
  }

  if (doc.docPreviewType === "bank") {
    return (
      <div className="flex h-full min-h-[250px] flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
        <div className="border-b border-slate-100 pb-3">
          <p className="text-[10px] font-bold tracking-widest text-primary-600 uppercase">
            Intesa Sanpaolo · Quarterly Statement
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900">
            Account Holder: Mario Rossi
          </p>
        </div>

        <div className="my-3 space-y-1.5 text-xs">
          <div className="flex justify-between border-b border-slate-100 pb-1.5">
            <span className="text-slate-600">27 Jan · Salary Credit</span>
            <span className="font-mono font-semibold text-emerald-700">+€1,850.00</span>
          </div>
          <div className="flex justify-between border-b border-slate-100 pb-1.5">
            <span className="text-slate-600">27 Feb · Salary Credit</span>
            <span className="font-mono font-semibold text-emerald-700">+€1,850.00</span>
          </div>
          <div className="flex justify-between border-b border-slate-100 pb-1.5">
            <span className="text-slate-600">27 Mar · Salary Credit</span>
            <span className="font-mono font-semibold text-emerald-700">+€1,850.00</span>
          </div>
          <div className="flex justify-between pt-1 font-semibold text-slate-900">
            <span>Closing Balance (31 Mar 2026)</span>
            <span className="font-mono">€38,420.00</span>
          </div>
        </div>

        <p className="font-mono text-[10px] text-slate-400">
          Raw attachment: {doc.originalFileName}
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-[250px] flex-col justify-between rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 to-white p-5">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div>
          <p className="text-[10px] font-bold tracking-widest text-slate-400 uppercase">
            Italian Official Document
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900">
            {doc.category}
          </p>
        </div>
        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
      </div>

      <div className="my-4 space-y-2 text-xs text-slate-600">
        <div className="flex justify-between">
          <span className="text-slate-400">Full Name</span>
          <span className="font-semibold text-slate-900">{doc.extracted.holder}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-400">Tax Code (CF)</span>
          <span className="font-mono font-semibold text-slate-900">
            {doc.extracted.fiscalCode}
          </span>
        </div>
        {doc.extracted.expiryDate && (
          <div className="flex justify-between rounded-md bg-emerald-50 px-2 py-1 text-emerald-800">
            <span className="font-medium">Valid Until</span>
            <span className="font-mono font-bold">{doc.extracted.expiryDate}</span>
          </div>
        )}
        {doc.extracted.grossAnnual && (
          <div className="flex justify-between rounded-md bg-primary-50 px-2 py-1 text-primary-900">
            <span className="font-medium">Annual Gross Income</span>
            <span className="font-mono font-bold">{doc.extracted.grossAnnual}</span>
          </div>
        )}
      </div>

      <p className="font-mono text-[10px] text-slate-400">
        Raw attachment: {doc.originalFileName}
      </p>
    </div>
  );
}

export function DemoSandboxClient() {
  // Progressive 4-step workflow state
  const [step1Done, setStep1Done] = React.useState(false);
  const [step2Done, setStep2Done] = React.useState(false);
  const [step3Done, setStep3Done] = React.useState(false);
  const [step4Done, setStep4Done] = React.useState(false);

  const [docs, setDocs] = React.useState<DemoDoc[]>([]);
  const [activeFolder, setActiveFolder] = React.useState<DemoFolder>("ROSSI DOC");
  const [searchQuery, setSearchQuery] = React.useState("");

  // Live processing animation state
  const [isProcessingStep1, setIsProcessingStep1] = React.useState(false);
  const [processingIndex, setProcessingIndex] = React.useState(-1);
  const [isProcessingStep3, setIsProcessingStep3] = React.useState(false);

  // Modals
  const [inspectedDoc, setInspectedDoc] = React.useState<DemoDoc | null>(null);
  const [reminderOpen, setReminderOpen] = React.useState(false);
  const [reminderChannel, setReminderChannel] = React.useState<
    "whatsapp" | "email"
  >("whatsapp");
  const [copiedReminder, setCopiedReminder] = React.useState(false);

  const [exportOpen, setExportOpen] = React.useState(false);
  const [banksOpen, setBanksOpen] = React.useState(false);
  const [packageToken, setPackageToken] = React.useState<string | null>(null);
  const [packageExpiryLabel, setPackageExpiryLabel] = React.useState("");
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [downloadingZip, setDownloadingZip] = React.useState(false);

  const [auditLogs, setAuditLogs] = React.useState<AuditLogEntry[]>([
    {
      id: "log-start",
      timestamp: "09:12",
      action: "New Email Detected in Gmail Inbox",
      detail:
        "mario.rossi@email.it sent 6 unsorted attachments (photos & PDFs) — waiting for AI intake.",
      actor: "Gmail Sync",
      tone: "primary",
    },
  ]);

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
  const hasPayslips = satisfiedKeys.has("payslip_1");

  const folderDocs = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docs.filter((d) => {
      if (d.folder !== activeFolder) return false;
      if (!q) return true;
      return (
        d.fileName.toLowerCase().includes(q) ||
        d.originalFileName.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
      );
    });
  }, [docs, activeFolder, searchQuery]);

  // STEP 1: Process the messy initial email file-by-file so everyone sees the AI in action
  const handleRunStep1 = () => {
    if (isProcessingStep1 || step1Done) return;
    clearTimers();
    setActiveFolder("ROSSI DOC");
    setIsProcessingStep1(true);
    setProcessingIndex(0);

    FIRST_EMAIL_BATCH.forEach((doc, idx) => {
      const t = window.setTimeout(() => {
        setProcessingIndex(idx);
        setDocs((prev) => {
          if (prev.some((d) => d.id === doc.id)) return prev;
          return [...prev, doc];
        });
      }, (idx + 1) * 260);
      timersRef.current.push(t);
    });

    const finishTimer = window.setTimeout(() => {
      setIsProcessingStep1(false);
      setProcessingIndex(-1);
      setStep1Done(true);
      setAuditLogs((prev) => [
        {
          id: `log-exp-${Date.now()}`,
          timestamp: "Just now",
          action: "Expired Document Blocked",
          detail:
            "ROSSI_Passport_2022.pdf expired on 10/04/2022 — quarantined & excluded from bank export.",
          actor: "Compliance Engine",
          tone: "red",
        },
        {
          id: `log-step1-${Date.now() + 1}`,
          timestamp: "Just now",
          action: "AI Intake & Sorting Finished (5/7)",
          detail:
            "5 valid documents renamed & verified · Safe payment calculated: €527/mo · Missing valid ID & Bank Statement.",
          actor: "ProntoPratica AI",
          tone: "emerald",
        },
        ...prev,
      ]);
      toast.success("Step 1 complete: 5 verified, 1 expired passport blocked", {
        description:
          "Missing: Valid ID (passport expired 2022) + 3-Month Bank Statement. Proceed to Step 2 to send Mario a reminder.",
      });
    }, (FIRST_EMAIL_BATCH.length + 1) * 260);
    timersRef.current.push(finishTimer);
  };

  // STEP 2: Open Reminder Modal
  const handleOpenStep2 = () => {
    setReminderOpen(true);
  };

  // Dynamic Client Reminder copy (100% synced with actual missing/expired items!)
  const reminderText = React.useMemo(() => {
    const missingItems = CHECKLIST_ITEMS.filter(
      (item) => !satisfiedKeys.has(item.key),
    );
    const lines: string[] = [];

    if (reminderChannel === "email") {
      lines.push(
        missingItems.length === 0
          ? "Subject: Great news — All mortgage documents verified (Mario Rossi)"
          : `Subject: Quick update on your mortgage application — ${missingItems.length} documents needed (Mario Rossi)`,
      );
      lines.push("");
    }

    lines.push("Hi Mario,");
    lines.push("");

    if (missingItems.length === 0) {
      lines.push(
        "Thank you! We received your valid National ID Card (valid until 2031) and your Q1 2026 Bank Statement. Your €180,000 First-Home Mortgage file is now 100% complete and ready for bank submission.",
      );
    } else {
      lines.push(
        "Thanks for sending your documents for the €180,000 First-Home Mortgage! We already verified your Tax Code, 3 Payslips, and CUD 2025.",
      );
      lines.push("");
      lines.push("To finalize your file for the bank, we still need 2 items:");
      lines.push("");

      for (const item of missingItems) {
        if (item.key === "national_id" && expiredDocs.length > 0) {
          lines.push(
            `• [EXPIRED ID] Valid Identity Document — the passport you attached (${expiredDocs[0]?.originalFileName}) expired on ${expiredDocs[0]?.extracted.expiryDate}. Please send a photo of your valid National ID Card or renewed Passport.`,
          );
        } else {
          lines.push(`• [MISSING] ${item.label} (${item.sub})`);
        }
      }

      lines.push("");
      lines.push(
        "Just reply to this message with both files attached — our system will verify and file them automatically.",
      );
    }

    lines.push("");
    lines.push("Best regards,");
    lines.push("ProntoPratica Underwriting Desk");
    return lines.join("\n");
  }, [satisfiedKeys, expiredDocs, reminderChannel]);

  const handleCopyReminder = async () => {
    try {
      await navigator.clipboard.writeText(reminderText);
      setCopiedReminder(true);
      setStep2Done(true);
      toast.success("Client reminder copied — ready to send on WhatsApp/Email");
      window.setTimeout(() => setCopiedReminder(false), 1800);
    } catch {
      setStep2Done(true);
      toast.success("Reminder ready to send");
    }
  };

  // STEP 3: Simulate client replying with BOTH requested documents (Valid National ID + Bank Statement)
  const handleRunStep3 = () => {
    if (isProcessingStep3 || step3Done) return;
    if (!step1Done) {
      toast("Run Step 1 first so Mario's initial documents are processed.");
      return;
    }
    setReminderOpen(false);
    setStep2Done(true);
    setActiveFolder("ROSSI DOC");
    setIsProcessingStep3(true);

    const t = window.setTimeout(() => {
      setDocs((prev) => {
        const toAdd = REPLY_EMAIL_DOCS.filter(
          (incoming) => !prev.some((d) => d.id === incoming.id),
        );
        return [...toAdd, ...prev];
      });
      setIsProcessingStep3(false);
      setStep3Done(true);
      setAuditLogs((prev) => [
        {
          id: `log-step3-${Date.now()}`,
          timestamp: "Just now",
          action: "Client Reply Processed (2 Files) → READY FOR BANK",
          detail:
            "Verified ROSSI_NationalID_2031.pdf (replaces expired passport) + ROSSI_BankStatement_Q1_2026.pdf · Checklist 7/7.",
          actor: "ProntoPratica AI",
          tone: "emerald",
        },
        ...prev,
      ]);
      toast.success("Checklist 7/7 complete — Case is now READY FOR BANK!", {
        description:
          "Both requested files (Valid National ID + Q1 Bank Statement) verified. Expired passport remains excluded.",
      });
    }, 950);
    timersRef.current.push(t);
  };

  // STEP 4: Export Bank Package (7-day link + REAL client-side JSZip download)
  const handleOpenStep4 = () => {
    if (!step1Done) {
      toast("Run Step 1 first to process Mario Rossi's documents.");
      return;
    }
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
      setPackageExpiryLabel(`${formatted} · Expires in 7 days`);
      setStep4Done(true);
      setAuditLogs((prev) => [
        {
          id: `log-pkg-${Date.now()}`,
          timestamp: "Just now",
          action: "7-Day Encrypted Bank Link Created",
          detail: `${validDocs.length} verified files packed (expired passport automatically excluded).`,
          actor: "Demo Broker",
          tone: "primary",
        },
        ...prev,
      ]);
    }
    setExportOpen(true);
  };

  const shareUrl = packageToken
    ? `https://prontopratica.app/package/demo-rossi?t=${packageToken}`
    : "";

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      toast.success("7-day bank link copied to clipboard");
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      toast.error("Copy failed — select the link manually.");
    }
  };

  // Actually generates and downloads a real synthetic ZIP in-browser using JSZip (zero server calls!)
  const handleDownloadRealDemoZip = async () => {
    if (downloadingZip) return;
    setDownloadingZip(true);
    try {
      const zip = new JSZip();
      const folder = zip.folder("ROSSI_Mario_BankPackage/ROSSI DOC");
      if (folder) {
        for (const doc of validDocs) {
          const content = [
            "PRONTOPRATICA SANDBOX DEMO — SYNTHETIC DOCUMENT SUMMARY",
            "=======================================================",
            `Standardized Filename: ${doc.fileName}`,
            `Original Client File:  ${doc.originalFileName}`,
            `Document Category:     ${doc.category}`,
            `Holder:                ${doc.extracted.holder}`,
            `Italian Tax Code:      ${doc.extracted.fiscalCode}`,
            `Verification Status:   VERIFIED`,
            `Summary:               ${doc.summary}`,
            "",
            "NOTE: Fictional demo data only. Zero real client records.",
          ].join("\n");
          folder.file(doc.fileName.replace(/\.pdf$/i, ".txt"), content);
        }
      }
      zip.file(
        "ROSSI_Mario_BankPackage/00_UNDERWRITING_SUMMARY.txt",
        [
          "PRONTOPRATICA — BANK PACKAGE SUMMARY (SANDBOX DEMO)",
          "===================================================",
          "Applicant:                Mario Rossi (RSSMRA85M01H501Z)",
          "Request:                  First-Home Mortgage €180,000 (Property €225,000 · LTV 80%)",
          "Avg Net Monthly Income:   €1,850.00",
          "Existing Monthly Loans:   €120.00",
          "Max Safe Installment:     €527.50 / month (35% DTI rule)",
          `Included Verified Files:  ${validDocs.length}`,
          `Excluded Expired Files:   ${expiredDocs.map((e) => `${e.fileName} (Exp ${e.extracted.expiryDate})`).join(", ") || "None"}`,
        ].join("\n"),
      );

      const blob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ROSSI_Mario_BankPackage.zip";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setStep4Done(true);
      setAuditLogs((prev) => [
        {
          id: `log-zip-${Date.now()}`,
          timestamp: "Just now",
          action: "Bank ZIP Downloaded",
          detail: `ROSSI_Mario_BankPackage.zip (${validDocs.length} verified files, expired excluded).`,
          actor: "Demo Broker",
          tone: "emerald",
        },
        ...prev,
      ]);
      toast.success("Downloaded ROSSI_Mario_BankPackage.zip", {
        description: `${validDocs.length} verified files inside ROSSI DOC/ — expired passport excluded.`,
      });
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleResetDemo = () => {
    clearTimers();
    setStep1Done(false);
    setStep2Done(false);
    setStep3Done(false);
    setStep4Done(false);
    setDocs([]);
    setActiveFolder("ROSSI DOC");
    setSearchQuery("");
    setIsProcessingStep1(false);
    setProcessingIndex(-1);
    setIsProcessingStep3(false);
    setPackageToken(null);
    setPackageExpiryLabel("");
    setAuditLogs([
      {
        id: "log-start",
        timestamp: "09:12",
        action: "New Email Detected in Gmail Inbox",
        detail:
          "mario.rossi@email.it sent 6 unsorted attachments (photos & PDFs) — waiting for AI intake.",
        actor: "Gmail Sync",
        tone: "primary",
      },
    ]);
    toast("Demo reset to Step 1 (Messy incoming email)");
  };

  // Current guided step (1..4) for non-technical storytelling
  const currentStep = !step1Done
    ? 1
    : !step2Done
      ? 2
      : !step3Done
        ? 3
        : 4;

  const stepNarration: Record<number, string> = {
    1: "Mario just emailed 6 unsorted files — including an expired 2022 passport and no bank statement. Click 'Run AI Intake' below to watch ProntoPratica sort, verify, and catch both issues live.",
    2: "ProntoPratica verified 5 files, computed the safe mortgage payment (€527/mo), rejected the expired 2022 Passport, and spotted the missing Bank Statement. Click Step 2 to draft Mario's reminder for both items.",
    3: "Your reminder asks Mario for a valid ID and his Q1 Bank Statement. Click Step 3 to simulate Mario replying with BOTH files and watch the case hit 7/7 → READY FOR BANK.",
    4: "All 7 required documents are now verified (valid National ID received) and the expired 2022 passport stays quarantined out of the bundle. Click Step 4 to generate the 7-day bank link and download the real ZIP.",
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Sandbox Notice Bar */}
      <div className="border-b border-primary-200 bg-primary-50">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 md:px-8">
          <div className="flex items-center gap-2 text-xs font-medium text-primary-900">
            <ShieldCheck className="h-4 w-4 shrink-0 text-primary-600" />
            <span>
              <strong className="font-semibold">SANDBOX DEMO</strong> — Fictional
              client (Mario Rossi). 100% isolated from real studio databases.
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary-200 bg-white px-2.5 text-xs font-semibold text-primary-800 transition-colors hover:bg-primary-100/60 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restart Demo</span>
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

      {/* Authentic ProntoPratica App Header (Mirrors AppShell) */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 md:px-8">
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex items-center gap-2.5 shrink-0">
              <Image
                src="/icon-192.png"
                alt="ProntoPratica"
                width={32}
                height={32}
                className="h-8 w-8 rounded-xl shadow-xs"
                priority
              />
              <span className="font-bold text-slate-900 whitespace-nowrap">
                ProntoPratica
              </span>
            </div>

            <nav className="hidden items-center gap-1 border-l border-slate-200 pl-4 md:flex">
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary-50 px-3 text-xs font-semibold text-primary-700">
                <FolderOpen className="h-3.5 w-3.5" />
                Applications / Mario Rossi
              </span>
              <button
                type="button"
                onClick={() => setBanksOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <Landmark className="h-3.5 w-3.5" />
                Italian Bank Rules (15)
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
            <button
              type="button"
              onClick={() => setBanksOpen(true)}
              className="inline-flex items-center gap-1 font-medium text-primary-700 hover:underline md:hidden"
            >
              <Landmark className="h-3.5 w-3.5" />
              Banks
            </button>
            <span className="hidden sm:inline text-slate-700 font-medium">
              Demo Broker
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 md:px-8">
        {/* GUIDED 4-STEP INTERACTIVE STORY BAR (Crystal clear for non-technical viewers) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Guided Walkthrough — Follow the Real Mortgage Process
              </h2>
            </div>
            <span className="font-mono text-xs font-semibold text-primary-600 tabular-nums">
              Step {currentStep} of 4
            </span>
          </div>

          {/* Plain-English Narration Box */}
          <p className="mt-2.5 rounded-xl bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700">
            {stepNarration[currentStep]}
          </p>

          {/* 4 Interactive Step Buttons */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {/* STEP 1 */}
            <button
              type="button"
              onClick={handleRunStep1}
              disabled={isProcessingStep1 || step1Done}
              className={cn(
                "flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all",
                step1Done
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                  : currentStep === 1
                    ? "border-primary-600 bg-primary-600 text-white shadow-md hover:bg-primary-700"
                    : "border-slate-200 bg-white text-slate-700",
              )}
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase">
                <span>Step 1</span>
                {isProcessingStep1 ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : step1Done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
              </div>
              <p className="mt-2 text-sm font-bold">
                {isProcessingStep1
                  ? "AI Reading 6 Files…"
                  : step1Done
                    ? "Email Sorted (5/7)"
                    : "Run AI Intake on Email"}
              </p>
              <p
                className={cn(
                  "mt-0.5 text-xs",
                  step1Done
                    ? "text-emerald-700"
                    : currentStep === 1
                      ? "text-primary-100"
                      : "text-slate-500",
                )}
              >
                Rename, sort &amp; check expiry
              </p>
            </button>

            {/* STEP 2 */}
            <button
              type="button"
              onClick={handleOpenStep2}
              disabled={!step1Done}
              className={cn(
                "flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all disabled:opacity-45",
                step2Done
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-50"
                  : currentStep === 2
                    ? "border-primary-600 bg-primary-600 text-white shadow-md hover:bg-primary-700"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
              )}
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase">
                <span>Step 2</span>
                {step2Done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <MessageSquare className="h-4 w-4" />
                )}
              </div>
              <p className="mt-2 text-sm font-bold">
                {step2Done ? "Reminder Drafted" : "Send 1-Click Reminder"}
              </p>
              <p
                className={cn(
                  "mt-0.5 text-xs",
                  step2Done
                    ? "text-emerald-700"
                    : currentStep === 2
                      ? "text-primary-100"
                      : "text-slate-500",
                )}
              >
                Asks for valid ID + bank statement
              </p>
            </button>

            {/* STEP 3 */}
            <button
              type="button"
              onClick={handleRunStep3}
              disabled={!step1Done || isProcessingStep3 || step3Done}
              className={cn(
                "flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all disabled:opacity-45",
                step3Done
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                  : currentStep === 3
                    ? "border-primary-600 bg-primary-600 text-white shadow-md hover:bg-primary-700"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
              )}
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase">
                <span>Step 3</span>
                {isProcessingStep3 ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : step3Done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Mail className="h-4 w-4" />
                )}
              </div>
              <p className="mt-2 text-sm font-bold">
                {isProcessingStep3
                  ? "Matching 2 Files…"
                  : step3Done
                    ? "Valid ID + Statement Added"
                    : "Simulate Client Reply"}
              </p>
              <p
                className={cn(
                  "mt-0.5 text-xs",
                  step3Done
                    ? "text-emerald-700"
                    : currentStep === 3
                      ? "text-primary-100"
                      : "text-slate-500",
                )}
              >
                Completes 7/7 → READY FOR BANK
              </p>
            </button>

            {/* STEP 4 */}
            <button
              type="button"
              onClick={handleOpenStep4}
              disabled={!step1Done}
              className={cn(
                "flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all disabled:opacity-45",
                step4Done
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-50"
                  : currentStep === 4
                    ? "border-primary-600 bg-primary-600 text-white shadow-md hover:bg-primary-700"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
              )}
            >
              <div className="flex items-center justify-between text-xs font-bold uppercase">
                <span>Step 4</span>
                {step4Done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Archive className="h-4 w-4" />
                )}
              </div>
              <p className="mt-2 text-sm font-bold">
                {step4Done ? "Bank Package Ready" : "Export Bank Package"}
              </p>
              <p
                className={cn(
                  "mt-0.5 text-xs",
                  step4Done
                    ? "text-emerald-700"
                    : currentStep === 4
                      ? "text-primary-100"
                      : "text-slate-500",
                )}
              >
                7-day link + real ZIP download
              </p>
            </button>
          </div>
        </section>

        {/* CASE HEADER CARD */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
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
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-600">
                <span className="font-semibold text-slate-900 tabular-nums">
                  First-Home Mortgage: €180,000
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="tabular-nums">Property: €225,000 (80% LTV)</span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span>Permanent Employee</span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-bold tracking-wide uppercase transition-colors",
                  isReadyForBank
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : step1Done
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-slate-200 bg-slate-100 text-slate-700",
                )}
              >
                {isReadyForBank ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Clock
                    className={cn(
                      "h-4 w-4",
                      step1Done ? "text-amber-600" : "text-slate-500",
                    )}
                  />
                )}
                <span>
                  {isReadyForBank
                    ? "READY FOR BANK"
                    : step1Done
                      ? `INCOMPLETE DOCS (${completedChecklistCount}/${CHECKLIST_ITEMS.length})`
                      : "WAITING FOR INTAKE"}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* STEP 1 INCOMING MESSY EMAIL PREVIEW (Visible before Step 1 completes so everyone sees the raw chaos!) */}
        {!step1Done && (
          <section className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <Inbox className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold tracking-wider text-amber-700 uppercase">
                      Incoming Unsorted Gmail Message
                    </span>
                    <span className="font-mono text-xs text-slate-400">
                      09:12 AM
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm font-bold text-slate-900">
                    From: Mario Rossi &lt;mario.rossi@email.it&gt; · Subject: Re:
                    documenti mutuo casa
                  </p>
                  <p className="mt-1 text-xs italic text-slate-600">
                    &ldquo;Hi, here is my passport, tax code, payslips and CUD
                    from my phone — hope it&apos;s everything you need!&rdquo;
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRunStep1}
                disabled={isProcessingStep1}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-primary-700 disabled:opacity-70 whitespace-nowrap"
              >
                {isProcessingStep1 ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      Reading file{" "}
                      {Math.min(processingIndex + 1, FIRST_EMAIL_BATCH.length)}{" "}
                      / {FIRST_EMAIL_BATCH.length}…
                    </span>
                  </>
                ) : (
                  <>
                    <ScanText className="h-4 w-4" />
                    <span>Run AI Intake on These 6 Files</span>
                  </>
                )}
              </button>
            </div>

            {/* Raw messy attachment chips */}
            <div className="mt-4">
              <p className="mb-2.5 text-xs font-semibold text-slate-500">
                6 Raw Attachments (Notice the old expired passport &amp; missing
                bank statement):
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {FIRST_EMAIL_BATCH.map((f, idx) => {
                  const processed = docs.some((d) => d.id === f.id);
                  const active = isProcessingStep1 && processingIndex === idx;
                  return (
                    <div
                      key={f.id}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-all",
                        processed
                          ? f.status === "expired"
                            ? "border-red-200 bg-red-50 text-red-800"
                            : "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : active
                            ? "border-primary-400 bg-primary-50 text-primary-800"
                            : "border-slate-200 bg-slate-50 text-slate-700",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {processed ? (
                          f.status === "expired" ? (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          )
                        ) : active ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary-600" />
                        ) : (
                          <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        )}
                        <span className="truncate font-mono">
                          {f.originalFileName}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* COMPLIANCE ALERT BANNER — Red while valid ID is missing, turns calm Resolved once replaced in Step 3 */}
        {expiredDocs.length > 0 && (
          <section
            role="alert"
            className={cn(
              "flex flex-col justify-between gap-3 rounded-2xl border p-4 shadow-xs sm:flex-row sm:items-center transition-colors",
              satisfiedKeys.has("national_id")
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-red-200 bg-red-50 text-red-900",
            )}
          >
            <div className="flex items-start gap-3">
              {satisfiedKeys.has("national_id") ? (
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              )}
              <div>
                {satisfiedKeys.has("national_id") ? (
                  <>
                    <p className="text-sm font-bold text-emerald-900">
                      ID Issue Resolved — Valid National ID Verified (Exp:
                      15/03/2031)
                    </p>
                    <p className="mt-0.5 text-xs text-emerald-800">
                      Mario&apos;s valid National ID replaced the expired 2022
                      passport.{" "}
                      <span className="font-mono font-semibold">
                        ROSSI_Passport_2022.pdf
                      </span>{" "}
                      remains safely quarantined and excluded from the bank ZIP.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-bold text-red-900">
                      Expired Identity Document Detected (Exp: 10/04/2022) —
                      Replacement ID Required
                    </p>
                    <p className="mt-0.5 text-xs text-red-700">
                      Mario attached{" "}
                      <span className="font-mono font-semibold">
                        passaporto_vecchio_scan.pdf
                      </span>
                      , which expired in 2022. ProntoPratica blocked it from the
                      bank ZIP and added a valid ID request to Step 2&apos;s
                      client reminder.
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setInspectedDoc(expiredDocs[0] ?? null)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-lg border bg-white px-3 text-xs font-semibold transition-colors whitespace-nowrap",
                  satisfiedKeys.has("national_id")
                    ? "border-emerald-200 text-emerald-800 hover:bg-emerald-100/60"
                    : "border-red-200 text-red-800 hover:bg-red-100/60",
                )}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Inspect Expired File</span>
              </button>
              {!satisfiedKeys.has("national_id") && (
                <button
                  type="button"
                  onClick={() => setReminderOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-red-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-red-700 whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Request Valid ID</span>
                </button>
              )}
            </div>
          </section>
        )}

        {/* MAIN 2-COLUMN WORKSPACE */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* LEFT COLUMN (8 cols): Structured Folders & Document Rows */}
          <div className="space-y-6 lg:col-span-8">
            <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              {/* Folder Tabs + Filter */}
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

                <div className="relative w-full sm:w-52">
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
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                    <Folder className="h-6 w-6" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-slate-800">
                    {activeFolder === "ROSSI DOC" && !step1Done
                      ? "Folder is empty — waiting for Step 1 AI Intake"
                      : `No files in ${activeFolder}`}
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
                              <p className="truncate text-sm font-bold text-slate-900">
                                {doc.fileName}
                              </p>
                              {doc.isNew && (
                                <span className="text-[11px] font-bold text-emerald-700 uppercase">
                                  · Client Reply
                                </span>
                              )}
                            </div>

                            {/* Show Before -> After clearly so non-technical viewers see the AI renaming */}
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              Renamed from{" "}
                              <span className="font-mono line-through">
                                {doc.originalFileName}
                              </span>
                            </p>

                            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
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
                            <span>Inspect</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Activity Audit Log */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-primary-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Live Activity Log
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

          {/* RIGHT COLUMN (4 cols): Safe Payment Calculator + Live Checklist */}
          <div className="space-y-6 lg:col-span-4">
            {/* Safe Monthly Payment Calculator (35% Bank Rule) */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Calculator className="h-4 w-4 text-primary-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Safe Monthly Payment Check
                  </h2>
                </div>
                <span className="text-xs font-semibold text-emerald-700">
                  35% Bank Rule
                </span>
              </div>

              {!hasPayslips ? (
                <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center">
                  <p className="text-xs font-semibold text-slate-700">
                    Waiting for payslips…
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Once Step 1 reads Mario&apos;s 3 payslips, ProntoPratica
                    computes his exact max affordable mortgage payment
                    automatically.
                  </p>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="text-slate-600">Avg. Net Monthly Pay</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      €1,850
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="text-slate-600">
                      Existing Loan Deduction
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
                        Max Safe Monthly Mortgage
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
              )}
            </section>

            {/* Dynamic Bank Checklist */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="h-4 w-4 text-primary-600" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Bank Checklist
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

              <ul className="mt-4 space-y-2">
                {CHECKLIST_ITEMS.map((item) => {
                  const ok = satisfiedKeys.has(item.key);
                  return (
                    <li
                      key={item.key}
                      className={cn(
                        "flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs transition-colors",
                        ok
                          ? "border-emerald-100 bg-emerald-50/40"
                          : "border-amber-200 bg-amber-50/50",
                      )}
                    >
                      {ok ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900">
                          {item.label}
                        </p>
                        <p className="text-[11px] text-slate-500">{item.sub}</p>
                      </div>
                      <span
                        className={cn(
                          "text-[10px] font-bold uppercase whitespace-nowrap",
                          ok ? "text-emerald-700" : "text-amber-700",
                        )}
                      >
                        {ok ? "OK" : "Missing"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        </div>
      </main>

      {/* MODAL 1: REALISTIC DOCUMENT PREVIEW + AI EXTRACTED DATA */}
      <Dialog
        open={Boolean(inspectedDoc)}
        onOpenChange={(open) => {
          if (!open) setInspectedDoc(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          {inspectedDoc && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base">
                  <ScanText className="h-4 w-4 text-primary-600" />
                  <span>{inspectedDoc.fileName}</span>
                </DialogTitle>
                <DialogDescription>
                  Left: what the client emailed. Right: what ProntoPratica&apos;s
                  AI extracted and verified automatically.
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Visual preview */}
                <DocumentVisualMock doc={inspectedDoc} />

                {/* Structured extracted fields */}
                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-bold tracking-wider text-primary-600 uppercase">
                      AI Extracted Fields
                    </p>
                    {[
                      ["Category", inspectedDoc.category],
                      ["Applicant", inspectedDoc.extracted.holder],
                      ["Tax Code (CF)", inspectedDoc.extracted.fiscalCode],
                      inspectedDoc.extracted.expiryDate
                        ? ["Expiry Date", inspectedDoc.extracted.expiryDate]
                        : null,
                      inspectedDoc.extracted.referencePeriod
                        ? ["Period", inspectedDoc.extracted.referencePeriod]
                        : null,
                      inspectedDoc.extracted.netSalary
                        ? ["Net Salary", inspectedDoc.extracted.netSalary]
                        : null,
                      inspectedDoc.extracted.loanDeductions
                        ? [
                            "Loan Deduction",
                            inspectedDoc.extracted.loanDeductions,
                          ]
                        : null,
                      inspectedDoc.extracted.grossAnnual
                        ? ["Gross Annual", inspectedDoc.extracted.grossAnnual]
                        : null,
                      inspectedDoc.extracted.bankName
                        ? ["Bank", inspectedDoc.extracted.bankName]
                        : null,
                    ]
                      .filter((r): r is [string, string] => Boolean(r))
                      .map(([label, value]) => (
                        <div
                          key={label}
                          className="flex items-baseline justify-between gap-3 border-b border-slate-200/70 pb-1.5 last:border-b-0"
                        >
                          <span className="text-slate-500">{label}</span>
                          <span className="text-right font-mono font-semibold text-slate-900">
                            {value}
                          </span>
                        </div>
                      ))}
                  </div>

                  {inspectedDoc.extracted.issueNote ? (
                    <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                      <p className="font-bold">Automatically Quarantined</p>
                      <p className="mt-0.5 text-[11px]">
                        {inspectedDoc.extracted.issueNote}
                      </p>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-800">
                      <p className="font-bold">Verified for Bank Submission</p>
                      <p className="mt-0.5 text-[11px]">
                        Tax code matches Mario Rossi and dates are valid.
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

      {/* MODAL 2: STEP 2 — CLIENT REMINDER (WhatsApp / Email) */}
      <Dialog open={reminderOpen} onOpenChange={setReminderOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <MessageSquare className="h-4 w-4 text-primary-600" />
              <span>Step 2 · 1-Click Client Reminder</span>
            </DialogTitle>
            <DialogDescription>
              Auto-written from the live checklist — zero manual typing for the
              broker.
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
            value={reminderText}
            rows={11}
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

            {!step3Done ? (
              <button
                type="button"
                onClick={handleRunStep3}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 text-xs font-semibold text-white hover:bg-primary-700"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Send &amp; Simulate Client Reply (Step 3)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setReminderOpen(false)}
                className="inline-flex h-10 items-center justify-center rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white"
              >
                Done
              </button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: STEP 4 — BANK PACKAGE EXPORT (7-Day Link + Real JSZip Download) */}
      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Archive className="h-4 w-4 text-primary-600" />
              <span>Step 4 · Bank-Ready Package Export</span>
            </DialogTitle>
            <DialogDescription>
              Share one secure 7-day link with the bank officer or download the
              clean ZIP directly.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* 7-Day Encrypted Share Link */}
            <div className="rounded-xl border border-primary-200 bg-primary-50/60 p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-primary-900">
                  <Link2 className="h-3.5 w-3.5 text-primary-600" />
                  7-Day Expiring Bank Link
                </span>
                <span className="font-mono text-[11px] font-semibold text-primary-700">
                  {packageExpiryLabel}
                </span>
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  className="h-9 flex-1 truncate rounded-lg border border-primary-200 bg-white px-3 font-mono text-[11px] text-slate-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary-600 px-3 text-xs font-semibold text-white hover:bg-primary-700"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Clean Bundle Summary */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Clean Files Included (ROSSI DOC/)</span>
                <span className="font-mono text-emerald-700 tabular-nums">
                  {validDocs.length} Verified Files
                </span>
              </div>

              <ul className="mt-2.5 max-h-40 space-y-1.5 overflow-y-auto text-xs">
                {validDocs.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center justify-between text-slate-700"
                  >
                    <span className="flex items-center gap-1.5 truncate font-mono text-[11px]">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span className="truncate">{d.fileName}</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {d.sizeLabel}
                    </span>
                  </li>
                ))}
              </ul>

              {expiredDocs.length > 0 && (
                <div className="mt-3 border-t border-slate-200 pt-2.5 text-[11px] text-red-700">
                  <span className="font-bold">Automatically excluded:</span>{" "}
                  {expiredDocs.map((e) => e.fileName).join(", ")} (Expired{" "}
                  {expiredDocs[0]?.extracted.expiryDate})
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={() => setExportOpen(false)}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleDownloadRealDemoZip}
              disabled={downloadingZip}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-70"
            >
              {downloadingZip ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Building ZIP…</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Real Demo ZIP</span>
                </>
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 4: REAL ITALIAN BANK RULES PREVIEW (Shows depth of ProntoPratica) */}
      <Dialog open={banksOpen} onOpenChange={setBanksOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Landmark className="h-4 w-4 text-primary-600" />
              <span>Built-in Italian Bank Rules (Sample of 15 Banks)</span>
            </DialogTitle>
            <DialogDescription>
              ProntoPratica includes 15 Italian bank underwriting sheets so
              brokers verify eligibility before submitting a file.
            </DialogDescription>
          </DialogHeader>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {SAMPLE_BANKS.map((b) => (
              <div
                key={b.name}
                className="flex flex-col justify-between gap-1 px-4 py-3 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900">{b.name}</p>
                  <p className="text-xs text-slate-500">{b.note}</p>
                </div>
                <div className="text-right text-xs shrink-0">
                  <p className="font-mono font-semibold text-primary-700">
                    LTV {b.maxLtv}
                  </p>
                  <p className="text-[11px] text-slate-500">Rule: {b.dtiRule}</p>
                </div>
              </div>
            ))}
          </div>

          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>
    </div>
  );
}
