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
  MessageSquare,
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
  { id: "market", number: "05", label: "Real Market Data" },
  { id: "competition", number: "06", label: "Competition" },
  { id: "validation", number: "07", label: "Product & Pilot" },
  { id: "business-model", number: "08", label: "Business Model" },
  { id: "team", number: "09", label: "Team" },
  { id: "financials", number: "10", label: "Costs & Roadmap" },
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

    const duration = 650;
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
    <div className="mb-8 pitch-stagger-1">
      <p className="text-xs font-semibold tracking-wider text-primary-600 uppercase">
        {kicker}
      </p>
      <h2 className="mt-1.5 max-w-4xl text-balance text-3xl font-bold tracking-tight text-slate-900 lg:text-4xl lg:leading-[1.15]">
        {title}
      </h2>
      {subtitle && (
        <p className="mt-2.5 max-w-3xl text-base text-slate-600 lg:text-lg">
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
        <span>AI Workflow Software · Mortgage Brokerage</span>
        <span className="font-mono text-slate-400">Investor Deck</span>
      </div>

      <div className="my-auto grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
        <div className="lg:col-span-7 pitch-stagger-2">
          <div className="mb-6 flex items-center gap-4">
            <Image
              src="/icon-192.png"
              alt="ProntoPratica"
              width={64}
              height={64}
              className="h-16 w-16 rounded-2xl border border-slate-200 bg-white shadow-sm"
              priority
            />
            <h1 className="text-5xl font-bold tracking-tight text-slate-900 lg:text-6xl">
              ProntoPratica
            </h1>
          </div>

          <p className="max-w-xl text-balance text-2xl font-semibold leading-snug text-slate-800 lg:text-3xl">
            The AI Document Assistant for Mortgage Brokers.
          </p>

          <p className="mt-4 max-w-xl text-lg leading-relaxed text-slate-600">
            Turns messy client emails and phone photos into a verified,
            bank-ready mortgage folder — automatically.
          </p>
        </div>

        {/* Simple visual Before -> After card */}
        <div className="lg:col-span-5 pitch-stagger-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              What Happens Automatically
            </p>
            <div className="mt-5 space-y-4">
              {[
                {
                  step: "1",
                  title: "Reads Messy Client Emails",
                  meta: "Pulls PDFs & phone photos straight from Gmail",
                  icon: Mail,
                },
                {
                  step: "2",
                  title: "Sorts, Renames & Checks Expiry",
                  meta: "Recognizes 42 Italian mortgage document types",
                  icon: ScanText,
                },
                {
                  step: "3",
                  title: "Checks Income & Packs for Bank",
                  meta: "35% safe installment math + 7-day secure bank link",
                  icon: ShieldCheck,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="flex items-start gap-3.5 border-b border-slate-100 pb-4 last:border-b-0 last:pb-0"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {item.meta}
                      </p>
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
function Slide02Problem() {
  const pains = [
    {
      number: "01",
      title: "Chaotic Client Documents",
      body: "To apply for a mortgage in Italy, every client sends 15–25 files across scattered emails and WhatsApp photos — often mixed between two co-applicants.",
      example: "IMG_4821.jpg · scan_02.pdf · cedolino.pdf",
      icon: Inbox,
      tone: "text-amber-600 bg-amber-50",
    },
    {
      number: "02",
      title: "Hours of Manual Filing",
      body: "Brokers manually open every attachment, read it, rename it to match bank standards, sort it into folders, and re-type salaries into a spreadsheet.",
      example: "Repeated on every single mortgage file",
      icon: Clock,
      tone: "text-primary-600 bg-primary-50",
    },
    {
      number: "03",
      title: "Missed Errors Stall Bank Approval",
      body: "One expired ID card, mismatched tax code, or missing bank statement causes the bank to reject the package — delaying the closing by weeks.",
      example: "Zero automated checks before submission",
      icon: AlertTriangle,
      tone: "text-red-600 bg-red-50",
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="02 · The Problem"
        title="Mortgage Brokers Spend Half Their Week Acting as File Clerks"
        subtitle="Before a bank even looks at a mortgage, brokers drown in repetitive paperwork."
      />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {pains.map((p, idx) => {
          const Icon = p.icon;
          return (
            <div
              key={p.number}
              className={cn(
                "flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm",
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

                <h3 className="mt-5 text-xl font-bold text-slate-900">
                  {p.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                  {p.body}
                </p>
              </div>

              <div className="mt-6 rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-slate-500">
                {p.example}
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
      title: "Automatic Email Intake",
      icon: Mail,
      summary:
        "Connects to the office Gmail inbox, downloads new attachments automatically, matches the right client (or couple), and ignores duplicate files.",
      before: "Client emails 7 unnamed photos & PDFs",
      after: "Matched to Mario Rossi's case automatically",
    },
    {
      index: "02",
      title: "AI Reading, Naming & Sorting",
      icon: ScanText,
      summary:
        "Reads 42 Italian mortgage document types, extracts dates & salaries, renames every file cleanly, and sorts into Client, Property, Bank, and Compliance folders.",
      before: "IMG_20260412_WA0004.jpg",
      after: "ROSSI_NationalID_2031.pdf (Verified)",
    },
    {
      index: "03",
      title: "Error Checks & Bank Export",
      icon: ShieldCheck,
      summary:
        "Flags expired IDs and missing documents, calculates the safe monthly payment (35% bank rule), drafts client reminders, and creates a 7-day bank link.",
      before: "Expired passport mixed into attachments",
      after: "Quarantined + clean 7-day bank package ready",
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="03 · The Solution"
        title="One Autonomous Pipeline — Zero Manual Data Entry"
        subtitle="Click any step to see how raw client files become a clean bank package."
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {steps.map((step, i) => {
          const Icon = step.icon;
          const isActive = activeStep === i;
          return (
            <button
              key={step.index}
              type="button"
              onClick={() => setActiveStep(i)}
              className={cn(
                "flex flex-col justify-between rounded-2xl border bg-white p-6 text-left transition-all",
                i === 0
                  ? "pitch-stagger-1"
                  : i === 1
                    ? "pitch-stagger-2"
                    : "pitch-stagger-3",
                isActive
                  ? "border-primary-600 shadow-md ring-1 ring-primary-600/20"
                  : "border-slate-200 shadow-sm hover:border-slate-300",
              )}
            >
              <div>
                <div className="flex items-center justify-between">
                  <div
                    className={cn(
                      "flex h-11 w-11 items-center justify-center rounded-xl transition-colors",
                      isActive
                        ? "bg-primary-600 text-white"
                        : "bg-primary-50 text-primary-600",
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-400">
                    STEP {step.index}
                  </span>
                </div>

                <h3 className="mt-5 text-lg font-bold text-slate-900">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {step.summary}
                </p>
              </div>

              <div className="mt-5 space-y-1.5 border-t border-slate-100 pt-4 text-xs">
                <div className="flex items-center gap-2 text-slate-400">
                  <span className="font-semibold uppercase">Before:</span>
                  <span className="truncate font-mono">{step.before}</span>
                </div>
                <div className="flex items-center gap-2 font-semibold text-emerald-700">
                  <span className="uppercase">After:</span>
                  <span className="truncate font-mono">{step.after}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Simple visual flow bar */}
      <div className="mt-6 hidden items-center gap-4 rounded-xl border border-slate-200 bg-white px-5 py-3 lg:flex pitch-stagger-4">
        <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
          Messy Client Email
        </span>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div className="pitch-flow-beam absolute inset-y-0 w-1/3 rounded-full bg-primary-600" />
        </div>
        <span className="text-xs font-semibold text-primary-700 whitespace-nowrap">
          AI Reading + Exact Financial Rules
        </span>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div
            className="pitch-flow-beam absolute inset-y-0 w-1/3 rounded-full bg-emerald-600"
            style={{ animationDelay: "0.7s" }}
          />
        </div>
        <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
          Bank-Ready Folder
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
      kicker: "01 · Vision AI Finally Works on Real Paperwork",
      metric: (
        <>
          <AnimatedNumber target={42} isPrint={isPrint} /> Doc Types
        </>
      ),
      title: "Reads Italian Payslips & Phone Photos",
      body: "Until recently, traditional OCR broke on crooked WhatsApp photos or complex Italian payslips and tax forms. Modern Vision LLMs (Gemini Flash) read them reliably out of the box.",
    },
    {
      icon: TrendingUp,
      kicker: "02 · Processing Costs Dropped to Cents",
      metric: "Cents / File",
      title: "Affordable for Small Local Agencies",
      body: "Reading a typical 15-document mortgage file with Gemini Flash costs only ~€0.02–€0.05 in API tokens, and Cloudflare R2 stores EU files with €0 download fees.",
    },
    {
      icon: Zap,
      kicker: "03 · Lean AI-Native Execution",
      metric: "Live Today",
      title: "Built Directly Inside a Real Office",
      body: "A single founder can build, deploy, and iterate full-stack workflow software directly alongside working brokers — without a large R&D budget.",
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="04 · Why Now?"
        title="Three Real Shifts Made This Possible Only Recently"
        subtitle="Vision AI accuracy + near-zero cloud costs unlock small-office automation for the first time."
      />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {pillars.map((p, idx) => {
          const Icon = p.icon;
          return (
            <div
              key={p.kicker}
              className={cn(
                "flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm",
                idx === 0
                  ? "pitch-stagger-1"
                  : idx === 1
                    ? "pitch-stagger-2"
                    : "pitch-stagger-3",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-primary-600">
                  {p.kicker}
                </span>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                  <Icon className="h-4 w-4" />
                </div>
              </div>

              <div className="mt-5 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {p.metric}
              </div>

              <h3 className="mt-3 text-lg font-bold text-slate-900">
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
/* SLIDE 05 — MARKET SIZE (100% REAL VERIFIED OAM & EUROANSA DATA)            */
/* -------------------------------------------------------------------------- */
function Slide05Market({ isPrint }: { isPrint?: boolean }) {
  const realStats = [
    {
      badge: "Where We Start · Same Brand Network",
      value: (
        <>
          <AnimatedNumber target={250} suffix="+" isPrint={isPrint} /> offices
        </>
      ),
      subValue: "Today: 1 office (2 brokers) · Potential: 900+ peers",
      title: "Natural Peer Expansion Path",
      detail:
        "Today ProntoPratica runs in 1 small local studio (Euroansa Inzago, 2 brokers). That office belongs to a 250+ branch brand — a natural first channel for warm referrals.",
      highlight: true,
    },
    {
      badge: "Italy Credit Brokerage · OAM 2024",
      value: (
        <>
          <AnimatedNumber target={8384} isPrint={isPrint} /> brokers
        </>
      ),
      subValue: "+44% growth since 2020 (5,820 → 8,384)",
      title: "Growing Regulated Brokerage Workforce",
      detail:
        "Official OAM data shows 8,384 registered credit brokerage collaborators across Italy — and 20,796 total collaborators including financial agents (8,969 registered entities).",
      highlight: false,
    },
    {
      badge: "Market Structure · OAM 2024",
      value: (
        <>
          ~<AnimatedNumber target={92} suffix="%" isPrint={isPrint} /> SMBs
        </>
      ),
      subValue: "Firms with fewer than 50 collaborators",
      title: "Small Studios Just Like Our Pilot",
      detail:
        "Over 9 out of 10 Italian credit brokerage firms are small offices without an internal IT team — facing the exact same document overload as our 2-broker pilot studio.",
      highlight: false,
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="05 · Real Market Data (Italy Beachhead)"
        title="A Fragmented Market of Small Studios — Verified by OAM Data"
        subtitle="We start small (1 local 2-broker studio today) inside a regulated market of thousands of identical offices."
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {realStats.map((s, idx) => (
          <div
            key={s.badge}
            className={cn(
              "flex flex-col justify-between rounded-2xl border p-6 shadow-sm",
              s.highlight
                ? "border-primary-600 bg-primary-600 text-white"
                : "border-slate-200 bg-white text-slate-900",
              idx === 0
                ? "pitch-stagger-1"
                : idx === 1
                  ? "pitch-stagger-2"
                  : "pitch-stagger-3",
            )}
          >
            <div>
              <p
                className={cn(
                  "text-xs font-semibold tracking-wider uppercase",
                  s.highlight ? "text-primary-100" : "text-primary-600",
                )}
              >
                {s.badge}
              </p>

              <div className="mt-4 text-3xl font-bold tracking-tight tabular-nums lg:text-4xl">
                {s.value}
              </div>
              <p
                className={cn(
                  "mt-1 text-xs font-medium",
                  s.highlight ? "text-primary-100" : "text-slate-500",
                )}
              >
                {s.subValue}
              </p>

              <h3 className="mt-5 text-lg font-bold">{s.title}</h3>
              <p
                className={cn(
                  "mt-2 text-sm leading-relaxed",
                  s.highlight ? "text-primary-50" : "text-slate-600",
                )}
              >
                {s.detail}
              </p>
            </div>
          </div>
        ))}
      </div>

      <p className="mt-5 text-xs text-slate-400 pitch-stagger-4">
        Verified sources: OAM (Organismo Agenti e Mediatori) Annual Report 2024
        (8,384 credit brokerage collaborators; 20,796 total sector collaborators;
        8,969 registered entities) · Euroansa S.p.A. public 2025 network data
        (250+ offices, 900+ collaborators).
      </p>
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
      highlight?: boolean;
      verdict: string;
      bullets: string[];
    }
  > = {
    drive: {
      name: "Google Drive / Dropbox",
      quadrant: "Manual Storage · Generic Tool",
      verdict: "Just empty folders — brokers still do 100% of the work by hand.",
      bullets: [
        "Every file must be downloaded, renamed, and sorted manually",
        "No automatic alert when an ID card is expired or a payslip is missing",
        "No safe monthly payment calculator or bank checklist",
      ],
    },
    chatgpt: {
      name: "Generic ChatGPT",
      quadrant: "AI Assistant · Generic Tool",
      verdict: "Great for one-off chat, unsafe and unstructured for real mortgage files.",
      bullets: [
        "Does not connect to Gmail or keep permanent client & couple folders",
        "Risk of calculation errors on net income and loan deductions",
        "No audit trail, no agency workspace, no 7-day expiring bank links",
      ],
    },
    legacy: {
      name: "Legacy Banking CRMs",
      quadrant: "Manual Storage · Built for Finance",
      verdict: "Built for compliance fields, but brokers still type everything manually.",
      bullets: [
        "No AI reading of phone photos, payslips, or multi-page PDFs",
        "No automatic Gmail attachment sorting or duplicate detection",
        "Clunky older software designed for back-office reporting, not speed",
      ],
    },
    prontopratica: {
      name: "ProntoPratica",
      quadrant: "Autonomous AI · Built for Italian Mortgages",
      highlight: true,
      verdict:
        "Combines Vision AI document reading with exact Italian mortgage rules.",
      bullets: [
        "Automatic Gmail intake, 42-type Italian OCR & Single/Couple sorting",
        "Exact math (not AI guesses) for 35% safe installment & expiry checks",
        "EU storage (Cloudflare R2) + 7-day expiring bank links",
      ],
    },
  };

  const current = players[selected];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="06 · Competitive Landscape"
        title="Why Brokers Can't Just Use Google Drive or ChatGPT"
        subtitle="Click any box to compare how each option handles a real mortgage file."
      />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Clean Interactive 2x2 Quadrant */}
        <div className="lg:col-span-7 pitch-stagger-2">
          <div className="relative h-[330px] rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:h-[360px]">
            <div className="pointer-events-none absolute top-6 right-6 h-[calc(50%-1.5rem)] w-[calc(50%-1.5rem)] rounded-tr-xl bg-primary-50/80" />

            <div className="pointer-events-none absolute inset-x-6 top-1/2 h-px bg-slate-200" />
            <div className="pointer-events-none absolute inset-y-6 left-1/2 w-px bg-slate-200" />

            <span className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 bg-white px-2 text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
              Built for Mortgages ↑
            </span>
            <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 bg-white px-2 text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              ↓ Generic Tool
            </span>
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 bg-white py-1 text-[10px] font-medium tracking-wider text-slate-400 uppercase">
              ← Manual Work
            </span>
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 bg-white py-1 text-[10px] font-semibold tracking-wider text-primary-700 uppercase">
              AI Automation →
            </span>

            {(
              [
                { id: "drive" as const, left: "25%", top: "76%" },
                { id: "chatgpt" as const, left: "75%", top: "76%" },
                { id: "legacy" as const, left: "25%", top: "24%" },
                { id: "prontopratica" as const, left: "75%", top: "24%" },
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
                    "absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-all whitespace-nowrap",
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

        {/* Comparison Detail Card */}
        <div className="lg:col-span-5 pitch-stagger-3">
          <div
            className={cn(
              "flex h-full flex-col justify-between rounded-2xl border p-6 shadow-sm",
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

              <ul className="mt-5 space-y-3 border-t border-slate-100 pt-5 text-sm text-slate-700">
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

            <div className="mt-5 border-t border-slate-100 pt-3.5 text-xs text-slate-500">
              Click any tool on the left to compare
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 07 — PRODUCT & REAL-WORLD PILOT                                      */
/* -------------------------------------------------------------------------- */
function Slide07Validation({ isPrint }: { isPrint?: boolean }) {
  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="07 · Product & Real-World Pilot"
        title="Real Working Software — Live in Our First 2-Broker Pilot Studio"
        subtitle="Built side-by-side with 2 mortgage brokers at Euroansa Inzago and tested on real client paperwork."
      />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left: Real Pilot Facts */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6 pitch-stagger-2">
          <div>
            <p className="text-xs font-semibold tracking-wider text-primary-600 uppercase">
              Honest Current Status
            </p>
            <ul className="mt-4 space-y-4 text-sm text-slate-700">
              <li className="flex items-start gap-3">
                <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" />
                <div>
                  <p className="font-semibold text-slate-900">
                    1 Live Local Studio (2 Brokers — Euroansa Inzago)
                  </p>
                  <p className="text-slate-600">
                    A small local agency using ProntoPratica on real single &amp;
                    couple mortgage files, Gmail intake, and bank exports.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <div>
                  <p className="font-semibold text-slate-900">
                    Paying Pilot Agreement (€0 Ad Spend)
                  </p>
                  <p className="text-slate-600">
                    Monetized per processed application — validating real value
                    and willingness to pay before scaling to other offices.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" />
                <div>
                  <p className="font-semibold text-slate-900">
                    Built for Italian GDPR &amp; Banking Reality
                  </p>
                  <p className="text-slate-600">
                    EU file storage (Cloudflare R2), automatic expiry alerts,
                    and 7-day expiring encrypted links for bank officers.
                  </p>
                </div>
              </li>
            </ul>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-slate-100 pt-5">
            <div>
              <div className="text-2xl font-bold text-primary-600 tabular-nums">
                1 Studio
              </div>
              <p className="text-xs text-slate-500">2 Active Brokers Today</p>
            </div>
            <div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                <AnimatedNumber target={42} isPrint={isPrint} />
              </div>
              <p className="text-xs text-slate-500">Doc Types in Code</p>
            </div>
            <div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                <AnimatedNumber target={15} isPrint={isPrint} />
              </div>
              <p className="text-xs text-slate-500">Italian Bank Sheets</p>
            </div>
          </div>
        </div>

        {/* Right: Live Sandbox Preview + Direct Link */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6 pitch-stagger-3">
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <FolderKanban className="h-4 w-4 text-primary-600" />
                <span className="text-sm font-semibold text-slate-900">
                  Interactive Sandbox · Fictional Client (Mario Rossi)
                </span>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              To protect real client privacy (GDPR), our live demo runs in a
              100% isolated sandbox showing the exact 4-step workflow:
            </p>

            <div className="mt-4 space-y-2.5">
              {[
                {
                  n: "Step 1",
                  label: "Receive messy email (6 raw files) → AI sorts 5/7 & catches expired 2022 passport",
                },
                {
                  n: "Step 2",
                  label: "1-click WhatsApp / Email reminder asking for valid ID + Q1 Bank Statement",
                },
                {
                  n: "Step 3",
                  label: "Client replies with both files → AI hits 7/7 & marks READY FOR BANK",
                },
                {
                  n: "Step 4",
                  label: "Export 7-day encrypted bank link & real ZIP (expired file excluded)",
                },
              ].map((row) => (
                <div
                  key={row.n}
                  className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                >
                  <span className="mt-0.5 font-mono text-[11px] font-bold text-primary-600 whitespace-nowrap">
                    {row.n}
                  </span>
                  <span className="text-xs text-slate-700">{row.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5">
            <Link
              href="/demo"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-primary-700 whitespace-nowrap"
            >
              <span>Try the Interactive 4-Step Demo</span>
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
        title="Easy to Start Today, Predictable Recurring Revenue Next"
        subtitle="Land local offices with zero upfront risk, then transition agencies to monthly SaaS."
      />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
        {/* Phase 1 */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm pitch-stagger-2">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Phase 1 · Active Now
              </span>
              <span className="font-mono text-xs font-semibold text-emerald-700">
                Live Pilot
              </span>
            </div>
            <h3 className="mt-2 text-2xl font-bold text-slate-900">
              Pay-Per-Application Pilot
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Agencies pay per processed mortgage file with zero fixed monthly
              commitment — making it effortless for skeptical offices to adopt.
            </p>

            <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 text-sm text-slate-700">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                <span>Removes budget barriers on Day 1</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                <span>Proves time saved directly on real client cases</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Phase 2 */}
        <div className="flex flex-col justify-between rounded-2xl border border-primary-200 bg-white p-6 shadow-sm ring-1 ring-primary-600/15 pitch-stagger-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold tracking-wider text-primary-600 uppercase">
                Phase 2 · Target SaaS Model
              </span>
              <span className="font-mono text-xs font-semibold text-primary-700">
                Planned Pricing
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <h3 className="text-2xl font-bold text-slate-900">
                Monthly Agency Subscription
              </h3>
              <span className="text-xl font-bold text-primary-600 tabular-nums whitespace-nowrap">
                €79–€149/mo
              </span>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Flat monthly fee per office covering automated Gmail intake, EU
              file storage, team roles, and bank policy checklists.
            </p>

            <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 text-sm text-slate-700">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                <span>
                  <strong className="text-slate-900">Starter (€79/mo):</strong>{" "}
                  Small team (up to 3 brokers)
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                <span>
                  <strong className="text-slate-900">Agency (€149/mo):</strong>{" "}
                  Multi-broker office with admin roles &amp; high volume
                </span>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Transparent Bottom-Up Illustration */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-6 py-4 shadow-sm pitch-stagger-4">
        <div className="flex items-center gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Go-to-Market Next Step (From 1 Studio → Many)
            </p>
            <p className="text-sm font-medium text-slate-800">
              Start with warm peer referrals from our 2-broker studio in Inzago
              to nearby offices (Euroansa alone has{" "}
              <strong className="text-slate-900">250+ local offices</strong>{" "}
              across Italy, before expanding to independent OAM studios).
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
        title="Technical Founder Embedded Directly with Real Brokers"
        subtitle="Direct weekly feedback inside a live brokerage office + fast full-stack AI execution."
      />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 shadow-sm lg:col-span-7 pitch-stagger-2">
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
              Architected and shipped ProntoPratica end-to-end by sitting side
              by side with working mortgage brokers — validating every feature
              against real client files rather than building in isolation.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-4 text-xs font-medium text-slate-500">
            <span>Next.js &amp; TypeScript</span>
            <span aria-hidden="true">·</span>
            <span>Gemini Vision AI</span>
            <span aria-hidden="true">·</span>
            <span>PostgreSQL &amp; Cloudflare R2</span>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 lg:col-span-5 pitch-stagger-3">
          {[
            {
              title: "Direct Feedback from 2 Working Brokers",
              body: "Weekly field feedback from our 2-broker pilot studio in Inzago ensures every feature solves real Italian mortgage bottlenecks.",
              icon: Building2,
            },
            {
              title: "Ultra-Lean Execution",
              body: "Full production system designed and maintained with <€20/mo in current cloud hosting costs.",
              icon: Cpu,
            },
            {
              title: "Repeatable Engine",
              body: "The same intake, OCR, and folder architecture can expand naturally into adjacent document-heavy Italian professions.",
              icon: Layers,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex flex-1 items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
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
/* SLIDE 10 — REAL INFRASTRUCTURE COSTS & 12-MONTH ROADMAP                    */
/* -------------------------------------------------------------------------- */
function Slide10Financials({ isPrint }: { isPrint?: boolean }) {
  const quarters = [
    {
      q: "Q1",
      title: "Multi-Agency Workspaces",
      detail:
        "Separate agency accounts with strict data isolation and encrypted OAuth tokens.",
      icon: Lock,
    },
    {
      q: "Q2",
      title: "Self-Serve & Stripe Billing",
      detail:
        "Automated agency onboarding, team invites, and monthly SaaS subscriptions.",
      icon: Wallet,
    },
    {
      q: "Q3",
      title: "Client Upload & WhatsApp",
      detail:
        "Simple mobile link for clients to snap legible docs + WhatsApp intake.",
      icon: MessageSquare,
    },
    {
      q: "Q4",
      title: "Adjacent Verticals",
      detail:
        "Adapt the same document engine for Notary offices and Real Estate agencies.",
      icon: Globe,
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="10 · Real Cloud Economics & 12-Month Roadmap"
        title="Software-Grade Margins Built on Real Serverless Costs"
        subtitle="Actual infrastructure pricing today — keeping costs tiny as agency volume grows."
      />

      {/* Real Cost Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 pitch-stagger-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            Est. AI API Cost / File
          </p>
          <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums lg:text-4xl">
            ~€<AnimatedNumber target={0.02} decimals={2} isPrint={isPrint} /> – €
            <AnimatedNumber target={0.05} decimals={2} isPrint={isPrint} />
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Gemini Flash API tokens for a typical 15-doc mortgage file
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
            EU Storage &amp; Downloads
          </p>
          <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums lg:text-4xl">
            €0 Egress
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Cloudflare R2 EU ($0.015/GB/mo · free bank ZIP downloads)
          </p>
        </div>

        <div className="rounded-2xl border border-primary-600 bg-primary-600 p-5 text-white shadow-sm">
          <p className="text-xs font-semibold tracking-wider text-primary-100 uppercase">
            Current Fixed Hosting
          </p>
          <div className="mt-2 text-3xl font-bold tabular-nums lg:text-4xl">
            &lt; €<AnimatedNumber target={20} suffix=" / mo" isPrint={isPrint} />
          </div>
          <p className="mt-1 text-xs text-primary-100">
            Vercel + Neon Postgres + Cloudflare R2 serverless tiers
          </p>
        </div>
      </div>

      {/* 4-Quarter Roadmap */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 pitch-stagger-3">
        {quarters.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.q}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-bold text-primary-600">
                  {item.q}
                </span>
                <Icon className="h-4 w-4 text-slate-400" />
              </div>
              <h3 className="mt-3 text-base font-bold text-slate-900">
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
          Watch a Real Mortgage File Get Processed in 4 Steps
        </h2>

        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-600 lg:text-lg pitch-stagger-2">
          Step inside our isolated sandbox with fictional client Mario Rossi —
          from messy Gmail attachments to a downloadable bank ZIP.
        </p>

        <div className="mt-8 grid grid-cols-1 gap-3 text-left sm:grid-cols-2 lg:grid-cols-4 pitch-stagger-3">
          {[
            {
              step: "Step 1",
              title: "Messy Email Arrives",
              sub: "6 raw files sorted & expired passport blocked",
              icon: Mail,
            },
            {
              step: "Step 2",
              title: "1-Click Reminder",
              sub: "Auto-asks for valid ID + Q1 bank statement",
              icon: MessageSquare,
            },
            {
              step: "Step 3",
              title: "Client Replies",
              sub: "Both files verified → 7/7 READY FOR BANK",
              icon: FileCheck2,
            },
            {
              step: "Step 4",
              title: "Bank Export",
              sub: "7-day encrypted link & real ZIP download",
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
                  <span className="font-mono text-xs font-bold uppercase">
                    {item.step}
                  </span>
                </div>
                <p className="mt-2 text-sm font-bold text-slate-900">
                  {item.title}
                </p>
                <p className="mt-1 text-xs text-slate-500">{item.sub}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-4 pitch-stagger-4">
          <Link
            href="/demo"
            className="inline-flex items-center gap-2.5 rounded-xl bg-primary-600 px-8 py-4 text-base font-semibold text-white shadow-md transition-all hover:bg-primary-700 hover:shadow-lg active:scale-[0.99] whitespace-nowrap"
          >
            <span>Launch 4-Step Interactive Demo</span>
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
      return <Slide02Problem />;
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
