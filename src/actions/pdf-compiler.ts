"use server";

import { createHash, randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { GoogleGenAI, Type } from "@google/genai";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  applications,
  documents,
  type ApplicationStatus,
  type ExtractedDocumentData,
} from "@/db/schema";
import { requireSession, type SessionUser } from "@/lib/auth";
import {
  APPLICATION_STATUS_LABELS,
  defaultStorageFolders,
  isBancaFolder,
  isEuroansaFolder,
} from "@/lib/config/documents";
import {
  buildPracticeMasterDossier,
  type PracticeMasterDossier,
} from "@/lib/pdf/dossier-aggregator";
import {
  computeManualReviewInfo,
  inferCategoryAndLabel,
  inferSignatureRoleFromText,
  inspectAcroFormAndHeuristicMap,
  renderPdfWithFieldsAndSignatures,
  type AcroFormDescriptor,
  type DetectedPdfField,
  type DetectedSignatureSlot,
  type PdfFieldCategory,
  type SignatureRole,
} from "@/lib/pdf/pdf-compiler-engine";
import { downloadBlob, uploadPracticeFile } from "@/lib/storage/blob";

export type {
  DetectedPdfField,
  DetectedSignatureSlot,
  PdfFieldCategory,
  SignatureRole,
} from "@/lib/pdf/pdf-compiler-engine";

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
  hasRelazione: boolean;
}

export interface PracticeExistingPdfItem {
  id: string;
  fileName: string;
  subfolder: string;
  customLabel: string | null;
  documentType: string;
  createdAtIso: string;
}

export type CompilePdfInput =
  | FormData
  | {
      applicationId: string;
      pdfBase64?: string;
      fileName?: string;
      manualOverrides?: Record<string, string>;
    };

function resolveCompilerModels(): string[] {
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

async function generateWithModelFallback(
  ai: GoogleGenAI,
  buildReq: (
    model: string,
  ) => Parameters<GoogleGenAI["models"]["generateContent"]>[0],
) {
  const models = resolveCompilerModels();
  let lastError: unknown;

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ai.models.generateContent(buildReq(model));
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isQuotaOrUnavailable =
          msg.includes("PerDay") ||
          msg.includes("no longer available") ||
          msg.includes("404") ||
          msg.includes("NOT_FOUND");
        if (isQuotaOrUnavailable) break;

        const isTransient =
          msg.includes("503") ||
          msg.includes("429") ||
          msg.includes("UNAVAILABLE") ||
          msg.includes("RESOURCE_EXHAUSTED");
        if (!isTransient || attempt === 1) break;

        await new Promise((r) => setTimeout(r, 1400));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError ?? "Errore chiamata Gemini"));
}

async function assertCanAccessApplication(
  applicationId: string,
  session: SessionUser,
): Promise<
  | {
      ok: true;
      app: {
        id: string;
        clientName: string;
        isCouple: boolean;
        coApplicantName: string | null;
        storageFolders: string[];
        brokerId: string | null;
        isTest: boolean;
      };
    }
  | { ok: false; error: string }
> {
  const [app] = await db
    .select({
      id: applications.id,
      clientName: applications.clientName,
      isCouple: applications.isCouple,
      coApplicantName: applications.coApplicantName,
      storageFolders: applications.storageFolders,
      brokerId: applications.brokerId,
      isTest: applications.isTest,
    })
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);

  if (!app) {
    return { ok: false, error: "Pratica cliente non trovata." };
  }
  if (session.role !== "ADMIN") {
    if (app.isTest || app.brokerId !== session.id) {
      return {
        ok: false,
        error: "Non hai accesso a questa pratica.",
      };
    }
  }
  return { ok: true, app };
}

/**
 * 1. Recupera la lista delle pratiche visibili all'operatore corrente (nuove e storiche)
 */
export async function getClientFoldersForCompilerAction(): Promise<
  ClientFolderSummary[]
> {
  const session = await requireSession();

  const whereClause =
    session.role === "ADMIN"
      ? undefined
      : and(
          eq(applications.brokerId, session.id),
          eq(applications.isTest, false),
        );

  const baseQuery = db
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
      relazioneStorageKey: applications.relazioneStorageKey,
    })
    .from(applications);

  const allApps = whereClause
    ? await baseQuery.where(whereClause).orderBy(desc(applications.updatedAt))
    : await baseQuery.orderBy(desc(applications.updatedAt));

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
    hasRelazione: Boolean(a.relazioneStorageKey),
  }));
}

/**
 * 2. Recupero del Dossier Master della Pratica (incrocio di TUTTE le cartelle + Sezione Relazione)
 *    Se `forceRefresh = true`, rilegge tutti i file e la Relazione da R2/DB anche su pratiche vecchie o appena aggiornate.
 */
export async function getPracticeDossierAction(
  applicationId: string,
  forceRefresh = false,
): Promise<
  { ok: true; dossier: PracticeMasterDossier } | { ok: false; error: string }
> {
  const session = await requireSession();
  const access = await assertCanAccessApplication(applicationId, session);
  if (!access.ok) return access;
  return await buildPracticeMasterDossier(applicationId, { forceRefresh });
}

/**
 * 2b. Elenca i PDF già caricati nelle cartelle della pratica (es. moduli in BANCA o EUROANSA)
 *     e le cartelle di destinazione disponibili per salvare il PDF compilato direttamente nella pratica.
 */
