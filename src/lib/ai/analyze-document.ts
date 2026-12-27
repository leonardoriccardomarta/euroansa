import { GoogleGenAI, Type } from "@google/genai";
import type { DocumentType, ExtractedDocumentData } from "@/db/schema";
import { FILE_NAME_PREFIX } from "@/lib/config/documents";
import {
  isExpiryBeforeToday,
  sanitizeAiValidationIssues,
} from "@/lib/ai/date-sanity";

export type AnalyzeDocumentResult = {
  documentType: DocumentType;
  isValid: boolean;
  extractedData: ExtractedDocumentData;
  validationIssues: string[];
  standardizedFileName: string;
};

const DOCUMENT_TYPES: DocumentType[] = [
  "CARTA_IDENTITA",
  "TESSERA_SANITARIA",
  "PERMESSO_SOGGIORNO",
  "PASSAPORTO",
  "CERTIFICATO_RESIDENZA",
  "STATO_FAMIGLIA",
  "CERTIFICATO_STATO_LIBERO",
  "ATTO_MATRIMONIO",
  "CERTIFICATO_VEDOVANZA",
  "OMOLOGA_SEPARAZIONE",
  "SENTENZA_DIVORZIO",
  "BUSTA_PAGA_1",
  "BUSTA_PAGA_2",
  "BUSTA_PAGA_3",
  "MODELLO_CUD",
  "MODELLO_730",
  "CUD_730",
  "CONTRATTO_LAVORO",
  "ESTRATTO_CONTRIBUTIVO_INPS",
  "ISEE",
  "MODELLO_UNICO",
  "MODELLO_UNICO_1",
  "MODELLO_UNICO_2",
  "VISURA_CAMERALE",
  "CERTIFICATO_PIVA",
  "BILANCINO",
  "FATTURE_EMESSE",
  "NUMERO_TELEFONO_COMMERCIALISTA",
  "F24",
  "CEDOLINO_PENSIONE",
  "MODELLO_OBIS_M",
  "ESTRATTO_CONTO",
  "LISTA_MOVIMENTI_3_MESI",
  "CONTRATTO_AFFITTO",
  "PRELIMINARE_COMPRAVENDITA",
  "ATTO_IMMOBILE",
  "SCHEDE_CATASTALI",
  "POLIZZE_RISPARMIO",
  "CONTRATTI_FINANZIAMENTO",
  "QUIETANZA_RATA_MUTUO",
  "APE",
  "SCONOSCIUTO",
];

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    documentType: {
      type: Type.STRING,
      enum: DOCUMENT_TYPES,
    },
    isValid: { type: Type.BOOLEAN },
    extractedData: {
      type: Type.OBJECT,
      properties: {
        firstName: { type: Type.STRING, nullable: true },
        lastName: { type: Type.STRING, nullable: true },
        fiscalCode: { type: Type.STRING, nullable: true },
        expiryDate: { type: Type.STRING, nullable: true },
        referenceMonth: { type: Type.STRING, nullable: true },
        netSalary: { type: Type.NUMBER, nullable: true },
        loanDeductions: { type: Type.NUMBER, nullable: true },
        grossIncomeAnnual: { type: Type.NUMBER, nullable: true },
        bankName: { type: Type.STRING, nullable: true },
        propertyDetail: { type: Type.STRING, nullable: true },
        euroansaDocType: { type: Type.STRING, nullable: true },
        bancaDocType: { type: Type.STRING, nullable: true },
        alsoCovers: {
          type: Type.ARRAY,
          nullable: true,
          items: { type: Type.STRING, enum: DOCUMENT_TYPES },
        },
      },
    },
    validationIssues: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["documentType", "isValid", "extractedData", "validationIssues"],
};

export function sanitizeNamePart(value: string | null | undefined): string {
  if (!value) return "NA";
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 40) || "NA"
  );
}

const ITALIAN_MONTH_NAMES: Record<number, string> = {
  1: "Gennaio",
  2: "Febbraio",
  3: "Marzo",
  4: "Aprile",
  5: "Maggio",
  6: "Giugno",
  7: "Luglio",
  8: "Agosto",
  9: "Settembre",
  10: "Ottobre",
  11: "Novembre",
  12: "Dicembre",
};

const WORD_MONTH_MAP: Array<[RegExp, number]> = [
  [/\b(?:gennaio|january|gen|jan)\b/i, 1],
  [/\b(?:febbraio|february|feb)\b/i, 2],
  [/\b(?:marzo|march|mar)\b/i, 3],
  [/\b(?:aprile|april|apr)\b/i, 4],
  [/\b(?:maggio|may|mag)\b/i, 5],
  [/\b(?:giugno|june|giu|jun)\b/i, 6],
  [/\b(?:luglio|july|lug|jul)\b/i, 7],
  [/\b(?:agosto|august|ago|aug)\b/i, 8],
  [/\b(?:settembre|september|sett|set|sep)\b/i, 9],
  [/\b(?:ottobre|october|ott|oct)\b/i, 10],
  [/\b(?:novembre|november|nov)\b/i, 11],
  [/\b(?:dicembre|december|dic|dec)\b/i, 12],
];

