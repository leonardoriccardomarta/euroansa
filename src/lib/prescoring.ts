import type {
  BankPolicyRow,
  BankScoringRules,
  Document,
  EmploymentType,
  PreScoringData,
} from "@/db/schema";
import { clientSurnameShort } from "@/lib/config/documents";
import {
  evaluateBankPolicyForPractice,
  extractAgeFromFiscalCode,
  isRemovedRepositoryBank,
  resolveBankPopularityScore,
} from "@/lib/banks/policy-rules";
import { NATIONAL_BANK_POLICY_SEEDS } from "@/lib/banks/seed-policies";
import {
  calculateDeterministicIncome,
  type PayslipItem,
} from "@/lib/financial-calculations";

const PAYSLIP_TYPES = new Set([
  "BUSTA_PAGA_1",
  "BUSTA_PAGA_2",
  "BUSTA_PAGA_3",
  "CEDOLINO_PENSIONE",
]);

const CUD_TYPES = new Set([
  "CUD_730",
  "MODELLO_CUD",
  "MODELLO_730",
  "MODELLO_UNICO",
  "MODELLO_UNICO_1",
  "MODELLO_UNICO_2",
]);

export type PreScoringContext = {
  isCouple?: boolean | null;
  clientName?: string | null;
  coApplicantName?: string | null;
  clientFiscalCode?: string | null;
  coApplicantFiscalCode?: string | null;
  employmentType?: EmploymentType | null;
  bankName?: string | null;
  loanAmount?: number | null;
  propertyAmount?: number | null;
  ltvPercent?: number | null;
  bankPopularityWeights?: Record<string, number> | null;
  studioBanks?: Array<{
    slug?: string | null;
    bankName: string;
    summary?: string | null;
    rows?: BankPolicyRow[] | null;
    detailText?: string | null;
    scoringRules?: Partial<BankScoringRules> | null;
  }>;
};

type ScoringDoc = Pick<Document, "documentType" | "isValid" | "extractedData"> & {
  storageSubfolder?: string | null;
};

function belongsToCoApplicant(
  doc: ScoringDoc,
  coSurnameUpper: string,
  coCfUpper: string,
): boolean {
  const docCf = doc.extractedData?.fiscalCode?.trim().toUpperCase();
  if (coCfUpper && docCf && docCf === coCfUpper) return true;
  if (coSurnameUpper) {
    const folder = (doc.storageSubfolder ?? "").trim().toUpperCase();
    if (
      folder === `${coSurnameUpper} DOC` ||
      folder === coSurnameUpper ||
      folder.split(/[\s_-]+/).includes(coSurnameUpper)
    ) {
      return true;
    }
    const docSurname = (doc.extractedData?.lastName ?? "").trim().toUpperCase();
    if (docSurname && docSurname === coSurnameUpper) {
      return true;
    }
  }
  return false;
}

function extractSingleApplicantIncome(docs: ScoringDoc[]) {
  const payslipsDocs = docs.filter(
    (d) => d.isValid && PAYSLIP_TYPES.has(d.documentType) && d.extractedData,
  );
  const payslips: PayslipItem[] = payslipsDocs.map((d) => ({
    netSalary: d.extractedData?.netSalary,
    referenceMonth: d.extractedData?.referenceMonth,
    loanDeductions: d.extractedData?.loanDeductions,
  }));
  const cudDoc = docs.find(
    (d) =>
      d.isValid &&
      CUD_TYPES.has(d.documentType) &&
      typeof d.extractedData?.grossIncomeAnnual === "number",
  );
  const cudGross = cudDoc?.extractedData?.grossIncomeAnnual ?? 0;
  return calculateDeterministicIncome({
    payslips,
    cudGrossAnnual: cudGross,
  });
}

