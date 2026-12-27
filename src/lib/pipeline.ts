import crypto from "crypto";
import { and, asc, desc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { applications, bankPolicies, documents, users } from "@/db/schema";
import type { ApplicationStatus, DocumentAnalysisStatus, DocumentType, ExtractedDocumentData } from "@/db/schema";
import { getBankPolicySeedsForStudio } from "@/lib/banks/seed-policies";
import {
  DEFAULT_EUROANSA_STUDIO_ID,
  resolveStudioStorageFolders,
} from "@/lib/config/studio-config";
import {
  getStudioConfigAndFolder,
  getStudioSettings,
} from "@/lib/studio-context";
import { isPlaceholderClientEmail } from "@/lib/client-email";
import {
  analyzeDocument,
  buildStandardizedFileName,
  sanitizeNamePart,
} from "@/lib/ai/analyze-document";
import {
  checkAnagraphicCoherence,
  coupleCoherenceNotes,
} from "@/lib/ai/coherence";
import {
  deriveApplicationStatus,
  evaluateChecklist,
  evaluateCoupleChecklist,
  inferEmploymentType,
} from "@/lib/checklist";
import {
  BANCA_DOCUMENT_LABELS,
  CHECKLIST_PRESETS,
  clientSurnameShort,
  EUROANSA_DOCUMENT_LABELS,
  expandMultiSlotTypes,
  FILE_NAME_PREFIX,
  isBancaFolder,
  isEuroansaFolder,
  resolveApplicantFolders,
  SHEET_SECTIONS,
  splitCoupleNames,
  storageFolderKindForDocument,
  storageSubfolderLabel,
} from "@/lib/config/documents";
import {
  coupleNameHintFromSubject,
  coupleSubjectKey,
  isCoupleEmailSubject,
  mergeCoupleClientName,
} from "@/lib/couple-mail";
import { computePreScoring } from "@/lib/prescoring";
import {
  deleteBlobByPathname,
  downloadBlob,
  practiceStoragePrefix,
  uploadPracticeFile,
} from "@/lib/storage/blob";
import { listConnectedGoogleUsers } from "@/lib/google/auth";
import { sendApplicationToSecretary } from "@/lib/google/secretary-sender";
import { setApplicationPipelineError } from "@/lib/applications/errors";
import { notifySecretarySendFailed } from "@/lib/notify/broker-mail";
import { getAppBaseUrl } from "@/lib/app-url";
import { documentRecencyScore } from "@/lib/documents/duplicate-rank";

export type IncomingFile = {
  buffer: Buffer;
  mimeType: string;
  originalFileName: string;
  clientEmail?: string;
  clientNameHint?: string;
  /** Key R2 da upload diretto (_incoming/…); rimossa dopo salvataggio finale */
  incomingStorageKey?: string;
};

const OPEN_STATUSES = ["DOCUMENTI_INCOMPLETI", "COMPLETA_DA_INOLTRARE"] as const;
const PAYSLIP_SLOTS: DocumentType[] = [
  "BUSTA_PAGA_1",
  "BUSTA_PAGA_2",
  "BUSTA_PAGA_3",
];

const UNICO_SLOTS: DocumentType[] = ["MODELLO_UNICO_1", "MODELLO_UNICO_2"];

export function computeFileHash(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function stripDuplicateCounterSuffix(stem: string): string {
  const m = stem.match(/^(.+?)_([1-9]|[1-9]\d)$/);
  if (!m?.[1]) return stem;
  return m[1];
}

/**
 * Risolve collisioni di nome file in modo pulito su TUTTI i tipi di documento:
 * - Se è l'unico file di quel tipo: nessun numero (es. `ROSSI_Contratto_Lavoro.pdf`).
 * - Se arriva un secondo file dello stesso tipo: il primo diventa `ROSSI_Contratto_Lavoro_1.pdf`
 *   e il nuovo diventa `ROSSI_Contratto_Lavoro_2.pdf` (poi `_3`, `_4`... senza mai `_1_1`).
 */
export async function resolveUniqueFileName(
  applicationId: string,
  targetFileName: string,
  excludeDocumentId?: string,
): Promise<string> {
  const existingDocs = await db
    .select({ id: documents.id, renamedFileName: documents.renamedFileName })
    .from(documents)
    .where(eq(documents.applicationId, applicationId));

  const otherDocs = existingDocs.filter(
    (d) => !excludeDocumentId || d.id !== excludeDocumentId,
  );
  const usedNames = new Set(
    otherDocs.map((d) => d.renamedFileName.trim().toLowerCase()),
  );

  const candidate = targetFileName.trim();
  const dot = candidate.lastIndexOf(".");
  const rawStem = dot > 0 ? candidate.slice(0, dot) : candidate;
  const ext = dot > 0 ? candidate.slice(dot) : ".pdf";
  const baseStem = stripDuplicateCounterSuffix(rawStem);
  const cleanSingle = `${baseStem}${ext}`;

  const hasUnnumbered = usedNames.has(cleanSingle.toLowerCase());
  const hasNumberedSeries =
    usedNames.has(`${baseStem}_1${ext}`.toLowerCase()) ||
    usedNames.has(`${baseStem}_2${ext}`.toLowerCase());

  if (!hasUnnumbered && !hasNumberedSeries) {
    return cleanSingle;
  }

  // Se c'era un primo file non numerato (es. ROSSI_Contratto_Lavoro.pdf), rinominalo in _1
  if (hasUnnumbered) {
    const firstDoc = otherDocs.find(
      (d) => d.renamedFileName.trim().toLowerCase() === cleanSingle.toLowerCase(),
    );
    if (firstDoc) {
      let firstCounter = 1;
      while (usedNames.has(`${baseStem}_${firstCounter}${ext}`.toLowerCase())) {
        firstCounter++;
      }
      const renamedFirst = `${baseStem}_${firstCounter}${ext}`;
      await db
        .update(documents)
        .set({ renamedFileName: renamedFirst })
        .where(eq(documents.id, firstDoc.id));
      usedNames.delete(cleanSingle.toLowerCase());
      usedNames.add(renamedFirst.toLowerCase());
    }
  }

  let counter = 1;
  while (usedNames.has(`${baseStem}_${counter}${ext}`.toLowerCase())) {
    counter++;
  }
  return `${baseStem}_${counter}${ext}`;
}

export async function isDuplicateUpload(params: {
  applicationId: string;
  originalFileName: string;
  fileSize: number;
  fileHash: string;
}): Promise<boolean> {
  const existing = await db
    .select({
      id: documents.id,
      rawFileName: documents.rawFileName,
      fileHash: documents.fileHash,
      fileSize: documents.fileSize,
    })
    .from(documents)
    .where(eq(documents.applicationId, params.applicationId));

  const match = existing.some((d) => {
    if (d.fileHash && d.fileHash === params.fileHash) return true;
    if (
      !d.fileHash &&
      d.rawFileName.trim().toLowerCase() === params.originalFileName.trim().toLowerCase() &&
      d.fileSize != null &&
      Math.abs(d.fileSize - params.fileSize) < 2
    ) {
      return true;
    }
    return false;
  });

  return match;
}

export function getTargetApplicantSurname(
  app: {
    clientName: string;
    isCouple?: boolean | null;
    coApplicantName?: string | null;
  },
  folderName?: string | null,
): string {
  const mainSurname = clientSurnameShort(app.clientName);
  if (!app.isCouple) return mainSurname || "DOC";
  const coSurname = app.coApplicantName
    ? clientSurnameShort(app.coApplicantName)
    : "";
  if (folderName && coSurname) {
    const fn = folderName.trim().toUpperCase();
    const coUpper = coSurname.toUpperCase();
    if (
      fn === `${coUpper} DOC` ||
      fn === coUpper ||
      fn.split(/[\s_-]+/).includes(coUpper)
    ) {
      return coSurname;
    }
  }
  return mainSurname || "DOC";
}

function withResolvedType<
  T extends {
    documentType: DocumentType;
    standardizedFileName: string;
    extractedData?: ExtractedDocumentData;
  },
>(
  analysis: T,
  resolved: DocumentType,
  originalFileName: string,
  clientSurnameHint?: string,
): T {
  if (analysis.documentType === resolved && !clientSurnameHint) return analysis;
  if (analysis.extractedData) {
    return {
      ...analysis,
      documentType: resolved,
      standardizedFileName: buildStandardizedFileName(
        resolved,
        analysis.extractedData,
        originalFileName,
        clientSurnameHint,
      ),
    };
  }
  const ext = originalFileName.includes(".")
    ? originalFileName.slice(originalFileName.lastIndexOf("."))
    : ".pdf";
  const prefix = FILE_NAME_PREFIX[resolved] ?? "doc";
  const match = analysis.standardizedFileName.match(/^([^_]+)_(.+?)(\.[^.]+)?$/);
  const surname = clientSurnameHint
    ? clientSurnameHint.trim().toUpperCase()
    : match
      ? match[1]!
      : "DOC";
  return {
    ...analysis,
    documentType: resolved,
    standardizedFileName: `${surname}_${prefix}${match?.[3] ?? ext}`,
  };
}

/**
 * Remap buste paga e modelli unici negli slot liberi.
 * Altri tipi: SEMPRE tieni il file (rinominato con _1 / _2 pulito).
 */
function resolveDocumentType(
  detected: DocumentType,
  knownTypes: Set<string>,
): DocumentType {
  if (detected === "SCONOSCIUTO") return detected;

  if (PAYSLIP_SLOTS.includes(detected)) {
    if (!knownTypes.has(detected)) return detected;
    const free = PAYSLIP_SLOTS.find((slot) => !knownTypes.has(slot));
    return free ?? detected;
  }

  if (detected === "MODELLO_UNICO" || UNICO_SLOTS.includes(detected)) {
    const preferred: DocumentType =
      detected === "MODELLO_UNICO" ? "MODELLO_UNICO_1" : detected;
    if (!knownTypes.has(preferred)) return preferred;
    const free = UNICO_SLOTS.find((slot) => !knownTypes.has(slot));
    return free ?? preferred;
  }

  return detected;
}

/**
 * Una sola pratica per cliente (stessa email mittente).
 * 2ª mail con allegati mancanti → riusa quella esistente, anche se già inviata a segreteria.
 * Nuova pratica solo se non esiste nulla per quell'email/CF (o solo pratiche ROGITATA).
 */

const POST_SECRETARY_ACTIVE = [
  "INVIATA_IN_BANCA",
  "DELIBERATA",
  "PERIZIA_INCARICATA",
  "PREPARAZIONE_ATTO",
  "DELIBERA_FINALE",
  "IN_ATTESA_RISCONTRO_CLIENTE",
  // legacy
  "INVIATA_A_SEGRETERIA",
  "DELIBERA_REDDITUALE",
  "PERIZIA_PRESA",
  "PERIZIA_EFFETTUATA",
  "PERITO_NOMINATO",
] as const;
async function ensureBrokerOnApp(
  app: typeof applications.$inferSelect,
  brokerId?: string | null,
) {
  if (!brokerId || app.brokerId) return app;
  const [updated] = await db
    .update(applications)
    .set({ brokerId, updatedAt: new Date() })
    .where(eq(applications.id, app.id))
    .returning();
  return updated ?? { ...app, brokerId };
}

/**
 * True se la mail è di un utente CRM / admin (broker che inoltra documenti).
 * In quel caso NON si usa come chiave cliente: match solo per codice fiscale.
 */
export async function isStaffMailboxEmail(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const adminEnv = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEnv && normalized === adminEnv) return true;

  const [hit] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      or(
        eq(users.email, normalized),
        eq(users.googleEmail, normalized),
      ),
    )
    .limit(1);
  return Boolean(hit);
}

