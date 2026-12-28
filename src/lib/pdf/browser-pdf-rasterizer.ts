/**
 * Rasterizzatore client-side basato su pdf.js (`/pdf.worker.min.mjs` locale):
 * - Renderizza le pagine del PDF con l'esatto CropBox visibile (zero bande/letterboxing),
 * - Estrae sia i pixel RGBA sia gli span di testo vettoriali (`getTextContent`) in coordinate 0..1000
 *   per agganciare sub-millimetricamente quadretti `|__|__|`, date `|__|__| / |__|__| / |__|__|__|__`,
 *   crocette `[ ]` e righe di testo `Data: _________` tramite `snapAllFieldsWithRasterizedPages`.
 */
import type { DetectedPdfField } from "@/lib/pdf/pdf-compiler-engine";
import {
  snapPageFieldsToArtwork,
  type PdfPageTextSpan,
} from "@/lib/pdf/pdf-artwork-snapper";

export interface RasterizedPdfPage {
  pageNumber: number;
  dataUrl: string;
  jpegBlob: Blob;
  width: number;
  height: number;
  /** Larghezza e altezza reali della pagina in punti PDF (1 pt = 1/72 pollice, scala 1:1 con pdf-lib) */
  ptWidth?: number;
  ptHeight?: number;
  rgba: Uint8ClampedArray;
  textSpans: PdfPageTextSpan[];
}

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

async function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((mod) => {
      if (typeof window !== "undefined") {
        mod.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      }
      return mod;
    });
  }
  return pdfjsPromise;
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Impossibile esportare JPEG dalla pagina PDF"));
      },
      "image/jpeg",
      quality,
    );
  });
}

export async function rasterizePdfToPages(
  pdfBlob: Blob,
  options?: {
    maxPages?: number;
    maxWidthPx?: number;
    jpegQuality?: number;
  },
): Promise<RasterizedPdfPage[]> {
  if (typeof window === "undefined") return [];

  const maxPages = options?.maxPages ?? 16;
  const maxWidthPx = options?.maxWidthPx ?? 1240;
  const jpegQuality = options?.jpegQuality ?? 0.8;

  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await pdfBlob.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const pdfDoc = await loadingTask.promise;

  const count = Math.min(pdfDoc.numPages, maxPages);
  const out: RasterizedPdfPage[] = [];

  for (let pageNum = 1; pageNum <= count; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(
      2.3,
      Math.max(1.2, maxWidthPx / Math.max(1, baseViewport.width)),
    );
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);

    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas,
      canvasContext: ctx,
      viewport,
    }).promise;

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const textSpans: PdfPageTextSpan[] = [];

    try {
      const textContent = await page.getTextContent();
      for (const rawItem of textContent.items) {
        if (!("str" in rawItem) || typeof rawItem.str !== "string") continue;
        const str = rawItem.str;
        if (!str.trim()) continue;

        const tx = pdfjs.Util.transform(viewport.transform, rawItem.transform);
        const xPx = tx[4] ?? 0;
        const baselineYPx = tx[5] ?? 0;
        const fontHPx = Math.max(
          6,
          Math.hypot(tx[2] ?? 0, tx[3] ?? 0) || (rawItem.height ?? 10) * scale,
        );
        const wPx = Math.max(2, (rawItem.width ?? 0) * scale);

        const xmin = Math.max(0, Math.min(1000, (xPx / canvas.width) * 1000));
        const xmax = Math.max(
          xmin + 1,
          Math.min(1000, ((xPx + wPx) / canvas.width) * 1000),
        );
        const baselineY = Math.max(
          0,
          Math.min(1000, (baselineYPx / canvas.height) * 1000),
        );
        const ymin = Math.max(
          0,
          Math.min(1000, ((baselineYPx - fontHPx * 0.85) / canvas.height) * 1000),
        );
        const ymax = Math.max(
          ymin + 1,
          Math.min(1000, ((baselineYPx + fontHPx * 0.2) / canvas.height) * 1000),
        );

        textSpans.push({ str, xmin, ymin, xmax, ymax, baselineY });

        // Se lo span contiene barre "/" circondate da spazi/trattini (es. "  /  " o "__ / __ / ____"),
        // emetti anche gli span individuali di ciascuna "/" alla sua X proporzionale!
        if (str.trim() !== "/" && str.includes("/")) {
          const totalLen = Math.max(1, str.length);
          for (let cIdx = 0; cIdx < str.length; cIdx++) {
            if (str[cIdx] === "/") {
              const sLeft = xmin + (cIdx / totalLen) * (xmax - xmin);
              const sRight = xmin + ((cIdx + 1) / totalLen) * (xmax - xmin);
              textSpans.push({
                str: "/",
                xmin: sLeft,
                ymin,
                xmax: Math.max(sLeft + 1, sRight),
                ymax,
                baselineY,
              });
            }
          }
        }
      }
    } catch {
      // ignore getTextContent failure on pure scanned images
    }

    const jpegBlob = await canvasToJpegBlob(canvas, jpegQuality);
    const dataUrl = canvas.toDataURL("image/jpeg", jpegQuality);

    out.push({
      pageNumber: pageNum,
      dataUrl,
      jpegBlob,
      width: canvas.width,
      height: canvas.height,
      ptWidth: baseViewport.width,
      ptHeight: baseViewport.height,
      rgba: imageData.data,
      textSpans,
    });
  }

  try {
    await loadingTask.destroy();
  } catch {
    // ignore cleanup error
  }

  return out;
}

