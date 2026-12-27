import type {
  BankPolicyRow,
  BankScoringRules,
  EmploymentType,
  PreScoringBankMatch,
} from "@/db/schema";
import { calculateMortgageCapacity } from "@/lib/financial-calculations";

const CF_MONTH_MAP: Record<string, number> = {
  A: 0,
  B: 1,
  C: 2,
  D: 3,
  E: 4,
  H: 5,
  L: 6,
  M: 7,
  P: 8,
  R: 9,
  S: 10,
  T: 11,
};

const OMOCODIA_DIGIT_MAP: Record<string, string> = {
  L: "0",
  M: "1",
  N: "2",
  P: "3",
  Q: "4",
  R: "5",
  S: "6",
  T: "7",
  U: "8",
  V: "9",
};

function decodeCfNumeric(raw: string): number {
  const digits = raw
    .toUpperCase()
    .split("")
    .map((ch) => OMOCODIA_DIGIT_MAP[ch] ?? ch)
    .join("");
  return Number.parseInt(digits, 10);
}

/**
 * Estrae l'età anagrafica esatta (in anni compiuti) dal Codice Fiscale italiano.
 */
export function extractAgeFromFiscalCode(
  fiscalCode: string | null | undefined,
  referenceDate: Date = new Date(),
): number | null {
  if (!fiscalCode) return null;
  const cf = fiscalCode.trim().toUpperCase();
  if (cf.length < 11) return null;

  const yy = decodeCfNumeric(cf.slice(6, 8));
  const monthIdx = CF_MONTH_MAP[cf[8] ?? ""];
  let day = decodeCfNumeric(cf.slice(9, 11));
  if (Number.isNaN(yy) || monthIdx === undefined || Number.isNaN(day)) {
    return null;
  }
  if (day > 40) day -= 40;
  if (day < 1 || day > 31) return null;

  const currentYear = referenceDate.getFullYear();
  const currentYY = currentYear % 100;
  const fullYear = yy <= currentYY - 16 ? 2000 + yy : 1900 + yy;

  let age = currentYear - fullYear;
  const mDiff = referenceDate.getMonth() - monthIdx;
  if (mDiff < 0 || (mDiff === 0 && referenceDate.getDate() < day)) {
    age -= 1;
  }

  if (age < 18 || age > 95) return null;
  return age;
}

/**
 * Calcola la rata mensile ad ammortamento francese per un capitale dato.
 */
export function calculateMonthlyInstallment(
  principal: number,
  years: number,
  tanAnnual: number,
): number {
  if (principal <= 0 || years <= 0) return 0;
  const n = years * 12;
  const i = tanAnnual / 12;
  if (i <= 0) return Math.round((principal / n) * 100) / 100;
  const payment = (principal * i) / (1 - Math.pow(1 + i, -n));
  return Math.round(payment * 100) / 100;
}

export const BASELINE_SCORING_RULES: BankScoringRules = {
  formula: "GROSS_RATIO",
  maxRrSingle: 0.33,
  maxRrCouple: 0.35,
  maxRrHighLtv: 0.3,
  maxTotalDebtRatio: null,
  maxLtvStandard: 80,
  maxLtvGuaranteed: 100,
  maxDurationYears: 30,
  maxAgeAtMaturity: 80,
  ageReference: "oldest",
  subsistence1: 850,
  subsistence2: 1150,
  subsistenceExtra: 300,
  indicativeTan: 0.0345,
  tempContractWeight: 0.5,
  minPivaYears: 2,
};

/**
 * Regole strutturate calibrate sulle 15 banche partner di Prontopratica.
 */
