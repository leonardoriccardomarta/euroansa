/**
 * Motore deterministico di aggancio sub-millimetrico ("Artwork & Vector Text Snapper")
 * per PDF statici e scansioni bancarie / CONSAP / Euroansa:
 *
 * Risolve i 3 problemi classici della sola stima visiva AI:
 * 1) Griglie a quadretti chiusi o aperti `|__|__|__|...|` (es. Codice Fiscale 16 caselle, CAP 5, IBAN 27):
 *    individua i trattini verticali periodici nell'inchiostro della pagina e calcola i centri esatti `charPositions`.
 * 2) Date frazionate `|__|__| / |__|__| / |__|__|__|__` o `____ / ____ / ________`:
 *    individua le barre `/` (da testo vettoriale PDF o i gap tra gruppi 2 + 2 + 4 di tacche verticali)
 *    e posiziona GG, MM e AAAA esattamente nelle rispettive caselle saltando le `/` stampate!
 * 3) Allineamento verticale "preciso sulla riga" (`Data: ____________`, `Luogo: ____________`):
 *    sposta `xmin` dopo la fine dell'etichetta stampata e aggancia `ymax` al pixel esatto della riga orizzontale
 *    (o alla baseline tipografica dell'etichetta adiacente).
 */
import type { DetectedPdfField } from "@/lib/pdf/pdf-compiler-engine";

export interface PdfPageTextSpan {
  str: string;
  /** Coordinate normalizzate 0..1000 sulla pagina */
  xmin: number;
  ymin: number;
  xmax: number;
  ymax: number;
  baselineY: number;
}

export interface PageArtworkData {
  pageNumber: number;
  width: number;
  height: number;
  /** Buffer RGBA (width * height * 4) del canvas renderizzato da pdf.js */
  rgba: Uint8ClampedArray | Uint8Array;
  /** Span di testo vettoriali estratti da pdf.js getTextContent() */
  textSpans: PdfPageTextSpan[];
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Converte RGBA in mappa di intensità inchiostro (0 = carta bianca, >35 = tratto stampato nero/grigio/blu).
 */
function buildInkMap(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const total = width * height;
  const ink = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const r = rgba[idx]!;
    const g = rgba[idx + 1]!;
    const b = rgba[idx + 2]!;
    const minChannel = Math.min(r, g, b);
    const maxChannel = Math.max(r, g, b);
    const lum = (r * 77 + g * 150 + b * 29) >> 8;
    const chroma = maxChannel - minChannel;
    // Cattura anche griglie grigio chiaro (#D0D0D0-#E4E4E4) e dropout-ink ciano/salmone bancari
    const raw = Math.max(246 - lum, Math.round(chroma * 1.15));
    ink[i] = raw < 10 ? 0 : raw > 255 ? 255 : raw;
  }
  return ink;
}

function isDateLikeField(field: DetectedPdfField): boolean {
  const val = (field.value ?? "").trim();
  const lbl = (field.label ?? "").toLowerCase();

  // Sotto-campi singoli di una data divisa (Giorno, Mese, Anno) NON devono essere trattati come data intera!
  if (/\b(giorno|mese|anno|gg|mm|aaaa)\b/i.test(lbl)) return false;
  if (field.boxCount === 2 || field.boxCount === 4) return false;
  if (/^\d{1,4}$/.test(val)) return false;

  if (/^\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}$/.test(val)) return true;
  if (/^\d{8}$/.test(val)) return true;

  const looksLikeDateLabel =
    lbl.includes("data") ||
    lbl.includes("nascit") ||
    lbl.includes("nato il") ||
    lbl.includes("rilasci") ||
    lbl.includes("scadenz");
  if (!looksLikeDateLabel) return false;

  return !field.boxCount || field.boxCount >= 6;
}

function guessExpectedCombCount(field: DetectedPdfField): number | null {
  if (field.boxCount && field.boxCount >= 2) return field.boxCount;
  const lbl = (field.label ?? "").toLowerCase();
  const val = (field.value ?? "").trim();
  if (
    lbl.includes("codice fiscale") ||
    /\bcf\b/.test(lbl) ||
    /^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/i.test(val)
  ) {
    return 16;
  }
  if (lbl.includes("iban") || /^IT\d{2}[A-Z0-9]{23}$/i.test(val.replace(/\s+/g, ""))) {
    return 27;
  }
  if (/\bcap\b/.test(lbl) && /^\d{5}$/.test(val)) {
    return 5;
  }
  if ((lbl.includes("provincia") || /\bprov\b/.test(lbl)) && /^[A-Z]{2}$/i.test(val)) {
    return 2;
  }
  return null;
}

/**
 * Cerca una riga orizzontale (continua, tratteggiata/puntinata o fondo di |__|__|) vicino a targetYpx,
 * pesata per prossimità a `targetY` e bloccata da eventuali altri testi stampati in mezzo.
 */