export async function registerThreadIdsToApplication(
  applicationId: string,
  ids: string[],
) {
  const clean = ids
    .map((id) => id?.replace(/[<>]/g, "").trim())
    .filter((id): id is string => Boolean(id && id.length > 0));
  if (clean.length === 0) return;

  const [row] = await db
    .select({ emailThreadIds: applications.emailThreadIds })
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);
  if (!row) return;

  const currentSet = new Set(row.emailThreadIds ?? []);
  let changed = false;
  for (const id of clean) {
    if (!currentSet.has(id)) {
      currentSet.add(id);
      changed = true;
    }
  }

  if (changed) {
    await db
      .update(applications)
      .set({ emailThreadIds: [...currentSet], updatedAt: new Date() })
      .where(eq(applications.id, applicationId));
  }
}

export async function findApplicationByThreadOrReply(options: {
  threadId?: string;
  inReplyTo?: string;
  references?: string;
  subject?: string;
  fromEmail?: string;
}): Promise<typeof applications.$inferSelect | null> {
  const candidateIds: string[] = [];
  if (options.threadId?.trim()) {
    candidateIds.push(options.threadId.trim());
  }
  if (options.inReplyTo?.trim()) {
    candidateIds.push(options.inReplyTo.replace(/[<>]/g, "").trim());
  }
  if (options.references?.trim()) {
    const refs = options.references
      .split(/\s+/)
      .map((r) => r.replace(/[<>]/g, "").trim())
      .filter(Boolean);
    candidateIds.push(...refs);
  }

  for (const id of candidateIds) {
    if (!id) continue;
    const matches = await db
      .select()
      .from(applications)
      .where(sql`${id} = ANY(${applications.emailThreadIds})`)
      .limit(1);
    if (matches.length > 0 && matches[0]) {
      return matches[0];
    }
  }

  const rawSubject = options.subject?.trim() ?? "";
  const isReply = /^(re|rif|r|fwd|i)\s*:\s*/i.test(rawSubject);
  if (isReply) {
    const cleanSubject = rawSubject
      .replace(/^(re|rif|r|fwd|i)\s*:\s*/gi, "")
      .trim();
    if (cleanSubject.length >= 3) {
      const openApps = await db
        .select()
        .from(applications)
        .where(
          and(
            inArray(applications.status, [...OPEN_STATUSES]),
            sql`(${applications.clientEmail} NOT LIKE 'intake.%@prontopratica.local')`,
          ),
        );

      const lowerClean = cleanSubject.toLowerCase();
      for (const app of openApps) {
        const clientNameLower = app.clientName.toLowerCase();
        const surname = clientSurnameShort(app.clientName).toLowerCase();
        if (
          lowerClean.includes(clientNameLower) ||
          (surname.length >= 3 && lowerClean.includes(surname))
        ) {
          return app;
        }
        if (
          app.coupleSubjectKey &&
          lowerClean.includes(app.coupleSubjectKey.toLowerCase())
        ) {
          return app;
        }
      }
    }
  }

  if (options.fromEmail && !(await isStaffMailboxEmail(options.fromEmail))) {
    const [byEmail] = await db
      .select()
      .from(applications)
      .where(
        and(
          eq(applications.clientEmail, options.fromEmail.toLowerCase().trim()),
          inArray(applications.status, [...OPEN_STATUSES]),
        ),
      )
      .limit(1);
    if (byEmail) {
      return byEmail;
    }
  }

  return null;
}

async function findOrCreateApplication(params: {
  fiscalCode?: string | null;
  email?: string;
  clientName: string;
  isTest?: boolean;
  brokerId?: string | null;
  studioId?: string | null;
}) {
  let studioId = params.studioId ?? null;
  if (!studioId && params.brokerId) {
    const [brokerRow] = await db
      .select({ studioId: users.studioId })
      .from(users)
      .where(eq(users.id, params.brokerId))
      .limit(1);
    studioId = brokerRow?.studioId ?? null;
  }
  const effectiveStudioId = studioId ?? DEFAULT_EUROANSA_STUDIO_ID;

  const rawEmail = params.email?.trim().toLowerCase() || null;
  const fiscalCode = params.fiscalCode?.trim().toUpperCase() || null;
  const staffSender = rawEmail ? await isStaffMailboxEmail(rawEmail) : false;
  // Mail del broker/ufficio non è l'email del cliente
  const clientEmail = staffSender ? null : rawEmail;

  // 1) Match primario: codice fiscale (stesso studio)
  if (fiscalCode) {
    const [byCf] = await db
      .select()
      .from(applications)
      .where(
        and(
          eq(applications.studioId, effectiveStudioId),
          eq(applications.clientFiscalCode, fiscalCode),
          inArray(applications.status, [
            ...OPEN_STATUSES,
            ...POST_SECRETARY_ACTIVE,
          ]),
        ),
      )
      .orderBy(desc(applications.updatedAt))
      .limit(1);
    if (byCf) return ensureBrokerOnApp(byCf, params.brokerId);

    // 1b) CF di un cointestatario su pratica COPPIA (stesso studio)
    const [byCoupleCf] = await db
      .select()
      .from(applications)
      .where(
        and(
          eq(applications.studioId, effectiveStudioId),
          eq(applications.isCouple, true),
          sql`${applications.applicantFiscalCodes} @> ARRAY[${fiscalCode}]::text[]`,
          inArray(applications.status, [
            ...OPEN_STATUSES,
            ...POST_SECRETARY_ACTIVE,
          ]),
        ),
      )
      .orderBy(desc(applications.updatedAt))
      .limit(1);
    if (byCoupleCf) return ensureBrokerOnApp(byCoupleCf, params.brokerId);
  }

  // 2) Fallback email solo se mittente = cliente (non staff) e non abbiamo CF
  if (clientEmail) {
    const [byEmailOpen] = await db
      .select()
      .from(applications)
      .where(
        and(
          eq(applications.studioId, effectiveStudioId),
          eq(applications.clientEmail, clientEmail),
          inArray(applications.status, [...OPEN_STATUSES]),
        ),
      )
      .orderBy(desc(applications.updatedAt))
      .limit(1);
    if (byEmailOpen) {
      let app = byEmailOpen;
      if (fiscalCode && !app.clientFiscalCode) {
        const [updated] = await db
          .update(applications)
          .set({ clientFiscalCode: fiscalCode, updatedAt: new Date() })
          .where(eq(applications.id, app.id))
          .returning();
        app = updated ?? app;
      }
      return ensureBrokerOnApp(app, params.brokerId);
    }

    const [byEmailAny] = await db
      .select()
      .from(applications)
      .where(
        and(
          eq(applications.studioId, effectiveStudioId),
          eq(applications.clientEmail, clientEmail),
          inArray(applications.status, [
            ...OPEN_STATUSES,
            ...POST_SECRETARY_ACTIVE,
          ]),
        ),
      )
      .orderBy(desc(applications.updatedAt))
      .limit(1);
    if (byEmailAny) {
      let app = byEmailAny;
      if (fiscalCode && !app.clientFiscalCode) {
        const [updated] = await db
          .update(applications)
          .set({ clientFiscalCode: fiscalCode, updatedAt: new Date() })
          .where(eq(applications.id, app.id))
          .returning();
        app = updated ?? app;
      }
      return ensureBrokerOnApp(app, params.brokerId);
    }
  }

  const placeholderEmail = fiscalCode
    ? `cf.${fiscalCode.toLowerCase()}@prontopratica.local`
    : clientEmail ?? "sconosciuto@email.local";

  const studioCfg = await getStudioConfigAndFolder(effectiveStudioId);
  const storageFolders = resolveStudioStorageFolders({
    config: studioCfg.config,
    isDefaultEuroansa: studioCfg.isDefaultEuroansa,
    clientName: params.clientName,
  });

  const [created] = await db
    .insert(applications)
    .values({
      clientName: params.clientName,
      clientEmail: placeholderEmail,
      clientFiscalCode: fiscalCode,
      status: "DOCUMENTI_INCOMPLETI",
      isTest: params.isTest ?? false,
      brokerId: params.brokerId ?? null,
      studioId: effectiveStudioId,
      storageFolders,
    })
    .returning();

  return created;
}

/** Crea/riusa pratica con parametri base. */
export async function ensureWaitingApplication(params: {
  email: string;
  clientNameHint?: string;
  isTest?: boolean;
  brokerId?: string | null;
  studioId?: string | null;
}) {
  return findOrCreateApplication({
    email: params.email,
    clientName: params.clientNameHint || params.email.split("@")[0] || "Cliente",
    isTest: params.isTest,
    brokerId: params.brokerId,
    studioId: params.studioId,
  });
}

/**
 * Se per errore esistono più pratiche con la stessa email nello stesso studio, le fonde:
 * tiene quella con più documenti (o la più aggiornata) e sposta i doc delle altre.
 */
