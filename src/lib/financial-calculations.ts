import { formatEuro } from "@/lib/economics";

export interface PayslipItem {
  netSalary?: number | null;
  referenceMonth?: string | null;
  loanDeductions?: number | null;
  has14thMonth?: boolean;
}

export interface IncomeCalculationInput {
  payslips?: PayslipItem[];
  cudGrossAnnual?: number | null;
  monthlyObligations?: number | null;
  has14thMonth?: boolean;
}

export interface MortgageCapacitySuggestion {
  years: number;
  tanAnnual: number; // es. 0.035
  monthlyRate: number;
  theoreticalCapital: number;
}

export interface FinancialAnalysisResult {
  source: "PAYSLIP" | "CUD_ESTIMATE" | "BOTH" | "NONE";
  netMonthlyIncome: number;
  monthlyObligations: number;
  netAvailableIncome: number;
  maxInstallment: number;
  cudGrossAnnual: number;
  cudEstimatedNetAnnual: number;
  cudEstimatedNetMonthly: number;
  monthsCount: 13 | 14;
  discrepancyPercent: number | null;
  mortgageCapacity25Y: MortgageCapacitySuggestion;
  mortgageCapacity30Y: MortgageCapacitySuggestion;
  notes: string[];
}

/**
 * Calcola la capacità teorica di mutuo (Capitale finanziabile) ad ammortamento francese standard
 * Formula: C = R * (1 - (1 + i)^(-n)) / i
 * dove i = TAN / 12, n = anni * 12
 */
export function calculateMortgageCapacity(
  maxInstallment: number,
  years: number,
  tanAnnual: number = 0.035,
): number {
  if (maxInstallment <= 0 || years <= 0) return 0;
  const n = years * 12;
  const i = tanAnnual / 12;
  if (i <= 0) return maxInstallment * n;
  const capital = maxInstallment * ((1 - Math.pow(1 + i, -n)) / i);
  return Math.round(capital);
}

/**
 * Motore Finanziario Deterministico per Calcolo Redditi e Sostenibilità Mutuo
 */
