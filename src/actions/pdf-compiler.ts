"use server";

import { and, eq } from "drizzle-orm";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFRadioGroup,
} from "pdf-lib";
import { GoogleGenAI, Type } from "@google/genai";
import { db } from "@/db";
import { applications, documents, type ApplicationStatus } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { APPLICATION_STATUS_LABELS } from "@/lib/config/documents";
import { calculateDeterministicIncome, type PayslipItem } from "@/lib/financial-calculations";

export interface ClientFolderSummary {
  id: string;
  clientName: string;
  clientEmail: string;
  clientFiscalCode: string | null;
  status: ApplicationStatus;
  statusLabel: string;
  phone: string | null;
  isCouple: boolean;
  coApplicantName: string | null;
  employmentType: string;
}

export interface ClientMasterRecord {
  applicationId: string;
  // Anagrafica Richiedente
  richiedente: {
    nome_completo: string;
    nome: string;
    cognome: string;
    codice_fiscale: string;
    data_nascita?: string; // GG/MM/AAAA
    giorno_nascita?: string;
    mese_nascita?: string;
    anno_nascita?: string;
    sesso?: string; // M o F
    email: string;
    telefono: string;
    indirizzo_residenza?: string;
    comune_residenza?: string;
    tipo_impiego: string;
    datore_lavoro?: string;
    documento_tipo?: string;
    documento_scadenza?: string;
  };
  // Cointestatario (se presente)
  cointestatario?: {
    nome_completo: string;
    nome: string;
    cognome: string;
    codice_fiscale: string;
    data_nascita?: string;
    giorno_nascita?: string;
    mese_nascita?: string;
    anno_nascita?: string;
    sesso?: string;
    email?: string;
    telefono?: string;
  };
  // Dati Reddituali & Scoring Deterministico
  finanziario: {
    netto_mensile: number;
    netto_mensile_formattato: string;
    obblighi_mensili: number;
    obblighi_mensili_formattati: string;
    disponibilita_mensile: number;
    rata_max_35: number;
    rata_max_formattata: string;
    cud_lordo_annuale: number;
    cud_lordo_formattato: string;
    fonte_calcolo: string;
    capacita_mutuo_25y: number;
    capacita_mutuo_30y: number;
  };
  // Dati Pratica, Mutuo & Immobile
  pratica: {
    banca?: string;
    importo_mutuo?: string;
    importo_mutuo_num?: number;
    valore_immobile?: string;
    valore_immobile_num?: number;
    ltc?: string;
    indirizzo_immobile?: string;
    notaio?: string;
    perito?: string;
    broker_assegnato?: string;
  };
  // Note e dettagli grezzi estratti dai documenti
  documenti_estratti: Record<string, unknown>;
}

function decodeItalianFiscalCode(cf: string | null | undefined): {
  birthDate?: string;
  day?: string;
  month?: string;
  year?: string;
  gender?: "M" | "F";
} {
  if (!cf || cf.length !== 16) return {};
  const clean = cf.toUpperCase().trim();
  const yearDigits = clean.substring(6, 8);
  const monthChar = clean.charAt(8);
  const dayDigits = clean.substring(9, 11);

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
  if (isNaN(rawDay)) return {};

  let gender: "M" | "F" = "M";
  let actualDay = rawDay;
  if (rawDay > 40) {
    gender = "F";
    actualDay = rawDay - 40;
  }

  const dayStr = actualDay < 10 ? `0${actualDay}` : `${actualDay}`;
  const monthStr = monthsMap[monthChar] || "01";
  const numYear = parseInt(yearDigits, 10);
  const currentYearLastTwo = new Date().getFullYear() % 100;
  const fullYear = numYear <= currentYearLastTwo ? 2000 + numYear : 1900 + numYear;

  return {
    birthDate: `${dayStr}/${monthStr}/${fullYear}`,
    day: dayStr,
    month: monthStr,
    year: `${fullYear}`,
    gender,
  };
}

/**
 * 1. Recupera la lista rapida delle pratiche cliente per il Selettore Cartella
 */