export async function mergeDuplicateOpenApplicationsByEmail(
  email: string,
  studioId?: string,
) {
  const normalized = email.trim().toLowerCase();
  // Non fondere pratiche se la chiave è la mail di un broker
  if (await isStaffMailboxEmail(normalized)) return null;

  const whereConds = [
    eq(applications.clientEmail, normalized),
    inArray(applications.status, [...OPEN_STATUSES, ...POST_SECRETARY_ACTIVE]),
  ];
  if (studioId) {
    whereConds.push(eq(applications.studioId, studioId));
  }

  const candidates = await db
    .select()
    .from(applications)
    .where(and(...whereConds));

  if (candidates.length <= 1) return candidates[0] ?? null;

  const byStudio = new Map<string, typeof candidates>();
  for (const app of candidates) {
    const sid = app.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;
    const list = byStudio.get(sid) ?? [];
    list.push(app);
    byStudio.set(sid, list);
  }

  let lastKeep: (typeof candidates)[number] | null = null;

  for (const group of byStudio.values()) {
    if (group.length <= 1) {
      lastKeep = lastKeep ?? group[0] ?? null;
      continue;
    }

    const ranked = await Promise.all(
      group.map(async (app) => {
        const docs = await db
          .select({ id: documents.id })
          .from(documents)
          .where(eq(documents.applicationId, app.id));
        return { app, docCount: docs.length };
      }),
    );
    ranked.sort((a, b) => {
      if (b.docCount !== a.docCount) return b.docCount - a.docCount;
      return (
        new Date(b.app.updatedAt).getTime() - new Date(a.app.updatedAt).getTime()
      );
    });

    const keep = ranked[0].app;
    const dupes = ranked.slice(1).map((r) => r.app);

    for (const dupe of dupes) {
      await db
        .update(documents)
        .set({ applicationId: keep.id })
        .where(eq(documents.applicationId, dupe.id));

      const patch: Partial<typeof applications.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (!keep.clientFiscalCode && dupe.clientFiscalCode) {
        patch.clientFiscalCode = dupe.clientFiscalCode;
      }
      if (keep.clientName === "Cliente" && dupe.clientName !== "Cliente") {
        patch.clientName = dupe.clientName;
      }
      if (!keep.driveFolderId && dupe.driveFolderId) {
        patch.driveFolderId = dupe.driveFolderId;
        patch.driveFolderUrl = dupe.driveFolderUrl;
      }
      if (!keep.sentToSecretaryAt && dupe.sentToSecretaryAt) {
        patch.sentToSecretaryAt = dupe.sentToSecretaryAt;
        patch.status = dupe.status;
      }
      if (Object.keys(patch).length > 1) {
        await db
          .update(applications)
          .set(patch)
          .where(eq(applications.id, keep.id));
      }

      await db.delete(applications).where(eq(applications.id, dupe.id));
    }

    await dedupeApplicationDocuments(keep.id);
    lastKeep = keep;
  }

  return lastKeep;
}

/**
 * Fondi pratiche aperte con lo stesso CF all'interno dello stesso studio.
 * Tiene quella con più doc; preferisce email reale al placeholder.
 */
export async function mergeDuplicateOpenApplicationsByFiscalCode(
  fiscalCode: string,
  studioId?: string,
) {
  const cf = fiscalCode.trim().toUpperCase();
  if (!cf) return null;

  const whereConds = [
    eq(applications.clientFiscalCode, cf),
    inArray(applications.status, [...OPEN_STATUSES, ...POST_SECRETARY_ACTIVE]),
  ];
  if (studioId) {
    whereConds.push(eq(applications.studioId, studioId));
  }

  const candidates = await db
    .select()
    .from(applications)
    .where(and(...whereConds));

  if (candidates.length <= 1) return candidates[0] ?? null;

  const byStudio = new Map<string, typeof candidates>();
  for (const app of candidates) {
    const sid = app.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;
    const list = byStudio.get(sid) ?? [];
    list.push(app);
    byStudio.set(sid, list);
  }

  let lastKeep: (typeof candidates)[number] | null = null;

  for (const group of byStudio.values()) {
    if (group.length <= 1) {
      lastKeep = lastKeep ?? group[0] ?? null;
      continue;
    }

    const ranked = await Promise.all(
      group.map(async (app) => {
        const docs = await db
          .select({ id: documents.id })
          .from(documents)
          .where(eq(documents.applicationId, app.id));
        return { app, docCount: docs.length };
      }),
    );
    ranked.sort((a, b) => {
      if (b.docCount !== a.docCount) return b.docCount - a.docCount;
      const aReal = isPlaceholderClientEmail(a.app.clientEmail) ? 0 : 1;
      const bReal = isPlaceholderClientEmail(b.app.clientEmail) ? 0 : 1;
      if (bReal !== aReal) return bReal - aReal;
      return (
        new Date(b.app.updatedAt).getTime() - new Date(a.app.updatedAt).getTime()
      );
    });

    const keep = ranked[0]!.app;
    const dupes = ranked.slice(1).map((r) => r.app);

    for (const dupe of dupes) {
      await absorbApplicationInto(dupe.id, keep.id);
    }

    await dedupeApplicationDocuments(keep.id);
    const [fresh] = await db
      .select()
      .from(applications)
      .where(eq(applications.id, keep.id))
      .limit(1);
    lastKeep = fresh ?? keep;
  }

  return lastKeep;
}

/** Sposta tutti i doc da from → into (solo se nello stesso studio), elimina from. */
async function absorbApplicationInto(fromId: string, intoId: string) {
  if (fromId === intoId) return;

  const [from] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, fromId))
    .limit(1);
  const [into] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, intoId))
    .limit(1);
  if (!from || !into) return;
  if (
    (from.studioId ?? DEFAULT_EUROANSA_STUDIO_ID) !==
    (into.studioId ?? DEFAULT_EUROANSA_STUDIO_ID)
  ) {
    return;
  }

  await db
    .update(documents)
    .set({ applicationId: intoId })
    .where(eq(documents.applicationId, fromId));

  const patch: Partial<typeof applications.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (
    isPlaceholderClientEmail(into.clientEmail) &&
    !isPlaceholderClientEmail(from.clientEmail) &&
    !(await isStaffMailboxEmail(from.clientEmail))
  ) {
    patch.clientEmail = from.clientEmail;
  }
  if (!into.clientFiscalCode && from.clientFiscalCode) {
    patch.clientFiscalCode = from.clientFiscalCode;
  }
  if (from.isCouple || into.isCouple) {
    patch.isCouple = true;
    if (!into.coupleSubjectKey && from.coupleSubjectKey) {
      patch.coupleSubjectKey = from.coupleSubjectKey;
    }
    const codes = new Set([
      ...(into.applicantFiscalCodes ?? []),
      ...(from.applicantFiscalCodes ?? []),
      ...(into.clientFiscalCode ? [into.clientFiscalCode] : []),
      ...(from.clientFiscalCode ? [from.clientFiscalCode] : []),
    ].map((c) => c.trim().toUpperCase()).filter(Boolean));
    if (codes.size) patch.applicantFiscalCodes = [...codes];
  }
  if (
    (into.clientName === "Cliente" || into.clientName.startsWith("Intake ")) &&
    from.clientName !== "Cliente" &&
    !from.clientName.startsWith("Intake ")
  ) {
    patch.clientName = from.clientName;
  }
  if (!into.driveFolderId && from.driveFolderId) {
    patch.driveFolderId = from.driveFolderId;
    patch.driveFolderUrl = from.driveFolderUrl;
  }
  if (!into.brokerId && from.brokerId) {
    patch.brokerId = from.brokerId;
  }
  if (!into.sentToSecretaryAt && from.sentToSecretaryAt) {
    patch.sentToSecretaryAt = from.sentToSecretaryAt;
    patch.status = from.status;
  }
  if (Object.keys(patch).length > 1) {
    await db
      .update(applications)
      .set(patch)
      .where(eq(applications.id, intoId));
  }

  await db.delete(applications).where(eq(applications.id, fromId));
}

/** Fusiona tutti i doppioni per email e per CF per ciascuno studio (cleanup / cron). */
export async function mergeAllDuplicateApplications() {
  const rows = await db
    .select({
      studioId: applications.studioId,
      email: applications.clientEmail,
      fiscalCode: applications.clientFiscalCode,
    })
    .from(applications);

  const byStudioEmails = new Map<string, Set<string>>();
  const byStudioCfs = new Map<string, Set<string>>();
  for (const r of rows) {
    const sid = r.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;
    const em = r.email.trim().toLowerCase();
    if (em) {
      if (!byStudioEmails.has(sid)) byStudioEmails.set(sid, new Set());
      byStudioEmails.get(sid)!.add(em);
    }
    const cf = r.fiscalCode?.trim().toUpperCase();
    if (cf) {
      if (!byStudioCfs.has(sid)) byStudioCfs.set(sid, new Set());
      byStudioCfs.get(sid)!.add(cf);
    }
  }

  let mergedGroups = 0;
  let totalEmailsChecked = 0;
  let totalCfChecked = 0;

  for (const [sid, emailSet] of byStudioEmails.entries()) {
    totalEmailsChecked += emailSet.size;
    for (const email of emailSet) {
      const before = await db
        .select({ id: applications.id })
        .from(applications)
        .where(
          and(
            eq(applications.studioId, sid),
            eq(applications.clientEmail, email),
          ),
        );
      if (before.length > 1) {
        await mergeDuplicateOpenApplicationsByEmail(email, sid);
        mergedGroups += 1;
      }
    }
  }

  for (const [sid, cfSet] of byStudioCfs.entries()) {
    totalCfChecked += cfSet.size;
    for (const cf of cfSet) {
      const before = await db
        .select({ id: applications.id })
        .from(applications)
        .where(
          and(
            eq(applications.studioId, sid),
            eq(applications.clientFiscalCode, cf),
          ),
        );
      if (before.length > 1) {
        await mergeDuplicateOpenApplicationsByFiscalCode(cf, sid);
        mergedGroups += 1;
      }
    }
  }

  // Pratiche senza CF ma stesso nominativo di una con CF nello stesso studio
  const openApps = await db
    .select()
    .from(applications)
    .where(
      inArray(applications.status, [
        ...OPEN_STATUSES,
        ...POST_SECRETARY_ACTIVE,
      ]),
    );
  const withCf = openApps.filter((a) => a.clientFiscalCode?.trim());
  const withoutCf = openApps.filter((a) => !a.clientFiscalCode?.trim());
  for (const orphan of withoutCf) {
    const nameKey = orphan.clientName.trim().toLowerCase();
    if (
      !nameKey ||
      nameKey === "cliente" ||
      nameKey.startsWith("intake ")
    ) {
      continue;
    }
    const orphanStudio = orphan.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;
    const match = withCf.find(
      (a) =>
        a.id !== orphan.id &&
        (a.studioId ?? DEFAULT_EUROANSA_STUDIO_ID) === orphanStudio &&
        a.clientName.trim().toLowerCase() === nameKey,
    );
    if (!match) continue;
    await absorbApplicationInto(orphan.id, match.id);
    mergedGroups += 1;
  }

  // Pratiche aperte senza alcun documento = spazzatura intake
  for (const app of openApps) {
    const [still] = await db
      .select({ id: applications.id })
      .from(applications)
      .where(eq(applications.id, app.id))
      .limit(1);
    if (!still) continue;
    const docs = await db
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.applicationId, app.id))
      .limit(1);
    if (docs.length === 0 && isPlaceholderClientEmail(app.clientEmail)) {
      await db.delete(applications).where(eq(applications.id, app.id));
      mergedGroups += 1;
    }
  }

  return {
    emailsChecked: totalEmailsChecked,
    cfChecked: totalCfChecked,
    mergedGroups,
  };
}