export async function getPracticePdfTemplatesAction(
  applicationId: string,
): Promise<
  | {
      ok: true;
      existingPdfs: PracticeExistingPdfItem[];
      targetFolders: string[];
    }
  | { ok: false; error: string }
> {
  const session = await requireSession();
  const access = await assertCanAccessApplication(applicationId, session);
  if (!access.ok) return access;

  const docs = await db
    .select({
      id: documents.id,
      rawFileName: documents.rawFileName,
      renamedFileName: documents.renamedFileName,
      storageSubfolder: documents.storageSubfolder,
      customLabel: documents.customLabel,
      documentType: documents.documentType,
      driveFileId: documents.driveFileId,
      createdAt: documents.createdAt,
    })
    .from(documents)
    .where(
      and(
        eq(documents.applicationId, applicationId),
        eq(documents.filePurged, false),
      ),
    )
    .orderBy(desc(documents.createdAt));

  const existingPdfs: PracticeExistingPdfItem[] = docs
    .filter((d) => {
      if (!d.driveFileId) return false;
      const name = (d.renamedFileName || d.rawFileName || "").toLowerCase();
      return name.endsWith(".pdf") || d.driveFileId.toLowerCase().endsWith(".pdf");
    })
    .sort((a, b) => {
      // Metti in cima i moduli già presenti in EUROANSA o BANCA
      const aScore =
        isEuroansaFolder(a.storageSubfolder) || isBancaFolder(a.storageSubfolder)
          ? 0
          : 1;
      const bScore =
        isEuroansaFolder(b.storageSubfolder) || isBancaFolder(b.storageSubfolder)
          ? 0
          : 1;
      return aScore - bScore;
    })
    .map((d) => ({
      id: d.id,
      fileName: d.renamedFileName || d.rawFileName,
      subfolder: (d.storageSubfolder || "EUROANSA").trim(),
      customLabel: d.customLabel,
      documentType: d.documentType,
      createdAtIso: d.createdAt.toISOString(),
    }));

  const baseFolders =
    access.app.storageFolders && access.app.storageFolders.length > 0
      ? access.app.storageFolders
      : defaultStorageFolders(
          access.app.clientName,
          access.app.isCouple,
          access.app.coApplicantName,
        );

  // Metti EUROANSA e BANCA in cima come destinazioni preferite per i moduli compilati
  const orderedSet = new Set<string>(["EUROANSA", "BANCA"]);
  for (const f of baseFolders) {
    if (f.trim()) orderedSet.add(f.trim());
  }

  return {
    ok: true,
    existingPdfs,
    targetFolders: Array.from(orderedSet),
  };
}

/**
 * 2c. Carica un PDF già presente in una cartella della pratica direttamente da Cloudflare R2
 */
export async function loadPracticeDocumentPdfAction(
  applicationId: string,
  documentId: string,
): Promise<
  | { ok: true; pdfBase64: string; fileName: string; subfolder: string }
  | { ok: false; error: string }
> {
  const session = await requireSession();
  const access = await assertCanAccessApplication(applicationId, session);
  if (!access.ok) return access;

  const [doc] = await db
    .select({
      id: documents.id,
      applicationId: documents.applicationId,
      rawFileName: documents.rawFileName,
      renamedFileName: documents.renamedFileName,
      storageSubfolder: documents.storageSubfolder,
      driveFileId: documents.driveFileId,
    })
    .from(documents)
    .where(
      and(
        eq(documents.id, documentId),
        eq(documents.applicationId, applicationId),
      ),
    )
    .limit(1);

  if (!doc || !doc.driveFileId) {
    return { ok: false, error: "File PDF non trovato in archivio R2." };
  }

  try {
    const { buffer } = await downloadBlob(doc.driveFileId);
    return {
      ok: true,
      pdfBase64: buffer.toString("base64"),
      fileName: doc.renamedFileName || doc.rawFileName || "Modulo.pdf",
      subfolder: (doc.storageSubfolder || "EUROANSA").trim(),
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Impossibile scaricare il PDF dalla cartella pratica.",
    };
  }
}

/**
 * 2d. Salva il PDF compilato (e firmato) DIRETTAMENTE nella cartella della pratica su Cloudflare R2 + PostgreSQL
 */
export async function saveCompiledPdfToPracticeAction(params: {
  applicationId: string;
  targetSubfolder: string;
  fileName: string;
  customLabel?: string;
  pdfBase64: string;
}): Promise<
  | {
      ok: true;
      documentId: string;
      savedFileName: string;
      subfolder: string;
    }
  | { ok: false; error: string }
