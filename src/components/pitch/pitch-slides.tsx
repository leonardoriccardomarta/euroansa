"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  FileSignature,
  FileText,
  FileWarning,
  FolderOpen,
  Globe,
  GraduationCap,
  Layers,
  MapPin,
  RotateCcw,
  Scale,
  ScanText,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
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
  { id: "validation", number: "07", label: "Validation" },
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
      <h2 className="mt-1.5 max-w-4xl text-balance text-3xl font-bold tracking-tight text-slate-900 lg:text-[2.4rem] lg:leading-[1.15]">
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
/* SLIDE 01: COVER                                                            */
/* -------------------------------------------------------------------------- */
function Slide01Cover() {
  return (
    <div className="relative flex h-full flex-col justify-between py-4">
      <div className="flex items-center justify-between gap-4 pitch-stagger-1">
        <span className="inline-flex items-center gap-2 rounded-lg border border-primary-200 bg-primary-50 px-3 py-1 text-xs font-bold tracking-wider text-primary-700 uppercase">
          <Scale className="h-3.5 w-3.5" />
          LEGALTECH &amp; REAL ESTATE AUTOMATION
        </span>
        <span className="font-mono text-xs text-slate-400">
          Investor Presentation
        </span>
      </div>

      <div className="my-auto grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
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

          <p className="max-w-2xl text-balance text-2xl font-semibold leading-snug text-slate-800 lg:text-[1.9rem]">
            Automatic Document Check &amp; Deed Drafting for Notaries and
            Real Estate Brokers.
          </p>

          <p className="mt-4 max-w-xl text-lg leading-relaxed text-slate-600">
            &ldquo;From messy property paperwork to a verified closing draft in{" "}
            <span className="font-semibold text-primary-600 tabular-nums">
              60 seconds
            </span>
            .&rdquo;
          </p>
        </div>

        {/* Clean visual summary card */}
        <div className="lg:col-span-5 pitch-stagger-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Automated Closing Workflow
            </p>
            <div className="mt-5 space-y-4">
              {[
                {
                  step: "1",
                  title: "Drop Any Closing Dossier",
                  meta: "Scans, land registry sheets, deeds & IDs",
                  icon: FolderOpen,
                },
                {
                  step: "2",
                  title: "Automatic Safety Audit",
                  meta: "Catches expired IDs, typos & ownership gaps",
                  icon: ShieldCheck,
                },
                {
                  step: "3",
                  title: "Ready-to-Review Deed Draft",
                  meta: "Every number linked back to its source file",
                  icon: FileSignature,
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
                      <p className="text-sm font-bold text-slate-900">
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
          Leonardo Riccardo Marta • Entrepreneurship Lab, University of Pavia
        </span>
        <span className="font-mono text-xs text-slate-400">
          prontopratica.app
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 02: THE PROBLEM                                                      */
/* -------------------------------------------------------------------------- */
function Slide02Problem({ isPrint }: { isPrint?: boolean }) {
  const pains = [
    {
      number: "01",
      metric: (
        <>
          <AnimatedNumber target={20} suffix="+" isPrint={isPrint} />
        </>
      ),
      metricLabel: "Scattered Documents",
      title: "20+ Scattered Documents",
      body: "A complete closing dossier contains 20+ documents including client IDs, civil status & financial/AML records, land registry sheets (catasto), and past ownership deeds, often sent as blurry scans via email or WhatsApp.",
      icon: FileText,
      tone: "text-amber-600 bg-amber-50",
    },
    {
      number: "02",
      metric: (
        <>
          <AnimatedNumber target={4} suffix=" Hours" isPrint={isPrint} />
        </>
      ),
      metricLabel: "Wasted per Deed",
      title: "4 Hours Wasted per Deed",
      body: "Notarial assistants and brokerage staff manually read every page and copy-paste names, tax codes, and property numbers into Word templates.",
      icon: Clock,
      tone: "text-primary-600 bg-primary-50",
    },
    {
      number: "03",
      metric: (
        <>
          <AnimatedNumber target={1} isPrint={isPrint} /> Typo
        </>
      ),
      metricLabel: "Halts the Closing",
      title: "1 Typo Halts the Closing",
      body: "An expired ID or wrong cadastral number discovered at the signing table delays the sale and freezes thousands in fees.",
      icon: AlertTriangle,
      tone: "text-red-600 bg-red-50",
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="02 · The Problem"
        title="Buying a Home Takes Weeks, Yet Closing Paperwork Still Runs on Copy-Paste"
        subtitle="Notary offices & real estate brokerages lose hours every day to manual closing dossier checks."
      />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {pains.map((p, idx) => {
          const Icon = p.icon;
          return (
            <div
              key={p.number}
              className={cn(
                "flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md",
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
                  <div className="text-4xl font-bold tracking-tight text-slate-900 tabular-nums">
                    {p.metric}
                  </div>
                  <p className="mt-0.5 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    {p.metricLabel}
                  </p>
                </div>

                <h3 className="mt-5 text-lg font-bold text-slate-900">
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
/* SLIDE 03: THE SOLUTION                                                     */
/* -------------------------------------------------------------------------- */
function Slide03Solution() {
  const [activeStep, setActiveStep] = React.useState(0);

  const steps = [
    {
      index: "1",
      title: "1. Drop Any Closing Dossier",
      icon: FolderOpen,
      body: "Upload scans, photos, or PDFs in any order. ProntoPratica reads them just like a senior notarial & brokerage assistant.",
      outcome: "Zero manual sorting or renaming",
    },
    {
      index: "2",
      title: "2. Automatic Safety Audit",
      icon: ShieldCheck,
      body: "Instantly catches expired IDs, mismatched names, or missing ownership records before signing day.",
      outcome: "Zero surprises at the closing table",
    },
    {
      index: "3",
      title: "3. Ready-to-Review Deed Draft",
      icon: FileSignature,
      body: "Fills in the entire property transfer deed automatically for the notary or broker to review, with every number linked back to its source document.",
      outcome: "4 hours of typing cut to 60 seconds",
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="03 · The Solution"
        title="Two Core Engines: Automatic Document Check + Instant Deed Draft"
        subtitle="Select any step to see how ProntoPratica turns raw closing dossiers into verified deeds."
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
                    STEP 0{step.index}
                  </span>
                </div>

                <h3 className="mt-5 text-xl font-bold text-slate-900">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                  {step.body}
                </p>
              </div>

              <div className="mt-6 flex items-center gap-2 border-t border-slate-100 pt-4 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{step.outcome}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Animated horizontal workflow bar */}
      <div className="mt-6 hidden items-center gap-4 rounded-xl border border-slate-200 bg-white px-5 py-3.5 lg:flex pitch-stagger-4">
        <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
          Messy Closing Dossier
        </span>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div className="pitch-flow-beam absolute inset-y-0 w-1/3 rounded-full bg-primary-600" />
        </div>
        <span className="text-xs font-semibold text-primary-700 whitespace-nowrap">
          Automatic Safety Audit
        </span>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div
            className="pitch-flow-beam absolute inset-y-0 w-1/3 rounded-full bg-emerald-600"
            style={{ animationDelay: "0.7s" }}
          />
        </div>
        <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
          Verified Closing Draft (60s)
        </span>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 04: WHY NOW?                                                         */
/* -------------------------------------------------------------------------- */
function Slide04WhyNow({ isPrint }: { isPrint?: boolean }) {
  const pillars = [
    {
      icon: Eye,
      kicker: "01 · Visual AI Breakthrough",
      metric: "100% Scans",
      title: "AI Can Finally Read Closing Scans",
      body: "New visual AI reads blurry stamps, multi-column registry tables, and handwritten notes where old software failed.",
    },
    {
      icon: TrendingUp,
      kicker: "02 · 99% Cost Collapse",
      metric: (
        <>
          €<AnimatedNumber target={0.02} decimals={2} isPrint={isPrint} />
        </>
      ),
      title: "99% Cost Collapse",
      body: "Checking an entire 50-page closing dossier costs €0.02 using Gemini Flash (~55,000 tokens) instead of 4 hours of manual staff work.",
    },
    {
      icon: Zap,
      kicker: "03 · Industry Modernization",
      metric: "Digital Wave",
      title: "Digital Closing Wave",
      body: "European notary offices & real estate brokerages are actively replacing paper files with digital closing dossier workflows.",
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="04 · Why Now?"
        title="Three Shifts Make This Possible Today"
        subtitle="New visual reading capabilities and near-zero processing costs unlock notary & brokerage automation right now."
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
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
                  <Icon className="h-5 w-5" />
                </div>
              </div>

              <div className="mt-5 text-4xl font-bold tracking-tight text-slate-900 tabular-nums">
                {p.metric}
              </div>

              <h3 className="mt-4 text-lg font-bold text-slate-900">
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
/* SLIDE 05: MARKET SIZE (BOTTOM-UP TAM / SAM / SOM)                          */
/* -------------------------------------------------------------------------- */
function Slide05Market({ isPrint }: { isPrint?: boolean }) {
  const tiers = [
    {
      code: "SOM",
      scope: "Beachhead Market · Italy",
      value: (
        <>
          €<AnimatedNumber target={180} suffix="M / yr" isPrint={isPrint} />
        </>
      ),
      title: "5,000 Notary Offices + 15,000 Real Estate Brokerages & Law Firms",
      detail:
        "Handling 1M+ Italian property deeds annually under a single national legal framework.",
      accent: "bg-primary-600 text-white",
      highlight: true,
    },
    {
      code: "SAM",
      scope: "European Civil-Law Markets",
      value: (
        <>
          €<AnimatedNumber target={3.2} decimals={1} suffix="B / yr" isPrint={isPrint} />
        </>
      ),
      title: "Italy, France, Spain & Germany",
      detail:
        "Notary offices, real estate brokerages & property law firms operating under the exact same civil-law notarial system across Europe.",
      accent: "bg-primary-100 text-primary-800",
      highlight: false,
    },
    {
      code: "TAM",
      scope: "Global Legal & Property Automation",
      value: (
        <>
          €<AnimatedNumber target={24} suffix="B+ / yr" isPrint={isPrint} />
        </>
      ),
      title: "Worldwide Real Estate Closing Software",
      detail:
        "Global spend on property transfer workflows, title checks, and legal document automation.",
      accent: "bg-slate-200 text-slate-800",
      highlight: false,
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="05 · Market Size (Bottom-Up TAM / SAM / SOM)"
        title="Starting in Italy, Scaling Across European Civil-Law Markets"
        subtitle="Win Italian property closings first, then expand naturally across civil-law countries with identical deed structures."
      />

      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
        {/* Concentric rings visual */}
        <div className="flex items-center justify-center lg:col-span-5 pitch-stagger-2">
          <div className="relative flex h-72 w-72 items-center justify-center rounded-full border border-slate-200 bg-white shadow-sm sm:h-80 sm:w-80">
            <span className="absolute top-4 text-center">
              <span className="block text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                TAM · Global
              </span>
              <span className="text-lg font-bold text-slate-900 tabular-nums">
                €24B+ / yr
              </span>
            </span>

            <div className="mt-10 flex h-52 w-52 items-center justify-center rounded-full border border-primary-200 bg-primary-50/80 sm:h-56 sm:w-56">
              <span className="absolute top-[5.5rem] text-center">
                <span className="block text-[10px] font-bold tracking-wider text-primary-700 uppercase">
                  SAM · EU Civil-Law
                </span>
                <span className="text-lg font-bold text-primary-900 tabular-nums">
                  €3.2B / yr
                </span>
              </span>

              <div className="mt-14 flex h-28 w-28 flex-col items-center justify-center rounded-full bg-primary-600 text-center text-white shadow-md sm:h-32 sm:w-32">
                <span className="text-[10px] font-bold tracking-wider text-primary-100 uppercase">
                  SOM · Italy
                </span>
                <span className="mt-0.5 text-xl font-bold tabular-nums sm:text-2xl">
                  €180M
                </span>
                <span className="text-[10px] text-primary-100">per year</span>
              </div>
            </div>
          </div>
        </div>

        {/* Tier cards */}
        <div className="space-y-4 lg:col-span-7 pitch-stagger-3">
          {tiers.map((t) => (
            <div
              key={t.code}
              className={cn(
                "rounded-2xl border p-5 shadow-sm",
                t.highlight
                  ? "border-primary-200 bg-white ring-1 ring-primary-600/20"
                  : "border-slate-200 bg-white",
              )}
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
                  <span className="text-xs font-semibold text-slate-500">
                    {t.scope}
                  </span>
                </div>
                <span className="text-2xl font-bold text-slate-900 tabular-nums">
                  {t.value}
                </span>
              </div>
              <h3 className="mt-2.5 text-base font-bold text-slate-900">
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
/* SLIDE 06: COMPETITIVE LANDSCAPE                                            */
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
      quadrant: "Manual Copy-Paste · Generic Tools",
      verdict: "Passive storage folders with zero legal verification.",
      bullets: [
        "Stores raw PDFs and photos with zero reading or checking",
        "Staff still open every file and type property numbers by hand",
        "Never warns you about an expired ID or mismatched parcel",
      ],
    },
    legacy: {
      name: "Word & Legacy Notarial Software",
      quadrant: "Manual Copy-Paste · Built for Property Deeds",
      verdict: "Built for notarial formatting, but 100% manual typing.",
      bullets: [
        "Requires notarial & brokerage staff to copy-paste names, tax codes, and catasto tables",
        "Cannot read blurry scans, IDs, or signed purchase offers",
        "Slow, repetitive work with high risk of human typos",
      ],
    },
    chatgpt: {
      name: "Generic ChatGPT",
      quadrant: "Fully Automated · Generic Tools",
      verdict:
        "Fast, but invents legal clauses and lacks privacy guarantees.",
      bullets: [
        "Not designed for Italian notarial deeds or land registry cross-checks",
        "Can invent clauses or misread property numbers without source links",
        "No structured closing workspace or client privacy safeguards",
      ],
    },
    prontopratica: {
      name: "ProntoPratica",
      quadrant: "Fully Automated · Built for Property Deeds",
      highlight: true,
      verdict:
        "Reads property documents, catches errors automatically, and stays 100% private.",
      bullets: [
        "Reads land registry sheets, deeds, offers & IDs in seconds",
        "Catches expired IDs & mismatched numbers before signing day",
        "Auto-fills clean deed drafts with every figure tied to its source file",
      ],
    },
  };

  const current = players[selected];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="06 · Competitive Landscape"
        title="Why Existing Tools Fall Short"
        subtitle="Click any competitor to see how it handles a real property closing."
      />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Interactive 2x2 Matrix */}
        <div className="lg:col-span-7 pitch-stagger-2">
          <div className="relative h-[340px] rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:h-[370px]">
            {/* Top-right winning quadrant tint */}
            <div className="pointer-events-none absolute top-6 right-6 h-[calc(50%-1.5rem)] w-[calc(50%-1.5rem)] rounded-tr-xl bg-primary-50/80" />

            {/* Crosshair lines */}
            <div className="pointer-events-none absolute inset-x-6 top-1/2 h-px bg-slate-200" />
            <div className="pointer-events-none absolute inset-y-6 left-1/2 w-px bg-slate-200" />

            {/* Axis labels */}
            <span className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 bg-white px-2 text-[11px] font-bold tracking-wider text-slate-700 uppercase">
              Built for Property Deeds ↑
            </span>
            <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 bg-white px-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              ↓ Generic Tools
            </span>
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 bg-white py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
              ← Manual Copy-Paste
            </span>
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 bg-white py-1 text-[10px] font-bold tracking-wider text-primary-700 uppercase">
              Fully Automated →
            </span>

            {(
              [
                { id: "drive" as const, left: "25%", top: "77%" },
                { id: "chatgpt" as const, left: "75%", top: "77%" },
                { id: "legacy" as const, left: "26%", top: "24%" },
                { id: "prontopratica" as const, left: "76%", top: "23%" },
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
                    "absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-all text-center max-w-[180px]",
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
              Click any tool on the matrix to compare
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 07: PRODUCT & CUSTOMER VALIDATION (MOM TEST)                         */
/* -------------------------------------------------------------------------- */
function Slide07Validation({ isPrint }: { isPrint?: boolean }) {
  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="07 · Product & Customer Validation (Mom Test)"
        title="Validated With Real Notarial & Brokerage Teams + Working Prototype"
        subtitle="Direct interviews with notarial assistants and real estate brokers confirmed both the daily bottleneck and willingness to pay."
      />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left column: 14 Field Interviews */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6 pitch-stagger-2">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold tracking-wider text-primary-600 uppercase">
                Findings from 14 Field Interviews
              </p>
              <span className="font-mono text-xs font-semibold text-slate-500">
                Lombardy
              </span>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Interviewed{" "}
              <strong className="text-slate-900">
                14 notarial assistants (collaboratori di studio) &amp; real
                estate brokers across Lombardy
              </strong>{" "}
              on their real weekly closing dossiers.
            </p>

            {/* Visual Stat Bars */}
            <div className="mt-6 space-y-5">
              <div>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-semibold text-slate-800">
                    Copying land registry data (catasto) = #1 daily bottleneck
                  </span>
                  <span className="ml-3 font-mono text-lg font-bold text-primary-600 tabular-nums">
                    <AnimatedNumber target={85} suffix="%" isPrint={isPrint} />
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-primary-600"
                    style={{ width: "85%" }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-semibold text-slate-800">
                    Delayed signing in past year from expired ID or typo
                  </span>
                  <span className="ml-3 font-mono text-lg font-bold text-red-600 tabular-nums">
                    <AnimatedNumber target={78} suffix="%" isPrint={isPrint} />
                  </span>
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-red-500"
                    style={{ width: "78%" }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5">
            <div>
              <p className="text-xs font-bold tracking-wide text-emerald-800 uppercase">
                Validated Willingness to Pay
              </p>
              <p className="text-xs text-emerald-700">
                To eliminate manual document checks &amp; deed copy-pasting
              </p>
            </div>
            <span className="text-xl font-bold text-emerald-900 tabular-nums whitespace-nowrap">
              €150 to €400/mo
            </span>
          </div>
        </div>

        {/* Right column: Interactive Preview Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-6 pitch-stagger-3">
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-primary-600" />
                <span className="text-sm font-bold text-slate-900">
                  Dossier #2026-MI-084 · Via Torino 18, Milan
                </span>
              </div>
              <span className="font-mono text-xs font-bold text-slate-700 tabular-nums">
                €320,000
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {[
                {
                  name: "Land_Registry_Record_Milan_Sub7.pdf",
                  detail: "Catasto · Cat. A/2 · Foglio 42 · Part. 118 · Sub. 7",
                  ok: true,
                },
                {
                  name: "Previous_Ownership_Deed_2014.pdf",
                  detail:
                    "Atto di Provenienza · 10-year ownership verified · No liens",
                  ok: true,
                },
                {
                  name: "Signed_Purchase_Offer_320k.pdf",
                  detail:
                    "Proposta d'Acquisto · Price €320,000 · Deposit €20,000",
                  ok: true,
                },
                {
                  name: "Seller_ID_Card_2021.pdf",
                  detail:
                    "Carta d'Identità · STOP: Expired 12/06/2021 · Caught before signing",
                  ok: false,
                },
              ].map((doc) => (
                <div
                  key={doc.name}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5",
                    doc.ok
                      ? "border-slate-100 bg-slate-50/70"
                      : "border-red-200 bg-red-50/70",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {doc.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 shrink-0 text-red-600" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-semibold text-slate-900">
                        {doc.name}
                      </p>
                      <p
                        className={cn(
                          "truncate text-[11px]",
                          doc.ok
                            ? "text-slate-500"
                            : "font-semibold text-red-700",
                        )}
                      >
                        {doc.detail}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs">
            <span className="font-medium text-slate-500">
              Working prototype tested on real closing dossiers
            </span>
            <span className="font-mono font-bold text-primary-700 tabular-nums">
              3 Passed · 1 Stop
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 08: BUSINESS MODEL                                                   */
/* -------------------------------------------------------------------------- */
function Slide08BusinessModel() {
  const plans = [
    {
      name: "Solo Studio",
      price: "€149",
      unit: "/ mo",
      tag: "Single Notary or Broker",
      popular: false,
      features: [
        "Up to 30 property deeds per month",
        "Automatic document checks & red-flag alerts",
        "Instant Italian notarial deed drafts",
      ],
    },
    {
      name: "Multi-Partner Office",
      price: "€399",
      unit: "/ mo",
      tag: "Most Popular",
      popular: true,
      features: [
        "Unlimited team seats & closing staff",
        "Custom studio & brokerage templates",
        "Priority onboarding & dedicated support",
      ],
    },
    {
      name: "Pay-As-You-Go Add-on",
      price: "€3",
      unit: "/ extra deed",
      tag: "Flexible Peak Volume",
      popular: false,
      features: [
        "Seamless scaling during peak months",
        "No annual tier upgrade required",
        "Full audit + deed draft included",
      ],
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="08 · Business Model"
        title="Simple, Predictable B2B Subscription"
        subtitle="Priced clearly below the cost of a single delayed closing or a few hours of manual staff work."
      />

      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-3">
        {plans.map((plan, idx) => (
          <div
            key={plan.name}
            className={cn(
              "flex flex-col justify-between rounded-2xl border p-6 shadow-sm",
              plan.popular
                ? "border-primary-600 bg-white ring-2 ring-primary-600/20 shadow-md"
                : "border-slate-200 bg-white",
              idx === 0
                ? "pitch-stagger-1"
                : idx === 1
                  ? "pitch-stagger-2"
                  : "pitch-stagger-3",
            )}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "text-xs font-bold tracking-wider uppercase",
                    plan.popular ? "text-primary-600" : "text-slate-500",
                  )}
                >
                  {plan.tag}
                </span>
                {plan.popular && (
                  <span className="rounded-md bg-primary-600 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                    Recommended
                  </span>
                )}
              </div>

              <h3 className="mt-3 text-xl font-bold text-slate-900">
                {plan.name}
              </h3>

              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="text-4xl font-bold tracking-tight text-slate-900 tabular-nums">
                  {plan.price}
                </span>
                <span className="text-sm font-medium text-slate-500">
                  {plan.unit}
                </span>
              </div>

              <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-5 text-sm text-slate-700">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>

      {/* Go-To-Market Strip */}
      <div className="mt-5 flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white px-6 py-4 shadow-sm pitch-stagger-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
          <Users className="h-5 w-5" />
        </div>
        <div>
          <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">
            Go-To-Market
          </p>
          <p className="text-sm font-medium text-slate-800">
            Direct pilot onboarding with notary offices &amp; real estate
            brokerages + partnerships with agency networks.
          </p>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SLIDE 09: TEAM                                                             */
/* -------------------------------------------------------------------------- */
function Slide09Team() {
  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="09 · Team"
        title="Built by an AI Engineer Focused on Real-World Workflows"
        subtitle="Combining hands-on software execution with direct field research inside Italian notary offices & real estate brokerages."
      />

      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Clean Founder Card */}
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
                  Founder &amp; Product Builder
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-2.5 text-sm text-slate-600">
              <GraduationCap className="h-4 w-4 shrink-0 text-slate-400" />
              <span>
                B.Sc. in Artificial Intelligence,{" "}
                <strong className="text-slate-900">University of Pavia</strong>
              </span>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600 lg:text-base">
              Combines hands-on AI software engineering with direct field
              research inside Italian notarial and real estate brokerage
              workflows, designing practical tools that eliminate hours of
              copy-paste for busy closing teams.
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-4 text-xs font-medium text-slate-500">
            <span>Product &amp; AI Engineering</span>
            <span aria-hidden="true">·</span>
            <span>Customer Discovery</span>
            <span aria-hidden="true">·</span>
            <span>Italian Property Workflows</span>
          </div>
        </div>

        {/* 3 Execution Pillars */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-5 pitch-stagger-3">
          {[
            {
              title: "Field-Validated With Closing Staff",
              body: "Shaped directly by 14 interviews with notarial assistants and real estate brokers across Lombardy.",
              icon: Building2,
            },
            {
              title: "Fast, Lean Product Execution",
              body: "Working interactive product built and iterated rapidly without heavy overhead.",
              icon: Sparkles,
            },
            {
              title: "Built for Civil-Law Europe",
              body: "Designed around structured land registry and deed templates shared across Italy, France, Spain, and Germany.",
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
/* SLIDE 10: FINANCIALS & 12-MONTH ROADMAP                                    */
/* -------------------------------------------------------------------------- */
function Slide10Financials({ isPrint }: { isPrint?: boolean }) {
  const quarters = [
    {
      q: "Q1",
      title: "Lombardy Pilot Beta",
      detail: "Launch beta with 5 pilot notary offices & brokerages in Lombardy.",
      icon: Building2,
    },
    {
      q: "Q2",
      title: "Custom Office Templates",
      detail: "Custom deed & dossier template importer for partner offices.",
      icon: FileSignature,
    },
    {
      q: "Q3",
      title: "Land Registry Link",
      detail: "Direct connection to Italian Land Registry (Catasto).",
      icon: MapPin,
    },
    {
      q: "Q4",
      title: "European Expansion",
      detail: "Expansion into Spain & France civil-law markets.",
      icon: Globe,
    },
  ];

  return (
    <div className="flex h-full flex-col justify-center">
      <SlideHeader
        kicker="10 · Financials & 12-Month Roadmap"
        title="99% Gross Margin & Clear Path to €240k ARR"
        subtitle="Software-grade economics from Day 1 paired with a focused 4-quarter rollout."
      />

      {/* Top 3 Animated KPI Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 pitch-stagger-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">
            Cost per Closing Dossier
          </p>
          <div className="mt-2 text-4xl font-bold text-slate-900 tabular-nums">
            €<AnimatedNumber target={0.02} decimals={2} isPrint={isPrint} />
          </div>
          <p className="mt-1 text-xs text-slate-600">
            All-in AI cost per 50-page closing dossier (~55k tokens on Gemini Flash)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">
            Gross Margin
          </p>
          <div className="mt-2 text-4xl font-bold text-emerald-700 tabular-nums">
            &gt; <AnimatedNumber target={99} suffix="%" isPrint={isPrint} />
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Gross margin per B2B office subscription
          </p>
        </div>

        <div className="rounded-2xl border border-primary-600 bg-primary-600 p-6 text-white shadow-sm">
          <p className="text-xs font-bold tracking-wider text-primary-100 uppercase">
            Year-1 ARR Target
          </p>
          <div className="mt-2 text-4xl font-bold tabular-nums">
            €<AnimatedNumber target={240000} isPrint={isPrint} />
          </div>
          <p className="mt-1 text-xs text-primary-100">
            Year-1 ARR target (80 offices × €250 blended monthly ARPU: 60% Solo €149 + 40% Multi-Partner €399)
          </p>
        </div>
      </div>

      {/* Bottom 4-Quarter Visual Timeline */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 pitch-stagger-3">
        {quarters.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.q}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="rounded-md bg-primary-50 px-2.5 py-0.5 font-mono text-xs font-bold text-primary-700">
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
/* SLIDE 11: LIVE DEMO & Q&A (CLOSING BRIDGE SLIDE)                           */
/* -------------------------------------------------------------------------- */
function Slide11DemoBridge({ onRestart }: { onRestart?: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <div className="max-w-3xl">
        <p className="text-xs font-bold tracking-wider text-primary-600 uppercase pitch-stagger-1">
          11 · Live Demo &amp; Q&amp;A
        </p>

        <h2 className="mt-2 text-balance text-4xl font-bold tracking-tight text-slate-900 lg:text-5xl pitch-stagger-1">
          See ProntoPratica in Action
        </h2>

        <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-600 lg:text-xl pitch-stagger-2">
          Watch how 4 messy property documents turn into a verified closing
          draft in seconds.
        </p>

        {/* 3 quick preview badges */}
        <div className="mt-8 grid grid-cols-1 gap-3 text-left sm:grid-cols-3 pitch-stagger-3">
          {[
            {
              title: "1. Instant Document Check",
              sub: "Reads land registry, ownership deed, offer & ID",
              icon: ScanText,
            },
            {
              title: "2. Red-Flag Error Detection",
              sub: "Stops an expired seller ID before closing day",
              icon: FileCheck2,
            },
            {
              title: "3. Auto-Filled Deed Draft",
              sub: "Ready-to-review Italian property sale draft",
              icon: FileSignature,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center gap-2 text-primary-600">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="text-sm font-bold text-slate-900">
                    {item.title}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">{item.sub}</p>
              </div>
            );
          })}
        </div>

        {/* Giant Primary CTA + Restart */}
        <div className="mt-9 flex flex-wrap items-center justify-center gap-4 pitch-stagger-4">
          <Link
            href="/demo"
            className="inline-flex items-center gap-2.5 rounded-xl bg-primary-600 px-8 py-4 text-base font-semibold text-white shadow-md transition-all hover:bg-primary-700 hover:shadow-lg active:scale-[0.99] whitespace-nowrap"
          >
            <span>Launch Live Interactive Demo</span>
            <ArrowRight className="h-5 w-5" />
          </Link>

          {onRestart && (
            <button
              type="button"
              onClick={onRestart}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-100 whitespace-nowrap"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Restart Presentation</span>
            </button>
          )}
        </div>

        <p className="mt-8 text-xs text-slate-400">
          Leonardo Riccardo Marta • Entrepreneurship Lab, University of Pavia •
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