/**
 * Elimina solo file grezzi identici (stesso rawFileName).
 * NON cancella più due STATO_FAMIGLIA / CERTIFICATO_RESIDENZA diversi:
 * restano entrambi, Filippo sceglie.
 */
export async function dedupeApplicationDocuments(applicationId: string) {
  const docs = await db
    .select()
    .from(documents)
    .where(eq(documents.applicationId, applicationId))
    .orderBy(desc(documents.createdAt));

  const seenFingerprints = new Set<string>();
  const toDelete: string[] = [];

  for (const doc of docs) {
    const fingerprint = doc.fileHash?.trim()
      ? `hash:${doc.fileHash.trim()}`
      : `raw:${doc.rawFileName.trim().toLowerCase()}:${doc.fileSize ?? "na"}`;
    if (seenFingerprints.has(fingerprint)) {
      toDelete.push(doc.id);
      continue;
    }
    seenFingerprints.add(fingerprint);
  }

  if (toDelete.length > 0) {
    await db.delete(documents).where(inArray(documents.id, toDelete));
  }

  return toDelete.length;
}

/**
 * Assegna il file alla cartella logica corretta.
 * Nelle pratiche "Coppia", assegna anagrafica/reddito a Richiedente 1 o 2
 * verificando CF ed estratti anagrafici/nomi, e l'immobile a "Immobile / Pratica".
 */
export function resolveFolderForDocument(params: {
  documentType: DocumentType;
  clientName: string;
  isCouple?: boolean;
  clientFiscalCode?: string | null;
  coApplicantName?: string | null;
  coApplicantFiscalCode?: string | null;
  applicantFiscalCodes?: string[] | null;
  storageFolders?: string[] | null;
  extractedFiscalCode?: string | null;
  extractedFullName?: string | null;
  extractedFirstName?: string | null;
  extractedLastName?: string | null;
  bancaDocType?: string | null;
  euroansaDocType?: string | null;
  officeFolderName?: string | null;
}): string {
  const {
    documentType,
    clientName,
    isCouple,
    clientFiscalCode,
    coApplicantName,
    coApplicantFiscalCode,
    applicantFiscalCodes,
    storageFolders,
    extractedFiscalCode,
    extractedFullName,
    extractedFirstName,
    extractedLastName,
    bancaDocType,
    euroansaDocType,
    officeFolderName,
  } = params;

  if (bancaDocType) {
    return "BANCA";
  }
  if (euroansaDocType) {
    const existingOffice = (storageFolders || []).find((f) =>
      isEuroansaFolder(f, officeFolderName ?? undefined),
    );
    return existingOffice || officeFolderName?.trim() || "EUROANSA";
  }

  const folderKind = storageFolderKindForDocument(documentType);

  if (isCouple) {
    const { applicant1, applicant2 } = splitCoupleNames(clientName, coApplicantName);
    const { applicant1Folder, applicant2Folder, immobileFolder } =
      resolveApplicantFolders(storageFolders || [], clientName, coApplicantName);

    // 1. Immobile / Pratica
    if (folderKind === "IMMOBILE") {
      return immobileFolder;
    }

    // 2. Matching OCR per Codice Fiscale
    const extractedCf = extractedFiscalCode?.trim().toUpperCase();
    const cf1 =
      clientFiscalCode?.trim().toUpperCase() ||
      applicantFiscalCodes?.[0]?.trim().toUpperCase();
    const cf2 =
      coApplicantFiscalCode?.trim().toUpperCase() ||
      (applicantFiscalCodes?.[1] && applicantFiscalCodes?.[1] !== cf1
        ? applicantFiscalCodes[1].trim().toUpperCase()
        : undefined);

    if (extractedCf) {
      if (cf2 && extractedCf === cf2) return applicant2Folder;
      if (cf1 && extractedCf === cf1) return applicant1Folder;
    }

    // 3. Matching OCR per Nome / Cognome
    const extractedNames = [
      extractedFullName,
      extractedFirstName,
      extractedLastName,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    if (extractedNames) {
      if (applicant2) {
        const parts2 = applicant2
          .toLowerCase()
          .split(/\s+/)
          .filter((p) => p.length > 2);
        if (parts2.some((part) => extractedNames.includes(part))) {
          return applicant2Folder;
        }
      }
      if (applicant1) {
        const parts1 = applicant1
          .toLowerCase()
          .split(/\s+/)
          .filter((p) => p.length > 2);
        if (parts1.some((part) => extractedNames.includes(part))) {
          return applicant1Folder;
        }
      }
    }

    return applicant1Folder;
  }

  return storageSubfolderLabel(folderKind, clientName);
}

export async function processIncomingFiles(
  files: IncomingFile[],
  options?: {
    applicationId?: string;
    isTest?: boolean;
    /** Titolare pratica (casella da cui è arrivata la mail). */
    brokerId?: string | null;
    /** Cartella di destinazione forzata (es. BANCA o EUROANSA da upload diretto) */
    subfolder?: string;
  },
) {
  if (files.length === 0) {
    return { processed: 0, applicationIds: [] as string[], errors: [] as string[] };
  }

  // Se applicationId noto: salta file già presenti (niente Gemini inutile)
  let knownRaw = new Set<string>();
  let knownTypes = new Set<string>();
  let typeCounts = new Map<string, number>();
  if (options?.applicationId) {
    await dedupeApplicationDocuments(options.applicationId);
    const existing = await db
      .select({
        rawFileName: documents.rawFileName,
        documentType: documents.documentType,
      })
      .from(documents)
      .where(eq(documents.applicationId, options.applicationId));
    knownRaw = new Set(existing.map((d) => d.rawFileName.trim().toLowerCase()));
    knownTypes = new Set(
      existing
        .filter((d) => d.documentType !== "SCONOSCIUTO")
        .map((d) => d.documentType),
    );
    typeCounts = new Map<string, number>();
    for (const d of existing) {
      if (d.documentType === "SCONOSCIUTO") continue;
      typeCounts.set(
        d.documentType,
        (typeCounts.get(d.documentType) ?? 0) + 1,
      );
    }
  }

  const errors: string[] = [];
  const applicationIds = new Set<string>();
  let processed = 0;

  function trackType(type: DocumentType) {
    if (type === "SCONOSCIUTO") return;
    knownTypes.add(type);
    typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);
  }

  for (const file of files) {
    const rawKey = file.originalFileName.trim().toLowerCase();
    const hash = computeFileHash(file.buffer);
    const size = file.buffer.length;

    if (options?.applicationId) {
      const isDup = await isDuplicateUpload({
        applicationId: options.applicationId,
        originalFileName: file.originalFileName,
        fileSize: size,
        fileHash: hash,
      });
      if (isDup || knownRaw.has(rawKey)) {
        errors.push(
          `${file.originalFileName}: file già presente o identico caricato in precedenza`,
        );
        continue;
      }
    } else if (knownRaw.has(rawKey)) {
      errors.push(
        `${file.originalFileName}: già in pratica con lo stesso nome — rinomina e riprova`,
      );
      continue;
    }
    knownRaw.add(rawKey);

    let analysis;
    try {
      analysis = await analyzeDocument({
        buffer: file.buffer,
        mimeType: file.mimeType,
        originalFileName: file.originalFileName,
      });
    } catch (reason) {
      const msg =
        reason instanceof Error ? reason.message : String(reason);
      console.error("analyze failed", file.originalFileName, msg);
      if (!options?.applicationId) {
        errors.push(`${file.originalFileName}: ${msg}`);
        continue;
      }
      analysis = {
        documentType: "SCONOSCIUTO" as const,
        isValid: false,
        extractedData: {},
        validationIssues: [
          "Riconoscimento automatico non riuscito: classifica manualmente il documento dall'elenco.",
        ],
        standardizedFileName:
          file.originalFileName.replace(/[\\/]+/g, "_").trim() || "documento.pdf",
      };
    }

    // Remap buste negli slot; tipi già presenti restano (Filippo confronta)
    if (options?.applicationId) {
      const wasDup =
        analysis.documentType !== "SCONOSCIUTO" &&
        knownTypes.has(analysis.documentType) &&
        !PAYSLIP_SLOTS.includes(analysis.documentType);
      const resolved = resolveDocumentType(
        analysis.documentType,
        knownTypes,
      );
      analysis = withResolvedType(
        analysis,
        resolved,
        file.originalFileName,
      );
      if (wasDup) {
        analysis = {
          ...analysis,
          validationIssues: [
            ...analysis.validationIssues,
            `Stesso tipo già in pratica: confronta date e tieni il più recente/completo, oppure elimina la copia.`,
          ],
        };
      }
    }

    const clientName =
      [analysis.extractedData.firstName, analysis.extractedData.lastName]
        .filter(Boolean)
        .join(" ") ||
      file.clientNameHint ||
      "Cliente";

    let app;
    if (options?.applicationId) {
      const [existing] = await db
        .select()
        .from(applications)
        .where(eq(applications.id, options.applicationId))
        .limit(1);
      app = existing;
    }

    if (!app) {
      if (file.clientEmail) {
        await mergeDuplicateOpenApplicationsByEmail(file.clientEmail);
      }

      // Match per CF dal documento; la mail mittente conta solo se non è di uno staff.
      // Autoinvio da casella OAuth = pratica normale (niente isTest automatico).
      app = await findOrCreateApplication({
        fiscalCode: analysis.extractedData.fiscalCode,
        email: file.clientEmail,
        clientName,
        isTest: options?.isTest === true,
        brokerId: options?.brokerId,
      });

      // Dopo aver trovato la pratica, ricarica i già presenti
      await dedupeApplicationDocuments(app.id);
      const existing = await db
        .select({
          rawFileName: documents.rawFileName,
          documentType: documents.documentType,
        })
        .from(documents)
        .where(eq(documents.applicationId, app.id));
      knownRaw = new Set(
        existing.map((d) => d.rawFileName.trim().toLowerCase()),
      );
      knownTypes = new Set(
        existing
          .filter((d) => d.documentType !== "SCONOSCIUTO")
          .map((d) => d.documentType),
      );
      typeCounts = new Map<string, number>();
      for (const d of existing) {
        if (d.documentType === "SCONOSCIUTO") continue;
        typeCounts.set(
          d.documentType,
          (typeCounts.get(d.documentType) ?? 0) + 1,
        );
      }

      if (knownRaw.has(rawKey)) {
        applicationIds.add(app.id);
        continue;
      }

      const wasDup =
        analysis.documentType !== "SCONOSCIUTO" &&
        knownTypes.has(analysis.documentType) &&
        !PAYSLIP_SLOTS.includes(analysis.documentType);
      const resolved = resolveDocumentType(
        analysis.documentType,
        knownTypes,
      );
      analysis = withResolvedType(
        analysis,
        resolved,
        file.originalFileName,
      );
      if (wasDup) {
        analysis = {
          ...analysis,
          validationIssues: [
            ...analysis.validationIssues,
            `Stesso tipo già in pratica: confronta date e tieni il più recente/completo, oppure elimina la copia.`,
          ],
        };
      }
    }

    const updates: Partial<typeof applications.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (!app.clientFiscalCode && analysis.extractedData.fiscalCode) {
      updates.clientFiscalCode = analysis.extractedData.fiscalCode.toUpperCase();
    }
    if (app.clientName === "Cliente" && clientName !== "Cliente") {
      updates.clientName = clientName;
    }
    if (Object.keys(updates).length > 1) {
      await db
        .update(applications)
        .set(updates)
        .where(eq(applications.id, app.id));
      app = { ...app, ...updates } as typeof app;
    }

    const folderPrefix = practiceStoragePrefix(app.id);
    const folderUrl: string = `${getAppBaseUrl()}/dashboard/applications/${app.id}#files`;
    if (!app.driveFolderId) {
      await db
        .update(applications)
        .set({
          driveFolderId: folderPrefix,
          driveFolderUrl: folderUrl,
          updatedAt: new Date(),
        })
        .where(eq(applications.id, app.id));
      app = {
        ...app,
        driveFolderId: folderPrefix,
        driveFolderUrl: folderUrl,
      } as typeof app;
    }

    const studioInfo = await getStudioConfigAndFolder(
      (app as { studioId?: string | null }).studioId ?? DEFAULT_EUROANSA_STUDIO_ID,
    );
    const officeFolderName = studioInfo.officeFolderName;
    const subfolder =
      options?.subfolder?.trim() ||
      resolveFolderForDocument({
        officeFolderName,
        documentType: analysis.documentType,
        clientName: app.clientName,
        isCouple: app.isCouple,
        clientFiscalCode: app.clientFiscalCode,
        coApplicantName: (app as { coApplicantName?: string | null }).coApplicantName,
        coApplicantFiscalCode: (app as { coApplicantFiscalCode?: string | null })
          .coApplicantFiscalCode,
        applicantFiscalCodes: app.applicantFiscalCodes,
        storageFolders: app.storageFolders,
        extractedFiscalCode: analysis.extractedData?.fiscalCode,
        extractedFullName:
          [analysis.extractedData?.firstName, analysis.extractedData?.lastName]
            .filter(Boolean)
            .join(" ") || undefined,
        extractedFirstName: analysis.extractedData?.firstName,
        extractedLastName: analysis.extractedData?.lastName,
        bancaDocType: analysis.extractedData?.bancaDocType,
        euroansaDocType: analysis.extractedData?.euroansaDocType,
      });

    const isBanca = isBancaFolder(subfolder);
    const isEuro = isEuroansaFolder(subfolder, officeFolderName);

    const lockedSurname = getTargetApplicantSurname(app, subfolder);
    if (analysis.extractedData) {
      analysis.standardizedFileName = buildStandardizedFileName(
        analysis.documentType,
        analysis.extractedData,
        file.originalFileName,
        lockedSurname,
        subfolder,
        {
          isDefaultEuroansa: studioInfo.isDefaultEuroansa,
          officeFolderName,
        },
      );
    }

    const uniqueStandardizedName = await resolveUniqueFileName(
      app.id,
      analysis.standardizedFileName,
    );
    analysis = {
      ...analysis,
      standardizedFileName: uniqueStandardizedName,
    };

    let storageKey: string | null = null;
    try {
      const uploaded = await uploadPracticeFile({
        applicationId: app.id,
        subfolder,
        fileName: analysis.standardizedFileName,
        mimeType: file.mimeType,
        buffer: file.buffer,
      });
      storageKey = uploaded.pathname;
      if (file.incomingStorageKey) {
        try {
          await deleteBlobByPathname(file.incomingStorageKey);
        } catch (delErr) {
          console.error("cleanup incoming R2 key", delErr);
        }
      }
    } catch (err) {
      console.error("R2 upload failed", err);
      errors.push(
        `${file.originalFileName}: caricamento archivio fallito — ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }

    let docType = analysis.documentType;
    let docCustomLabel: string | null = null;
    let docIsValid = analysis.isValid;

    if (isBanca) {
      docType = "SCONOSCIUTO";
      docIsValid = true;
      const bType = analysis.extractedData?.bancaDocType;
      if (bType) {
        docCustomLabel = BANCA_DOCUMENT_LABELS[bType] ?? bType.replace(/_/g, " ");
      } else {
        const cleanName = sanitizeNamePart(file.originalFileName.replace(/\.[^/.]+$/, ""));
        docCustomLabel = cleanName && cleanName !== "NA" ? cleanName : "Documento Banca";
      }
    } else if (isEuro) {
      docType = "SCONOSCIUTO";
      docIsValid = true;
      const eType = analysis.extractedData?.euroansaDocType;
      if (eType) {
        docCustomLabel = EUROANSA_DOCUMENT_LABELS[eType] ?? eType.replace(/_/g, " ");
      } else {
        const cleanName = sanitizeNamePart(file.originalFileName.replace(/\.[^/.]+$/, ""));
        const defaultOfficeDocLabel = studioInfo.isDefaultEuroansa
          ? "Modulo Euroansa"
          : "Modulo Studio";
        docCustomLabel =
          cleanName && cleanName !== "NA" ? cleanName : defaultOfficeDocLabel;
      }
    }

    const [inserted] = await db
      .insert(documents)
      .values({
        applicationId: app.id,
        rawFileName: file.originalFileName,
        renamedFileName: analysis.standardizedFileName,
        documentType: docType,
        customLabel: docCustomLabel,
        driveFileId: storageKey,
        driveFileUrl: null,
        storageSubfolder: subfolder,
        isValid: docIsValid,
        analysisStatus: "done",
        fileHash: hash,
        fileSize: size,
        extractedData: analysis.extractedData,
        validationIssues: isBanca || isEuro ? [] : analysis.validationIssues,
      })
      .returning({ id: documents.id });

    if (inserted && storageKey) {
      await db
        .update(documents)
        .set({ driveFileUrl: `/api/files/${inserted.id}` })
        .where(eq(documents.id, inserted.id));
    }

    knownRaw.add(rawKey);
    if (!isBanca && !isEuro) {
      trackType(analysis.documentType);
    }
    processed += 1;
    applicationIds.add(app.id);
  }

  for (const applicationId of applicationIds) {
    await refreshApplicationState(applicationId);
  }

  return {
    processed,
    applicationIds: [...applicationIds],
    errors,
  };
}

/** Dopo PUT diretto su R2: scarica, Gemini, salva path finale. */
export async function processDirectUploads(
  items: Array<{
    storageKey: string;
    mimeType: string;
    originalFileName: string;
  }>,
  options: {
    applicationId: string;
    brokerId?: string;
    subfolder?: string;
  },
) {
  const incoming: IncomingFile[] = [];
  const loadErrors: string[] = [];

  const loaded = await Promise.all(
    items.map(async (item) => {
      try {
        const { buffer } = await downloadBlob(item.storageKey);
        return {
          ok: true as const,
          file: {
            buffer,
            mimeType: item.mimeType,
            originalFileName: item.originalFileName,
            incomingStorageKey: item.storageKey,
          } satisfies IncomingFile,
        };
      } catch (err) {
        return {
          ok: false as const,
          error: `${item.originalFileName}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        };
      }
    }),
  );

  for (const row of loaded) {
    if (row.ok) incoming.push(row.file);
    else loadErrors.push(row.error);
  }

  const result = await processIncomingFiles(incoming, {
    applicationId: options.applicationId,
    brokerId: options.brokerId,
    subfolder: options.subfolder,
  });

  return {
    ...result,
    errors: [...loadErrors, ...result.errors],
  };
}