/**
 * Converte qualsiasi riferimento mese/periodo (es. "10/2026", "2026-10", "10", "ott 26", "Q4 2026")
 * usando SEMPRE il nome del mese in italiano per esteso (es. "Ottobre_2026", "Ottobre", "Ottobre_Dicembre_2026").
 */
export function formatItalianMonthPeriod(
  rawValue: string | null | undefined,
  fallbackFileName?: string,
): string {
  const source = (rawValue?.trim() || "").replace(/\./g, " ");
  const candidate = source || (fallbackFileName ? fallbackFileName.replace(/\.[^/.]+$/, "") : "");
  if (!candidate) return "";

  const normalized = candidate
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  if (!normalized || normalized.toUpperCase() === "NA") return "";

  // Tredicesima / Quattordicesima
  const year4Match = normalized.match(/\b(20\d{2})\b/);
  const explicitYear = year4Match?.[1] ?? "";
  if (/\b(?:13\s*[aª°]?|13esima|tredicesima)\b/i.test(normalized)) {
    return explicitYear ? `Tredicesima_${explicitYear}` : "Tredicesima";
  }
  if (/\b(?:14\s*[aª°]?|14esima|quattordicesima)\b/i.test(normalized)) {
    return explicitYear ? `Quattordicesima_${explicitYear}` : "Quattordicesima";
  }

  // Trimestri (Q1..Q4 / 1° trimestre..4° trimestre)
  const qMatch = normalized.match(/\b(?:Q([1-4])|([1-4])[°º]?\s*trim(?:estre)?)\b/i);
  if (qMatch) {
    const q = Number(qMatch[1] || qMatch[2]);
    const quarterRanges: Record<number, string> = {
      1: "Gennaio_Marzo",
      2: "Aprile_Giugno",
      3: "Luglio_Settembre",
      4: "Ottobre_Dicembre",
    };
    const qLabel = quarterRanges[q] ?? "";
    if (qLabel) return explicitYear ? `${qLabel}_${explicitYear}` : qLabel;
  }

  // Mesi scritti a parola (singolo o intervallo es. "ott - dic 2026")
  const matchedWordMonths: Array<{ idx: number; month: number }> = [];
  for (const [re, mNum] of WORD_MONTH_MAP) {
    const m = re.exec(normalized);
    if (m) {
      matchedWordMonths.push({ idx: m.index, month: mNum });
    }
  }
  if (matchedWordMonths.length > 0) {
    matchedWordMonths.sort((a, b) => a.idx - b.idx);
    const uniqueMonths = [...new Set(matchedWordMonths.map((x) => ITALIAN_MONTH_NAMES[x.month]!))];
    const shortYearMatch = !explicitYear ? normalized.match(/\b(2[0-9]|3[0-5])\b/) : null;
    const yr = explicitYear || (shortYearMatch && source ? `20${shortYearMatch[1]}` : "");
    return [...uniqueMonths.slice(0, 2), ...(yr ? [yr] : [])].join("_");
  }

  // Se stiamo usando solo il nome file originale come fallback, accetta solo pattern espliciti MM/YYYY o YYYY-MM
  if (!source) {
    const fnMy = normalized.match(/(?:^|[_\s-])(0[1-9]|1[0-2])[_\s/-](20\d{2})(?:$|[_\s-])/);
    if (fnMy) {
      return `${ITALIAN_MONTH_NAMES[Number(fnMy[1])]}_${fnMy[2]}`;
    }
    const fnYm = normalized.match(/(?:^|[_\s-])(20\d{2})[_\s/-](0[1-9]|1[0-2])(?:$|[_\s-])/);
    if (fnYm) {
      return `${ITALIAN_MONTH_NAMES[Number(fnYm[2])]}_${fnYm[1]}`;
    }
    return "";
  }

  // Intervallo numerico: es. "10-12/2026" o "10/2026 - 12/2026"
  const rangeNum = normalized.match(
    /\b(0?[1-9]|1[0-2])\s*(?:\/\s*20\d{2})?\s*[-–/]\s*(0?[1-9]|1[0-2])\s*[/_-\s]*(20\d{2})\b/,
  );
  if (rangeNum) {
    const m1 = ITALIAN_MONTH_NAMES[Number(rangeNum[1])];
    const m2 = ITALIAN_MONTH_NAMES[Number(rangeNum[2])];
    const yr = rangeNum[3];
    if (m1 && m2 && m1 !== m2) return `${m1}_${m2}_${yr}`;
  }

  // Data completa GG/MM/AAAA
  const dmy = normalized.match(/^(0?[1-9]|[12]\d|3[01])[/_-\s](0?[1-9]|1[0-2])[/_-\s](20\d{2})$/);
  if (dmy) {
    return `${ITALIAN_MONTH_NAMES[Number(dmy[2])]}_${dmy[3]}`;
  }
  // Data ISO AAAA-MM-GG
  const ymd = normalized.match(/^(20\d{2})[/_-\s](0?[1-9]|1[0-2])[/_-\s](0?[1-9]|[12]\d|3[01])$/);
  if (ymd) {
    return `${ITALIAN_MONTH_NAMES[Number(ymd[2])]}_${ymd[1]}`;
  }
  // MM/AAAA o MM_AAAA o MM AAAA o MMAAAA
  const my = normalized.match(/^(0?[1-9]|1[0-2])[/_-\s]*(20\d{2})$/);
  if (my) {
    return `${ITALIAN_MONTH_NAMES[Number(my[1])]}_${my[2]}`;
  }
  // AAAA/MM o AAAA-MM o AAAAMM
  const ym = normalized.match(/^(20\d{2})[/_-\s]*(0?[1-9]|1[0-2])$/);
  if (ym) {
    return `${ITALIAN_MONTH_NAMES[Number(ym[2])]}_${ym[1]}`;
  }
  // MM/AA (es. 10/26)
  const myShort = normalized.match(/^(0?[1-9]|1[0-2])[/_-\s](2\d|3[0-5])$/);
  if (myShort) {
    return `${ITALIAN_MONTH_NAMES[Number(myShort[1])]}_20${myShort[2]}`;
  }
  // Solo numero mese "10" o "08"
  const onlyMonth = normalized.match(/^(0?[1-9]|1[0-2])$/);
  if (onlyMonth) {
    return ITALIAN_MONTH_NAMES[Number(onlyMonth[1])] ?? "";
  }
  // Solo anno "2026"
  if (/^20\d{2}$/.test(normalized)) {
    return normalized;
  }

  return sanitizeNamePart(normalized.replace(/[\/\s-]+/g, ""));
}

