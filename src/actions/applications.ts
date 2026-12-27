"use server";

import { and, eq, inArray, notInArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import {
  applications,
  documents,
  users,
  type ApplicationStatus,
  type DocumentType,
  type PreScoringData,
} from "@/db/schema";
import { requireAdmin, requireSession } from "@/lib/auth";
import { processIncomingFiles, refreshApplicationState } from "@/lib/pipeline";
import {
  prepareManualSecretaryPackage,
  regeneratePackageToken,
  sendApplicationToSecretary,
} from "@/lib/google/secretary-sender";
import { evaluateChecklist, evaluateCoupleChecklist } from "@/lib/checklist";
import { displayClientEmail } from "@/lib/client-email";
import { splitCoupleNames } from "@/lib/config/documents";
import {
  buildStudioChecklistCatalog,
  resolveStudioStorageFolders,
} from "@/lib/config/studio-config";
import {
  assertStudioApplicationAccess,
  getStudioConfigAndFolder,
  getStudioSettings,
  upsertStudioSettings,
} from "@/lib/studio-context";
import { buildSollecitoMessage } from "@/lib/sollecito";
import { setApplicationPipelineError } from "@/lib/applications/errors";
import {
  deleteBlobByPathname,
  deletePracticeBlobs,
  uploadRelazioneFile,
} from "@/lib/storage/blob";
import { isSiteStorageKey } from "@/lib/storage/paths";
import {
  notifyBrokerAssigned,
  notifySecretarySendFailed,
} from "@/lib/notify/broker-mail";
import { parseEuroExpression } from "@/lib/economics";
import {
  getOfficeGoogleHub,
  oauthClientFromRefreshToken,
} from "@/lib/google/auth";
import { sendGmailHtml } from "@/lib/google/gmail";
import { normalizeStatus } from "@/lib/pipeline-priority";

export async function assignBrokerAction(
  applicationId: string,
  brokerId: string | null,
) {
  const session = await requireAdmin();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };

  if (brokerId) {
    const [broker] = await db
      .select({ id: users.id, role: users.role, studioId: users.studioId })
      .from(users)
      .where(
        and(eq(users.id, brokerId), eq(users.studioId, session.studioId)),
      )
      .limit(1);
    if (!broker || broker.role !== "BROKER") {
      return { error: "Seleziona un utente con ruolo Broker di questo studio" };
    }
  }

  const before = access.app;

  await db
    .update(applications)
    .set({
      brokerId: brokerId || null,
      updatedAt: new Date(),
    })
    .where(eq(applications.id, applicationId));

  if (brokerId && brokerId !== before.brokerId) {
    void notifyBrokerAssigned({ applicationId, brokerId }).catch((err) =>
      console.error("notify assign failed", err),
    );
  }

  revalidatePath(`/dashboard/applications/${applicationId}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function updateApplicationStatusAction(
  applicationId: string,
  rawStatus: ApplicationStatus,
) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };
  const status = normalizeStatus(rawStatus);
  const allowed: ApplicationStatus[] = [
    "IN_ATTESA_RISCONTRO_CLIENTE",
    "DOCUMENTI_INCOMPLETI",
    "COMPLETA_DA_INOLTRARE",
    "INVIATA_IN_BANCA",
    "DELIBERATA",
    "PERIZIA_INCARICATA",
    "PERIZIA_EFFETTUATA",
    "DELIBERA_FINALE",
    "PREPARAZIONE_ATTO",
    "ROGITATA",
    // Legacy
    "INVIATA_A_SEGRETERIA",
    "DELIBERA_REDDITUALE",
    "PERIZIA_PRESA",
    "PERITO_NOMINATO",
  ];
  if (!allowed.includes(status)) {
    return { error: "Stato non consentito" };
  }

  const current = access.app;

  const updatedPreScoring: PreScoringData = {
    ...(current?.preScoringData ?? {
      net_monthly_income: 0,
      estimated_max_installment: 0,
      monthly_obligations: 0,
      cud_gross_annual_income: 0,
      notes: [],
    }),
    isManuallyLocked: true,
  };

  const patch: {
    status: ApplicationStatus;
    updatedAt: Date;
    rogitoAt?: Date;
    preScoringData: PreScoringData;
  } = {
    status,
    updatedAt: new Date(),
    preScoringData: updatedPreScoring,
  };

  if (status === "ROGITATA" && !current?.rogitoAt) {
    patch.rogitoAt = new Date();
  }

  try {
    const [updated] = await db
      .update(applications)
      .set(patch)
      .where(eq(applications.id, applicationId))
      .returning();

    if (!updated) {
      return { error: "Pratica non trovata o aggiornamento non riuscito" };
    }

    revalidatePath(`/dashboard/applications/${applicationId}`);
    revalidatePath("/dashboard/rogitate");

    return {
      success: true,
      ok: true,
      status: updated.status,
      application: updated,
    };
  } catch (err) {
    console.error("Failed to update application status:", err);
    return {
      error:
        err instanceof Error
          ? err.message
          : "Errore durante l'aggiornamento dello stato",
    };
  }
}

export async function sendToSecretaryAction(
  applicationId: string,
  options?: {
    documentIds?: string[];
    subject?: string;
    bodyText?: string;
  },
) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };

  try {
    const result = await sendApplicationToSecretary(applicationId, {
      actorUserId: session.id,
      actorName: session.name,
      regenerateToken: true,
      documentIds: options?.documentIds,
      subject: options?.subject,
      bodyText: options?.bodyText,
    });
    revalidatePath(`/dashboard/applications/${applicationId}`);
    revalidatePath("/dashboard");
    return {
      ok: true as const,
      packageUrl: result.packageUrl,
      documents: result.documents,
      legacySkipped: result.legacySkipped,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invio fallito";
    await setApplicationPipelineError(applicationId, `Invio segreteria: ${msg}`);
    void notifySecretarySendFailed({
      applicationId,
      errorMessage: msg,
    }).catch((e) => console.error("notify send fail mail", e));
    revalidatePath(`/dashboard/applications/${applicationId}`);
    revalidatePath("/dashboard");
    return { error: msg };
  }
}

export async function prepareManualSecretaryPackageAction(
  applicationId: string,
  options?: {
    documentIds?: string[];
    subject?: string;
    bodyText?: string;
  },
) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };

  try {
    const result = await prepareManualSecretaryPackage(applicationId, {
      actorUserId: session.id,
      actorName: session.name,
      regenerateToken: true,
      documentIds: options?.documentIds,
      subject: options?.subject,
      bodyText: options?.bodyText,
    });
    revalidatePath(`/dashboard/applications/${applicationId}`);
    revalidatePath("/dashboard");
    return {
      ok: true as const,
      packageUrl: result.packageUrl,
      secretaryEmail: result.secretaryEmail,
      subject: result.subject,
      bodyText: result.bodyText,
      documents: result.documents,
      legacySkipped: result.legacySkipped,
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Generazione pacchetto fallita";
    return { error: msg };
  }
}

/** Solo admin: nasconde/mostra pratica test (lista broker). */
export async function setApplicationTestAction(
  applicationId: string,
  isTest: boolean,
) {
  const session = await requireAdmin();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };

  await db
    .update(applications)
    .set({ isTest, updatedAt: new Date() })
    .where(eq(applications.id, applicationId));
  revalidatePath(`/dashboard/applications/${applicationId}`);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/files");
  return { ok: true as const, isTest };
}

/** Nuovo token + 7 giorni, senza reinviare email. */
export async function regeneratePackageLinkAction(applicationId: string) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };

  try {
    const result = await regeneratePackageToken(applicationId);
    revalidatePath(`/dashboard/applications/${applicationId}`);
    return {
      ok: true as const,
      packageUrl: result.packageUrl,
      expiresAt: result.expiresAt.toISOString(),
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Rigenerazione fallita",
    };
  }
}

/** Elimina pratica + documenti DB + file R2. Solo admin. */
export async function deleteApplicationAction(applicationId: string) {
  const session = await requireAdmin();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };

  try {
    await deletePracticeBlobs(applicationId);
  } catch (err) {
    console.error("blob delete on application remove", err);
  }

  await db.delete(applications).where(eq(applications.id, applicationId));
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function uploadRelazioneAction(
  applicationId: string,
  formData: FormData,
) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };
  const { app } = access;

  const file = formData.get("relazione") as File | null;
  if (!file || file.size === 0) {
    return { error: "Seleziona un file PDF relazione" };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  try {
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

    await refreshApplicationState(applicationId);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Upload relazione fallito";
    await setApplicationPipelineError(applicationId, `Relazione: ${msg}`);
    return { error: msg };
  }

  await setApplicationPipelineError(applicationId, null);
  revalidatePath(`/dashboard/applications/${applicationId}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function uploadDocumentsAction(
  applicationId: string,
  formData: FormData,
) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };
  const { app } = access;

  const files = formData.getAll("files") as File[];
  const incoming = await Promise.all(
    files
      .filter((f) => f && f.size > 0)
      .map(async (f) => ({
        buffer: Buffer.from(await f.arrayBuffer()),
        mimeType: f.type || "application/octet-stream",
        originalFileName: f.name,
      })),
  );

  const brokerId = app.brokerId ?? session.id;

  // Se pratica senza titolare, assegna chi sta caricando
  if (!app.brokerId) {
    await db
      .update(applications)
      .set({ brokerId: session.id, updatedAt: new Date() })
      .where(eq(applications.id, applicationId));
  }

  try {
    const result = await processIncomingFiles(incoming, {
      applicationId,
      brokerId,
    });
    await setApplicationPipelineError(applicationId, null);
    revalidatePath(`/dashboard/applications/${applicationId}`);
    revalidatePath("/dashboard");
    return {
      ok: true as const,
      count: result.processed,
      errors: result.errors,
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Upload o analisi fallita";
    await setApplicationPipelineError(applicationId, null);
    revalidatePath(`/dashboard/applications/${applicationId}`);
    return { error: msg };
  }
}

export async function getSollecitoTextAction(applicationId: string) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };
  const { app } = access;
  const studioId = app.studioId ?? session.studioId;

  const [docs, settings, studioCfg] = await Promise.all([
    db
      .select()
      .from(documents)
      .where(eq(documents.applicationId, applicationId)),
    getStudioSettings(studioId),
    getStudioConfigAndFolder(studioId),
  ]);

  let brokerName = settings?.brokerName ?? "Broker";
  if (app.brokerId) {
    const [assignedUser] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, app.brokerId))
      .limit(1);
    if (assignedUser?.name) {
      brokerName = assignedUser.name;
    }
  }

  const studioCatalog = buildStudioChecklistCatalog(studioCfg.config);
  const coupleChecklist = app.isCouple
    ? evaluateCoupleChecklist({
        requiredTypes: app.requiredDocumentTypes,
        docs,
        clientName: app.clientName,
        coApplicantName: app.coApplicantName,
        clientFiscalCode: app.clientFiscalCode,
        coApplicantFiscalCode: app.coApplicantFiscalCode,
        folders: app.storageFolders ?? [],
        officeFolderName: studioCfg.officeFolderName,
      })
    : null;

  const checklist = coupleChecklist
    ? coupleChecklist.overall
    : evaluateChecklist(
        app.requiredDocumentTypes,
        docs,
        studioCfg.officeFolderName,
      );

  const text = buildSollecitoMessage({
    clientName: app.clientName,
    brokerName,
    studioName: studioCfg.studio?.name,
    checklist,
    coupleChecklist,
    studioCatalog,
  });

  return {
    text,
    clientEmail: displayClientEmail(app.clientEmail) ?? "",
  };
}

