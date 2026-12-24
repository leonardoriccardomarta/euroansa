"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { applications, documents } from "@/db/schema";
import type { DocumentType } from "@/db/schema";
import { requireSession, type SessionUser } from "@/lib/auth";
import { getAppBaseUrl } from "@/lib/app-url";
import {
  buildStandardizedFileName,
  sanitizeNamePart,
} from "@/lib/ai/analyze-document";
import {
  BANCA_DOCUMENT_LABELS,
  CHECKLIST_DOCUMENT_TYPES,
  EUROANSA_DOCUMENT_LABELS,
  isBancaFolder,
  isEuroansaFolder,
  STORAGE_FOLDER_KINDS,
  normalizeStorageFolderName,
  sanitizeFolderName,
  splitCoupleNames,
  storageFolderKindForDocument,
  storageSubfolderLabel,
  type StorageFolderKind,
} from "@/lib/config/documents";
import {
  DEFAULT_EUROANSA_STUDIO_ID,
  resolveStudioStorageFolders,
} from "@/lib/config/studio-config";
import {
  assertStudioApplicationAccess,
  getStudioConfigAndFolder,
} from "@/lib/studio-context";
import {
  getTargetApplicantSurname,
  processIncomingFiles,
  refreshApplicationState,
  resolveUniqueFileName,
} from "@/lib/pipeline";
import { setApplicationPipelineError } from "@/lib/applications/errors";
import {
  deleteBlobByPathname,
  practiceStoragePrefix,
  uploadPracticeFile,
  uploadRelazioneFile,
} from "@/lib/storage/blob";

async function assertCanAccessApp(
  session: SessionUser,
  applicationId: string,
) {
  return assertStudioApplicationAccess(session, applicationId);
}

async function getDefaultFoldersForApp(app: {
  studioId?: string | null;
  clientName: string;
  isCouple?: boolean | null;
  coApplicantName?: string | null;
}) {
  const studioCfg = await getStudioConfigAndFolder(
    app.studioId ?? DEFAULT_EUROANSA_STUDIO_ID,
  );
  return {
    studioCfg,
    folders: resolveStudioStorageFolders({
      config: studioCfg.config,
      isDefaultEuroansa: studioCfg.isDefaultEuroansa,
      clientName: app.clientName,
      isCouple: Boolean(app.isCouple),
      coApplicantName: app.coApplicantName,
    }),
  };
}

function revalidateFiles(applicationId: string) {
  revalidatePath("/dashboard/files");
  revalidatePath(`/dashboard/files/${applicationId}`);
  revalidatePath(`/dashboard/applications/${applicationId}`);
}

function folderKindFromName(
  folderName: string,
  clientName: string,
): StorageFolderKind | null {
  const normalized = normalizeStorageFolderName(folderName);
  for (const kind of STORAGE_FOLDER_KINDS) {
    if (storageSubfolderLabel(kind, clientName) === normalized) return kind;
  }
  return null;
}

async function ensureFoldersPersisted(
  applicationId: string,
  clientName: string,
  current: string[] | null | undefined,
  discovered: string[],
  isCouple?: boolean,
  studioId?: string | null,
  coApplicantName?: string | null,
) {
  const { studioCfg, folders: defaults } = await getDefaultFoldersForApp({
    studioId,
    clientName,
    isCouple,
    coApplicantName,
  });
  // Preserva l'ordine esatto definito dall'utente e non cancellare mai cartelle custom/vuote
  const base = current && current.length > 0 ? current : defaults;
  const existingSet = new Set(base.map((f) => f.trim().toUpperCase()));
  const newDiscovered = discovered
    .map((f) => f.trim())
    .filter((f) => Boolean(f) && !existingSet.has(f.toUpperCase()));
  const merged = [...base, ...newDiscovered].filter(Boolean);

  const same =
    current &&
    current.length === merged.length &&
    current.every((f, i) => f === merged[i]);

  if (!same) {
    await db
      .update(applications)
      .set({ storageFolders: merged, updatedAt: new Date() })
      .where(eq(applications.id, applicationId));
  }

  // Migra etichetta legacy UFFICIO → cartella studio ufficiale (EUROANSA per Euroansa Inzago)
  await db
    .update(documents)
    .set({ storageSubfolder: studioCfg.officeFolderName })
    .where(
      and(
        eq(documents.applicationId, applicationId),
        eq(documents.storageSubfolder, "UFFICIO"),
      ),
    );

  return merged;
}