export async function getClientFoldersForCompilerAction(): Promise<ClientFolderSummary[]> {
  await requireSession();

  const allApps = await db
    .select({
      id: applications.id,
      clientName: applications.clientName,
      clientEmail: applications.clientEmail,
      clientFiscalCode: applications.clientFiscalCode,
      status: applications.status,
      phone: applications.phone,
      isCouple: applications.isCouple,
      coApplicantName: applications.coApplicantName,
      employmentType: applications.employmentType,
    })
    .from(applications)
    .orderBy(applications.clientName);

  return allApps.map((a) => ({
    id: a.id,
    clientName: a.clientName,
    clientEmail: a.clientEmail,
    clientFiscalCode: a.clientFiscalCode,
    status: a.status,
    statusLabel: APPLICATION_STATUS_LABELS[a.status] || a.status,
    phone: a.phone,
    isCouple: Boolean(a.isCouple),
    coApplicantName: a.coApplicantName,
    employmentType: a.employmentType,
  }));
}

/**
 * 2. Recupero istantaneo Master Record da PostgreSQL (Zero chiamate a R2 / OCR a runtime)
 */
export async function getMasterRecordForCompilerAction(
  applicationId: string,
): Promise<{ ok: true; record: ClientMasterRecord } | { ok: false; error: string }> {
  await requireSession();

  const [app] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);

  if (!app) {
    return { ok: false, error: "Pratica cliente non trovata" };
  }

  // Lettura documenti con dati pre-estratti da Postgres
  const docs = await db
    .select({
      documentType: documents.documentType,
      extractedData: documents.extractedData,
      storageSubfolder: documents.storageSubfolder,
    })
    .from(documents)
    .where(
      and(
        eq(documents.applicationId, applicationId),
        eq(documents.filePurged, false),
      ),
    );

  // Suddivisione Nome e Cognome
  const parts = app.clientName.trim().split(/\s+/);
  const firstName = parts.length > 1 ? parts.slice(1).join(" ") : parts[0];
  const lastName = parts.length > 1 ? parts[0] : "";
  const cfInfo = decodeItalianFiscalCode(app.clientFiscalCode);

  // Cointestatario
  let coApplicantRecord: ClientMasterRecord["cointestatario"] = undefined;
  if (app.isCouple && app.coApplicantName) {
    const coParts = app.coApplicantName.trim().split(/\s+/);
    const coFirst = coParts.length > 1 ? coParts.slice(1).join(" ") : coParts[0];
    const coLast = coParts.length > 1 ? coParts[0] : "";
    const coCfInfo = decodeItalianFiscalCode(app.coApplicantFiscalCode);
    coApplicantRecord = {
      nome_completo: app.coApplicantName,
      nome: coFirst,
      cognome: coLast,
      codice_fiscale: app.coApplicantFiscalCode || "",
      data_nascita: coCfInfo.birthDate,
      giorno_nascita: coCfInfo.day,
      mese_nascita: coCfInfo.month,
      anno_nascita: coCfInfo.year,
      sesso: coCfInfo.gender,
      email: undefined,
      telefono: undefined,
    };
  }

  // Dati estratti da singoli documenti (CU, buste paga, CI, APE, rogiti)
  const docsAggregated: Record<string, unknown> = {};
  let docExpiry: string | undefined;
  let docTypeStr: string | undefined;
  let employerDoc: string | undefined;
  let propertyAddressDoc: string | undefined;

  const payslipsForCalc: PayslipItem[] = [];
  let cudGrossDoc = 0;

  for (const d of docs) {
    if (d.extractedData) {
      docsAggregated[d.documentType] = d.extractedData;
      if (d.extractedData.expiryDate && !docExpiry) {
        docExpiry = d.extractedData.expiryDate;
      }
      if (d.extractedData.propertyDetail && !propertyAddressDoc) {
        propertyAddressDoc = d.extractedData.propertyDetail;
      }
      if (d.extractedData.bankName && !employerDoc) {
        employerDoc = d.extractedData.bankName;
      }

      if (
        (d.documentType.startsWith("BUSTA_PAGA") || d.documentType === "CEDOLINO_PENSIONE") &&
        typeof d.extractedData.netSalary === "number"
      ) {
        payslipsForCalc.push({
          netSalary: d.extractedData.netSalary,
          referenceMonth: d.extractedData.referenceMonth,
          loanDeductions: d.extractedData.loanDeductions,
        });
      }

      if (
        (d.documentType === "MODELLO_CUD" ||
          d.documentType === "CUD_730" ||
          d.documentType === "MODELLO_730" ||
          d.documentType.startsWith("MODELLO_UNICO")) &&
        typeof d.extractedData.grossIncomeAnnual === "number"
      ) {
        cudGrossDoc = Math.max(cudGrossDoc, d.extractedData.grossIncomeAnnual);
      }
    }
  }

  // Se la pratica ha preScoringData memorizzato o calcola deterministico
  const scoringStored = app.preScoringData;
  const financialResult = calculateDeterministicIncome({
    payslips: payslipsForCalc,
    cudGrossAnnual: scoringStored?.cud_gross_annual_income || cudGrossDoc,
    monthlyObligations: scoringStored?.monthly_obligations,
  });

  const netMonthly = financialResult.netMonthlyIncome;
  const obligations = financialResult.monthlyObligations;
  const available = financialResult.netAvailableIncome;
  const maxInst = financialResult.maxInstallment;
  const cudGross = financialResult.cudGrossAnnual;

  const ltcStr =
    app.loanAmount && app.propertyAmount && app.propertyAmount > 0
      ? `${((app.loanAmount / app.propertyAmount) * 100).toFixed(1)}%`
      : undefined;

  const record: ClientMasterRecord = {
    applicationId: app.id,
    richiedente: {
      nome_completo: app.clientName,
      nome: firstName,
      cognome: lastName,
      codice_fiscale: app.clientFiscalCode || "",
      data_nascita: cfInfo.birthDate,
      giorno_nascita: cfInfo.day,
      mese_nascita: cfInfo.month,
      anno_nascita: cfInfo.year,
      sesso: cfInfo.gender,
      email: app.clientEmail || "",
      telefono: app.phone || "",
      tipo_impiego: app.employmentType,
      datore_lavoro: employerDoc,
      documento_tipo: docTypeStr,
      documento_scadenza: docExpiry,
    },
    cointestatario: coApplicantRecord,
    finanziario: {
      netto_mensile: netMonthly,
      netto_mensile_formattato: `€ ${netMonthly.toFixed(2)}`,
      obblighi_mensili: obligations,
      obblighi_mensili_formattati: `€ ${obligations.toFixed(2)}`,
      disponibilita_mensile: available,
      rata_max_35: maxInst,
      rata_max_formattata: `€ ${maxInst.toFixed(2)}`,
      cud_lordo_annuale: cudGross,
      cud_lordo_formattato: `€ ${cudGross.toFixed(2)}`,
      fonte_calcolo: financialResult.source,
      capacita_mutuo_25y: financialResult.mortgageCapacity25Y.theoreticalCapital,
      capacita_mutuo_30y: financialResult.mortgageCapacity30Y.theoreticalCapital,
    },
    pratica: {
      banca: app.bankName || undefined,
      importo_mutuo: app.loanAmount ? `€ ${app.loanAmount.toLocaleString("it-IT")}` : undefined,
      importo_mutuo_num: app.loanAmount || undefined,
      valore_immobile: app.propertyAmount ? `€ ${app.propertyAmount.toLocaleString("it-IT")}` : undefined,
      valore_immobile_num: app.propertyAmount || undefined,
      ltc: ltcStr,
      indirizzo_immobile: propertyAddressDoc,
      notaio: undefined,
      perito: undefined,
    },
    documenti_estratti: docsAggregated,
  };

  return { ok: true, record };
}

