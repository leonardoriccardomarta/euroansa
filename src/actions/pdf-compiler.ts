"use server";

import { createHash, randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { GoogleGenAI, Type, type Part } from "@google/genai";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  applications,
  documents,
  practiceSignatures,
  type ApplicationStatus,
  type ExtractedDocumentData,
} from "@/db/schema";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import { isAdminLike, requireSession, type SessionUser } from "@/lib/auth";
import {
  APPLICATION_STATUS_LABELS,
  isBancaFolder,
  isEuroansaFolder,
} from "@/lib/config/documents";
import { resolveStudioStorageFolders } from "@/lib/config/studio-config";
import {
  assertStudioApplicationAccess,
  getStudioConfigAndFolder,
} from "@/lib/studio-context";
import {
  buildPracticeMasterDossier,
  type PracticeMasterDossier,
} from "@/lib/pdf/dossier-aggregator";
import {
  buildDossierForSubject,
  computeManualReviewInfo,
  inferCategoryAndLabel,
  inferSignatureRoleFromText,
  inspectAcroFormAndHeuristicMap,
  renderPdfWithFieldsAndSignatures,
  type AcroFormDescriptor,
  type CompileSubjectMode,
  type DetectedPdfField,
  type DetectedSignatureSlot,
  type PdfFieldCategory,
  type PdfFieldLayout,
  type SignatureRole,
} from "@/lib/pdf/pdf-compiler-engine";
import { downloadBlob, uploadPracticeFile } from "@/lib/storage/blob";

export type {
  CompileSubjectMode,
  DetectedPdfField,
  DetectedSignatureSlot,
  PdfFieldCategory,
  PdfFieldLayout,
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
        studioId: string | null;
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
  const res = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in res) {
    return {
      ok: false,
      error:
        res.error === "Forbidden"
          ? "Non hai accesso a questa pratica."
          : res.error,
    };
  }
  return { ok: true, app: res.app };
}

/**
 * 1. Recupera la lista delle pratiche visibili all'operatore corrente (nuove e storiche)
 */
export async function getClientFoldersForCompilerAction(): Promise<
  ClientFolderSummary[]
> {
  const session = await requireSession();
  const adminLike = isAdminLike(session.role);

  const whereClause = adminLike
    ? eq(applications.studioId, session.studioId)
    : and(
        eq(applications.studioId, session.studioId),
        eq(applications.brokerId, session.id),
        eq(applications.isTest, false),
      );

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
      relazioneStorageKey: applications.relazioneStorageKey,
    })
    .from(applications)
    .where(whereClause)
    .orderBy(desc(applications.updatedAt));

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
  cacheOnly = false,
): Promise<
  { ok: true; dossier: PracticeMasterDossier } | { ok: false; error: string }
> {
  const session = await requireSession();
  const access = await assertCanAccessApplication(applicationId, session);
  if (!access.ok) return access;
  return await buildPracticeMasterDossier(applicationId, {
    forceRefresh,
    cacheOnly,
  });
}

