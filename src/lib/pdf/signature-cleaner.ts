/**
 * Pulizia intelligente di foto firma su foglio bianco:
 * - Stima adattiva a blocchi dell'illuminazione locale della carta (elimina ombre del telefono,
 *   luce gialla/grigia non uniforme e vignettatura).
 * - Estrazione canale alpha morbido anti-alias (zero alone bianco sui bordi del tratto).
 * - Auto-crop automatico attorno ai margini effettivi dell'inchiostro.
 * - Funzione pura `cleanSignatureRgbaBuffer` testabile su Node + wrapper browser Canvas `processSignaturePhotoToPng`.
 */

export type SignatureInkMode = "original" | "blue_pen" | "black_pen";

export interface CleanSignatureOptions {
  /** 0..100 (default 55): più alto = rimuove ombre/macchie carta più scure */
  sensitivity?: number;
  /** 0..100 (default 65): nitidezza e intensità del tratto */
  contrast?: number;
  /** Mantiene colore naturale della penna oppure uniforma a biro blu / nero */
  inkMode?: SignatureInkMode;
  /** Margine trasparente in pixel attorno al ritaglio automatico (default 8) */
  paddingPx?: number;
}

export interface CleanedRgbaResult {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  hasInk: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Ruota un buffer RGBA di 0 / 90 / 180 / 270 gradi in senso orario.
 */
export function rotateRgbaBuffer(
  src: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  rotationDeg: 0 | 90 | 180 | 270,
): { data: Uint8ClampedArray; width: number; height: number } {
  if (rotationDeg === 0) {
    return {
      data:
        src instanceof Uint8ClampedArray ? src : new Uint8ClampedArray(src),
      width,
      height,
    };
  }

  if (rotationDeg === 180) {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const sIdx = (y * width + x) * 4;
        const dIdx = ((height - 1 - y) * width + (width - 1 - x)) * 4;
        out[dIdx] = src[sIdx]!;
        out[dIdx + 1] = src[sIdx + 1]!;
        out[dIdx + 2] = src[sIdx + 2]!;
        out[dIdx + 3] = src[sIdx + 3]!;
      }
    }
    return { data: out, width, height };
  }

  const newW = height;
  const newH = width;
  const out = new Uint8ClampedArray(newW * newH * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sIdx = (y * width + x) * 4;
      const dx = rotationDeg === 90 ? height - 1 - y : y;
      const dy = rotationDeg === 90 ? x : width - 1 - x;
      const dIdx = (dy * newW + dx) * 4;
      out[dIdx] = src[sIdx]!;
      out[dIdx + 1] = src[sIdx + 1]!;
      out[dIdx + 2] = src[sIdx + 2]!;
      out[dIdx + 3] = src[sIdx + 3]!;
    }
  }

  return { data: out, width: newW, height: newH };
}

/**
 * Rimuove lo sfondo carta (anche con ombre o illuminazione irregolare) e ritaglia
 * automaticamente ai bordi del tratto di penna.
 */