export async function deleteDocumentFileAction(documentId: string) {
  const session = await requireSession();
  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  if (!doc) return { error: "Documento non trovato" };

  const access = await assertCanAccessApp(session, doc.applicationId);
  if ("error" in access) return access;

  if (doc.driveFileId) {
    try {
      await deleteBlobByPathname(doc.driveFileId);
    } catch (err) {
      console.error("blob delete document", err);
    }
  }

  await db.delete(documents).where(eq(documents.id, documentId));
  await refreshApplicationState(doc.applicationId);
  revalidateFiles(doc.applicationId);
  return { ok: true };
}

export async function renameDocumentFileAction(
  documentId: string,
  newFileName: string,
): Promise<{ ok: true; renamedFileName: string } | { error: string }> {
  const session = await requireSession();
  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  if (!doc) return { error: "Documento non trovato" };

  const access = await assertCanAccessApp(session, doc.applicationId);
  if ("error" in access && access.error) return { error: access.error };

  let cleaned = newFileName.trim().replace(/[\\/]+/g, "_");
  if (!cleaned) return { error: "Nome file non valido" };

  // Preserva estensione originale (.pdf, .jpg, .png, ecc.)
  if (!/\.(pdf|jpe?g|png|webp|heic|docx?)$/i.test(cleaned)) {
    const origSource = doc.renamedFileName || doc.rawFileName || "";
    const origExtMatch = origSource.match(/\.(pdf|jpe?g|png|webp|heic|docx?)$/i);
    cleaned = `${cleaned}${origExtMatch ? origExtMatch[0] : ".pdf"}`;
  }

  // Risolve collisioni di nomi su documenti attivi della stessa pratica
  const uniqueName = await resolveUniqueFileName(
    doc.applicationId,
    cleaned,
    doc.id,
  );

  await db
    .update(documents)
    .set({
      renamedFileName: uniqueName,
    })
    .where(eq(documents.id, documentId));

  await db
    .update(applications)
    .set({ updatedAt: new Date() })
    .where(eq(applications.id, doc.applicationId));

  revalidateFiles(doc.applicationId);
  return { ok: true, renamedFileName: uniqueName };
}

export async function deleteRelazioneAction(applicationId: string) {
  const session = await requireSession();
  const access = await assertCanAccessApp(session, applicationId);
  if ("error" in access) return access;
  const { app } = access;

  if (app.relazioneStorageKey) {
    try {
      await deleteBlobByPathname(app.relazioneStorageKey);
    } catch (err) {
      console.error("blob delete relazione", err);
    }
  }

  await db
    .update(applications)
    .set({
      relazioneStorageKey: null,
      relazioneFileName: null,
      relazioneUploadedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(applications.id, applicationId));

  revalidateFiles(applicationId);
  return { ok: true };
}

export async function createStorageFolderAction(
  applicationId: string,
  folderName: string,
) {
  const session = await requireSession();
  const access = await assertCanAccessApp(session, applicationId);
  if ("error" in access) return access;
  const { app } = access;

  const name = sanitizeFolderName(folderName);
  if (!name) return { error: "Nome cartella non valido" };

  const existing = app.storageFolders?.length
    ? app.storageFolders
    : (await getDefaultFoldersForApp(app)).folders;

  if (existing.some((f) => f.toLowerCase() === name.toLowerCase())) {
    return { ok: true, folderName: name };
  }

  const folders = [...existing, name];

  await db
    .update(applications)
    .set({ storageFolders: folders, updatedAt: new Date() })
    .where(eq(applications.id, applicationId));

  revalidateFiles(applicationId);
  return { ok: true, folderName: name };
}

/** Rinomina inline cartella (e aggiorna i documenti corrispondenti) */
export async function renameStorageFolderAction(
  applicationId: string,
  oldName: string,
  newName: string,
) {
  const session = await requireSession();
  const access = await assertCanAccessApp(session, applicationId);
  if ("error" in access) return access;
  const { app } = access;

  const sanitizedOld = oldName.trim();
  const sanitizedNew = sanitizeFolderName(newName);
  if (!sanitizedNew) return { error: "Nome cartella non valido" };

  const currentFolders = app.storageFolders?.length
    ? app.storageFolders
    : (await getDefaultFoldersForApp(app)).folders;

  const updatedFolders = currentFolders.map((f) =>
    f.toLowerCase() === sanitizedOld.toLowerCase() ? sanitizedNew : f,
  );

  if (!updatedFolders.includes(sanitizedNew)) {
    updatedFolders.push(sanitizedNew);
  }

  await db
    .update(applications)
    .set({ storageFolders: updatedFolders, updatedAt: new Date() })
    .where(eq(applications.id, applicationId));

  // Aggiorna mapping logico dei file nella cartella (il path fisico R2 non viene modificato)
  await db
    .update(documents)
    .set({ storageSubfolder: sanitizedNew })
    .where(
      and(
        eq(documents.applicationId, applicationId),
        sql`LOWER(TRIM(${documents.storageSubfolder})) = LOWER(TRIM(${sanitizedOld}))`,
      ),
    );

  revalidateFiles(applicationId);
  return { ok: true, newName: sanitizedNew };
}

/** Sposta l'ordine di visualizzazione di una cartella in alto o in basso */
export async function reorderStorageFolderAction(
  applicationId: string,
  folderName: string,
  direction: "up" | "down",
) {
  const session = await requireSession();
  const access = await assertCanAccessApp(session, applicationId);
  if ("error" in access) return access;
  const { app } = access;

  const currentFolders = [
    ...(app.storageFolders?.length
      ? app.storageFolders
      : (await getDefaultFoldersForApp(app)).folders),
  ];

  const index = currentFolders.findIndex(
    (f) => f.toLowerCase() === folderName.trim().toLowerCase(),
  );
  if (index === -1) return { error: "Cartella non trovata" };

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= currentFolders.length) {
    return { ok: true, folders: currentFolders };
  }

  const temp = currentFolders[index];
  currentFolders[index] = currentFolders[targetIndex];
  currentFolders[targetIndex] = temp;

  await db
    .update(applications)
    .set({ storageFolders: currentFolders, updatedAt: new Date() })
    .where(eq(applications.id, applicationId));

  revalidateFiles(applicationId);
  return { ok: true, folders: currentFolders };
}