/**
 * 2b. Elenca i PDF già caricati nelle cartelle della pratica (es. moduli in BANCA o cartella studio)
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

  const studioCfg = await getStudioConfigAndFolder(
    access.app.studioId ?? session.studioId,
  );
  const officeFolder = studioCfg.officeFolderName;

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
      // Metti in cima i moduli già presenti nella cartella studio o BANCA
      const aScore =
        isEuroansaFolder(a.storageSubfolder, officeFolder) ||
        isBancaFolder(a.storageSubfolder)
          ? 0
          : 1;
      const bScore =
        isEuroansaFolder(b.storageSubfolder, officeFolder) ||
        isBancaFolder(b.storageSubfolder)
          ? 0
          : 1;
      return aScore - bScore;
    })
    .map((d) => ({
      id: d.id,
      fileName: d.renamedFileName || d.rawFileName,
      subfolder: (d.storageSubfolder || officeFolder).trim(),
      customLabel: d.customLabel,
      documentType: d.documentType,
      createdAtIso: d.createdAt.toISOString(),
    }));

  const baseFolders =
    access.app.storageFolders && access.app.storageFolders.length > 0
      ? access.app.storageFolders
      : resolveStudioStorageFolders({
          config: studioCfg.config,
          isDefaultEuroansa: studioCfg.isDefaultEuroansa,
          clientName: access.app.clientName,
          isCouple: access.app.isCouple,
          coApplicantName: access.app.coApplicantName,
        });

  // Metti cartella studio e BANCA in cima come destinazioni preferite per i moduli compilati
  const orderedSet = new Set<string>([officeFolder, "BANCA"]);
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
 * 2c. Carica un PDF già presente in una cartella della pratica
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
    return { ok: false, error: "File PDF non trovato nell'archivio della pratica." };
  }

  try {
    const [ { buffer }, studioCfg ] = await Promise.all([
      downloadBlob(doc.driveFileId),
      getStudioConfigAndFolder(access.app.studioId ?? session.studioId),
    ]);
    return {
      ok: true,
      pdfBase64: buffer.toString("base64"),
      fileName: doc.renamedFileName || doc.rawFileName || "Modulo.pdf",
      subfolder: (doc.storageSubfolder || studioCfg.officeFolderName).trim(),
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

    const studioCfg = await getStudioConfigAndFolder(
      access.app.studioId ?? session.studioId,
    );
    const officeFolder = studioCfg.officeFolderName;

    const cleanB64 = (params.pdfBase64 || "")
      .trim()
      .replace(/^data:application\/pdf;base64,/, "");
    const buffer = Buffer.from(cleanB64, "base64");
    if (buffer.length === 0) {
      return { ok: false, error: "Il PDF compilato è vuoto." };
    }

    const subfolder = (params.targetSubfolder || officeFolder).trim() || officeFolder;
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
      : isEuroansaFolder(subfolder, officeFolder)
        ? {
            euroansaDocType: studioCfg.isDefaultEuroansa
              ? "Modulo_Euroansa"
              : `Modulo_${officeFolder}`,
          }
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
        : resolveStudioStorageFolders({
            config: studioCfg.config,
            isDefaultEuroansa: studioCfg.isDefaultEuroansa,
            clientName: access.app.clientName,
            isCouple: access.app.isCouple,
            coApplicantName: access.app.coApplicantName,
          });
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

let practiceSignaturesTableReady = false;

async function ensurePracticeSignaturesTable(): Promise<void> {
  if (practiceSignaturesTableReady) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS practice_signatures (
      application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
      role varchar(32) NOT NULL,
      png_base64 text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (application_id, role)
    )
  `);
  practiceSignaturesTableReady = true;
}

const VALID_SIGNATURE_ROLES: SignatureRole[] = [
  "applicant",
  "co_applicant",
  "guarantor",
];

/**
 * 2e. Carica le firme scontornate PNG già salvate nella pratica (abilitato solo per Euroansa Inzago).
 */
export async function getPracticeSavedSignaturesAction(
  applicationId: string,
): Promise<
  | { ok: true; signatures: Partial<Record<SignatureRole, string>> }
  | { ok: false; error: string }
> {
  try {
    const session = await requireSession();
    if (session.studioId !== DEFAULT_EUROANSA_STUDIO_ID) {
      return { ok: true, signatures: {} };
    }
    const access = await assertCanAccessApplication(applicationId, session);
    if (!access.ok) return access;

    await ensurePracticeSignaturesTable();
    const rows = await db
      .select({
        role: practiceSignatures.role,
        pngBase64: practiceSignatures.pngBase64,
      })
      .from(practiceSignatures)
      .where(eq(practiceSignatures.applicationId, applicationId));

    const signatures: Partial<Record<SignatureRole, string>> = {};
    for (const r of rows) {
      if (
        VALID_SIGNATURE_ROLES.includes(r.role as SignatureRole) &&
        r.pngBase64?.trim()
      ) {
        signatures[r.role as SignatureRole] = r.pngBase64.trim();
      }
    }
    return { ok: true, signatures };
  } catch (err) {
    console.error("[getPracticeSavedSignaturesAction] error:", err);
    return {
      ok: false,
      error: "Impossibile caricare le firme salvate della pratica.",
    };
  }
}

/**
 * 2f. Salva/aggiorna nella pratica la firma scontornata PNG per un ruolo (Richiedente, Cointestatario, Garante)
 *     in modo che resti memorizzata su Euroansa Inzago per tutti i moduli successivi.
 */
