import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { applications, documents, users } from "@/db/schema";
import { calculateDeterministicIncome, type PayslipItem } from "@/lib/financial-calculations";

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
    email: string; // Email reale verificata da Relazione/Contatto (MAI @prontopratica.local)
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
  L219_BG: { city: "Treviglio", prov: "BG" },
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
 * Estrae l'indirizzo disaggregato (via, civico, comune, cap, prov)
 */
function parseAddress(raw: string | null | undefined): {
  fullAddress: string;
  street: string;
  civicNumber: string;
  city: string;
  province: string;
  cap: string;
} {
  const fallback = {
    fullAddress: raw || "",
    street: raw || "",
    civicNumber: "",
    city: "",
    province: "",
    cap: "",
  };

  if (!raw || !raw.trim()) return fallback;
  const text = raw.trim();

  // Es: Via Roma 12, 20065 Inzago (MI)
  const capMatch = text.match(/\b(0\d{4}|[1-9]\d{4})\b/);
  const cap = capMatch ? capMatch[1] : "";

  const provMatch = text.match(/\(([A-Z]{2})\)/) || text.match(/\b([A-Z]{2})\s*$/);
  const province = provMatch ? provMatch[1] : "";

  // Civic number
  const civicMatch = text.match(/(?:,\s*|\s+n\.?\s*|\s+civico\s*|\s+)(\d+[a-zA-Z]?)(?:\/|\s|$|,)/i);
  const civicNumber = civicMatch ? civicMatch[1] : "";

  // Split per comune
  let city = "";
  let street = text;

  if (text.includes(",")) {
    const parts = text.split(",");
    street = parts[0].trim();
    if (parts.length > 1) {
      city = parts[1].replace(cap, "").replace(/\([A-Z]{2}\)/g, "").trim();
    }
  }

  return {
    fullAddress: text,
    street,
    civicNumber,
    city,
    province,
    cap,
  };
}

/**
 * Step 1: Master Dossier Aggregator
 * Costruisce l'oggetto PracticeMasterDossier interrogando direttamente PostgreSQL
 */