/** Sposta un file tra cartelle (modifica solo mapping logico DB, non la storageKey fisica R2) */
export async function moveDocumentFolderAction(
  documentId: string,
  targetFolder: string,
) {
  const session = await requireSession();
  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  if (!doc) return { error: "Documento non trovato" };

  const access = await assertCanAccessApp(session, doc.applicationId);
  if ("error" in access) return access;

  const sanitizedTarget = sanitizeFolderName(targetFolder);
  if (!sanitizedTarget) return { error: "Cartella di destinazione non valida" };

  // Aggiorna SOLO il mapping logico storageSubfolder nel database
  // NON modifica né rompe la storageKey fisica Cloudflare R2 (driveFileId)
  await db
    .update(documents)
    .set({
      storageSubfolder: sanitizedTarget,
    })
    .where(eq(documents.id, documentId));

  // Assicura che la cartella sia salvata anche nell'elenco storageFolders della pratica
  const [app] = await db
    .select({
      studioId: applications.studioId,
      storageFolders: applications.storageFolders,
      clientName: applications.clientName,
      isCouple: applications.isCouple,
      coApplicantName: applications.coApplicantName,
    })
    .from(applications)
    .where(eq(applications.id, doc.applicationId))
    .limit(1);

  if (app) {
    const existing = app.storageFolders?.length
      ? app.storageFolders
      : (await getDefaultFoldersForApp(app)).folders;
    if (
      !existing.some((f) => f.toLowerCase() === sanitizedTarget.toLowerCase())
    ) {
      await db
        .update(applications)
        .set({
          storageFolders: [...existing, sanitizedTarget],
          updatedAt: new Date(),
        })
        .where(eq(applications.id, doc.applicationId));
    }
  }

  await refreshApplicationState(doc.applicationId);
  revalidateFiles(doc.applicationId);
  return { ok: true, targetFolder: sanitizedTarget };
}