export async function sendSollecitoEmailAction(
  applicationId: string,
  recipientEmail: string,
  emailText: string,
) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };
  const { app } = access;

  const to = recipientEmail.trim();
  if (!to || !to.includes("@")) {
    return { error: "Inserisci un indirizzo email valido" };
  }

  // Aggiorna l'email del cliente nella pratica se modificata
  await db
    .update(applications)
    .set({ clientEmail: to, updatedAt: new Date() })
    .where(eq(applications.id, applicationId));

  const subject = `Sollecito documenti per pratica mutuo - ${app.clientName}`;

  let sent = false;
  let sendError: string | null = null;

  try {
    const targetStudioId = app.studioId ?? session.studioId;
    const brokerUserId = app.brokerId || session.id;
    const [brokerUser] = await db
      .select({
        googleRefreshToken: users.googleRefreshToken,
        name: users.name,
      })
      .from(users)
      .where(
        and(eq(users.id, brokerUserId), eq(users.studioId, targetStudioId)),
      )
      .limit(1);

    const html = `<pre style="font-family:Arial,sans-serif;font-size:14px;white-space:pre-wrap;line-height:1.5;">${emailText
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")}</pre>`;

    if (brokerUser?.googleRefreshToken) {
      const client = oauthClientFromRefreshToken(brokerUser.googleRefreshToken);
      await sendGmailHtml({ to, subject, html }, client);
      sent = true;
    } else {
      const hub = await getOfficeGoogleHub(app.studioId ?? session.studioId);
      if (hub?.googleRefreshToken) {
        const client = oauthClientFromRefreshToken(hub.googleRefreshToken);
        await sendGmailHtml({ to, subject, html }, client);
        sent = true;
      }
    }
  } catch (err) {
    sendError = err instanceof Error ? err.message : String(err);
    console.error("sendSollecitoEmailAction error", err);
  }

  if (!sent && sendError) {
    return { error: `Errore durante l'invio dell'email: ${sendError}` };
  }

  if (!sent) {
    return {
      error:
        "Nessun account Google/Gmail collegato per l'invio. Collega l'account in Impostazioni oppure copia il testo.",
    };
  }

  revalidatePath(`/dashboard/applications/${applicationId}`);
  return { ok: true as const };
}