> {
  try {
    const session = await requireSession();
    const access = await assertCanAccessApplication(
      params.applicationId,
      session,
    );
    if (!access.ok) return access;

    const cleanB64 = (params.pdfBase64 || "")
      .trim()
      .replace(/^data:application\/pdf;base64,/, "");
    const buffer = Buffer.from(cleanB64, "base64");
    if (buffer.length === 0) {
      return { ok: false, error: "Il PDF compilato è vuoto." };
    }

    const subfolder = (params.targetSubfolder || "EUROANSA").trim() || "EUROANSA";
    const baseRaw = (params.fileName || "Modulo_Compilato.pdf")
      .replace(/[\\/]+/g, "_")
      .replace(/\.pdf$/i, "")
      .trim();
    const safeFileName = `${baseRaw || "Modulo_Compilato"}.pdf`;

    const uploaded = await uploadPracticeFile({
      applicationId: params.applicationId,
      subfolder,
      fileName: safeFileName,
      mimeType: "application/pdf",
      buffer,
    });

    const fileHash = createHash("sha256").update(buffer).digest("hex");
    const extractedMeta: ExtractedDocumentData = isBancaFolder(subfolder)
      ? { bancaDocType: "Documento_Banca" }
      : isEuroansaFolder(subfolder)
        ? { euroansaDocType: "Modulo_Euroansa" }
        : {};

    // Se esiste già un file con lo stesso nome nella stessa sottocartella, aggiorna la riga evitando duplicati
    const [existing] = await db
      .select({ id: documents.id })
      .from(documents)
      .where(
        and(
          eq(documents.applicationId, params.applicationId),
          eq(documents.storageSubfolder, subfolder),
          eq(documents.renamedFileName, safeFileName),
          eq(documents.filePurged, false),
        ),
      )
      .limit(1);

    let documentId: string;
    if (existing) {
      documentId = existing.id;
      await db
        .update(documents)
        .set({
          rawFileName: safeFileName,
          renamedFileName: safeFileName,
          driveFileId: uploaded.pathname,
          driveFileUrl: `/api/files/${documentId}`,
          fileHash,
          fileSize: buffer.length,
          isValid: true,
          analysisStatus: "done",
          customLabel: params.customLabel?.trim() || baseRaw,
          extractedData: extractedMeta,
        })
        .where(eq(documents.id, documentId));
    } else {
      documentId = randomUUID();
      await db.insert(documents).values({
        id: documentId,
        applicationId: params.applicationId,
        rawFileName: safeFileName,
        renamedFileName: safeFileName,
        documentType: "SCONOSCIUTO",
        driveFileId: uploaded.pathname,
        driveFileUrl: `/api/files/${documentId}`,
        fileHash,
        fileSize: buffer.length,
        storageSubfolder: subfolder,
        isValid: true,
        filePurged: false,
        analysisStatus: "done",
        extractedData: extractedMeta,
        validationIssues: [],
        customLabel: params.customLabel?.trim() || baseRaw,
      });
    }

    // Assicura che la sottocartella sia registrata in storageFolders della pratica
    const currentFolders =
      access.app.storageFolders && access.app.storageFolders.length > 0
        ? access.app.storageFolders
        : defaultStorageFolders(
            access.app.clientName,
            access.app.isCouple,
            access.app.coApplicantName,
          );
    if (!currentFolders.includes(subfolder)) {
      await db
        .update(applications)
        .set({
          storageFolders: [...currentFolders, subfolder],
          updatedAt: new Date(),
        })
        .where(eq(applications.id, params.applicationId));
    } else {
      await db
        .update(applications)
        .set({ updatedAt: new Date() })
        .where(eq(applications.id, params.applicationId));
    }

    revalidatePath(`/dashboard/applications/${params.applicationId}`);
    revalidatePath(`/dashboard/files/${params.applicationId}`);
    revalidatePath("/dashboard/files");
    revalidatePath("/dashboard");

    return {
      ok: true,
      documentId,
      savedFileName: safeFileName,
      subfolder,
    };
  } catch (err) {
    console.error("[saveCompiledPdfToPracticeAction] error:", err);
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Errore durante il salvataggio del PDF nella pratica.",
    };
  }
}

async function mapAcroFormWithGemini(params: {
  ai: GoogleGenAI;
  descriptors: AcroFormDescriptor[];
  dossier: PracticeMasterDossier;
}): Promise<Record<string, string>> {
  const prompt = `Sei un compilatore esperto di modulistica bancaria, mutui e polizze (CONSAP Fondo Prima Casa, IDD Euroansa, Istituti Bancari, Adeguata Verifica e Moduli Privacy).
Dato il seguente Dossier Master della pratica cliente (estratto da TUTTE le cartelle del cliente + dalla Relazione Broker, inclusi eventuale Cointestatario ed eventuale Garante) e l'elenco completo dei campi AcroForm del PDF (inclusi campi testo e crocette/checkbox), associa a ciascun campo il valore corretto.

DOSSIER MASTER PRATICA CLIENTE:
${JSON.stringify(params.dossier, null, 2)}

CAMPI ACROFORM DEL PDF:
${JSON.stringify(params.descriptors, null, 2)}

REGOLE CRITICHE:
1. CONTATTI REALI: Usa sempre cellulare ("${params.dossier.applicant.phone}") ed email reale ("${params.dossier.applicant.email}"). Non usare MAI indirizzi fittizi con @prontopratica.local. Se un dato manca nel dossier, restituisci "".
2. COINTESTATARIO E GARANTE:
   - Nei campi del secondo richiedente / cointestatario / coniuge usa esclusivamente i dati di "coApplicant" (se presenti, altrimenti "").
   - Nei campi del garante / fideiussore / terzo datore usa esclusivamente i dati di "guarantor" (se presenti nel dossier, altrimenti ""). NON inserire MAI i dati del richiedente principale negli spazi del Garante!
3. CROCETTE (CHECKBOX):
   - Per le crocette chiaramente deducibili dal dossier (es. finalità acquisto prima casa, sesso M/F, Under 36 = ${params.dossier.loan.isUnder36}, stato civile, regime patrimoniale se presente nelle note relazione) imposta "true" o "false".
   - Per consensi marketing/profilazione/commerciali facoltativi imposta "false" di default (l'operatore potrà barrarli manualmente).
4. LUOGO E DATA FIRMA:
   - Luogo firma: "${params.dossier.operation.signLocation || "INZAGO"}", Data firma: "${params.dossier.operation.signDate}".

Restituisci SOLO un oggetto JSON { [nomeCampoEsatto]: valoreStringa }.`;

  const res = await generateWithModelFallback(params.ai, (model) => ({
    model,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.1,
    },
  }));

  const parsed = JSON.parse(res.text?.trim() || "{}") as Record<
    string,
    unknown
  >;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (v === null || v === undefined) continue;
    out[k] = String(v);
  }
  return out;
}