export async function deleteStorageFolderAction(
  applicationId: string,
  folderName: string,
) {
  const session = await requireSession();
  const access = await assertCanAccessApp(session, applicationId);
  if ("error" in access) return access;
  const { app } = access;

  const name = sanitizeFolderName(folderName);
  if (!name) return { error: "Cartella non valida" };

  const docs = await db
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.applicationId, applicationId),
        sql`LOWER(TRIM(${documents.storageSubfolder})) = LOWER(TRIM(${name}))`,
      ),
    );

  for (const doc of docs) {
    if (doc.driveFileId) {
      try {
        await deleteBlobByPathname(doc.driveFileId);
      } catch (err) {
        console.error("blob delete on folder remove", err);
      }
    }
  }

  if (docs.length > 0) {
    await db
      .delete(documents)
      .where(
        and(
          eq(documents.applicationId, applicationId),
          sql`LOWER(TRIM(${documents.storageSubfolder})) = LOWER(TRIM(${name}))`,
        ),
      );
  }

  const base =
    app.storageFolders?.length > 0
      ? app.storageFolders
      : (await getDefaultFoldersForApp(app)).folders;
  const folders = base.filter(
    (f) => f.trim().toLowerCase() !== name.trim().toLowerCase(),
  );

  await db
    .update(applications)
    .set({ storageFolders: folders, updatedAt: new Date() })
    .where(eq(applications.id, applicationId));

  await refreshApplicationState(applicationId);
  revalidateFiles(applicationId);
  return { ok: true, deletedFiles: docs.length };
}

export type CreatePracticeFolderInput =
  | string
  | {
      practiceType?: "Singola" | "Coppia";
      isCouple?: boolean;
      clientName?: string;
      clientFiscalCode?: string | null;
      applicant1Name?: string;
      applicant1FiscalCode?: string | null;
      coApplicantName?: string | null;
      coApplicantFiscalCode?: string | null;
      applicant2Name?: string | null;
      applicant2FiscalCode?: string | null;
    };

export async function createClientFolderAction(
  input: CreatePracticeFolderInput,
) {
  const session = await requireSession();
  let isCoppia =
    typeof input === "object" &&
    (input.practiceType === "Coppia" || Boolean(input.isCouple));

  let clientName = "";
  let clientFiscalCode: string | null = null;
  let coApplicantName: string | null = null;
  let coApplicantFiscalCode: string | null = null;
  let applicantFiscalCodes: string[] = [];

  if (typeof input === "string") {
    const raw = sanitizeFolderName(input);
    const { applicant1, applicant2 } = splitCoupleNames(raw);
    clientName = applicant1;
    if (applicant2 && applicant2 !== "Richiedente 2") {
      isCoppia = true;
      coApplicantName = applicant2;
    }
  } else {
    const rawA1 = input.clientName || input.applicant1Name || "";
    const rawA2 = input.coApplicantName || input.applicant2Name || "";
    const { applicant1, applicant2 } = splitCoupleNames(rawA1, rawA2);
    const a1 = sanitizeFolderName(applicant1);
    const a2 = applicant2 !== "Richiedente 2" ? sanitizeFolderName(applicant2) : "";

    const cf1 =
      input.clientFiscalCode?.trim().toUpperCase() ||
      input.applicant1FiscalCode?.trim().toUpperCase() ||
      null;
    clientFiscalCode = cf1;

    let cf2 =
      input.coApplicantFiscalCode?.trim().toUpperCase() ||
      input.applicant2FiscalCode?.trim().toUpperCase() ||
      null;
    // Each applicant MUST hold their own distinct Codice Fiscale. NEVER copy CF1 into CF2 as fallback.
    if (cf2 && cf1 && cf2 === cf1) {
      cf2 = null;
    }

    if (isCoppia) {
      clientName = a1;
      coApplicantName = a2 || null;
      coApplicantFiscalCode = cf2;
      applicantFiscalCodes = [cf1, cf2].filter((x): x is string => Boolean(x));
    } else {
      clientName = a1;
      applicantFiscalCodes = cf1 ? [cf1] : [];
    }
  }

  if (!clientName) return { error: "Inserisci il nome cliente / richiedente" };

  const { folders } = await getDefaultFoldersForApp({
    studioId: session.studioId,
    clientName,
    isCouple: isCoppia,
    coApplicantName,
  });
  const email = `cartella.${Date.now()}@prontopratica.local`;

  const [created] = await db
    .insert(applications)
    .values({
      clientName,
      clientEmail: email,
      clientFiscalCode,
      isCouple: isCoppia,
      coApplicantName,
      coApplicantFiscalCode,
      applicantFiscalCodes,
      employmentType: "ALTRO",
      status: "DOCUMENTI_INCOMPLETI",
      requiredDocumentTypes: [],
      storageFolders: folders,
      brokerId: session.id,
      studioId: session.studioId,
      isTest: false,
      driveFolderUrl: null,
      driveFolderId: null,
    })
    .returning();

  if (!created) return { error: "Creazione cartella fallita" };

  const prefix = practiceStoragePrefix(created.id);
  const folderUrl = `${getAppBaseUrl()}/dashboard/files/${created.id}`;
  await db
    .update(applications)
    .set({
      driveFolderId: prefix,
      driveFolderUrl: folderUrl,
      updatedAt: new Date(),
    })
    .where(eq(applications.id, created.id));

  revalidatePath("/dashboard/files");
  revalidatePath("/dashboard");
  return { ok: true, applicationId: created.id };
}

