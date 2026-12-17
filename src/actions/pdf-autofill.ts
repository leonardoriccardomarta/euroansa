"use server";

import { and, desc, eq } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup } from "pdf-lib";
import { GoogleGenAI } from "@google/genai";
import { db } from "@/db";
import { applications, documents, type ApplicationStatus } from "@/db/schema";
import { requireSession, isAdminLike } from "@/lib/auth";
import { APPLICATION_STATUS_LABELS } from "@/lib/config/documents";
import { assertStudioApplicationAccess } from "@/lib/studio-context";

export type ClientFolderOption = {
  id: string;
  clientName: string;
  clientEmail: string;
  clientFiscalCode: string | null;
  status: ApplicationStatus;
  statusLabel: string;
  phone: string | null;
  provenance: string | null;
  isCouple: boolean;
  coApplicantName: string | null;
};

export type ClientAutofillPayload = {
  applicationId: string;
  // Anagrafica Intestatario
  nome_completo: string;
  nome: string;
  cognome: string;
  codice_fiscale: string;
  email: string;
  telefono: string;
  sesso?: string;
  data_nascita?: string; // GG/MM/AAAA
  giorno_nascita?: string;
  mese_nascita?: string;
  anno_nascita?: string;
  indirizzo_residenza?: string;
  comune_residenza?: string;
  // Documento d'identità
  tipo_documento_identita?: string;
  scadenza_documento?: string;
  // Lavoro e Reddito
  tipo_impiego: string;
  datore_lavoro?: string;
  reddito_netto_mensile?: string;
  reddito_lordo_annuale?: string;
  impegni_mensili?: string;
  rata_massima_stimata?: string;
  // Pratica e Immobile
  banca?: string;
  importo_mutuo?: string;
  valore_immobile?: string;
  ltc_percent?: string;
  dettagli_immobile?: string;
  notaio?: string;
  perito?: string;
  // Cointestatario (se coppia)
  ha_cointestatario: boolean;
  cointestatario_nome_completo?: string;
  cointestatario_nome?: string;
  cointestatario_cognome?: string;
  cointestatario_codice_fiscale?: string;
  cointestatario_data_nascita?: string;
  cointestatario_sesso?: string;
  // Dati estratti da singoli documenti (CU, buste paga, CI)
  dati_documenti: Record<string, unknown>;
};

/**
 * Decodifica anagrafica di base dal Codice Fiscale italiano
 */
function decodeFiscalCode(cf: string | null | undefined): {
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

  const month = monthsMap[monthChar] || "01";
  let dayNum = parseInt(dayDigits, 10);
  let gender: "M" | "F" = "M";

  if (!isNaN(dayNum)) {
    if (dayNum > 40) {
      gender = "F";
      dayNum -= 40;
    }
    const day = dayNum < 10 ? `0${dayNum}` : `${dayNum}`;
    const rawYear = parseInt(yearDigits, 10);
    const fullYear = rawYear > 25 ? `19${yearDigits}` : `20${yearDigits}`;
    return {
      birthDate: `${day}/${month}/${fullYear}`,
      day,
      month,
      year: fullYear,
      gender,
    };
  }
  return {};
}

/**
 * 1. Recupera la lista delle pratiche/cartelle cliente disponibili nel DB
 */
export async function getClientFoldersAction(): Promise<ClientFolderOption[]> {
  const session = await requireSession();
  const adminLike = isAdminLike(session.role);

  const whereClause = adminLike
    ? and(
        eq(applications.studioId, session.studioId),
        eq(applications.isTest, false),
      )
    : and(
        eq(applications.studioId, session.studioId),
        eq(applications.brokerId, session.id),
        eq(applications.isTest, false),
      );

  const rows = await db
    .select({
      id: applications.id,
      clientName: applications.clientName,
      clientEmail: applications.clientEmail,
      clientFiscalCode: applications.clientFiscalCode,
      status: applications.status,
      phone: applications.phone,
      provenance: applications.provenance,
      isCouple: applications.isCouple,
      coApplicantName: applications.coApplicantName,
    })
    .from(applications)
    .where(whereClause)
    .orderBy(desc(applications.updatedAt));

  return rows.map((r) => ({
    ...r,
    statusLabel: APPLICATION_STATUS_LABELS[r.status] ?? r.status,
  }));
}

