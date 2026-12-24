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
  /** Se true salta Gemini (cartelle non DOC/BANCA/IMMOBILE) — gestito lato server via subfolder */
  skipAi?: boolean;
  onProgress?: (statusText: string) => void;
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
  let uploadedSoFar = 0;

  params.onProgress?.(
    files.length === 1
      ? "Caricamento file..."
      : `Caricamento 0/${files.length} file...`,
  );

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
        throw new Error(`Upload HTTP ${put.status}`);
      }
      uploadedSoFar += 1;
      if (files.length > 1) {
        params.onProgress?.(
          `Caricamento ${uploadedSoFar}/${files.length} file...`,
        );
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
      return {
        ok: false as const,
        error: `${file.name}: ${msg}`,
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
        : ["Nessun file caricato (file vuoto o selezione annullata)"],
    };
  }

  const PROCESS_BATCH_SIZE = 3;
  let totalProcessed = 0;

  for (let i = 0; i < uploaded.length; i += PROCESS_BATCH_SIZE) {
    const batch = uploaded.slice(i, i + PROCESS_BATCH_SIZE);
    const fromIdx = i + 1;
    const toIdx = Math.min(i + batch.length, uploaded.length);
    params.onProgress?.(
      uploaded.length === 1
        ? "Riconoscimento e rinomina..."
        : `Riconoscimento ${fromIdx}–${toIdx} di ${uploaded.length}...`,
    );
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
        `Elaborazione lotto non riuscita (${msg}). Ricarica la pagina o riprova.`,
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
        `Risposta non valida dal server (HTTP ${res.status}). Riprova.`,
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
        "Documento già presente nella pratica (stesso file o stesso nome).",
      ],
    };
  }

  return {
    count: totalProcessed,
    errors,
  };
}