/**
 * Normalizza e assegna in modo sequenziale e cronologico gli slot multi-slot
 * (es. BUSTA_PAGA_1, BUSTA_PAGA_2, BUSTA_PAGA_3) separatamente per ogni cartella/richiedente.
 * In pratiche Coppia, permette sia a Richiedente 1 che a Richiedente 2 di avere
 * i propri slot 1/3, 2/3, 3/3, rimuovendo falsi avvisi di duplicato o copia vecchia.
 */
export async function normalizePracticeSlots(applicationId: string) {
  const allDocs = await db
    .select()
    .from(documents)
    .where(eq(documents.applicationId, applicationId));

  if (!allDocs.length) return;

  const byFolder = new Map<string, typeof allDocs>();
  for (const doc of allDocs) {
    const folder = (doc.storageSubfolder || "DEFAULT").trim().toUpperCase();
    const list = byFolder.get(folder) ?? [];
    list.push(doc);
    byFolder.set(folder, list);
  }

  for (const [, folderDocs] of byFolder) {
    // 1. Payslips: ordina per recency score decrescente (più recente = slot 1/3)
    const payslips = folderDocs.filter(
      (d) =>
        PAYSLIP_SLOTS.includes(d.documentType) ||
        /busta.?paga|cedolino|(^|[_\s-])bp([_\s-]|$)/i.test(
          d.renamedFileName || d.rawFileName || "",
        ),
    );

    if (payslips.length >= 2) {
      const sorted = [...payslips].sort(
        (a, b) => documentRecencyScore(b) - documentRecencyScore(a),
      );

      for (let i = 0; i < sorted.length; i++) {
        const doc = sorted[i];
        const targetSlot =
          i < PAYSLIP_SLOTS.length
            ? PAYSLIP_SLOTS[i]
            : PAYSLIP_SLOTS[PAYSLIP_SLOTS.length - 1];

        const cleanIssues = (doc.validationIssues ?? []).filter(
          (issue) =>
            !/stesso tipo già in pratica|confronta date e tieni il più recente/i.test(
              issue,
            ),
        );

        const updates: Partial<typeof documents.$inferInsert> = {};
        if (doc.documentType !== targetSlot) {
          updates.documentType = targetSlot;
        }
        if (cleanIssues.length !== (doc.validationIssues ?? []).length) {
          updates.validationIssues = cleanIssues;
        }

        if (Object.keys(updates).length > 0) {
          await db
            .update(documents)
            .set(updates)
            .where(eq(documents.id, doc.id));
        }
      }
    }

    // 2. Modello Unico
    const unici = folderDocs.filter(
      (d) =>
        d.documentType === "MODELLO_UNICO" ||
        d.documentType === "MODELLO_UNICO_1" ||
        d.documentType === "MODELLO_UNICO_2",
    );
    if (unici.length >= 2) {
      const sorted = [...unici].sort(
        (a, b) => documentRecencyScore(b) - documentRecencyScore(a),
      );
      const unicoSlots: DocumentType[] = ["MODELLO_UNICO_1", "MODELLO_UNICO_2"];
      for (let i = 0; i < sorted.length; i++) {
        const doc = sorted[i];
        const targetSlot =
          i < unicoSlots.length
            ? unicoSlots[i]
            : unicoSlots[unicoSlots.length - 1];
        if (doc.documentType !== targetSlot) {
          await db
            .update(documents)
            .set({ documentType: targetSlot })
            .where(eq(documents.id, doc.id));
        }
      }
    }
  }
}