async function detectVisualSignatureSlotsWithGemini(params: {
  ai: GoogleGenAI;
  pdfBytes: Buffer;
  pageCount: number;
  hasGuarantor: boolean;
}): Promise<DetectedSignatureSlot[]> {
  const prompt = `Esamina visivamente tutte le pagine di questo modulo PDF e individua TUTTI gli spazi, riquadri o righe destinati alla FIRMA AUTOGRAFA A MANO del cliente richiedente, del cointestatario o dell'eventuale garante (es. "Firma del Richiedente", "Firma del Cliente", "Firma per accettazione", "Firma consenso privacy", "Firma Cointestatario", "Firma del Garante / Fideiussore").
IMPORTANTE:
- NON includere gli spazi dedicati a "Firma dell'Intermediario / Collaboratore / Banca / Consulente" riservati alla banca o all'agente: includi SOLO gli spazi dove firmano Richiedente ("applicant"), Cointestatario ("co_applicant") o Garante ("guarantor").
- NON includere i campi "Luogo" o "Data": restituisci il rettangolo esatto dove va apposta graficamente la firma scritta a penna (appena sopra la linea o dentro il riquadro firma).
- Coordinate normalizzate da 0 a 1000 con origine (0,0) in ALTO A SINISTRA della pagina:
  * page: numero pagina da 1 a ${params.pageCount}
  * xmin, ymin, xmax, ymax: rettangolo dell'area firma (larghezza tipica 140..320, altezza tipica 35..80 su scala 1000)
  * role: "applicant" per il richiedente principale, "co_applicant" per cointestatario / secondo richiedente, "guarantor" per garante / fideiussore / terzo datore.
  * label: etichetta chiara in italiano.`;

  const response = await generateWithModelFallback(params.ai, (model) => ({
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              data: params.pdfBytes.toString("base64"),
              mimeType: "application/pdf",
            },
          },
          { text: prompt },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      temperature: 0.1,
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING },
            role: {
              type: Type.STRING,
              enum: ["applicant", "co_applicant", "guarantor"],
            },
            page: { type: Type.INTEGER },
            xmin: { type: Type.NUMBER },
            ymin: { type: Type.NUMBER },
            xmax: { type: Type.NUMBER },
            ymax: { type: Type.NUMBER },
          },
          required: ["label", "role", "page", "xmin", "ymin", "xmax", "ymax"],
        },
      },
    },
  }));

  const raw = JSON.parse(response.text?.trim() || "[]") as Array<{
    label: string;
    role?: string;
    page: number;
    xmin: number;
    ymin: number;
    xmax: number;
    ymax: number;
  }>;

  if (!Array.isArray(raw)) return [];

  return raw
    .filter(
      (s) =>
        typeof s.xmin === "number" &&
        typeof s.ymin === "number" &&
        typeof s.xmax === "number" &&
        typeof s.ymax === "number",
    )
    .map((s, idx) => {
      const role: SignatureRole =
        s.role === "guarantor"
          ? "guarantor"
          : s.role === "co_applicant"
            ? "co_applicant"
            : inferSignatureRoleFromText(s.label || "");
      const xmin = Math.max(0, Math.min(950, Math.round(s.xmin)));
      const ymin = Math.max(0, Math.min(960, Math.round(s.ymin)));
      const xmax = Math.max(xmin + 60, Math.min(1000, Math.round(s.xmax)));
      const ymax = Math.max(ymin + 24, Math.min(1000, Math.round(s.ymax)));
      return {
        id: `vis_sig_${idx + 1}`,
        label: s.label?.trim() || `Firma ${idx + 1}`,
        role,
        page: Math.max(1, Math.min(params.pageCount, Math.round(s.page || 1))),
        xmin,
        ymin,
        xmax,
        ymax,
        enabled: role === "guarantor" ? params.hasGuarantor : true,
        scalePercent: 100,
        offsetXPt: 0,
        offsetYPt: 0,
      } satisfies DetectedSignatureSlot;
    });
}

const VALID_CATEGORIES: PdfFieldCategory[] = [
  "Richiedente",
  "Cointestatario",
  "Garante & Terzi",
  "Immobile",
  "Mutuo & Reddito",
  "Crocette & Consensi",
  "Firma & Data",
];