export function calculateDeterministicIncome(
  input: IncomeCalculationInput,
): FinancialAnalysisResult {
  const notes: string[] = [];

  // 1. Estrazione buste paga valide
  const validPayslips = (input.payslips ?? []).filter(
    (p) => typeof p.netSalary === "number" && !Number.isNaN(p.netSalary) && p.netSalary > 0,
  );
  const netSalaries = validPayslips.map((p) => p.netSalary as number);

  // Calcolo detrazioni / obblighi mensili dalle buste o input
  const payslipObligations = (input.payslips ?? [])
    .map((p) => p.loanDeductions ?? 0)
    .filter((n): n is number => typeof n === "number" && !Number.isNaN(n) && n > 0);
  const inputObligations = input.monthlyObligations ?? 0;
  const monthlyObligations = Math.max(
    inputObligations,
    payslipObligations.length > 0 ? Math.max(...payslipObligations) : 0,
  );

  // 2. Dati CUD
  const cudGross = typeof input.cudGrossAnnual === "number" && !Number.isNaN(input.cudGrossAnnual)
    ? Math.max(0, input.cudGrossAnnual)
    : 0;
  const monthsCount: 13 | 14 = input.has14thMonth ? 14 : 13;
  // Stima netto annuale bancario prudenziale: 72% del CUD lordo
  const cudEstimatedNetAnnual = Math.round(cudGross * 0.72 * 100) / 100;
  const cudEstimatedNetMonthly = cudGross > 0
    ? Math.round((cudEstimatedNetAnnual / monthsCount) * 100) / 100
    : 0;

  // 3. Priorità di Calcolo Netto Mensile
  let netMonthlyIncome = 0;
  let source: FinancialAnalysisResult["source"] = "NONE";
  let discrepancyPercent: number | null = null;

  const hasPayslips = netSalaries.length > 0;
  const hasCud = cudGross > 0;

  if (hasPayslips && hasCud) {
    // Caso C: Entrambi presenti
    source = "BOTH";
    const avgPayslipNet = netSalaries.reduce((a, b) => a + b, 0) / netSalaries.length;
    netMonthlyIncome = Math.round(avgPayslipNet * 100) / 100;

    // Confronto scostamento con la stima CUD
    if (cudEstimatedNetMonthly > 0) {
      const diff = netMonthlyIncome - cudEstimatedNetMonthly;
      discrepancyPercent = Math.round((diff / cudEstimatedNetMonthly) * 100);
      const sign = diff >= 0 ? "+" : "";
      notes.push(
        `Media buste paga reali: €${netMonthlyIncome.toFixed(2)}/mese (${netSalaries.length} cedolini). Scostamento rispetto al CUD (€${cudEstimatedNetMonthly.toFixed(2)}/mese stimati): ${sign}${discrepancyPercent}%.`,
      );
    }
  } else if (hasPayslips && !hasCud) {
    // Caso A: Solo buste paga presenti
    source = "PAYSLIP";
    const avgPayslipNet = netSalaries.reduce((a, b) => a + b, 0) / netSalaries.length;
    netMonthlyIncome = Math.round(avgPayslipNet * 100) / 100;
    notes.push(
      `Netto mensile medio calcolato su ${netSalaries.length} busta/e paga: €${netMonthlyIncome.toFixed(2)}/mese.`,
    );
    notes.push("CUD/CU non pervenuto: consigliata acquisizione per verifica continuità annua.");
  } else if (!hasPayslips && hasCud) {
    // Caso B: Solo CUD disponibile (Fallback Deterministico)
    source = "CUD_ESTIMATE";
    netMonthlyIncome = cudEstimatedNetMonthly;
    notes.push(
      `Netto stimato da CUD (${formatEuro(cudGross)} lordi su ${monthsCount} mensilità con stima bancaria al 72%): €${netMonthlyIncome.toFixed(2)}/mese. Consigliata acquisizione ultimo cedolino per riscontro contabile.`,
    );
  } else {
    // Nessun reddito rilevato
    source = "NONE";
    netMonthlyIncome = 0;
    notes.push(
      "Nessuna busta paga né CUD disponibile: inserire documentazione reddituale per calcolare il pre-scoring.",
    );
  }

  // 4. Calcolo Disponibilità e Rata Max (35%)
  if (monthlyObligations > 0) {
    notes.push(
      `Rilevati obblighi / finanziamenti in corso: €${monthlyObligations.toFixed(2)}/mese.`,
    );
  }
  const netAvailableIncome = Math.max(0, Math.round((netMonthlyIncome - monthlyObligations) * 100) / 100);
  const maxInstallment = Math.round(netAvailableIncome * 0.35 * 100) / 100;

  if (netAvailableIncome > 0) {
    notes.push(
      `Disponibilità mensile netta: €${netAvailableIncome.toFixed(2)} → Rata Max sostenibile (35%): €${maxInstallment.toFixed(2)}/mese.`,
    );
  }

  // 5. Capacità teorica di mutuo ad ammortamento francese a 25 e 30 anni con TAN 3.5%
  const tanIndicativo = 0.035;
  const capacity25 = calculateMortgageCapacity(maxInstallment, 25, tanIndicativo);
  const capacity30 = calculateMortgageCapacity(maxInstallment, 30, tanIndicativo);

  if (maxInstallment > 0) {
    notes.push(
      `Capacità di mutuo indicativa (ammortamento francese TAN 3.5%): ~${formatEuro(capacity25)} a 25 anni, ~${formatEuro(capacity30)} a 30 anni.`,
    );
  }

  return {
    source,
    netMonthlyIncome,
    monthlyObligations,
    netAvailableIncome,
    maxInstallment,
    cudGrossAnnual: cudGross,
    cudEstimatedNetAnnual,
    cudEstimatedNetMonthly,
    monthsCount,
    discrepancyPercent,
    mortgageCapacity25Y: {
      years: 25,
      tanAnnual: tanIndicativo,
      monthlyRate: maxInstallment,
      theoreticalCapital: capacity25,
    },
    mortgageCapacity30Y: {
      years: 30,
      tanAnnual: tanIndicativo,
      monthlyRate: maxInstallment,
      theoreticalCapital: capacity30,
    },
    notes,
  };
}
