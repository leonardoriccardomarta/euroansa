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
  tempContractWeight: 0,
  minPivaYears: 2,
};

/**
 * Pesi storici di priorità basati sui rogiti effettivi di Euroansa Inzago
 * (ING #1 con ~48% dei rogiti, seguita da Valsabbina, BPER, BDM Banca, MPS, Crédit Agricole, BPM...).
 * Vengono sommati ai conteggi live della tabella `applications` (`status = 'ROGITATA'`)
 * così le "Banche Principali" nel pre-scoring riflettono sempre gli istituti più usati sul campo.
 */
export const EUROANSA_BASELINE_ROGITATE_WEIGHTS: Record<string, number> = {
  ing: 100,
  valsabbina: 45,
  bper: 35,
  bdm: 32,
  mps: 18,
  "credit-agricole": 12,
  bpm: 10,
  "che-banca": 9,
  bnl: 8,
  unicredit: 7,
  bcc: 6,
  btl: 5,
  "cr-asti": 4,
  extrabanca: 3,
};

/**
 * Regole strutturate calibrate puntualmente sulle 14 banche partner in repository
 * verificando ogni scheda policy (formula R/R, soglie di sussistenza, età fine mutuo
 * sul più giovane vs più anziano, limiti LTV mono/bireddito, contratti a termine e P.IVA).
 */