export function cleanSignatureRgbaBuffer(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options?: CleanSignatureOptions,
): CleanedRgbaResult {
  const sensitivity = clamp(options?.sensitivity ?? 55, 0, 100);
  const contrast = clamp(options?.contrast ?? 65, 0, 100);
  const inkMode: SignatureInkMode = options?.inkMode ?? "original";
  const paddingPx = Math.max(2, Math.min(options?.paddingPx ?? 8, 40));

  const totalPixels = width * height;
  if (totalPixels === 0 || rgba.length < totalPixels * 4) {
    return {
      data: new Uint8ClampedArray(4),
      width: 1,
      height: 1,
      hasInk: false,
    };
  }

  // 1. Calcola luminanza percettiva e cromaticità blu/inchiostro per ogni pixel
  const lum = new Float32Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const a = rgba[idx + 3]! / 255;
    // Se l'immagine è già un PNG con trasparenza, componi su bianco
    const r = rgba[idx]! * a + 255 * (1 - a);
    const g = rgba[idx + 1]! * a + 255 * (1 - a);
    const b = rgba[idx + 2]! * a + 255 * (1 - a);
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
  }

  // 2. Griglia locale per stimare la luminosità della carta (85° percentile di ciascuna cella)
  const gridCols = clamp(Math.round(width / 48), 4, 24);
  const gridRows = clamp(Math.round(height / 48), 4, 24);
  const cellW = width / gridCols;
  const cellH = height / gridRows;
  const gridBg = new Float32Array(gridCols * gridRows);

  const hist = new Uint32Array(256);
  for (let gy = 0; gy < gridRows; gy++) {
    const y0 = Math.floor(gy * cellH);
    const y1 = Math.min(height, Math.ceil((gy + 1) * cellH));
    for (let gx = 0; gx < gridCols; gx++) {
      const x0 = Math.floor(gx * cellW);
      const x1 = Math.min(width, Math.ceil((gx + 1) * cellW));
      hist.fill(0);
      let count = 0;
      const stepY = Math.max(1, Math.floor((y1 - y0) / 24));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 24));

      for (let y = y0; y < y1; y += stepY) {
        const rowOff = y * width;
        for (let x = x0; x < x1; x += stepX) {
          const bin = clamp(Math.round(lum[rowOff + x]!), 0, 255);
          hist[bin] += 1;
          count += 1;
        }
      }

      const targetRank = Math.floor(count * 0.85);
      let acc = 0;
      let p85 = 235;
      for (let bin = 0; bin < 256; bin++) {
        acc += hist[bin]!;
        if (acc >= targetRank) {
          p85 = bin;
          break;
        }
      }
      // Evita che una cella quasi tutta coperta da inchiostro scuro abbassi troppo il riferimento carta
      gridBg[gy * gridCols + gx] = Math.max(115, p85);
    }
  }

  // Smooth 3x3 sulla griglia sfondo per transizioni morbide tra zone in ombra e zone illuminate
  const smoothBg = new Float32Array(gridCols * gridRows);
  for (let gy = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++) {
      let sum = 0;
      let wSum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = clamp(gy + dy, 0, gridRows - 1);
        for (let dx = -1; dx <= 1; dx++) {
          const nx = clamp(gx + dx, 0, gridCols - 1);
          const w = dx === 0 && dy === 0 ? 4 : 1;
          sum += gridBg[ny * gridCols + nx]! * w;
          wSum += w;
        }
      }
      smoothBg[gy * gridCols + gx] = sum / wSum;
    }
  }

  // Soglie adattive derivate da sensitivity e contrast
  // noiseFloor: differenza minima rispetto alla carta locale per essere considerato inchiostro
  const noiseFloor = 12 + (sensitivity / 100) * 32; // 12..44
  // rampSpan: ampiezza transizione anti-alias
  const rampSpan = Math.max(14, 72 - (contrast / 100) * 48); // 72..24

  const cleaned = new Uint8ClampedArray(totalPixels * 4);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const gyF = (y + 0.5) / cellH - 0.5;
    const gy0 = clamp(Math.floor(gyF), 0, gridRows - 1);
    const gy1 = clamp(gy0 + 1, 0, gridRows - 1);
    const ty = clamp(gyF - gy0, 0, 1);

    for (let x = 0; x < width; x++) {
      const gxF = (x + 0.5) / cellW - 0.5;
      const gx0 = clamp(Math.floor(gxF), 0, gridCols - 1);
      const gx1 = clamp(gx0 + 1, 0, gridCols - 1);
      const tx = clamp(gxF - gx0, 0, 1);

      const bgTop =
        smoothBg[gy0 * gridCols + gx0]! * (1 - tx) +
        smoothBg[gy0 * gridCols + gx1]! * tx;
      const bgBot =
        smoothBg[gy1 * gridCols + gx0]! * (1 - tx) +
        smoothBg[gy1 * gridCols + gx1]! * tx;
      const localPaper = bgTop * (1 - ty) + bgBot * ty;

      const pIdx = y * width + x;
      const idx = pIdx * 4;
      const origA = rgba[idx + 3]! / 255;

      if (origA < 0.03) {
        continue;
      }

      const r = rgba[idx]! * origA + 255 * (1 - origA);
      const g = rgba[idx + 1]! * origA + 255 * (1 - origA);
      const b = rgba[idx + 2]! * origA + 255 * (1 - origA);

      // Boost per penna blu (b > r e b > g) così il tratto blu brillante non sbiadisce
      const blueExcess = Math.max(0, b - Math.max(r, g));
      const darkness = localPaper - lum[pIdx]! + blueExcess * 0.45;

      if (darkness <= noiseFloor) {
        // Sfondo carta / ombra -> 100% trasparente
        continue;
      }

      const rawAlpha = clamp((darkness - noiseFloor) / rampSpan, 0, 1);
      // Curva morbida per bordi penna naturali e centro tratto pieno
      const shapedAlpha = clamp(
        rawAlpha * rawAlpha * (3 - 2 * rawAlpha) * 1.08,
        0,
        1,
      );
      const outA = Math.round(shapedAlpha * origA * 255);
      if (outA < 8) continue;

      let outR: number;
      let outG: number;
      let outB: number;

      if (inkMode === "blue_pen") {
        outR = 14;
        outG = 42;
        outB = 138;
      } else if (inkMode === "black_pen") {
        outR = 18;
        outG = 20;
        outB = 26;
      } else {
        // Rimuove il contributo bianco della carta dal colore del pixel (anti-alone chiaro)
        const paperRatio = clamp(1 - shapedAlpha * 0.85, 0, 0.72);
        const inv = 1 / Math.max(0.25, 1 - paperRatio);
        outR = clamp(Math.round((r - localPaper * paperRatio) * inv * 0.82), 8, 190);
        outG = clamp(Math.round((g - localPaper * paperRatio) * inv * 0.82), 8, 190);
        outB = clamp(Math.round((b - localPaper * paperRatio) * inv * 0.88), 8, 220);
      }

      cleaned[idx] = outR;
      cleaned[idx + 1] = outG;
      cleaned[idx + 2] = outB;
      cleaned[idx + 3] = outA;

      if (outA >= 24) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return {
      data: new Uint8ClampedArray(width * height * 4),
      width,
      height,
      hasInk: false,
    };
  }

  // 3. Auto-crop attorno ai bordi reali della firma
  const cropX0 = Math.max(0, minX - paddingPx);
  const cropY0 = Math.max(0, minY - paddingPx);
  const cropX1 = Math.min(width - 1, maxX + paddingPx);
  const cropY1 = Math.min(height - 1, maxY + paddingPx);
  const cropW = cropX1 - cropX0 + 1;
  const cropH = cropY1 - cropY0 + 1;

  const cropped = new Uint8ClampedArray(cropW * cropH * 4);
  for (let cy = 0; cy < cropH; cy++) {
    const srcStart = ((cropY0 + cy) * width + cropX0) * 4;
    const dstStart = cy * cropW * 4;
    cropped.set(cleaned.subarray(srcStart, srcStart + cropW * 4), dstStart);
  }

  return {
    data: cropped,
    width: cropW,
    height: cropH,
    hasInk: true,
  };
}