export async function savePracticeSignatureAction(params: {
  applicationId: string;
  role: SignatureRole;
  pngBase64: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireSession();
    if (session.studioId !== DEFAULT_EUROANSA_STUDIO_ID) {
      return { ok: false, error: "Funzione firme non abilitata per questo studio." };
    }
    if (!VALID_SIGNATURE_ROLES.includes(params.role)) {
      return { ok: false, error: "Ruolo firma non valido." };
    }
    const cleanB64 = (params.pngBase64 || "")
      .trim()
      .replace(/^data:image\/png;base64,/, "");
    if (!cleanB64) {
      return { ok: false, error: "Immagine firma vuota." };
    }
    if (cleanB64.length > 2_500_000) {
      return { ok: false, error: "Immagine firma troppo grande." };
    }

    const access = await assertCanAccessApplication(
      params.applicationId,
      session,
    );
    if (!access.ok) return access;

    await ensurePracticeSignaturesTable();
    await db
      .insert(practiceSignatures)
      .values({
        applicationId: params.applicationId,
        role: params.role,
        pngBase64: cleanB64,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [practiceSignatures.applicationId, practiceSignatures.role],
        set: {
          pngBase64: cleanB64,
          updatedAt: new Date(),
        },
      });

    return { ok: true };
  } catch (err) {
    console.error("[savePracticeSignatureAction] error:", err);
    return { ok: false, error: "Errore nel salvataggio della firma nella pratica." };
  }
}

/**
 * 2g. Rimuove una firma salvata dalla pratica (solo Euroansa Inzago).
 */
export async function deletePracticeSignatureAction(params: {
  applicationId: string;
  role: SignatureRole;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireSession();
    if (session.studioId !== DEFAULT_EUROANSA_STUDIO_ID) {
      return { ok: false, error: "Funzione firme non abilitata per questo studio." };
    }
    const access = await assertCanAccessApplication(
      params.applicationId,
      session,
    );
    if (!access.ok) return access;

    await ensurePracticeSignaturesTable();
    await db
      .delete(practiceSignatures)
      .where(
        and(
          eq(practiceSignatures.applicationId, params.applicationId),
          eq(practiceSignatures.role, params.role),
        ),
      );
    return { ok: true };
  } catch (err) {
    console.error("[deletePracticeSignatureAction] error:", err);
    return { ok: false, error: "Errore nella rimozione della firma salvata." };
  }
}