/**
 * Aggancia tutti i campi rilevati da Gemini alle linee, tacche `|__|__|`, barre `/` e quadratini `[ ]`
 * di tutte le pagine rasterizzate.
 */
export function snapAllFieldsWithRasterizedPages(
  fields: DetectedPdfField[],
  pages: RasterizedPdfPage[],
): DetectedPdfField[] {
  if (pages.length === 0 || fields.length === 0) return fields;
  let current = fields;
  for (const p of pages) {
    current = snapPageFieldsToArtwork(current, {
      pageNumber: p.pageNumber,
      width: p.width,
      height: p.height,
      rgba: p.rgba,
      textSpans: p.textSpans,
    });
  }
  return current;
}

/**
 * Ricomprime una pagina già rasterizzata (mantenendo intatto `rasterizedPages` ad alta risoluzione per lo snapper)
 * quando il PDF sorgente supera 1.8 MB o ha molte pagine, così tutte le pagine rientrano nel budget payload AI.
 */
export async function recompressPageJpegForAi(
  page: RasterizedPdfPage,
  maxWidthPx = 1020,
  quality = 0.62,
): Promise<Blob> {
  if (typeof window === "undefined") return page.jpegBlob;
  const scale = page.width > maxWidthPx ? maxWidthPx / page.width : 1;
  const targetW = Math.max(1, Math.round(page.width * scale));
  const targetH = Math.max(1, Math.round(page.height * scale));

  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = page.width;
  srcCanvas.height = page.height;
  const srcCtx = srcCanvas.getContext("2d");
  if (!srcCtx) return page.jpegBlob;

  const imgData = srcCtx.createImageData(page.width, page.height);
  imgData.data.set(page.rgba);
  srcCtx.putImageData(imgData, 0, 0);

  if (scale === 1) {
    return canvasToJpegBlob(srcCanvas, quality);
  }

  const outCanvas = document.createElement("canvas");
  outCanvas.width = targetW;
  outCanvas.height = targetH;
  const outCtx = outCanvas.getContext("2d");
  if (!outCtx) return page.jpegBlob;

  outCtx.fillStyle = "#ffffff";
  outCtx.fillRect(0, 0, targetW, targetH);
  outCtx.drawImage(srcCanvas, 0, 0, targetW, targetH);
  return canvasToJpegBlob(outCanvas, quality);
}