/** Standard naming per i documenti della pratica */
export function buildStandardizedFileName(
  documentType: DocumentType,
  extracted: Partial<ExtractedDocumentData>,
  originalFileName: string,
  clientSurnameHint?: string,
  targetFolder?: string,
  studioOptions?: {
    isDefaultEuroansa?: boolean;
    officeFolderName?: string | null;
  },
): string {
  const ext = originalFileName.includes(".")
    ? originalFileName.slice(originalFileName.lastIndexOf("."))
    : ".pdf";
  const safeExt = ext.toLowerCase() === ".pdf" ? ".pdf" : ext;

  // Strict Applicant Prefix Locking:
  // If clientSurnameHint is provided, ALWAYS use it as the leading prefix.
  // Never let notary/seller/appraiser/bank overwrite the client surname.
  const lockedSurname = clientSurnameHint
    ? sanitizeNamePart(clientSurnameHint).toUpperCase()
    : "";
  const extractedSurname = sanitizeNamePart(
    extracted.lastName || extracted.firstName || "",
  ).toUpperCase();
  const surname = lockedSurname || extractedSurname || "DOC";
  const origLower = originalFileName.toLowerCase();
  const folderUpper = (targetFolder ?? "").trim().toUpperCase();
  const officeUpper = (studioOptions?.officeFolderName ?? "")
    .trim()
    .toUpperCase();

  const isEuroansaStudio =
    studioOptions?.isDefaultEuroansa === true ||
    folderUpper === "EUROANSA" ||
    officeUpper === "EUROANSA";

  const isClientOrNonOfficeFolder =
    !folderUpper ||
    folderUpper.endsWith(" DOC") ||
    folderUpper === "DOC" ||
    folderUpper === "BANCA" ||
    folderUpper === "IMMOBILE";

  const rawOfficeSource = !isClientOrNonOfficeFolder
    ? targetFolder ?? ""
    : studioOptions?.officeFolderName ?? "Studio";

  const customOfficeToken = !isEuroansaStudio
    ? sanitizeNamePart(
        rawOfficeSource.replace(/\bmoduli\b/gi, "").trim() || "Studio",
      )
    : "Euroansa";

  const compliancePrefix = isEuroansaStudio
    ? "Euroansa"
    : customOfficeToken && customOfficeToken !== "NA"
      ? customOfficeToken
      : "Studio";

  // 1. Cartella Moduli Studio / EUROANSA (Signed Compliance Forms - OUTSIDE Requirements Checklist)
  if (extracted.euroansaDocType) {
    const cleanDocKind = isEuroansaStudio
      ? extracted.euroansaDocType
      : extracted.euroansaDocType.replace(/Euroansa/gi, "Studio");
    return `${surname}_${compliancePrefix}_${cleanDocKind}${safeExt}`;
  }
  if (/youdomus|antiriciclaggio.*lar|lar.*antiriciclaggio|adeguata.*verifica.*youdomus/i.test(origLower)) {
    return `${surname}_${compliancePrefix}_Youdomus_Adeguata_Verifica${safeExt}`;
  }
  if (/relazione.*mutuo|dati.*pratica.*mutuo|relazione.*tipo/i.test(origLower)) {
    return `${surname}_${compliancePrefix}_Relazione_Mutuo${safeExt}`;
  }
  if (/priv.*rev|allegato.*1.*privacy|informativa.*privacy.*euroansa/i.test(origLower)) {
    return `${surname}_${compliancePrefix}_Allegato_1_Privacy${safeExt}`;
  }
  if (/cmcc.*rev|contratto.*mediazione|consulenza.*mediazione/i.test(origLower)) {
    return `${surname}_${compliancePrefix}_Contratto_Mediazione_CMCC${safeExt}`;
  }
  if (/avc.*r|adeguata.*verifica.*clientela|art\.?\s*22.*231/i.test(origLower)) {
    return `${surname}_${compliancePrefix}_Adeguata_Verifica_AVC${safeExt}`;
  }
  if (/afi-tr|trasparenza.*banca.*d'?italia|attestazione.*trasparenza/i.test(origLower)) {
    return `${surname}_${compliancePrefix}_Attestazione_Trasparenza_AFI-TR${safeExt}`;
  }
  if (/valutazione.*rischio.*riciclaggio|scheda.*rischio.*antiriciclaggio/i.test(origLower)) {
    return `${surname}_${compliancePrefix}_Scheda_Rischio_Antiriciclaggio${safeExt}`;
  }
  if (
    folderUpper === "EUROANSA" ||
    folderUpper === "UFFICIO" ||
    folderUpper === "MODULI STUDIO" ||
    folderUpper.includes("MODULI") ||
    (officeUpper && folderUpper === officeUpper)
  ) {
    const cleanPart = sanitizeNamePart(originalFileName.replace(/\.[^/.]+$/, "")).toUpperCase();
    return `${surname}_${compliancePrefix}_${cleanPart || "Modulo"}${safeExt}`;
  }

  // 2. BANCA Folder (Signed Bank Forms - OUTSIDE Checklist)
  if (extracted.bancaDocType) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    return `${surname}_${bank}_${extracted.bancaDocType}${safeExt}`;
  }
  if (/ddm|delega.*di.*pagamento|disposizione.*pagamento/i.test(origLower)) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    return `${surname}_${bank}_DDM${safeExt}`;
  }
  if (/pies/i.test(origLower)) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    return `${surname}_${bank}_PIES${safeExt}`;
  }
  if (/richiesta.*mutuo.*firmata|modulo.*richiesta.*mutuo|domanda.*mutuo/i.test(origLower)) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    return `${surname}_${bank}_Richiesta_Mutuo_Firmata${safeExt}`;
  }
  if (/delibera/i.test(origLower)) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    return `${surname}_${bank}_Delibera_Mutuo${safeExt}`;
  }
  if (/voucher|fattibilit/i.test(origLower)) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    return `${surname}_${bank}_Voucher_Mutuo${safeExt}`;
  }
  if (/privacy.*banc|consenso.*banc/i.test(origLower)) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    return `${surname}_${bank}_Privacy_Banca${safeExt}`;
  }
  if (/polizza.*banc|cpi.*banc|assicurazione.*banc|incendio.*scoppio/i.test(origLower)) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    return `${surname}_${bank}_Polizza_Banca${safeExt}`;
  }
  if (/relazione.*notarile.*preliminare|\brnp\b/i.test(origLower)) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    return `${surname}_${bank}_Relazione_Notarile_RNP${safeExt}`;
  }
  if (/bozza.*contratto|minuta.*notar/i.test(origLower)) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    return `${surname}_${bank}_Bozza_Contratto_Mutuo${safeExt}`;
  }
  if (/conteggio.*estinzione/i.test(origLower)) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    return `${surname}_${bank}_Conteggio_Estinzione${safeExt}`;
  }
  if (folderUpper === "BANCA" || folderUpper.includes("BANCA")) {
    const bank = sanitizeNamePart(extracted.bankName || "BANCA").toUpperCase();
    const cleanPart = sanitizeNamePart(originalFileName.replace(/\.[^/.]+$/, "")).toUpperCase();
    return `${surname}_${bank}_${cleanPart || "Documento"}${safeExt}`;
  }

  // 3. IMMOBILE Folder
  if (documentType === "APE" || /attestato.*prestazione.*energetica|\bape\b/i.test(origLower)) {
    return `${surname}_APE${safeExt}`;
  }
  if (documentType === "SCHEDE_CATASTALI") {
    const detail = extracted.propertyDetail
      ? `_${sanitizeNamePart(extracted.propertyDetail).toUpperCase()}`
      : "";
    if (/planimetr/i.test(origLower)) {
      return `${surname}_Planimetria${detail}${safeExt}`;
    }
    return `${surname}_Visura_Catastale${detail}${safeExt}`;
  }
  if (documentType === "ATTO_IMMOBILE" || /atto.*notar|atto.*provenienza|rogito|compravendita/i.test(origLower)) {
    return `${surname}_Atto_Provenienza${safeExt}`;
  }
  if (documentType === "PRELIMINARE_COMPRAVENDITA" || /preliminare.*compravendita|compromesso/i.test(origLower)) {
    return `${surname}_Preliminare_Compravendita${safeExt}`;
  }
  if (/perizia/i.test(origLower)) {
    return `${surname}_Perizia_Immobile${safeExt}`;
  }

  // 4. CLIENT Folder: Base & Anagrafica
  if (documentType === "CARTA_IDENTITA") return `${surname}_CartaIdentita${safeExt}`;
  if (documentType === "TESSERA_SANITARIA") return `${surname}_TesseraSanitaria${safeExt}`;
  if (documentType === "PASSAPORTO") return `${surname}_Passaporto${safeExt}`;
  if (documentType === "PERMESSO_SOGGIORNO") return `${surname}_PermessoSoggiorno${safeExt}`;
  if (documentType === "ATTO_MATRIMONIO") return `${surname}_Certificato_Matrimonio${safeExt}`;
  if (documentType === "CERTIFICATO_RESIDENZA") return `${surname}_Certificato_Residenza${safeExt}`;
  if (documentType === "STATO_FAMIGLIA") return `${surname}_Stato_Famiglia${safeExt}`;
  if (documentType === "CERTIFICATO_STATO_LIBERO") return `${surname}_Certificato_Stato_Libero${safeExt}`;
  if (documentType === "CERTIFICATO_VEDOVANZA") return `${surname}_Certificato_Vedovanza${safeExt}`;
  if (documentType === "OMOLOGA_SEPARAZIONE") return `${surname}_Omologa_Separazione${safeExt}`;
  if (documentType === "SENTENZA_DIVORZIO") return `${surname}_Sentenza_Divorzio${safeExt}`;

  // Busta Paga: [COGNOME]_BustaPaga_[MeseEsteso_Anno].pdf (es. ROSSI_BustaPaga_Ottobre_2026.pdf)
  if (
    documentType === "BUSTA_PAGA_1" ||
    documentType === "BUSTA_PAGA_2" ||
    documentType === "BUSTA_PAGA_3"
  ) {
    const cleanMonth = formatItalianMonthPeriod(
      extracted.referenceMonth,
      originalFileName,
    );
    const monthSuffix = cleanMonth ? `_${cleanMonth}` : "";
    return `${surname}_BustaPaga${monthSuffix}${safeExt}`;
  }

  // Certificazione Unica / 730 / Modello Unico
  if (documentType === "MODELLO_CUD" || documentType === "CUD_730") {
    const yr = extracted.referenceMonth?.match(/\b(20\d{2})\b/)?.[1];
    return `${surname}_Modello_CU${yr ? `_${yr}` : ""}${safeExt}`;
  }
  if (documentType === "MODELLO_730") {
    const yr = extracted.referenceMonth?.match(/\b(20\d{2})\b/)?.[1];
    return `${surname}_Modello_730${yr ? `_${yr}` : ""}${safeExt}`;
  }
  if (
    documentType === "MODELLO_UNICO" ||
    documentType === "MODELLO_UNICO_1" ||
    documentType === "MODELLO_UNICO_2"
  ) {
    const yr = extracted.referenceMonth?.match(/\b(20\d{2})\b/)?.[1];
    return `${surname}_Modello_Unico${yr ? `_${yr}` : ""}${safeExt}`;
  }

  // LISTA MOVIMENTI: [COGNOME]_ListaMovimenti_[Banca]_[MeseEsteso_Anno].pdf
  if (documentType === "LISTA_MOVIMENTI_3_MESI") {
    const bank =
      extracted.bankName && extracted.bankName !== "NA"
        ? sanitizeNamePart(extracted.bankName)
        : "";
    const cleanPeriod = formatItalianMonthPeriod(
      extracted.referenceMonth,
      originalFileName,
    );

    if (bank && cleanPeriod) {
      return `${surname}_ListaMovimenti_${bank}_${cleanPeriod}${safeExt}`;
    } else if (bank) {
      return `${surname}_ListaMovimenti_${bank}${safeExt}`;
    } else if (cleanPeriod) {
      return `${surname}_ListaMovimenti_${cleanPeriod}${safeExt}`;
    }
    return `${surname}_ListaMovimenti${safeExt}`;
  }

  // ESTRATTO CONTO: [COGNOME]_EC_[Banca]_[MeseEsteso_Anno].pdf
  if (documentType === "ESTRATTO_CONTO") {
    const bank =
      extracted.bankName && extracted.bankName !== "NA"
        ? sanitizeNamePart(extracted.bankName)
        : "";
    const cleanPeriod = formatItalianMonthPeriod(
      extracted.referenceMonth,
      originalFileName,
    );

    if (bank && cleanPeriod) {
      return `${surname}_EC_${bank}_${cleanPeriod}${safeExt}`;
    } else if (bank) {
      return `${surname}_EC_${bank}${safeExt}`;
    } else if (cleanPeriod) {
      return `${surname}_EC_${cleanPeriod}${safeExt}`;
    }
    return `${surname}_EC${safeExt}`;
  }

  // Altri tipi standard (con eventuale mese esteso su cedolini pensione, F24, quietanze)
  if (documentType === "CONTRATTO_LAVORO") return `${surname}_Contratto_Lavoro${safeExt}`;
  if (documentType === "ESTRATTO_CONTRIBUTIVO_INPS") return `${surname}_Estratto_INPS${safeExt}`;
  if (documentType === "ISEE") return `${surname}_ISEE${safeExt}`;
  if (documentType === "VISURA_CAMERALE") return `${surname}_Visura_Camerale${safeExt}`;
  if (documentType === "CERTIFICATO_PIVA") return `${surname}_Certificato_PIVA${safeExt}`;
  if (documentType === "BILANCINO") return `${surname}_Bilancino${safeExt}`;
  if (documentType === "FATTURE_EMESSE") return `${surname}_Fatture_Emesse${safeExt}`;
  if (documentType === "F24") {
    const period = formatItalianMonthPeriod(extracted.referenceMonth, originalFileName);
    return `${surname}_F24${period ? `_${period}` : ""}${safeExt}`;
  }
  if (documentType === "CEDOLINO_PENSIONE") {
    const period = formatItalianMonthPeriod(extracted.referenceMonth, originalFileName);
    return `${surname}_Cedolino_Pensione${period ? `_${period}` : ""}${safeExt}`;
  }
  if (documentType === "MODELLO_OBIS_M") return `${surname}_Modello_OBIS${safeExt}`;
  if (documentType === "CONTRATTO_AFFITTO") return `${surname}_Contratto_Affitto${safeExt}`;
  if (documentType === "POLIZZE_RISPARMIO") return `${surname}_Polizze${safeExt}`;
  if (documentType === "CONTRATTI_FINANZIAMENTO") return `${surname}_Contratti_Finanziamento${safeExt}`;
  if (documentType === "QUIETANZA_RATA_MUTUO") {
    const period = formatItalianMonthPeriod(extracted.referenceMonth, originalFileName);
    return `${surname}_Quietanza_Rata_Mutuo${period ? `_${period}` : ""}${safeExt}`;
  }
  if (documentType === "NUMERO_TELEFONO_COMMERCIALISTA") return `${surname}_Telefono_Commercialista${safeExt}`;

  if (documentType === "SCONOSCIUTO") {
    const rawClean = sanitizeNamePart(
      originalFileName.replace(/\.[^/.]+$/, "").replace(/^[_\s-]+|[_\s-]+$/g, ""),
    );
    if (rawClean && rawClean !== "DOC" && rawClean !== surname) {
      return `${surname}_${rawClean}${safeExt}`;
    }
    return `${surname}_Documento${safeExt}`;
  }

  const prefix = FILE_NAME_PREFIX[documentType] ?? "Doc";
  return `${surname}_${sanitizeNamePart(prefix)}${safeExt}`;
}