async function mapAcroFormWithGemini(params: {
  ai: GoogleGenAI;
  descriptors: AcroFormDescriptor[];
  dossier: PracticeMasterDossier;
  compileSubject?: CompileSubjectMode;
}): Promise<Record<string, string>> {
  const singleSubjectNote =
    params.compileSubject && params.compileSubject !== "both"
      ? `\nNOTA COMPILAZIONE INDIVIDUALE: Questo modulo viene compilato SINGOLARMENTE per "${params.dossier.applicant.fullName}". Inserisci i suoi dati (presenti in "applicant") come unico interessato/richiedente del modulo e lascia VUOTI ("") eventuali campi di un secondo cointestatario.`
      : "";

  const prompt = `Sei un compilatore esperto di modulistica bancaria, mutui e polizze (CONSAP Fondo Prima Casa, IDD Euroansa, Istituti Bancari, Adeguata Verifica e Moduli Privacy).
Dato il seguente Dossier Master della pratica cliente (estratto da TUTTE le cartelle del cliente + dalla Relazione Broker, inclusi eventuale Cointestatario ed eventuale Garante) e l'elenco completo dei campi AcroForm del PDF (inclusi campi testo e crocette/checkbox), associa a ciascun campo il valore corretto.${singleSubjectNote}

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
   - Luogo firma: "${params.dossier.operation.signLocation || ""}", Data firma: "${params.dossier.operation.signDate}".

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

function buildVisionContentParts(params: {
  pdfBytes: Buffer;
  pageJpegs?: Buffer[];
  prompt: string;
}): Part[] {
  if (params.pageJpegs && params.pageJpegs.length > 0) {
    const parts: Part[] = [];
    for (let i = 0; i < params.pageJpegs.length; i++) {
      parts.push({
        text: `=== IMMAGINE PAGINA ${i + 1} DI ${params.pageJpegs.length} (Coordinate box_2d = [ymin, xmin, ymax, xmax] su scala 0..1000 riferite esattamente ai bordi di questa singola pagina) ===`,
      });
      parts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: params.pageJpegs[i]!.toString("base64"),
        },
      });
    }
    parts.push({ text: params.prompt });
    return parts;
  }

  return [
    {
      inlineData: {
        data: params.pdfBytes.toString("base64"),
        mimeType: "application/pdf",
      },
    },
    { text: params.prompt },
  ];
}

function unpackBox2d(
  box2d: unknown,
  fallback?: { xmin?: number; ymin?: number; xmax?: number; ymax?: number },
): { xmin: number; ymin: number; xmax: number; ymax: number } | null {
  if (
    Array.isArray(box2d) &&
    box2d.length >= 4 &&
    typeof box2d[0] === "number" &&
    typeof box2d[1] === "number" &&
    typeof box2d[2] === "number" &&
    typeof box2d[3] === "number"
  ) {
    // Formato nativo 2D spatial grounding di Gemini: [ymin, xmin, ymax, xmax]
    return {
      ymin: box2d[0],
      xmin: box2d[1],
      ymax: box2d[2],
      xmax: box2d[3],
    };
  }
  if (
    fallback &&
    typeof fallback.xmin === "number" &&
    typeof fallback.ymin === "number" &&
    typeof fallback.xmax === "number" &&
    typeof fallback.ymax === "number"
  ) {
    return {
      xmin: fallback.xmin,
      ymin: fallback.ymin,
      xmax: fallback.xmax,
      ymax: fallback.ymax,
    };
  }
  return null;
}

async function detectVisualSignatureSlotsWithGemini(params: {
  ai: GoogleGenAI;
  pdfBytes: Buffer;
  pageJpegs?: Buffer[];
  pageCount: number;
  hasGuarantor: boolean;
}): Promise<DetectedSignatureSlot[]> {
  const prompt = `Esamina visivamente tutte le pagine del modulo e individua TUTTI gli spazi, riquadri o righe destinati alla FIRMA AUTOGRAFA A MANO del cliente richiedente, del cointestatario o dell'eventuale garante (es. "Firma del Richiedente", "Firma del Cliente", "Firma per accettazione", "Firma consenso privacy", "Firma Cointestatario", "Firma del Garante / Fideiussore").
IMPORTANTE:
- NON includere gli spazi dedicati a "Firma dell'Intermediario / Collaboratore / Banca / Consulente" riservati alla banca o all'agente: includi SOLO gli spazi dove firmano Richiedente ("applicant"), Cointestatario ("co_applicant") o Garante ("guarantor").
- NON includere i campi "Luogo" o "Data": restituisci il rettangolo esatto dove va apposta graficamente la firma scritta a penna (appena sopra la linea o dentro il riquadro firma).
- Usa box_2d nel formato nativo [ymin, xmin, ymax, xmax] con interi da 0 a 1000 riferiti alla pagina corrispondente (page da 1 a ${params.pageCount}).`;

  const response = await generateWithModelFallback(params.ai, (model) => ({
    model,
    contents: [
      {
        role: "user",
        parts: buildVisionContentParts({
          pdfBytes: params.pdfBytes,
          pageJpegs: params.pageJpegs,
          prompt,
        }),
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
            box_2d: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER },
            },
          },
          required: ["label", "role", "page", "box_2d"],
        },
      },
    },
  }));

  const raw = JSON.parse(response.text?.trim() || "[]") as Array<{
    label: string;
    role?: string;
    page: number;
    box_2d?: number[];
    xmin?: number;
    ymin?: number;
    xmax?: number;
    ymax?: number;
  }>;

  if (!Array.isArray(raw)) return [];

  const out: DetectedSignatureSlot[] = [];
  for (let idx = 0; idx < raw.length; idx++) {
    const s = raw[idx]!;
    const coords = unpackBox2d(s.box_2d, s);
    if (!coords) continue;

    const role: SignatureRole =
      s.role === "guarantor"
        ? "guarantor"
        : s.role === "co_applicant"
          ? "co_applicant"
          : inferSignatureRoleFromText(s.label || "");
    const xmin = Math.max(0, Math.min(950, Math.round(coords.xmin)));
    const ymin = Math.max(0, Math.min(960, Math.round(coords.ymin)));
    const xmax = Math.max(xmin + 60, Math.min(1000, Math.round(coords.xmax)));
    const ymax = Math.max(ymin + 22, Math.min(1000, Math.round(coords.ymax)));
    out.push({
      id: `vis_sig_${out.length + 1}`,
      label: s.label?.trim() || `Firma ${out.length + 1}`,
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
    });
  }
  return out;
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
  pageJpegs?: Buffer[];
  pageCount: number;
  dossier: PracticeMasterDossier;
  compileSubject?: CompileSubjectMode;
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
  const singleSubjectNote =
    params.compileSubject && params.compileSubject !== "both"
      ? `\nNOTA COMPILAZIONE INDIVIDUALE: Questo modulo viene compilato SINGOLARMENTE solo per "${params.dossier.applicant.fullName}". Compila gli spazi dell'interessato/richiedente principale con i dati di "applicant" nel dossier e lascia VUOTI (value="") eventuali spazi di un secondo cointestatario.\n`
      : "";

  const prompt = `Sei un motore di visione geometrica ad altissima precisione per moduli bancari italiani, CONSAP, IDD Euroansa, Privacy e Antiriciclaggio.
Analizza visivamente TUTTE le pagine fornite e restituisci un JSON con "fields" (TUTTI gli spazi compilabili e TUTTE le crocette) e "signatureSlots" (righe firma).${singleSubjectNote}

DOSSIER MASTER PRATICA CLIENTE:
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

REGOLE GEOMETRICHE MILLIMETRICHE (box_2d = [ymin, xmin, ymax, xmax] con interi da 0 a 1000 sulla pagina corrispondente):

1. DISTINGUI CON PRECISIONE LA GEOMETRIA ("layout") DI OGNI CAMPO TESTO (kind="text"):
   - layout = "comb" (GRIGLIA A QUADRETTI / CASELLE SINGOLE PER OGNI LETTERA O CIFRA, es. |_|_|_|_| o file di quadratini affiancati per Codice Fiscale, CAP, Provincia, IBAN, Telefono, Data a caselle, Cognome/Nome/Comune a quadretti):
     * CONTA CON ESTREMA PRECISIONE il numero esatto di quadretti contigui e imposta boxCount = <numero intero di quadretti> (es. Codice Fiscale = 16, CAP = 5, Provincia = 2, IBAN = 27).
     * box_2d = [ymin, xmin, ymax, xmax] DEVE partire esattamente dal BORDO SINISTRO ESTERNO del 1° quadretto (xmin) e finire esattamente sul BORDO DESTRO ESTERNO dell'ULTIMO quadretto (xmax, es. includendo TUTTE le 16 caselle del Codice Fiscale fino alla 16ª casella senza fermarsi a metà!), e dal bordo superiore (ymin) al bordo inferiore (ymax) dei quadretti! NON includere MAI l'etichetta stampata a sinistra o sopra i quadretti dentro box_2d!
     * DATE A QUADRETTI SEPARATI: Se una data ha gruppi di quadretti separati da barre "/" o spazi stampati (es. [G][G] / [M][M] / [A][A][A][A]), crea 3 CAMPI "comb" DISTINTI:
       1) "... - Giorno" con layout="comb", boxCount=2, value="GG" (es. "01")
       2) "... - Mese" con layout="comb", boxCount=2, value="MM" (es. "05")
       3) "... - Anno" con layout="comb", boxCount=4, value="AAAA" (es. "1992")
       Se invece sono 8 quadretti attaccati senza spazi in mezzo, usa 1 campo con layout="comb", boxCount=8 e value="GGMMAAAA" senza barre.
   - layout = "box" (RIQUADRO RETTANGOLARE UNICO CHIUSO senza suddivisione in quadretti singoli):
     * boxCount = 0.
     * Se dentro il riquadro in alto a sinistra c'è una piccola dicitura stampata (es. "Cognome", "Indirizzo"), imposta ymin APPENA SOTTO quella piccola dicitura e ymax sul bordo inferiore interno del riquadro, così il testo compilato cade nella parte bianca libera del riquadro senza sovrapporsi alla dicitura!
   - layout = "line" (RIGA PUNTINATA O CONTINUA A DESTRA DI UN'ETICHETTA, es. "Il sottoscritto .................."):
     * boxCount = 0.
     * xmin DEVE iniziare SUBITO DOPO la fine della parola/due-punti stampati (MAI sopra l'etichetta stampata!), ymax DEVE coincidere esattamente con la linea puntinata/continua su cui appoggia la scrittura, e ymin circa 16 unità sopra ymax. NON includere mai il testo della riga precedente o successiva.

2. REGOLE PER TUTTE LE CROCETTE / CHECKBOX (kind="checkbox", category="Crocette & Consensi"):
   - Rileva TUTTE le caselline quadrate [ ] o tonde ( ) del modulo.
   - box_2d = [ymin, xmin, ymax, xmax] DEVE racchiudere ESCLUSIVAMENTE il quadratino vuoto [ ] stesso (larghezza/altezza tipica 10..22 su scala 1000), MAI il testo descrittivo accanto al quadratino!
   - value="true" se va barrata secondo il dossier, altrimenti value="false". Se è facoltativa/marketing o incerta, imposta needsManualReview=true.

3. COMPLETEZZA E SCELTA MANUALE OPERATORE:
   - Rileva TUTTI gli spazi e TUTTE le crocette del modulo, inclusi quelli di eventuali sezioni GARANTE / FIDEIUSSORE / TERZI (category="Garante & Terzi", needsManualReview=true, value="" se non c'è garante nel dossier) e gli spazi il cui dato manca nel dossier (value="", needsManualReview=true).

4. REGOLE PER "signatureSlots":
   - Individua gli spazi per la FIRMA AUTOGRAFA A MANO di Richiedente ("applicant"), Cointestatario ("co_applicant") o Garante ("guarantor"). NON includere firme riservate a Banca/Intermediario.`;

  const response = await generateWithModelFallback(params.ai, (model) => ({
    model,
    contents: [
      {
        role: "user",
        parts: buildVisionContentParts({
          pdfBytes: params.pdfBytes,
          pageJpegs: params.pageJpegs,
          prompt,
        }),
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
                layout: {
                  type: Type.STRING,
                  enum: ["line", "box", "comb"],
                },
                boxCount: { type: Type.INTEGER },
                value: { type: Type.STRING },
                needsManualReview: { type: Type.BOOLEAN },
                reviewReason: { type: Type.STRING },
                page: { type: Type.INTEGER },
                box_2d: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                },
              },
              required: [
                "label",
                "category",
                "kind",
                "layout",
                "value",
                "page",
                "box_2d",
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
                box_2d: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                },
              },
              required: ["label", "role", "page", "box_2d"],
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
      layout?: PdfFieldLayout;
      boxCount?: number;
      value?: string;
      needsManualReview?: boolean;
      reviewReason?: string;
      page?: number;
      box_2d?: number[];
      xmin?: number;
      ymin?: number;
      xmax?: number;
      ymax?: number;
    }>;
    signatureSlots?: Array<{
      label: string;
      role?: string;
      page?: number;
      box_2d?: number[];
      xmin?: number;
      ymin?: number;
      xmax?: number;
      ymax?: number;
    }>;
  };

  const fields: DetectedPdfField[] = [];
  for (let idx = 0; idx < (parsed.fields ?? []).length; idx++) {
    const f = parsed.fields![idx]!;
    const coords = unpackBox2d(f.box_2d, f);
    if (!coords) continue;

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

    const rawBoxCount =
      typeof f.boxCount === "number" && f.boxCount >= 2
        ? Math.min(50, Math.round(f.boxCount))
        : undefined;
    const layout: PdfFieldLayout =
      kind === "checkbox"
        ? "box"
        : f.layout === "comb" || rawBoxCount
          ? "comb"
          : f.layout === "box"
            ? "box"
            : "line";

    const xmin = Math.max(0, Math.min(992, Math.round(coords.xmin)));
    const ymin = Math.max(0, Math.min(992, Math.round(coords.ymin)));
    const xmax = Math.max(xmin + 6, Math.min(1000, Math.round(coords.xmax)));
    const ymax = Math.max(ymin + 6, Math.min(1000, Math.round(coords.ymax)));

    fields.push({
      id: `overlay_${fields.length + 1}`,
      label: f.label?.trim() || fallbackMeta.label,
      category,
      kind,
      layout,
      boxCount:
        layout === "comb"
          ? rawBoxCount ||
            (f.label?.toLowerCase().includes("fiscale") ? 16 : undefined)
          : undefined,
      source: "overlay",
      value: val,
      enabled: computedReview.enabled,
      needsManualReview: Boolean(
        f.needsManualReview || computedReview.needsManualReview,
      ),
      reviewReason: f.reviewReason?.trim() || computedReview.reviewReason,
      page: Math.max(1, Math.min(params.pageCount, Math.round(f.page || 1))),
      xmin,
      ymin,
      xmax,
      ymax,
    });
  }

  const signatureSlots: DetectedSignatureSlot[] = [];
  for (let idx = 0; idx < (parsed.signatureSlots ?? []).length; idx++) {
    const s = parsed.signatureSlots![idx]!;
    const coords = unpackBox2d(s.box_2d, s);
    if (!coords) continue;

    const role: SignatureRole =
      s.role === "guarantor"
        ? "guarantor"
        : s.role === "co_applicant"
          ? "co_applicant"
          : inferSignatureRoleFromText(s.label || "");
    const xmin = Math.max(0, Math.min(950, Math.round(coords.xmin)));
    const ymin = Math.max(0, Math.min(960, Math.round(coords.ymin)));
    const xmax = Math.max(xmin + 60, Math.min(1000, Math.round(coords.xmax)));
    const ymax = Math.max(ymin + 22, Math.min(1000, Math.round(coords.ymax)));
    signatureSlots.push({
      id: `sig_${signatureSlots.length + 1}`,
      label: s.label?.trim() || `Firma ${signatureSlots.length + 1}`,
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
    });
  }

  return { fields, signatureSlots };
}

