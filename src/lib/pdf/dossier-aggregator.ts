import zlib from "zlib";
import JSZip from "jszip";
import { and, eq, sql } from "drizzle-orm";
import { GoogleGenAI, Type, type Part } from "@google/genai";
import { db } from "@/db";
import {
  applications,
  documents,
  studios,
  users,
  type PreScoringData,
} from "@/db/schema";
import { splitCoupleNames } from "@/lib/config/documents";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import { calculateDeterministicIncome, type PayslipItem } from "@/lib/financial-calculations";
import { downloadBlob } from "@/lib/storage/blob";

export interface MasterDossier {
  applicant: {
    fullName: string;
    fiscalCode: string;
    birthDate: string;
    birthPlace: string;
    residenceAddress: string;
    phone: string;
    email: string;
  };
  loan: {
    loanAmount: number;
    propertyPrice: number;
    ltv: number;
    durationYears: number;
    monthlyInstallment: number;
    bankName: string;
  };
  property: {
    address: string;
    foglio: string;
    particella: string;
    subalterno: string;
    categoria: string;
  };
  broker: {
    name: string;
    agency: string;
    city: string;
  };
}

export function toMasterDossier(p: PracticeMasterDossier): MasterDossier {
  return {
    applicant: {
      fullName: p.applicant.fullName,
      fiscalCode: p.applicant.fiscalCode,
      birthDate: p.applicant.birthDate,
      birthPlace: p.applicant.birthPlace,
      residenceAddress: p.applicant.residence.fullAddress,
      phone: p.applicant.phone,
      email: p.applicant.email,
    },
    loan: {
      loanAmount: p.loan.requestedAmount,
      propertyPrice: p.property.purchasePrice,
      ltv: p.loan.ltvPercentage,
      durationYears: p.loan.durationYears,
      monthlyInstallment: p.loan.maxInstallment ?? 0,
      bankName: p.loan.targetBank,
    },
    property: {
      address: p.property.address
        ? `${p.property.address}${p.property.civicNumber ? ` ${p.property.civicNumber}` : ""}${p.property.city ? `, ${p.property.city}` : ""}`
        : "",
      foglio: p.property.cadastralData.foglio ?? "",
      particella: p.property.cadastralData.particella ?? "",
      subalterno: p.property.cadastralData.subalterno ?? "",
      categoria: p.property.cadastralData.category ?? "",
    },
    broker: {
      name: p.operation.brokerName,
      agency: p.operation.agencyName || "Studio Mediazione",
      city: p.operation.signLocation || "",
    },
  };
}

export interface DossierPersonGuarantor {
  firstName: string;
  lastName: string;
  fullName: string;
  fiscalCode: string;
  gender: "M" | "F";
  birthDate: string;
  birthPlace?: string;
  citizenship?: string;
  phone?: string;
  email?: string;
  relationship?: string;
  profession?: string;
  netMonthlyIncome?: number;
  residence?: {
    fullAddress: string;
    street: string;
    civicNumber: string;
    city: string;
    province: string;
    cap: string;
  };
  identityDocument?: {
    type: string;
    number: string;
    issuedBy: string;
    issueDate: string;
    expiryDate: string;
  };
}

export interface DossierSourcesSummary {
  hasRelazione: boolean;
  relazioneFileName: string | null;
  foldersRead: Array<{ folderName: string; fileCount: number }>;
  totalDocumentsRead: number;
  refreshedAt: string;
}

export interface PracticeMasterDossier {
  applicant: {
    firstName: string;
    lastName: string;
    fullName: string;
    fiscalCode: string;
    gender: "M" | "F";
    birthDate: string; // DD/MM/YYYY
    birthPlace: string;
    citizenship: string;
    email: string; // Email reale verificata da Relazione/Contatto (MAI fake o @prontopratica.local)
    phone: string; // Cellulare reale da Relazione/Contatto
    residence: {
      fullAddress: string;
      street: string;
      civicNumber: string;
      city: string;
      province: string;
      cap: string;
    };
    identityDocument: {
      type: string;
      number: string;
      issuedBy: string;
      issueDate: string;
      expiryDate: string;
    };
    maritalStatus: string;
    maritalRegime?: string; // es. "Separazione dei beni" | "Comunione dei beni"
    profession?: string;
    iban?: string;
    employment: {
      employer: string;
      contractType: string;
    };
  };
  coApplicant?: {
    firstName: string;
    lastName: string;
    fullName: string;
    fiscalCode: string;
    gender: "M" | "F";
    birthDate: string;
    birthPlace?: string;
    citizenship?: string;
    phone?: string;
    email?: string;
    profession?: string;
    netMonthlyIncome?: number;
    residence?: {
      fullAddress: string;
      street: string;
      civicNumber: string;
      city: string;
      province: string;
      cap: string;
    };
    identityDocument?: {
      type: string;
      number: string;
      issuedBy: string;
      issueDate: string;
      expiryDate: string;
    };
    employment?: {
      employer: string;
      contractType: string;
    };
  };
  /** Eventuale Garante / Fideiussore / Terzo datore rilevato nella Relazione o nelle cartelle */
  guarantor?: DossierPersonGuarantor;
  property: {
    address: string;
    civicNumber: string;
    floor?: string;
    city: string;
    province: string;
    cap?: string;
    cadastralData: {
      foglio?: string;
      particella?: string;
      subalterno?: string;
      category?: string;
    };
    purchasePrice: number;
  };
  loan: {
    requestedAmount: number;
    propertyValue: number;
    ltvPercentage: number;
    durationYears: number;
    targetBank: string;
    rateType?: string;
    purpose: string;
    isUnder36: boolean;
    hasIseeUnder40k: boolean;
    netMonthlyIncome?: number;
    maxInstallment?: number;
    cudGrossAnnual?: number;
  };
  operation: {
    signLocation: string; // e.g. "INZAGO" or studio city
    signDate: string; // DD/MM/YYYY
    brokerName: string;
    agencyName?: string;
  };
  /** Note chiave estratte dalla Relazione Broker e dalle cartelle (utili per crocette, garanti, regime patrimoniale, polizze) */
  extraNotesFromRelazione?: string;
  /** Riepilogo cartelle e relazione effettivamente lette */
  sourcesSummary?: DossierSourcesSummary;
}

/**
 * Mappatura rapida codici catastali italiani più frequenti
 */
const CATASTALE_TO_CITY: Record<string, { city: string; prov: string }> = {
  F205: { city: "Milano", prov: "MI" },
  H501: { city: "Roma", prov: "RM" },
  A794: { city: "Bergamo", prov: "BG" },
  B157: { city: "Brescia", prov: "BS" },
  E333: { city: "Inzago", prov: "MI" },
  D912: { city: "Gessate", prov: "MI" },
  E063: { city: "Gorgonzola", prov: "MI" },
  D028: { city: "Cassano d'Adda", prov: "MI" },
  L400: { city: "Trezzo sull'Adda", prov: "MI" },
  F704: { city: "Monza", prov: "MB" },
  L840: { city: "Vimercate", prov: "MB" },
  L219: { city: "Treviglio", prov: "BG" },
  B801: { city: "Caravaggio", prov: "BG" },
  D545: { city: "Fara Gera d'Adda", prov: "BG" },
  B019: { city: "Boltiere", prov: "BG" },
  L753: { city: "Verdello", prov: "BG" },
  G702: { city: "Pioltello", prov: "MI" },
  I690: { city: "Sesto San Giovanni", prov: "MI" },
  C728: { city: "Cinisello Balsamo", prov: "MI" },
  F839: { city: "Napoli", prov: "NA" },
  A345: { city: "L'Aquila", prov: "AQ" },
  B354: { city: "Cagliari", prov: "CA" },
  D612: { city: "Firenze", prov: "FI" },
  D969: { city: "Genova", prov: "GE" },
  G273: { city: "Palermo", prov: "PA" },
  L219_TO: { city: "Torino", prov: "TO" },
  L424: { city: "Trieste", prov: "TS" },
  L736: { city: "Venezia", prov: "VE" },
  A944: { city: "Bologna", prov: "BO" },
};