export async function buildPracticeMasterDossier(
  applicationId: string,
): Promise<{ ok: true; dossier: PracticeMasterDossier } | { ok: false; error: string }> {
  const [app] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);

  if (!app) {
    return { ok: false, error: "Pratica non trovata in archivio" };
  }

  // Broker assegnato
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

  // Documenti della pratica con dati estratti
  const docs = await db
    .select({
      id: documents.id,
      documentType: documents.documentType,
      rawFileName: documents.rawFileName,
      renamedFileName: documents.renamedFileName,
      storageSubfolder: documents.storageSubfolder,
      extractedData: documents.extractedData,
      customLabel: documents.customLabel,
    })
    .from(documents)
    .where(
      and(
        eq(documents.applicationId, applicationId),
        eq(documents.filePurged, false),
      ),
    );

  // 1. Email reale (MAI @prontopratica.local)
  let realEmail = "";
  if (app.clientEmail && !app.clientEmail.toLowerCase().includes("@prontopratica.local")) {
    realEmail = app.clientEmail.trim();
  }

  // 2. Cellulare reale
  let realPhone = app.phone?.trim() || "";

  // Dati Richiedente dal Codice Fiscale
  const cfDecoded = decodeFiscalCodeDetails(app.clientFiscalCode);
  const nameParts = app.clientName.trim().split(/\s+/);
  const firstName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : nameParts[0];
  const lastName = nameParts.length > 1 ? nameParts[0] : "";

  // Dati Anagrafici e di Residenza da raccogliere da Documenti
  let birthPlace = cfDecoded.birthPlace || "";
  let citizenship = "Italiana";
  let maritalStatus = app.isCouple ? "Coniugato/a o Convivente" : "Celibe/Nubile";

  let residenceStreet = "";
  let residenceCivic = "";
  let residenceCity = cfDecoded.birthPlace || "";
  let residenceProv = cfDecoded.birthProvince || "";
  let residenceCap = "";
  let residenceFull = "";

  // Dati Documento Identità
  let idDocType = "CARTA_IDENTITA";
  let idDocNumber = "";
  let idDocIssuedBy = `COMUNE DI ${cfDecoded.birthPlace || "INZAGO"}`;
  let idDocIssueDate = "";
  let idDocExpiryDate = "";

  // Lavoro e Datore
  let employer = "";
  const contractType = app.employmentType || "DIPENDENTE_INDETERMINATO";

  // Dati Immobile
  let propertyAddress = "";
  let propertyCivic = "";
  let propertyFloor = "";
  let propertyCity = "";
  let propertyProvince = "";
  let cadFoglio = "";
  let cadParticella = "";
  let cadSub = "";
  let cadCat = "A/2";

  // Dati Mutuo & ISEE
  let hasIseeUnder40k = false;
  let targetBank = app.bankName || "Euroansa Partner";
  let loanPurpose = app.operationType || "Acquisto Prima Casa";
  let durationYears = 25;

  // Raccogli ed estrai da tutti i file
  const payslipsForCalc: PayslipItem[] = [];
  let cudGross = 0;

  for (const d of docs) {
    const ext = d.extractedData;
    const lowerName = (d.renamedFileName || d.rawFileName).toLowerCase();
    const subfolder = (d.storageSubfolder || "").toUpperCase();

    if (!ext) continue;

    // Check email e phone se non ancora trovati
    if (!realEmail && ext.propertyDetail) {
      const emailM = ext.propertyDetail.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      if (emailM && !emailM[0].includes("prontopratica.local")) {
        realEmail = emailM[0];
      }
    }
    if (!realPhone && ext.propertyDetail) {
      const phoneM = ext.propertyDetail.match(/(?:\+39\s*)?(?:3\d{2}[-\s]?\d{6,7})/);
      if (phoneM) {
        realPhone = phoneM[0].replace(/\s+/g, "");
      }
    }

    // Carta d'identità / Passaporto
    if (
      d.documentType === "CARTA_IDENTITA" ||
      d.documentType === "PASSAPORTO" ||
      d.documentType === "PERMESSO_SOGGIORNO"
    ) {
      idDocType = d.documentType === "PASSAPORTO" ? "PASSAPORTO" : "CARTA_IDENTITA";
      if (ext.expiryDate) idDocExpiryDate = ext.expiryDate;

      // Se c'è luogo o autorità
      if (ext.bankName && !ext.bankName.includes("Banca")) {
        idDocIssuedBy = ext.bankName.toUpperCase().includes("COMUNE")
          ? ext.bankName
          : `COMUNE DI ${ext.bankName}`;
      } else if (!idDocIssuedBy) {
        idDocIssuedBy = "COMUNE";
      }

      // Estrai eventuale numero documento da propertyDetail o note
      if (ext.propertyDetail) {
        const docNumMatch = ext.propertyDetail.match(/\b([A-Z]{2}\d{5,7}[A-Z]|\d{7,8}[A-Z]?)\b/i);
        if (docNumMatch) idDocNumber = docNumMatch[1].toUpperCase();

        const birthPlaceMatch = ext.propertyDetail.match(/(?:nato|nata)\s+a\s+([A-Za-z\s']+?)(?:\s+il|\s*\(|,)/i);
        if (birthPlaceMatch) birthPlace = birthPlaceMatch[1].trim();
      }

      // Se expiryDate è presente (es. 10 anni durata standard in Italia)
      if (ext.expiryDate && !idDocIssueDate) {
        const parts = ext.expiryDate.split("/");
        if (parts.length === 3) {
          const expYear = parseInt(parts[2], 10);
          if (!isNaN(expYear)) {
            idDocIssueDate = `${parts[0]}/${parts[1]}/${expYear - 10}`;
          }
        }
      }
    }

    // Stato di Famiglia / Certificato Residenza
    if (
      d.documentType === "STATO_FAMIGLIA" ||
      d.documentType === "CERTIFICATO_RESIDENZA" ||
      lowerName.includes("residenza") ||
      lowerName.includes("stato_famiglia")
    ) {
      if (ext.propertyDetail) {
        const parsedRes = parseAddress(ext.propertyDetail);
        if (parsedRes.street) residenceStreet = parsedRes.street;
        if (parsedRes.civicNumber) residenceCivic = parsedRes.civicNumber;
        if (parsedRes.city) residenceCity = parsedRes.city;
        if (parsedRes.province) residenceProv = parsedRes.province;
        if (parsedRes.cap) residenceCap = parsedRes.cap;
        residenceFull = parsedRes.fullAddress;
      }
    }

    // Immobile / Catasto / Proposta
    if (
      subfolder === "IMMOBILE" ||
      d.documentType === "SCHEDE_CATASTALI" ||
      d.documentType === "PRELIMINARE_COMPRAVENDITA" ||
      d.documentType === "ATTO_IMMOBILE" ||
      lowerName.includes("visura") ||
      lowerName.includes("catast") ||
      lowerName.includes("proposta")
    ) {
      if (ext.propertyDetail) {
        const parsedProp = parseAddress(ext.propertyDetail);
        if (parsedProp.street && !propertyAddress) propertyAddress = parsedProp.street;
        if (parsedProp.civicNumber && !propertyCivic) propertyCivic = parsedProp.civicNumber;
        if (parsedProp.city && !propertyCity) propertyCity = parsedProp.city;
        if (parsedProp.province && !propertyProvince) propertyProvince = parsedProp.province;

        // Dati catastali
        const foglioM = ext.propertyDetail.match(/foglio\s*[:\.]?\s*(\d+)/i);
        if (foglioM) cadFoglio = foglioM[1];

        const partM = ext.propertyDetail.match(/(?:particella|part|mappale|map)\s*[:\.]?\s*(\d+)/i);
        if (partM) cadParticella = partM[1];

        const subM = ext.propertyDetail.match(/sub(?:alterno)?\s*[:\.]?\s*(\d+)/i);
        if (subM) cadSub = subM[1];

        const catM = ext.propertyDetail.match(/(?:cat|categoria)\s*[:\.]?\s*([A-Z]\/\d+)/i);
        if (catM) cadCat = catM[1];

        const pianoM = ext.propertyDetail.match(/(?:piano|p\.)\s*[:\.]?\s*([T1-9S]+)/i);
        if (pianoM) propertyFloor = pianoM[1];
      }
    }

    // Lavoro & Reddito
    if (d.documentType.startsWith("BUSTA_PAGA") || d.documentType === "CEDOLINO_PENSIONE") {
      if (typeof ext.netSalary === "number") {
        payslipsForCalc.push({
          netSalary: ext.netSalary,
          referenceMonth: ext.referenceMonth,
          loanDeductions: ext.loanDeductions,
        });
      }
      if (ext.bankName && !employer) {
        employer = ext.bankName;
      }
    }

    if (
      (d.documentType === "MODELLO_CUD" ||
        d.documentType === "CUD_730" ||
        d.documentType === "MODELLO_730") &&
      typeof ext.grossIncomeAnnual === "number"
    ) {
      cudGross = Math.max(cudGross, ext.grossIncomeAnnual);
    }

    // ISEE
    if (d.documentType === "ISEE") {
      if (typeof ext.grossIncomeAnnual === "number" && ext.grossIncomeAnnual <= 40000) {
        hasIseeUnder40k = true;
      }
    }
  }

  // Integrazione motore finanziario deterministico
  const scoringData = app.preScoringData;
  const financialResult = calculateDeterministicIncome({
    payslips: payslipsForCalc,
    cudGrossAnnual: scoringData?.cud_gross_annual_income || cudGross,
    monthlyObligations: scoringData?.monthly_obligations,
  });

  // Calcolo LTV
  const requestedAmount = app.loanAmount || 0;
  const propertyValue = app.propertyAmount || 0;
  const ltvPercentage =
    propertyValue > 0
      ? Math.round((requestedAmount / propertyValue) * 100)
      : app.ltvPercent
        ? Math.round(app.ltvPercent)
        : 0;

  if (app.preventivoData?.durationYears) {
    durationYears = app.preventivoData.durationYears;
  }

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
      phone: undefined,
      email: undefined,
    };
  }

  const dossier: PracticeMasterDossier = {
    applicant: {
      firstName,
      lastName,
      fullName: app.clientName,
      fiscalCode: app.clientFiscalCode || "",
      gender: cfDecoded.gender,
      birthDate: cfDecoded.birthDate || "",
      birthPlace: birthPlace || residenceCity || "Milano",
      citizenship,
      email: realEmail,
      phone: realPhone,
      residence: {
        fullAddress: residenceFull || `${residenceStreet} ${residenceCivic}, ${residenceCity} (${residenceProv})`.trim(),
        street: residenceStreet || "Via Principale",
        civicNumber: residenceCivic || "1",
        city: residenceCity || birthPlace || "Milano",
        province: residenceProv || "MI",
        cap: residenceCap || "20065",
      },
      identityDocument: {
        type: idDocType,
        number: idDocNumber || "CA00000AA",
        issuedBy: idDocIssuedBy || "COMUNE",
        issueDate: idDocIssueDate || "01/01/2020",
        expiryDate: idDocExpiryDate || "01/01/2030",
      },
      maritalStatus,
      employment: {
        employer: employer || "Dipendente",
        contractType,
      },
    },
    coApplicant,
    property: {
      address: propertyAddress || residenceStreet || "Via dell'Immobile",
      civicNumber: propertyCivic || "1",
      floor: propertyFloor || "1",
      city: propertyCity || residenceCity || "Inzago",
      province: propertyProvince || residenceProv || "MI",
      cadastralData: {
        foglio: cadFoglio || undefined,
        particella: cadParticella || undefined,
        subalterno: cadSub || undefined,
        category: cadCat || "A/2",
      },
      purchasePrice: propertyValue,
    },
    loan: {
      requestedAmount,
      propertyValue,
      ltvPercentage,
      durationYears,
      targetBank,
      purpose: loanPurpose,
      isUnder36: cfDecoded.isUnder36,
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

  return { ok: true, dossier };
}