export function computePreScoring(
  docs: ScoringDoc[],
  context?: PreScoringContext,
): PreScoringData {
  const isCouple = Boolean(context?.isCouple);
  const coSurnameUpper = context?.coApplicantName
    ? clientSurnameShort(context.coApplicantName).toUpperCase()
    : "";
  const mainSurnameUpper = context?.clientName
    ? clientSurnameShort(context.clientName).toUpperCase()
    : "";
  const coCfUpper = context?.coApplicantFiscalCode?.trim().toUpperCase() ?? "";

  let netMonthlyIncome = 0;
  let monthlyObligations = 0;
  let maxInstallment = 0;
  let cudGrossAnnual = 0;
  let notes: string[] = [];

  if (isCouple && (coSurnameUpper || coCfUpper) && coSurnameUpper !== mainSurnameUpper) {
    const app1Docs: ScoringDoc[] = [];
    const app2Docs: ScoringDoc[] = [];
    for (const d of docs) {
      if (belongsToCoApplicant(d, coSurnameUpper, coCfUpper)) {
        app2Docs.push(d);
      } else {
        app1Docs.push(d);
      }
    }

    const r1 = extractSingleApplicantIncome(app1Docs);
    const r2 = extractSingleApplicantIncome(app2Docs);

    netMonthlyIncome =
      Math.round((r1.netMonthlyIncome + r2.netMonthlyIncome) * 100) / 100;
    monthlyObligations =
      Math.round((r1.monthlyObligations + r2.monthlyObligations) * 100) / 100;
    cudGrossAnnual =
      Math.round((r1.cudGrossAnnual + r2.cudGrossAnnual) * 100) / 100;
    const netAvailable = Math.max(0, netMonthlyIncome - monthlyObligations);
    maxInstallment = Math.round(netAvailable * 0.35 * 100) / 100;

    const name1 = context?.clientName?.trim() || "Richiedente 1";
    const name2 = context?.coApplicantName?.trim() || "Richiedente 2";

    if (r1.netMonthlyIncome > 0 && r2.netMonthlyIncome > 0) {
      notes.push(
        `Reddito complessivo coppia: €${netMonthlyIncome.toFixed(2)}/mese (${name1}: €${r1.netMonthlyIncome.toFixed(2)} + ${name2}: €${r2.netMonthlyIncome.toFixed(2)}).`,
      );
    } else if (r1.netMonthlyIncome > 0) {
      notes.push(
        `Reddito rilevato per ${name1}: €${r1.netMonthlyIncome.toFixed(2)}/mese. Documenti reddituali di ${name2} non ancora acquisiti.`,
      );
    } else if (r2.netMonthlyIncome > 0) {
      notes.push(
        `Reddito rilevato per ${name2}: €${r2.netMonthlyIncome.toFixed(2)}/mese. Documenti reddituali di ${name1} non ancora acquisiti.`,
      );
    } else {
      notes.push(
        "Nessuna busta paga né CU disponibile: carica i documenti reddituali dei richiedenti per il calcolo automatico.",
      );
    }
    if (monthlyObligations > 0) {
      notes.push(
        `Impegni / trattenute mensili complessive rilevate: €${monthlyObligations.toFixed(2)}/mese.`,
      );
    }
  } else {
    const single = extractSingleApplicantIncome(docs);
    netMonthlyIncome = single.netMonthlyIncome;
    monthlyObligations = single.monthlyObligations;
    maxInstallment = single.maxInstallment;
    cudGrossAnnual = single.cudGrossAnnual;
    notes = [...single.notes];
  }

  // Estrazione età anagrafica dai Codici Fiscali
  const cfSet = new Set<string>();
  if (context?.clientFiscalCode) cfSet.add(context.clientFiscalCode.trim().toUpperCase());
  if (isCouple && context?.coApplicantFiscalCode) {
    cfSet.add(context.coApplicantFiscalCode.trim().toUpperCase());
  }
  for (const d of docs) {
    const cf = d.extractedData?.fiscalCode?.trim().toUpperCase();
    if (cf && cf.length === 16 && cfSet.size < (isCouple ? 2 : 1)) {
      cfSet.add(cf);
    }
  }
  const applicantAges = [...cfSet]
    .map((cf) => extractAgeFromFiscalCode(cf))
    .filter((age): age is number => age !== null);

  // Valutazione su tutte le banche attive dello studio (escluse banche rimosse dalla repository)
  const rawBanks =
    context?.studioBanks && context.studioBanks.length > 0
      ? context.studioBanks
      : NATIONAL_BANK_POLICY_SEEDS;
  const activeBanks = rawBanks.filter(
    (b) => !isRemovedRepositoryBank(b.slug || b.bankName),
  );

  const evalInput = {
    netMonthlyIncome,
    monthlyObligations,
    isCouple,
    employmentType: context?.employmentType ?? null,
    applicantAges,
    loanAmount: context?.loanAmount ?? null,
    propertyAmount: context?.propertyAmount ?? null,
    ltvPercent: context?.ltvPercent ?? null,
  };

  const popWeights = context?.bankPopularityWeights ?? null;

  const bankEvaluations = activeBanks
    .map((b) => evaluateBankPolicyForPractice(b, evalInput))
    .sort((a, b) => {
      const rank = { ok: 0, warning: 1, ko: 2 };
      if (rank[a.status] !== rank[b.status]) {
        return rank[a.status] - rank[b.status];
      }
      const popDiff =
        resolveBankPopularityScore(b.slug || b.bankName, popWeights) -
        resolveBankPopularityScore(a.slug || a.bankName, popWeights);
      if (popDiff !== 0) return popDiff;
      return b.maxInstallment - a.maxInstallment;
    });

  let selectedBankName: string | null = null;
  let selectedBankRrPercent: number | null = null;
  let subsistenceMinimum: number | null = null;

  const targetBankRaw = context?.bankName?.trim().toLowerCase();
  if (targetBankRaw) {
    const matched = bankEvaluations.find(
      (b) =>
        b.bankName.toLowerCase() === targetBankRaw ||
        b.slug.toLowerCase() === targetBankRaw ||
        targetBankRaw.includes(b.bankName.toLowerCase()) ||
        b.bankName.toLowerCase().includes(targetBankRaw),
    );
    if (matched) {
      maxInstallment = matched.maxInstallment;
      selectedBankName = matched.bankName;
      selectedBankRrPercent = matched.appliedRrPercent;
      subsistenceMinimum = matched.subsistenceMinimum;

      // Rimuovi la riga generica 35% se presente e sostituisci con la policy reale dell'istituto scelto
      notes = notes.filter((n) => !/Rata Max sostenibile \(35%\)/i.test(n));
      notes.push(
        `Policy ${matched.bankName} applicata (${matched.formulaLabel}, sussistenza min. €${matched.subsistenceMinimum}/mese, max ${matched.maxAgeAtMaturity} anni a fine mutuo) → Rata max sostenibile: €${matched.maxInstallment.toFixed(2)}/mese.`,
      );
    }
  }

  return {
    net_monthly_income: netMonthlyIncome,
    estimated_max_installment: maxInstallment,
    monthly_obligations: monthlyObligations,
    cud_gross_annual_income: cudGrossAnnual,
    selected_bank_name: selectedBankName,
    selected_bank_rr_percent: selectedBankRrPercent,
    subsistence_minimum: subsistenceMinimum,
    applicant_ages: applicantAges,
    bank_evaluations: bankEvaluations,
    notes,
  };
}