export async function uploadToFolderAction(
  applicationId: string,
  folderName: string,
  formData: FormData,
) {
  const session = await requireSession();
  const access = await assertCanAccessApp(session, applicationId);
  if ("error" in access) return access;
  const { app } = access;

  const subfolder = sanitizeFolderName(folderName);
  if (!subfolder) return { error: "Cartella non valida" };

  const files = formData.getAll("files") as File[];
  const incoming = files.filter((f) => f && f.size > 0);
  if (incoming.length === 0) return { error: "Nessun file selezionato" };

  // assicura che la cartella esista nell'elenco
  const baseFolders = app.storageFolders?.length
    ? app.storageFolders
    : (await getDefaultFoldersForApp(app)).folders;
  const folders = [...new Set([...baseFolders, subfolder])];
  if (
    !app.storageFolders?.includes(subfolder) ||
    folders.length !== (app.storageFolders?.length ?? 0)
  ) {
    await db
      .update(applications)
      .set({ storageFolders: folders, updatedAt: new Date() })
      .where(eq(applications.id, applicationId));
  }

  const kind = folderKindFromName(subfolder, app.clientName);
  const useAi = kind === "DOC" || kind === "BANCA" || kind === "IMMOBILE";

  if (!useAi) {
    let count = 0;
    for (const file of incoming) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const safeName = file.name.replace(/[\\/]+/g, "_");
      try {
        const uploaded = await uploadPracticeFile({
          applicationId,
          subfolder,
          fileName: safeName,
          mimeType: file.type || "application/octet-stream",
          buffer,
        });
        const [inserted] = await db
          .insert(documents)
          .values({
            applicationId,
            rawFileName: file.name,
            renamedFileName: safeName,
            documentType: "SCONOSCIUTO",
            driveFileId: uploaded.pathname,
            driveFileUrl: null,
            storageSubfolder: subfolder,
            isValid: true,
            extractedData: {},
            validationIssues: [],
          })
          .returning({ id: documents.id });
        if (inserted) {
          await db
            .update(documents)
            .set({ driveFileUrl: `/api/files/${inserted.id}` })
            .where(eq(documents.id, inserted.id));
        }
        count += 1;
      } catch (err) {
        console.error("folder upload", err);
        const msg = err instanceof Error ? err.message : "Upload fallito";
        await setApplicationPipelineError(applicationId, null);
        return { error: msg };
      }
    }
    await setApplicationPipelineError(applicationId, null);
    revalidateFiles(applicationId);
    return { ok: true, count };
  }

  const processed = await processIncomingFiles(
    await Promise.all(
      incoming.map(async (f) => ({
        buffer: Buffer.from(await f.arrayBuffer()),
        mimeType: f.type || "application/octet-stream",
        originalFileName: f.name,
      })),
    ),
    {
      applicationId,
      brokerId: app.brokerId ?? session.id,
      subfolder,
    },
  );

  await setApplicationPipelineError(applicationId, null);

  revalidateFiles(applicationId);
  return {
    ok: true,
    count: processed.processed,
    errors: processed.errors,
  };
}

