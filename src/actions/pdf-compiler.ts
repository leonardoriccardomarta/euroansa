"use server";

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
import { applications, type ApplicationStatus } from "@/db/schema";
import { requireSession } from "@/lib/auth";
import { APPLICATION_STATUS_LABELS } from "@/lib/config/documents";
import {
  buildPracticeMasterDossier,
  type PracticeMasterDossier,
} from "@/lib/pdf/dossier-aggregator";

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

export type CompilePdfInput =
  | FormData
  | {
      applicationId: string;
      pdfBase64?: string;
      fileName?: string;
      manualOverrides?: Record<string, string>;
    };

/**
 * 1. Recupera la lista delle pratiche per il Selettore Cartella Cliente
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
 * 2. Recupero istantaneo del Dossier Master della Pratica da PostgreSQL
 */
export async function getPracticeDossierAction(
  applicationId: string,
): Promise<{ ok: true; dossier: PracticeMasterDossier } | { ok: false; error: string }> {
  await requireSession();
  return await buildPracticeMasterDossier(applicationId);
}

/**
 * 3. Mapping e Compilazione Resiliente PDF con gemini-3.8-flash (AcroForms con flatten() e Scansioni/Coordinate)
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

    // Costruzione del Dossier Master completo da PostgreSQL
    const dossierRes = await buildPracticeMasterDossier(applicationId);
    if (!dossierRes.ok) {
      return {
        ok: false,
        pdfBase64: pdfBytes.toString("base64"),
        filledFields: {},
        method: "acroform",
        count: 0,
        message: dossierRes.error,
        error: dossierRes.error,
      };
    }
    const dossier = dossierRes.dossier;

    // Carica il documento con pdf-lib
    const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const form = pdfDoc.getForm();
    const fields = form.getFields();

    const apiKey = process.env.GEMINI_API_KEY;
    const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

    // RAMO A: Form AcroForms Nativo (pdfDoc.getForm().getFields().length > 0)
    if (fields.length > 0) {
      const fieldInfos = fields.map((f) => ({
        name: f.getName(),
        type:
          f instanceof PDFTextField
            ? "text"
            : f instanceof PDFCheckBox
              ? "checkbox"
              : f instanceof PDFRadioGroup
                ? "radio"
                : f instanceof PDFDropdown
                  ? "dropdown"
                  : "other",
      }));

      const filledFieldsMap: Record<string, string> = {};

      // 1. Mappatura deterministica istantanea (Zero-latency AcroForm mapping per moduli bancari & CONSAP)
      for (const info of fieldInfos) {
        const lower = info.name.toLowerCase();
        if (info.type === "checkbox") {
          if (lower.includes("acquist")) {
            filledFieldsMap[info.name] = "true";
          } else if (
            (lower.includes("under") || lower.includes("36") || lower.includes("giovane") || lower.includes("priorit")) &&
            dossier.loan.isUnder36
          ) {
            filledFieldsMap[info.name] = "true";
          } else if (lower.includes("prima_casa")) {
            filledFieldsMap[info.name] = "true";
          }
        } else {
          if (lower.includes("nome_e_cognome") || lower.includes("nominativo") || lower.includes("intestatario") || lower.includes("richiedente")) {
            filledFieldsMap[info.name] = dossier.applicant.fullName;
          } else if (lower.includes("cognome")) {
            filledFieldsMap[info.name] = dossier.applicant.lastName;
          } else if (lower.includes("nome")) {
            filledFieldsMap[info.name] = dossier.applicant.firstName;
          } else if (lower.includes("fiscale") || lower.includes("cf")) {
            filledFieldsMap[info.name] = dossier.applicant.fiscalCode;
          } else if (lower.includes("nascita") || lower.includes("data_nasc")) {
            filledFieldsMap[info.name] = dossier.applicant.birthDate;
          } else if (lower.includes("luogo_nascita") || lower.includes("comune_nasc")) {
            filledFieldsMap[info.name] = dossier.applicant.birthPlace;
          } else if (lower.includes("sesso") || lower.includes("gender")) {
            filledFieldsMap[info.name] = dossier.applicant.gender;
          } else if (lower.includes("cittadinanza")) {
            filledFieldsMap[info.name] = dossier.applicant.citizenship || "Italiana";
          } else if (lower.includes("telefono") || lower.includes("cell")) {
            if (dossier.applicant.phone) filledFieldsMap[info.name] = dossier.applicant.phone;
          } else if (lower.includes("mail")) {
            if (dossier.applicant.email) filledFieldsMap[info.name] = dossier.applicant.email;
          } else if (lower.includes("indirizzo_residenza") || (lower.includes("residenza") && !lower.includes("comune"))) {
            if (dossier.applicant.residence.fullAddress) filledFieldsMap[info.name] = dossier.applicant.residence.fullAddress;
          } else if (lower.includes("comune_residenza") || lower.includes("citta_residenza")) {
            if (dossier.applicant.residence.city) filledFieldsMap[info.name] = dossier.applicant.residence.city;
          } else if (lower.includes("prov_residenza") || lower.includes("provincia_residenza")) {
            if (dossier.applicant.residence.province) filledFieldsMap[info.name] = dossier.applicant.residence.province;
          } else if (lower.includes("cap_residenza") || (lower.includes("cap") && !lower.includes("capitale"))) {
            if (dossier.applicant.residence.cap) filledFieldsMap[info.name] = dossier.applicant.residence.cap;
          } else if (lower.includes("numero_documento") || lower.includes("num_doc") || lower.includes("doc_numero")) {
            if (dossier.applicant.identityDocument.number) filledFieldsMap[info.name] = dossier.applicant.identityDocument.number;
          } else if (lower.includes("rilasciato_da") || lower.includes("autorita") || lower.includes("ente_rilascio")) {
            if (dossier.applicant.identityDocument.issuedBy) filledFieldsMap[info.name] = dossier.applicant.identityDocument.issuedBy;
          } else if (lower.includes("data_rilascio")) {
            if (dossier.applicant.identityDocument.issueDate) filledFieldsMap[info.name] = dossier.applicant.identityDocument.issueDate;
          } else if (lower.includes("data_scadenza") || lower.includes("scadenza_doc")) {
            if (dossier.applicant.identityDocument.expiryDate) filledFieldsMap[info.name] = dossier.applicant.identityDocument.expiryDate;
          } else if (lower.includes("indirizzo_immobile") || lower.includes("immobile_via")) {
            if (dossier.property.address) filledFieldsMap[info.name] = `${dossier.property.address} ${dossier.property.civicNumber}, ${dossier.property.city}`.trim();
          } else if (lower.includes("comune_immobile")) {
            if (dossier.property.city) filledFieldsMap[info.name] = dossier.property.city;
          } else if (lower.includes("prezzo") || lower.includes("valore_immobile")) {
            if (dossier.property.purchasePrice > 0) filledFieldsMap[info.name] = `€ ${dossier.property.purchasePrice.toLocaleString("it-IT")}`;
          } else if (lower.includes("mutuo") || lower.includes("importo_richiesto") || lower.includes("importo_mutuo")) {
            if (dossier.loan.requestedAmount > 0) filledFieldsMap[info.name] = `€ ${dossier.loan.requestedAmount.toLocaleString("it-IT")}`;
          } else if (lower.includes("luogo") || lower.includes("firma_luogo") || lower.includes("luogo_firma")) {
            filledFieldsMap[info.name] = dossier.operation.signLocation || "INZAGO";
          } else if (lower.includes("data_firma") || lower.includes("data_oggi") || lower.includes("data_sottoscrizione")) {
            filledFieldsMap[info.name] = dossier.operation.signDate;
          }
        }
      }

      // 2. Integrazione AI gemini-3.8-flash per mapping semantico avanzato
      if (ai) {
        const prompt = `Sei un compilatore esperto di modulistica bancaria, mutui e polizze (CONSAP Fondo Prima Casa, IDD Euroansa, Istituti Bancari e Moduli Privacy).
Dato il seguente Dossier Master della pratica cliente e l'elenco dei campi AcroForm del documento PDF, associa a ciascun campo il valore corretto.

DOSSIER MASTER PRATICA CLIENTE:
${JSON.stringify(dossier, null, 2)}

CAMPI DEL FORM PDF:
${JSON.stringify(fieldInfos, null, 2)}

ISTRUZIONI DI DOMINIO CRITICHE:
1. CONTATTI REALI: Assegna sempre cellulare ("${dossier.applicant.phone}") ed email verificata ("${dossier.applicant.email}") del richiedente. Non utilizzare MAI domini fittizi tipo @prontopratica.local. Se un dato non è presente nel dossier, non valorizzarlo.
2. AUTORITÀ DOCUMENTO IDENTITÀ: Per le carte d'identità italiane, se il campo richiede l'autorità di rilascio ("rilasciato da", "autorità", "issued by"), assegna "COMUNE" oppure "${dossier.applicant.identityDocument.issuedBy}".
3. MODULI CONSAP FONDO PRIMA CASA:
   - Spunta l'opzione "acquistare" per finalità acquisto prima casa.
   - Se isUnder36 è true (isUnder36=${dossier.loan.isUnder36}), spunta tassativamente la voce "Giovane/i che non ha/hanno compiuto trentasei anni di età" o casella corrispondente.
   - Valorizza il prezzo di acquisto con "${dossier.property.purchasePrice}".
   - Imposta il luogo di firma a "${dossier.operation.signLocation}" ("INZAGO") e la data di firma alla data corrente "${dossier.operation.signDate}".
4. TIPOLOGIA VALORI:
   - Per campi di testo: fornisci la stringa corrispondente.
   - Per campi checkbox: restituisci "true" se la casella deve essere spuntata, "false" altrimenti.
   - Per campi radio: restituisci il valore dell'opzione corretta.
   - Ometti i campi non pertinenti o privi di corrispondenza nel dossier.

Restituisci ESCLUSIVAMENTE un oggetto JSON { [nomeCampo]: stringValore }.`;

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
          console.warn("AcroForm gemini-3.8-flash mapping fallback to heuristics:", geminiErr);
        }
      }

      // Regole definitive CONSAP e luogo firma
      for (const info of fieldInfos) {
        const lower = info.name.toLowerCase();
        if (info.type === "checkbox") {
          if (lower.includes("acquist")) {
            filledFieldsMap[info.name] = "true";
          }
          if (
            (lower.includes("under") || lower.includes("36") || lower.includes("giovane") || lower.includes("priorit")) &&
            dossier.loan.isUnder36
          ) {
            filledFieldsMap[info.name] = "true";
          }
        }
        if (lower.includes("luogo_firma") || lower.includes("firma_luogo") || (lower.includes("luogo") && !lower.includes("nascita"))) {
          filledFieldsMap[info.name] = "INZAGO";
        }
        if (lower.includes("data_firma") || lower.includes("data_sottoscrizione")) {
          filledFieldsMap[info.name] = dossier.operation.signDate;
        }
      }

      // Override manuali forniti dall'operatore
      if (manualOverrides) {
        Object.assign(filledFieldsMap, manualOverrides);
      }

      // Scrittura campi nel form con pdf-lib
      let filledCount = 0;
      for (const [fName, fVal] of Object.entries(filledFieldsMap)) {
        if (fVal === undefined || fVal === null || fVal === "") continue;
        try {
          const field = form.getFieldMaybe(fName);
          if (!field) continue;

          if (field instanceof PDFTextField) {
            const textToSet = String(fVal);
            try {
              field.setText(textToSet);
            } catch {
              // Sanitizzazione caratteri speciali se il font PDF è ristretto
              const sanitized = textToSet
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .replace(/[^\x20-\x7E]/g, "");
              field.setText(sanitized);
            }
            filledCount++;
          } else if (field instanceof PDFCheckBox) {
            const valStr = String(fVal).toLowerCase();
            if (valStr === "true" || valStr === "yes" || valStr === "1" || valStr === "si") {
              field.check();
            } else {
              field.uncheck();
            }
            filledCount++;
          } else if (field instanceof PDFRadioGroup) {
            try {
              field.select(String(fVal));
              filledCount++;
            } catch {}
          } else if (field instanceof PDFDropdown) {
            try {
              field.select(String(fVal));
              filledCount++;
            } catch {}
          }
        } catch (fieldWriteErr) {
          console.warn(`Could not set field ${fName}:`, fieldWriteErr);
        }
      }

      // Esegui form.flatten() per incorporare definitivamente caratteri e valori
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
        message: `Compilati con successo ${filledCount} campi interattivi nativi (AcroForm) con form.flatten().`,
      };
    }

    // RAMO B: Fallback Coordinate su Scansione / PDF Statico
    if (!ai) {
      return {
        ok: false,
        pdfBase64: pdfBytes.toString("base64"),
        filledFields: {},
        method: "overlay",
        count: 0,
        message: "Il documento è un PDF statico e GEMINI_API_KEY non è configurata.",
        error: "Missing GEMINI_API_KEY",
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

    const overlayPrompt = `Sei un assistente specializzato nella compilazione visiva su scansioni e moduli cartacei PDF statici.
Analizza il documento PDF allegato e individua le righe di puntini, box, o etichette corrispondenti ai dati del Dossier Master del cliente:

DATI CLIENTE DISPONIBILI:
- Nome e Cognome: "${dossier.applicant.fullName}"
- Nome: "${dossier.applicant.firstName}"
- Cognome: "${dossier.applicant.lastName}"
- Codice Fiscale: "${dossier.applicant.fiscalCode}"
- Data di nascita: "${dossier.applicant.birthDate}"
- Luogo di nascita: "${dossier.applicant.birthPlace}"
- Sesso: "${dossier.applicant.gender}"
- Cittadinanza: "${dossier.applicant.citizenship}"
- Email verificata: "${dossier.applicant.email}"
- Cellulare verificato: "${dossier.applicant.phone}"
- Indirizzo residenza: "${dossier.applicant.residence.fullAddress}"
- Comune residenza: "${dossier.applicant.residence.city}"
- Documento numero: "${dossier.applicant.identityDocument.number}"
- Rilasciato da: "${dossier.applicant.identityDocument.issuedBy}"
- Scadenza documento: "${dossier.applicant.identityDocument.expiryDate}"
- Datore di lavoro: "${dossier.applicant.employment.employer}"
- Netto mensile: "€ ${(dossier.loan.netMonthlyIncome ?? 0).toFixed(2)}"
- Rata massima sostenibile: "€ ${(dossier.loan.maxInstallment ?? 0).toFixed(2)}"
- Importo mutuo: "€ ${dossier.loan.requestedAmount.toLocaleString("it-IT")}"
- Prezzo immobile: "€ ${dossier.property.purchasePrice.toLocaleString("it-IT")}"
- Indirizzo immobile: "${dossier.property.address} ${dossier.property.civicNumber}, ${dossier.property.city}"
- Luogo firma: "${dossier.operation.signLocation}"
- Data firma: "${dossier.operation.signDate}"

ISTRUZIONI PER LE COORDINATE:
Per ogni dato che riesci a collocare visivamente in uno spazio vuoto, riga o casella del documento, restituisci:
- "field": etichetta descrittiva
- "text": il valore testuale esatto da scrivere
- "page": indice pagina (1 per la prima pagina)
- "ymin": coordinata superiore normalizzata da 0 a 1000
- "xmin": coordinata sinistra normalizzata da 0 a 1000
- "ymax": coordinata inferiore normalizzata da 0 a 1000
- "xmax": coordinata destra normalizzata da 0 a 1000

Restituisci ESCLUSIVAMENTE un array JSON con gli elementi individuati.`;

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

      // Conversione coordinate normalizzate (0..1000) a coordinate cartesiane pdf-lib (origine in basso a sinistra):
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
      message: `Posizionati ${writtenCount} campi mediante overlay su coordinate PDF statico.`,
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