export interface BrowserCleanedSignature {
  pngBase64: string;
  dataUrl: string;
  width: number;
  height: number;
  hasInk: boolean;
}

/**
 * Carica un File/Blob immagine nel browser, ridimensiona entro maxDim (1400px),
 * applica eventuale rotazione, scontorna lo sfondo bianco e restituisce PNG trasparente.
 */
export async function processSignaturePhotoToPng(
  file: Blob,
  options?: CleanSignatureOptions & {
    rotationDeg?: 0 | 90 | 180 | 270;
    maxDimensionPx?: number;
  },
): Promise<BrowserCleanedSignature> {
  const maxDim = options?.maxDimensionPx ?? 1400;
  const rotationDeg = options?.rotationDeg ?? 0;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error("Impossibile leggere il file immagine della firma."));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width || 1;
    const natH = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const drawW = Math.max(1, Math.round(natW * scale));
    const drawH = Math.max(1, Math.round(natH * scale));

    const srcCanvas = document.createElement("canvas");
    srcCanvas.width = drawW;
    srcCanvas.height = drawH;
    const srcCtx = srcCanvas.getContext("2d", { willReadFrequently: true });
    if (!srcCtx) {
      throw new Error("Canvas 2D non disponibile nel browser.");
    }
    srcCtx.drawImage(img, 0, 0, drawW, drawH);

    const rawImageData = srcCtx.getImageData(0, 0, drawW, drawH);
    const rotated = rotateRgbaBuffer(
      rawImageData.data,
      drawW,
      drawH,
      rotationDeg,
    );
    const cleaned = cleanSignatureRgbaBuffer(
      rotated.data,
      rotated.width,
      rotated.height,
      options,
    );

    const outCanvas = document.createElement("canvas");
    outCanvas.width = cleaned.width;
    outCanvas.height = cleaned.height;
    const outCtx = outCanvas.getContext("2d");
    if (!outCtx) {
      throw new Error("Canvas output non disponibile.");
    }

    const outImgData = outCtx.createImageData(cleaned.width, cleaned.height);
    outImgData.data.set(cleaned.data);
    outCtx.putImageData(outImgData, 0, 0);

    const dataUrl = outCanvas.toDataURL("image/png");
    const pngBase64 = dataUrl.split(",")[1] || "";

    return {
      pngBase64,
      dataUrl,
      width: cleaned.width,
      height: cleaned.height,
      hasInk: cleaned.hasInk,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