/**
 * 3. Analisi Intelligente AI + Prima Compilazione del PDF (Tutti gli spazi + Quadretti + Tutte le crocette + Rilevamento Spazi Firma)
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
    const signaturesAllowed = session.studioId === DEFAULT_EUROANSA_STUDIO_ID;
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

    // Immagini 2D nitide per singola pagina renderizzate dal browser con pdf.js (zero distorsione aspect-ratio!)
    const rawPageImageEntries = formData.getAll("pageImages");
    const pageJpegs: Buffer[] = [];
    for (const entry of rawPageImageEntries) {
      if (entry instanceof Blob && entry.size > 0) {
        pageJpegs.push(Buffer.from(await entry.arrayBuffer()));
      }
    }

    const compileSubjectRaw = String(
      formData.get("compileSubject") ?? "both",
    ).trim();
    const compileSubject: CompileSubjectMode =
      compileSubjectRaw === "applicant" || compileSubjectRaw === "co_applicant"
        ? compileSubjectRaw
        : "both";

    let applicantSignaturePngBase64 = String(
      formData.get("applicantSignaturePngBase64") ?? "",
    ).trim();
    let coApplicantSignaturePngBase64 = String(
      formData.get("coApplicantSignaturePngBase64") ?? "",
    ).trim();
    let guarantorSignaturePngBase64 = String(
      formData.get("guarantorSignaturePngBase64") ?? "",
    ).trim();

    if (
      signaturesAllowed &&
      (!applicantSignaturePngBase64 ||
        !coApplicantSignaturePngBase64 ||
        !guarantorSignaturePngBase64)
    ) {
      try {
        await ensurePracticeSignaturesTable();
        const savedRows = await db
          .select({
            role: practiceSignatures.role,
            pngBase64: practiceSignatures.pngBase64,
          })
          .from(practiceSignatures)
          .where(eq(practiceSignatures.applicationId, applicationId));
        for (const row of savedRows) {
          const b64 = row.pngBase64?.trim();
          if (!b64) continue;
          if (row.role === "applicant" && !applicantSignaturePngBase64) {
            applicantSignaturePngBase64 = b64;
          } else if (
            row.role === "co_applicant" &&
            !coApplicantSignaturePngBase64
          ) {
            coApplicantSignaturePngBase64 = b64;
          } else if (row.role === "guarantor" && !guarantorSignaturePngBase64) {
            guarantorSignaturePngBase64 = b64;
          }
        }
      } catch {
        // fallback silenzioso se non ci sono firme salvate
      }
    }

    const dossierRes = await buildPracticeMasterDossier(applicationId);
    if (!dossierRes.ok) {
      return { ok: false, error: dossierRes.error };
    }
    const rawDossier = dossierRes.dossier;
    const dossier = buildDossierForSubject(
      rawDossier,
      compileSubject,
      access.app.coApplicantName,
    );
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
          mapAcroFormWithGemini({ ai, descriptors, dossier, compileSubject }),
          signaturesAllowed && acroSignatureSlots.length === 0
            ? detectVisualSignatureSlotsWithGemini({
                ai,
                pdfBytes,
                pageJpegs: pageJpegs.length > 0 ? pageJpegs : undefined,
                pageCount,
                hasGuarantor,
              })
            : Promise.resolve([]),
        ]);

        if (mappedRes.status === "fulfilled") {
          aiMap = mappedRes.value;
        }
        if (
          signaturesAllowed &&
          acroSignatureSlots.length === 0 &&
          visualSigsRes.status === "fulfilled"
        ) {
          finalSignatureSlots = visualSigsRes.value;
        }
      }

      if (signaturesAllowed && acroSignatureSlots.length > 0) {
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
          nextVal = dossier.operation.signLocation || "";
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
            "Servizio di compilazione per PDF scansionati temporaneamente non disponibile. Riprova tra qualche istante.",
        };
      }

      const analyzed = await analyzeStaticPdfFieldsAndSignaturesWithGemini({
        ai,
        pdfBytes,
        pageJpegs: pageJpegs.length > 0 ? pageJpegs : undefined,
        pageCount,
        dossier,
        compileSubject,
      });
      finalFields = analyzed.fields;
      finalSignatureSlots = analyzed.signatureSlots;
    }

    if (!signaturesAllowed) {
      finalSignatureSlots = [];
    } else if (compileSubject === "applicant") {
      finalSignatureSlots = finalSignatureSlots.map((slot) =>
        slot.role === "co_applicant" ? { ...slot, enabled: false } : slot,
      );
    } else if (compileSubject === "co_applicant") {
      const hasApplicantSlot = finalSignatureSlots.some(
        (s) => s.role === "applicant",
      );
      if (hasApplicantSlot) {
        finalSignatureSlots = finalSignatureSlots.map((slot) => {
          if (slot.role === "co_applicant") {
            return { ...slot, enabled: false };
          }
          if (slot.role === "applicant") {
            const nextLabel = slot.label.toLowerCase().includes("cointest")
              ? slot.label
              : `${slot.label} (Cointestatario)`;
            return {
              ...slot,
              role: "co_applicant" as const,
              label: nextLabel,
            };
          }
          return slot;
        });
      }
    }

    const rendered = await renderPdfWithFieldsAndSignatures({
      pdfBytes,
      fields: finalFields,
      signatureSlots: finalSignatureSlots,
      applicantSignaturePngBase64: signaturesAllowed ? applicantSignaturePngBase64 || null : null,
      coApplicantSignaturePngBase64: signaturesAllowed ? coApplicantSignaturePngBase64 || null : null,
      guarantorSignaturePngBase64: signaturesAllowed ? guarantorSignaturePngBase64 || null : null,
      flatten: true,
    });

    const manualReviewCount = finalFields.filter(
      (f) => f.needsManualReview,
    ).length;
    const crocetteCount = finalFields.filter(
      (f) => f.kind === "checkbox",
    ).length;
    const combCount = finalFields.filter((f) => f.layout === "comb").length;
    const combNotice = combCount > 0 ? ` · ${combCount} campi a caselle` : "";
    const sigNotice =
      finalSignatureSlots.length > 0
        ? ` · ${finalSignatureSlots.length} spazi firma`
        : "";
    const manualNotice =
      manualReviewCount > 0
        ? ` · ${manualReviewCount} da verificare`
        : "";
    const subjectNotice =
      compileSubject === "co_applicant"
        ? ` per ${dossier.applicant.fullName || "Cointestatario"}`
        : compileSubject === "applicant"
          ? ` per ${dossier.applicant.fullName || "1° Richiedente"}`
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
      message: `Compilati ${finalFields.length} campi${subjectNotice} (${crocetteCount} crocette${combNotice})${sigNotice}${manualNotice}.`,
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
    const session = await requireSession();
    const signaturesAllowed = session.studioId === DEFAULT_EUROANSA_STUDIO_ID;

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
      signatureSlots:
        signaturesAllowed && Array.isArray(signatureSlots) ? signatureSlots : [],
      applicantSignaturePngBase64: signaturesAllowed ? applicantSignaturePngBase64 || null : null,
      coApplicantSignaturePngBase64: signaturesAllowed ? coApplicantSignaturePngBase64 || null : null,
      guarantorSignaturePngBase64: signaturesAllowed ? guarantorSignaturePngBase64 || null : null,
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