export async function updateRequiredDocumentsAction(
  applicationId: string,
  requiredDocumentTypes: DocumentType[],
) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };

  const cleaned = [
    ...new Set(
      requiredDocumentTypes.filter(
        (t): t is DocumentType => Boolean(t) && t !== "SCONOSCIUTO",
      ),
    ),
  ];

  await db
    .update(applications)
    .set({
      requiredDocumentTypes: cleaned,
      updatedAt: new Date(),
    })
    .where(eq(applications.id, applicationId));

  await refreshApplicationState(applicationId);
  revalidatePath(`/dashboard/applications/${applicationId}`);
  revalidatePath("/dashboard");
  return { ok: true, requiredDocumentTypes: cleaned };
}

export async function updateSettingsAction(formData: FormData): Promise<void> {
  const session = await requireAdmin();
  const secretaryEmail = String(formData.get("secretaryEmail") ?? "").trim();
  const brokerName = String(formData.get("brokerName") ?? "").trim();
  const autoSendToSecretary = formData.get("autoSendToSecretary") === "on";
  const shareRaw = String(formData.get("collaboratorSharePercent") ?? "35").trim();
  let collaboratorSharePercent = Number(shareRaw.replace(",", "."));
  if (!Number.isFinite(collaboratorSharePercent)) collaboratorSharePercent = 35;
  // Accetta 35 oppure 0.35
  if (collaboratorSharePercent > 1) collaboratorSharePercent /= 100;
  collaboratorSharePercent = Math.min(1, Math.max(0, collaboratorSharePercent));

  const provenanceRaw = String(formData.get("provenanceOptions") ?? "");
  const provenanceOptions = [
    ...new Set(
      provenanceRaw
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];

  await upsertStudioSettings(session.studioId, {
    secretaryEmail,
    brokerName,
    autoSendToSecretary,
    collaboratorSharePercent,
    provenanceOptions,
  });

  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/rogitate");
}

function parseOptionalEuro(raw: FormDataEntryValue | null): number | null {
  return parseEuroExpression(raw);
}

function parseOptionalBrokerShare(raw: FormDataEntryValue | null): number | null {
  if (!raw) return null;
  const s = String(raw).trim().replace("%", "").replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return n > 1 ? Math.min(1, n / 100) : Math.min(1, n);
}

export async function updatePracticeEconomicsAction(
  applicationId: string,
  formData: FormData,
) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };
  const { app } = access;

  const rogitoRaw = String(formData.get("rogitoAt") ?? "").trim();
  let rogitoAt: Date | null = null;
  if (rogitoRaw) {
    const d = new Date(rogitoRaw);
    if (!Number.isNaN(d.getTime())) rogitoAt = d;
  } else if (app.status === "ROGITATA" && app.rogitoAt) {
    rogitoAt = app.rogitoAt;
  }

  const clientName = String(formData.get("clientName") ?? "").trim();
  const clientEmailRaw = String(formData.get("clientEmail") ?? "")
    .trim()
    .toLowerCase();
  if (clientEmailRaw && !clientEmailRaw.includes("@")) {
    return { error: "Email cliente non valida" };
  }
  // Vuoto = lascia placeholder tecnico (email non obbligatoria in elenco)
  const clientEmail = clientEmailRaw.includes("@")
    ? clientEmailRaw
    : app.clientEmail?.endsWith("@prontopratica.local")
      ? app.clientEmail
      : `cartella.${app.id.replace(/-/g, "").slice(0, 12)}@prontopratica.local`;

  await db
    .update(applications)
    .set({
      ...(clientName ? { clientName } : {}),
      clientEmail,
      provenance: String(formData.get("provenance") ?? "").trim() || null,
      bankName: String(formData.get("bankName") ?? "").trim() || null,
      operationType: String(formData.get("operationType") ?? "").trim() || null,
      phone: String(formData.get("phone") ?? "").trim() || null,
      loanAmount: parseOptionalEuro(formData.get("loanAmount")),
      propertyAmount: parseOptionalEuro(formData.get("propertyAmount")),
      ltvPercent: parseOptionalEuro(formData.get("ltvPercent")),
      notaryName: String(formData.get("notaryName") ?? "").trim() || null,
      appraiserName: String(formData.get("appraiserName") ?? "").trim() || null,
      commissionClient: parseOptionalEuro(formData.get("commissionClient")),
      commissionBank: parseOptionalEuro(formData.get("commissionBank")),
      commissionPolicy: parseOptionalEuro(formData.get("commissionPolicy")),
      commissionCqs: parseOptionalEuro(formData.get("commissionCqs")),
      commissionLoans: parseOptionalEuro(formData.get("commissionLoans")),
      commissionNotary: parseOptionalEuro(formData.get("commissionNotary")),
      brokerSharePercent: parseOptionalBrokerShare(
        formData.get("brokerSharePercent"),
      ),
      rogitoAt,
      auditPrivacy: formData.get("auditPrivacy") === "on",
      auditContractSigned: formData.get("auditContractSigned") === "on",
      auditInstituteSheet: formData.get("auditInstituteSheet") === "on",
      auditDdmBank: formData.get("auditDdmBank") === "on",
      auditOriginalsVerified: formData.get("auditOriginalsVerified") === "on",
      auditArchive: formData.get("auditArchive") === "on",
      economicNotes: String(formData.get("economicNotes") ?? "").trim() || null,
      updatedAt: new Date(),
    })
    .where(eq(applications.id, applicationId));

  await refreshApplicationState(applicationId);

  revalidatePath(`/dashboard/applications/${applicationId}`);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/rogitate");
  return { ok: true };
}