/**
 * 2. Recupera l'intero payload aggregato dei dati cliente già estratti da PostgreSQL
 */
export async function getClientDataForAutofillAction(
  applicationId: string,
): Promise<{ ok: true; data: ClientAutofillPayload } | { ok: false; error: string }> {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) {
    return { ok: false, error: access.error };
  }
  const { app } = access;

  // Recupera i documenti con dati estratti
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

  const parts = app.clientName.trim().split(/\s+/);
  const firstName = parts.length > 1 ? parts.slice(1).join(" ") : parts[0];
  const lastName = parts.length > 1 ? parts[0] : "";

  const cfInfo = decodeFiscalCode(app.clientFiscalCode);

  let coAppFirstName = "";
  let coAppLastName = "";
  if (app.coApplicantName) {
    const coParts = app.coApplicantName.trim().split(/\s+/);
    coAppFirstName = coParts.length > 1 ? coParts.slice(1).join(" ") : coParts[0];
    coAppLastName = coParts.length > 1 ? coParts[0] : "";
  }
  const coCfInfo = decodeFiscalCode(app.coApplicantFiscalCode);

  // Aggrega dati da docs estratti
  const docsAggregated: Record<string, unknown> = {};
  let expiryDoc: string | undefined;
  let propertyDetailFromDoc: string | undefined;
  let employerFromDoc: string | undefined;

  for (const d of docs) {
    if (d.extractedData) {
      docsAggregated[d.documentType] = d.extractedData;
      if (d.extractedData.expiryDate && !expiryDoc) {
        expiryDoc = d.extractedData.expiryDate;
      }
      if (d.extractedData.propertyDetail && !propertyDetailFromDoc) {
        propertyDetailFromDoc = d.extractedData.propertyDetail;
      }
      if (d.extractedData.bankName && !app.bankName) {
        employerFromDoc = d.extractedData.bankName;
      }
    }
  }

  const scoring = app.preScoringData;
  const ltc =
    app.loanAmount && app.propertyAmount && app.propertyAmount > 0
      ? `${((app.loanAmount / app.propertyAmount) * 100).toFixed(1)}%`
      : undefined;

  const payload: ClientAutofillPayload = {
    applicationId: app.id,
    nome_completo: app.clientName,
    nome: firstName,
    cognome: lastName,
    codice_fiscale: app.clientFiscalCode || "",
    email: app.clientEmail || "",
    telefono: app.phone || "",
    sesso: cfInfo.gender,
    data_nascita: cfInfo.birthDate,
    giorno_nascita: cfInfo.day,
    mese_nascita: cfInfo.month,
    anno_nascita: cfInfo.year,
    scadenza_documento: expiryDoc,
    tipo_impiego: app.employmentType,
    datore_lavoro: employerFromDoc,
    reddito_netto_mensile: scoring?.net_monthly_income
      ? `€ ${scoring.net_monthly_income.toFixed(2)}`
      : undefined,
    reddito_lordo_annuale: scoring?.cud_gross_annual_income
      ? `€ ${scoring.cud_gross_annual_income.toFixed(2)}`
      : undefined,
    impegni_mensili: scoring?.monthly_obligations
      ? `€ ${scoring.monthly_obligations.toFixed(2)}`
      : undefined,
    rata_massima_stimata: scoring?.estimated_max_installment
      ? `€ ${scoring.estimated_max_installment.toFixed(2)}`
      : undefined,
    banca: app.bankName || undefined,
    importo_mutuo: app.loanAmount ? `€ ${app.loanAmount.toLocaleString("it-IT")}` : undefined,
    valore_immobile: app.propertyAmount
      ? `€ ${app.propertyAmount.toLocaleString("it-IT")}`
      : undefined,
    ltc_percent: ltc,
    dettagli_immobile: propertyDetailFromDoc,
    notaio: app.notaryName || undefined,
    perito: app.appraiserName || undefined,
    ha_cointestatario: Boolean(app.isCouple && app.coApplicantName),
    cointestatario_nome_completo: app.coApplicantName || undefined,
    cointestatario_nome: coAppFirstName || undefined,
    cointestatario_cognome: coAppLastName || undefined,
    cointestatario_codice_fiscale: app.coApplicantFiscalCode || undefined,
    cointestatario_data_nascita: coCfInfo.birthDate,
    cointestatario_sesso: coCfInfo.gender,
    dati_documenti: docsAggregated,
  };

  return { ok: true, data: payload };
}