function findHorizontalRuleY(params: {
  ink: Uint8Array;
  width: number;
  height: number;
  x0: number;
  x1: number;
  searchYMin: number;
  searchYMax: number;
  targetY?: number;
  barrierBaselinesPx?: number[];
  minCoverageRatio?: number;
}): { y: number; strength: number } | null {
  const { ink, width, height } = params;
  const x0 = clamp(Math.round(params.x0), 2, width - 3);
  const x1 = clamp(Math.round(params.x1), x0 + 8, width - 2);
  const yMin = clamp(Math.round(params.searchYMin), 4, height - 5);
  const yMax = clamp(Math.round(params.searchYMax), yMin, height - 5);
  const targetY = params.targetY ?? (yMin + yMax) / 2;
  const searchRadius = Math.max(8, Math.max(Math.abs(yMax - targetY), Math.abs(targetY - yMin)));
  const spanW = Math.max(1, x1 - x0 + 1);
  const minCov = params.minCoverageRatio ?? 0.22;
  const barriers = params.barrierBaselinesPx ?? [];

  let bestY = -1;
  let bestScore = 0;

  for (let y = yMin; y <= yMax; y++) {
    // Barriera anti-salto riga: non attraversare un altro testo stampato nella stessa colonna orizzontale
    if (barriers.length > 0) {
      const lo = Math.min(targetY, y) + 3;
      const hi = Math.max(targetY, y) - 3;
      if (hi > lo && barriers.some((by) => by > lo && by < hi)) {
        continue;
      }
    }

    const rowOff = y * width;
    const upOff = (y - 4) * width;
    const dnOff = (y + 4) * width;
    let hits = 0;
    let energy = 0;

    for (let x = x0; x <= x1; x++) {
      const c = ink[rowOff + x]!;
      if (c < 18) continue;
      // Filtra i muri verticali pieni: una riga orizzontale ha carta bianca sopra o sotto
      const vertWall = Math.min(ink[upOff + x]!, ink[dnOff + x]!);
      const net = c - (vertWall >> 1);
      if (net >= 15) {
        hits += 1;
        energy += net;
      }
    }

    const coverage = hits / spanW;
    if (coverage >= minCov) {
      const proximityWeight =
        1 - 0.58 * Math.min(1, Math.abs(y - targetY) / searchRadius);
      const score = (energy / spanW) * proximityWeight;
      if (score > bestScore) {
        bestScore = score;
        bestY = y;
      }
    }
  }

  if (bestY < 0) return null;
  return { y: bestY, strength: bestScore };
}

/**
 * Calcola il profilo 1D delle tacche verticali `|` nella fascia appena sopra la riga di base `bottomY`.
 * Funziona sia per quadretti chiusi `[ ][ ]` sia per pettini aperti `|__|__|`.
 */
function buildVerticalTickProfile(params: {
  ink: Uint8Array;
  width: number;
  height: number;
  xMin: number;
  xMax: number;
  bandYTop: number;
  bandYBottom: number;
}): { xStart: number; profile: Float32Array } {
  const { ink, width, height } = params;
  const xStart = clamp(Math.round(params.xMin), 4, width - 8);
  const xEnd = clamp(Math.round(params.xMax), xStart + 4, width - 5);
  const yTop = clamp(Math.round(params.bandYTop), 2, height - 4);
  const yBot = clamp(Math.round(params.bandYBottom), yTop + 2, height - 3);
  const bandH = Math.max(1, yBot - yTop + 1);

  const len = xEnd - xStart + 1;
  const raw = new Float32Array(len);

  for (let i = 0; i < len; i++) {
    const x = xStart + i;
    let sum = 0;
    for (let y = yTop; y <= yBot; y++) {
      const row = y * width;
      const c = ink[row + x]!;
      if (c < 16) continue;
      const horizNeighbor = Math.min(ink[row + x - 3]!, ink[row + x + 3]!);
      const net = c - (horizNeighbor >> 1);
      if (net > 14) sum += net;
    }
    raw[i] = sum / bandH;
  }

  // Leggero smoothing [0.25, 0.5, 0.25] per tacche larghe 1-2px
  const smooth = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const prev = i > 0 ? raw[i - 1]! : raw[i]!;
    const curr = raw[i]!;
    const next = i + 1 < len ? raw[i + 1]! : raw[i]!;
    smooth[i] = 0.25 * prev + 0.5 * curr + 0.25 * next;
  }

  return { xStart, profile: smooth };
}

/**
 * Cerca una griglia uniforme di `boxCount` caselle contigue (`boxCount + 1` tacche verticali `|__|...|`).
 */