async function analyzeStaticPdfFieldsAndSignaturesWithGemini(params: {
  ai: GoogleGenAI;
  pdfBytes: Buffer;
  pageCount: number;
  dossier: PracticeMasterDossier;
}): Promise<{
  fields: DetectedPdfField[];
  signatureSlots: DetectedSignatureSlot[];
}> {
  const realEmail =
    params.dossier.applicant.email &&
    !params.dossier.applicant.email.toLowerCase().includes("prontopratica.local")
      ? params.dossier.applicant.email
      : "";
  const hasGuarantor = Boolean(params.dossier.guarantor?.fullName);

  const prompt = `Sei un motore di analisi e compilazione millimetrica per moduli PDF bancari, assicurativi, privacy, CONSAP e IDD Euroansa (privi di AcroForm).
Analizza visivamente TUTTE le pagine del PDF allegato e restituisci un oggetto JSON con TUTTI gli spazi compilabili, TUTTE le caselle/crocette ("fields") e TUTTI gli spazi firma ("signatureSlots").

DOSSIER MASTER PRATICA CLIENTE (estratto da tutte le cartelle + Relazione Broker):
${JSON.stringify(
  {
    ...params.dossier,
    applicant: {
      ...params.dossier.applicant,
      email: realEmail,
    },
  },
  null,
  2,
)}

1. REGOLE CRITICHE PER "fields" (TUTTI gli spazi testo E TUTTE le crocette [ ]):
   - RILEVA OGNI SINGOLO SPAZIO E OGNI SINGOLA CROCETTA DEL MODULO, ANCHE SE IL DATO NON È PRESENTE NEL DOSSIER (es. sezioni Garante / Terzo datore, opzioni alternative, consensi privacy/marketing, campi facoltativi): l'operatore deve vedere TUTTI gli spazi e TUTTE le crocette nell'interfaccia per scegliere manualmente dove riempire e quali crocette barrare!
   - Per gli spazi di testo usa kind="text":
     * Se il dato è presente e certo nel Dossier Master (per Richiedente, Cointestatario, Garante se presente, Immobile, Mutuo, Luogo/Data), inseriscilo in "value" e imposta needsManualReview=false.
     * Se lo spazio riguarda un GARANTE / FIDEIUSSORE / TERZO DATORE, usa category="Garante & Terzi", imposta SEMPRE needsManualReview=true e metti i dati di "guarantor" solo se presenti nel dossier (altrimenti value="").
     * Se lo spazio richiede un dato non presente nelle cartelle né nella relazione, includilo con value="" e needsManualReview=true.
   - Per TUTTE le caselle di spunta / crocette [ ] (es. [ ] Acquisto prima casa, [ ] Surroga, [ ] Under 36, [ ] Separazione/Comunione beni, [ ] Consenso 1 / Marketing / Profilazione, [ ] Sì / [ ] No) usa kind="checkbox" e category="Crocette & Consensi":
     * Imposta value="true" se va barrata secondo il dossier, altrimenti value="false".
     * Se è una crocetta discrezionale/facoltativa (marketing, polizze, opzioni non note dal dossier), imposta needsManualReview=true e reviewReason con una breve indicazione per l'operatore.
   - Coordinate normalizzate 0..1000 con origine (0,0) in ALTO A SINISTRA della pagina:
     * page: numero pagina (1..${params.pageCount})
     * xmin, ymin, xmax, ymax: rettangolo esatto dello spazio vuoto/riga in cui stampare il testo o della casellina quadrata della crocetta.

2. REGOLE PER "signatureSlots" (spazi dove apporre la foto scontornata della firma autografa):
   - Individua TUTTI gli spazi o righe destinati alla FIRMA AUTOGRAFA del Richiedente (role="applicant"), del Cointestatario (role="co_applicant") o del Garante (role="guarantor") in tutte le pagine.
   - NON includere firme riservate alla Banca o all'Intermediario/Collaboratore, e NON inserire la firma come testo in "fields".`;

  const response = await generateWithModelFallback(params.ai, (model) => ({
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              data: params.pdfBytes.toString("base64"),
              mimeType: "application/pdf",
            },
          },
          { text: prompt },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      temperature: 0.1,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          fields: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  enum: VALID_CATEGORIES,
                },
                kind: { type: Type.STRING, enum: ["text", "checkbox"] },
                value: { type: Type.STRING },
                needsManualReview: { type: Type.BOOLEAN },
                reviewReason: { type: Type.STRING },
                page: { type: Type.INTEGER },
                xmin: { type: Type.NUMBER },
                ymin: { type: Type.NUMBER },
                xmax: { type: Type.NUMBER },
                ymax: { type: Type.NUMBER },
                fontSize: { type: Type.NUMBER },
              },
              required: [
                "label",
                "category",
                "kind",
                "value",
                "page",
                "xmin",
                "ymin",
                "xmax",
                "ymax",
              ],
            },
          },
          signatureSlots: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                role: {
                  type: Type.STRING,
                  enum: ["applicant", "co_applicant", "guarantor"],
                },
                page: { type: Type.INTEGER },
                xmin: { type: Type.NUMBER },
                ymin: { type: Type.NUMBER },
                xmax: { type: Type.NUMBER },
                ymax: { type: Type.NUMBER },
              },
              required: [
                "label",
                "role",
                "page",
                "xmin",
                "ymin",
                "xmax",
                "ymax",
              ],
            },
          },
        },
        required: ["fields", "signatureSlots"],
      },
    },
  }));

  const parsed = JSON.parse(
    response.text?.trim() || '{"fields":[],"signatureSlots":[]}',
  ) as {
    fields?: Array<{
      label: string;
      category?: PdfFieldCategory;
      kind?: "text" | "checkbox";
      value?: string;
      needsManualReview?: boolean;
      reviewReason?: string;
      page?: number;
      xmin: number;
      ymin: number;
      xmax: number;
      ymax: number;
      fontSize?: number;
    }>;
    signatureSlots?: Array<{
      label: string;
      role?: string;
      page?: number;
      xmin: number;
      ymin: number;
      xmax: number;
      ymax: number;
    }>;
  };

  const fields: DetectedPdfField[] = (parsed.fields ?? []).map((f, idx) => {
    const kind = f.kind === "checkbox" ? "checkbox" : "text";
    const fallbackMeta = inferCategoryAndLabel(
      f.label || `Campo ${idx + 1}`,
      kind,
    );
    const category = VALID_CATEGORIES.includes(f.category as PdfFieldCategory)
      ? (f.category as PdfFieldCategory)
      : fallbackMeta.category;
    const val = f.value ?? "";
    const computedReview = computeManualReviewInfo({
      labelOrName: f.label || "",
      category,
      kind,
      value: val,
      hasGuarantorInDossier: hasGuarantor,
    });

    return {
      id: `overlay_${idx + 1}`,
      label: f.label?.trim() || fallbackMeta.label,
      category,
      kind,
      source: "overlay",
      value: val,
      enabled: computedReview.enabled,
      needsManualReview: Boolean(
        f.needsManualReview || computedReview.needsManualReview,
      ),
      reviewReason: f.reviewReason?.trim() || computedReview.reviewReason,
      page: Math.max(1, Math.min(params.pageCount, Math.round(f.page || 1))),
      xmin: Math.max(0, Math.min(990, Math.round(f.xmin))),
      ymin: Math.max(0, Math.min(990, Math.round(f.ymin))),
      xmax: Math.max(0, Math.min(1000, Math.round(f.xmax))),
      ymax: Math.max(0, Math.min(1000, Math.round(f.ymax))),
      fontSize: f.fontSize,
    };
  });

  const signatureSlots: DetectedSignatureSlot[] = (
    parsed.signatureSlots ?? []
  ).map((s, idx) => {
    const role: SignatureRole =
      s.role === "guarantor"
        ? "guarantor"
        : s.role === "co_applicant"
          ? "co_applicant"
          : inferSignatureRoleFromText(s.label || "");
    const xmin = Math.max(0, Math.min(950, Math.round(s.xmin)));
    const ymin = Math.max(0, Math.min(960, Math.round(s.ymin)));
    const xmax = Math.max(xmin + 60, Math.min(1000, Math.round(s.xmax)));
    const ymax = Math.max(ymin + 24, Math.min(1000, Math.round(s.ymax)));
    return {
      id: `sig_${idx + 1}`,
      label: s.label?.trim() || `Firma ${idx + 1}`,
      role,
      page: Math.max(1, Math.min(params.pageCount, Math.round(s.page || 1))),
      xmin,
      ymin,
      xmax,
      ymax,
      enabled: role === "guarantor" ? hasGuarantor : true,
      scalePercent: 100,
      offsetXPt: 0,
      offsetYPt: 0,
    };
  });

  return { fields, signatureSlots };
}