/**
 * Decodifica anagrafica dettagliata da Codice Fiscale
 */
export function decodeFiscalCodeDetails(cf: string | null | undefined): {
  birthDate?: string; // DD/MM/YYYY
  day?: string;
  month?: string;
  year?: string;
  gender: "M" | "F";
  birthPlace?: string;
  birthProvince?: string;
  isUnder36: boolean;
  ageYears?: number;
} {
  if (!cf || cf.length !== 16) {
    return { gender: "M", isUnder36: false };
  }

  const clean = cf.toUpperCase().trim();
  const yearDigits = clean.substring(6, 8);
  const monthChar = clean.charAt(8);
  const dayDigits = clean.substring(9, 11);
  const belfioreCode = clean.substring(11, 15);

  const monthsMap: Record<string, string> = {
    A: "01",
    B: "02",
    C: "03",
    D: "04",
    E: "05",
    H: "06",
    L: "07",
    M: "08",
    P: "09",
    R: "10",
    S: "11",
    T: "12",
  };

  const rawDay = parseInt(dayDigits, 10);
  if (isNaN(rawDay)) return { gender: "M", isUnder36: false };

  let gender: "M" | "F" = "M";
  let actualDay = rawDay;
  if (rawDay > 40) {
    gender = "F";
    actualDay = rawDay - 40;
  }

  const dayStr = actualDay < 10 ? `0${actualDay}` : `${actualDay}`;
  const monthStr = monthsMap[monthChar] || "01";
  const numYear = parseInt(yearDigits, 10);

  const currentFullYear = new Date().getFullYear();
  const currentCenturyLastTwo = currentFullYear % 100;
  const fullYear =
    numYear <= currentCenturyLastTwo ? 2000 + numYear : 1900 + numYear;

  const birthDateStr = `${dayStr}/${monthStr}/${fullYear}`;

  const birthDateObj = new Date(
    fullYear,
    parseInt(monthStr, 10) - 1,
    actualDay,
  );
  const today = new Date();
  let age = today.getFullYear() - birthDateObj.getFullYear();
  const mDiff = today.getMonth() - birthDateObj.getMonth();
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < birthDateObj.getDate())) {
    age--;
  }
  const isUnder36 = age < 36;

  let birthPlace: string | undefined;
  let birthProvince: string | undefined;
  if (belfioreCode.startsWith("Z")) {
    birthPlace = "Stato Estero";
    birthProvince = "EE";
  } else if (CATASTALE_TO_CITY[belfioreCode]) {
    birthPlace = CATASTALE_TO_CITY[belfioreCode].city;
    birthProvince = CATASTALE_TO_CITY[belfioreCode].prov;
  }

  return {
    birthDate: birthDateStr,
    day: dayStr,
    month: monthStr,
    year: `${fullYear}`,
    gender,
    birthPlace,
    birthProvince,
    isUnder36,
    ageYears: age,
  };
}

/**
 * Estrazione testo grezzo ultrarapida da buffer PDF in memoria (fallback locale)
 */
function extractRawTextFromPdfBuffer(buffer: Buffer, maxChars = 4000): string {
  try {
    const content = buffer.toString("binary");
    const extractedPieces: string[] = [];
    const streamRegex = /stream[\r\n]+([\s\S]*?)[\r\n]+endstream/g;
    let match: RegExpExecArray | null;

    while ((match = streamRegex.exec(content)) !== null) {
      const rawData = match[1] ?? "";
      let textToScan = "";

      try {
        const decompressed = zlib.inflateSync(Buffer.from(rawData, "binary"));
        textToScan = decompressed.toString("latin1");
      } catch {
        textToScan = rawData;
      }

      const tjMatches = textToScan.match(/\(([^()]{1,200})\)\s*T[jd]/g);
      if (tjMatches) {
        for (const m of tjMatches) {
          const clean = m
            .replace(/^\(/, "")
            .replace(/\)\s*T[jd]$/, "")
            .trim();
          if (clean.length > 1 && !clean.startsWith("%%")) {
            extractedPieces.push(clean);
          }
        }
      }

      const arrayTjMatches = textToScan.match(/\[(.*?)\]\s*TJ/g);
      if (arrayTjMatches) {
        for (const arr of arrayTjMatches) {
          const innerMatches = arr.match(/\(([^()]+)\)/g);
          if (innerMatches) {
            const joined = innerMatches.map((s) => s.slice(1, -1)).join("");
            if (joined.trim().length > 1) {
              extractedPieces.push(joined.trim());
            }
          }
        }
      }

      const emails = textToScan.match(
        /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
      );
      if (emails) extractedPieces.push(...emails);

      const phones = textToScan.match(/(?:\+39\s*)?(?:3\d{2}[-\s]?\d{6,7})/g);
      if (phones) extractedPieces.push(...phones);

      if (extractedPieces.join(" ").length > maxChars) break;
    }

    return extractedPieces.join(" ").slice(0, maxChars);
  } catch {
    return "";
  }
}

/**
 * Estrae il testo da un file Word .docx (ZIP con word/document.xml) se la Relazione o un allegato è in formato Word
 */
async function extractTextFromDocxBuffer(
  buffer: Buffer,
  maxChars = 8000,
): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const docXml = zip.file("word/document.xml");
    if (!docXml) return "";
    const xml = await docXml.async("string");
    return xml
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:tab\/>/g, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, maxChars);
  } catch {
    return "";
  }
}

function detectBlobMime(
  buffer: Buffer,
  fileNameOrKey: string,
): "application/pdf" | "docx" | "image/jpeg" | "image/png" | "image/webp" | null {
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString("ascii") === "%PDF") {
    return "application/pdf";
  }
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  ) {
    return "docx";
  }
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  const lower = fileNameOrKey.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".docx")) return "docx";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return null;
}

function resolveDossierModels(): string[] {
  const preferred = process.env.GEMINI_MODEL?.trim();
  const fallbacks = [
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
  ];
  const list = preferred ? [preferred, ...fallbacks] : fallbacks;
  return [...new Set(list)];
}

async function generateDossierWithFallback(
  ai: GoogleGenAI,
  buildReq: (
    model: string,
  ) => Parameters<GoogleGenAI["models"]["generateContent"]>[0],
) {
  const models = resolveDossierModels();
  let lastErr: unknown;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContent(buildReq(model));
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("PerDay") ||
          msg.includes("no longer available") ||
          msg.includes("404") ||
          msg.includes("NOT_FOUND")
        ) {
          break;
        }
        const transient =
          msg.includes("503") ||
          msg.includes("429") ||
          msg.includes("UNAVAILABLE") ||
          msg.includes("RESOURCE_EXHAUSTED");
        if (!transient || attempt === 1) break;
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

