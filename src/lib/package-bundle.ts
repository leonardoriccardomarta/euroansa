import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { applications, documents, secretarySendLogs } from "@/db/schema";
import { isBancaFolder, isEuroansaFolder } from "@/lib/config/documents";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import { getStudioConfigAndFolder } from "@/lib/studio-context";
import { downloadBlob } from "@/lib/storage/blob";
import { isSiteStorageKey } from "@/lib/storage/paths";
import {
  getGoogleAuthForUser,
  listConnectedGoogleUsers,
  oauthClientFromRefreshToken,
} from "@/lib/google/auth";
import { downloadFileFromDrive } from "@/lib/google/drive";

export async function loadPackageFileBuffer(
  storageKey: string,
  brokerId: string | null,
  studioId?: string | null,
): Promise<Buffer> {
  if (isSiteStorageKey(storageKey)) {
    const { buffer } = await downloadBlob(storageKey);
    return buffer;
  }

  const effectiveStudioId = studioId ?? DEFAULT_EUROANSA_STUDIO_ID;
  let auth;
  if (brokerId) {
    try {
      auth = await getGoogleAuthForUser(brokerId, effectiveStudioId);
    } catch {
      // fall through
    }
  }
  if (!auth) {
    const connected = await listConnectedGoogleUsers(effectiveStudioId);
    if (!connected[0]) {
      throw new Error("File non disponibile nell'archivio");
    }
    auth = oauthClientFromRefreshToken(connected[0].googleRefreshToken);
  }
  const downloaded = await downloadFileFromDrive(storageKey, auth);
  return downloaded.buffer;
}

export type PackageFile = {
  name: string;
  storageKey: string;
  onSiteStorage: boolean;
};

export type PackageBundleResult =
  | {
      status: "ok";
      app: typeof applications.$inferSelect;
      studioName: string | null;
      files: PackageFile[];
      legacyCount: number;
    }
  | {
      status: "expired";
      app: typeof applications.$inferSelect;
      studioName: string | null;
    }
  | { status: "invalid" };

export async function getPackageBundle(
  applicationId: string,
  token: string,
): Promise<PackageBundleResult> {
  const [app] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);

  if (!app) return { status: "invalid" };

  // Token valido se è quello corrente sulla pratica O un invio storico
  const [sendLog] = await db
    .select()
    .from(secretarySendLogs)
    .where(
      and(
        eq(secretarySendLogs.applicationId, applicationId),
        eq(secretarySendLogs.packageToken, token),
      ),
    )
    .limit(1);

  const tokenMatchesApp = app.packageToken === token;
  if (!tokenMatchesApp && !sendLog) {
    return { status: "invalid" };
  }

  const studioCfg = await getStudioConfigAndFolder(
    app.studioId ?? DEFAULT_EUROANSA_STUDIO_ID,
  );
  const studioName = studioCfg.studio?.name ?? null;

  const expiresAt =
    sendLog?.packageExpiresAt ?? app.packageTokenExpiresAt ?? null;
  if (expiresAt && expiresAt.getTime() < Date.now()) {
    return { status: "expired", app, studioName };
  }

  const docs = await db
    .select()
    .from(documents)
    .where(eq(documents.applicationId, applicationId));

  const selectedIds =
    sendLog?.selectedDocumentIds && sendLog.selectedDocumentIds.length > 0
      ? new Set(sendLog.selectedDocumentIds)
      : null;

  const usedNames = new Set<string>();
  const files: PackageFile[] = [];
  let legacyCount = 0;

  function uniqueName(raw: string): string {
    const base = raw.replace(/[\\/]+/g, "_").trim() || "file.pdf";
    if (!usedNames.has(base.toLowerCase())) {
      usedNames.add(base.toLowerCase());
      return base;
    }
    const dot = base.lastIndexOf(".");
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const ext = dot > 0 ? base.slice(dot) : "";
    let i = 2;
    let candidate = `${stem}_${i}${ext}`;
    while (usedNames.has(candidate.toLowerCase())) {
      i += 1;
      candidate = `${stem}_${i}${ext}`;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
  }

  for (const doc of docs) {
    if (selectedIds && !selectedIds.has(doc.id)) continue;
    if (!doc.driveFileId) continue;
    const onSite = isSiteStorageKey(doc.driveFileId);
    if (!onSite) {
      legacyCount += 1;
      continue;
    }
    const include =
      doc.isValid ||
      isBancaFolder(doc.storageSubfolder) ||
      isEuroansaFolder(doc.storageSubfolder ?? "", studioCfg.officeFolderName);
    if (!include) continue;
    files.push({
      name: uniqueName(doc.renamedFileName),
      storageKey: doc.driveFileId,
      onSiteStorage: true,
    });
  }

  if (app.relazioneStorageKey && isSiteStorageKey(app.relazioneStorageKey)) {
    files.push({
      name: uniqueName(app.relazioneFileName ?? `${app.clientName}_relazione.pdf`),
      storageKey: app.relazioneStorageKey,
      onSiteStorage: true,
    });
  }

  if (app.preventivoStorageKey && isSiteStorageKey(app.preventivoStorageKey)) {
    files.push({
      name: uniqueName(
        app.preventivoFileName ?? `${app.clientName}_preventivo.pdf`,
      ),
      storageKey: app.preventivoStorageKey,
      onSiteStorage: true,
    });
  }

  return {
    status: "ok",
    app,
    studioName,
    files,
    legacyCount,
  };
}