export const DEFAULT_BANK_SCORING_RULES: Record<string, BankScoringRules> = {
  intesa: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.33,
    maxRrCouple: 0.33,
    maxRrHighLtv: 0.33,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 40,
    maxAgeAtMaturity: 80,
    ageReference: "oldest",
    subsistence1: 800,
    subsistence2: 1100,
    subsistenceExtra: 300,
    indicativeTan: 0.0355,
    tempContractWeight: 0.5,
    minPivaYears: 3,
    policyHighlights: ["Durata fino a 40 anni", "LTV fino a 95-100% anche senza CONSAP"],
  },
  bnl: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.4,
    maxRrCouple: 0.45,
    maxRrHighLtv: 0.35,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 95,
    maxDurationYears: 30,
    maxAgeAtMaturity: 80,
    ageReference: "oldest",
    subsistence1: 1100,
    subsistence2: 1100,
    subsistenceExtra: 350,
    indicativeTan: 0.0345,
    tempContractWeight: 0,
    minPivaYears: 3,
    policyHighlights: ["R/R tasso fisso 40% mono / 45% bireddito", "No tempo determinato"],
  },
  "che-banca": {
    formula: "NET_AVAILABLE_RATIO",
    maxRrSingle: 0.4,
    maxRrCouple: 0.4,
    maxRrHighLtv: 0.35,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 95,
    maxDurationYears: 30,
    maxAgeAtMaturity: 80,
    ageReference: "oldest",
    subsistence1: 846,
    subsistence2: 1179,
    subsistenceExtra: 300,
    indicativeTan: 0.035,
    tempContractWeight: 0.5,
    minPivaYears: 2,
    policyHighlights: ["Calcolo su (Reddito - Impegni) × R/R", "Prodotto Plus fino a 95%"],
  },
  "credit-agricole": {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.33,
    maxRrCouple: 0.35,
    maxRrHighLtv: 0.3,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 30,
    maxAgeAtMaturity: 75,
    ageReference: "youngest",
    subsistence1: 900,
    subsistence2: 1200,
    subsistenceExtra: 300,
    indicativeTan: 0.0349,
    tempContractWeight: 0.75,
    minPivaYears: 2,
    policyHighlights: ["CONSAP 100% R/R max 30%", "Età sul più giovane se cointestato"],
  },
  bper: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.35,
    maxRrCouple: 0.35,
    maxRrHighLtv: 0.3,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 30,
    maxAgeAtMaturity: 78,
    ageReference: "oldest",
    subsistence1: 850,
    subsistence2: 1150,
    subsistenceExtra: 300,
    indicativeTan: 0.0345,
    tempContractWeight: 0.8,
    minPivaYears: 2,
    policyHighlights: ["R/R fino al 35% (30% su CONSAP)", "78 anni fine mutuo"],
  },
  bpm: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.35,
    maxRrCouple: 0.35,
    maxRrHighLtv: 0.33,
    maxTotalDebtRatio: 0.5,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 30,
    maxAgeAtMaturity: 80,
    ageReference: "oldest",
    subsistence1: 850,
    subsistence2: 1150,
    subsistenceExtra: 300,
    indicativeTan: 0.0345,
    tempContractWeight: 0.5,
    minPivaYears: 2,
    policyHighlights: ["Indebitamento totale max 50%", "CONSAP 100% disponibile"],
  },
  unicredit: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.35,
    maxRrCouple: 0.35,
    maxRrHighLtv: 0.3,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 30,
    maxAgeAtMaturity: 80,
    ageReference: "oldest",
    subsistence1: 850,
    subsistence2: 1150,
    subsistenceExtra: 300,
    indicativeTan: 0.035,
    tempContractWeight: 0.5,
    minPivaYears: 2,
    policyHighlights: ["80 anni a fine mutuo", "R/R fino al 35%"],
  },
  ing: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.35,
    maxRrCouple: 0.38,
    maxRrHighLtv: 0.33,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 95,
    maxDurationYears: 30,
    maxAgeAtMaturity: 80,
    ageReference: "oldest",
    subsistence1: 850,
    subsistence2: 1150,
    subsistenceExtra: 300,
    indicativeTan: 0.034,
    tempContractWeight: 0.5,
    minPivaYears: 2,
    policyHighlights: ["LTV fino a 95%", "80 anni a fine mutuo"],
  },
  mps: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.33,
    maxRrCouple: 0.33,
    maxRrHighLtv: 0.33,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 30,
    maxAgeAtMaturity: 75,
    ageReference: "oldest",
    subsistence1: 830,
    subsistence2: 1150,
    subsistenceExtra: 280,
    indicativeTan: 0.035,
    tempContractWeight: 0,
    minPivaYears: 2,
    policyHighlights: ["R/R 33% fisso", "CONSAP anche non prioritario"],
  },
  "cr-asti": {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.3,
    maxRrCouple: 0.4,
    maxRrHighLtv: 0.3,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 90,
    maxDurationYears: 30,
    maxAgeAtMaturity: 80,
    ageReference: "oldest",
    subsistence1: 800,
    subsistence2: 1100,
    subsistenceExtra: 300,
    indicativeTan: 0.035,
    tempContractWeight: 0.7,
    minPivaYears: 3,
    policyHighlights: ["Bireddito R/R fino al 40% su LTV 80%", "Monoreddito R/R 30%"],
  },
  btl: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.38,
    maxRrCouple: 0.38,
    maxRrHighLtv: 0.35,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 30,
    maxAgeAtMaturity: 78,
    ageReference: "oldest",
    subsistence1: 830,
    subsistence2: 1150,
    subsistenceExtra: 280,
    indicativeTan: 0.0295,
    tempContractWeight: 0.7,
    minPivaYears: 2,
    policyHighlights: ["R/R fino al 38%", "Opzione Green APE A/B/C tasso 2,75%"],
  },
  bcc: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.33,
    maxRrCouple: 0.33,
    maxRrHighLtv: 0.33,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 30,
    maxAgeAtMaturity: 75,
    ageReference: "youngest",
    subsistence1: 830,
    subsistence2: 1150,
    subsistenceExtra: 280,
    indicativeTan: 0.0345,
    tempContractWeight: 0.5,
    minPivaYears: 2,
    policyHighlights: ["R/R 33% (flessibile oltre €3.000/mese)", "Età sul più giovane"],
  },
  valsabbina: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.32,
    maxRrCouple: 0.32,
    maxRrHighLtv: 0.3,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 30,
    maxAgeAtMaturity: 75,
    ageReference: "oldest",
    subsistence1: 850,
    subsistence2: 1120,
    subsistenceExtra: 270,
    indicativeTan: 0.035,
    tempContractWeight: 0.5,
    minPivaYears: 2,
    policyHighlights: ["R/R 30-32%", "Sussistenza €850 + €270/comp."],
  },
  bdm: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.33,
    maxRrCouple: 0.35,
    maxRrHighLtv: 0.3,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 95,
    maxDurationYears: 30,
    maxAgeAtMaturity: 78,
    ageReference: "oldest",
    subsistence1: 830,
    subsistence2: 1130,
    subsistenceExtra: 280,
    indicativeTan: 0.035,
    tempContractWeight: 0.5,
    minPivaYears: 2,
    policyHighlights: ["Rientro cervelli agevolato", "Durata max 30 anni"],
  },
  extrabanca: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.33,
    maxRrCouple: 0.35,
    maxRrHighLtv: 0.33,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 95,
    maxDurationYears: 30,
    maxAgeAtMaturity: 75,
    ageReference: "oldest",
    subsistence1: 850,
    subsistence2: 1150,
    subsistenceExtra: 300,
    indicativeTan: 0.0365,
    tempContractWeight: 0.7,
    minPivaYears: 2,
    policyHighlights: ["Specializzata su cittadini stranieri e autonomi"],
  },
};