interface GeminiPersonExtract {
  present?: boolean;
  firstName: string;
  lastName: string;
  fiscalCode: string;
  birthDate: string;
  birthPlace: string;
  gender: "M" | "F";
  citizenship?: string;
  email: string;
  phone: string;
  profession?: string;
  employer?: string;
  contractType?: string;
  netMonthlyIncome?: number;
  maritalStatus?: string;
  maritalRegime?: string;
  iban?: string;
  relationship?: string;
  residenceAddress: string;
  residenceCivic?: string;
  residenceCity: string;
  residenceProvince: string;
  residenceCap: string;
  documentType: string;
  documentNumber: string;
  documentIssuedBy: string;
  documentIssueDate: string;
  documentExpiryDate: string;
}

interface GeminiExtractedFacts {
  applicant: GeminiPersonExtract;
  coApplicant: GeminiPersonExtract;
  guarantor: GeminiPersonExtract;
  property: {
    address: string;
    civicNumber: string;
    city: string;
    province: string;
    cap: string;
    foglio: string;
    particella: string;
    subalterno: string;
    categoria: string;
    price: number;
  };
  loan: {
    amount: number;
    propertyValue: number;
    ltv: number;
    durationYears: number;
    bank: string;
    rateType: string;
    purpose: string;
    isUnder36: boolean;
  };
  extraNotesFromRelazione: string;
}

const PERSON_SCHEMA_PROPERTIES = {
  present: { type: Type.BOOLEAN },
  firstName: { type: Type.STRING },
  lastName: { type: Type.STRING },
  fiscalCode: { type: Type.STRING },
  birthDate: { type: Type.STRING },
  birthPlace: { type: Type.STRING },
  gender: { type: Type.STRING, enum: ["M", "F"] },
  citizenship: { type: Type.STRING },
  email: { type: Type.STRING },
  phone: { type: Type.STRING },
  profession: { type: Type.STRING },
  employer: { type: Type.STRING },
  contractType: { type: Type.STRING },
  netMonthlyIncome: { type: Type.NUMBER },
  maritalStatus: { type: Type.STRING },
  maritalRegime: { type: Type.STRING },
  iban: { type: Type.STRING },
  relationship: { type: Type.STRING },
  residenceAddress: { type: Type.STRING },
  residenceCivic: { type: Type.STRING },
  residenceCity: { type: Type.STRING },
  residenceProvince: { type: Type.STRING },
  residenceCap: { type: Type.STRING },
  documentType: { type: Type.STRING },
  documentNumber: { type: Type.STRING },
  documentIssuedBy: { type: Type.STRING },
  documentIssueDate: { type: Type.STRING },
  documentExpiryDate: { type: Type.STRING },
} as const;

const PERSON_SCHEMA_REQUIRED = [
  "present",
  "firstName",
  "lastName",
  "fiscalCode",
  "birthDate",
  "birthPlace",
  "gender",
  "email",
  "phone",
  "residenceAddress",
  "residenceCity",
  "residenceProvince",
  "residenceCap",
  "documentType",
  "documentNumber",
  "documentIssuedBy",
  "documentIssueDate",
  "documentExpiryDate",
];

function buildFullAddress(
  street?: string,
  civic?: string,
  cap?: string,
  city?: string,
  prov?: string,
): string {
  const s = (street ?? "").trim();
  const cv = (civic ?? "").trim();
  const cp = (cap ?? "").trim();
  const ct = (city ?? "").trim();
  const pv = (prov ?? "").trim();
  const streetPart = s ? `${s}${cv && !s.endsWith(cv) ? ` ${cv}` : ""}` : "";
  const cityPart = [cp, ct, pv ? `(${pv})` : ""].filter(Boolean).join(" ");
  return [streetPart, cityPart].filter(Boolean).join(", ");
}

/**
 * Step 1: Master Dossier Aggregator Multi-Cartella + Sezione Relazione
 * Funziona sia sulle pratiche NUOVE sia sulle pratiche GIÀ ESISTENTI / STORICHE:
 * - Legge TUTTE le cartelle della pratica (es. ROSSI DOC, BIANCHI DOC, IMMOBILE, BANCA, EUROANSA, GARANTE...)
 * - Legge direttamente il file della Relazione Broker caricato nella sezione dedicata (`relazioneStorageKey`, sia PDF nativo/scansione via Gemini Vision sia Word .docx)
 * - Se su una pratica storica alcuni PDF chiave (Carta d'identità, Preliminare, Visura) non avevano dettagli completi in DB, li legge al volo da Cloudflare R2
 * - Salva il risultato aggiornato in cache Postgres (`applications.preScoringData.master_dossier`).
 */
export async function buildPracticeMasterDossier(
  applicationId: string,
  options?: { forceRefresh?: boolean; cacheOnly?: boolean },
): Promise<
  { ok: true; dossier: PracticeMasterDossier } | { ok: false; error: string }