function fitUniformCombTicks(params: {
  xStart: number;
  profile: Float32Array;
  pageWidth: number;
  boxCount: number;
  expectedLeftPx: number;
  expectedRightPx: number;
}): { leftPx: number; rightPx: number; centersPx: number[]; hitRatio: number } | null {
  const { xStart, profile, boxCount, pageWidth } = params;
  const len = profile.length;
  if (len < boxCount * 8) return null;

  const estSpan = Math.max(boxCount * 10, params.expectedRightPx - params.expectedLeftPx);
  const estP = estSpan / boxCount;
  // Passo fisico realistico su pagina A4: ogni casella misura almeno ~1.15% della larghezza pagina (no schiacciamento!)
  const minP = Math.max(11, pageWidth * 0.0115);
  const maxP = Math.min((len - 4) / boxCount, Math.max(estP * 1.75, pageWidth * 0.038));
  if (maxP <= minP) return null;

  const tickThreshold = 11;
  let bestScore = 0;
  let bestI0 = -1;
  let bestP = Math.max(minP, estP);
  let bestHits = 0;

  const stepP = Math.max(0.2, (maxP - minP) / 80);
  for (let p = minP; p <= maxP; p += stepP) {
    const totalSpan = boxCount * p;
    const maxI0 = Math.floor(len - 1 - totalSpan);
    if (maxI0 < 0) continue;

    for (let i0 = 0; i0 <= maxI0; i0 += 1) {
      let sum = 0;
      let hits = 0;
      for (let k = 0; k <= boxCount; k++) {
        const idx = Math.round(i0 + k * p);
        const val = profile[idx] ?? 0;
        sum += val;
        if (val >= tickThreshold) hits += 1;
      }
      const hitRatio = hits / (boxCount + 1);
      if (hitRatio < 0.56) continue;
      const distPenalty =
        Math.abs(xStart + i0 - params.expectedLeftPx) * 0.035;
      const score = (sum / (boxCount + 1)) * (0.5 + 0.5 * hitRatio) - distPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestI0 = i0;
        bestP = p;
        bestHits = hits;
      }
    }
  }

  if (bestI0 < 0 || bestScore < 10) return null;

  // Rifinitura locale ±2px di ciascuna tacca per precisione sub-pixel
  const tickPositions: number[] = [];
  for (let k = 0; k <= boxCount; k++) {
    const nominal = Math.round(bestI0 + k * bestP);
    let localBest = nominal;
    let localVal = profile[clamp(nominal, 0, len - 1)] ?? 0;
    for (let d = -2; d <= 2; d++) {
      const cand = clamp(nominal + d, 0, len - 1);
      if ((profile[cand] ?? 0) > localVal) {
        localVal = profile[cand]!;
        localBest = cand;
      }
    }
    tickPositions.push(xStart + (localVal >= tickThreshold ? localBest : bestI0 + k * bestP));
  }

  const centersPx: number[] = [];
  for (let i = 0; i < boxCount; i++) {
    centersPx.push((tickPositions[i]! + tickPositions[i + 1]!) / 2);
  }

  return {
    leftPx: tickPositions[0]!,
    rightPx: tickPositions[boxCount]!,
    centersPx,
    hitRatio: bestHits / (boxCount + 1),
  };
}

/**
 * Cerca il pattern specifico italiano delle date frazionate:
 * `|__|__| / |__|__| / |__|__|__|__` (2 caselle GG + gap/barra + 2 caselle MM + gap/barra + 4 o 2 caselle Anno)
 * in tempo lineare O(W) per ciascun passo P!
 */
