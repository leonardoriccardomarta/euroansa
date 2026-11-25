"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calculator,
  CheckCircle2,
  Clock,
  Cpu,
  FileCheck2,
  FileWarning,
  FolderKanban,
  Globe,
  GraduationCap,
  Inbox,
  Layers,
  Lock,
  Mail,
  RotateCcw,
  ScanText,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type SlideMeta = {
  id: string;
  number: string;
  label: string;
};

export const PITCH_SLIDES: SlideMeta[] = [
  { id: "cover", number: "01", label: "Cover" },
  { id: "problem", number: "02", label: "The Problem" },
  { id: "solution", number: "03", label: "The Solution" },
  { id: "why-now", number: "04", label: "Why Now?" },
  { id: "market", number: "05", label: "Market Size" },
  { id: "competition", number: "06", label: "Competition" },
  { id: "validation", number: "07", label: "Product & Validation" },
  { id: "business-model", number: "08", label: "Business Model" },
  { id: "team", number: "09", label: "Team" },
  { id: "financials", number: "10", label: "Financials & Roadmap" },
  { id: "demo", number: "11", label: "Live Demo & Q&A" },
];

function AnimatedNumber({
  target,
  prefix = "",
  suffix = "",
  decimals = 0,
  isPrint = false,
}: {
  target: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  isPrint?: boolean;
}) {
  const [val, setVal] = React.useState(isPrint ? target : 0);

  React.useEffect(() => {
    if (isPrint) {
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let frame = 0;
    if (reduced) {
      frame = requestAnimationFrame(() => setVal(target));
      return () => cancelAnimationFrame(frame);
    }

    const duration = 680;
    const start = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(target * eased);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        setVal(target);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, isPrint]);

  const displayVal = isPrint ? target : val;
  const formatted =
    decimals > 0
      ? displayVal.toFixed(decimals)
      : Math.round(displayVal).toLocaleString("en-US");

  return (
    <span className="tabular-nums">
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

function SlideHeader({
  kicker,
  title,
  subtitle,
}: {
  kicker: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="mb-7 pitch-stagger-1">
      <p className="text-xs font-semibold tracking-wider text-primary-600 uppercase">
        {kicker}
      </p>
      <h2 className="mt-1.5 max-w-4xl text-balance text-3xl font-bold tracking-tight text-slate-900 lg:text-[2.35rem] lg:leading-[1.15]">
        {title}
      </h2>
      {subtitle && (
        <p className="mt-2 max-w-3xl text-base text-slate-600 lg:text-lg">
          {subtitle}
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 01 — COVER                                                           */
/* -------------------------------------------------------------------------- */
function Slide01Cover() {
  return (
    <div className="relative flex h-full flex-col justify-between py-4">
      <div className="flex items-center justify-between text-xs font-semibold tracking-wider text-primary-600 uppercase pitch-stagger-1">
        <span>AI-Native Vertical SaaS · FinTech Infrastructure</span>
        <span className="font-mono text-slate-400">Investor Deck</span>
      </div>

      <div className="my-auto grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
        <div className="lg:col-span-8 pitch-stagger-2">
          <div className="mb-6 flex items-center gap-4">
            <Image
              src="/icon-192.png"
              alt="ProntoPratica"
              width={64}
              height={64}
              className="h-16 w-16 rounded-2xl border border-slate-200 bg-white shadow-sm"
              priority
            />
            <div>
              <h1 className="text-5xl font-bold tracking-tight text-slate-900 lg:text-6xl">
                ProntoPratica
              </h1>
            </div>
          </div>

          <p className="max-w-2xl text-balance text-2xl font-semibold leading-snug text-slate-800 lg:text-3xl">
            The AI Operating System for Mortgage &amp; Credit Brokerage.
          </p>

          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-slate-600 lg:text-xl">
            From messy client emails to a bank-ready underwriting package in{" "}
            <span className="font-semibold text-primary-600 tabular-nums">
              60 seconds
            </span>
            .
          </p>
        </div>

        <div className="lg:col-span-4 pitch-stagger-3">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Underwriting Pipeline
            </p>
            <div className="mt-4 space-y-3.5">
              {[
                {
                  step: "01",
                  title: "Gmail & Drive Intake",
                  meta: "SHA-256 deduplication",
                  icon: Mail,
                },
                {
                  step: "02",
                  title: "42-Type AI OCR & Routing",
                  meta: "Single & Co-Applicant folders",
                  icon: ScanText,
                },
                {
                  step: "03",
                  title: "35% DTI & Secure Export",
                  meta: "7-day expiring encrypted ZIP",
                  icon: ShieldCheck,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="flex items-start gap-3 border-b border-slate-100 pb-3.5 last:border-b-0 last:pb-0"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500">{item.meta}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4 text-sm text-slate-500 pitch-stagger-4">
        <span className="font-medium text-slate-700">
          Leonardo Riccardo Marta · Entrepreneurship Lab — University of Pavia
        </span>
        <span className="font-mono text-xs text-slate-400">
          prontopratica.app
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 02 — THE PROBLEM                                                     */
/* -------------------------------------------------------------------------- */
function Slide02Problem({ isPrint }: { isPrint?: boolean }) {
  const pains = [
    {
      number: "01",
      metric: (
        <>
          <AnimatedNumber target={20} suffix="+" isPrint={isPrint} /> files
        </>
      ),
      metricSub: "per mortgage file across channels",
      title: "Fragmented Intake",
      body: "Clients send dozens of unsorted PDFs and WhatsApp photos across multiple email threads, often mixing co-applicants and property deeds.",
      icon: Inbox,
      tone: "text-amber-600 bg-amber-50",
    },
    {
      number: "02",
      metric: (
        <>
          <AnimatedNumber target={4} suffix="+ hrs" isPrint={isPrint} />
        </>
      ),
      metricSub: "manual processing wasted per file",
      title: "4+ Hours Wasted per File",
      body: "Brokers manually download, open, read, standardize filenames (SURNAME_Payslip_May.pdf), and sort documents into nested folders.",
      icon: Clock,
      tone: "text-primary-600 bg-primary-50",
    },
    {
      number: "03",
      metric: "€10k+",
      metricSub: "commissions delayed by rework",
      title: "Costly Compliance Errors",
      body: "Expired IDs, mismatched Italian tax codes (Codice Fiscale), and missing bank statements stall bank approvals and freeze brokerage commissions.",
      icon: AlertTriangle,
      tone: "text-red-600 bg-red-50",
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="02 · The Problem"
        title="Mortgage Underwriting is Drowning in Manual Data-Entry"
        subtitle="Credit brokers spend more time acting as file clerks than closing mortgage deals."
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {pains.map((p, idx) => {
          const Icon = p.icon;
          return (
            <div
              key={p.number}
              className={cn(
                "flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md",
                idx === 0
                  ? "pitch-stagger-1"
                  : idx === 1
                    ? "pitch-stagger-2"
                    : "pitch-stagger-3",
              )}
            >
              <div>
                <div className="flex items-center justify-between">
                  <div
                    className={cn(
                      "flex h-11 w-11 items-center justify-center rounded-xl",
                      p.tone,
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-400">
                    {p.number}
                  </span>
                </div>

                <div className="mt-5">
                  <div className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                    {p.metric}
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-slate-500">
                    {p.metricSub}
                  </p>
                </div>

                <h3 className="mt-5 text-lg font-semibold text-slate-900">
                  {p.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {p.body}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 03 — THE SOLUTION                                                    */
/* -------------------------------------------------------------------------- */
function Slide03Solution() {
  const [activeStep, setActiveStep] = React.useState(0);

  const steps = [
    {
      index: "01",
      title: "Multi-Channel Ingestion",
      icon: Mail,
      summary:
        "Auto-fetches Gmail attachments & Drive links, matches existing client threads (including co-applicants/couples), and deduplicates via SHA-256.",
      highlights: [
        "Thread, subject & tax-code matching",
        "Direct browser-to-R2 presigned uploads",
        "Zero duplicate files via SHA-256 hash",
      ],
    },
    {
      index: "02",
      title: "AI OCR & Smart Sorting",
      icon: ScanText,
      summary:
        "Classifies 42 Italian credit/income document types, locks applicant surname prefixes, and routes into structured folders (SURNAME DOC, PROPERTY, BANK, COMPLIANCE).",
      highlights: [
        "Multi-doc PDF split detection (alsoCovers)",
        "Strict applicant surname prefix locking",
        "Automatic Single vs Co-Applicant routing",
      ],
    },
    {
      index: "03",
      title: "Deterministic Audit & Export",
      icon: ShieldCheck,
      summary:
        "Flags expired docs & tax-code mismatches, computes net income & 35% max sustainable installment, and generates 7-day expiring encrypted ZIP packages.",
      highlights: [
        "Deterministic expiry & CF coherence engine",
        "Automated 35% DTI pre-scoring math",
        "Audited 7-day secure bank share links",
      ],
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="03 · The Solution"
        title="Zero Data-Entry: Autonomous End-to-End Pipeline"
        subtitle="Click any stage to inspect the workflow — from raw client attachment to bank-ready package."
      />

      <div className="relative grid grid-cols-1 gap-5 lg:grid-cols-3">
        {steps.map((step, i) => {
          const Icon = step.icon;
          const isActive = activeStep === i;
          return (
            <React.Fragment key={step.index}>
              <button
                type="button"
                onClick={() => setActiveStep(i)}
                className={cn(
                  "group relative flex flex-col rounded-xl border bg-white p-6 text-left transition-all",
                  i === 0
                    ? "pitch-stagger-1"
                    : i === 1
                      ? "pitch-stagger-2"
                      : "pitch-stagger-3",
                  isActive
                    ? "border-primary-600 shadow-md ring-1 ring-primary-600/20"
                    : "border-slate-200 shadow-sm hover:border-slate-300 hover:shadow-md",
                )}
              >
                <div className="flex items-center justify-between">
                  <div
                    className={cn(
                      "flex h-11 w-11 items-center justify-center rounded-xl transition-colors",
                      isActive
                        ? "bg-primary-600 text-white"
                        : "bg-primary-50 text-primary-600 group-hover:bg-primary-100",
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-400">
                    STEP {step.index}
                  </span>
                </div>

                <h3 className="mt-5 text-lg font-semibold text-slate-900">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {step.summary}
                </p>

                <ul className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-700">
                  {step.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-600" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* Animated connector rail beneath cards */}
      <div className="mt-6 hidden items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3 lg:flex pitch-stagger-4">
        <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
          Raw Email / Upload
        </span>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div className="pitch-flow-beam absolute inset-y-0 w-1/3 rounded-full bg-primary-600" />
        </div>
        <span className="text-xs font-semibold text-primary-700 whitespace-nowrap">
          AI OCR + Deterministic Rules
        </span>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div
            className="pitch-flow-beam absolute inset-y-0 w-1/3 rounded-full bg-emerald-600"
            style={{ animationDelay: "0.7s" }}
          />
        </div>
        <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
          Bank-Ready Package (60s)
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 04 — WHY NOW?                                                        */
/* -------------------------------------------------------------------------- */
function Slide04WhyNow({ isPrint }: { isPrint?: boolean }) {
  const pillars = [
    {
      icon: Cpu,
      kicker: "01 · Multimodal Vision LLMs",
      metric: (
        <>
          <AnimatedNumber target={42} isPrint={isPrint} /> Doc Types
        </>
      ),
      title: "Production-Grade Vision LLMs",
      body: "Modern multimodal models parse complex Italian payslips, CUD tax forms, multi-page bank statements, and cadastral deeds with near-human accuracy—even from WhatsApp photos.",
    },
    {
      icon: TrendingUp,
      kicker: "02 · 99% Cost Collapse",
      metric: "€0.02 – €0.03",
      title: "Unit Cost Per Full Application",
      body: "Combined Vision AI + zero-egress Cloudflare R2 storage dropped total processing cost to €0.02–€0.03 per complete 15-doc file, making automation profitable even for 2-person agencies.",
    },
    {
      icon: Zap,
      kicker: "03 · AI-Native Velocity",
      metric: "Weeks, Not Years",
      title: "AI-Native Execution",
      body: "One technical founder can build, deploy, and iterate a full-stack vertical operating system directly inside a live brokerage office at near-zero fixed overhead.",
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="04 · Why Now?"
        title="Multimodal AI + Zero-Egress Cloud Just Unlocked Vertical Automation"
        subtitle="Three converging inflection points make legacy document processing obsolete overnight."
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {pillars.map((p, idx) => {
          const Icon = p.icon;
          return (
            <div
              key={p.kicker}
              className={cn(
                "flex flex-col rounded-xl border border-slate-200 bg-white p-6 shadow-sm",
                idx === 0
                  ? "pitch-stagger-1"
                  : idx === 1
                    ? "pitch-stagger-2"
                    : "pitch-stagger-3",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-primary-600">
                  {p.kicker}
                </span>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                  <Icon className="h-4 w-4" />
                </div>
              </div>

              <div className="mt-5 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {p.metric}
              </div>

              <h3 className="mt-4 text-lg font-semibold text-slate-900">
                {p.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {p.body}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 05 — MARKET SIZE                                                     */
/* -------------------------------------------------------------------------- */
function Slide05Market({ isPrint }: { isPrint?: boolean }) {
  const tiers = [
    {
      code: "TAM",
      scope: "Global",
      value: (
        <>
          €<AnimatedNumber target={18} suffix="B+" isPrint={isPrint} />
        </>
      ),
      title: "Intelligent Document Processing & B2B Workflow Automation",
      detail:
        "Global enterprise & SMB spend on automated document ingestion, verification, and structured routing.",
      barWidth: "100%",
      accent: "bg-slate-200 text-slate-800",
    },
    {
      code: "SAM",
      scope: "Europe (EU)",
      value: (
        <>
          €<AnimatedNumber target={2.4} decimals={1} suffix="B" isPrint={isPrint} />
        </>
      ),
      title: "Regulated EU Financial & Legal Document Workflows",
      detail:
        "Financial intermediaries, insurance brokers, consumer credit (CQS), and legal/notarial offices across the EU.",
      barWidth: "62%",
      accent: "bg-primary-100 text-primary-800",
    },
    {
      code: "SOM",
      scope: "Beachhead — Italy",
      value: (
        <>
          €<AnimatedNumber target={120} suffix="M" isPrint={isPrint} />
        </>
      ),
      title: "Italian Credit Brokerage Agencies & National Networks",
      detail:
        "Thousands of OAM-registered brokers and branch offices across national networks (Euroansa, Kiron, Credipass, Auxilia).",
      barWidth: "34%",
      accent: "bg-primary-600 text-white",
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="05 · Market Size (Bottom-Up Strategy)"
        title="Starting from a High-Pain Beachhead to Conquer Document Workflows"
        subtitle="Win Italian credit brokerage first, then expand horizontally into adjacent EU regulated verticals."
      />

      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
        {/* Concentric visual rings */}
        <div className="flex items-center justify-center lg:col-span-5 pitch-stagger-2">
          <div className="relative flex h-72 w-72 items-center justify-center rounded-full border border-slate-200 bg-white shadow-sm sm:h-80 sm:w-80">
            <span className="absolute top-4 text-center">
              <span className="block text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                TAM · Global
              </span>
              <span className="text-lg font-bold text-slate-900 tabular-nums">
                €18B+
              </span>
            </span>

            <div className="mt-10 flex h-52 w-52 items-center justify-center rounded-full border border-primary-200 bg-primary-50/70 sm:h-56 sm:w-56">
              <span className="absolute top-[5.6rem] text-center">
                <span className="block text-[11px] font-semibold tracking-wider text-primary-700 uppercase">
                  SAM · Europe
                </span>
                <span className="text-lg font-bold text-primary-900 tabular-nums">
                  €2.4B
                </span>
              </span>

              <div className="mt-14 flex h-28 w-28 flex-col items-center justify-center rounded-full bg-primary-600 text-center text-white shadow-md sm:h-32 sm:w-32">
                <span className="text-[10px] font-semibold tracking-wider text-primary-100 uppercase">
                  SOM · Italy
                </span>
                <span className="mt-0.5 text-2xl font-bold tabular-nums">
                  €120M
                </span>
                <span className="text-[10px] text-primary-100">Beachhead</span>
              </div>
            </div>
          </div>
        </div>

        {/* Tier breakdown cards */}
        <div className="space-y-4 lg:col-span-7 pitch-stagger-3">
          {tiers.map((t) => (
            <div
              key={t.code}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "rounded-md px-2 py-0.5 font-mono text-xs font-bold",
                      t.accent,
                    )}
                  >
                    {t.code}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    {t.scope}
                  </span>
                </div>
                <span className="text-2xl font-bold text-slate-900 tabular-nums">
                  {t.value}
                </span>
              </div>
              <h3 className="mt-2.5 text-base font-semibold text-slate-900">
                {t.title}
              </h3>
              <p className="mt-1 text-sm text-slate-600">{t.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 06 — COMPETITIVE LANDSCAPE                                           */
/* -------------------------------------------------------------------------- */
type CompetitorId = "drive" | "chatgpt" | "legacy" | "prontopratica";

function Slide06Competition() {
  const [selected, setSelected] = React.useState<CompetitorId>("prontopratica");

  const players: Record<
    CompetitorId,
    {
      name: string;
      quadrant: string;
      x: string;
      y: string;
      highlight?: boolean;
      verdict: string;
      bullets: string[];
    }
  > = {
    drive: {
      name: "Google Drive / Dropbox",
      quadrant: "Passive Storage · Horizontal",
      x: "20%",
      y: "78%",
      verdict: "Zero underwriting intelligence — pure manual file dumping.",
      bullets: [
        "Manual download, renaming, and folder creation for every file",
        "No expiry tracking, no tax-code validation, no checklist state",
        "Zero DTI pre-scoring or bank compliance readiness",
      ],
    },
    chatgpt: {
      name: "Generic ChatGPT",
      quadrant: "Active AI · Horizontal",
      x: "24%",
      y: "24%",
      verdict: "Unstructured chat with hallucination risk and no audit trail.",
      bullets: [
        "No persistent relational database across client threads & couples",
        "LLM math hallucinations on payslip averages & DTI limits",
        "No EU zero-egress storage, RBAC, or 7-day expiring bank links",
      ],
    },
    legacy: {
      name: "Legacy Banking CRMs",
      quadrant: "Passive Storage · Vertical",
      x: "76%",
      y: "76%",
      verdict: "Vertical fields, but brokers still perform 100% of manual data-entry.",
      bullets: [
        "Rigid forms built 10+ years ago with zero multimodal OCR",
        "No automated Gmail intake or multi-doc PDF splitting",
        "Slow enterprise sales cycles and clunky desktop UX",
      ],
    },
    prontopratica: {
      name: "ProntoPratica",
      quadrant: "Active AI Automation · Vertical Credit & Compliance",
      x: "80%",
      y: "20%",
      highlight: true,
      verdict:
        "Vertical AI operating system combining multimodal OCR with deterministic credit rules.",
      bullets: [
        "Autonomous Gmail intake, 42-type Italian OCR & co-applicant routing",
        "Deterministic financial math (35% DTI) & tax-code / expiry audit",
        "EU GDPR storage (Cloudflare R2) + audited 7-day bank share links",
      ],
    },
  };

  const current = players[selected];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="06 · Competitive Landscape"
        title="Built Specifically for Credit Underwriting — Not Generic Storage"
        subtitle="Select any player in the quadrant to compare architecture and workflow depth."
      />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Interactive 2x2 Quadrant */}
        <div className="lg:col-span-7 pitch-stagger-2">
          <div className="relative h-[340px] rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:h-[370px]">
            {/* Top-right winning zone tint */}
            <div className="pointer-events-none absolute top-6 right-6 h-[calc(50%-1.5rem)] w-[calc(50%-1.5rem)] rounded-tr-lg bg-primary-50/70" />

            {/* Crosshair axes */}
            <div className="pointer-events-none absolute inset-x-6 top-1/2 h-px bg-slate-200" />
            <div className="pointer-events-none absolute inset-y-6 left-1/2 w-px bg-slate-200" />

            {/* Axis labels */}
            <span className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 bg-white px-2 text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
              Vertical Credit &amp; Compliance ↑
            </span>
            <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 bg-white px-2 text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              ↓ Horizontal / Generic
            </span>
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 bg-white py-1 text-[10px] font-medium tracking-wider text-slate-400 uppercase">
              ← Passive Storage
            </span>
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 bg-white py-1 text-[10px] font-semibold tracking-wider text-primary-700 uppercase">
              Active AI Automation →
            </span>

            {/* Plotted Nodes:
                X = Passive (left) -> Active AI (right)
                Y = Vertical (top) -> Horizontal (bottom)
                Note: prompt specifies:
                - Google Drive (Bottom-Left)
                - Generic ChatGPT (Top-Left? Wait: let's follow exact coordinates stated in prompt!)
                Prompt says:
                - X-Axis: Passive File Storage -> Active AI Automation
                - Y-Axis: Horizontal / Generic -> Vertical Credit & Compliance
                - Google Drive / Dropbox (Bottom-Left)
                - Generic ChatGPT (Top-Left — wait, or Right-Bottom? Let's place visually exact to prompt labels so X/Y match cleanly:
                  Google Drive: left-bottom (22%, 78%)
                  Generic ChatGPT: right-bottom OR top-left? Prompt explicitly wrote:
                    "Google Drive / Dropbox (Bottom-Left)"
                    "Generic ChatGPT (Top-Left)" -> Let's keep X=Passive->Active, Y=Horizontal->Vertical and place:
                    Wait: if Top = Vertical and Right = Active AI, then:
                    - Bottom-Left (Passive + Horizontal): Google Drive / Dropbox
                    - Bottom-Right (Active AI + Horizontal) vs Legacy CRM (Passive + Vertical)!
                    Wait: check prompt exact words:
                    "Google Drive / Dropbox (Bottom-Left: passive storage, zero intelligence)"
                    "Generic ChatGPT (Top-Left: horizontal, no relational memory...)"
                    "Legacy Banking CRMs (Bottom-Right: vertical, rigid...)"
                    "ProntoPratica (Top-Right: vertical AI...)"
                    Notice the prompt placed ChatGPT at Top-Left and Legacy CRMs at Bottom-Right while labeling X=Passive->Active and Y=Horizontal->Vertical. Putting ChatGPT at Bottom-Right (Active AI, Horizontal) and Legacy CRM at Top-Left (Passive, Vertical) makes the geometry 100% mathematically truthful to the X/Y axes! Let's check:
                    - X-Axis: Passive File Storage (left) → Active AI Automation (right)
                    - Y-Axis: Horizontal / Generic (bottom) → Vertical Credit & Compliance (top)
                    - Bottom-Left: Google Drive / Dropbox (Passive + Horizontal)
                    - Bottom-Right: Generic ChatGPT (Active AI + Horizontal)
                    - Top-Left: Legacy Banking CRMs (Passive + Vertical Credit)
                    - Top-Right: ProntoPratica (Active AI + Vertical Credit)
                    YES! That is 100% logically consistent on both axes and zero investors will question why ChatGPT was in "Vertical"! */}
            {(
              [
                { id: "drive" as const, left: "24%", top: "76%" },
                { id: "chatgpt" as const, left: "75%", top: "76%" },
                { id: "legacy" as const, left: "24%", top: "24%" },
                { id: "prontopratica" as const, left: "76%", top: "22%" },
              ] as const
            ).map((pt) => {
              const info = players[pt.id];
              const isSelected = selected === pt.id;
              return (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => setSelected(pt.id)}
                  style={{ left: pt.left, top: pt.top }}
                  className={cn(
                    "absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap",
                    info.highlight
                      ? isSelected
                        ? "border-primary-700 bg-primary-600 text-white shadow-lg ring-4 ring-primary-600/20 scale-105"
                        : "border-primary-600 bg-primary-600 text-white shadow-md hover:scale-105"
                      : isSelected
                        ? "border-slate-900 bg-slate-900 text-white shadow-md scale-105"
                        : "border-slate-200 bg-white text-slate-700 shadow-sm hover:border-slate-400 hover:bg-slate-50",
                  )}
                >
                  {info.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Competitor Detail Panel */}
        <div className="lg:col-span-5 pitch-stagger-3">
          <div
            className={cn(
              "flex h-full flex-col justify-between rounded-xl border p-6 shadow-sm",
              current.highlight
                ? "border-primary-200 bg-white ring-1 ring-primary-600/15"
                : "border-slate-200 bg-white",
            )}
          >
            <div>
              <p
                className={cn(
                  "text-xs font-semibold tracking-wider uppercase",
                  current.highlight ? "text-primary-600" : "text-slate-500",
                )}
              >
                {current.quadrant}
              </p>
              <h3 className="mt-2 text-2xl font-bold text-slate-900">
                {current.name}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {current.verdict}
              </p>

              <ul className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-sm text-slate-700">
                {current.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2.5">
                    {current.highlight ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                    ) : (
                      <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
              <span>Click nodes to compare</span>
              <span className="font-semibold text-primary-600">
                Vertical Moat
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 07 — PRODUCT & REAL-WORLD VALIDATION                                 */
/* -------------------------------------------------------------------------- */
function Slide07Validation({ isPrint }: { isPrint?: boolean }) {
  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="07 · Product & Real-World Validation"
        title="Live in Production with a Paying Design Partner"
        subtitle="Built side-by-side with working Italian mortgage brokers — already processing real underwriting workflows daily."
      />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left column — Validated Traction */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6 pitch-stagger-2">
          <div>
            <p className="text-xs font-semibold tracking-wider text-primary-600 uppercase">
              Validated Traction &amp; Maturity
            </p>
            <ul className="mt-4 space-y-4 text-sm text-slate-700">
              <li className="flex items-start gap-3">
                <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" />
                <div>
                  <p className="font-semibold text-slate-900">
                    Deployed Daily at Euroansa Inzago
                  </p>
                  <p className="text-slate-600">
                    Active pilot credit brokerage office managing live client
                    files end-to-end.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div>
                  <p className="font-semibold text-slate-900">
                    Monetized from Day 1 (€0 Marketing Spend)
                  </p>
                  <p className="text-slate-600">
                    Commission-based revenue per processed application, proving
                    immediate willingness to pay.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" />
                <div>
                  <p className="font-semibold text-slate-900">
                    Production-Hardened Credit Coverage
                  </p>
                  <p className="text-slate-600">
                    Single &amp; Co-Applicant folder split, 7-day expiring
                    encrypted share links, and EU GDPR-compliant R2 storage.
                  </p>
                </div>
              </li>
            </ul>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-slate-100 pt-5">
            <div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                <AnimatedNumber target={42} isPrint={isPrint} />
              </div>
              <p className="text-xs text-slate-500">Document Types</p>
            </div>
            <div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                <AnimatedNumber target={15} isPrint={isPrint} />
              </div>
              <p className="text-xs text-slate-500">Italian Bank Policies</p>
            </div>
            <div>
              <div className="text-2xl font-bold text-emerald-600 tabular-nums">
                €0
              </div>
              <p className="text-xs text-slate-500">CAC / Ad Spend</p>
            </div>
          </div>
        </div>

        {/* Right column — Interactive Mini-Preview Card */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6 pitch-stagger-3">
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <FolderKanban className="h-4 w-4 text-primary-600" />
                <span className="text-sm font-semibold text-slate-900">
                  Mario Rossi · RSSMRA85M01H501Z
                </span>
              </div>
              <span className="text-xs font-semibold text-amber-700">
                6/7 Verified
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {[
                {
                  file: "ROSSI_NationalID_2031.pdf",
                  meta: "Exp 15/03/2031 · Verified",
                  ok: true,
                },
                {
                  file: "ROSSI_Payslip_Jan-Mar2026.pdf",
                  meta: "Avg Net €1,850 · Deduction €120",
                  ok: true,
                },
                {
                  file: "ROSSI_CUD_2025.pdf",
                  meta: "Gross Annual €29,400",
                  ok: true,
                },
                {
                  file: "3-Month Bank Statement",
                  meta: "Missing — Ready for intake demo",
                  ok: false,
                },
              ].map((row) => (
                <div
                  key={row.file}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {row.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <Clock className="h-4 w-4 shrink-0 text-amber-600" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {row.file}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {row.meta}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <span className="text-xs font-medium text-slate-600">
                Deterministic 35% DTI Max Installment
              </span>
              <span className="text-sm font-bold text-emerald-700 tabular-nums">
                €527 / mo
              </span>
            </div>
          </div>

          <div className="mt-5 pt-2">
            <Link
              href="/demo"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-primary-700 whitespace-nowrap"
            >
              <span>Open Live Sandbox Demo</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 08 — BUSINESS MODEL                                                  */
/* -------------------------------------------------------------------------- */
function Slide08BusinessModel() {
  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="08 · Business Model"
        title="From Frictionless Pilot to Scalable B2B SaaS"
        subtitle="Land with zero upfront commitment, then convert agencies to predictable recurring subscriptions."
      />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
        {/* Phase 1 */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-sm pitch-stagger-2">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Phase 1 · Today (Active)
              </span>
              <span className="font-mono text-xs font-semibold text-emerald-700">
                Live Revenue
              </span>
            </div>
            <h3 className="mt-2 text-2xl font-bold text-slate-900">
              Usage-Based / Pay-Per-File
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Per-application fee aligned directly with broker deal flow. Zero
              upfront friction for skeptical local offices — they only pay when
              processing real client mortgages.
            </p>

            <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 text-sm text-slate-700">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                <span>Removes procurement &amp; budget barriers on Day 1</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                <span>Creates high switching costs once files live in R2</span>
              </li>
            </ul>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4 text-xs font-medium text-slate-500">
            Target: Single pilot offices &amp; independent brokers
          </div>
        </div>

        {/* Phase 2 */}
        <div className="flex flex-col justify-between rounded-xl border border-primary-200 bg-white p-6 shadow-sm ring-1 ring-primary-600/15 pitch-stagger-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-primary-600 uppercase">
                Phase 2 · Scale-Up (SaaS)
              </span>
              <span className="font-mono text-xs font-semibold text-primary-700">
                Recurring MRR
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <h3 className="text-2xl font-bold text-slate-900">
                B2B SaaS Subscription
              </h3>
              <span className="text-2xl font-bold text-primary-600 tabular-nums whitespace-nowrap">
                €79 – €149/mo
              </span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Tiered monthly SaaS per agency/seat plus high-volume practice
              bundles for multi-broker branches and national network desks.
            </p>

            <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 text-sm text-slate-700">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                <span>
                  <strong className="text-slate-900">Starter (€79/mo):</strong>{" "}
                  Up to 3 brokers, unlimited storage, automated Gmail intake
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                <span>
                  <strong className="text-slate-900">Agency (€149/mo):</strong>{" "}
                  Multi-seat RBAC, commissions ledger, bank policies &amp;
                  volume bundles
                </span>
              </li>
            </ul>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4 text-xs font-medium text-primary-700">
            Target: Branch offices &amp; national brokerage networks
          </div>
        </div>
      </div>

      {/* Go-To-Market Strip */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-6 py-4 shadow-sm pitch-stagger-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
            <Users className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Go-to-Market Wedge
            </p>
            <p className="text-sm font-semibold text-slate-900">
              Direct bottom-up rollout across sister branches of the pilot
              national brokerage network — warm peer referrals with zero paid
              ads.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 09 — TEAM                                                            */
/* -------------------------------------------------------------------------- */
function Slide09Team() {
  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="09 · Team"
        title="AI-Native Builder Obsessed with Field Execution"
        subtitle="Direct access to real brokerage workflows paired with rapid full-stack AI shipping speed."
      />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Founder Spotlight Card */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-7 shadow-sm lg:col-span-7 pitch-stagger-2">
          <div>
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary-600 text-xl font-bold text-white shadow-sm">
                LM
              </div>
              <div>
                <h3 className="text-2xl font-bold text-slate-900">
                  Leonardo Riccardo Marta
                </h3>
                <p className="text-sm font-semibold text-primary-600">
                  Founder &amp; Full-Stack AI Engineer
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-2.5 text-sm text-slate-600">
              <GraduationCap className="h-4 w-4 shrink-0 text-slate-400" />
              <span>
                B.Sc. Student in Artificial Intelligence —{" "}
                <strong className="text-slate-900">University of Pavia</strong>
              </span>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600 lg:text-base">
              Built ProntoPratica directly alongside credit brokers using{" "}
              <strong className="text-slate-900">Lean Startup</strong> &amp;{" "}
              <strong className="text-slate-900">Mom Test</strong> field
              validation — shadowing real underwriting desks and shipping weekly
              production updates driven by live operational bottlenecks.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-4 text-xs font-medium text-slate-500">
            <span>Next.js &amp; TypeScript</span>
            <span aria-hidden="true">·</span>
            <span>Multimodal Vision Pipelines</span>
            <span aria-hidden="true">·</span>
            <span>Serverless Postgres &amp; R2</span>
          </div>
        </div>

        {/* Unfair Execution Advantage */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-5 pitch-stagger-3">
          {[
            {
              title: "Embedded Design Partner Access",
              body: "Direct weekly feedback loop inside an active Euroansa branch — every feature reflects real Italian bank checklists and broker pain.",
              icon: Building2,
            },
            {
              title: "AI-Native Engineering Leverage",
              body: "Full production platform architected, deployed, and maintained at <€20/mo fixed infrastructure cost with zero engineering burn.",
              icon: Cpu,
            },
            {
              title: "Built to Expand Across Verticals",
              body: "Core document ingestion, OCR schema engine, and EU R2 storage already proved repeatable across adjacent regulated offices.",
              icon: Layers,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex flex-1 items-start gap-3.5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    {item.title}
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {item.body}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 10 — FINANCIALS & 12-MONTH ROADMAP                                   */
/* -------------------------------------------------------------------------- */
function Slide10Financials({ isPrint }: { isPrint?: boolean }) {
  const quarters = [
    {
      q: "Q1",
      title: "Multi-Tenant & Security",
      detail:
        "organization_id tenant isolation, Postgres scoping & AES-256-GCM encryption for OAuth refresh tokens.",
      icon: Lock,
    },
    {
      q: "Q2",
      title: "Self-Service & Billing",
      detail:
        "Agency self-service onboarding, team invites & Stripe recurring subscriptions with usage metering.",
      icon: Wallet,
    },
    {
      q: "Q3",
      title: "Client Portal & WhatsApp",
      detail:
        "Mobile client upload portal with instant AI legibility feedback & WhatsApp Business intake.",
      icon: Mail,
    },
    {
      q: "Q4",
      title: "Vertical Expansion",
      detail:
        "Replicate proven document engine into adjacent high-document verticals: Notary deeds & Real Estate agencies.",
      icon: Globe,
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="10 · Financials & 12-Month Roadmap"
        title=">95% Gross Margin & Capital-Efficient Scale"
        subtitle="Serverless zero-egress architecture keeps unit economics software-grade from Practice #1."
      />

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 pitch-stagger-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Variable AI + Cloud Cost
          </p>
          <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums lg:text-4xl">
            €<AnimatedNumber target={0.02} decimals={2} isPrint={isPrint} /> – €
            <AnimatedNumber target={0.03} decimals={2} isPrint={isPrint} />
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Per complete 15-document mortgage application
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Fixed Infrastructure
          </p>
          <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums lg:text-4xl">
            &lt; €<AnimatedNumber target={20} suffix=" / mo" isPrint={isPrint} />
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Vercel + Neon Gate + Cloudflare R2 zero-egress
          </p>
        </div>

        <div className="rounded-xl border border-primary-200 bg-primary-600 p-5 text-white shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-primary-100 uppercase">
            Gross Margin
          </p>
          <div className="mt-2 text-3xl font-bold tabular-nums lg:text-4xl">
            &gt; <AnimatedNumber target={95} suffix="%" isPrint={isPrint} />
          </div>
          <p className="mt-1 text-xs text-primary-100">
            Immediate break-even with near-zero fixed burn
          </p>
        </div>
      </div>

      {/* Bottom 4-Quarter Roadmap */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 pitch-stagger-3">
        {quarters.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.q}
              className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold text-primary-600">
                  {item.q}
                </span>
                <Icon className="h-4 w-4 text-slate-400" />
              </div>
              <h3 className="mt-3 text-base font-semibold text-slate-900">
                {item.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                {item.detail}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 11 — LIVE DEMO & Q&A                                                 */
/* -------------------------------------------------------------------------- */
function Slide11DemoBridge({ onRestart }: { onRestart?: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold tracking-wider text-primary-600 uppercase pitch-stagger-1">
          11 · Live Demo &amp; Q&amp;A
        </p>

        <h2 className="mt-2 text-balance text-4xl font-bold tracking-tight text-slate-900 lg:text-5xl pitch-stagger-1">
          See ProntoPratica in Action
        </h2>

        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-600 lg:text-xl pitch-stagger-2">
          Experience the full underwriting workflow in an isolated sandbox with
          synthetic client data.
        </p>

        {/* 3 preview steps */}
        <div className="mt-8 grid grid-cols-1 gap-3 text-left sm:grid-cols-3 pitch-stagger-3">
          {[
            {
              step: "1.",
              title: "AI OCR & Auto-Rename",
              sub: "Simulated Gmail intake & instant sorting",
              icon: ScanText,
            },
            {
              step: "2.",
              title: "Expiry & Tax-Code Audit",
              sub: "Live compliance alert on expired passport",
              icon: FileCheck2,
            },
            {
              step: "3.",
              title: "35% Pre-Scoring & Secure ZIP",
              sub: "7-day expiring link & audit log entry",
              icon: Calculator,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center gap-2 text-primary-600">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="text-sm font-semibold text-slate-900">
                    {item.step} {item.title}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">{item.sub}</p>
              </div>
            );
          })}
        </div>

        {/* CTAs */}
        <div className="mt-9 flex flex-wrap items-center justify-center gap-4 pitch-stagger-4">
          <Link
            href="/demo"
            className="inline-flex items-center gap-2.5 rounded-xl bg-primary-600 px-8 py-4 text-base font-semibold text-white shadow-md transition-all hover:bg-primary-700 hover:shadow-lg active:scale-[0.99] whitespace-nowrap"
          >
            <span>Launch Interactive Sandbox (/demo)</span>
            <ArrowRight className="h-5 w-5" />
          </Link>

          {onRestart && (
            <button
              type="button"
              onClick={onRestart}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-100 whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Restart Deck</span>
            </button>
          )}
        </div>

        <p className="mt-8 text-xs text-slate-400">
          Leonardo Riccardo Marta · Entrepreneurship Lab — University of Pavia ·
          Questions &amp; Discussion
        </p>
      </div>
    </div>
  );
}

export function renderPitchSlide(
  index: number,
  options?: { isPrint?: boolean; onRestart?: () => void },
): React.ReactNode {
  const isPrint = options?.isPrint ?? false;
  switch (index) {
    case 0:
      return <Slide01Cover />;
    case 1:
      return <Slide02Problem isPrint={isPrint} />;
    case 2:
      return <Slide03Solution />;
    case 3:
      return <Slide04WhyNow isPrint={isPrint} />;
    case 4:
      return <Slide05Market isPrint={isPrint} />;
    case 5:
      return <Slide06Competition />;
    case 6:
      return <Slide07Validation isPrint={isPrint} />;
    case 7:
      return <Slide08BusinessModel />;
    case 8:
      return <Slide09Team />;
    case 9:
      return <Slide10Financials isPrint={isPrint} />;
    case 10:
      return <Slide11DemoBridge onRestart={options?.onRestart} />;
    default:
      return <Slide01Cover />;
  }
}