export const DEFAULT_BANK_SCORING_RULES: Record<string, BankScoringRules> = {
  ing: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.35,
    maxRrCouple: 0.38,
    maxRrHighLtv: 0.35,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 95,
    maxDurationYears: 30,
    maxAgeAtMaturity: 80,
    ageReference: "oldest",
    subsistence1: 870,
    subsistence2: 1180,
    subsistenceExtra: 310,
    indicativeTan: 0.034,
    tempContractWeight: 0,
    minPivaYears: 2,
    policyHighlights: [
      "HLTV fino a 95% (solo dipendenti/pensionati)",
      "80 anni a fine mutuo · perizia gratuita",
    ],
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
    indicativeTan: 0.0345,
    tempContractWeight: 0,
    minPivaYears: 2,
    policyHighlights: [
      "R/R 30-32% · Sussistenza €850 + €270/comp.",
      "CONSAP 100% bireddito / 95% monoreddito",
    ],
  },
  bper: {
    formula: "NET_AVAILABLE_RATIO",
    maxRrSingle: 0.35,
    maxRrCouple: 0.35,
    maxRrHighLtv: 0.3,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 30,
    maxAgeAtMaturity: 78,
    ageReference: "youngest",
    subsistence1: 798,
    subsistence2: 998,
    subsistenceExtra: 200,
    indicativeTan: 0.0345,
    tempContractWeight: 0,
    minPivaYears: 2,
    policyHighlights: [
      "Calcolo (Netto - Impegni) × 35%",
      "78 anni sul più giovane · Suss. €798 + €200",
    ],
  },
  bdm: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.33,
    maxRrCouple: 0.35,
    maxRrHighLtv: 0.3,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 30,
    maxAgeAtMaturity: 80,
    ageReference: "youngest",
    subsistence1: 830,
    subsistence2: 1130,
    subsistenceExtra: 280,
    indicativeTan: 0.035,
    tempContractWeight: 0,
    minPivaYears: 2,
    policyHighlights: [
      "80 anni a fine mutuo sul più giovane",
      "CONSAP Prio 100% anche con ISEE > 40k",
    ],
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
    policyHighlights: [
      "R/R 33% fisso (30% variabile)",
      "CONSAP 100% anche non prioritario",
    ],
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
    tempContractWeight: 0,
    minPivaYears: 2,
    policyHighlights: [
      "CONSAP 100% R/R max 30%",
      "75 anni sul più giovane · Suss. €900/€1.200",
    ],
  },
  bpm: {
    formula: "NET_AVAILABLE_RATIO",
    maxRrSingle: 0.35,
    maxRrCouple: 0.35,
    maxRrHighLtv: 0.33,
    maxTotalDebtRatio: 0.5,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 100,
    maxDurationYears: 30,
    maxAgeAtMaturity: 80,
    ageReference: "oldest",
    subsistence1: 690,
    subsistence2: 1150,
    subsistenceExtra: 380,
    indicativeTan: 0.0345,
    tempContractWeight: 0,
    minPivaYears: 2,
    policyHighlights: [
      "Calcolo Rata / (Netto - Impegni) · Suss. €690/€1.150",
      "CONSAP fino a 95-100% in filiale",
    ],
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
    subsistenceExtra: 298,
    indicativeTan: 0.035,
    tempContractWeight: 0,
    minPivaYears: 3,
    policyHighlights: [
      "Calcolo (Netto - Impegni) × 40% (35% su 95% Plus)",
      "95% Plus richiede netto min. €2.000-2.400/mese",
    ],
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
    policyHighlights: [
      "R/R fisso 40% mono / 45% bireddito (30-35% su 95%)",
      "Sussistenza €1.100 primi 2 componenti",
    ],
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
    ageReference: "youngest",
    subsistence1: 850,
    subsistence2: 1150,
    subsistenceExtra: 300,
    indicativeTan: 0.035,
    tempContractWeight: 0,
    minPivaYears: 2,
    policyHighlights: [
      "80 anni a fine mutuo sul più giovane",
      "R/R fino al 35% · Voucher pre-delibera",
    ],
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
    tempContractWeight: 0,
    minPivaYears: 2,
    policyHighlights: [
      "R/R 33% (flessibile oltre €3.000/mese)",
      "75 anni a fine mutuo sul più giovane",
    ],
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
    ageReference: "youngest",
    subsistence1: 830,
    subsistence2: 1150,
    subsistenceExtra: 280,
    indicativeTan: 0.0295,
    tempContractWeight: 0,
    minPivaYears: 2,
    policyHighlights: [
      "R/R fino al 38% · Tasso fisso max 25 anni",
      "Green APE A/B/C tasso fisso 2,75%",
    ],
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
    tempContractWeight: 0,
    minPivaYears: 3,
    policyHighlights: [
      "Bireddito R/R 40% su LTV 80% (30% su LTC 90%)",
      "Monoreddito max LTV/LTC 70% e R/R 30%",
    ],
  },
  extrabanca: {
    formula: "GROSS_RATIO",
    maxRrSingle: 0.4,
    maxRrCouple: 0.4,
    maxRrHighLtv: 0.4,
    maxLtvStandard: 80,
    maxLtvGuaranteed: 90,
    maxDurationYears: 30,
    maxAgeAtMaturity: 75,
    ageReference: "oldest",
    subsistence1: 0,
    subsistence2: 0,
    subsistenceExtra: 0,
    indicativeTan: 0.052,
    tempContractWeight: 0,
    minPivaYears: 2,
    policyHighlights: [
      "R/R fino al 40% · Nessuna soglia sussistenza",
      "LTV/LTC max 90% · Specializzata su stranieri e autonomi",
    ],
  },
};