function fitSplitDateCombTicks(params: {
  xStart: number;
  profile: Float32Array;
  yearBoxes: 4 | 2;
  expectedLeftPx: number;
  expectedRightPx: number;
}): { leftPx: number; rightPx: number; centersPx: number[] } | null {
  const { xStart, profile, yearBoxes } = params;
  const len = profile.length;
  const totalBoxes = 4 + yearBoxes; // 8 oppure 6
  const estSpan = Math.max(60, params.expectedRightPx - params.expectedLeftPx);
  // Con 2 barre/spazi in mezzo, lo span totale è tipicamente ~ (totalBoxes + 1.4) * P
  const estP = estSpan / (totalBoxes + 1.3);
  const minP = Math.max(6.5, estP * 0.65);
  const maxP = Math.min(len / (totalBoxes + 0.6), estP * 1.45);
  if (maxP <= minP) return null;

  const tickThreshold = 15;
  let bestGlobalScore = 0;
  let bestResult: { i0: number; i1: number; i2: number; p: number } | null = null;

  const stepP = Math.max(0.25, (maxP - minP) / 50);
  for (let p = minP; p <= maxP; p += stepP) {
    const minGap = Math.max(3, Math.round(p * 0.32));
    const maxGap = Math.max(minGap + 2, Math.round(p * 2.5));

    // Precalcola punteggi a 3 tacche (2 caselle: GG o MM) e a (yearBoxes+1) tacche (AAAA o AA)
    const maxStart2 = Math.floor(len - 1 - 2 * p);
    const maxStartY = Math.floor(len - 1 - yearBoxes * p);
    if (maxStart2 < 0 || maxStartY < 0) continue;

    const score2 = new Float32Array(maxStart2 + 1);
    const hits2 = new Uint8Array(maxStart2 + 1);
    for (let i = 0; i <= maxStart2; i++) {
      const v0 = profile[i] ?? 0;
      const v1 = profile[Math.round(i + p)] ?? 0;
      const v2 = profile[Math.round(i + 2 * p)] ?? 0;
      score2[i] = (v0 + v1 + v2) / 3;
      hits2[i] =
        (v0 >= tickThreshold ? 1 : 0) +
        (v1 >= tickThreshold ? 1 : 0) +
        (v2 >= tickThreshold ? 1 : 0);
    }

    const scoreY = new Float32Array(maxStartY + 1);
    const hitsY = new Uint8Array(maxStartY + 1);
    for (let i = 0; i <= maxStartY; i++) {
      let s = 0;
      let h = 0;
      for (let k = 0; k <= yearBoxes; k++) {
        const v = profile[Math.round(i + k * p)] ?? 0;
        s += v;
        if (v >= tickThreshold) h += 1;
      }
      scoreY[i] = s / (yearBoxes + 1);
      hitsY[i] = h;
    }

    // Scorri la posizione centrale i1 (inizio MM) e trova il miglior i0 a sinistra e miglior i2 a destra
    const span2Px = Math.round(2 * p);
    for (let i1 = span2Px + minGap; i1 <= maxStart2; i1++) {
      if (hits2[i1]! < 2) continue;

      const i0Min = Math.max(0, i1 - span2Px - maxGap);
      const i0Max = i1 - span2Px - minGap;
      if (i0Max < i0Min) continue;

      let bestI0 = -1;
      let bestS0 = 0;
      for (let i0 = i0Min; i0 <= i0Max; i0++) {
        if (hits2[i0]! >= 2 && score2[i0]! > bestS0) {
          bestS0 = score2[i0]!;
          bestI0 = i0;
        }
      }
      if (bestI0 < 0) continue;

      const i2Min = i1 + span2Px + minGap;
      const i2Max = Math.min(maxStartY, i1 + span2Px + maxGap);
      if (i2Max < i2Min) continue;

      const minYearHits = yearBoxes === 4 ? 3 : 2;
      let bestI2 = -1;
      let bestSY = 0;
      for (let i2 = i2Min; i2 <= i2Max; i2++) {
        if (hitsY[i2]! >= minYearHits && scoreY[i2]! > bestSY) {
          bestSY = scoreY[i2]!;
          bestI2 = i2;
        }
      }
      if (bestI2 < 0) continue;

      const totalHits = hits2[bestI0]! + hits2[i1]! + hitsY[bestI2]!;
      const totalTeeth = 3 + 3 + (yearBoxes + 1); // 11 per GG/MM/AAAA
      if (totalHits < Math.ceil(totalTeeth * 0.68)) continue;

      const avgScore = (bestS0 * 3 + score2[i1]! * 3 + bestSY * (yearBoxes + 1)) / totalTeeth;
      if (avgScore > bestGlobalScore) {
        bestGlobalScore = avgScore;
        bestResult = { i0: bestI0, i1, i2: bestI2, p };
      }
    }
  }

  if (!bestResult || bestGlobalScore < 15) return null;

  const { i0, i1, i2, p } = bestResult;
  const centersPx: number[] = [
    xStart + i0 + 0.5 * p,
    xStart + i0 + 1.5 * p,
    xStart + i1 + 0.5 * p,
    xStart + i1 + 1.5 * p,
  ];
  for (let k = 0; k < yearBoxes; k++) {
    centersPx.push(xStart + i2 + (k + 0.5) * p);
  }

  return {
    leftPx: xStart + i0,
    rightPx: xStart + i2 + yearBoxes * p,
    centersPx,
  };
}

/**
 * Aggancia una casellina checkbox `[ ]` al contorno quadrato reale disegnato sulla pagina.
 */