/**
 * 3. Server Action di Compilazione Universale PDF
 * Branching automatico:
 *   - Caso A: Form AcroForm nativi -> Mapping semantico con Gemini Flash e setText/check
 *   - Caso B: PDF statico/scansione -> Coordinate overlay detection con Gemini Flash Multimodal e drawText
 */
export async function fillUniversalPdfAction(params: {
  applicationId: string;
  pdfBase64: string;
  fileName?: string;
  flatten?: boolean;
}): Promise<
  | {
      ok: true;
      pdfBase64: string;
      method: "acroform" | "overlay";
      fieldsFilledCount: number;
      fileName: string;
      message: string;
    }
  | { ok: false; error: string }
> {
  await requireSession();

  const { applicationId, pdfBase64, fileName = "modulo_compilato.pdf", flatten = false } = params;

  if (!pdfBase64) {
    return { ok: false, error: "Nessun file PDF fornito" };
  }

  // 1. Recupera i dati del cliente dal database (query ultra-veloce su Postgres)
  const clientDataRes = await getClientDataForAutofillAction(applicationId);
  if (!clientDataRes.ok) {
    return { ok: false, error: clientDataRes.error };
  }
  const clientData = clientDataRes.data;

  // 2. Carica il documento con pdf-lib
  let pdfBuffer: Buffer;
  try {
    pdfBuffer = Buffer.from(pdfBase64, "base64");
  } catch {
    return { ok: false, error: "Formato buffer PDF non valido" };
  }

  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
  } catch (err) {
    return {
      ok: false,
      error: `Impossibile analizzare il file PDF: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  // Inizializza client Gemini tramite SDK ufficiale
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { ok: false, error: "Chiave GEMINI_API_KEY non configurata sul server" };
  }
  const ai = new GoogleGenAI({ apiKey });

  // Verifica presenza form interattivo (AcroForm)
  const form = pdfDoc.getForm();
  let formFields: ReturnType<typeof form.getFields> = [];
  try {
    formFields = form.getFields();
  } catch {
    formFields = [];
  }

  // =========================================================================
  // CASO A: PDF INTERATTIVO (AcroForm nativo)
  // =========================================================================
  if (formFields.length > 0) {
    try {
      const fieldDescriptors = formFields.map((f) => {
        const typeName = f.constructor?.name || "Field";
        let options: string[] | undefined;
        if (f instanceof PDFDropdown) {
          try {
            options = f.getOptions();
          } catch {}
        }
        return {
          name: f.getName(),
          type: typeName,
          options,
        };
      });

      const prompt = `Sei un motore di autocompilazione moduli PDF per Euroansa.
Abbiamo un modulo PDF con i seguenti campi interattivi:
${JSON.stringify(fieldDescriptors, null, 2)}

Ecco i dati anagrafici, fiscali e reddituali del cliente:
${JSON.stringify(clientData, null, 2)}

Il tuo compito:
Per ciascun campo del PDF per il quale esiste un dato cliente appropriato, restituisci una coppia chiave-valore dove la chiave è ESATTAMENTE il nome del campo del PDF e il valore è il dato da inserire.
Regole di mapping:
1. Se il campo è un TextField, assegna una stringa pulita.
   - Per campi di nome/cognome separati, usa 'nome' e 'cognome'.
   - Per campi combinati, usa 'nome_completo'.
   - Per date, usa formato italiano GG/MM/AAAA (o se il campo chiede singole cifre/giorno, fornisci il valore appropriato).
   - Per importi, inserisci la cifra numerica o formattata in Euro a seconda dell'etichetta del campo.
2. Se il campo è una CheckBox o RadioGroup:
   - Se corrisponde al genere del cliente (es. M o Maschile), restituisci true o "M" o il nome dell'opzione.
   - Se corrisponde a stato civile o occupazione del cliente, seleziona l'opzione corretta.
   - Altrimenti imposta false.
3. Se non hai un dato affidabile per un campo specifico, OMETTILO dalla risposta. Non inventare dati.

Rispondi con un JSON valido strutturato come oggetto con le chiavi corrispondenti ai nomi dei campi compilati.`;

      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature: 0.1,
        },
      });

      let mappedValues: Record<string, unknown> = {};
      try {
        const rawText = response.text?.trim() || "{}";
        mappedValues = JSON.parse(rawText) as Record<string, unknown>;
      } catch (err) {
        console.error("Parse JSON error from Gemini AcroForm mapping:", err);
      }

      let filledCount = 0;
      for (const field of formFields) {
        const fieldName = field.getName();
        if (!(fieldName in mappedValues)) continue;
        const val = mappedValues[fieldName];
        if (val === null || val === undefined || val === "") continue;

        try {
          if (field instanceof PDFTextField) {
            field.setText(String(val));
            filledCount++;
          } else if (field instanceof PDFCheckBox) {
            if (val === true || val === "true" || val === "1" || val === "X" || val === "yes") {
              field.check();
              filledCount++;
            } else if (val === false || val === "false" || val === "0") {
              field.uncheck();
            }
          } else if (field instanceof PDFDropdown) {
            const strVal = String(val);
            const opts = field.getOptions();
            if (opts.includes(strVal)) {
              field.select(strVal);
              filledCount++;
            }
          } else if (field instanceof PDFRadioGroup) {
            const strVal = String(val);
            const opts = field.getOptions();
            if (opts.includes(strVal)) {
              field.select(strVal);
              filledCount++;
            }
          }
        } catch (e) {
          console.warn(`Impossibile compilare campo ${fieldName}:`, e);
        }
      }

      if (flatten) {
        try {
          form.flatten();
        } catch {}
      }

      const filledPdfBytes = await pdfDoc.save();
      const outputBase64 = Buffer.from(filledPdfBytes).toString("base64");

      return {
        ok: true,
        pdfBase64: outputBase64,
        method: "acroform",
        fieldsFilledCount: filledCount,
        fileName: fileName.replace(/\.pdf$/i, "") + "_compilato.pdf",
        message: `Compilati con successo ${filledCount} campi interattivi AcroForm nativi.`,
      };
    } catch (err) {
      console.error("AcroForm auto-fill failed, attempting fallback:", err);
      // In caso di errore anomalo sul form, prosegue con Caso B come fallback
    }
  }

  // =========================================================================
  // CASO B: PDF STATICO / SCANSIONE (Senza campi form) -> COORDINATE OVERLAY
  // =========================================================================
  try {
    const pages = pdfDoc.getPages();
    const pageCount = pages.length;

    // Seleziona la prima pagina o le prime 3 pagine per form standard
    const pagesToAnalyze = Math.min(pageCount, 3);
    const pagesMeta = pages.slice(0, pagesToAnalyze).map((p, idx) => ({
      pageIndex: idx,
      width: p.getWidth(),
      height: p.getHeight(),
    }));

    const overlayPrompt = `Sei un esperto di analisi visiva di moduli PDF per Euroansa.
Questo documento è un modulo statico/scansionato SENZA campi AcroForm interattivi.
Devi identificare le posizioni precise (linee tratteggiate, puntinate, riquadri o etichette) in cui scrivere i dati del cliente.

Dimensioni delle pagine analizzate:
${JSON.stringify(pagesMeta, null, 2)}

Dati disponibili del cliente:
${JSON.stringify(clientData, null, 2)}

Istruzioni:
1. Esamina il PDF e individua dove devono essere posizionati i dati del cliente (Cognome, Nome, Codice Fiscale, Data di Nascita, Luogo, Telefono, Email, Indirizzo, Importo Mutuo, ecc.).
2. Per ciascun dato presente da posizionare sul documento, fornisci le coordinate normalizzate in una scala da 0 a 1000:
   - "pageIndex": indice numerico della pagina (0, 1, 2...)
   - "text": la stringa esatta da stampare sul documento
   - "x": coordinata orizzontale da 0 (bordo sinistro) a 1000 (bordo destro) dove deve iniziare il testo
   - "y": coordinata verticale da 0 (bordo SUPERIORE della pagina) a 1000 (bordo INFERIORE della pagina) corrispondente alla riga base del testo
   - "fontSize": dimensione consigliata del font in punti (default 9 o 10)

Rispondi con un array JSON di oggetti con la struttura:
[
  { "pageIndex": 0, "text": "...", "x": 180, "y": 240, "fontSize": 9.5 }
]`;

    const response = await ai.models.generateContent({
      model: "gemini-3.8-flash",
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                data: pdfBuffer.toString("base64"),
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
        temperature: 0.1,
      },
    });

    let placements: Array<{
      pageIndex: number;
      text: string;
      x: number;
      y: number;
      fontSize?: number;
    }> = [];

    try {
      const rawText = response.text?.trim() || "[]";
      placements = JSON.parse(rawText);
      if (!Array.isArray(placements)) {
        placements = [];
      }
    } catch (err) {
      console.error("Parse JSON error for overlay coordinates:", err);
    }

    const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
    let drawnCount = 0;

    for (const item of placements) {
      if (
        typeof item.pageIndex !== "number" ||
        item.pageIndex < 0 ||
        item.pageIndex >= pages.length ||
        !item.text ||
        typeof item.x !== "number" ||
        typeof item.y !== "number"
      ) {
        continue;
      }

      const targetPage = pages[item.pageIndex];
      const pWidth = targetPage.getWidth();
      const pHeight = targetPage.getHeight();

      // Conversione coordinate:
      // In input da Gemini: x: 0..1000 (sinistra -> destra), y: 0..1000 (alto -> basso)
      // In pdf-lib: x: 0..pWidth, y: 0..pHeight con (0,0) nell'angolo IN BASSO A SINISTRA!
      const actualX = (item.x / 1000) * pWidth;
      const actualY = pHeight - (item.y / 1000) * pHeight;
      const fontSize = item.fontSize && item.fontSize >= 6 && item.fontSize <= 16 ? item.fontSize : 9.5;

      try {
        targetPage.drawText(String(item.text), {
          x: actualX,
          y: actualY,
          size: fontSize,
          font: helvetica,
          color: rgb(0.08, 0.12, 0.2), // Nero/blu scuro inchiostro professionale
        });
        drawnCount++;
      } catch (drawErr) {
        console.warn("Draw text failed on coordinate item:", drawErr);
      }
    }

    const outputPdfBytes = await pdfDoc.save();
    const outputBase64 = Buffer.from(outputPdfBytes).toString("base64");

    return {
      ok: true,
      pdfBase64: outputBase64,
      method: "overlay",
      fieldsFilledCount: drawnCount,
      fileName: fileName.replace(/\.pdf$/i, "") + "_compilato.pdf",
      message: `Posizionati con successo ${drawnCount} campi sul layout del PDF statico via overlay intelligente.`,
    };
  } catch (err) {
    console.error("Overlay fill failed:", err);
    return {
      ok: false,
      error: `Errore durante la compilazione del PDF statico: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