/** Assicura le cartelle iniziali senza mai sovrascrivere o unificare le allocazioni dei documenti */
export async function normalizePracticeDocFolders(applicationId: string) {
  const [app] = await db
    .select({
      id: applications.id,
      studioId: applications.studioId,
      clientName: applications.clientName,
      isCouple: applications.isCouple,
      coApplicantName: applications.coApplicantName,
      storageFolders: applications.storageFolders,
    })
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);
  if (!app) return;

  // Coppia: non toccare mai i file o le cartelle separate di Richiedente 1 e 2
  if (app.isCouple) {
    if (!app.storageFolders || app.storageFolders.length === 0) {
      const studioCfg = await getStudioConfigAndFolder(
        app.studioId ?? DEFAULT_EUROANSA_STUDIO_ID,
      );
      const folders = resolveStudioStorageFolders({
        config: studioCfg.config,
        isDefaultEuroansa: studioCfg.isDefaultEuroansa,
        clientName: app.clientName,
        isCouple: true,
        coApplicantName: app.coApplicantName,
      });
      await db
        .update(applications)
        .set({ storageFolders: folders, updatedAt: new Date() })
        .where(eq(applications.id, applicationId));
    }
    await normalizePracticeSlots(applicationId);
    return;
  }

  // Singola: assegna il fallback canonicalDoc SOLO ai documenti senza cartella
  const canonicalDoc = storageSubfolderLabel("DOC", app.clientName);
  await db
    .update(documents)
    .set({ storageSubfolder: canonicalDoc })
    .where(
      and(
        eq(documents.applicationId, applicationId),
        or(isNull(documents.storageSubfolder), eq(documents.storageSubfolder, "")),
      ),
    );

  if (!app.storageFolders || app.storageFolders.length === 0) {
    const studioCfg = await getStudioConfigAndFolder(
      app.studioId ?? DEFAULT_EUROANSA_STUDIO_ID,
    );
    const folders = resolveStudioStorageFolders({
      config: studioCfg.config,
      isDefaultEuroansa: studioCfg.isDefaultEuroansa,
      clientName: app.clientName,
    });
    await db
      .update(applications)
      .set({ storageFolders: folders, updatedAt: new Date() })
      .where(eq(applications.id, applicationId));
  }

  await normalizePracticeSlots(applicationId);
}

export async function refreshApplicationState(applicationId: string) {
  await normalizePracticeDocFolders(applicationId);
  await dedupeApplicationDocuments(applicationId);

  const [app] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);
  if (!app) return;

  const docs = await db
    .select()
    .from(documents)
    .where(eq(documents.applicationId, applicationId));

  const employmentType = inferEmploymentType(docs);
  const coherenceIssues = checkAnagraphicCoherence(docs, {
    isCouple: app.isCouple,
  });
  const isManuallyLocked = Boolean(app.preScoringData?.isManuallyLocked);

  const studioId = app.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;
  const [studioCfg, dbStudioBanks] = await Promise.all([
    getStudioConfigAndFolder(studioId),
    db
      .select()
      .from(bankPolicies)
      .where(eq(bankPolicies.studioId, studioId))
      .orderBy(asc(bankPolicies.sortOrder), asc(bankPolicies.bankName)),
  ]);

  const cf1 = app.clientFiscalCode?.trim().toUpperCase();
  const cf2 =
    app.coApplicantFiscalCode?.trim().toUpperCase() ||
    (app.applicantFiscalCodes?.[1] &&
    app.applicantFiscalCodes[1].trim().toUpperCase() !== cf1
      ? app.applicantFiscalCodes[1].trim().toUpperCase()
      : undefined);

  const preScoring = computePreScoring(docs, {
    isCouple: app.isCouple,
    clientName: app.clientName,
    coApplicantName: app.coApplicantName,
    clientFiscalCode: cf1,
    coApplicantFiscalCode: cf2,
    employmentType,
    bankName: app.bankName,
    loanAmount: app.loanAmount,
    propertyAmount: app.propertyAmount,
    ltvPercent: app.ltvPercent,
    studioBanks:
      dbStudioBanks.length > 0
        ? dbStudioBanks
        : getBankPolicySeedsForStudio(studioId),
  });
  if (app.preScoringData?.master_dossier) {
    preScoring.master_dossier = app.preScoringData.master_dossier;
  }
  if (isManuallyLocked) {
    preScoring.isManuallyLocked = true;
  }
  if (coherenceIssues.length) {
    preScoring.notes = [...(preScoring.notes ?? []), ...coherenceIssues];
  }
  if (app.isCouple) {
    const coupleNotes = coupleCoherenceNotes(docs);
    if (coupleNotes.length) {
      preScoring.notes = [...(preScoring.notes ?? []), ...coupleNotes];
    }
  }

  const coupleOpts = {
    isCouple: app.isCouple,
    clientName: app.clientName,
    coApplicantName: app.coApplicantName,
    clientFiscalCode: cf1,
    coApplicantFiscalCode: cf2,
    folders: app.storageFolders ?? [],
    officeFolderName: studioCfg.officeFolderName,
  };

  let nextStatus: ApplicationStatus | null = isManuallyLocked
    ? app.status
    : deriveApplicationStatus(
        app.requiredDocumentTypes,
        docs,
        app.status,
        coupleOpts,
      );

  if (!isManuallyLocked && coherenceIssues.length && nextStatus === "COMPLETA_DA_INOLTRARE") {
    nextStatus = "DOCUMENTI_INCOMPLETI";
  }

  // Tipi presenti → checklist, ma solo anagrafica + categoria lavorativa inferita + ulteriore
  // (CU/estratto non “accendono” anche pensionato/autonomo)
  const incomePreset = new Set(
    CHECKLIST_PRESETS[employmentType] ?? CHECKLIST_PRESETS.DIPENDENTE_INDETERMINATO,
  );
  const anagraficaTypes = new Set(
    SHEET_SECTIONS.find((s) => s.title === "DOCUMENTAZIONE ANAGRAFICA")?.items.flatMap(
      (i) => i.types,
    ) ?? [],
  );
  const ulterioreTypes = new Set(
    SHEET_SECTIONS.find((s) => s.title === "ULTERIORE DOCUMENTAZIONE")?.items.flatMap(
      (i) => i.types,
    ) ?? [],
  );
  const allowedAuto = new Set<DocumentType>([
    ...incomePreset,
    ...anagraficaTypes,
    ...ulterioreTypes,
  ]);

  const requiredSet = new Set(app.requiredDocumentTypes ?? []);
  let requiredChanged = false;
  for (const d of docs) {
    const candidates: DocumentType[] = [];
    if (d.documentType && d.documentType !== "SCONOSCIUTO") {
      candidates.push(d.documentType);
    }
    for (const t of d.extractedData?.alsoCovers ?? []) {
      if (t && t !== "SCONOSCIUTO") candidates.push(t);
    }
    for (const t of candidates) {
      if (!allowedAuto.has(t)) continue;
      for (const slot of expandMultiSlotTypes([t])) {
        if (!allowedAuto.has(slot)) continue;
        if (!requiredSet.has(slot)) {
          requiredSet.add(slot);
          requiredChanged = true;
        }
      }
    }
  }
  const requiredDocumentTypes = [...requiredSet] as DocumentType[];

  if (requiredChanged && !isManuallyLocked) {
    nextStatus = deriveApplicationStatus(
      requiredDocumentTypes,
      docs,
      app.status,
      coupleOpts,
    );
    if (coherenceIssues.length && nextStatus === "COMPLETA_DA_INOLTRARE") {
      nextStatus = "DOCUMENTI_INCOMPLETI";
    }
  }

  const statusUnchanged = isManuallyLocked || !nextStatus || nextStatus === app.status;
  const scoringUnchanged =
    JSON.stringify(app.preScoringData ?? null) === JSON.stringify(preScoring);
  const employmentUnchanged = app.employmentType === employmentType;

  if (
    !statusUnchanged ||
    !scoringUnchanged ||
    !employmentUnchanged ||
    requiredChanged
  ) {
    await db
      .update(applications)
      .set({
        employmentType,
        preScoringData: preScoring,
        ...(!isManuallyLocked && nextStatus ? { status: nextStatus } : {}),
        ...(requiredChanged ? { requiredDocumentTypes } : {}),
        updatedAt: new Date(),
      })
      .where(eq(applications.id, applicationId));
  }

  const checklist = app.isCouple
    ? evaluateCoupleChecklist({
        requiredTypes: requiredDocumentTypes,
        docs,
        clientName: app.clientName,
        coApplicantName: app.coApplicantName,
        clientFiscalCode: cf1,
        coApplicantFiscalCode: cf2,
        folders: app.storageFolders ?? [],
        officeFolderName: studioCfg.officeFolderName,
      }).overall
    : evaluateChecklist(
        requiredDocumentTypes,
        docs,
        studioCfg.officeFolderName,
      );
  const hasRelazione = Boolean(app.relazioneStorageKey);
  if (checklist.isComplete && !coherenceIssues.length && hasRelazione) {
    const settings = await getStudioSettings(studioId);

    const autoSend = settings?.autoSendToSecretary ?? true;
    const alreadySent = Boolean(app.sentToSecretaryAt);

    if (autoSend && !alreadySent) {
      const connectedGoogle = await listConnectedGoogleUsers(studioId);
      if (connectedGoogle.length > 0) {
        try {
          await sendApplicationToSecretary(applicationId, {
            actorName: "Sistema (auto)",
            regenerateToken: true,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.error("auto send secretary failed", err);
          await setApplicationPipelineError(
            applicationId,
            `Invio automatico segreteria fallito: ${msg}`,
          );
          void notifySecretarySendFailed({
            applicationId,
            errorMessage: msg,
          }).catch((e) => console.error("notify send fail mail", e));
        }
      }
    }
  }
}

function mimeFromFileName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  return "application/octet-stream";
}

function isIntakeStagingEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  return e.startsWith("intake.") && e.endsWith("@prontopratica.local");
}

async function findOpenCoupleBySubjectKey(
  key: string,
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
) {
  const [found] = await db
    .select()
    .from(applications)
    .where(
      and(
        eq(applications.studioId, studioId),
        eq(applications.isCouple, true),
        eq(applications.coupleSubjectKey, key),
        inArray(applications.status, [
          ...OPEN_STATUSES,
          ...POST_SECRETARY_ACTIVE,
        ]),
      ),
    )
    .orderBy(desc(applications.updatedAt))
    .limit(1);
  return found ?? null;
}

