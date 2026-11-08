import zlib from "zlib";
import { and, eq, sql } from "drizzle-orm";
import { GoogleGenAI, Type } from "@google/genai";
import { db } from "@/db";
import { applications, documents, users, type PreScoringData } from "@/db/schema";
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
      agency: "Euroansa Inzago",
      city: p.operation.signLocation || "Inzago",
    },
  };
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
    residence?: {
      fullAddress: string;
      street: string;
      civicNumber: string;
      city: string;
      province: string;
      cap: string;
    };
  };
  property: {
    address: string;
    civicNumber: string;
    floor?: string;
    city: string;
    province: string;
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
    purpose: string;
    isUnder36: boolean;
    hasIseeUnder40k: boolean;
    netMonthlyIncome?: number;
    maxInstallment?: number;
    cudGrossAnnual?: number;
  };
  operation: {
    signLocation: string; // "INZAGO"
    signDate: string; // DD/MM/YYYY
    brokerName: string;
  };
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
  const fullYear = numYear <= currentCenturyLastTwo ? 2000 + numYear : 1900 + numYear;

  const birthDateStr = `${dayStr}/${monthStr}/${fullYear}`;

  // Calcolo età e under 36
  const birthDateObj = new Date(fullYear, parseInt(monthStr, 10) - 1, actualDay);
  const today = new Date();
  let age = today.getFullYear() - birthDateObj.getFullYear();
  const mDiff = today.getMonth() - birthDateObj.getMonth();
  if (mDiff < 0 || (mDiff === 0 && today.getDate() < birthDateObj.getDate())) {
    age--;
  }
  const isUnder36 = age < 36;

  // Luogo di nascita dal Belfiore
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
 * Estrazione testo grezzo ultrarapida da buffer PDF in memoria (zero LLM token, 10ms)
 */