export async function replaceDocumentFileAction(
  documentId: string,
  formData: FormData,
) {
  const session = await requireSession();
  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  if (!doc) return { error: "Documento non trovato" };

  const access = await assertCanAccessApp(session, doc.applicationId);
  if ("error" in access) return access;
  const { app } = access;

  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { error: "Seleziona un file" };

  const buffer = Buffer.from(await file.arrayBuffer());
  const subfolder =
    doc.storageSubfolder ||
    storageSubfolderLabel("DOC", app.clientName);
  const fileName = doc.renamedFileName || file.name.replace(/[\\/]+/g, "_");

  try {
    if (doc.driveFileId) {
      try {
        await deleteBlobByPathname(doc.driveFileId);
      } catch {
        // ignore missing old blob
      }
    }
    const uploaded = await uploadPracticeFile({
      applicationId: doc.applicationId,
      subfolder,
      fileName,
      mimeType: file.type || "application/octet-stream",
      buffer,
    });
    await db
      .update(documents)
      .set({
        rawFileName: file.name,
        driveFileId: uploaded.pathname,
        driveFileUrl: `/api/files/${doc.id}`,
        storageSubfolder: subfolder,
      })
      .where(eq(documents.id, documentId));
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Sostituzione fallita",
    };
  }

  await refreshApplicationState(doc.applicationId);
  revalidateFiles(doc.applicationId);
  return { ok: true };
}

