import type { BankPolicyRow } from "@/db/schema";
import seedData from "@/lib/banks/seed-data.json";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";

export type BankSeed = {
  bankName: string;
  slug: string;
  summary: string;
  sortOrder: number;
  rows: BankPolicyRow[];
  detailText?: string | null;
};

/** Seed completo storico (Euroansa Inzago, inclusi referenti e filiali locali). */
export const BANK_POLICY_SEEDS: BankSeed[] = seedData.map((b) => ({
  bankName: b.bankName,
  slug: b.slug,
  summary: b.summary,
  sortOrder: b.sortOrder,
  rows: b.rows as BankPolicyRow[],
  detailText: b.detailText ?? null,
}));

const LOCAL_LINE_DROP_PATTERNS: RegExp[] = [
  /[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/i,
  /\b0\d{1,3}[\s./-]?\d{5,8}\b/,
  /\b3\d{2}[\s./-]?\d{6,7}\b/,
  /silvano\s+sala|alberto\s+nava|matteo\s+puricelli|claudio\s+testoni/i,
  /bper\s+via\s+rota|bper\s+cermenate/i,
  /andrea\s+di\s+loreti|alessandro\s+crapanzano|marco\s+vieti|area\s+manager\s+(monza|como)|titolare\s+monza/i,
  /zone\s+di\s+competenza:\s*area\s+brianza/i,
  /direzione\s+extrabanca|via\s+pergolesi|marco\s+ridolfi|rajat\s+gupta/i,
  /lorenzo\s+rosica|andrea\s+colombo|rosanna\s+napolitano|bnl\s+seregno|referente\s+crediti\s+urpa|^riferimenti:\s*$/i,
  /vedi\s+mail\s+22\.06\.23/i,
  /romano\s+ortiz|visto\s+commerciale\s+dell/i,
  /filiali\s+di\s+riferi?emento\s+lissone/i,
  /mauceri\s+desiderio|filiale\.bernareggio|filiale\.vimercate|^bernareggio$|^vimercate$/i,
  /stefano\s+fontana|giovanni\s+di\s+filippo|andrea\s+cairoli|paolo\s+marelli|ref\.\s*bcc\s+albate|monza\s+via\s+(rota|san\s+rocco)|^cantu'?$|^carate\s+brianza$/i,
  /ref\.\s*cermenate|roberto\s+legramandi|sara\s+confalonieri/i,
  /finanziamento\s+in\s+svizzera\s+per\s+il\s+saldo\s+prezzo\s+perch[eé]\s+in\s+crif\s+non\s+si\s+vede/i,
];

const INLINE_LOCAL_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\s*-\s*NON\s+SU\s+MONZA/gi, ""],
  [/\s*·\s*MILANO\s*·\s*PIACENZA\s*·\s*COMO/gi, ""],
  [/MONTE DEI PASCHI DI SIENA\s+nuovo\s+nostro/gi, "MONTE DEI PASCHI DI SIENA"],
  [/\s*-\s*su\s+monza\s+possibile\s+fare\s+50%\s+pu\s+e\s+50%\s+annuale/gi, ""],
  [/\s*\(filiale\s+di\s+(monza|chiari)\)/gi, ""],
  [
    /4°\s*APERTURA\s+CONTO\s+CORRENTE\s*-\s*4\s*GG\s+PRIMA\s+CON\s+ORTIZ/gi,
    "4° APERTURA CONTO CORRENTE - 4 GG PRIMA DELL'ATTO",
  ],
  [/\s*-\s*AVETE\s+UN\s+GARANTE\?\s*FATELO\s+VALUTARE\s+A\s+ORTIZ/gi, ""],
  [
    /\s*,\s*SENTIRE\s+ORTIZ\s+X\s+CALCOLO\s+REDDITI\s+DA\s+BUSTA\s+PAGA/gi,
    " (VERIFICARE CALCOLO REDDITI DA BUSTA PAGA)",
  ],
  [/"?DA\s+VALUTARE\s+CON\s+ORTIZ"?\s*/gi, ""],
  [
    /COME\s+DA\s+VISTO\s+COMMERCIALE\s+DI\s+ORTIZ\s*\n\(DA\s+FARE\s+CON\s+PREVENTIVATORE\)/gi,
    "DA FARE CON PREVENTIVATORE",
  ],
  [
    /si\s+può\s+giocare\s+sul\s+computo\s+metrico\s+lavori/gi,
    "si può modulare sul computo metrico lavori",
  ],
];

export function hasEuroansaLocalBankContacts(text: string | null | undefined): boolean {
  if (!text) return false;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (LOCAL_LINE_DROP_PATTERNS.some((re) => re.test(trimmed))) {
      return true;
    }
  }
  return INLINE_LOCAL_REPLACEMENTS.some(([re]) => {
    re.lastIndex = 0;
    return re.test(text);
  });
}

export function sanitizeBankTextForNationalCatalog(
  text: string | null | undefined,
): string {
  return sanitizeBankTextForNationalStudio(text);
}

function sanitizeBankTextForNationalStudio(text: string | null | undefined): string {
  if (!text) return "";
  let working = text;
  for (const [re, replacement] of INLINE_LOCAL_REPLACEMENTS) {
    working = working.replace(re, replacement);
  }
  const keptLines = working
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;
      return !LOCAL_LINE_DROP_PATTERNS.some((re) => re.test(trimmed));
    });

  return keptLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function sanitizeBankSeedForNationalStudio(seed: BankSeed): BankSeed {
  const cleanedRows = seed.rows
    .map((row) => ({
      label: row.label,
      value: sanitizeBankTextForNationalStudio(row.value),
    }))
    .filter((row) => row.value.length > 0);

  const cleanedDetail = seed.detailText
    ? sanitizeBankTextForNationalStudio(seed.detailText) || null
    : null;

  return {
    ...seed,
    summary: sanitizeBankTextForNationalStudio(seed.summary) || seed.summary,
    rows: cleanedRows,
    detailText: cleanedDetail,
  };
}

/** Seed nazionale pulito per tutti gli altri studi (senza referenti/contatti locali Monza-Brianza). */
export const NATIONAL_BANK_POLICY_SEEDS: BankSeed[] = BANK_POLICY_SEEDS.map(
  sanitizeBankSeedForNationalStudio,
);

export function getBankPolicySeedsForStudio(
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
): BankSeed[] {
  return studioId === DEFAULT_EUROANSA_STUDIO_ID
    ? BANK_POLICY_SEEDS
    : NATIONAL_BANK_POLICY_SEEDS;
}