function normalizeBankSlugKey(slugOrName: string): string {
  const s = slugOrName
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (s.includes("intesa") || s === "isp") return "intesa";
  if (s.includes("bnl") || s.includes("paribas")) return "bnl";
  if (s.includes("che-banca") || s.includes("chebanca") || s.includes("che banca") || s.includes("mediobanca"))
    return "che-banca";
  if (s.includes("agricole") || s === "ca") return "credit-agricole";
  if (s.includes("bper")) return "bper";
  if (s.includes("bpm") || s.includes("banco bpm")) return "bpm";
  if (s.includes("unicredit")) return "unicredit";
  if (s === "ing" || s.includes("ing ")) return "ing";
  if (s.includes("mps") || s.includes("paschi")) return "mps";
  if (s.includes("asti")) return "cr-asti";
  if (s.includes("btl")) return "btl";
  if (s.includes("bcc") || s.includes("credito cooperativo")) return "bcc";
  if (s.includes("valsabbina")) return "valsabbina";
  if (s.includes("bdm")) return "bdm";
  if (s.includes("extrabanca")) return "extrabanca";
  return s.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/**
 * Ricava le regole numeriche di calcolo di una banca unendo:
 * 1) preset calibrato per istituto (se noto),
 * 2) parsing euristico del testo policy (per banche custom o modificate),
 * 3) eventuali `scoringRules` JSON salvati da Super-Admin (aggiornamento AI).
 */
export function resolveBankScoringRules(bank: {
  slug?: string | null;
  bankName: string;
  summary?: string | null;
  rows?: BankPolicyRow[] | null;
  detailText?: string | null;
  scoringRules?: Partial<BankScoringRules> | null;
}): BankScoringRules {
  const key = normalizeBankSlugKey(bank.slug || bank.bankName);
  const preset = DEFAULT_BANK_SCORING_RULES[key];
  const base: BankScoringRules = preset
    ? { ...preset }
    : { ...BASELINE_SCORING_RULES };

  if (!preset) {
    const corpus = [
      bank.summary ?? "",
      ...(bank.rows ?? []).map((r) => `${r.label}: ${r.value}`),
      bank.detailText ?? "",
    ].join("\n");

    const rrMatch = corpus.match(/\bR\/?R\/?R?\s*(?:MAX|MASSIMO|:)?\s*(\d{2}(?:[.,]\d)?)\s*%/i);
    if (rrMatch?.[1]) {
      const pct = Number.parseFloat(rrMatch[1].replace(",", ".")) / 100;
      if (pct >= 0.2 && pct <= 0.55) {
        base.maxRrSingle = pct;
        base.maxRrCouple = pct;
      }
    }
    const ageMatch = corpus.match(/\b(75|76|78|80|82|85)\s*ANNI\s*(?:DI\s*ETA'?\s*)?(?:A\s*)?FINE\s*MUTUO/i);
    if (ageMatch?.[1]) {
      base.maxAgeAtMaturity = Number.parseInt(ageMatch[1], 10);
    }
    if (/40\s*ANNI/i.test(corpus) && /DURATA/i.test(corpus)) {
      base.maxDurationYears = 40;
    }
    if (/\(REDDITO\s*-\s*IMPEGNI\)\s*\*/i.test(corpus)) {
      base.formula = "NET_AVAILABLE_RATIO";
    }
  }

  if (bank.scoringRules) {
    const patch = Object.fromEntries(
      Object.entries(bank.scoringRules).filter(
        ([, v]) => v !== undefined && v !== null,
      ),
    ) as Partial<BankScoringRules>;
    return { ...base, ...patch };
  }

  return base;
}

export interface PracticeBankEvaluationInput {
  netMonthlyIncome: number;
  monthlyObligations: number;
  isCouple: boolean;
  employmentType?: EmploymentType | string | null;
  applicantAges?: number[];
  loanAmount?: number | null;
  propertyAmount?: number | null;
  ltvPercent?: number | null;
  requestedYears?: number | null;
}

export function evaluateBankPolicyForPractice(
  bank: {
    slug?: string | null;
    bankName: string;
    summary?: string | null;
    rows?: BankPolicyRow[] | null;
    detailText?: string | null;
    scoringRules?: Partial<BankScoringRules> | null;
  },
  input: PracticeBankEvaluationInput,
): PreScoringBankMatch {
  const rules = resolveBankScoringRules(bank);
  const slug = bank.slug || normalizeBankSlugKey(bank.bankName);
  const reasons: string[] = [];
  let hasKo = false;
  let hasWarning = false;

  const effectiveLtv =
    input.ltvPercent && input.ltvPercent > 0
      ? input.ltvPercent
      : input.loanAmount &&
          input.loanAmount > 0 &&
          input.propertyAmount &&
          input.propertyAmount > 0
        ? Math.round((input.loanAmount / input.propertyAmount) * 1000) / 10
        : 80;

  const isHighLtv = effectiveLtv > 80.5;
  const maxAllowedLtv = Math.max(rules.maxLtvStandard, rules.maxLtvGuaranteed);

  if (effectiveLtv > maxAllowedLtv + 0.5) {
    hasKo = true;
    reasons.push(`LTV ${effectiveLtv.toFixed(0)}% oltre limite max ${maxAllowedLtv}%`);
  } else if (isHighLtv) {
    hasWarning = true;
    reasons.push(`LTV ${effectiveLtv.toFixed(0)}% (>80%: richiede CONSAP / garanzia)`);
  }

  // Ponderazione contratto determinato / autonomi
  let effectiveIncome = Math.max(0, input.netMonthlyIncome);
  const emp = String(input.employmentType ?? "");
  if (emp === "DIPENDENTE_DETERMINATO") {
    if (rules.tempContractWeight <= 0 && !input.isCouple) {
      hasKo = true;
      effectiveIncome = 0;
      reasons.push("Contratto a termine non finanziabile senza cointestatario a T.Ind.");
    } else if (rules.tempContractWeight > 0 && rules.tempContractWeight < 1 && !input.isCouple) {
      hasWarning = true;
      effectiveIncome = Math.round(effectiveIncome * rules.tempContractWeight * 100) / 100;
      reasons.push(
        `Reddito a termine ponderato al ${Math.round(rules.tempContractWeight * 100)}%`,
      );
    } else if (input.isCouple) {
      hasWarning = true;
      reasons.push("Verifica cointestatario a tempo indeterminato");
    }
  } else if (emp === "PARTITA_IVA" && rules.minPivaYears >= 3) {
    reasons.push(`Autonomi: richiesta continuità P.IVA min. ${rules.minPivaYears} anni`);
  }

  // Calcolo R/R applicabile
  let appliedRr = input.isCouple ? rules.maxRrCouple : rules.maxRrSingle;
  if (isHighLtv && rules.maxRrHighLtv) {
    appliedRr = Math.min(appliedRr, rules.maxRrHighLtv);
  }
  // Flessibilità BCC oltre €3.000/mese
  if (normalizeBankSlugKey(slug) === "bcc" && effectiveIncome >= 3000) {
    appliedRr = Math.max(appliedRr, 0.36);
  }

  const obligations = Math.max(0, input.monthlyObligations);
  let maxInstallmentByRr = 0;
  if (rules.formula === "NET_AVAILABLE_RATIO") {
    maxInstallmentByRr = Math.max(0, (effectiveIncome - obligations) * appliedRr);
  } else {
    maxInstallmentByRr = Math.max(0, effectiveIncome * appliedRr - obligations);
  }
  if (rules.maxTotalDebtRatio) {
    const capByTotalDebt = Math.max(
      0,
      effectiveIncome * rules.maxTotalDebtRatio - obligations,
    );
    maxInstallmentByRr = Math.min(maxInstallmentByRr, capByTotalDebt);
  }
  maxInstallmentByRr = Math.round(maxInstallmentByRr * 100) / 100;

  // Soglia di sussistenza
  const subsistenceMinimum = input.isCouple
    ? rules.subsistence2
    : rules.subsistence1;
  const maxInstallmentBySubsistence =
    Math.round(
      Math.max(0, effectiveIncome - obligations - subsistenceMinimum) * 100,
    ) / 100;

  const maxInstallment =
    effectiveIncome > 0
      ? Math.min(maxInstallmentByRr, maxInstallmentBySubsistence)
      : 0;

  if (effectiveIncome > 0 && maxInstallment <= 0) {
    hasKo = true;
    if (maxInstallmentBySubsistence <= 0) {
      reasons.push(
        `Reddito netto sotto soglia sussistenza (€${subsistenceMinimum}/mese)`,
      );
    } else {
      reasons.push("Impegni in corso assorbono la quota R/R disponibile");
    }
  } else if (
    effectiveIncome > 0 &&
    maxInstallmentBySubsistence < maxInstallmentByRr
  ) {
    reasons.push(
      `Rata limitata da sussistenza (€${subsistenceMinimum}/mese residui richiesti)`,
    );
  }

  // Durata massima consentita per età
  const ages = (input.applicantAges ?? []).filter((a) => a >= 18 && a <= 95);
  let maxDurationByAge = rules.maxDurationYears;
  if (ages.length > 0) {
    const refAge =
      rules.ageReference === "youngest"
        ? Math.min(...ages)
        : Math.max(...ages);
    const allowedYearsByAge = rules.maxAgeAtMaturity - refAge;
    maxDurationByAge = Math.max(
      0,
      Math.min(rules.maxDurationYears, allowedYearsByAge),
    );
    if (maxDurationByAge < 10) {
      hasKo = true;
      reasons.push(
        `Età richiedente (${refAge} anni): max ${rules.maxAgeAtMaturity} anni a fine mutuo`,
      );
    } else if (input.requestedYears && input.requestedYears > maxDurationByAge) {
      hasWarning = true;
      reasons.push(
        `Durata max per età: ${maxDurationByAge} anni (limite ${rules.maxAgeAtMaturity} anni)`,
      );
    }
  }

  const effectiveYears = Math.max(
    10,
    Math.min(
      input.requestedYears && input.requestedYears > 0 ? input.requestedYears : 30,
      maxDurationByAge > 0 ? maxDurationByAge : rules.maxDurationYears,
    ),
  );

  const maxLoanCapacity = calculateMortgageCapacity(
    maxInstallment,
    effectiveYears,
    rules.indicativeTan,
  );

  let estimatedRequestedInstallment: number | null = null;
  if (input.loanAmount && input.loanAmount > 0) {
    estimatedRequestedInstallment = calculateMonthlyInstallment(
      input.loanAmount,
      effectiveYears,
      rules.indicativeTan,
    );

    if (effectiveIncome > 0) {
      if (estimatedRequestedInstallment <= maxInstallment) {
        reasons.unshift(
          `Rata stimata €${estimatedRequestedInstallment.toFixed(0)}/mese (${effectiveYears}a) entro max €${maxInstallment.toFixed(0)}`,
        );
      } else if (estimatedRequestedInstallment <= maxInstallment * 1.06) {
        hasWarning = true;
        reasons.unshift(
          `Rata stimata €${estimatedRequestedInstallment.toFixed(0)}/mese al limite su max €${maxInstallment.toFixed(0)} (valutare deroga)`,
        );
      } else {
        hasKo = true;
        reasons.unshift(
          `Rata stimata €${estimatedRequestedInstallment.toFixed(0)}/mese supera max €${maxInstallment.toFixed(0)}`,
        );
      }
    }
  } else if (effectiveIncome > 0 && maxInstallment > 0) {
    reasons.unshift(
      `Finanziabile fino a ~€${maxLoanCapacity.toLocaleString("it-IT")} (${effectiveYears} anni, TAN ${(rules.indicativeTan * 100).toFixed(2)}%)`,
    );
  }

  const formulaLabel =
    rules.formula === "NET_AVAILABLE_RATIO"
      ? `(Netto - Impegni) × ${Math.round(appliedRr * 100)}%`
      : `(Rata + Impegni) / Netto ≤ ${Math.round(appliedRr * 100)}%`;

  const status: "ok" | "warning" | "ko" = hasKo
    ? "ko"
    : hasWarning
      ? "warning"
      : "ok";

  return {
    slug,
    bankName: bank.bankName,
    status,
    maxInstallment,
    maxInstallmentByRr,
    maxInstallmentBySubsistence,
    appliedRrPercent: Math.round(appliedRr * 1000) / 10,
    formulaLabel,
    subsistenceMinimum,
    maxDurationByAge,
    maxAgeAtMaturity: rules.maxAgeAtMaturity,
    maxLtv: maxAllowedLtv,
    indicativeTanPercent: Math.round(rules.indicativeTan * 10000) / 100,
    estimatedRequestedInstallment,
    maxLoanCapacity,
    reasons: reasons.slice(0, 3),
  };
}