function snapCheckboxSquare(params: {
  ink: Uint8Array;
  width: number;
  height: number;
  xmin: number;
  ymin: number;
  xmax: number;
  ymax: number;
}): { xmin: number; ymin: number; xmax: number; ymax: number } | null {
  const { ink, width, height } = params;
  const cx = Math.round((((params.xmin + params.xmax) / 2) / 1000) * width);
  const cy = Math.round((((params.ymin + params.ymax) / 2) / 1000) * height);
  const maxR = clamp(Math.round(width * 0.022), 12, 32);

  // Cerca i 4 lati del quadratino partendo dal centro o cercando il baricentro dei bordi
  const x0 = clamp(cx - maxR, 2, width - 3);
  const x1 = clamp(cx + maxR, x0 + 6, width - 2);
  const y0 = clamp(cy - maxR, 2, height - 3);
  const y1 = clamp(cy + maxR, y0 + 6, height - 2);

  // Cerca due picchi verticali (lato sinistro e destro del quadratino) distanti tra 7px e 26px
  const minBox = clamp(Math.round(width * 0.007), 6, 12);
  const maxBox = clamp(Math.round(width * 0.022), 15, 30);

  const colSum = new Float32Array(x1 - x0 + 1);
  for (let x = x0; x <= x1; x++) {
    let s = 0;
    for (let y = clamp(cy - 8, y0, y1); y <= clamp(cy + 8, y0, y1); y++) {
      s += ink[y * width + x]!;
    }
    colSum[x - x0] = s;
  }

  const rowSum = new Float32Array(y1 - y0 + 1);
  for (let y = y0; y <= y1; y++) {
    let s = 0;
    for (let x = clamp(cx - 8, x0, x1); x <= clamp(cx + 8, x0, x1); x++) {
      s += ink[y * width + x]!;
    }
    rowSum[y - y0] = s;
  }

  let bestBoxScore = 0;
  let bestRect: { lx: number; rx: number; ty: number; by: number } | null = null;

  for (let sz = minBox; sz <= maxBox; sz++) {
    for (let lx = x0; lx + sz <= x1; lx++) {
      const leftEdge = colSum[lx - x0]!;
      const rightEdge = colSum[lx + sz - x0]!;
      const midCol = colSum[lx + (sz >> 1) - x0]!;
      if (leftEdge < 140 || rightEdge < 140 || midCol > (leftEdge + rightEdge) * 0.35) {
        continue;
      }
      for (let ty = y0; ty + sz <= y1; ty++) {
        const topEdge = rowSum[ty - y0]!;
        const botEdge = rowSum[ty + sz - y0]!;
        const midRow = rowSum[ty + (sz >> 1) - y0]!;
        if (topEdge < 140 || botEdge < 140 || midRow > (topEdge + botEdge) * 0.35) {
          continue;
        }
        const dist = Math.hypot(lx + sz / 2 - cx, ty + sz / 2 - cy);
        const score = leftEdge + rightEdge + topEdge + botEdge - dist * 18;
        if (score > bestBoxScore) {
          bestBoxScore = score;
          bestRect = { lx, rx: lx + sz, ty, by: ty + sz };
        }
      }
    }
  }

  if (!bestRect) return null;
  return {
    xmin: Math.round((bestRect.lx / width) * 1000),
    ymin: Math.round((bestRect.ty / height) * 1000),
    xmax: Math.round((bestRect.rx / width) * 1000),
    ymax: Math.round((bestRect.by / height) * 1000),
  };
}

/**
 * Aggancia tutti i campi overlay di una singola pagina alle linee, tacche `|__|__|`,
 * barre `/` delle date e quadratini `[ ]` reali del PDF.
 */