async function addApplicantFiscalCode(
  applicationId: string,
  fiscalCode: string,
) {
  const cf = fiscalCode.trim().toUpperCase();
  if (!cf || cf.length < 11) return;
  const [row] = await db
    .select({
      clientFiscalCode: applications.clientFiscalCode,
      applicantFiscalCodes: applications.applicantFiscalCodes,
    })
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);
  if (!row) return;
  const codes = new Set(
    (row.applicantFiscalCodes ?? []).map((c) => c.trim().toUpperCase()),
  );
  codes.add(cf);
  await db
    .update(applications)
    .set({
      applicantFiscalCodes: [...codes],
      clientFiscalCode: row.clientFiscalCode ?? cf,
      updatedAt: new Date(),
    })
    .where(eq(applications.id, applicationId));
}

/** Pratica temporanea per mail staff (match solo dopo OCR/CF). */
async function ensureStagingApplication(params: {
  messageId: string;
  threadId?: string;
  clientNameHint?: string;
  isTest?: boolean;
  brokerId?: string | null;
  studioId?: string | null;
  isCouple?: boolean;
  coupleSubjectKey?: string | null;
}) {
  let resolvedStudioId = params.studioId ?? null;
  if (!resolvedStudioId && params.brokerId) {
    const [brokerRow] = await db
      .select({ studioId: users.studioId })
      .from(users)
      .where(eq(users.id, params.brokerId))
      .limit(1);
    resolvedStudioId = brokerRow?.studioId ?? null;
  }
  const effectiveStudioId = resolvedStudioId ?? DEFAULT_EUROANSA_STUDIO_ID;

  // Mail successive stessa coppia → stessa pratica (niente staging nuovo)
  if (params.isCouple && params.coupleSubjectKey) {
    const existingCouple = await findOpenCoupleBySubjectKey(
      params.coupleSubjectKey,
      effectiveStudioId,
    );
    if (existingCouple) {
      return ensureBrokerOnApp(existingCouple, params.brokerId);
    }
  }

  const safeId = params.messageId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 24);
  const stagingEmail = `intake.${safeId || Date.now()}@prontopratica.local`;
  const [existing] = await db
    .select()
    .from(applications)
    .where(
      and(
        eq(applications.studioId, effectiveStudioId),
        eq(applications.clientEmail, stagingEmail),
      ),
    )
    .limit(1);
  if (existing) return ensureBrokerOnApp(existing, params.brokerId);

  const name =
    params.clientNameHint?.trim() ||
    (params.isCouple
      ? "Coppia"
      : `Intake ${safeId.slice(0, 8) || "mail"}`);

  const threadIds = [
    params.messageId,
    ...(params.threadId ? [params.threadId] : []),
  ].filter(Boolean);

  const studioCfg = await getStudioConfigAndFolder(effectiveStudioId);
  const storageFolders = resolveStudioStorageFolders({
    config: studioCfg.config,
    isDefaultEuroansa: studioCfg.isDefaultEuroansa,
    clientName: name,
    isCouple: Boolean(params.isCouple),
  });

  const [created] = await db
    .insert(applications)
    .values({
      clientName: name,
      clientEmail: stagingEmail,
      status: "DOCUMENTI_INCOMPLETI",
      isTest: params.isTest ?? false,
      isCouple: params.isCouple ?? false,
      coupleSubjectKey: params.coupleSubjectKey ?? null,
      brokerId: params.brokerId ?? null,
      studioId: effectiveStudioId,
      emailThreadIds: threadIds,
      storageFolders,
    })
    .returning();
  return created;
}

/**
 * Intake email senza Gemini: salva allegati su R2 + doc pending.
 * Così il cron risponde entro il timeout di cron-job.org (~30s).
 */