/**
 * Pratica chiusa (ROGITATA): tieni i file scelti, cancella gli altri da storage.
 * Metadati / extracted restano; filePurged = true sui rimossi.
 */
export async function cleanupClosedPracticeAction(params: {
  applicationId: string;
  keepDocumentIds: string[];
  keepRelazione: boolean;
}) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, params.applicationId);
  if ("error" in access) return { error: access.error };
  const { app } = access;
  if (app.status !== "ROGITATA") {
    return { error: "Disponibile solo a pratica rogitata" };
  }

  const keepIds = [...new Set(params.keepDocumentIds.filter(Boolean))];
  const docs = await db
    .select()
    .from(documents)
    .where(eq(documents.applicationId, params.applicationId));

  let purged = 0;
  let kept = 0;

  if (keepIds.length > 0) {
    await db
      .update(documents)
      .set({ keptForHistory: true })
      .where(
        and(
          eq(documents.applicationId, params.applicationId),
          inArray(documents.id, keepIds),
        ),
      );
    kept += keepIds.length;
  }

  const toPurge = docs.filter(
    (d) =>
      !keepIds.includes(d.id) &&
      !d.filePurged &&
      d.driveFileId &&
      isSiteStorageKey(d.driveFileId),
  );

  for (const doc of toPurge) {
    try {
      if (doc.driveFileId) await deleteBlobByPathname(doc.driveFileId);
    } catch (err) {
      console.error("cleanup purge blob", doc.id, err);
    }
    await db
      .update(documents)
      .set({
        driveFileId: null,
        driveFileUrl: null,
        filePurged: true,
        keptForHistory: false,
      })
      .where(eq(documents.id, doc.id));
    purged += 1;
  }

  // Documenti già senza file: segna purged se non tenuti
  if (keepIds.length > 0) {
    await db
      .update(documents)
      .set({ keptForHistory: false })
      .where(
        and(
          eq(documents.applicationId, params.applicationId),
          notInArray(documents.id, keepIds),
        ),
      );
  } else {
    await db
      .update(documents)
      .set({ keptForHistory: false })
      .where(eq(documents.applicationId, params.applicationId));
  }

  if (!params.keepRelazione && app.relazioneStorageKey) {
    try {
      await deleteBlobByPathname(app.relazioneStorageKey);
    } catch (err) {
      console.error("cleanup relazione", err);
    }
    await db
      .update(applications)
      .set({
        relazioneStorageKey: null,
        relazioneFileName: null,
        updatedAt: new Date(),
      })
      .where(eq(applications.id, params.applicationId));
    purged += 1;
  } else if (params.keepRelazione && app.relazioneStorageKey) {
    kept += 1;
  }

  await db
    .update(applications)
    .set({ updatedAt: new Date() })
    .where(eq(applications.id, params.applicationId));

  revalidatePath(`/dashboard/applications/${params.applicationId}`);
  revalidatePath(`/dashboard/files/${params.applicationId}`);
  revalidatePath("/dashboard");
  return { ok: true as const, purged, kept };
}