export async function uploadRelazioneFromFilesAction(
  applicationId: string,
  formData: FormData,
) {
  const session = await requireSession();
  const access = await assertCanAccessApp(session, applicationId);
  if ("error" in access) return access;
  const { app } = access;

  const file = formData.get("relazione") as File | null;
  if (!file || file.size === 0) {
    return { error: "Seleziona un PDF relazione" };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  try {
    if (app.relazioneStorageKey) {
      try {
        await deleteBlobByPathname(app.relazioneStorageKey);
      } catch {
        // ignore
      }
    }
    const uploaded = await uploadRelazioneFile({
      applicationId,
      clientName: app.clientName,
      fileName: file.name,
      mimeType: file.type || "application/pdf",
      buffer,
    });
    await db
      .update(applications)
      .set({
        relazioneStorageKey: uploaded.pathname,
        relazioneFileName: uploaded.pathname.split("/").pop() ?? file.name,
        relazioneUploadedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(applications.id, applicationId));
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Upload relazione fallito",
    };
  }

  await refreshApplicationState(applicationId);
  revalidateFiles(applicationId);
  return { ok: true };
}

/**
 * Broker accetta il documento nonostante i warning AI (scadenza / asilo / ecc.).
 * Serve a non bloccare checklist e invio segreteria.
 */
export async function acceptDocumentAnywayAction(documentId: string) {
  const session = await requireSession();
  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  if (!doc) return { error: "Documento non trovato" };

  const access = await assertCanAccessApp(session, doc.applicationId);
  if ("error" in access) return { error: access.error };
  const { app } = access;

  if (doc.documentType === "SCONOSCIUTO") {
    return {
      error:
        "Prima classifica il documento (tipo checklist), poi puoi accettarlo.",
    };
  }

  const note = `Accettato manualmente da ${session.name} nonostante avvisi AI`;
  const prev = (doc.validationIssues ?? []).filter(
    (i) => !i.startsWith("Accettato manualmente"),
  );

  await db
    .update(documents)
    .set({
      isValid: true,
      validationIssues: [note, ...prev],
      analysisStatus: "done",
    })
    .where(eq(documents.id, documentId));

  const required = new Set(app.requiredDocumentTypes ?? []);
  required.add(doc.documentType);
  await db
    .update(applications)
    .set({
      requiredDocumentTypes: [...required],
      updatedAt: new Date(),
    })
    .where(eq(applications.id, app.id));

  await refreshApplicationState(app.id);
  revalidateFiles(app.id);
  return { ok: true as const };
}

/**
 * Classifica / cambia tipo checklist di un documento (o assegna etichetta custom).
 * Rinomina con prefisso rigorosamente bloccato sul cognome del richiedente.
 */
export async function classifyUnknownDocumentAction(
  documentId: string,
  typeOrCustom: string,
  isCustom?: boolean,
) {
  const session = await requireSession();
  const trimmed = typeOrCustom?.trim();
  if (!trimmed) {
    return { error: "Specificare una classificazione o tipo valido" };
  }

  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  if (!doc) return { error: "Documento non trovato" };

  const access = await assertCanAccessApp(session, doc.applicationId);
  if ("error" in access) return { error: access.error };
  const { app } = access;
  const studioCfg = await getStudioConfigAndFolder(
    app.studioId ?? session.studioId,
  );
  const studioPrefix = studioCfg.isDefaultEuroansa
    ? "Euroansa"
    : studioCfg.officeFolderName.replace(/[^A-Za-z0-9]+/g, "") || "Studio";

  const ext = doc.rawFileName.includes(".")
    ? doc.rawFileName.slice(doc.rawFileName.lastIndexOf("."))
    : ".pdf";

  // Strict Applicant Prefix Locking:
  const surname = getTargetApplicantSurname(app, doc.storageSubfolder);
  const isBanca = isBancaFolder(doc.storageSubfolder);
  const isEuro = isEuroansaFolder(
    doc.storageSubfolder,
    studioCfg.officeFolderName,
  );

  if (isBanca) {
    const bank = sanitizeNamePart(
      doc.extractedData?.bankName || app.bankName || "BANCA",
    ).toUpperCase();
    const cleanLabel = BANCA_DOCUMENT_LABELS[trimmed] ?? trimmed.replace(/[\\/:*?"<>|]+/g, " ");
    const cleanNamePart = sanitizeNamePart(trimmed);
    const candidateName = `${surname}_${bank}_${cleanNamePart}${ext}`;
    const renamedFileName = await resolveUniqueFileName(app.id, candidateName, doc.id);

    await db
      .update(documents)
      .set({
        documentType: "SCONOSCIUTO",
        customLabel: cleanLabel,
        isValid: true,
        renamedFileName,
        validationIssues: [],
      })
      .where(eq(documents.id, documentId));

    await refreshApplicationState(app.id);
    revalidateFiles(app.id);
    return { ok: true as const, renamedFileName, customLabel: cleanLabel };
  }

  if (isEuro) {
    const cleanLabel = EUROANSA_DOCUMENT_LABELS[trimmed] ?? trimmed.replace(/[\\/:*?"<>|]+/g, " ");
    const cleanNamePart = sanitizeNamePart(trimmed);
    const candidateName = `${surname}_${studioPrefix}_${cleanNamePart}${ext}`;
    const renamedFileName = await resolveUniqueFileName(app.id, candidateName, doc.id);

    await db
      .update(documents)
      .set({
        documentType: "SCONOSCIUTO",
        customLabel: cleanLabel,
        isValid: true,
        renamedFileName,
        validationIssues: [],
      })
      .where(eq(documents.id, documentId));

    await refreshApplicationState(app.id);
    revalidateFiles(app.id);
    return { ok: true as const, renamedFileName, customLabel: cleanLabel };
  }

  const isChecklistType =
    !isCustom && CHECKLIST_DOCUMENT_TYPES.includes(trimmed as DocumentType);

  if (isChecklistType) {
    const documentType = trimmed as DocumentType;
    const folderKind = storageFolderKindForDocument(documentType);
    const matchingImmobileFolder =
      folderKind === "IMMOBILE"
        ? app.storageFolders?.find((f) => f.trim().toUpperCase() === "IMMOBILE")
        : undefined;
    const storageSubfolder =
      matchingImmobileFolder ||
      doc.storageSubfolder ||
      storageSubfolderLabel(folderKind, app.clientName);
    const targetSurname = getTargetApplicantSurname(app, storageSubfolder);
    const candidateName = buildStandardizedFileName(
      documentType,
      doc.extractedData ?? {},
      doc.rawFileName,
      targetSurname,
      storageSubfolder,
      {
        isDefaultEuroansa: studioCfg.isDefaultEuroansa,
        officeFolderName: studioCfg.officeFolderName,
      },
    );
    const renamedFileName = await resolveUniqueFileName(
      app.id,
      candidateName,
      doc.id,
    );

    await db
      .update(documents)
      .set({
        documentType,
        customLabel: null,
        isValid: true,
        renamedFileName,
        storageSubfolder,
        validationIssues: [],
      })
      .where(eq(documents.id, documentId));

    const required = new Set(app.requiredDocumentTypes ?? []);
    required.add(documentType);
    await db
      .update(applications)
      .set({
        requiredDocumentTypes: [...required],
        updatedAt: new Date(),
      })
      .where(eq(applications.id, app.id));

    await refreshApplicationState(app.id);
    revalidateFiles(app.id);
    return { ok: true as const, renamedFileName };
  }

  // Custom classification label (es. DELEGA, PERIZIA GIURATA, ecc.)
  const cleanLabel = trimmed.replace(/[\\/:*?"<>|]+/g, " ");
  const cleanNamePart = sanitizeNamePart(cleanLabel);
  const renamedFileName = await resolveUniqueFileName(
    app.id,
    `${surname}_${cleanNamePart}${ext}`,
    doc.id,
  );

  await db
    .update(documents)
    .set({
      documentType: "SCONOSCIUTO",
      customLabel: cleanLabel,
      isValid: true,
      renamedFileName,
      validationIssues: [],
    })
    .where(eq(documents.id, documentId));

  await refreshApplicationState(app.id);
  revalidateFiles(app.id);
  return { ok: true as const, renamedFileName, customLabel: cleanLabel };
}

/**
 * Modifica libera dell'etichetta per documenti (es. IMMOBILE o moduli studio fuori checklist).
 */
export async function updateDocumentCustomLabelAction(
  documentId: string,
  newLabel: string,
) {
  const session = await requireSession();
  const trimmed = newLabel?.trim();
  if (!trimmed) {
    return { error: "Inserisci un'etichetta valida" };
  }

  const [doc] = await db
    .select()
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  if (!doc) return { error: "Documento non trovato" };

  const access = await assertCanAccessApp(session, doc.applicationId);
  if ("error" in access) return { error: access.error };
  const { app } = access;
  const studioCfg = await getStudioConfigAndFolder(
    app.studioId ?? session.studioId,
  );
  const studioPrefix = studioCfg.isDefaultEuroansa
    ? "Euroansa"
    : studioCfg.officeFolderName.replace(/[^A-Za-z0-9]+/g, "") || "Studio";

  const ext = doc.rawFileName.includes(".")
    ? doc.rawFileName.slice(doc.rawFileName.lastIndexOf("."))
    : ".pdf";
  const surname = getTargetApplicantSurname(app, doc.storageSubfolder);
  const cleanLabel = trimmed.replace(/[\\/:*?"<>|]+/g, " ");
  const cleanNamePart = sanitizeNamePart(cleanLabel);

  const isBanca = isBancaFolder(doc.storageSubfolder);
  const isEuro = isEuroansaFolder(
    doc.storageSubfolder,
    studioCfg.officeFolderName,
  );
  let candidateName = `${surname}_${cleanNamePart}${ext}`;
  if (isBanca) {
    const bank = sanitizeNamePart(
      doc.extractedData?.bankName || app.bankName || "BANCA",
    ).toUpperCase();
    candidateName = `${surname}_${bank}_${cleanNamePart}${ext}`;
  } else if (isEuro) {
    candidateName = `${surname}_${studioPrefix}_${cleanNamePart}${ext}`;
  }
  const renamedFileName = await resolveUniqueFileName(app.id, candidateName, doc.id);

  await db
    .update(documents)
    .set({
      customLabel: cleanLabel,
      renamedFileName,
      isValid: true,
      validationIssues: (doc.validationIssues ?? []).filter(
        (i) => !/tipo non riconosciuto|sconosciuto/i.test(i),
      ),
    })
    .where(eq(documents.id, documentId));

  await refreshApplicationState(app.id);
  revalidateFiles(app.id);
  return { ok: true as const, renamedFileName, customLabel: cleanLabel };
}

/**
 * Persiste l'ordine visuale (display_order) dei documenti all'interno di una cartella (drag-and-drop).
 */
export async function reorderDocumentsAction(
  applicationId: string,
  folderName: string,
  orderedDocumentIds: string[],
) {
  const session = await requireSession();
  const access = await assertCanAccessApp(session, applicationId);
  if ("error" in access && access.error) return { error: access.error };

  for (let i = 0; i < orderedDocumentIds.length; i++) {
    const docId = orderedDocumentIds[i];
    await db
      .update(documents)
      .set({ displayOrder: i })
      .where(
        and(
          eq(documents.id, docId),
          eq(documents.applicationId, applicationId),
        ),
      );
  }

  revalidateFiles(applicationId);
  return { ok: true as const };
}

/** Esportato per la page server: unisce cartelle salvate + trovate sui file */
export async function syncStorageFoldersForApp(applicationId: string) {
  const [app] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);
  if (!app) return [] as string[];

  const docs = await db
    .select({ storageSubfolder: documents.storageSubfolder })
    .from(documents)
    .where(eq(documents.applicationId, applicationId));

  const discovered = docs
    .map((d) => d.storageSubfolder?.trim())
    .filter((x): x is string => Boolean(x));

  return ensureFoldersPersisted(
    applicationId,
    app.clientName,
    app.storageFolders,
    discovered,
    app.isCouple,
    app.studioId,
    app.coApplicantName,
  );
}