/**
 * 3. Analisi Intelligente AI + Prima Compilazione del PDF (Tutti gli spazi + Tutte le crocette + Rilevamento Spazi Firma)
 */
export async function analyzePdfForCompilationAction(
  formData: FormData,
): Promise<
  | {
      ok: true;
      pdfBase64: string;
      method: "acroform" | "overlay";
      pageCount: number;
      fields: DetectedPdfField[];
      signatureSlots: DetectedSignatureSlot[];
      filledFieldsCount: number;
      stampedSignaturesCount: number;
      manualReviewCount: number;
      message: string;
    }
  | {
      ok: false;
      error: string;
    }
> {
  try {
    const session = await requireSession();
    const applicationId = String(formData.get("applicationId") ?? "").trim();
    if (!applicationId) {
      return { ok: false, error: "Seleziona una pratica cliente." };
    }

    const access = await assertCanAccessApplication(applicationId, session);
    if (!access.ok) return access;

    const fileEntry = formData.get("file");
    let pdfBytes: Buffer;
    if (fileEntry instanceof Blob) {
      pdfBytes = Buffer.from(await fileEntry.arrayBuffer());
    } else {
      const b64 = String(formData.get("pdfBase64") ?? "");
      pdfBytes = Buffer.from(b64, "base64");
    }

    if (!pdfBytes || pdfBytes.length === 0) {
      return { ok: false, error: "File PDF mancante o vuoto." };
    }

    const applicantSignaturePngBase64 = String(
      formData.get("applicantSignaturePngBase64") ?? "",
    ).trim();
    const coApplicantSignaturePngBase64 = String(
      formData.get("coApplicantSignaturePngBase64") ?? "",
    ).trim();
    const guarantorSignaturePngBase64 = String(
      formData.get("guarantorSignaturePngBase64") ?? "",
    ).trim();

    const dossierRes = await buildPracticeMasterDossier(applicationId);
    if (!dossierRes.ok) {
      return { ok: false, error: dossierRes.error };
    }
    const dossier = dossierRes.dossier;
    const hasGuarantor = Boolean(dossier.guarantor?.fullName);

    const { pageCount, descriptors, initialFields, acroSignatureSlots } =
      await inspectAcroFormAndHeuristicMap(pdfBytes, dossier);

    if (pageCount === 0) {
      return { ok: false, error: "Il PDF non contiene pagine valide." };
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

    let finalFields: DetectedPdfField[] = [];
    let finalSignatureSlots: DetectedSignatureSlot[] = [];
    let method: "acroform" | "overlay" = "acroform";

    if (descriptors.length > 0) {
      method = "acroform";
      let aiMap: Record<string, string> = {};

      if (ai) {
        const [mappedRes, visualSigsRes] = await Promise.allSettled([
          mapAcroFormWithGemini({ ai, descriptors, dossier }),
          acroSignatureSlots.length === 0
            ? detectVisualSignatureSlotsWithGemini({
                ai,
                pdfBytes,
                pageCount,
                hasGuarantor,
              })
            : Promise.resolve([]),
        ]);

        if (mappedRes.status === "fulfilled") {
          aiMap = mappedRes.value;
        }
        if (
          acroSignatureSlots.length === 0 &&
          visualSigsRes.status === "fulfilled"
        ) {
          finalSignatureSlots = visualSigsRes.value;
        }
      }

      if (acroSignatureSlots.length > 0) {
        finalSignatureSlots = acroSignatureSlots;
      }

      finalFields = initialFields.map((field) => {
        const lower = field.id.toLowerCase();
        let nextVal = aiMap[field.id] ?? field.value;

        if (field.kind === "checkbox") {
          if (lower.includes("acquist")) nextVal = "true";
          if (
            (lower.includes("under") ||
              lower.includes("36") ||
              lower.includes("giovane") ||
              lower.includes("priorit")) &&
            dossier.loan.isUnder36
          ) {
            nextVal = "true";
          }
        }
        if (
          lower.includes("luogo_firma") ||
          lower.includes("firma_luogo") ||
          (lower.includes("luogo") && !lower.includes("nasc"))
        ) {
          nextVal = dossier.operation.signLocation || "INZAGO";
        }
        if (
          lower.includes("data_firma") ||
          lower.includes("data_sottoscrizione")
        ) {
          nextVal = dossier.operation.signDate;
        }

        const cleanVal = nextVal ?? "";
        const review = computeManualReviewInfo({
          labelOrName: field.id,
          category: field.category,
          kind: field.kind,
          value: cleanVal,
          hasGuarantorInDossier: hasGuarantor,
        });

        return {
          ...field,
          value: cleanVal,
          enabled: review.enabled,
          needsManualReview: review.needsManualReview,
          reviewReason: review.reviewReason,
        };
      });
    } else {
      method = "overlay";
      if (!ai) {
        return {
          ok: false,
          error:
            "Il PDF è statico/scansionato e GEMINI_API_KEY non è configurata sul server.",
        };
      }

      const analyzed = await analyzeStaticPdfFieldsAndSignaturesWithGemini({
        ai,
        pdfBytes,
        pageCount,
        dossier,
      });
      finalFields = analyzed.fields;
      finalSignatureSlots = analyzed.signatureSlots;
    }

    const rendered = await renderPdfWithFieldsAndSignatures({
      pdfBytes,
      fields: finalFields,
      signatureSlots: finalSignatureSlots,
      applicantSignaturePngBase64: applicantSignaturePngBase64 || null,
      coApplicantSignaturePngBase64: coApplicantSignaturePngBase64 || null,
      guarantorSignaturePngBase64: guarantorSignaturePngBase64 || null,
      flatten: true,
    });

    const manualReviewCount = finalFields.filter(
      (f) => f.needsManualReview,
    ).length;
    const crocetteCount = finalFields.filter(
      (f) => f.kind === "checkbox",
    ).length;
    const sigNotice =
      finalSignatureSlots.length > 0
        ? ` · ${finalSignatureSlots.length} spazi firma`
        : "";
    const manualNotice =
      manualReviewCount > 0
        ? ` · ${manualReviewCount} campi/crocette a tua scelta`
        : "";

    return {
      ok: true,
      pdfBase64: Buffer.from(rendered.pdfBytes).toString("base64"),
      method,
      pageCount,
      fields: finalFields,
      signatureSlots: finalSignatureSlots,
      filledFieldsCount: rendered.filledFieldsCount,
      stampedSignaturesCount: rendered.stampedSignaturesCount,
      manualReviewCount,
      message: `Rilevati ${finalFields.length} spazi (${crocetteCount} crocette)${sigNotice}${manualNotice}.`,
    };
  } catch (err) {
    console.error("[analyzePdfForCompilationAction] error:", err);
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Errore durante l'analisi e compilazione del PDF.",
    };
  }
}