/** Modifica in-place del tipo pratica Singola <-> Coppia con aggiunta/rimozione richiedente 2 */
export async function updatePracticeTypeAction(
  applicationId: string,
  params: {
    isCouple: boolean;
    clientName?: string | null;
    clientFiscalCode?: string | null;
    coApplicantName?: string | null;
    coApplicantFiscalCode?: string | null;
  },
) {
  const session = await requireSession();
  const access = await assertStudioApplicationAccess(session, applicationId);
  if ("error" in access) return { error: access.error };
  const { app } = access;

  const patch: Record<string, unknown> = {
    isCouple: params.isCouple,
    updatedAt: new Date(),
  };

  if (params.isCouple) {
    const rawClientName =
      params.clientName != null ? params.clientName.trim() : app.clientName;
    const { applicant1, applicant2 } = splitCoupleNames(
      rawClientName,
      params.coApplicantName?.trim() || app.coApplicantName,
    );
    patch.clientName = applicant1;
    patch.coApplicantName =
      applicant2 !== "Richiedente 2" ? applicant2 : (params.coApplicantName?.trim() || null);

    const cf1 =
      (params.clientFiscalCode !== undefined
        ? params.clientFiscalCode?.trim().toUpperCase() || null
        : app.clientFiscalCode) ?? null;
    patch.clientFiscalCode = cf1;

    let cf2 =
      params.coApplicantFiscalCode !== undefined
        ? params.coApplicantFiscalCode?.trim().toUpperCase() || null
        : app.coApplicantFiscalCode;
    // NEVER copy CF1 to CF2 as fallback
    if (cf2 && cf1 && cf2 === cf1) {
      cf2 = null;
    }
    patch.coApplicantFiscalCode = cf2;
    patch.applicantFiscalCodes = [cf1, cf2].filter(
      (x): x is string => Boolean(x),
    );

    // Inizializza o include le cartelle radice separate Coppia se mancanti
    const currentFolders = app.storageFolders || [];
    const studioCfg = await getStudioConfigAndFolder(
      app.studioId ?? session.studioId,
    );
    const defaults = resolveStudioStorageFolders({
      config: studioCfg.config,
      isDefaultEuroansa: studioCfg.isDefaultEuroansa,
      clientName: patch.clientName as string,
      isCouple: true,
      coApplicantName: patch.coApplicantName as string,
    });
    if (currentFolders.length === 0) {
      patch.storageFolders = defaults;
    } else {
      const missingCoppia = defaults.filter(
        (req) => !currentFolders.some((f) => f.toLowerCase() === req.toLowerCase()),
      );
      if (missingCoppia.length > 0) {
        patch.storageFolders = [...currentFolders, ...missingCoppia];
      }
    }
  } else {
    // Ritorno a Singola: azzera i dati del secondo richiedente
    if (params.clientName != null) {
      patch.clientName = params.clientName.trim();
    }
    if (params.clientFiscalCode !== undefined) {
      patch.clientFiscalCode =
        params.clientFiscalCode?.trim().toUpperCase() || null;
    }
    patch.coApplicantName = null;
    patch.coApplicantFiscalCode = null;
    const cf1 =
      (patch.clientFiscalCode as string | null | undefined) ??
      app.clientFiscalCode;
    patch.applicantFiscalCodes = cf1 ? [cf1] : [];
  }

  await db
    .update(applications)
    .set(patch)
    .where(eq(applications.id, applicationId));

  revalidatePath(`/dashboard/applications/${applicationId}`);
  revalidatePath(`/dashboard/files/${applicationId}`);
  revalidatePath("/dashboard/files");
  revalidatePath("/dashboard");

  return { ok: true as const, isCouple: params.isCouple };
}
