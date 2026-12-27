"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Landmark,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import type {
  BankPolicyRow,
  BankScoringRules,
  EmploymentType,
} from "@/db/schema";
import { evaluateBankPolicyForPractice } from "@/lib/banks/policy-rules";

export type StudioBankPolicyLite = {
  slug: string;
  bankName: string;
  summary: string | null;
  rows: BankPolicyRow[];
  detailText?: string | null;
  scoringRules?: Partial<BankScoringRules> | null;
};

export function BankPrescoringPanel({
  banks,
  netMonthlyIncome,
  monthlyObligations,
  isCouple,
  employmentType,
  applicantAges,
  selectedBankName,
  initialLoanAmount,
  initialPropertyAmount,
  initialLtvPercent,
}: {
  banks: StudioBankPolicyLite[];
  netMonthlyIncome: number;
  monthlyObligations: number;
  isCouple: boolean;
  employmentType: EmploymentType;
  applicantAges: number[];
  selectedBankName?: string | null;
  initialLoanAmount?: number | null;
  initialPropertyAmount?: number | null;
  initialLtvPercent?: number | null;
}) {
  const [simOpen, setSimOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [loanInput, setLoanInput] = useState<string>(
    initialLoanAmount && initialLoanAmount > 0 ? String(Math.round(initialLoanAmount)) : "",
  );
  const [propertyInput, setPropertyInput] = useState<string>(
    initialPropertyAmount && initialPropertyAmount > 0
      ? String(Math.round(initialPropertyAmount))
      : "",
  );
  const [years, setYears] = useState<number>(30);

  const parsedLoan = loanInput.trim() ? Number(loanInput.replace(/[^\d.]/g, "")) : null;
  const parsedProperty = propertyInput.trim()
    ? Number(propertyInput.replace(/[^\d.]/g, ""))
    : null;

  const computedLtv =
    parsedLoan && parsedLoan > 0 && parsedProperty && parsedProperty > 0
      ? Math.round((parsedLoan / parsedProperty) * 1000) / 10
      : initialLtvPercent && initialLtvPercent > 0
        ? initialLtvPercent
        : null;

  const evaluations = useMemo(() => {
    const targetLower = selectedBankName?.trim().toLowerCase() ?? "";
    return banks
      .map((bank) => {
        const match = evaluateBankPolicyForPractice(bank, {
          netMonthlyIncome,
          monthlyObligations,
          isCouple,
          employmentType,
          applicantAges,
          loanAmount: parsedLoan && parsedLoan > 0 ? parsedLoan : null,
          propertyAmount: parsedProperty && parsedProperty > 0 ? parsedProperty : null,
          ltvPercent: computedLtv,
          requestedYears: years,
        });
        const isSelected =
          Boolean(targetLower) &&
          (bank.bankName.toLowerCase() === targetLower ||
            bank.slug.toLowerCase() === targetLower ||
            targetLower.includes(bank.bankName.toLowerCase()) ||
            bank.bankName.toLowerCase().includes(targetLower));
        return { ...match, isSelected };
      })
      .sort((a, b) => {
        if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
        const rank = { ok: 0, warning: 1, ko: 2 };
        if (rank[a.status] !== rank[b.status]) {
          return rank[a.status] - rank[b.status];
        }
        return b.maxInstallment - a.maxInstallment;
      });
  }, [
    banks,
    netMonthlyIncome,
    monthlyObligations,
    isCouple,
    employmentType,
    applicantAges,
    parsedLoan,
    parsedProperty,
    computedLtv,
    years,
    selectedBankName,
  ]);

  if (banks.length === 0) return null;

  const okCount = evaluations.filter((e) => e.status === "ok").length;
  const warnCount = evaluations.filter((e) => e.status === "warning").length;
  const koCount = evaluations.filter((e) => e.status === "ko").length;

  const visibleBanks = showAll ? evaluations : evaluations.slice(0, 6);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Landmark className="h-4 w-4 text-primary-600" />
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              Compatibilità Policy Banche
            </h2>
            {applicantAges.length > 0 ? (
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                Età CF: {applicantAges.join(" · ")} anni
              </span>
            ) : null}
            {computedLtv ? (
              <span className="rounded-md border border-primary-200 bg-primary-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary-800">
                LTV {computedLtv.toFixed(1)}%
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            Calcolo rata massima, soglia di sussistenza ed età fine mutuo sulle regole di ogni istituto dello studio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <span className="rounded-md bg-emerald-50 px-2 py-1 text-emerald-800">
              {okCount} OK
            </span>
            {warnCount > 0 ? (
              <span className="rounded-md bg-amber-50 px-2 py-1 text-amber-800">
                {warnCount} Garanzia/Limite
              </span>
            ) : null}
            {koCount > 0 ? (
              <span className="rounded-md bg-red-50 px-2 py-1 text-red-700">
                {koCount} Fuori soglia
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setSimOpen((v) => !v)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-primary-600" />
            Simula importo / durata
          </button>
        </div>
      </div>

      {simOpen ? (
        <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Importo mutuo (€)
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={5000}
              value={loanInput}
              onChange={(e) => setLoanInput(e.target.value)}
              placeholder="Es. 180000"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-primary-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Valore immobile (€)
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={5000}
              value={propertyInput}
              onChange={(e) => setPropertyInput(e.target.value)}
              placeholder="Es. 225000"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-primary-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              Durata richiesta
            </label>
            <select
              value={years}
              onChange={(e) => setYears(Number(e.target.value))}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-primary-600 focus:outline-none"
            >
              {[15, 20, 25, 30, 35, 40].map((y) => (
                <option key={y} value={y}>
                  {y} anni
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      {netMonthlyIncome <= 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:text-sm">
          Carica almeno una busta paga o modello CU/Unico per calcolare automaticamente la rata sostenibile su ciascuna banca.
        </p>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {visibleBanks.map((b) => {
              const badgeStyle =
                b.status === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : b.status === "warning"
                    ? "border-amber-200 bg-amber-50 text-amber-900"
                    : "border-red-200 bg-red-50 text-red-800";

              const cardBorder = b.isSelected
                ? "border-primary-600 ring-1 ring-primary-600/20 bg-primary-50/20"
                : "border-slate-200 bg-white";

              return (
                <div
                  key={b.slug}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${cardBorder}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {b.bankName}
                          </p>
                          {b.isSelected ? (
                            <span className="rounded bg-primary-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                              Scelta
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {b.formulaLabel}
                        </p>
                      </div>

                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${badgeStyle}`}
                      >
                        {b.status === "ok" ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        ) : b.status === "warning" ? (
                          <AlertTriangle className="h-3 w-3 text-amber-600" />
                        ) : (
                          <XCircle className="h-3 w-3 text-red-600" />
                        )}
                        {b.status === "ok"
                          ? "OK"
                          : b.status === "warning"
                            ? "Verifica"
                            : "Fuori"}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-slate-50/90 px-2.5 py-2 text-xs">
                      <div>
                        <span className="block text-[10px] uppercase text-slate-500">
                          Rata max banca
                        </span>
                        <span className="font-mono text-sm font-bold text-slate-900">
                          €{b.maxInstallment.toFixed(0)}/m
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-slate-500">
                          Sussistenza · Età
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-700">
                          €{b.subsistenceMinimum} · {b.maxAgeAtMaturity}a
                        </span>
                      </div>
                    </div>
                  </div>

                  {b.reasons.length > 0 ? (
                    <ul className="mt-2.5 space-y-1 text-[11px] leading-snug text-slate-600">
                      {b.reasons.map((r) => (
                        <li key={r} className="truncate" title={r}>
                          • {r}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            })}
          </div>

          {evaluations.length > 6 ? (
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                {showAll ? (
                  <>
                    Mostra principali (6)
                    <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    Mostra tutti gli istituti ({evaluations.length})
                    <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