export type CompilePdfInput =
  | FormData
  | {
      applicationId: string;
      pdfBase64?: string;
      fileName?: string;
      manualOverrides?: Record<string, string>;
    };

/**
 * 3. Compilazione Ibrida Universale (AcroForm nativi con flatten() / Fallback Coordinate Multimodal)
 * Supporta sia invio diretto in streaming FormData (file binario senza base64 overhead) sia JSON
 */
export async function compilePdfUniversalAction(input: CompilePdfInput): Promise<{
  ok: boolean;
  pdfBase64: string;
  filledFields: Record<string, string>;
  method: "acroform" | "overlay";
  count: number;
  message: string;
  error?: string;
}> {
  try {
    await requireSession();

    let applicationId = "";
    let fileName = "documento.pdf";
    let manualOverrides: Record<string, string> | undefined;
    let pdfBytes: Buffer;

    if (input instanceof FormData) {
      applicationId = String(input.get("applicationId") || "");
      fileName = String(input.get("fileName") || "documento.pdf");
      const overridesRaw = input.get("manualOverrides");
      if (typeof overridesRaw === "string" && overridesRaw) {
        try {
          manualOverrides = JSON.parse(overridesRaw);
        } catch {}
      }
      const fileEntry = input.get("file");
      if (fileEntry instanceof Blob) {
        const arrayBuf = await fileEntry.arrayBuffer();
        pdfBytes = Buffer.from(arrayBuf);
      } else {
        const b64 = String(input.get("pdfBase64") || "");
        pdfBytes = Buffer.from(b64, "base64");
      }
    } else {
      applicationId = input.applicationId;
      fileName = input.fileName || "documento.pdf";
      manualOverrides = input.manualOverrides;
      pdfBytes = Buffer.from(input.pdfBase64 || "", "base64");
    }

    if (!applicationId) {
      return {
        ok: false,
        pdfBase64: "",
        filledFields: {},
        method: "acroform",
        count: 0,
        message: "Seleziona una cartella cliente valida",
        error: "Missing applicationId",
      };
    }

    if (!pdfBytes || pdfBytes.length === 0) {
      return {
        ok: false,
        pdfBase64: "",
        filledFields: {},
        method: "acroform",
        count: 0,
        message: "Nessun contenuto PDF ricevuto o file vuoto",
        error: "Empty PDF",
      };
    }

    const masterRes = await getMasterRecordForCompilerAction(applicationId);
    if (!masterRes.ok) {
      return {
        ok: false,
        pdfBase64: pdfBytes.toString("base64"),
        filledFields: {},
        method: "acroform",
        count: 0,
        message: masterRes.error,
        error: masterRes.error,
      };
    }
    const master = masterRes.record;

    // Carica il documento con pdf-lib in modo efficiente
    const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const form = pdfDoc.getForm();
    const fields = form.getFields();

    const apiKey = process.env.GEMINI_API_KEY;
    const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

    // SCENARIO 1: AcroForms Nativi presenti
    if (fields.length > 0) {
      const fieldNames = fields.map((f) => f.getName()).filter(Boolean);
      const filledFieldsMap: Record<string, string> = {};

      if (ai) {
        const prompt = `Sei un compilatore esperto di modulistica bancaria, assicurativa (polizze IDD, Euroansa) e mutui.
Dato il seguente Master Record cliente e la lista dei nomi di campi AcroForm del documento PDF, associa a ciascun nome di campo il valore appropriato.

MASTER RECORD CLIENTE:
${JSON.stringify(master, null, 2)}

LISTA DEI CAMPI ACROFORM NEL PDF:
${JSON.stringify(fieldNames, null, 2)}

REGOLE CRITICHE:
1. Mappa solo i campi di cui hai un dato certo o deducibile (es. nome, cognome, codice fiscale, data di nascita, sesso, indirizzo, reddito netto, rata max, banca, valore immobile, importo mutuo).
2. Per checkbox/radio ("true"/"false" o "1"/"0"), se il campo riguarda il richiedente o la presenza di mutuo, valorizza coerentemente.
3. Se un campo non è presente nel master record, ometti la chiave o valorizzala con stringa vuota.
4. Restituisci ESCLUSIVAMENTE un oggetto JSON { [nomeCampo]: valoreTesto }.`;

        try {
          const response = await ai.models.generateContent({
            model: "gemini-3.8-flash",
            contents: prompt,
            config: {
              responseMimeType: "application/json",
            },
          });

          const rawText = response.text || "{}";
          const parsed = JSON.parse(rawText) as Record<string, string>;
          Object.assign(filledFieldsMap, parsed);
        } catch (geminiErr) {
          console.warn("AcroForm Gemini mapping fallback to heuristics:", geminiErr);
        }
      }

      // Applica eventuali override manuali forniti dall'utente
      if (manualOverrides) {
        Object.assign(filledFieldsMap, manualOverrides);
      }

      // Se Gemini non ha mappato o manca API key, applica euristica semantica
      if (Object.keys(filledFieldsMap).length === 0) {
        for (const name of fieldNames) {
          const lower = name.toLowerCase();
          if (lower.includes("nome_e_cognome") || lower.includes("nominativo") || lower.includes("intestatario")) {
            filledFieldsMap[name] = master.richiedente.nome_completo;
          } else if (lower.includes("cognome")) {
            filledFieldsMap[name] = master.richiedente.cognome;
          } else if (lower.includes("nome")) {
            filledFieldsMap[name] = master.richiedente.nome;
          } else if (lower.includes("fiscale") || lower.includes("cf")) {
            filledFieldsMap[name] = master.richiedente.codice_fiscale;
          } else if (lower.includes("nascita") || lower.includes("data_nasc")) {
            filledFieldsMap[name] = master.richiedente.data_nascita || "";
          } else if (lower.includes("telefono") || lower.includes("cell")) {
            filledFieldsMap[name] = master.richiedente.telefono || "";
          } else if (lower.includes("mail")) {
            filledFieldsMap[name] = master.richiedente.email || "";
          } else if (lower.includes("reddito") || lower.includes("netto")) {
            filledFieldsMap[name] = master.finanziario.netto_mensile_formattato;
          } else if (lower.includes("importo") || lower.includes("mutuo")) {
            filledFieldsMap[name] = master.pratica.importo_mutuo || "";
          }
        }
      }

      // Scrittura campi con pdf-lib
      let filledCount = 0;
      for (const [fName, fVal] of Object.entries(filledFieldsMap)) {
        if (!fVal) continue;
        try {
          const field = form.getFieldMaybe(fName);
          if (!field) continue;

          if (field instanceof PDFTextField) {
            field.setText(String(fVal));
            filledCount++;
          } else if (field instanceof PDFCheckBox) {
            const valLower = String(fVal).toLowerCase();
            if (valLower === "true" || valLower === "yes" || valLower === "1" || valLower === "si") {
              field.check();
              filledCount++;
            }
          } else if (field instanceof PDFDropdown) {
            try {
              field.select(String(fVal));
              filledCount++;
            } catch {
              // Option not in list
            }
          } else if (field instanceof PDFRadioGroup) {
            try {
              field.select(String(fVal));
              filledCount++;
            } catch {
              // Option not in list
            }
          }
        } catch (fieldWriteErr) {
          console.warn(`Could not set field ${fName}:`, fieldWriteErr);
        }
      }

      // Flatten the AcroForm as explicitly requested by architecture
      try {
        form.flatten();
      } catch (flattenErr) {
        console.warn("PDF flatten warning:", flattenErr);
      }

      const outBytes = await pdfDoc.save();
      const outB64 = Buffer.from(outBytes).toString("base64");

      return {
        ok: true,
        pdfBase64: outB64,
        filledFields: filledFieldsMap,
        method: "acroform",
        count: filledCount,
        message: `Compilati con successo ${filledCount} campi interattivi nativi (AcroForm).`,
      };
    }

    // SCENARIO 2: Fallback PDF Statici / Scansioni senza AcroForm
    if (!ai) {
      return {
        ok: false,
        pdfBase64: pdfBytes.toString("base64"),
        filledFields: {},
        method: "overlay",
        count: 0,
        message: "Il file è un PDF statico senza form nativi e manca GEMINI_API_KEY per l'overlay.",
        error: "GEMINI_API_KEY non configurata per fallback multimodale",
      };
    }

    const pages = pdfDoc.getPages();
    if (pages.length === 0) {
      return {
        ok: false,
        pdfBase64: pdfBytes.toString("base64"),
        filledFields: {},
        method: "overlay",
        count: 0,
        message: "PDF privo di pagine.",
        error: "Empty PDF",
      };
    }

    const firstPage = pages[0];
    const { width: pageWidth, height: pageHeight } = firstPage.getSize();

    const overlayPrompt = `Sei un assistente specializzato nell'analisi visiva e compilazione di moduli cartacei scansionati o PDF statici (senza form nativi).
Analizza il documento PDF allegato. Individua i campi da compilare, le righe di puntini o le caselle in cui inserire i seguenti dati del cliente:

DATI CLIENTE DISPONIBILI:
- Nome e Cognome: "${master.richiedente.nome_completo}"
- Nome: "${master.richiedente.nome}"
- Cognome: "${master.richiedente.cognome}"
- Codice Fiscale: "${master.richiedente.codice_fiscale}"
- Data di nascita: "${master.richiedente.data_nascita || ""}"
- Sesso: "${master.richiedente.sesso || ""}"
- Telefono: "${master.richiedente.telefono || ""}"
- Email: "${master.richiedente.email || ""}"
- Netto mensile: "${master.finanziario.netto_mensile_formattato}"
- Rata massima sostenibile: "${master.finanziario.rata_max_formattata}"
- CUD Lordo: "${master.finanziario.cud_lordo_formattato}"
- Importo mutuo: "${master.pratica.importo_mutuo || ""}"

ISTRUZIONI PER LE COORDINATE:
Per ogni dato che riesci a collocare visivamente in uno spazio vuoto, riga o casella del documento, restituisci:
- "field": etichetta descrittiva
- "text": il valore testuale esatto da scrivere
- "page": indice pagina (1-based, es. 1 per la prima pagina)
- "ymin": coordinata superiore normalizzata da 0 a 1000
- "xmin": coordinata sinistra normalizzata da 0 a 1000
- "ymax": coordinata inferiore normalizzata da 0 a 1000
- "xmax": coordinata destra normalizzata da 0 a 1000

Restituisci ESCLUSIVAMENTE un array JSON di oggetti conformi allo schema:
[
  {
    "field": "Nome e Cognome",
    "text": "${master.richiedente.nome_completo}",
    "page": 1,
    "ymin": 210,
    "xmin": 150,
    "ymax": 230,
    "xmax": 450
  }
]`;

    const response = await ai.models.generateContent({
      model: "gemini-3.8-flash",
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                data: pdfBytes.toString("base64"),
                mimeType: "application/pdf",
              },
            },
            {
              text: overlayPrompt,
            },
          ],
        },
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              field: { type: Type.STRING },
              text: { type: Type.STRING },
              page: { type: Type.INTEGER },
              ymin: { type: Type.NUMBER },
              xmin: { type: Type.NUMBER },
              ymax: { type: Type.NUMBER },
              xmax: { type: Type.NUMBER },
            },
            required: ["field", "text", "ymin", "xmin", "ymax", "xmax"],
          },
        },
      },
    });

    type OverlayCoord = {
      field: string;
      text: string;
      page?: number;
      ymin: number;
      xmin: number;
      ymax: number;
      xmax: number;
    };

    let items: OverlayCoord[] = [];
    try {
      items = JSON.parse(response.text || "[]") as OverlayCoord[];
    } catch (parseErr) {
      console.warn("Failed to parse overlay JSON coords:", parseErr);
    }

    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const filledFieldsMap: Record<string, string> = {};
    let writtenCount = 0;

    for (const item of items) {
      if (!item.text || typeof item.text !== "string") continue;
      const pageIndex = Math.max(0, Math.min(pages.length - 1, (item.page ?? 1) - 1));
      const targetPage = pages[pageIndex];
      const { width: pWidth, height: pHeight } = targetPage.getSize();

      // Conversione coordinate normalizzate (0..1000) al sistema di riferimento di pdf-lib:
      // In pdf-lib l'origine (0,0) è in BASSO a SINISTRA:
      // x = (xmin / 1000) * pageWidth
      // y = pageHeight - ((ymax / 1000) * pageHeight)
      const x = Math.max(0, (item.xmin / 1000) * pWidth);
      const y = Math.max(0, pHeight - ((item.ymax / 1000) * pHeight));

      targetPage.drawText(item.text, {
        x,
        y,
        size: 9,
        font,
        color: rgb(0.1, 0.1, 0.15),
      });

      filledFieldsMap[item.field] = item.text;
      writtenCount++;
    }

    const outBytes = await pdfDoc.save();
    const outB64 = Buffer.from(outBytes).toString("base64");

    return {
      ok: true,
      pdfBase64: outB64,
      filledFields: filledFieldsMap,
      method: "overlay",
      count: writtenCount,
      message: `Posizionati ${writtenCount} campi mediante overlay intelligente su coordinate PDF statico.`,
    };
  } catch (err: unknown) {
    console.error("Universal PDF compiler error:", err);
    return {
      ok: false,
      pdfBase64: "",
      filledFields: {},
      method: "acroform",
      count: 0,
      message: err instanceof Error ? err.message : "Errore imprevisto durante la compilazione del PDF",
      error: String(err),
    };
  }
}
