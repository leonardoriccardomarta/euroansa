import type { Document, PreScoringData } from "@/db/schema";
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

export function computePreScoring(
  docs: Pick<Document, "documentType" | "isValid" | "extractedData">[],
): PreScoringData {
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
      (d.documentType === "CUD_730" ||
        d.documentType === "MODELLO_CUD" ||
        d.documentType === "MODELLO_730" ||
        d.documentType === "MODELLO_UNICO" ||
        d.documentType === "MODELLO_UNICO_1" ||
        d.documentType === "MODELLO_UNICO_2") &&
      typeof d.extractedData?.grossIncomeAnnual === "number",
  );

  const cudGross = cudDoc?.extractedData?.grossIncomeAnnual ?? 0;

  const result = calculateDeterministicIncome({
    payslips,
    cudGrossAnnual: cudGross,
  });

  return {
    net_monthly_income: result.netMonthlyIncome,
    estimated_max_installment: result.maxInstallment,
    monthly_obligations: result.monthlyObligations,
    cud_gross_annual_income: result.cudGrossAnnual,
    notes: result.notes,
  };
}