export async function ingestEmailAttachmentsWithoutAi(
  files: Array<{
    buffer: Buffer;
    mimeType: string;
    filename: string;
  }>,
  options: {
    fromEmail: string;
    messageId: string;
    threadId?: string;
    inReplyTo?: string;
    references?: string;
    subject?: string;
    clientNameHint?: string;
    isTest?: boolean;
    brokerId?: string | null;
  },
) {
  if (files.length === 0) {
    return {
      stored: 0,
      skipped: 0,
      applicationId: null as string | null,
      errors: [] as string[],
    };
  }

  // 1. Thread & Message ID Check First, then Subject Fallback
  let app = await findApplicationByThreadOrReply({
    threadId: options.threadId,
    inReplyTo: options.inReplyTo,
    references: options.references,
    subject: options.subject,
    fromEmail: options.fromEmail,
  });

  if (!app) {
    const subject = options.subject ?? "";
    const isCouple = isCoupleEmailSubject(subject);
    const coupleKey = coupleSubjectKey(subject);
    const coupleHint = coupleNameHintFromSubject(subject);

    app = await ensureStagingApplication({
      messageId: options.messageId,
      threadId: options.threadId,
      clientNameHint: coupleHint || options.clientNameHint,
      isTest: options.isTest,
      brokerId: options.brokerId,
      isCouple,
      coupleSubjectKey: coupleKey,
    });
  }

  // Registra gli identificativi thread sull'applicazione
  const threadIdsToRegister = [
    options.messageId,
    options.threadId ?? "",
    options.inReplyTo ?? "",
    ...(options.references ? options.references.split(/\s+/) : []),
  ].filter(Boolean);

  await registerThreadIdsToApplication(app.id, threadIdsToRegister);

  const existing = await db
    .select({
      rawFileName: documents.rawFileName,
      fileHash: documents.fileHash,
      fileSize: documents.fileSize,
    })
    .from(documents)
    .where(eq(documents.applicationId, app.id));
  const knownRaw = new Set(
    existing.map((d) => d.rawFileName.trim().toLowerCase()),
  );

  const folderPrefix = practiceStoragePrefix(app.id);
  const folderUrl = `${getAppBaseUrl()}/dashboard/applications/${app.id}#files`;
  if (!app.driveFolderId) {
    await db
      .update(applications)
      .set({
        driveFolderId: folderPrefix,
        driveFolderUrl: folderUrl,
        updatedAt: new Date(),
      })
      .where(eq(applications.id, app.id));
  }

  const subfolder = storageSubfolderLabel("DOC", app.clientName);
  const errors: string[] = [];
  let stored = 0;
  let skipped = 0;

  for (const file of files) {
    const rawKey = file.filename.trim().toLowerCase();
    const hash = computeFileHash(file.buffer);
    const size = file.buffer.length;

    const isDup = await isDuplicateUpload({
      applicationId: app.id,
      originalFileName: file.filename,
      fileSize: size,
      fileHash: hash,
    });

    if (isDup || knownRaw.has(rawKey)) {
      skipped += 1;
      continue;
    }

    let storageKey: string | null = null;
    try {
      const uploaded = await uploadPracticeFile({
        applicationId: app.id,
        subfolder,
        fileName: file.filename,
        mimeType: file.mimeType || mimeFromFileName(file.filename),
        buffer: file.buffer,
      });
      storageKey = uploaded.pathname;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${file.filename}: upload fallito — ${msg}`);
      console.error("intake R2 upload failed", file.filename, msg);
      continue;
    }

    const [inserted] = await db
      .insert(documents)
      .values({
        applicationId: app.id,
        rawFileName: file.filename,
        renamedFileName: file.filename,
        documentType: "SCONOSCIUTO",
        driveFileId: storageKey,
        driveFileUrl: null,
        storageSubfolder: subfolder,
        isValid: false,
        analysisStatus: "pending",
        fileHash: hash,
        fileSize: size,
        extractedData: null,
        validationIssues: [],
      })
      .returning({ id: documents.id });

    if (inserted && storageKey) {
      await db
        .update(documents)
        .set({ driveFileUrl: `/api/files/${inserted.id}` })
        .where(eq(documents.id, inserted.id));
    }

    knownRaw.add(rawKey);
    stored += 1;
  }

  if (stored > 0) {
    await db
      .update(applications)
      .set({ updatedAt: new Date() })
      .where(eq(applications.id, app.id));
    try {
      const { markOcrPending } = await import("@/lib/cron/neon-gate");
      await markOcrPending();
    } catch (flagErr) {
      console.error("markOcrPending", flagErr);
    }
  }

  return {
    stored,
    skipped,
    applicationId: app.id,
    errors,
  };
}

/**
 * Analizza fino a `limit` documenti in coda (pending).
 * Un file per volta: adatto al timeout 30s di cron-job.org.
 */
export async function processPendingDocumentAnalyses(limit = 2) {
  const staleBefore = new Date(Date.now() - 5 * 60 * 1000);
  await db
    .update(documents)
    .set({ analysisStatus: "pending", analysisClaimedAt: null })
    .where(
      and(
        eq(documents.analysisStatus, "processing"),
        lt(documents.analysisClaimedAt, staleBefore),
      ),
    );

  // Riprova i falliti (quota Gemini / timeout precedenti)
  await db
    .update(documents)
    .set({ analysisStatus: "pending", analysisClaimedAt: null })
    .where(eq(documents.analysisStatus, "failed"));

  const candidates = await db
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.analysisStatus, "pending"),
        eq(documents.filePurged, false),
      ),
    )
    .orderBy(asc(documents.createdAt))
    .limit(Math.max(1, limit));

  const results: Array<{
    documentId: string;
    ok: boolean;
    applicationId?: string;
    error?: string;
  }> = [];

  for (const row of candidates) {
    const claimed = await db
      .update(documents)
      .set({
        analysisStatus: "processing",
        analysisClaimedAt: new Date(),
      })
      .where(
        and(
          eq(documents.id, row.id),
          eq(documents.analysisStatus, "pending"),
        ),
      )
      .returning();

    if (claimed.length === 0) continue;
    const doc = claimed[0]!;

    try {
      if (!doc.driveFileId) {
        await db
          .update(documents)
          .set({
            analysisStatus: "failed",
            analysisClaimedAt: null,
            validationIssues: ["File senza storage key"],
          })
          .where(eq(documents.id, doc.id));
        results.push({
          documentId: doc.id,
          ok: false,
          error: "missing storage",
        });
        continue;
      }

      const { buffer } = await downloadBlob(doc.driveFileId);
      const mimeType = mimeFromFileName(doc.rawFileName);
      const analysis = await analyzeDocument({
        buffer,
        mimeType,
        originalFileName: doc.rawFileName,
      });

      const [currentApp] = await db
        .select()
        .from(applications)
        .where(eq(applications.id, doc.applicationId))
        .limit(1);
      if (!currentApp) {
        await db
          .update(documents)
          .set({
            analysisStatus: "failed",
            analysisClaimedAt: null,
            validationIssues: ["Pratica non trovata"],
          })
          .where(eq(documents.id, doc.id));
        results.push({
          documentId: doc.id,
          ok: false,
          error: "missing application",
        });
        continue;
      }

      const staging = isIntakeStagingEmail(currentApp.clientEmail);
      const personName =
        [analysis.extractedData.lastName, analysis.extractedData.firstName]
          .filter(Boolean)
          .join(" ") || currentApp.clientName;

      // Se NON è staging (es. pratica già cliente o trovata per thread/reply):
      // se l'allegato non ha CF (es. matrimonio, stato famiglia, atto...), NON creare un'altra pratica!
      let targetApp = currentApp;
      if (!currentApp.isCouple) {
        const effectiveStudioId =
          currentApp.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;
        if (staging) {
          targetApp = await findOrCreateApplication({
            fiscalCode: analysis.extractedData.fiscalCode,
            email: undefined,
            clientName: personName,
            isTest: currentApp.isTest,
            brokerId: currentApp.brokerId,
            studioId: effectiveStudioId,
          });
        } else if (analysis.extractedData.fiscalCode) {
          targetApp = await findOrCreateApplication({
            fiscalCode: analysis.extractedData.fiscalCode,
            email: currentApp.clientEmail,
            clientName: personName,
            isTest: currentApp.isTest,
            brokerId: currentApp.brokerId,
            studioId: effectiveStudioId,
          });
        }
      }

      // Se manca il cognome o è generico "DOC", eredita il cognome dalla pratica genitore
      const parentSurname = clientSurnameShort(targetApp.clientName);
      if (
        (!analysis.extractedData.lastName ||
          analysis.extractedData.lastName === "DOC" ||
          analysis.extractedData.lastName === "CLIENTE") &&
        parentSurname &&
        parentSurname !== "DOC" &&
        !parentSurname.startsWith("Intake")
      ) {
        analysis.extractedData.lastName = parentSurname;
        analysis.standardizedFileName = buildStandardizedFileName(
          analysis.documentType,
          analysis.extractedData,
          doc.rawFileName,
        );
      }

      await dedupeApplicationDocuments(targetApp.id);
      const siblings = await db
        .select({
          id: documents.id,
          rawFileName: documents.rawFileName,
          documentType: documents.documentType,
          storageSubfolder: documents.storageSubfolder,
        })
        .from(documents)
        .where(eq(documents.applicationId, targetApp.id));

      const officeFolderName = (
        await getStudioConfigAndFolder(
          (targetApp as { studioId?: string | null }).studioId ??
            DEFAULT_EUROANSA_STUDIO_ID,
        )
      ).officeFolderName;
      const docFolder = resolveFolderForDocument({
        officeFolderName,
        documentType: analysis.documentType,
        clientName: targetApp.clientName,
        isCouple: targetApp.isCouple,
        clientFiscalCode: targetApp.clientFiscalCode,
        coApplicantName: (targetApp as { coApplicantName?: string | null })
          .coApplicantName,
        coApplicantFiscalCode: (
          targetApp as { coApplicantFiscalCode?: string | null }
        ).coApplicantFiscalCode,
        applicantFiscalCodes: targetApp.applicantFiscalCodes,
        storageFolders: targetApp.storageFolders,
        extractedFiscalCode: analysis.extractedData?.fiscalCode,
        extractedFullName:
          [
            analysis.extractedData?.firstName,
            analysis.extractedData?.lastName,
          ]
            .filter(Boolean)
            .join(" ") || undefined,
        extractedFirstName: analysis.extractedData?.firstName,
        extractedLastName: analysis.extractedData?.lastName,
      });

      const docFolderNorm = (docFolder || "").trim().toUpperCase();
      const sameFolderSiblings = siblings.filter((d) => {
        if (d.id === doc.id || !d.documentType || d.documentType === "SCONOSCIUTO") return false;
        if (!targetApp.isCouple) return true;
        const sibNorm = (d.storageSubfolder || "").trim().toUpperCase();
        return !docFolderNorm || !sibNorm || sibNorm === docFolderNorm;
      });

      const knownTypes = new Set(sameFolderSiblings.map((d) => d.documentType));
      const typeCounts = new Map<string, number>();
      for (const d of sameFolderSiblings) {
        typeCounts.set(
          d.documentType,
          (typeCounts.get(d.documentType) ?? 0) + 1,
        );
      }

      const wasDup =
        analysis.documentType !== "SCONOSCIUTO" &&
        knownTypes.has(analysis.documentType) &&
        !PAYSLIP_SLOTS.includes(analysis.documentType);
      const resolved = resolveDocumentType(
        analysis.documentType,
        knownTypes,
      );
      const lockedSurname = getTargetApplicantSurname(targetApp, docFolder);
      let finalAnalysis = withResolvedType(
        analysis,
        resolved,
        doc.rawFileName,
        lockedSurname,
      );
      if (finalAnalysis.extractedData) {
        finalAnalysis.standardizedFileName = buildStandardizedFileName(
          finalAnalysis.documentType,
          finalAnalysis.extractedData,
          doc.rawFileName,
          lockedSurname,
          docFolder,
        );
      }
      if (wasDup) {
        finalAnalysis = {
          ...finalAnalysis,
          validationIssues: [
            ...finalAnalysis.validationIssues,
            `Stesso tipo già in pratica (${finalAnalysis.documentType}): entrambi restano visibili — confronta, tieni il più recente/completo o elimina la copia.`,
          ],
        };
      }

      // Anti-collision: auto-append _1.pdf, _2.pdf se esiste già un documento con lo stesso nome
      finalAnalysis.standardizedFileName = await resolveUniqueFileName(
        targetApp.id,
        finalAnalysis.standardizedFileName,
        doc.id,
      );

      const appUpdates: Partial<typeof applications.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (!targetApp.clientFiscalCode && finalAnalysis.extractedData.fiscalCode) {
        appUpdates.clientFiscalCode =
          finalAnalysis.extractedData.fiscalCode.toUpperCase();
      }
      if (targetApp.isCouple) {
        appUpdates.clientName = mergeCoupleClientName(
          targetApp.clientName,
          finalAnalysis.extractedData.lastName,
          finalAnalysis.extractedData.firstName,
        );
      } else if (
        (targetApp.clientName === "Cliente" ||
          targetApp.clientName.startsWith("Intake ") ||
          isIntakeStagingEmail(targetApp.clientEmail)) &&
        personName !== "Cliente"
      ) {
        appUpdates.clientName = personName;
      }
      if (Object.keys(appUpdates).length > 1) {
        await db
          .update(applications)
          .set(appUpdates)
          .where(eq(applications.id, targetApp.id));
      }
      if (
        targetApp.isCouple &&
        finalAnalysis.extractedData.fiscalCode?.trim()
      ) {
        await addApplicantFiscalCode(
          targetApp.id,
          finalAnalysis.extractedData.fiscalCode,
        );
      }

      const subfolder = resolveFolderForDocument({
        documentType: finalAnalysis.documentType,
        clientName: appUpdates.clientName ?? targetApp.clientName,
        isCouple: targetApp.isCouple,
        clientFiscalCode: targetApp.clientFiscalCode,
        coApplicantName: (targetApp as { coApplicantName?: string | null })
          .coApplicantName,
        coApplicantFiscalCode: (
          targetApp as { coApplicantFiscalCode?: string | null }
        ).coApplicantFiscalCode,
        applicantFiscalCodes: targetApp.applicantFiscalCodes,
        storageFolders: targetApp.storageFolders,
        extractedFiscalCode: finalAnalysis.extractedData?.fiscalCode,
        extractedFullName:
          [
            finalAnalysis.extractedData?.firstName,
            finalAnalysis.extractedData?.lastName,
          ]
            .filter(Boolean)
            .join(" ") || undefined,
        extractedFirstName: finalAnalysis.extractedData?.firstName,
        extractedLastName: finalAnalysis.extractedData?.lastName,
      });

      let storageKey = doc.driveFileId;
      try {
        const uploaded = await uploadPracticeFile({
          applicationId: targetApp.id,
          subfolder,
          fileName: finalAnalysis.standardizedFileName,
          mimeType,
          buffer,
        });
        if (doc.driveFileId && doc.driveFileId !== uploaded.pathname) {
          try {
            await deleteBlobByPathname(doc.driveFileId);
          } catch (delErr) {
            console.error("cleanup old intake key", delErr);
          }
        }
        storageKey = uploaded.pathname;
      } catch (err) {
        console.error("re-upload after OCR failed", err);
      }

      const docFileHash = doc.fileHash || computeFileHash(buffer);
      const docFileSize = doc.fileSize != null ? doc.fileSize : buffer.length;

      await db
        .update(documents)
        .set({
          applicationId: targetApp.id,
          renamedFileName: finalAnalysis.standardizedFileName,
          documentType: finalAnalysis.documentType,
          driveFileId: storageKey,
          driveFileUrl: `/api/files/${doc.id}`,
          storageSubfolder: subfolder,
          isValid: finalAnalysis.isValid,
          fileHash: docFileHash,
          fileSize: docFileSize,
          analysisStatus: "done" satisfies DocumentAnalysisStatus,
          analysisClaimedAt: null,
          extractedData: finalAnalysis.extractedData,
          validationIssues: finalAnalysis.validationIssues,
        })
        .where(eq(documents.id, doc.id));

      if (targetApp.id !== currentApp.id && !currentApp.isCouple) {
        await absorbApplicationInto(currentApp.id, targetApp.id);
      }
      const cfDone = finalAnalysis.extractedData.fiscalCode?.trim();
      // Su pratica coppia non fondere con pratiche single di un solo CF
      if (cfDone && !targetApp.isCouple) {
        await mergeDuplicateOpenApplicationsByFiscalCode(
          cfDone,
          targetApp.studioId ?? DEFAULT_EUROANSA_STUDIO_ID,
        );
      }

      await refreshApplicationState(targetApp.id);
      results.push({
        documentId: doc.id,
        ok: true,
        applicationId: targetApp.id,
      });
    } catch (reason) {
      const msg = reason instanceof Error ? reason.message : String(reason);
      console.error("processPendingDocumentAnalyses", doc.id, msg);
      await db
        .update(documents)
        .set({
          analysisStatus: "failed",
          analysisClaimedAt: null,
          validationIssues: [msg.slice(0, 500)],
        })
        .where(eq(documents.id, doc.id));
      results.push({ documentId: doc.id, ok: false, error: msg });
    }
  }

  try {
    const { syncOcrPendingFlagFromDb } = await import("@/lib/cron/neon-gate");
    await syncOcrPendingFlagFromDb();
  } catch (flagErr) {
    console.error("syncOcrPendingFlagFromDb", flagErr);
  }

  return {
    attempted: results.length,
    succeeded: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    results,
  };
}