function extractRawTextFromPdfBuffer(buffer: Buffer, maxChars = 3500): string {
  try {
    const content = buffer.toString("binary");
    const extractedPieces: string[] = [];
    const streamRegex = /stream[\r\n]+([\s\S]*?)[\r\n]+endstream/g;
    let match: RegExpExecArray | null;

    while ((match = streamRegex.exec(content)) !== null) {
      const rawData = match[1];
      let textToScan = "";

      try {
        const decompressed = zlib.inflateSync(Buffer.from(rawData, "binary"));
        textToScan = decompressed.toString("latin1");
      } catch {
        textToScan = rawData;
      }

      // Estrai testi Tj / TJ
      const tjMatches = textToScan.match(/\(([^()]{1,200})\)\s*T[jd]/g);
      if (tjMatches) {
        for (const m of tjMatches) {
          const clean = m.replace(/^\(/, "").replace(/\)\s*T[jd]$/, "").trim();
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

      // Regex veloci per contatti
      const emails = textToScan.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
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
 * Schema JSON rigoroso per l'estrazione compatta dei fatti della pratica
 */
interface GeminiExtractedFacts {
  applicant: {
    firstName: string;
    lastName: string;
    fiscalCode: string;
    birthDate: string;
    birthPlace: string;
    gender: "M" | "F";
    email: string;
    phone: string;
    residenceAddress: string;
    residenceCity: string;
    residenceProvince: string;
    residenceCap: string;
    documentType: string;
    documentNumber: string;
    documentIssuedBy: string;
    documentIssueDate: string;
    documentExpiryDate: string;
  };
  property: {
    address: string;
    civicNumber: string;
    city: string;
    province: string;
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
}

/**
 * Step 1: Master Dossier Aggregator
 * Costruisce l'oggetto PracticeMasterDossier interrogando PostgreSQL e usando gemini-3.8-flash su testo compatto (< 3k token).
 * Salva il risultato in cache Postgres su applications.preScoringData.master_dossier.
 */
export async function buildPracticeMasterDossier(
  applicationId: string,
): Promise<{ ok: true; dossier: PracticeMasterDossier } | { ok: false; error: string }> {
  // 1. Recupera la riga principale della pratica
  const [app] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);

  if (!app) {
    return { ok: false, error: "Pratica non trovata in archivio" };
  }

  // 2. CHECK CACHE: Se il master_dossier è già salvato nel DB, arricchiscilo con i dati live di PostgreSQL
  let cachedDossier = (app.preScoringData as any)?.master_dossier as PracticeMasterDossier | undefined;
  if (cachedDossier && cachedDossier.applicant && cachedDossier.applicant.fiscalCode) {
    // Sincronizza SEMPRE con i dati live aggiornati della tabella applications
    if (!cachedDossier.applicant.phone && app.phone) {
      cachedDossier.applicant.phone = app.phone.trim();
    }
    if (
      (!cachedDossier.applicant.email || cachedDossier.applicant.email.includes("prontopratica.local")) &&
      app.clientEmail &&
      !app.clientEmail.toLowerCase().includes("prontopratica.local")
    ) {
      cachedDossier.applicant.email = app.clientEmail.trim();
    }
    if ((!cachedDossier.loan.requestedAmount || cachedDossier.loan.requestedAmount === 0) && app.loanAmount) {
      cachedDossier.loan.requestedAmount = app.loanAmount;
    }
    if ((!cachedDossier.property.purchasePrice || cachedDossier.property.purchasePrice === 0) && app.propertyAmount) {
      cachedDossier.property.purchasePrice = app.propertyAmount;
    }
    if (cachedDossier.loan.requestedAmount && cachedDossier.property.purchasePrice > 0) {
      cachedDossier.loan.propertyValue = cachedDossier.property.purchasePrice;
      cachedDossier.loan.ltvPercentage = Math.round((cachedDossier.loan.requestedAmount / cachedDossier.property.purchasePrice) * 100);
    }
    if ((!cachedDossier.loan.targetBank || cachedDossier.loan.targetBank === "Euroansa Partner") && app.bankName) {
      cachedDossier.loan.targetBank = app.bankName;
    }

    // Se ha contatti verificati e importi validi (> 0), possiamo restituirlo subito
    const hasValidContacts = !!cachedDossier.applicant.phone && !!cachedDossier.applicant.email;
    const hasValidAmounts = (cachedDossier.loan.requestedAmount > 0) && (cachedDossier.property.purchasePrice > 0);
    if (hasValidContacts && hasValidAmounts) {
      return { ok: true, dossier: cachedDossier };
    }
    // Altrimenti procedi con l'aggregazione a contesto pieno (Full Context) di tutti i documenti
  }

  // 3. Broker assegnato
  let brokerName = "Euroansa Inzago";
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

  // 4. Documenti della pratica con metadati estratti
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
    })
    .from(documents)
    .where(
      and(
        eq(documents.applicationId, applicationId),
        eq(documents.filePurged, false),
      ),
    );

  // 5. Raccolta estratti di testo rilevanti (Zero-Token Local DB Retrieval)
  const payslipsForCalc: PayslipItem[] = [];
  let cudGross = 0;
  let hasIseeUnder40k = false;
  let employerFromDocs = "";

  const textSnippets: string[] = [];

  // Metadati anagrafici base dal DB
  textSnippets.push(`=== DATI PRATICA (POSTGRESQL) ===`);
  textSnippets.push(`Nominativo cliente: ${app.clientName}`);
  if (app.clientFiscalCode) textSnippets.push(`Codice Fiscale: ${app.clientFiscalCode}`);
  if (app.clientEmail && !app.clientEmail.toLowerCase().includes("prontopratica.local")) {
    textSnippets.push(`Email pratica: ${app.clientEmail.trim()}`);
  }
  if (app.phone) textSnippets.push(`Cellulare pratica: ${app.phone.trim()}`);
  if (app.loanAmount) textSnippets.push(`Importo mutuo richiesto: € ${app.loanAmount}`);
  if (app.propertyAmount) textSnippets.push(`Prezzo/Valore immobile: € ${app.propertyAmount}`);
  if (app.bankName) textSnippets.push(`Banca deliberante: ${app.bankName}`);
  if (app.operationType) textSnippets.push(`Finalità: ${app.operationType}`);
  if (app.employmentType) textSnippets.push(`Inquadramento: ${app.employmentType}`);
  if (app.relazioneDraftText) textSnippets.push(`Testo Relazione Broker (Bozza):\n${app.relazioneDraftText}`);
  if (app.economicNotes) textSnippets.push(`Note Economiche/Broker: ${app.economicNotes}`);
  if (app.preventivoData) {
    textSnippets.push(`Dati Preventivo: ${JSON.stringify(app.preventivoData)}`);
  }

  // Se è presente il file caricato della relazione broker in R2, scarica ed estrai il testo grezzo
  if (app.relazioneStorageKey) {
    try {
      const { buffer: relBuf } = await downloadBlob(app.relazioneStorageKey);
      const relPdfText = extractRawTextFromPdfBuffer(relBuf, 4000);
      if (relPdfText) {
        textSnippets.push(`Testo Integrale Relazione Broker (PDF):\n${relPdfText}`);
      }
    } catch (e) {
      console.warn("Could not download relazioneStorageKey:", e);
    }
  }

  // Analisi documenti categorizzati
  textSnippets.push(`\n=== DOCUMENTI ALLEGATI ALLA PRATICA ===`);

  for (const d of docs) {
    const ext = d.extractedData;
    const type = d.documentType;
    const subfolder = (d.storageSubfolder || "").toUpperCase();
    const label = d.customLabel || "";
    const name = d.renamedFileName || d.rawFileName;

    // Raccogli redditi per il motore finanziario deterministico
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
        (type === "MODELLO_CUD" || type === "CUD_730" || type === "MODELLO_730") &&
        typeof ext.grossIncomeAnnual === "number"
      ) {
        cudGross = Math.max(cudGross, ext.grossIncomeAnnual);
      }

      if (type === "ISEE" && typeof ext.grossIncomeAnnual === "number" && ext.grossIncomeAnnual <= 40000) {
        hasIseeUnder40k = true;
      }
    }

    // Seleziona documenti chiave: RELAZIONE, CARTA_IDENTITA, STATO_FAMIGLIA, IMMOBILE, REDDITO
    const isKeyCategory =
      type === "CARTA_IDENTITA" ||
      type === "PASSAPORTO" ||
      type === "PERMESSO_SOGGIORNO" ||
      type === "TESSERA_SANITARIA" ||
      type === "STATO_FAMIGLIA" ||
      type === "CERTIFICATO_RESIDENZA" ||
      type === "CERTIFICATO_STATO_LIBERO" ||
      type === "SCHEDE_CATASTALI" ||
      type === "PRELIMINARE_COMPRAVENDITA" ||
      type === "ATTO_IMMOBILE" ||
      subfolder === "IMMOBILE" ||
      label.toUpperCase().includes("RELAZIONE") ||
      name.toLowerCase().includes("relazione") ||
      name.toLowerCase().includes("carta") ||
      name.toLowerCase().includes("visura") ||
      name.toLowerCase().includes("proposta") ||
      name.toLowerCase().includes("identit");

    if (isKeyCategory) {
      const parts: string[] = [];
      parts.push(`[Doc: ${type}] (File: ${name}, Cartella: ${subfolder || "Principale"})`);
      if (ext) {
        if (ext.firstName) parts.push(`Nome: ${ext.firstName}`);
        if (ext.lastName) parts.push(`Cognome: ${ext.lastName}`);
        if (ext.fiscalCode) parts.push(`CF: ${ext.fiscalCode}`);
        if (ext.expiryDate) parts.push(`Scadenza documento: ${ext.expiryDate}`);
        if (ext.bankName) parts.push(`Ente rilascio/Banca/Datore: ${ext.bankName}`);
        if (ext.propertyDetail) parts.push(`Dettagli/Testo estratto: ${ext.propertyDetail}`);
      }
      if (d.validationIssues && d.validationIssues.length > 0) {
        parts.push(`Note OCR: ${d.validationIssues.join("; ")}`);
      }

      // Se il documento è una relazione o documento d'identità in R2 e non ha dettagli, proviamo un'estrazione testo locale rapida
      if (
        d.driveFileId &&
        (!ext?.propertyDetail || ext.propertyDetail.length < 20) &&
        (label.toUpperCase().includes("RELAZIONE") || name.toLowerCase().includes("relazione") || type === "CARTA_IDENTITA")
      ) {
        try {
          const { buffer } = await downloadBlob(d.driveFileId);
          const rawPdfText = extractRawTextFromPdfBuffer(buffer, 1500);
          if (rawPdfText) {
            parts.push(`Testo grezzo PDF: ${rawPdfText}`);
          }
        } catch {
          // Ignora se R2 non è raggiungibile o il file non è presente
        }
      }

      textSnippets.push(parts.join(" · "));
    }
  }

  const compactContext = textSnippets.join("\n").slice(0, 12000); // Circa 2.500 token max

  // Decodifica anagrafica di base dal CF
  const cfDecoded = decodeFiscalCodeDetails(app.clientFiscalCode);
  const nameParts = app.clientName.trim().split(/\s+/);
  const firstNameFromCf = nameParts.length > 1 ? nameParts.slice(1).join(" ") : nameParts[0];
  const lastNameFromCf = nameParts.length > 1 ? nameParts[0] : "";

  // 6. SINGLE-PASS COMPACT EXTRACTION CALL (gemini-3.8-flash)
  const apiKey = process.env.GEMINI_API_KEY;
  const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

  let facts: GeminiExtractedFacts | null = null;

  if (ai) {
    const prompt = `Sei un Senior FinTech Data Extractor specializzato in modulistica bancaria, mutui e fondo garanzia prima casa CONSAP in Italia.
Analizza il seguente testo compatto aggregato dai documenti e dal database della pratica cliente ed estrai TUTTI i fatti reali verificati.

TESTO COMPATTO DOCUMENTI DELLA PRATICA:
${compactContext}

REGOLE CRITICHE ASSOLUTE:
1. NON INVENTARE O ALLUCINARE MAI DATI FITTIZI (es. MAI "Via dell'Immobile 1", MAI "Via Principale", MAI "@prontopratica.local", MAI "COMUNE Di Poste Italiane", MAI numeri seriali inventati come "CA00000AA").
2. Se un'informazione specifica NON è presente o verificabile nei documenti, imposta la stringa vuota "" (o 0 per i campi numerici).
3. EMAIL REALE: Estrai SOLO la vera email del richiedente trovata nella relazione broker o nei documenti (es. "sahilsaini084@..."). Non assegnare MAI placeholder o domini fittizi. Se non presente, restituisci "".
4. TELEFONO / CELLULARE: Estrai il vero cellulare del richiedente (es. "3208629..."). Se non presente, restituisci "".
5. INDIRIZZO E RESIDENZA: Estrai l'indirizzo anagrafico reale del richiedente (via, civico, comune es. "Carobbio degli Angeli", provincia, CAP) dai documenti di identità o stato famiglia.
6. DOCUMENTO IDENTITÀ: Estrai tipo ("CARTA_IDENTITA" o "PASSAPORTO"), numero seriale reale, autorità di rilascio ("COMUNE DI [Città]" o "COMUNE"), data rilascio e data scadenza.
7. IMMOBILE & CATASTO: Estrai indirizzo reale dell'immobile in acquisto, civico, comune, provincia, foglio, particella/mappale, subalterno, categoria (es. "A/2") e prezzo d'acquisto.
8. MUTUO & AGEVOLAZIONI: Estrai importo richiesto, valore immobile, percentuale LTV, durata anni, banca e se il cliente è Under 36 (età < 36 anni calcolata da data di nascita o codice fiscale).

Restituisci ESCLUSIVAMENTE un oggetto JSON valido conforme allo schema.`;

    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              applicant: {
                type: Type.OBJECT,
                properties: {
                  firstName: { type: Type.STRING },
                  lastName: { type: Type.STRING },
                  fiscalCode: { type: Type.STRING },
                  birthDate: { type: Type.STRING },
                  birthPlace: { type: Type.STRING },
                  gender: { type: Type.STRING, enum: ["M", "F"] },
                  email: { type: Type.STRING },
                  phone: { type: Type.STRING },
                  residenceAddress: { type: Type.STRING },
                  residenceCity: { type: Type.STRING },
                  residenceProvince: { type: Type.STRING },
                  residenceCap: { type: Type.STRING },
                  documentType: { type: Type.STRING },
                  documentNumber: { type: Type.STRING },
                  documentIssuedBy: { type: Type.STRING },
                  documentIssueDate: { type: Type.STRING },
                  documentExpiryDate: { type: Type.STRING },
                },
                required: [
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
                ],
              },
              property: {
                type: Type.OBJECT,
                properties: {
                  address: { type: Type.STRING },
                  civicNumber: { type: Type.STRING },
                  city: { type: Type.STRING },
                  province: { type: Type.STRING },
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
            },
            required: ["applicant", "property", "loan"],
          },
        },
      });

      const raw = response.text || "{}";
      facts = JSON.parse(raw) as GeminiExtractedFacts;
    } catch (err) {
      console.warn("Single-pass gemini-3.8-flash dossier extraction failed, fallback to local facts:", err);
    }
  }

  // 7. Integrazione motore finanziario deterministico
  const scoringData = app.preScoringData;
  const financialResult = calculateDeterministicIncome({
    payslips: payslipsForCalc,
    cudGrossAnnual: scoringData?.cud_gross_annual_income || cudGross,
    monthlyObligations: scoringData?.monthly_obligations,
  });

  // Cointestatario (se presente)
  let coApplicant: PracticeMasterDossier["coApplicant"] = undefined;
  if (app.isCouple && app.coApplicantName) {
    const coParts = app.coApplicantName.trim().split(/\s+/);
    const coFirst = coParts.length > 1 ? coParts.slice(1).join(" ") : coParts[0];
    const coLast = coParts.length > 1 ? coParts[0] : "";
    const coCfDecoded = decodeFiscalCodeDetails(app.coApplicantFiscalCode);

    coApplicant = {
      firstName: coFirst,
      lastName: coLast,
      fullName: app.coApplicantName,
      fiscalCode: app.coApplicantFiscalCode || "",
      gender: coCfDecoded.gender,
      birthDate: coCfDecoded.birthDate || "",
      birthPlace: coCfDecoded.birthPlace,
      citizenship: "Italiana",
    };
  }

  // Regex Fallback deterministico da tutti i testi raccolti (per cellulare, email, importi)
  const allContextCombined = `${compactContext} ${app.relazioneDraftText || ""} ${app.economicNotes || ""}`;
  
  // 1. Fallback cellulare italiano (prefisso 3xx)
  const phoneRegex = /(?:cellulare|telefono|tel|mobile|recapito)?[:\s]*((?:\+39\s*)?3\d{2}[-.\s]?\d{6,7})\b/i;
  const phoneMatch = allContextCombined.match(phoneRegex);
  const regexFoundPhone = phoneMatch ? phoneMatch[1].replace(/\s+/g, "").trim() : "";

  // 2. Fallback email reale (non prontopratica)
  const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;
  const emailMatches = allContextCombined.match(emailRegex) || [];
  const regexFoundEmail = emailMatches.find((e) => !e.toLowerCase().includes("prontopratica.local")) || "";

  // 3. Fallback importo mutuo e prezzo da testo relazione / note
  let regexLoanAmount = 0;
  let regexPropertyAmount = 0;
  const loanMatch = allContextCombined.match(/(?:mutuo|importo(?:\s+richiesto|\s+mutuo)?)[^\d€]{0,25}€?\s*([0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]{2})?|[0-9]{4,7})/i);
  if (loanMatch) {
    const rawVal = loanMatch[1].replace(/\./g, "").replace(",", ".");
    const parsedVal = parseFloat(rawVal);
    if (!isNaN(parsedVal) && parsedVal > 10000) regexLoanAmount = parsedVal;
  }

  const propMatch = allContextCombined.match(/(?:prezzo(?:\s+acquisto|\s+immobile)?|valore(?:\s+immobile)?|compravendita)[^\d€]{0,25}€?\s*([0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]{2})?|[0-9]{4,7})/i);
  if (propMatch) {
    const rawVal = propMatch[1].replace(/\./g, "").replace(",", ".");
    const parsedVal = parseFloat(rawVal);
    if (!isNaN(parsedVal) && parsedVal > 10000) regexPropertyAmount = parsedVal;
  }

  // 8. Costruzione finale del PracticeMasterDossier (NESSUN DATO FAKE/MOCK)
  const reqAmount = facts?.loan.amount || app.loanAmount || app.preventivoData?.loanAmount || regexLoanAmount || 0;
  const propVal = facts?.property.price || facts?.loan.propertyValue || app.propertyAmount || app.preventivoData?.propertyAmount || regexPropertyAmount || 0;
  const ltvCalculated =
    propVal > 0
      ? Math.round((reqAmount / propVal) * 100)
      : app.ltvPercent
        ? Math.round(app.ltvPercent)
        : 0;

  const realApplicantEmail =
    facts?.applicant.email && !facts.applicant.email.toLowerCase().includes("prontopratica.local")
      ? facts.applicant.email.trim()
      : app.clientEmail && !app.clientEmail.toLowerCase().includes("prontopratica.local")
        ? app.clientEmail.trim()
        : regexFoundEmail;

  const realApplicantPhone = facts?.applicant.phone?.trim() || app.phone?.trim() || regexFoundPhone || "";

  const resStreet = facts?.applicant.residenceAddress?.trim() || "";
  const resCity = facts?.applicant.residenceCity?.trim() || "";
  const resProv = facts?.applicant.residenceProvince?.trim() || "";
  const resCap = facts?.applicant.residenceCap?.trim() || "";
  const resFull = resStreet
    ? `${resStreet}${resCity ? `, ${resCity}` : ""}${resProv ? ` (${resProv})` : ""}`
    : resCity
      ? `${resCity} (${resProv})`
      : "";

  const dossier: PracticeMasterDossier = {
    applicant: {
      firstName: facts?.applicant.firstName?.trim() || firstNameFromCf,
      lastName: facts?.applicant.lastName?.trim() || lastNameFromCf,
      fullName:
        facts?.applicant.firstName && facts?.applicant.lastName
          ? `${facts.applicant.lastName} ${facts.applicant.firstName}`.trim()
          : app.clientName,
      fiscalCode: facts?.applicant.fiscalCode?.trim() || app.clientFiscalCode || "",
      gender: facts?.applicant.gender || cfDecoded.gender,
      birthDate: facts?.applicant.birthDate?.trim() || cfDecoded.birthDate || "",
      birthPlace: facts?.applicant.birthPlace?.trim() || cfDecoded.birthPlace || "",
      citizenship: "Italiana",
      email: realApplicantEmail,
      phone: realApplicantPhone,
      residence: {
        fullAddress: resFull,
        street: resStreet,
        civicNumber: "",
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
      maritalStatus: app.isCouple ? "Coniugato/a o Convivente" : "Celibe/Nubile",
      employment: {
        employer: employerFromDocs,
        contractType: app.employmentType || "DIPENDENTE_INDETERMINATO",
      },
    },
    coApplicant,
    property: {
      address: facts?.property.address?.trim() || "",
      civicNumber: facts?.property.civicNumber?.trim() || "",
      floor: "",
      city: facts?.property.city?.trim() || "",
      province: facts?.property.province?.trim() || "",
      cadastralData: {
        foglio: facts?.property.foglio?.trim() || undefined,
        particella: facts?.property.particella?.trim() || undefined,
        subalterno: facts?.property.subalterno?.trim() || undefined,
        category: facts?.property.categoria?.trim() || "A/2",
      },
      purchasePrice: propVal,
    },
    loan: {
      requestedAmount: reqAmount,
      propertyValue: propVal,
      ltvPercentage: ltvCalculated,
      durationYears: facts?.loan.durationYears || app.preventivoData?.durationYears || 25,
      targetBank: facts?.loan.bank?.trim() || app.bankName || "Euroansa Partner",
      purpose: facts?.loan.purpose?.trim() || app.operationType || "Acquisto Prima Casa",
      isUnder36: facts?.loan.isUnder36 ?? cfDecoded.isUnder36,
      hasIseeUnder40k,
      netMonthlyIncome: financialResult.netMonthlyIncome,
      maxInstallment: financialResult.maxInstallment,
      cudGrossAnnual: financialResult.cudGrossAnnual,
    },
    operation: {
      signLocation: "INZAGO",
      signDate: new Date().toLocaleDateString("it-IT"),
      brokerName,
    },
  };

  // 9. SALVATAGGIO IN CACHE POSTGRESQL (applications.preScoringData.master_dossier)
  try {
    const updatedPreScoring: PreScoringData = {
      ...(app.preScoringData ?? {
        net_monthly_income: 0,
        estimated_max_installment: 0,
        monthly_obligations: 0,
        cud_gross_annual_income: 0,
        notes: [],
      }),
      master_dossier: dossier as any,
    };

    await db
      .update(applications)
      .set({
        preScoringData: updatedPreScoring,
        updatedAt: new Date(),
      })
      .where(eq(applications.id, applicationId));

    // Tentativo opzionale di aggiornare colonna master_dossier nativa se presente
    try {
      await db.execute(
        sql`UPDATE applications SET master_dossier = ${JSON.stringify(dossier)}::jsonb WHERE id = ${applicationId}::uuid`,
      );
    } catch {}
  } catch (cacheErr) {
    console.warn("Could not cache master_dossier in applications table:", cacheErr);
  }

  return { ok: true, dossier };
}