> {
  const [app] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);

  if (!app) {
    return { ok: false, error: "Pratica non trovata in archivio" };
  }

  // Documenti della pratica attraverso TUTTE le sottocartelle
  const docs = await db
    .select({
      id: documents.id,
      documentType: documents.documentType,
      rawFileName: documents.rawFileName,
      renamedFileName: documents.renamedFileName,
      storageSubfolder: documents.storageSubfolder,
      extractedData: documents.extractedData,
      customLabel: documents.customLabel,
      validationIssues: documents.validationIssues,
      driveFileId: documents.driveFileId,
      fileSize: documents.fileSize,
    })
    .from(documents)
    .where(
      and(
        eq(documents.applicationId, applicationId),
        eq(documents.filePurged, false),
      ),
    );

  // Calcola il riepilogo live delle cartelle presenti
  const folderCounts = new Map<string, number>();
  for (const folder of app.storageFolders ?? []) {
    if (folder.trim()) folderCounts.set(folder.trim(), 0);
  }
  for (const d of docs) {
    const fName = (d.storageSubfolder || "Principale").trim();
    folderCounts.set(fName, (folderCounts.get(fName) ?? 0) + 1);
  }
  const foldersRead = Array.from(folderCounts.entries())
    .filter(([, count]) => count > 0)
    .map(([folderName, fileCount]) => ({ folderName, fileCount }));

  // Check cache intelligente: usa la cache SOLO se non è richiesto forceRefresh,
  // se era già stata generata con il lettore multi-cartella (sourcesSummary presente),
  // e se non sono stati caricati nuovi documenti o una nuova Relazione dopo l'ultimo refresh.
  const cachedDossier = (
    app.preScoringData as PreScoringData | null | undefined
  )?.master_dossier as PracticeMasterDossier | undefined;

  if (
    !options?.forceRefresh &&
    cachedDossier &&
    cachedDossier.applicant?.fiscalCode &&
    cachedDossier.sourcesSummary
  ) {
    const cachedRefreshedMs = Date.parse(
      cachedDossier.sourcesSummary.refreshedAt || "",
    );
    const relazioneUpdatedMs = app.relazioneUploadedAt
      ? app.relazioneUploadedAt.getTime()
      : 0;
    const sameDocCount =
      cachedDossier.sourcesSummary.totalDocumentsRead === docs.length;
    const sameRelazioneState =
      cachedDossier.sourcesSummary.hasRelazione ===
        Boolean(app.relazioneStorageKey) &&
      (!relazioneUpdatedMs ||
        (Number.isFinite(cachedRefreshedMs) &&
          cachedRefreshedMs >= relazioneUpdatedMs));

    if (sameDocCount && sameRelazioneState) {
      if (!cachedDossier.applicant.phone && app.phone) {
        cachedDossier.applicant.phone = app.phone.trim();
      }
      if (
        (!cachedDossier.applicant.email ||
          cachedDossier.applicant.email.includes("prontopratica.local")) &&
        app.clientEmail &&
        !app.clientEmail.toLowerCase().includes("prontopratica.local")
      ) {
        cachedDossier.applicant.email = app.clientEmail.trim();
      }
      if (app.loanAmount && app.loanAmount > 0) {
        cachedDossier.loan.requestedAmount =
          cachedDossier.loan.requestedAmount || app.loanAmount;
      }
      if (app.propertyAmount && app.propertyAmount > 0) {
        cachedDossier.property.purchasePrice =
          cachedDossier.property.purchasePrice || app.propertyAmount;
      }
      if (app.bankName && app.bankName.trim()) {
        if (
          !cachedDossier.loan.targetBank ||
          cachedDossier.loan.targetBank === "Euroansa Partner"
        ) {
          cachedDossier.loan.targetBank = app.bankName.trim();
        }
      } else if (cachedDossier.loan.targetBank === "Euroansa Partner") {
        cachedDossier.loan.targetBank = "";
      }
      cachedDossier.sourcesSummary = {
        ...cachedDossier.sourcesSummary,
        hasRelazione: Boolean(app.relazioneStorageKey),
        relazioneFileName: app.relazioneFileName ?? null,
        foldersRead,
        totalDocumentsRead: docs.length,
      };
      return { ok: true, dossier: cachedDossier };
    }
  }

  if (options?.cacheOnly) {
    return { ok: false, error: "CACHE_MISS" };
  }

  const studioId = app.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;
  const [studioRow] = await db
    .select({ name: studios.name, city: studios.city })
    .from(studios)
    .where(eq(studios.id, studioId))
    .limit(1);
  const studioName =
    studioRow?.name?.trim() ||
    (studioId === DEFAULT_EUROANSA_STUDIO_ID
      ? "Euroansa Inzago"
      : "Studio Mediazione");
  const studioCity =
    studioRow?.city?.trim()?.toUpperCase() ||
    (studioId === DEFAULT_EUROANSA_STUDIO_ID ? "INZAGO" : "");

  // Broker assegnato
  let brokerName = studioName;
  if (app.brokerId) {
    const [brokerUser] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, app.brokerId))
      .limit(1);
    if (brokerUser?.name) {
      brokerName = brokerUser.name;
    }
  }

  const payslipsForCalc: PayslipItem[] = [];
  let cudGross = 0;
  let hasIseeUnder40k = false;
  let employerFromDocs = "";

  const textSnippets: string[] = [];
  const multimodalParts: Part[] = [];
  let totalMultimodalBytes = 0;
  const MAX_MULTIMODAL_BYTES = 14 * 1024 * 1024; // 14 MB sicuri per singola chiamata Gemini

  const coupleSplit = app.isCouple
    ? splitCoupleNames(app.clientName, app.coApplicantName)
    : null;

  textSnippets.push(`=== DATI SCHEDA PRATICA (DATABASE) ===`);
  textSnippets.push(`Nominativo pratica: ${app.clientName}`);
  if (app.isCouple) {
    textSnippets.push(
      `Pratica COPPIA / COINTESTATA: Richiedente 1 = ${coupleSplit?.applicant1 || app.clientName} (CF: ${app.clientFiscalCode || "da documenti"}), Richiedente 2 / Cointestatario = ${app.coApplicantName || coupleSplit?.applicant2 || "da documenti"} (CF: ${app.coApplicantFiscalCode || app.applicantFiscalCodes?.[1] || "da documenti"})`,
    );
  } else if (app.clientFiscalCode) {
    textSnippets.push(`Codice Fiscale Richiedente: ${app.clientFiscalCode}`);
  }
  if (app.applicantFiscalCodes && app.applicantFiscalCodes.length > 0) {
    textSnippets.push(
      `Codici Fiscali registrati nella pratica: ${app.applicantFiscalCodes.join(", ")}`,
    );
  }
  if (
    app.clientEmail &&
    !app.clientEmail.toLowerCase().includes("prontopratica.local")
  ) {
    textSnippets.push(`Email cliente: ${app.clientEmail.trim()}`);
  }
  if (app.phone) textSnippets.push(`Cellulare cliente: ${app.phone.trim()}`);
  if (app.loanAmount)
    textSnippets.push(`Importo mutuo richiesto: € ${app.loanAmount}`);
  if (app.propertyAmount)
    textSnippets.push(`Prezzo/Valore immobile: € ${app.propertyAmount}`);
  if (app.ltvPercent) textSnippets.push(`LTV registrato: ${app.ltvPercent}%`);
  if (app.bankName) textSnippets.push(`Banca istituto: ${app.bankName}`);
  if (app.operationType)
    textSnippets.push(`Tipo operazione: ${app.operationType}`);
  if (app.employmentType)
    textSnippets.push(`Inquadramento lavorativo: ${app.employmentType}`);
  if (app.notaryName)
    textSnippets.push(`Notaio indicato: ${app.notaryName}`);
  if (app.relazioneDraftText) {
    textSnippets.push(
      `Testo Relazione Broker (campo testo):\n${app.relazioneDraftText}`,
    );
  }
  if (app.economicNotes) {
    textSnippets.push(`Note Economiche / Broker:\n${app.economicNotes}`);
  }
  if (app.preventivoData) {
    textSnippets.push(
      `Dati Preventivo salvato: ${JSON.stringify(app.preventivoData)}`,
    );
  }

  // 1. LETTURA APPROFONDITA DELLA SEZIONE SEPARATA "RELAZIONE BROKER" (`app.relazioneStorageKey`)
  if (app.relazioneStorageKey) {
    try {
      const { buffer: relBuf } = await downloadBlob(app.relazioneStorageKey);
      const relMime = detectBlobMime(
        relBuf,
        app.relazioneFileName || app.relazioneStorageKey,
      );

      if (relMime === "docx") {
        const docxText = await extractTextFromDocxBuffer(relBuf, 9000);
        if (docxText) {
          textSnippets.push(
            `\n=== SEZIONE RELAZIONE BROKER (${app.relazioneFileName || "Relazione.docx"}) ===\n${docxText}`,
          );
        }
      } else if (relMime === "application/pdf") {
        const rawRelText = extractRawTextFromPdfBuffer(relBuf, 5000);
        if (rawRelText) {
          textSnippets.push(
            `\n=== ESTRATTO TESTO RELAZIONE BROKER (${app.relazioneFileName || "Relazione.pdf"}) ===\n${rawRelText}`,
          );
        }
        // Allega SEMPRE il PDF della Relazione come documento multimodale a Gemini (se <= 10 MB)
        // così legge perfettamente anche PDF esportati da Word/Mac, tabelle e scansioni!
        if (relBuf.length <= 10 * 1024 * 1024) {
          multimodalParts.push({
            text: `DOCUMENTO ALLEGATO 1 — RELAZIONE BROKER UFFICIALE (${app.relazioneFileName || "Relazione.pdf"}): leggi con massima priorità contatti reali, residenze, datore lavoro, redditi, cointestatario, eventuali GARANTI, immobile, banca, tasso, durata e note particolari.`,
          });
          multimodalParts.push({
            inlineData: {
              mimeType: "application/pdf",
              data: relBuf.toString("base64"),
            },
          });
          totalMultimodalBytes += relBuf.length;
        }
      } else if (
        relMime === "image/jpeg" ||
        relMime === "image/png" ||
        relMime === "image/webp"
      ) {
        if (relBuf.length <= 8 * 1024 * 1024) {
          multimodalParts.push({
            text: `IMMAGINE RELAZIONE BROKER (${app.relazioneFileName || "Relazione"}):`,
          });
          multimodalParts.push({
            inlineData: {
              mimeType: relMime,
              data: relBuf.toString("base64"),
            },
          });
          totalMultimodalBytes += relBuf.length;
        }
      }
    } catch (e) {
      console.warn("Could not download relazioneStorageKey:", e);
    }
  }

  // 2. LETTURA DI TUTTE LE CARTELLE DELLA PRATICA (inclusi cointestatari, immobile, redditi, banca, euroansa, garanti)
  textSnippets.push(
    `\n=== DOCUMENTI PRESENTI NELLE CARTELLE DELLA PRATICA (${docs.length} file in ${foldersRead.length} cartelle) ===`,
  );

  // Candidati su pratiche storiche privi di testo dettagliato in DB che vale la pena passare a Gemini Vision
  const fallbackBlobCandidates: typeof docs = [];

  for (const d of docs) {
    const ext = d.extractedData;
    const type = d.documentType;
    const subfolder = (d.storageSubfolder || "Principale").trim();
    const label = d.customLabel || "";
    const name = d.renamedFileName || d.rawFileName;

    if (ext) {
      if (type.startsWith("BUSTA_PAGA") || type === "CEDOLINO_PENSIONE") {
        if (typeof ext.netSalary === "number") {
          payslipsForCalc.push({
            netSalary: ext.netSalary,
            referenceMonth: ext.referenceMonth,
            loanDeductions: ext.loanDeductions,
          });
        }
        if (ext.bankName && !employerFromDocs) employerFromDocs = ext.bankName;
      }

      if (
        (type === "MODELLO_CUD" ||
          type === "CUD_730" ||
          type === "MODELLO_730") &&
        typeof ext.grossIncomeAnnual === "number"
      ) {
        cudGross = Math.max(cudGross, ext.grossIncomeAnnual);
      }

      if (
        type === "ISEE" &&
        typeof ext.grossIncomeAnnual === "number" &&
        ext.grossIncomeAnnual <= 40000
      ) {
        hasIseeUnder40k = true;
      }
    }

    // Includiamo i metadati di TUTTI i documenti di TUTTE le cartelle (così l'AI vede ogni cartella del cliente!)
    const parts: string[] = [];
    parts.push(
      `[Cartella: "${subfolder}"] [Tipo: ${type}${label ? ` / ${label}` : ""}] File: "${name}"`,
    );
    if (ext) {
      if (ext.firstName || ext.lastName) {
        parts.push(
          `Intestatario doc: ${[ext.lastName, ext.firstName].filter(Boolean).join(" ")}`,
        );
      }
      if (ext.fiscalCode) parts.push(`CF: ${ext.fiscalCode}`);
      if (ext.expiryDate) parts.push(`Scadenza: ${ext.expiryDate}`);
      if (ext.referenceMonth) parts.push(`Mese rif: ${ext.referenceMonth}`);
      if (typeof ext.netSalary === "number")
        parts.push(`Netto mensile: €${ext.netSalary}`);
      if (typeof ext.loanDeductions === "number" && ext.loanDeductions > 0)
        parts.push(`Trattenute: €${ext.loanDeductions}`);
      if (typeof ext.grossIncomeAnnual === "number")
        parts.push(`Reddito annuo/ISEE: €${ext.grossIncomeAnnual}`);
      if (ext.bankName) parts.push(`Ente/Datore/Banca: ${ext.bankName}`);
      if (ext.euroansaDocType)
        parts.push(`Modulo Euroansa: ${ext.euroansaDocType}`);
      if (ext.bancaDocType) parts.push(`Modulo Banca: ${ext.bancaDocType}`);
      if (ext.propertyDetail)
        parts.push(`Dettagli estratti: ${ext.propertyDetail}`);
    }
    if (d.validationIssues && d.validationIssues.length > 0) {
      parts.push(`Note: ${d.validationIssues.join("; ")}`);
    }
    textSnippets.push(parts.join(" · "));

    // Se su pratiche vecchie un documento chiave (Identità, Residenza/Stato famiglia, Preliminare/Atto/Catasto, Relazione in cartella)
    // non aveva `propertyDetail` salvato in DB, lo mettiamo in coda per lettura diretta da R2!
    const isHighValueForDeepRead =
      type === "CARTA_IDENTITA" ||
      type === "PASSAPORTO" ||
      type === "CERTIFICATO_RESIDENZA" ||
      type === "STATO_FAMIGLIA" ||
      type === "ATTO_MATRIMONIO" ||
      type === "PRELIMINARE_COMPRAVENDITA" ||
      type === "SCHEDE_CATASTALI" ||
      type === "ATTO_IMMOBILE" ||
      label.toUpperCase().includes("RELAZIONE") ||
      name.toLowerCase().includes("relazione") ||
      subfolder.toUpperCase().includes("GARANT");

    if (
      d.driveFileId &&
      isHighValueForDeepRead &&
      (!ext?.propertyDetail || ext.propertyDetail.trim().length < 25)
    ) {
      fallbackBlobCandidates.push(d);
    }
  }

  // Scarica fino a 4 documenti chiave privi di dettaglio (utile soprattutto sulle pratiche storiche già caricate!)
  let attachedExtraBlobs = 0;
  for (const cand of fallbackBlobCandidates) {
    if (attachedExtraBlobs >= 4) break;
    if (totalMultimodalBytes >= MAX_MULTIMODAL_BYTES) break;
    if (cand.fileSize && cand.fileSize > 4.5 * 1024 * 1024) continue;
    if (!cand.driveFileId) continue;

    try {
      const { buffer } = await downloadBlob(cand.driveFileId);
      const mime = detectBlobMime(
        buffer,
        cand.renamedFileName || cand.rawFileName,
      );
      if (mime === "docx") {
        const docxTxt = await extractTextFromDocxBuffer(buffer, 4000);
        if (docxTxt) {
          textSnippets.push(
            `Testo estratto da "${cand.renamedFileName || cand.rawFileName}" (Cartella ${cand.storageSubfolder || "Principale"}):\n${docxTxt}`,
          );
        }
        attachedExtraBlobs += 1;
      } else if (
        (mime === "application/pdf" ||
          mime === "image/jpeg" ||
          mime === "image/png" ||
          mime === "image/webp") &&
        buffer.length <= 4.5 * 1024 * 1024 &&
        totalMultimodalBytes + buffer.length <= MAX_MULTIMODAL_BYTES
      ) {
        multimodalParts.push({
          text: `DOCUMENTO DA CARTELLA "${cand.storageSubfolder || "Principale"}" — ${cand.documentType} (${cand.renamedFileName || cand.rawFileName}):`,
        });
        multimodalParts.push({
          inlineData: {
            mimeType: mime,
            data: buffer.toString("base64"),
          },
        });
        totalMultimodalBytes += buffer.length;
        attachedExtraBlobs += 1;
      }
    } catch {
      // Ignora singolo blob non raggiungibile
    }
  }

  const compactContext = textSnippets.join("\n").slice(0, 22000);

  // Decodifica anagrafica di base dal CF per Richiedente 1
  const primaryName = coupleSplit ? coupleSplit.applicant1 : app.clientName;
  const cfDecoded = decodeFiscalCodeDetails(app.clientFiscalCode);
  const nameParts = primaryName.trim().split(/\s+/);
  const firstNameFromCf =
    nameParts.length > 1 ? nameParts.slice(1).join(" ") : nameParts[0] || "";
  const lastNameFromCf = nameParts.length > 1 ? nameParts[0] || "" : "";

  const apiKey = process.env.GEMINI_API_KEY;
  const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

  let facts: GeminiExtractedFacts | null = null;

  if (ai) {
    const prompt = `Sei un Senior FinTech Data Extractor specializzato in pratiche mutuo bancarie, mediazione creditizia (${studioName}) e Fondo Garanzia Prima Casa CONSAP.
Analizza TUTTE le informazioni provenienti dalle diverse cartelle della pratica cliente E dalla sezione separata "Relazione Broker" (testo + eventuali PDF/immagini allegati qui sotto) ed estrai il Dossier Master completo.

DATI AGGREGATI DA DB, RELAZIONE E CARTELLE PRATICA:
${compactContext}

REGOLE CRITICHE ASSOLUTE:
1. INCROCIO MULTI-CARTELLA + RELAZIONE:
   - Combina i dati delle varie cartelle (es. cartella DOC del Richiedente 1, eventuale seconda cartella DOC del Cointestatario/Richiedente 2, cartella IMMOBILE, cartella BANCA, cartella moduli studio, eventuale cartella GARANTE) con quanto scritto nella RELAZIONE BROKER.
   - La Relazione Broker contiene spesso informazioni preziose non presenti altrove: email reale, cellulare reale, stato civile e regime patrimoniale ("Separazione dei beni" / "Comunione dei beni"), professione, datore di lavoro, presenza di un GARANTE / FIDEIUSSORE, prezzo immobile, importo mutuo, durata, tasso e note operative.
2. NESSUN DATO INVENTATO:
   - NON inventare MAI email fittizie (@prontopratica.local), indirizzi finti o numeri documento inventati. Se un dato non è presente in nessuna cartella né nella relazione, restituisci "" (o 0 per i numeri).
3. RICHIEDENTE 1 ("applicant"), COINTESTATARIO ("coApplicant") E GARANTE ("guarantor"):
   - Imposta applicant.present = true.
   - Se la pratica è cointestata / coppia o c'è un secondo richiedente nelle cartelle o nella relazione, imposta coApplicant.present = true e compila tutti i suoi dati anagrafici, residenza, documento, contatti, lavoro e reddito. Altrimenti coApplicant.present = false.
   - Se nella Relazione o nelle cartelle è menzionato un GARANTE / FIDEIUSSORE / TERZO DATORE D'IPOTECA, imposta guarantor.present = true e compila tutti i dati trovati (incluso relationship es. "Padre", "Madre", "Genitore"). Se NON c'è alcun garante, imposta guarantor.present = false.
4. "extraNotesFromRelazione":
   - Riassumi in modo telegrafico (max 350 caratteri) eventuali dettagli importanti letti nella Relazione utili per compilare crocette/opzioni nei moduli (es. regime patrimoniale, prima casa/seconda casa, presenza garante, polizze, IBAN addebito rata, tasso fisso/variabile, vincoli).`;

    try {
      const response = await generateDossierWithFallback(ai, (model) => ({
        model,
        contents: [
          {
            role: "user",
            parts: [...multimodalParts, { text: prompt }],
          },
        ],
        config: {
          responseMimeType: "application/json",
          temperature: 0.1,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              applicant: {
                type: Type.OBJECT,
                properties: PERSON_SCHEMA_PROPERTIES,
                required: PERSON_SCHEMA_REQUIRED,
              },
              coApplicant: {
                type: Type.OBJECT,
                properties: PERSON_SCHEMA_PROPERTIES,
                required: PERSON_SCHEMA_REQUIRED,
              },
              guarantor: {
                type: Type.OBJECT,
                properties: PERSON_SCHEMA_PROPERTIES,
                required: PERSON_SCHEMA_REQUIRED,
              },
              property: {
                type: Type.OBJECT,
                properties: {
                  address: { type: Type.STRING },
                  civicNumber: { type: Type.STRING },
                  city: { type: Type.STRING },
                  province: { type: Type.STRING },
                  cap: { type: Type.STRING },
                  foglio: { type: Type.STRING },
                  particella: { type: Type.STRING },
                  subalterno: { type: Type.STRING },
                  categoria: { type: Type.STRING },
                  price: { type: Type.NUMBER },
                },
                required: [
                  "address",
                  "civicNumber",
                  "city",
                  "province",
                  "cap",
                  "foglio",
                  "particella",
                  "subalterno",
                  "categoria",
                  "price",
                ],
              },
              loan: {
                type: Type.OBJECT,
                properties: {
                  amount: { type: Type.NUMBER },
                  propertyValue: { type: Type.NUMBER },
                  ltv: { type: Type.NUMBER },
                  durationYears: { type: Type.NUMBER },
                  bank: { type: Type.STRING },
                  rateType: { type: Type.STRING },
                  purpose: { type: Type.STRING },
                  isUnder36: { type: Type.BOOLEAN },
                },
                required: [
                  "amount",
                  "propertyValue",
                  "ltv",
                  "durationYears",
                  "bank",
                  "rateType",
                  "purpose",
                  "isUnder36",
                ],
              },
              extraNotesFromRelazione: { type: Type.STRING },
            },
            required: [
              "applicant",
              "coApplicant",
              "guarantor",
              "property",
              "loan",
              "extraNotesFromRelazione",
            ],
          },
        },
      }));

      const raw = response.text || "{}";
      facts = JSON.parse(raw) as GeminiExtractedFacts;
    } catch (err) {
      console.warn(
        "Multi-folder dossier extraction failed, fallback to deterministic DB facts:",
        err,
      );
    }
  }

  // Motore finanziario deterministico
  const scoringData = app.preScoringData;
  const financialResult = calculateDeterministicIncome({
    payslips: payslipsForCalc,
    cudGrossAnnual: scoringData?.cud_gross_annual_income || cudGross,
    monthlyObligations: scoringData?.monthly_obligations,
  });

  // Costruzione Cointestatario (da cartella Richiedente 2 + Relazione + DB)
  let coApplicant: PracticeMasterDossier["coApplicant"] = undefined;
  const hasCoApplicant =
    Boolean(app.isCouple) ||
    Boolean(app.coApplicantName?.trim()) ||
    Boolean(
      facts?.coApplicant?.present &&
        (facts.coApplicant.firstName?.trim() ||
          facts.coApplicant.lastName?.trim() ||
          facts.coApplicant.fiscalCode?.trim()),
    );

  if (hasCoApplicant) {
    const rawCoName =
      app.coApplicantName?.trim() || coupleSplit?.applicant2 || "";
    const coParts = rawCoName.split(/\s+/).filter(Boolean);
    const coFirstFallback =
      coParts.length > 1 ? coParts.slice(1).join(" ") : coParts[0] || "";
    const coLastFallback = coParts.length > 1 ? coParts[0] || "" : "";
    const coCf =
      facts?.coApplicant?.fiscalCode?.trim().toUpperCase() ||
      app.coApplicantFiscalCode?.trim().toUpperCase() ||
      (app.applicantFiscalCodes?.[1] &&
      app.applicantFiscalCodes[1] !== app.clientFiscalCode
        ? app.applicantFiscalCodes[1].trim().toUpperCase()
        : "");
    const coCfDecoded = decodeFiscalCodeDetails(coCf);

    const coFirst =
      facts?.coApplicant?.firstName?.trim() || coFirstFallback;
    const coLast = facts?.coApplicant?.lastName?.trim() || coLastFallback;
    const coFull =
      [coLast, coFirst].filter(Boolean).join(" ").trim() || rawCoName;

    const coStreet = facts?.coApplicant?.residenceAddress?.trim() || "";
    const coCivic = facts?.coApplicant?.residenceCivic?.trim() || "";
    const coCity = facts?.coApplicant?.residenceCity?.trim() || "";
    const coProv = facts?.coApplicant?.residenceProvince?.trim() || "";
    const coCap = facts?.coApplicant?.residenceCap?.trim() || "";
    const coFullAddr = buildFullAddress(
      coStreet,
      coCivic,
      coCap,
      coCity,
      coProv,
    );

    if (coFull || coCf) {
      coApplicant = {
        firstName: coFirst,
        lastName: coLast,
        fullName: coFull,
        fiscalCode: coCf,
        gender: facts?.coApplicant?.gender || coCfDecoded.gender,
        birthDate:
          facts?.coApplicant?.birthDate?.trim() ||
          coCfDecoded.birthDate ||
          "",
        birthPlace:
          facts?.coApplicant?.birthPlace?.trim() || coCfDecoded.birthPlace,
        citizenship:
          facts?.coApplicant?.citizenship?.trim() || "Italiana",
        phone: facts?.coApplicant?.phone?.trim() || undefined,
        email:
          facts?.coApplicant?.email &&
          !facts.coApplicant.email
            .toLowerCase()
            .includes("prontopratica.local")
            ? facts.coApplicant.email.trim()
            : undefined,
        profession: facts?.coApplicant?.profession?.trim() || undefined,
        netMonthlyIncome:
          facts?.coApplicant?.netMonthlyIncome &&
          facts.coApplicant.netMonthlyIncome > 0
            ? facts.coApplicant.netMonthlyIncome
            : undefined,
        residence: coFullAddr
          ? {
              fullAddress: coFullAddr,
              street: coStreet,
              civicNumber: coCivic,
              city: coCity,
              province: coProv,
              cap: coCap,
            }
          : undefined,
        identityDocument: facts?.coApplicant?.documentNumber?.trim()
          ? {
              type:
                facts.coApplicant.documentType?.trim() || "CARTA_IDENTITA",
              number: facts.coApplicant.documentNumber.trim(),
              issuedBy: facts.coApplicant.documentIssuedBy?.trim() || "",
              issueDate: facts.coApplicant.documentIssueDate?.trim() || "",
              expiryDate: facts.coApplicant.documentExpiryDate?.trim() || "",
            }
          : undefined,
        employment:
          facts?.coApplicant?.employer?.trim() ||
          facts?.coApplicant?.contractType?.trim()
            ? {
                employer: facts?.coApplicant?.employer?.trim() || "",
                contractType:
                  facts?.coApplicant?.contractType?.trim() || "",
              }
            : undefined,
      };
    }
  }

  // Costruzione eventuale Garante (se rilevato nella Relazione o nelle cartelle)
  let guarantor: DossierPersonGuarantor | undefined = undefined;
  if (
    facts?.guarantor?.present &&
    (facts.guarantor.firstName?.trim() ||
      facts.guarantor.lastName?.trim() ||
      facts.guarantor.fiscalCode?.trim())
  ) {
    const gCf = facts.guarantor.fiscalCode?.trim().toUpperCase() || "";
    const gCfDecoded = decodeFiscalCodeDetails(gCf);
    const gFirst = facts.guarantor.firstName?.trim() || "";
    const gLast = facts.guarantor.lastName?.trim() || "";
    const gFull = [gLast, gFirst].filter(Boolean).join(" ").trim();
    const gStreet = facts.guarantor.residenceAddress?.trim() || "";
    const gCivic = facts.guarantor.residenceCivic?.trim() || "";
    const gCity = facts.guarantor.residenceCity?.trim() || "";
    const gProv = facts.guarantor.residenceProvince?.trim() || "";
    const gCap = facts.guarantor.residenceCap?.trim() || "";
    const gFullAddr = buildFullAddress(gStreet, gCivic, gCap, gCity, gProv);

    guarantor = {
      firstName: gFirst,
      lastName: gLast,
      fullName: gFull || gCf,
      fiscalCode: gCf,
      gender: facts.guarantor.gender || gCfDecoded.gender,
      birthDate:
        facts.guarantor.birthDate?.trim() || gCfDecoded.birthDate || "",
      birthPlace:
        facts.guarantor.birthPlace?.trim() || gCfDecoded.birthPlace,
      citizenship: facts.guarantor.citizenship?.trim() || "Italiana",
      phone: facts.guarantor.phone?.trim() || undefined,
      email:
        facts.guarantor.email &&
        !facts.guarantor.email.toLowerCase().includes("prontopratica.local")
          ? facts.guarantor.email.trim()
          : undefined,
      relationship: facts.guarantor.relationship?.trim() || undefined,
      profession: facts.guarantor.profession?.trim() || undefined,
      netMonthlyIncome:
        facts.guarantor.netMonthlyIncome &&
        facts.guarantor.netMonthlyIncome > 0
          ? facts.guarantor.netMonthlyIncome
          : undefined,
      residence: gFullAddr
        ? {
            fullAddress: gFullAddr,
            street: gStreet,
            civicNumber: gCivic,
            city: gCity,
            province: gProv,
            cap: gCap,
          }
        : undefined,
      identityDocument: facts.guarantor.documentNumber?.trim()
        ? {
            type: facts.guarantor.documentType?.trim() || "CARTA_IDENTITA",
            number: facts.guarantor.documentNumber.trim(),
            issuedBy: facts.guarantor.documentIssuedBy?.trim() || "",
            issueDate: facts.guarantor.documentIssueDate?.trim() || "",
            expiryDate: facts.guarantor.documentExpiryDate?.trim() || "",
          }
        : undefined,
    };
  }

  // Regex Fallback deterministico da tutti i testi raccolti
  const allContextCombined = `${compactContext} ${app.relazioneDraftText || ""} ${app.economicNotes || ""}`;

  const phoneRegex =
    /(?:cellulare|telefono|tel|mobile|recapito)?[:\s]*((?:\+39\s*)?3\d{2}[-.\s]?\d{6,7})\b/i;
  const phoneMatch = allContextCombined.match(phoneRegex);
  const regexFoundPhone = phoneMatch
    ? phoneMatch[1]!.replace(/\s+/g, "").trim()
    : "";

  const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;
  const emailMatches = allContextCombined.match(emailRegex) || [];
  const regexFoundEmail =
    emailMatches.find(
      (e) => !e.toLowerCase().includes("prontopratica.local"),
    ) || "";

  let regexLoanAmount = 0;
  let regexPropertyAmount = 0;
  const loanMatch = allContextCombined.match(
    /(?:mutuo|importo(?:\s+richiesto|\s+mutuo)?)[^\d€]{0,25}€?\s*([0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]{2})?|[0-9]{4,7})/i,
  );
  if (loanMatch?.[1]) {
    const rawVal = loanMatch[1].replace(/\./g, "").replace(",", ".");
    const parsedVal = parseFloat(rawVal);
    if (!isNaN(parsedVal) && parsedVal > 10000) regexLoanAmount = parsedVal;
  }

  const propMatch = allContextCombined.match(
    /(?:prezzo(?:\s+acquisto|\s+immobile)?|valore(?:\s+immobile)?|compravendita)[^\d€]{0,25}€?\s*([0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]{2})?|[0-9]{4,7})/i,
  );
  if (propMatch?.[1]) {
    const rawVal = propMatch[1].replace(/\./g, "").replace(",", ".");
    const parsedVal = parseFloat(rawVal);
    if (!isNaN(parsedVal) && parsedVal > 10000) regexPropertyAmount = parsedVal;
  }

  const reqAmount =
    facts?.loan.amount ||
    app.loanAmount ||
    app.preventivoData?.loanAmount ||
    regexLoanAmount ||
    0;
  const propVal =
    facts?.property.price ||
    facts?.loan.propertyValue ||
    app.propertyAmount ||
    app.preventivoData?.propertyAmount ||
    regexPropertyAmount ||
    0;
  const ltvCalculated =
    propVal > 0 && reqAmount > 0
      ? Math.round((reqAmount / propVal) * 100)
      : app.ltvPercent
        ? Math.round(app.ltvPercent)
        : 0;

  const realApplicantEmail =
    facts?.applicant.email &&
    !facts.applicant.email.toLowerCase().includes("prontopratica.local")
      ? facts.applicant.email.trim()
      : app.clientEmail &&
          !app.clientEmail.toLowerCase().includes("prontopratica.local")
        ? app.clientEmail.trim()
        : regexFoundEmail;

  const realApplicantPhone =
    facts?.applicant.phone?.trim() ||
    app.phone?.trim() ||
    regexFoundPhone ||
    "";

  const resStreet = facts?.applicant.residenceAddress?.trim() || "";
  const resCivic = facts?.applicant.residenceCivic?.trim() || "";
  const resCity = facts?.applicant.residenceCity?.trim() || "";
  const resProv = facts?.applicant.residenceProvince?.trim() || "";
  const resCap = facts?.applicant.residenceCap?.trim() || "";
  const resFull = buildFullAddress(resStreet, resCivic, resCap, resCity, resProv);

  const dossier: PracticeMasterDossier = {
    applicant: {
      firstName: facts?.applicant.firstName?.trim() || firstNameFromCf,
      lastName: facts?.applicant.lastName?.trim() || lastNameFromCf,
      fullName:
        facts?.applicant.firstName && facts?.applicant.lastName
          ? `${facts.applicant.lastName} ${facts.applicant.firstName}`.trim()
          : primaryName,
      fiscalCode:
        facts?.applicant.fiscalCode?.trim().toUpperCase() ||
        app.clientFiscalCode ||
        "",
      gender: facts?.applicant.gender || cfDecoded.gender,
      birthDate:
        facts?.applicant.birthDate?.trim() || cfDecoded.birthDate || "",
      birthPlace:
        facts?.applicant.birthPlace?.trim() || cfDecoded.birthPlace || "",
      citizenship: facts?.applicant.citizenship?.trim() || "Italiana",
      email: realApplicantEmail,
      phone: realApplicantPhone,
      residence: {
        fullAddress: resFull,
        street: resStreet,
        civicNumber: resCivic,
        city: resCity,
        province: resProv,
        cap: resCap,
      },
      identityDocument: {
        type: facts?.applicant.documentType?.trim() || "CARTA_IDENTITA",
        number: facts?.applicant.documentNumber?.trim() || "",
        issuedBy: facts?.applicant.documentIssuedBy?.trim() || "",
        issueDate: facts?.applicant.documentIssueDate?.trim() || "",
        expiryDate: facts?.applicant.documentExpiryDate?.trim() || "",
      },
      maritalStatus:
        facts?.applicant.maritalStatus?.trim() ||
        (app.isCouple ? "Coniugato/a o Convivente" : "Celibe/Nubile"),
      maritalRegime: facts?.applicant.maritalRegime?.trim() || undefined,
      profession: facts?.applicant.profession?.trim() || undefined,
      iban: facts?.applicant.iban?.trim() || undefined,
      employment: {
        employer:
          facts?.applicant.employer?.trim() || employerFromDocs || "",
        contractType:
          facts?.applicant.contractType?.trim() ||
          app.employmentType ||
          "DIPENDENTE_INDETERMINATO",
      },
    },
    coApplicant,
    guarantor,
    property: {
      address: facts?.property.address?.trim() || "",
      civicNumber: facts?.property.civicNumber?.trim() || "",
      floor: "",
      city: facts?.property.city?.trim() || "",
      province: facts?.property.province?.trim() || "",
      cap: facts?.property.cap?.trim() || undefined,
      cadastralData: {
        foglio: facts?.property.foglio?.trim() || undefined,
        particella: facts?.property.particella?.trim() || undefined,
        subalterno: facts?.property.subalterno?.trim() || undefined,
        category: facts?.property.categoria?.trim() || undefined,
      },
      purchasePrice: propVal,
    },
    loan: {
      requestedAmount: reqAmount,
      propertyValue: propVal,
      ltvPercentage: ltvCalculated,
      durationYears:
        facts?.loan.durationYears || app.preventivoData?.durationYears || 25,
      targetBank:
        facts?.loan.bank?.trim() || app.bankName?.trim() || "",
      rateType:
        facts?.loan.rateType?.trim() ||
        app.preventivoData?.rateNote ||
        undefined,
      purpose:
        facts?.loan.purpose?.trim() ||
        app.operationType ||
        "Acquisto Prima Casa",
      isUnder36: facts?.loan.isUnder36 ?? cfDecoded.isUnder36,
      hasIseeUnder40k,
      netMonthlyIncome:
        financialResult.netMonthlyIncome ||
        facts?.applicant.netMonthlyIncome ||
        undefined,
      maxInstallment:
        financialResult.maxInstallment ||
        app.preventivoData?.monthlyInstallment ||
        undefined,
      cudGrossAnnual: financialResult.cudGrossAnnual,
    },
    operation: {
      signLocation: studioCity,
      signDate: new Date().toLocaleDateString("it-IT"),
      brokerName,
      agencyName: studioName,
    },
    extraNotesFromRelazione:
      facts?.extraNotesFromRelazione?.trim() || undefined,
    sourcesSummary: {
      hasRelazione: Boolean(app.relazioneStorageKey || app.relazioneDraftText),
      relazioneFileName: app.relazioneFileName ?? null,
      foldersRead,
      totalDocumentsRead: docs.length,
      refreshedAt: new Date().toISOString(),
    },
  };

  // Salvataggio in cache PostgreSQL (applications.preScoringData.master_dossier)
  try {
    const updatedPreScoring: PreScoringData = {
      ...(app.preScoringData ?? {
        net_monthly_income: 0,
        estimated_max_installment: 0,
        monthly_obligations: 0,
        cud_gross_annual_income: 0,
        notes: [],
      }),
      master_dossier: dossier as unknown as Record<string, unknown>,
    };

    await db
      .update(applications)
      .set({
        preScoringData: updatedPreScoring,
        updatedAt: new Date(),
      })
      .where(eq(applications.id, applicationId));

    try {
      await db.execute(
        sql`UPDATE applications SET master_dossier = ${JSON.stringify(dossier)}::jsonb WHERE id = ${applicationId}::uuid`,
      );
    } catch {}
  } catch (cacheErr) {
    console.warn(
      "Could not cache master_dossier in applications table:",
      cacheErr,
    );
  }

  return { ok: true, dossier };
}
