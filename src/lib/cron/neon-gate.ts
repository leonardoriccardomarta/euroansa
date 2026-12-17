/**
 * Evita di svegliare Neon quando il cron non ha lavori OCR in coda.
 * La lettura email è stata rimossa: resta solo il flag OCR su Cloudflare R2.
 */
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { documents } from "@/db/schema";
import {
  deleteSystemBlob,
  getSystemBlob,
  putSystemBlob,
} from "@/lib/storage/blob";

const OCR_FLAG_KEY = "_system/ocr-pending.json";
const GOOGLE_HUB_KEY = "_system/google-hub.json";

type OcrFlag = { pending: boolean; updatedAt: string };

/** true / false noti; null = mai sincronizzato → apri Neon una volta. */
export async function readOcrPendingFlag(): Promise<boolean | null> {
  const blob = await getSystemBlob(OCR_FLAG_KEY);
  if (!blob) return null;
  try {
    const data = JSON.parse(blob.buffer.toString("utf8")) as OcrFlag;
    return Boolean(data.pending);
  } catch {
    return null;
  }
}

export async function setOcrPendingFlag(pending: boolean): Promise<void> {
  const payload: OcrFlag = {
    pending,
    updatedAt: new Date().toISOString(),
  };
  await putSystemBlob(OCR_FLAG_KEY, JSON.stringify(payload));
}

/** Dopo lavoro Neon: allinea il flag a pending/failed/processing reali. */
export async function syncOcrPendingFlagFromDb(): Promise<boolean> {
  const [row] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        inArray(documents.analysisStatus, [
          "pending",
          "failed",
          "processing",
        ]),
        eq(documents.filePurged, false),
      ),
    )
    .limit(1);
  const pending = Boolean(row);
  await setOcrPendingFlag(pending);
  return pending;
}

export async function markOcrPending(): Promise<void> {
  await setOcrPendingFlag(true);
}

export async function clearGoogleHubFromR2(): Promise<void> {
  try {
    await deleteSystemBlob(GOOGLE_HUB_KEY);
  } catch {
    // ignore
  }
}

/**
 * Serve aprire Neon? Solo per lavori OCR in coda, bootstrap o force=1.
 */
export function shouldWakeNeon(params: {
  force: boolean;
  ocrFlag: boolean | null;
}): boolean {
  if (params.force) return true;
  if (params.ocrFlag === null) return true;
  if (params.ocrFlag === true) return true;
  return false;
}