function resolveModels(): string[] {
  const preferred = process.env.GEMINI_MODEL?.trim();
  // Solo modelli Gemini 3 stable (2.0 è shut down; 2.5 limitato ai legacy users)
  const fallbacks = [
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
  ];
  const list = preferred ? [preferred, ...fallbacks] : fallbacks;
  return [...new Set(list)];
}

function isDailyQuotaError(msg: string): boolean {
  return (
    msg.includes("PerDay") ||
    msg.includes("RequestsPerDay") ||
    (msg.includes("quotaValue\":\"20\"") && msg.includes("PerDay"))
  );
}

function isRetryableTransient(msg: string): boolean {
  return (
    msg.includes('"code":503') ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    (msg.includes('"code":429') && !isDailyQuotaError(msg))
  );
}

export async function analyzeDocument(params: {
  buffer: Buffer;
  mimeType: string;
  originalFileName: string;
  clientSurname?: string;
}): Promise<AnalyzeDocumentResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY non configurata");
  }

  const ai = new GoogleGenAI({ apiKey });
  const base64 = params.buffer.toString("base64");

  const todayRome = new Intl.DateTimeFormat("it-IT", {
    timeZone: "Europe/Rome",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date());
  const todayIso = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const prompt = `Sei un esperto di istruttoria mutui in Italia (mediatore creditizio).
Analizza il CONTENUTO reale di questo PDF/immagine (non fidarti solo del nome file).

DATA DI OGGI (Europe/Rome): ${todayRome} (ISO ${todayIso}).
Usa SOLO questa data per scadenze / "futuro". Esempio: ottobre 2026 → giugno 2026 è PASSATO. Non inventare un'altra data odierna.

DATE ITALIANE (obbligatorio):
- Formato documenti IT: GG/MM/AAAA (giorno/mese/anno). Esempio: 06/10/2026 = 6 ottobre 2026, NON giugno 2010 né 2024.
- Leggi TUTTE e QUATTRO le cifre dell'anno. Se vedi "2026" non scrivere mai 2024/2025 per errore OCR.
- expiryDate in extractedData: stringa GG/MM/AAAA come sul documento, senza reinterpretazioni.
- Un titolo/permesso è scaduto SOLO se expiryDate < DATA DI OGGI. Se scadenza ≥ oggi → non dire "scaduto".

documentType = tipo PRINCIPALE checklist (uno solo). alsoCovers = altri tipi nello STESSO file.

Classificazione (contenuto reale, stile checklist Filippo / mediatore):
- ANPR / stato di famiglia / certificato contestuale / residenza → STATO_FAMIGLIA (+ CERTIFICATO_RESIDENZA in alsoCovers se c'è). Mai busta paga. "Cumulativo" ≠ busta.
- 3 buste stesso PDF → BUSTA_PAGA_1 + alsoCovers BUSTA_PAGA_2/3.
- CI + tessera sanitaria → CARTA_IDENTITA + alsoCovers TESSERA_SANITARIA.
- CI + permesso → CARTA_IDENTITA + alsoCovers PERMESSO_SOGGIORNO.
- Solo permesso di soggiorno / titolo di soggiorno (anche foto WhatsApp) → PERMESSO_SOGGIORNO (mai SCONOSCIUTO se leggibile).
- CUD / CU → MODELLO_CUD; 730 → MODELLO_730; Unico → MODELLO_UNICO_1/_2.
- Estratto conto → ESTRATTO_CONTO; lista movimenti → LISTA_MOVIMENTI_3_MESI. Estrai bankName (es. Unicredit, Intesa, BPER, Poste, CreditAgricole, BPM) e referenceMonth con il NOME DEL MESE IN ITALIANO PER ESTESO + anno (es. "Ottobre 2026" o "Ottobre - Dicembre 2026", MAI il numero "10").
- APE (Attestato Prestazione Energetica) → APE.
- Schede catastali / visura / planimetria → SCHEDE_CATASTALI. Estrai in propertyDetail eventuale subalterno o destinazione (es. SUB 1, SUB 2, BOX, APPARTAMENTO).
- Atto immobile / rogito acquisto → ATTO_IMMOBILE; preliminare compravendita / proposta → PRELIMINARE_COMPRAVENDITA.
- Moduli interni studio (fuori checklist cliente, imposta documentType = SCONOSCIUTO):
  * "Youdomus" / "Adeguata Verifica" / "LAR" → euroansaDocType = "Youdomus_Adeguata_Verifica"
  * "DATI PRATICA MUTUO" / "RELAZIONE TIPO" → euroansaDocType = "Relazione_Mutuo"
  * "Informativa Privacy" / "PRIV REV" → euroansaDocType = "Allegato_1_Privacy"
  * "CONTRATTO DI CONSULENZA E MEDIAZIONE" / "CMCC Rev" → euroansaDocType = "Contratto_Mediazione_CMCC"
  * "ADEGUATA VERIFICA CLIENTELA" / "AVC R" / "ART. 22" → euroansaDocType = "Adeguata_Verifica_AVC"
  * "ATTESTAZIONE TRASPARENZA" / "AFI-TR" → euroansaDocType = "Attestazione_Trasparenza_AFI-TR"
  * "VALUTAZIONE RISCHIO RICICLAGGIO" → euroansaDocType = "Scheda_Rischio_Antiriciclaggio"
- Moduli firmati banca (fuori checklist, documentType = SCONOSCIUTO):
  * DDM / delega pagamento → bancaDocType = "DDM" con bankName (es. BDM, ING, Valsabbina, CA)
  * PIES → bancaDocType = "PIES" con bankName
  * Richiesta mutuo firmata → bancaDocType = "Richiesta_Mutuo_Firmata" con bankName

isValid = true se il file è leggibile e utilizzabile in istruttoria mutua banca (anche moduli Studio e Banca compilati e firmati sono validi).
isValid = false + validationIssues (italiano) se:
1) Illeggibile / tipo incoerente
2) Scaduto rispetto alla DATA DI OGGI (anno letto correttamente!)
3) Titolo precario (es. sola "richiesta asilo" / permesso provvisorio) — segnala, ma documentType resta PERMESSO_SOGGIORNO
4) Estratto incompleto / busta con CIG-cessioni rilevanti (loanDeductions; isValid può restare true se leggibile)
Il broker può comunque accettare a mano: non inventare scadenze false.

Estrai: nome, cognome, CF, expiryDate (GG/MM/AAAA), referenceMonth (SEMPRE nome mese italiano per esteso + anno, es. "Ottobre 2026" o "Tredicesima 2026", mai "10/2026"), bankName, propertyDetail, euroansaDocType, bancaDocType, netto, trattenute, lordo annuale.
Numeri numerici. File originale (solo hint): ${params.originalFileName}`;

  const mimeType =
    params.mimeType === "application/octet-stream" &&
    params.originalFileName.toLowerCase().endsWith(".pdf")
      ? "application/pdf"
      : params.mimeType;

  const models = resolveModels();
  let lastError: unknown;

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: base64 } },
              ],
            },
          ],
          config: {
            responseMimeType: "application/json",
            responseSchema,
          },
        });

        const text = response.text;
        if (!text) throw new Error("Risposta Gemini vuota");

        const parsed = JSON.parse(text) as {
          documentType: DocumentType;
          isValid: boolean;
          extractedData: ExtractedDocumentData;
          validationIssues: string[];
        };

        const documentType = DOCUMENT_TYPES.includes(parsed.documentType)
          ? parsed.documentType
          : "SCONOSCIUTO";

        const rawAlso = parsed.extractedData?.alsoCovers ?? [];
        const alsoCovers = [
          ...new Set(
            (Array.isArray(rawAlso) ? rawAlso : [])
              .filter(
                (t): t is DocumentType =>
                  typeof t === "string" &&
                  DOCUMENT_TYPES.includes(t as DocumentType) &&
                  t !== "SCONOSCIUTO" &&
                  t !== documentType,
              )
              .map((t) => t as DocumentType),
          ),
        ];

        const extractedData: ExtractedDocumentData = {
          ...(parsed.extractedData ?? {}),
          alsoCovers: alsoCovers.length ? alsoCovers : null,
        };

        let validationIssues = sanitizeAiValidationIssues(
          parsed.validationIssues ?? [],
        );

        // Scadenza: solo se expiryDate è davvero prima di oggi (Roma)
        const expiry = extractedData.expiryDate?.trim() ?? null;
        if (expiry && !isExpiryBeforeToday(expiry)) {
          validationIssues = validationIssues.filter(
            (i) => !/scadut/i.test(i),
          );
        }

        let isValid =
          Boolean(parsed.isValid) && documentType !== "SCONOSCIUTO";
        // Se restano solo avvisi spurî già filtrati e il tipo è noto → valido
        if (
          documentType !== "SCONOSCIUTO" &&
          validationIssues.length === 0 &&
          parsed.isValid === false &&
          (parsed.validationIssues?.length ?? 0) > 0
        ) {
          // Tutti gli issue erano date inventate → ripristina validità se leggibile
          isValid = true;
        }
        if (expiry && isExpiryBeforeToday(expiry)) {
          isValid = false;
          if (!validationIssues.some((i) => /scadut/i.test(i))) {
            validationIssues = [
              ...validationIssues,
              `Documento scaduto in data ${expiry}`,
            ];
          }
        }

        return {
          documentType,
          isValid,
          extractedData,
          validationIssues,
          standardizedFileName: buildStandardizedFileName(
            documentType,
            extractedData,
            params.originalFileName,
            params.clientSurname,
          ),
        };
      } catch (error) {
        lastError = error;
        const msg = error instanceof Error ? error.message : String(error);

        // Quota giornaliera su questo modello → passa al successivo
        if (isDailyQuotaError(msg) || msg.includes("no longer available")) {
          break;
        }

        if (!isRetryableTransient(msg) || attempt === 1) break;

        const delayMatch = msg.match(/retry in ([\d.]+)s/i);
        const delayMs = delayMatch
          ? Math.min(Math.ceil(Number(delayMatch[1]) * 1000) + 500, 12000)
          : 4000 * (attempt + 1);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError));
}
