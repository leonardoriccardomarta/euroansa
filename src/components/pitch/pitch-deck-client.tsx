"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Printer,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PITCH_SLIDES, renderPitchSlide } from "@/components/pitch/pitch-slides";

export function PitchDeckClient() {
  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [direction, setDirection] = React.useState<"next" | "prev">("next");

  const total = PITCH_SLIDES.length;

  const goTo = React.useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(total - 1, nextIndex));
      if (clamped === currentIndex) return;
      setDirection(clamped > currentIndex ? "next" : "prev");
      setCurrentIndex(clamped);
    },
    [currentIndex, total],
  );

  const goNext = React.useCallback(() => {
    if (currentIndex < total - 1) {
      setDirection("next");
      setCurrentIndex((i) => Math.min(total - 1, i + 1));
    }
  }, [currentIndex, total]);

  const goPrev = React.useCallback(() => {
    if (currentIndex > 0) {
      setDirection("prev");
      setCurrentIndex((i) => Math.max(0, i - 1));
    }
  }, [currentIndex]);

  const restart = React.useCallback(() => {
    setDirection("prev");
    setCurrentIndex(0);
  }, []);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        goNext();
      } else if (e.key === " ") {
        // Only hijack Spacebar when not focused on a button or link
        if (target && (target.tagName === "BUTTON" || target.tagName === "A")) {
          return;
        }
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "Home") {
        e.preventDefault();
        goTo(0);
      } else if (e.key === "End") {
        e.preventDefault();
        goTo(total - 1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goNext, goPrev, goTo, total]);

  const currentSlide = PITCH_SLIDES[currentIndex]!;
  const progressPercent = ((currentIndex + 1) / total) * 100;

  return (
    <>
      {/* INTERACTIVE FULL-SCREEN DECK (Hidden in Print) */}
      <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 print:hidden">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-8">
            <button
              type="button"
              onClick={restart}
              className="flex shrink-0 items-center gap-2.5 text-left font-bold text-slate-900 transition-opacity hover:opacity-80 whitespace-nowrap"
            >
              <Image
                src="/icon-192.png"
                alt=""
                width={30}
                height={30}
                className="h-7 w-7 rounded-lg shadow-xs"
                priority
              />
              <span className="text-sm font-bold tracking-tight">
                ProntoPratica
              </span>
            </button>

            <div className="hidden items-center gap-2 text-xs font-medium text-slate-500 md:flex">
              <span className="font-mono text-primary-600 tabular-nums">
                {currentSlide.number}
              </span>
              <span aria-hidden="true">/</span>
              <span className="text-slate-700">{currentSlide.label}</span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/demo"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <span>Live Demo</span>
                <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
              </Link>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                title="Print or save all 11 slides as 16:9 landscape PDF"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Export PDF</span>
              </button>
            </div>
          </div>
        </header>

        {/* Main 16:9 Presentation Stage */}
        <main className="flex flex-1 items-center justify-center px-4 py-6 sm:px-8 lg:py-8">
          <div className="relative flex w-full max-w-6xl flex-col justify-center lg:aspect-video lg:min-h-[600px]">
            <div
              key={currentSlide.id}
              className={cn(
                "flex h-full w-full flex-col justify-center",
                direction === "next" ? "pitch-enter-next" : "pitch-enter-prev",
              )}
            >
              {renderPitchSlide(currentIndex, {
                isPrint: false,
                onRestart: restart,
              })}
            </div>
          </div>
        </main>

        {/* Bottom Navigation Bar + Progress */}
        <footer className="sticky bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md">
          {/* Thin animated progress track */}
          <div className="h-1 w-full bg-slate-100">
            <div
              className="h-full bg-primary-600 transition-transform duration-300 ease-out origin-left"
              style={{ transform: `scaleX(${progressPercent / 100})` }}
            />
          </div>

          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5 sm:px-8">
            {/* Slide counter */}
            <div className="flex items-center gap-3 text-xs text-slate-500 whitespace-nowrap shrink-0">
              <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                {String(currentIndex + 1).padStart(2, "0")} /{" "}
                {String(total).padStart(2, "0")}
              </span>
              <span className="hidden text-slate-400 sm:inline">
                Use ← / → or Space
              </span>
            </div>

            {/* Interactive Slide Indicators */}
            <nav
              aria-label="Slide navigation"
              className="hidden items-center gap-1.5 md:flex"
            >
              {PITCH_SLIDES.map((s, idx) => {
                const active = idx === currentIndex;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => goTo(idx)}
                    aria-label={`Slide ${s.number}: ${s.label}`}
                    title={`${s.number} · ${s.label}`}
                    className={cn(
                      "h-2 rounded-full transition-all",
                      active
                        ? "w-8 bg-primary-600"
                        : idx < currentIndex
                          ? "w-2.5 bg-primary-200 hover:bg-primary-400"
                          : "w-2.5 bg-slate-200 hover:bg-slate-400",
                    )}
                  />
                );
              })}
            </nav>

            {/* Prev / Next buttons */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={goPrev}
                disabled={currentIndex === 0}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={goNext}
                disabled={currentIndex === total - 1}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-primary-600 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </footer>
      </div>

      {/* PRINT-ONLY 16:9 LANDSCAPE EXPORT (1 Slide per Page, All 11 Slides) */}
      <div className="hidden print:block">
        {PITCH_SLIDES.map((slide, idx) => (
          <section
            key={`print-${slide.id}`}
            className="pitch-print-slide px-14 py-10"
          >
            <div className="mx-auto flex h-full w-full max-w-[1380px] flex-col justify-between">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 text-xs text-slate-500">
                <span className="font-bold text-slate-900">ProntoPratica</span>
                <span className="font-mono tabular-nums">
                  {slide.number} / {String(total).padStart(2, "0")} ·{" "}
                  {slide.label}
                </span>
              </div>
              <div className="flex flex-1 flex-col justify-center py-6">
                {renderPitchSlide(idx, { isPrint: true })}
              </div>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