export function normalizeBankSlugKey(slugOrName: string): string {
  const s = slugOrName
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (s.includes("bnl") || s.includes("paribas")) return "bnl";
  if (
    s.includes("che-banca") ||
    s.includes("chebanca") ||
    s.includes("che banca") ||
    s.includes("mediobanca")
  ) {
    return "che-banca";
  }
  if (s.includes("agricole") || s.includes("cariparma") || s === "ca") {
    return "credit-agricole";
  }
  if (s.includes("bper")) return "bper";
  if (s.includes("bpm") || s.includes("banco bpm")) return "bpm";
  if (s.includes("unicredit")) return "unicredit";
  if (s === "ing" || s.startsWith("ing ") || s.includes("ing bank") || s.includes("ing direct")) {
    return "ing";
  }
  if (s.includes("mps") || s.includes("paschi")) return "mps";
  if (s.includes("asti") || s.includes("biver")) return "cr-asti";
  if (s.includes("btl")) return "btl";
  if (s.includes("bcc") || s.includes("credito cooperativo") || s.includes("carate")) {
    return "bcc";
  }
  if (s.includes("valsabbina")) return "valsabbina";
  if (s.includes("bdm") || s.includes("mezzogiorno") || s.includes("mcc")) {
    return "bdm";
  }
  if (s.includes("extrabanca")) return "extrabanca";
  return s.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function isRemovedRepositoryBank(slugOrName: string | null | undefined): boolean {
  if (!slugOrName) return false;
  const s = slugOrName.trim().toLowerCase();
  return s === "intesa" || s.includes("intesa sanpaolo") || s === "isp";
}

/**
 * Calcola lo score di priorità commerciale di una banca combinando i rogiti reali
 * di Euroansa Inzago (se passati da DB) con il baseline storico.
 */
export function resolveBankPopularityScore(
  slugOrName: string,
  liveRogitateWeights?: Record<string, number> | null,
): number {
  const key = normalizeBankSlugKey(slugOrName);
  const live = liveRogitateWeights?.[key] ?? 0;
  const baseline = EUROANSA_BASELINE_ROGITATE_WEIGHTS[key] ?? 0;
  return live * 100 + baseline;
}

/**
 * Restituisce il set degli slug delle N "Banche Principali" (di default le top 6
 * con cui Euroansa Inzago ha rogitato di più tra quelle attive nello studio).
 */
export function getPrimaryBankSlugs(
  banks: Array<{ slug?: string | null; bankName: string }>,
  liveRogitateWeights?: Record<string, number> | null,
  limit = 6,
): Set<string> {
  const ranked = banks
    .filter((b) => !isRemovedRepositoryBank(b.slug || b.bankName))
    .map((b) => {
      const slug = b.slug || normalizeBankSlugKey(b.bankName);
      return {
        slug,
        score: resolveBankPopularityScore(slug, liveRogitateWeights),
      };
    })
    .sort((a, b) => b.score - a.score);

  return new Set(ranked.slice(0, limit).map((r) => r.slug));
}

/**
 * Ricava le regole numeriche di calcolo di una banca unendo:
 * 1) preset calibrato per istituto (se noto),
 * 2) parsing euristico del testo policy (per banche custom),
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

    const rrMatch = corpus.match(
      /\bR\/?R\/?R?\s*(?:MAX|MASSIMO|<=|:)?\s*(\d{2}(?:[.,]\d)?)\s*%/i,
    );
    if (rrMatch?.[1]) {
      const pct = Number.parseFloat(rrMatch[1].replace(",", ".")) / 100;
      if (pct >= 0.2 && pct <= 0.55) {
        base.maxRrSingle = pct;
        base.maxRrCouple = pct;
      }
    }
    const ageMatch = corpus.match(
      /\b(75|76|78|80|82|85)\s*ANNI\s*(?:DI\s*ETA'?\s*)?(?:A\s*)?FINE\s*MUTUO/i,
    );
    if (ageMatch?.[1]) {
      base.maxAgeAtMaturity = Number.parseInt(ageMatch[1], 10);
    }
    if (/PIU'\s*GIOVANE|\+\s*GIOVANE/i.test(corpus)) {
      base.ageReference = "youngest";
    }
    if (
      /\(REDDITO\s*-\s*IMPEGNI\)\s*\*/i.test(corpus) ||
      /RATA\s*\/\s*\(REDD(?:ITO)?\s*-\s*IMP/i.test(corpus) ||
      /TOGLIE\s+GLI\s+IMPEGNI\s+DAL\s+REDDITO/i.test(corpus)
    ) {
      base.formula = "NET_AVAILABLE_RATIO";
    }
    if (/NO\s+SOGLIE\s+SUSSISTENZA/i.test(corpus)) {
      base.subsistence1 = 0;
      base.subsistence2 = 0;
      base.subsistenceExtra = 0;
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
  const normKey = normalizeBankSlugKey(slug);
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
  let maxAllowedLtv = Math.max(rules.maxLtvStandard, rules.maxLtvGuaranteed);

  // Vincoli LTV specifici da scheda policy
  if (normKey === "cr-asti" && !input.isCouple) {
    // CR Asti: Monoreddito max LTV & LTC 70%
    maxAllowedLtv = Math.min(maxAllowedLtv, 70);
  } else if (normKey === "valsabbina" && !input.isCouple) {
    // Valsabbina: CONSAP Bireddito 100% - Monoreddito max 95%
    maxAllowedLtv = Math.min(maxAllowedLtv, 95);
  }

  const emp = String(input.employmentType ?? "");

  if (normKey === "ing" && isHighLtv && emp === "PARTITA_IVA") {
    hasKo = true;
    maxAllowedLtv = 80;
    reasons.push("Prodotto HLTV >80% non ammesso per autonomi (max 80%)");
  } else if (effectiveLtv > maxAllowedLtv + 0.5) {
    hasKo = true;
    reasons.push(
      normKey === "cr-asti" && !input.isCouple
        ? `LTV ${effectiveLtv.toFixed(0)}% oltre limite monoreddito 70%`
        : `LTV ${effectiveLtv.toFixed(0)}% oltre limite max ${maxAllowedLtv}%`,
    );
  } else if (isHighLtv) {
    hasWarning = true;
    reasons.push(
      normKey === "ing" || normKey === "che-banca" || normKey === "bnl"
        ? `LTV ${effectiveLtv.toFixed(0)}% (>80%: prodotto HLTV / Plus dedicato)`
        : `LTV ${effectiveLtv.toFixed(0)}% (>80%: richiede CONSAP / garanzia)`,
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
        `Età richiedente (${refAge}a): max ${rules.maxAgeAtMaturity} anni a fine mutuo`,
      );
    } else if (input.requestedYears && input.requestedYears > maxDurationByAge) {
      hasWarning = true;
      reasons.push(
        `Durata max per età: ${maxDurationByAge} anni (limite ${rules.maxAgeAtMaturity}a)`,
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

  // Nota BTL: tasso fisso max 25 anni (30 anni solo variabile / CONSAP variabile)
  if (normKey === "btl" && effectiveYears > 25 && !isHighLtv) {
    hasWarning = true;
    reasons.push("Tasso fisso max 25 anni (30 anni solo tasso variabile)");
  }

  // Ponderazione contratto determinato / autonomi e regole speciali reddito
  let effectiveIncome = Math.max(0, input.netMonthlyIncome);
  if (emp === "DIPENDENTE_DETERMINATO") {
    if (rules.tempContractWeight <= 0 && !input.isCouple) {
      hasKo = true;
      effectiveIncome = 0;
      reasons.push("Tempo determinato richiede cointestatario a T. Indeterminato");
    } else if (
      rules.tempContractWeight > 0 &&
      rules.tempContractWeight < 1 &&
      !input.isCouple
    ) {
      hasWarning = true;
      effectiveIncome =
        Math.round(effectiveIncome * rules.tempContractWeight * 100) / 100;
      reasons.push(
        `Reddito a termine ponderato al ${Math.round(rules.tempContractWeight * 100)}%`,
      );
    } else if (input.isCouple) {
      hasWarning = true;
      reasons.push("Verifica cointestatario a T. Indeterminato / anzianità min.");
    }
  } else if (emp === "PARTITA_IVA" && rules.minPivaYears >= 3) {
    reasons.push(
      `Autonomi: richiesta P.IVA aperta da almeno ${rules.minPivaYears} anni`,
    );
  }

  // CheBanca: se a metà mutuo si superano i 65 anni, reddito ponderato al 90%
  if (normKey === "che-banca" && ages.length > 0 && effectiveIncome > 0) {
    const oldestAge = Math.max(...ages);
    if (oldestAge + effectiveYears / 2 > 65) {
      effectiveIncome = Math.round(effectiveIncome * 0.9 * 100) / 100;
      reasons.push("Età >65a a metà mutuo: reddito ponderato al 90%");
    }
  }

  // CheBanca 95% Plus: soglia reddito minimo nucleo (€2.000 <=150k, €2.400 >150k)
  if (normKey === "che-banca" && isHighLtv && input.netMonthlyIncome > 0) {
    const minNetRequired =
      input.loanAmount && input.loanAmount > 150000 ? 2400 : 2000;
    if (input.netMonthlyIncome < minNetRequired) {
      hasKo = true;
      reasons.push(
        `Prodotto 95% Plus richiede netto nucleo min. €${minNetRequired}/mese`,
      );
    }
  }

  const obligations = Math.max(0, input.monthlyObligations);
  const subsistenceMinimum = input.isCouple
    ? rules.subsistence2
    : rules.subsistence1;

  // Calcolo R/R applicabile
  let appliedRr = input.isCouple ? rules.maxRrCouple : rules.maxRrSingle;
  if (isHighLtv && rules.maxRrHighLtv) {
    if (normKey === "bnl") {
      // BNL LTC 95%: 35% bireddito, 30% monoreddito (40% solo se regge €2.000 oltre impegni)
      if (input.isCouple) {
        appliedRr = 0.35;
      } else {
        appliedRr = effectiveIncome - obligations >= 2000 ? 0.4 : 0.3;
      }
    } else {
      appliedRr = Math.min(appliedRr, rules.maxRrHighLtv);
    }
  }

  // Flessibilità BCC oltre €3.000/mese
  if (normKey === "bcc" && effectiveIncome >= 3000) {
    appliedRr = Math.max(appliedRr, 0.36);
  }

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

  // Soglia di sussistenza (se > 0; Extrabanca ha subsistenceMinimum = 0)
  const maxInstallmentBySubsistence =
    subsistenceMinimum > 0
      ? Math.round(
          Math.max(0, effectiveIncome - obligations - subsistenceMinimum) * 100,
        ) / 100
      : maxInstallmentByRr;

  const maxInstallment =
    effectiveIncome > 0
      ? subsistenceMinimum > 0
        ? Math.min(maxInstallmentByRr, maxInstallmentBySubsistence)
        : maxInstallmentByRr
      : 0;

  if (effectiveIncome > 0 && maxInstallment <= 0) {
    hasKo = true;
    if (subsistenceMinimum > 0 && maxInstallmentBySubsistence <= 0) {
      reasons.push(
        `Reddito netto sotto soglia sussistenza (€${subsistenceMinimum}/mese)`,
      );
    } else {
      reasons.push("Impegni in corso assorbono la quota R/R disponibile");
    }
  } else if (
    effectiveIncome > 0 &&
    subsistenceMinimum > 0 &&
    maxInstallmentBySubsistence < maxInstallmentByRr
  ) {
    reasons.push(
      `Rata limitata da sussistenza (€${subsistenceMinimum}/mese residui richiesti)`,
    );
  }

  // TAN indicativo (Extrabanca sale a 5,85% oltre LTV 80%)
  const effectiveTan =
    normKey === "extrabanca" && isHighLtv ? 0.0585 : rules.indicativeTan;

  const maxLoanCapacity = calculateMortgageCapacity(
    maxInstallment,
    effectiveYears,
    effectiveTan,
  );

  let estimatedRequestedInstallment: number | null = null;
  if (input.loanAmount && input.loanAmount > 0) {
    estimatedRequestedInstallment = calculateMonthlyInstallment(
      input.loanAmount,
      effectiveYears,
      effectiveTan,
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
      `Finanziabile fino a ~€${maxLoanCapacity.toLocaleString("it-IT")} (${effectiveYears} anni, TAN ${(effectiveTan * 100).toFixed(2)}%)`,
    );
  }

  const appliedPctLabel = Number.isInteger(appliedRr * 100)
    ? `${Math.round(appliedRr * 100)}%`
    : `${(appliedRr * 100).toFixed(1)}%`;

  const formulaLabel =
    rules.formula === "NET_AVAILABLE_RATIO"
      ? `(Netto - Impegni) × ${appliedPctLabel}`
      : `(Rata + Impegni) / Netto ≤ ${appliedPctLabel}`;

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
    indicativeTanPercent: Math.round(effectiveTan * 10000) / 100,
    estimatedRequestedInstallment,
    maxLoanCapacity,
    reasons: reasons.slice(0, 3),
  };
}