export function snapPageFieldsToArtwork(
  fields: DetectedPdfField[],
  artwork: PageArtworkData,
): DetectedPdfField[] {
  const { width, height, rgba, textSpans, pageNumber } = artwork;
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return fields;
  }

  const ink = buildInkMap(rgba, width, height);

  return fields.map((field) => {
    if (field.source !== "overlay" || (field.page ?? 1) !== pageNumber) {
      return field;
    }

    let xmin = field.xmin ?? 100;
    let ymin = field.ymin ?? 100;
    let xmax = Math.max(xmin + 8, field.xmax ?? xmin + 100);
    let ymax = Math.max(ymin + 8, field.ymax ?? ymin + 18);

    // 1. CROCETTA [ ]
    if (field.kind === "checkbox") {
      const snappedBox = snapCheckboxSquare({
        ink,
        width,
        height,
        xmin,
        ymin,
        xmax,
        ymax,
      });
      if (snappedBox) {
        return {
          ...field,
          ...snappedBox,
        };
      }
      return field;
    }

    const expectedCombCount =
      field.layout === "comb"
        ? Math.max(
            2,
            Math.min(
              50,
              Math.round(field.boxCount || field.value.trim().length || 16),
            ),
          )
        : guessExpectedCombCount(field);
    const isCombLike = Boolean(expectedCombCount && expectedCombCount >= 2);

    // 2. PROTEZIONE SOVRAPPOSIZIONE ETICHETTE STAMPATE (es. "Data:", "Luogo:", "Cognome:")
    //    + micro-didascalie interne in alto nei box chiusi
    const origBoxW = xmax - xmin;
    let adjacentLabelBaselineY: number | null = null;
    for (const span of textSpans) {
      const cleanStr = span.str.trim();
      if (
        !cleanStr ||
        cleanStr === "/" ||
        cleanStr === "_" ||
        /^[_.\-…\s]+$/.test(cleanStr)
      ) {
        continue;
      }

      // 2A. Didascalia stampata dentro la metà superiore di una cella chiusa (es. "Cognome" in alto a sx)
      const boxHNorm = ymax - ymin;
      if (
        boxHNorm >= 20 &&
        span.xmin >= xmin - 6 &&
        span.xmax <= xmax + 12 &&
        span.ymin >= ymin - 4 &&
        span.ymax <= ymin + Math.max(12, boxHNorm * 0.56) &&
        span.ymax < ymax - 8
      ) {
        ymin = Math.min(ymax - 10, Math.round(span.ymax + 2));
      }

      const sameRow =
        Math.abs(span.baselineY - ymax) <= 15 ||
        (span.ymin < ymax - 2 && span.ymax > ymin + 2);
      if (!sameRow) continue;

      // Se l'etichetta inizia a sinistra o sul bordo sinistro del campo e finisce nella prima metà del campo
      if (
        span.xmin <= xmin + 18 &&
        span.xmax > xmin - 12 &&
        span.xmax < xmin + origBoxW * 0.55
      ) {
        if (span.xmax + 4 > xmin) {
          const nextXmin = Math.round(span.xmax + 4);
          if (isCombLike) {
            // Mai schiacciare i quadretti spingendo xmin senza spostare xmax!
            xmin = nextXmin;
            xmax = Math.max(xmax, xmin + origBoxW);
          } else {
            xmin = Math.min(xmax - 15, nextXmin);
          }
        }
        adjacentLabelBaselineY = span.baselineY;
      }
    }

    // 2B. RILEVAMENTO DIRETTO RIGHE VETTORIALI DI PUNTINI/TRATTINI (es. ".........." o "________")
    if (!isCombLike) {
      const leaderSpan = textSpans.find((span) => {
        const cleanStr = span.str.trim();
        if (!(/[._…]{4,}/.test(cleanStr) || /^[\s._\-…]{5,}$/.test(cleanStr))) {
          return false;
        }
        const overlapsX = span.xmax >= xmin - 10 && span.xmin <= xmax + 15;
        const nearBottom = Math.abs(span.baselineY - ymax) <= 14;
        return overlapsX && nearBottom;
      });
      if (leaderSpan) {
        ymax = Math.round(leaderSpan.baselineY);
        ymin = Math.max(0, ymax - 17);
        if (leaderSpan.xmin > xmin - 12 && leaderSpan.xmin < xmin + 35) {
          xmin = Math.min(xmax - 15, Math.round(leaderSpan.xmin + 1));
        }
        return {
          ...field,
          xmin,
          ymin,
          xmax: Math.max(xmin + 15, xmax),
          ymax,
          snappedToBaseline: true,
        };
      }
    }

    // 3. AGGANCIO VERTICALE ALLA RIGA ORIZZONTALE STAMPATA ("preciso sulla riga")
    const px0 = (xmin / 1000) * width;
    const px1 = (xmax / 1000) * width;
    const pyTop = (ymin / 1000) * height;
    const pyBot = (ymax / 1000) * height;
    const searchMarginY = Math.max(10, Math.round(height * 0.013));

    // Barriere testo nella stessa colonna per impedire salti alla riga sopra o sotto
    const barrierBaselinesPx = textSpans
      .filter((span) => {
        const cleanStr = span.str.trim();
        if (!cleanStr || /^[_.\-…\s]+$/.test(cleanStr)) return false;
        const overlapsCol = span.xmax > xmin + 8 && span.xmin < xmax - 8;
        return overlapsCol;
      })
      .map((span) => (span.baselineY / 1000) * height);

    const minCellFloorPx = pyTop + Math.max(5, (pyBot - pyTop) * 0.45);
    const bottomRule = findHorizontalRuleY({
      ink,
      width,
      height,
      x0: px0,
      x1: px1,
      searchYMin: Math.max(minCellFloorPx, pyBot - searchMarginY * 0.7),
      searchYMax: pyBot + searchMarginY * 0.85,
      targetY: pyBot,
      barrierBaselinesPx,
      minCoverageRatio: 0.22,
    });

    let snappedToBaseline = false;
    let effectiveBotPx = pyBot;
    let effectiveTopPx = pyTop;

    if (bottomRule) {
      effectiveBotPx = bottomRule.y;
      ymax = Math.round((effectiveBotPx / height) * 1000);

      // Verifica se esiste anche una riga superiore (riquadro/quadretti chiusi) tra 10px e 38px sopra
      const minBoxH = Math.max(9, Math.round(height * 0.011));
      const maxBoxH = Math.max(24, Math.round(height * 0.032));
      const topRule = findHorizontalRuleY({
        ink,
        width,
        height,
        x0: px0,
        x1: px1,
        searchYMin: effectiveBotPx - maxBoxH,
        searchYMax: effectiveBotPx - minBoxH,
        targetY: pyTop,
        minCoverageRatio: 0.35,
      });

      if (topRule) {
        effectiveTopPx = topRule.y;
        const candidateYmin = Math.round((effectiveTopPx / height) * 1000);
        // Preserva eventuale spostamento verso il basso dovuto a didascalia interna nella cella
        ymin = Math.max(ymin, candidateYmin);
        snappedToBaseline = false; // Box chiuso: centreremo tra topRule e bottomRule
      } else {
        // Riga aperta o pettine aperto |__|__|: appoggia il testo direttamente sopra bottomRule!
        const stdCapHeightNorm = 18;
        ymin = Math.max(0, ymax - stdCapHeightNorm);
        effectiveTopPx = (ymin / 1000) * height;
        snappedToBaseline = true;
      }
    } else if (adjacentLabelBaselineY !== null) {
      // Nessuna riga disegnata, ma c'è l'etichetta stampata accanto -> usa la sua baseline tipografica esatta!
      ymax = Math.round(adjacentLabelBaselineY);
      ymin = Math.max(0, ymax - 18);
      effectiveBotPx = (ymax / 1000) * height;
      effectiveTopPx = (ymin / 1000) * height;
      snappedToBaseline = true;
    }

    const boxHPx = Math.max(10, effectiveBotPx - effectiveTopPx);
    const padSearchX = Math.max(18, Math.round(width * 0.025));

    // Profilo tacche verticali: se è un comb e Gemini ha sottostimato xmax, estendi la finestra orizzontale
    const tickBandBottom = effectiveBotPx - 2;
    const tickBandTop = Math.max(
      effectiveTopPx + 2,
      effectiveBotPx - Math.max(6, Math.round(boxHPx * 0.6)),
    );
    const maxRealisticSpanPx = isCombLike
      ? expectedCombCount! * width * 0.036
      : px1 - px0;
    const tickData = buildVerticalTickProfile({
      ink,
      width,
      height,
      xMin: px0 - padSearchX,
      xMax: Math.max(px1 + padSearchX, px0 + maxRealisticSpanPx + padSearchX),
      bandYTop: tickBandTop,
      bandYBottom: tickBandBottom,
    });

    // 4. GESTIONE SPECIALE DATE FRAZIONATE `|__|__| / |__|__| / |__|__|__|__` O `____ / ____ / ________`
    if (isDateLikeField(field)) {
      const dateMatch = (field.value ?? "")
        .trim()
        .match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
      const yearBoxes: 4 | 2 =
        dateMatch && dateMatch[3]!.length === 2 ? 2 : 4;

      // 4A. Controlla se ci sono 2 barre "/" vettoriali nel testo della pagina dentro il campo data
      const slashSpans = textSpans
        .filter(
          (s) =>
            s.str.trim() === "/" &&
            s.xmin >= xmin - 12 &&
            s.xmax <= xmax + 25 &&
            Math.abs(s.baselineY - ymax) <= 18,
        )
        .sort((a, b) => a.xmin - b.xmin);

      if (slashSpans.length >= 2) {
        const s1 = slashSpans[0]!;
        const s2 = slashSpans[1]!;
        const midWidth = Math.max(14, s2.xmin - s1.xmax);
        const seg1Left = Math.max(xmin, Math.round(s1.xmin - midWidth * 1.15));
        const seg1Right = Math.max(seg1Left + 10, Math.round(s1.xmin - 2));
        const seg2Left = Math.round(s1.xmax + 2);
        const seg2Right = Math.max(seg2Left + 10, Math.round(s2.xmin - 2));
        const seg3Left = Math.round(s2.xmax + 2);
        const seg3Right = Math.max(
          seg3Left + 16,
          Math.min(
            xmax + 20,
            Math.round(seg3Left + midWidth * (yearBoxes === 4 ? 2.15 : 1.15)),
          ),
        );

        // Rifinisci ciascun segmento con eventuali tacche |__|__| altrimenti dividi equamente il segmento
        const centersForSeg = (sLNorm: number, sRNorm: number, nCells: number) => {
          const sLPx = (sLNorm / 1000) * width;
          const sRPx = (sRNorm / 1000) * width;
          const subTick = buildVerticalTickProfile({
            ink,
            width,
            height,
            xMin: sLPx - 8,
            xMax: sRPx + 8,
            bandYTop: tickBandTop,
            bandYBottom: tickBandBottom,
          });
          const fitted = fitUniformCombTicks({
            xStart: subTick.xStart,
            profile: subTick.profile,
            pageWidth: width,
            boxCount: nCells,
            expectedLeftPx: sLPx,
            expectedRightPx: sRPx,
          });
          if (fitted) {
            return fitted.centersPx.map((cx) =>
              Number(((cx / width) * 1000).toFixed(2)),
            );
          }
          const span = sRNorm - sLNorm;
          return Array.from({ length: nCells }, (_, k) =>
            Number((sLNorm + ((k + 0.5) * span) / nCells).toFixed(2)),
          );
        };

        const cDay = centersForSeg(seg1Left, seg1Right, 2);
        const cMonth = centersForSeg(seg2Left, seg2Right, 2);
        const cYear = centersForSeg(seg3Left, seg3Right, yearBoxes);
        const charPositions = [...cDay, ...cMonth, ...cYear];

        return {
          ...field,
          layout: "comb",
          boxCount: 4 + yearBoxes,
          charPositions,
          xmin: seg1Left,
          ymin,
          xmax: seg3Right,
          ymax,
          snappedToBaseline,
        };
      }

      // 4B. Scansionato o barre "/" disegnate come tracciati: prova il template 2 + gap + 2 + gap + 4 tacche verticali!
      const splitFitted = fitSplitDateCombTicks({
        xStart: tickData.xStart,
        profile: tickData.profile,
        yearBoxes,
        expectedLeftPx: px0,
        expectedRightPx: px1,
      });
      if (splitFitted) {
        return {
          ...field,
          layout: "comb",
          boxCount: 4 + yearBoxes,
          charPositions: splitFitted.centersPx.map((cx) =>
            Number(((cx / width) * 1000).toFixed(2)),
          ),
          xmin: Math.round((splitFitted.leftPx / width) * 1000),
          ymin,
          xmax: Math.round((splitFitted.rightPx / width) * 1000),
          ymax,
          snappedToBaseline,
        };
      }
    }

    // 5. GRIGLIA UNIFORME A QUADRETTI `|__|__|__|...|` (es. Codice Fiscale 16 caselle, CAP 5, IBAN 27, Nome/Cognome a caselle)
    const targetCombCount = expectedCombCount;

    if (targetCombCount && targetCombCount >= 2) {
      const combFitted = fitUniformCombTicks({
        xStart: tickData.xStart,
        profile: tickData.profile,
        pageWidth: width,
        boxCount: targetCombCount,
        expectedLeftPx: px0,
        expectedRightPx: px1,
      });

      if (combFitted) {
        return {
          ...field,
          layout: "comb",
          boxCount: targetCombCount,
          charPositions: combFitted.centersPx.map((cx) =>
            Number(((cx / width) * 1000).toFixed(2)),
          ),
          xmin: Math.round((combFitted.leftPx / width) * 1000),
          ymin,
          xmax: Math.round((combFitted.rightPx / width) * 1000),
          ymax,
          snappedToBaseline,
        };
      }

      // Fallback anti-schiacciamento garantito (anche su scansioni sbiadite senza tacche visibili):
      // impedisci che una griglia da 16+ caselle resti compressa (< 14 unità/casella su scala 0..1000)!
      const currentCellNorm = (xmax - xmin) / targetCombCount;
      if (currentCellNorm < 14) {
        const nextSpan = textSpans
          .filter((s) => {
            const cleanStr = s.str.trim();
            if (!cleanStr || /^[_.\-…/\s]+$/.test(cleanStr)) return false;
            const sameBand =
              Math.abs(s.baselineY - ymax) <= 15 ||
              (s.ymin < ymax - 2 && s.ymax > ymin + 2);
            return sameBand && s.xmin > xmin + 25;
          })
          .sort((a, b) => a.xmin - b.xmin)[0];
        const rightBarrier = nextSpan ? nextSpan.xmin - 4 : 962;
        const expandedXmax = Math.max(
          xmax,
          Math.min(rightBarrier, Math.round(xmin + targetCombCount * 17.5)),
        );
        const spanNorm = Math.max(targetCombCount * 10, expandedXmax - xmin);
        const charPositions = Array.from({ length: targetCombCount }, (_, k) =>
          Number((xmin + ((k + 0.5) * spanNorm) / targetCombCount).toFixed(2)),
        );
        return {
          ...field,
          layout: "comb",
          boxCount: targetCombCount,
          charPositions,
          xmin,
          ymin,
          xmax: xmin + spanNorm,
          ymax,
          snappedToBaseline,
        };
      }
    }

    // 6. CAMPO TESTO NORMALE ("line" o "box") AGGANCIATO ALLA RIGA
    return {
      ...field,
      xmin,
      ymin,
      xmax,
      ymax,
      snappedToBaseline,
    };
  });
}