/**
 * 4. Rigenerazione Istantanea PDF (< 250ms, Zero chiamate AI) quando l'operatore
 *    attiva/disattiva uno spazio, spunta una crocetta, compila un garante o carica/sposta una foto firma.
 */
export async function renderCompiledPdfAction(formData: FormData): Promise<
  | {
      ok: true;
      pdfBase64: string;
      filledFieldsCount: number;
      stampedSignaturesCount: number;
    }
  | {
      ok: false;
      error: string;
    }
> {
  try {
    await requireSession();

    const fileEntry = formData.get("file");
    let pdfBytes: Buffer;
    if (fileEntry instanceof Blob) {
      pdfBytes = Buffer.from(await fileEntry.arrayBuffer());
    } else {
      const b64 = String(formData.get("pdfBase64") ?? "");
      pdfBytes = Buffer.from(b64, "base64");
    }

    if (!pdfBytes || pdfBytes.length === 0) {
      return { ok: false, error: "File PDF originale non trovato." };
    }

    const fieldsRaw = String(formData.get("fields") ?? "[]");
    const sigSlotsRaw = String(formData.get("signatureSlots") ?? "[]");
    const fields = JSON.parse(fieldsRaw) as DetectedPdfField[];
    const signatureSlots = JSON.parse(sigSlotsRaw) as DetectedSignatureSlot[];

    const applicantSignaturePngBase64 = String(
      formData.get("applicantSignaturePngBase64") ?? "",
    ).trim();
    const coApplicantSignaturePngBase64 = String(
      formData.get("coApplicantSignaturePngBase64") ?? "",
    ).trim();
    const guarantorSignaturePngBase64 = String(
      formData.get("guarantorSignaturePngBase64") ?? "",
    ).trim();

    const rendered = await renderPdfWithFieldsAndSignatures({
      pdfBytes,
      fields: Array.isArray(fields) ? fields : [],
      signatureSlots: Array.isArray(signatureSlots) ? signatureSlots : [],
      applicantSignaturePngBase64: applicantSignaturePngBase64 || null,
      coApplicantSignaturePngBase64: coApplicantSignaturePngBase64 || null,
      guarantorSignaturePngBase64: guarantorSignaturePngBase64 || null,
      flatten: true,
    });

    return {
      ok: true,
      pdfBase64: Buffer.from(rendered.pdfBytes).toString("base64"),
      filledFieldsCount: rendered.filledFieldsCount,
      stampedSignaturesCount: rendered.stampedSignaturesCount,
    };
  } catch (err) {
    console.error("[renderCompiledPdfAction] error:", err);
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Errore durante l'aggiornamento del PDF.",
    };
  }
}

