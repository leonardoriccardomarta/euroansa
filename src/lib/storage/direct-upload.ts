/**
 * Upload diretto browser → R2 (presigned), poi analisi Gemini sul server.
 */

export type DirectUploadResult = {
  count: number;
  errors: string[];
};

const UPLOAD_CONCURRENCY = 4;

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await fn(items[idx]!);
    }
  }
  const n = Math.min(concurrency, Math.max(items.length, 1));
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}

async function presignOne(params: {
  applicationId: string;
  file: File;
}): Promise<{ uploadUrl: string; storageKey: string }> {
  const res = await fetch("/api/documents/presigned-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      applicationId: params.applicationId,
      fileName: params.file.name,
      contentType: params.file.type || "application/octet-stream",
    }),
  });
  const data = (await res.json()) as {
    uploadUrl?: string;
    storageKey?: string;
    error?: string;
  };
  if (!res.ok || !data.uploadUrl || !data.storageKey) {
    throw new Error(data.error || "Presign fallito");
  }
  return { uploadUrl: data.uploadUrl, storageKey: data.storageKey };
}

export async function uploadFilesDirectToR2(params: {
  applicationId: string;
  files: File[];
  subfolder?: string;
  /** Se true salta Gemini (cartelle non DOC/BANCA/IMMOBILE)   gestito lato server via subfolder */
  skipAi?: boolean;
}): Promise<DirectUploadResult> {
  const files = params.files.filter((f) => f && f.size > 0);
  if (files.length === 0) {
    return { count: 0, errors: ["Nessun file selezionato"] };
  }

  const uploaded: Array<{
    storageKey: string;
    fileName: string;
    contentType: string;
  }> = [];
  const errors: string[] = [];

  const outcomes = await mapPool(files, UPLOAD_CONCURRENCY, async (file) => {
    try {
      const { uploadUrl, storageKey } = await presignOne({
        applicationId: params.applicationId,
        file,
      });
      const put = await fetch(uploadUrl, {
        method: "PUT",
        body: file,
        headers: {
          "Content-Type": file.type || "application/octet-stream",
        },
      });
      if (!put.ok) {
        throw new Error(`Upload R2 HTTP ${put.status}`);
      }
      return {
        ok: true as const,
        item: {
          storageKey,
          fileName: file.name,
          contentType: file.type || "application/octet-stream",
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const hint =
        /failed to fetch|networkerror|load failed/i.test(msg)
          ? " — controlla CORS R2: AllowedOrigins deve includere https://www.prontopratica.app (Cloudflare → R2 → bucket → Settings → CORS)"
          : "";
      return {
        ok: false as const,
        error: `${file.name}: ${msg}${hint}`,
      };
    }
  });

  for (const outcome of outcomes) {
    if (outcome.ok) uploaded.push(outcome.item);
    else errors.push(outcome.error);
  }

  if (uploaded.length === 0) {
    return {
      count: 0,
      errors: errors.length
        ? errors
        : ["Nessun file caricato su R2 (file vuoto o selezione annullata)"],
    };
  }

  const PROCESS_BATCH_SIZE = 3;
  let totalProcessed = 0;

  for (let i = 0; i < uploaded.length; i += PROCESS_BATCH_SIZE) {
    const batch = uploaded.slice(i, i + PROCESS_BATCH_SIZE);
    let res: Response;
    try {
      res = await fetch("/api/documents/process-uploads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: params.applicationId,
          files: batch,
          subfolder: params.subfolder,
          skipAi: params.skipAi === true,
        }),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(
        `File su R2 ma elaborazione lotto fallita (${msg}). Ricarica o riprova.`,
      );
      continue;
    }

    type ProcessUploadsResponse = {
      ok?: boolean;
      count?: number;
      errors?: string[];
      error?: string;
    };
    let data: ProcessUploadsResponse;
    try {
      data = (await res.json()) as ProcessUploadsResponse;
    } catch {
      errors.push(
        `Elaborazione risposta non valida (HTTP ${res.status}). Riprova.`,
      );
      continue;
    }

    if (!res.ok) {
      errors.push(data.error || `Elaborazione fallita (HTTP ${res.status})`);
      continue;
    }

    totalProcessed += data.count ?? 0;
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      errors.push(...data.errors);
    }
  }

  if (totalProcessed === 0 && errors.length === 0) {
    return {
      count: 0,
      errors: [
        "Upload ok ma nessun documento nuovo (nome file già presente in pratica? Rinomina e riprova).",
      ],
    };
  }

  return {
    count: totalProcessed,
    errors,
  };
}