/**
 * Compatibilità legacy con eventuali chiamanti esistenti di compilePdfUniversalAction
 */
export async function compilePdfUniversalAction(
  input: CompilePdfInput,
): Promise<{
  ok: boolean;
  pdfBase64: string;
  filledFields: Record<string, string>;
  method: "acroform" | "overlay";
  count: number;
  message: string;
  error?: string;
}> {
  const fd =
    input instanceof FormData
      ? input
      : (() => {
          const f = new FormData();
          f.append("applicationId", input.applicationId);
          if (input.fileName) f.append("fileName", input.fileName);
          if (input.pdfBase64) f.append("pdfBase64", input.pdfBase64);
          if (input.manualOverrides) {
            f.append("manualOverrides", JSON.stringify(input.manualOverrides));
          }
          return f;
        })();

  const res = await analyzePdfForCompilationAction(fd);
  if (!res.ok) {
    return {
      ok: false,
      pdfBase64: "",
      filledFields: {},
      method: "acroform",
      count: 0,
      message: res.error,
      error: res.error,
    };
  }

  let fields = res.fields;
  const overridesRaw = fd.get("manualOverrides");
  if (typeof overridesRaw === "string" && overridesRaw) {
    try {
      const overrides = JSON.parse(overridesRaw) as Record<string, string>;
      fields = fields.map((field) =>
        field.id in overrides
          ? {
              ...field,
              enabled: true,
              value: overrides[field.id] ?? field.value,
            }
          : field,
      );
      const renderFd = new FormData();
      const origFile = fd.get("file");
      if (origFile instanceof Blob) {
        renderFd.append("file", origFile);
      } else if (fd.get("pdfBase64")) {
        renderFd.append("pdfBase64", String(fd.get("pdfBase64")));
      }
      renderFd.append("fields", JSON.stringify(fields));
      renderFd.append("signatureSlots", JSON.stringify(res.signatureSlots));
      const rerendered = await renderCompiledPdfAction(renderFd);
      if (rerendered.ok) {
        const map: Record<string, string> = {};
        for (const f of fields) {
          if (f.enabled !== false && f.value) map[f.id] = f.value;
        }
        return {
          ok: true,
          pdfBase64: rerendered.pdfBase64,
          filledFields: map,
          method: res.method,
          count: rerendered.filledFieldsCount,
          message: res.message,
        };
      }
    } catch {
      // ignore invalid overrides
    }
  }

  const filledMap: Record<string, string> = {};
  for (const f of fields) {
    if (f.enabled !== false && f.value) filledMap[f.id] = f.value;
  }

  return {
    ok: true,
    pdfBase64: res.pdfBase64,
    filledFields: filledMap,
    method: res.method,
    count: res.filledFieldsCount,
    message: res.message,
  };
}
