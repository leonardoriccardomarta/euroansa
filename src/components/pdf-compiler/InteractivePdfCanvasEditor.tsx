"use client";

import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  CheckSquare,
  EyeOff,
  Grid,
  Move,
  PenTool,
  Plus,
  Type as TypeIcon,
} from "lucide-react";
import type { RasterizedPdfPage } from "@/lib/pdf/browser-pdf-rasterizer";
import {
  isCheckboxTruthy,
  normalizeValueForCombBoxes,
  resolveFieldEffectiveFontPt,
  type DetectedPdfField,
  type DetectedSignatureSlot,
  type SignatureRole,
} from "@/lib/pdf/pdf-compiler-engine";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface InteractivePdfCanvasEditorProps {
  pages: RasterizedPdfPage[];
  fields: DetectedPdfField[];
  signatureSlots: DetectedSignatureSlot[];
  selectedItemId: string | null;
  onSelectItem: (id: string | null) => void;
  onFieldsChange: (nextFields: DetectedPdfField[], immediateRender?: boolean) => void;
  onSignatureSlotsChange: (
    nextSlots: DetectedSignatureSlot[],
    immediateRender?: boolean,
  ) => void;
  onApplyAndPreviewPdf: () => void;
  isRendering: boolean;
  signaturePreviews: Partial<Record<SignatureRole, string>>;
  signaturesEnabled?: boolean;
}

type DragState = {
  kind: "field" | "signature";
  id: string;
  mode: "move" | "resize";
  pageEl: HTMLDivElement;
  startClientX: number;
  startClientY: number;
  origXmin: number;
  origYmin: number;
  origXmax: number;
  origYmax: number;
  origCharPositions?: number[];
};

function clampCoord(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

function transformCharPositions(
  origPositions: number[] | undefined,
  origXmin: number,
  origXmax: number,
  nextXmin: number,
  nextXmax: number,
): number[] | undefined {
  if (!origPositions || origPositions.length === 0) return undefined;
  const origSpan = Math.max(1, origXmax - origXmin);
  const nextSpan = Math.max(1, nextXmax - nextXmin);
  return origPositions.map((cx) =>
    Number((nextXmin + ((cx - origXmin) / origSpan) * nextSpan).toFixed(2)),
  );
}

export function InteractivePdfCanvasEditor({
  pages,
  fields,
  signatureSlots,
  selectedItemId,
  onSelectItem,
  onFieldsChange,
  onSignatureSlotsChange,
  onApplyAndPreviewPdf,
  isRendering,
  signaturePreviews,
  signaturesEnabled = false,
}: InteractivePdfCanvasEditorProps) {
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const pageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const manualSeqRef = useRef<number>(1);

  const overlayFields = fields.filter(
    (f) => f.source === "overlay" && f.enabled !== false,
  );
  const activeSignatures = signatureSlots.filter((s) => s.enabled);

  const selectedField =
    overlayFields.find((f) => f.id === selectedItemId) ?? null;
  const selectedSignature =
    activeSignatures.find((s) => s.id === selectedItemId) ?? null;

  function getPagePtDimensions(pg?: RasterizedPdfPage): {
    ptW: number;
    ptH: number;
  } {
    if (pg?.ptWidth && pg.ptWidth > 50 && pg.ptHeight && pg.ptHeight > 50) {
      return { ptW: pg.ptWidth, ptH: pg.ptHeight };
    }
    const isLandscape = pg ? pg.width > pg.height : false;
    return isLandscape
      ? { ptW: 841.89, ptH: 595.28 }
      : { ptW: 595.28, ptH: 841.89 };
  }

  const selectedFieldPageDims = selectedField
    ? getPagePtDimensions(
        pages.find((pg) => pg.pageNumber === (selectedField.page ?? 1)) ??
          pages[0],
      )
    : { ptW: 595.28, ptH: 841.89 };
  const selectedFieldEffectivePt = selectedField
    ? resolveFieldEffectiveFontPt(
        selectedField,
        selectedFieldPageDims.ptW,
        selectedFieldPageDims.ptH,
      )
    : 9.2;

  function updateSingleField(
    fieldId: string,
    patch: Partial<DetectedPdfField>,
    immediateRender = false,
  ) {
    const next = fields.map((f) =>
      f.id === fieldId ? { ...f, ...patch } : f,
    );
    onFieldsChange(next, immediateRender);
  }

  function updateSingleSignature(
    slotId: string,
    patch: Partial<DetectedSignatureSlot>,
    immediateRender = false,
  ) {
    const next = signatureSlots.map((s) =>
      s.id === slotId ? { ...s, ...patch } : s,
    );
    onSignatureSlotsChange(next, immediateRender);
  }

  function handlePointerDownItem(
    e: React.PointerEvent<HTMLElement>,
    params: {
      kind: "field" | "signature";
      id: string;
      mode: "move" | "resize";
      pageNumber: number;
      xmin: number;
      ymin: number;
      xmax: number;
      ymax: number;
      charPositions?: number[];
    },
  ) {
    e.stopPropagation();
    e.preventDefault();
    onSelectItem(params.id);

    const pageEl = pageRefs.current[params.pageNumber];
    if (!pageEl) return;

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      kind: params.kind,
      id: params.id,
      mode: params.mode,
      pageEl,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origXmin: params.xmin,
      origYmin: params.ymin,
      origXmax: params.xmax,
      origYmax: params.ymax,
      origCharPositions: params.charPositions,
    };
    setActiveDragId(params.id);
  }

  function handlePointerMoveItem(e: React.PointerEvent<HTMLElement>) {
    const st = dragRef.current;
    if (!st) return;

    const rect = st.pageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxNorm = ((e.clientX - st.startClientX) / rect.width) * 1000;
    const dyNorm = ((e.clientY - st.startClientY) / rect.height) * 1000;

    const w = st.origXmax - st.origXmin;
    const h = st.origYmax - st.origYmin;

    let nextXmin = st.origXmin;
    let nextYmin = st.origYmin;
    let nextXmax = st.origXmax;
    let nextYmax = st.origYmax;

    if (st.mode === "move") {
      nextXmin = clampCoord(st.origXmin + dxNorm, 0, Math.max(0, 1000 - w));
      nextYmin = clampCoord(st.origYmin + dyNorm, 0, Math.max(0, 1000 - h));
      nextXmax = clampCoord(nextXmin + w, nextXmin + 8, 1000);
      nextYmax = clampCoord(nextYmin + h, nextYmin + 8, 1000);
    } else {
      nextXmax = clampCoord(st.origXmax + dxNorm, st.origXmin + 12, 1000);
      nextYmax = clampCoord(st.origYmax + dyNorm, st.origYmin + 10, 1000);
    }

    if (st.kind === "field") {
      updateSingleField(st.id, {
        xmin: nextXmin,
        ymin: nextYmin,
        xmax: nextXmax,
        ymax: nextYmax,
        snappedToBaseline: false,
        charPositions: transformCharPositions(
          st.origCharPositions,
          st.origXmin,
          st.origXmax,
          nextXmin,
          nextXmax,
        ),
      });
    } else {
      updateSingleSignature(st.id, {
        xmin: nextXmin,
        ymin: nextYmin,
        xmax: nextXmax,
        ymax: nextYmax,
        offsetXPt: 0,
        offsetYPt: 0,
      });
    }
  }

  function handlePointerUpItem(e: React.PointerEvent<HTMLElement>) {
    if (!dragRef.current) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    dragRef.current = null;
    setActiveDragId(null);
  }

  function nudgeSelected(dx: number, dy: number) {
    if (selectedField) {
      const xmin = selectedField.xmin ?? 100;
      const ymin = selectedField.ymin ?? 100;
      const xmax = selectedField.xmax ?? 300;
      const ymax = selectedField.ymax ?? 120;
      const w = xmax - xmin;
      const h = ymax - ymin;
      const nx = clampCoord(xmin + dx, 0, 1000 - w);
      const ny = clampCoord(ymin + dy, 0, 1000 - h);
      updateSingleField(selectedField.id, {
        xmin: nx,
        ymin: ny,
        xmax: nx + w,
        ymax: ny + h,
        charPositions: transformCharPositions(
          selectedField.charPositions,
          xmin,
          xmax,
          nx,
          nx + w,
        ),
      });
    } else if (selectedSignature) {
      const w = selectedSignature.xmax - selectedSignature.xmin;
      const h = selectedSignature.ymax - selectedSignature.ymin;
      const nx = clampCoord(selectedSignature.xmin + dx, 0, 1000 - w);
      const ny = clampCoord(selectedSignature.ymin + dy, 0, 1000 - h);
      updateSingleSignature(selectedSignature.id, {
        xmin: nx,
        ymin: ny,
        xmax: nx + w,
        ymax: ny + h,
        offsetXPt: 0,
        offsetYPt: 0,
      });
    }
  }

  function addCustomOverlayField(preset: "text" | "comb" | "checkbox") {
    const targetPage =
      selectedField?.page ?? selectedSignature?.page ?? pages[0]?.pageNumber ?? 1;
    const seq = manualSeqRef.current;
    manualSeqRef.current += 1;
    const id = `manual_ov_${fields.length + 1}_${seq}`;
    const newField: DetectedPdfField =
      preset === "checkbox"
        ? {
            id,
            label: "Crocetta Manuale",
            category: "Crocette & Consensi",
            kind: "checkbox",
            layout: "box",
            source: "overlay",
            value: "true",
            enabled: true,
            page: targetPage,
            xmin: 120,
            ymin: 220,
            xmax: 138,
            ymax: 238,
          }
        : preset === "comb"
          ? {
              id,
              label: "Campo a caselle",
              category: "Richiedente",
              kind: "text",
              layout: "comb",
              boxCount: 16,
              source: "overlay",
              value: "",
              enabled: true,
              page: targetPage,
              xmin: 150,
              ymin: 250,
              xmax: 520,
              ymax: 274,
            }
          : {
              id,
              label: "Testo Manuale",
              category: "Richiedente",
              kind: "text",
              layout: "line",
              source: "overlay",
              value: "",
              enabled: true,
              page: targetPage,
              xmin: 150,
              ymin: 200,
              xmax: 420,
              ymax: 220,
            };

    onFieldsChange([...fields, newField], false);
    onSelectItem(id);
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Barra strumenti fissa di posizionamento campi */}
      <div className="sticky top-2 z-30 space-y-2.5 rounded-xl border border-primary-200 bg-white/95 p-3 shadow-md backdrop-blur-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-lg bg-primary-50 px-2.5 py-1 font-bold text-primary-800">
              <Move className="h-3.5 w-3.5 text-primary-600" />
              Trascina i campi sul modulo e regola la larghezza dal bordo destro (↔)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => addCustomOverlayField("text")}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3 w-3" />
              Testo
            </button>
            <button
              type="button"
              onClick={() => addCustomOverlayField("comb")}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
            >
              <Grid className="h-3 w-3" />+ Caselle
            </button>
            <button
              type="button"
              onClick={() => addCustomOverlayField("checkbox")}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <CheckSquare className="h-3 w-3" />+ Crocetta
            </button>
            <Button
              type="button"
              size="sm"
              disabled={isRendering}
              onClick={onApplyAndPreviewPdf}
              className="h-7 gap-1 bg-emerald-600 px-3 text-[11px] font-bold text-white hover:bg-emerald-700"
            >
              <Check className="h-3.5 w-3.5" />
              Conferma Posizioni & Genera PDF
            </Button>
          </div>
        </div>

        {/* Controlli contestuali per l'elemento selezionato */}
        {selectedField ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-xs">
            <span className="max-w-[160px] truncate font-bold text-slate-900">
              {selectedField.label}:
            </span>

            {selectedField.kind === "checkbox" ? (
              <button
                type="button"
                onClick={() =>
                  updateSingleField(selectedField.id, {
                    value: isCheckboxTruthy(selectedField.value)
                      ? "false"
                      : "true",
                  })
                }
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[11px] font-bold",
                  isCheckboxTruthy(selectedField.value)
                    ? "border-primary-600 bg-primary-600 text-white"
                    : "border-slate-300 bg-white text-slate-700",
                )}
              >
                {isCheckboxTruthy(selectedField.value)
                  ? "Barrata [X]"
                  : "Vuota [ ]"}
              </button>
            ) : (
              <>
                <input
                  type="text"
                  value={selectedField.value}
                  onChange={(e) =>
                    updateSingleField(selectedField.id, {
                      value: e.target.value,
                    })
                  }
                  placeholder="Scrivi valore..."
                  className="h-7 min-w-[140px] flex-1 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium text-slate-900 focus:border-primary-500 focus:outline-none"
                />

                {/* Toggle Testo normale vs Campo a Caselle */}
                <button
                  type="button"
                  onClick={() => {
                    const isCurrentlyComb =
                      selectedField.layout === "comb" ||
                      Boolean(
                        selectedField.boxCount && selectedField.boxCount >= 2,
                      );
                    if (isCurrentlyComb) {
                      updateSingleField(selectedField.id, {
                        layout: "line",
                        boxCount: undefined,
                        charPositions: undefined,
                      });
                    } else {
                      const guessedCount = Math.max(
                        2,
                        Math.min(
                          35,
                          selectedField.value.trim().length || 16,
                        ),
                      );
                      updateSingleField(selectedField.id, {
                        layout: "comb",
                        boxCount: guessedCount,
                        charPositions: undefined,
                      });
                    }
                  }}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition",
                    selectedField.layout === "comb" ||
                      (selectedField.boxCount && selectedField.boxCount >= 2)
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
                  )}
                  title="Distribuisci un carattere al centro di ciascuna casella (es. Codice Fiscale, Data, IBAN)"
                >
                  {selectedField.layout === "comb" ||
                  (selectedField.boxCount && selectedField.boxCount >= 2) ? (
                    <>
                      <Grid className="h-3.5 w-3.5" />
                      Caselle ON
                    </>
                  ) : (
                    <>
                      <TypeIcon className="h-3.5 w-3.5" />
                      Usa Caselle
                    </>
                  )}
                </button>

                {/* Stepper numero caselle */}
                {selectedField.layout === "comb" ||
                (selectedField.boxCount && selectedField.boxCount >= 2) ? (
                  <div className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-[11px] font-bold text-indigo-900">
                    <span>Caselle:</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSingleField(selectedField.id, {
                          layout: "comb",
                          boxCount: Math.max(
                            2,
                            (selectedField.boxCount || 16) - 1,
                          ),
                          charPositions: undefined,
                        })
                      }
                      className="rounded bg-white px-1.5 py-0.5 shadow-2xs hover:bg-indigo-100"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      min={2}
                      max={50}
                      value={selectedField.boxCount || 16}
                      onChange={(e) =>
                        updateSingleField(selectedField.id, {
                          layout: "comb",
                          boxCount: Math.max(
                            2,
                            Math.min(50, Number(e.target.value) || 2),
                          ),
                          charPositions: undefined,
                        })
                      }
                      className="w-10 rounded border border-indigo-200 bg-white px-1 text-center text-xs font-bold"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateSingleField(selectedField.id, {
                          layout: "comb",
                          boxCount: Math.min(
                            50,
                            (selectedField.boxCount || 16) + 1,
                          ),
                          charPositions: undefined,
                        })
                      }
                      className="rounded bg-white px-1.5 py-0.5 shadow-2xs hover:bg-indigo-100"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const cnt = Math.max(
                          2,
                          Math.min(50, selectedField.boxCount || 16),
                        );
                        const xmin = selectedField.xmin ?? 100;
                        const curXmax = selectedField.xmax ?? xmin + cnt * 17.5;
                        const cellW = (curXmax - xmin) / cnt;
                        const nextXmax =
                          cellW < 14
                            ? Math.min(965, Math.round(xmin + cnt * 17.5))
                            : curXmax;
                        const span = Math.max(cnt * 8, nextXmax - xmin);
                        const charPositions = Array.from({ length: cnt }, (_, k) =>
                          Number((xmin + ((k + 0.5) * span) / cnt).toFixed(2)),
                        );
                        updateSingleField(selectedField.id, {
                          layout: "comb",
                          boxCount: cnt,
                          xmin,
                          xmax: xmin + span,
                          charPositions,
                        });
                      }}
                      title="Distribuisci uniformemente i caratteri nelle caselle"
                      className="ml-1 rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-indigo-700"
                    >
                      Allinea caselle
                    </button>
                  </div>
                ) : null}
              </>
            )}

            {/* Font size stepper (aggiornamento visivo live 1:1 sulla pagina PDF) */}
            <div className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700">
              <span>Pt:</span>
              <button
                type="button"
                onClick={() =>
                  updateSingleField(selectedField.id, {
                    fontSize: Math.max(
                      5.5,
                      Number((selectedFieldEffectivePt - 0.5).toFixed(1)),
                    ),
                  })
                }
                className="rounded bg-white px-1.5 hover:bg-slate-200"
              >
                -
              </button>
              <span className="min-w-[28px] text-center font-mono">
                {selectedFieldEffectivePt.toFixed(1)}
              </span>
              <button
                type="button"
                onClick={() =>
                  updateSingleField(selectedField.id, {
                    fontSize: Math.min(
                      24,
                      Number((selectedFieldEffectivePt + 0.5).toFixed(1)),
                    ),
                  })
                }
                className="rounded bg-white px-1.5 hover:bg-slate-200"
              >
                +
              </button>
            </div>

            {/* Micro-spostamento frecce */}
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => nudgeSelected(-2, 0)}
                title="Sposta a sinistra"
                className="rounded p-1 hover:bg-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nudgeSelected(0, -2)}
                title="Sposta in alto"
                className="rounded p-1 hover:bg-white"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nudgeSelected(0, 2)}
                title="Sposta in basso"
                className="rounded p-1 hover:bg-white"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nudgeSelected(2, 0)}
                title="Sposta a destra"
                className="rounded p-1 hover:bg-white"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                updateSingleField(selectedField.id, { enabled: false });
                onSelectItem(null);
              }}
              title="Disattiva questo spazio"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 text-[11px] font-semibold text-red-700 hover:bg-red-100"
            >
              <EyeOff className="h-3 w-3" />
              Nascondi
            </button>
          </div>
        ) : selectedSignature ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-purple-900">
              <PenTool className="h-3.5 w-3.5 text-purple-600" />
              {selectedSignature.label} (trascina il riquadro o allargalo dall&apos;angolo in basso a destra)
            </span>
            <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => nudgeSelected(-3, 0)}
                className="rounded p-1 hover:bg-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nudgeSelected(0, -3)}
                className="rounded p-1 hover:bg-white"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nudgeSelected(0, 3)}
                className="rounded p-1 hover:bg-white"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => nudgeSelected(3, 0)}
                className="rounded p-1 hover:bg-white"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <p className="border-t border-slate-100 pt-1.5 text-[11px] text-slate-500">
            Clicca qualsiasi testo, campo a caselle o crocetta
            {signaturesEnabled ? " (o spazio firma)" : ""} sulla pagina qui
            sotto per spostarlo, ridimensionarlo o attivare la modalità{" "}
            <strong>Caselle</strong>.
          </p>
        )}
      </div>

      {/* Pagine PDF interattive */}
      <div
        onClick={() => onSelectItem(null)}
        className="max-h-[820px] space-y-5 overflow-y-auto rounded-2xl border border-slate-300 bg-slate-800 p-3 sm:p-5"
      >
        {pages.map((p) => {
          const { ptW: pagePtW, ptH: pagePtH } = getPagePtDimensions(p);
          const pageFields = overlayFields.filter(
            (f) => (f.page ?? 1) === p.pageNumber,
          );
          const pageSigs = signaturesEnabled
            ? activeSignatures.filter((s) => (s.page ?? 1) === p.pageNumber)
            : [];

          return (
            <div key={p.pageNumber} className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                <span>Pagina {p.pageNumber}</span>
                <span>
                  {pageFields.length} campi
                  {signaturesEnabled ? ` · ${pageSigs.length} firme` : ""}
                </span>
              </div>

              <div
                ref={(el) => {
                  pageRefs.current[p.pageNumber] = el;
                }}
                className="relative mx-auto w-full select-none overflow-hidden rounded-md bg-white shadow-xl"
                style={{
                  aspectRatio: `${p.width} / ${p.height}`,
                  containerType: "inline-size",
                }}
              >
                {/* Sfondo pagina PDF nitido 1:1 */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.dataUrl}
                  alt={`Pagina ${p.pageNumber}`}
                  draggable={false}
                  className="pointer-events-none block h-full w-full select-none"
                />

                {/* Overlay Campi Testo, Caselle e Crocette */}
                {pageFields.map((field) => {
                  const xmin = field.xmin ?? 100;
                  const ymin = field.ymin ?? 100;
                  const xmax = Math.max(xmin + 10, field.xmax ?? xmin + 120);
                  const ymax = Math.max(ymin + 10, field.ymax ?? ymin + 22);
                  const isSelected = selectedItemId === field.id;
                  const isDragging = activeDragId === field.id;
                  const hasCharPos = Boolean(
                    field.charPositions && field.charPositions.length >= 2,
                  );
                  const isComb =
                    field.kind !== "checkbox" &&
                    (hasCharPos ||
                      field.layout === "comb" ||
                      Boolean(field.boxCount && field.boxCount >= 2));
                  const combCount = isComb
                    ? hasCharPos
                      ? field.charPositions!.length
                      : Math.max(
                          2,
                          Math.min(
                            50,
                            Math.round(
                              field.boxCount || field.value.trim().length || 16,
                            ),
                          ),
                        )
                    : 0;
                  const combChars = isComb
                    ? Array.from(
                        normalizeValueForCombBoxes(
                          field.value,
                          combCount,
                          field.label,
                        ),
                      )
                    : [];
                  const effectiveFontPt = resolveFieldEffectiveFontPt(
                    field,
                    pagePtW,
                    pagePtH,
                  );
                  const liveFontSizeCss = `calc(${effectiveFontPt.toFixed(2)} * 100cqw / ${pagePtW.toFixed(2)})`;
                  const liveMinHeightCss = `calc(${(effectiveFontPt * 1.24).toFixed(2)} * 100cqw / ${pagePtW.toFixed(2)})`;

                  return (
                    <div
                      key={field.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectItem(field.id);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (field.kind === "checkbox") {
                          updateSingleField(field.id, {
                            value: isCheckboxTruthy(field.value)
                              ? "false"
                              : "true",
                          });
                        }
                      }}
                      onPointerDown={(e) =>
                        handlePointerDownItem(e, {
                          kind: "field",
                          id: field.id,
                          mode: "move",
                          pageNumber: p.pageNumber,
                          xmin,
                          ymin,
                          xmax,
                          ymax,
                          charPositions: field.charPositions,
                        })
                      }
                      onPointerMove={handlePointerMoveItem}
                      onPointerUp={handlePointerUpItem}
                      title={`${field.label}${isComb ? ` (${combCount} caselle — trascina o allarga da destra ↔)` : ""}`}
                      style={{
                        left: `${xmin / 10}%`,
                        top: `${ymin / 10}%`,
                        width: `${(xmax - xmin) / 10}%`,
                        height: `${(ymax - ymin) / 10}%`,
                        minHeight: liveMinHeightCss,
                      }}
                      className={cn(
                        "group absolute flex touch-none cursor-grab items-center overflow-visible transition-shadow active:cursor-grabbing",
                        isComb
                          ? "border border-indigo-600/80 bg-indigo-500/12"
                          : field.kind === "checkbox"
                            ? "justify-center border border-emerald-600/85 bg-emerald-500/15"
                            : "border border-primary-600/75 bg-primary-500/12",
                        isSelected
                          ? "z-20 ring-2 ring-amber-400 shadow-md bg-amber-200/25"
                          : "z-10 hover:ring-1 hover:ring-primary-500",
                        isDragging ? "opacity-90" : "",
                      )}
                    >
                      {/* Etichetta flottante quando selezionato */}
                      {isSelected ? (
                        <span className="pointer-events-none absolute -top-5 left-0 z-30 whitespace-nowrap rounded bg-slate-900 px-1.5 py-0.5 text-[9px] font-bold text-white shadow">
                          {field.label}
                          {isComb ? ` · ${combCount} caselle` : ""}
                          {` · ${effectiveFontPt.toFixed(1)}pt`}
                        </span>
                      ) : null}

                      {field.kind === "checkbox" ? (
                        <span
                          style={{
                            fontSize: liveFontSizeCss,
                            lineHeight: 1,
                          }}
                          className="pointer-events-none select-none font-black leading-none text-slate-950"
                        >
                          {isCheckboxTruthy(field.value) ? "X" : ""}
                        </span>
                      ) : isComb && hasCharPos ? (
                        <div className="pointer-events-none relative h-full w-full overflow-visible">
                          {field.charPositions!.map((cx, cIdx) => {
                            const relPct =
                              ((cx - xmin) / Math.max(1, xmax - xmin)) * 100;
                            return (
                              <span
                                key={cIdx}
                                style={{
                                  left: `${relPct}%`,
                                  transform: "translateX(-50%)",
                                  fontSize: liveFontSizeCss,
                                  lineHeight: 1.05,
                                }}
                                className="absolute top-0 bottom-0 flex items-center justify-center font-sans font-bold leading-none text-slate-950"
                              >
                                {combChars[cIdx] ?? ""}
                              </span>
                            );
                          })}
                        </div>
                      ) : isComb ? (
                        <div
                          className="pointer-events-none grid h-full w-full items-center overflow-visible"
                          style={{
                            gridTemplateColumns: `repeat(${combCount}, minmax(0, 1fr))`,
                          }}
                        >
                          {Array.from({ length: combCount }).map((_, cIdx) => (
                            <span
                              key={cIdx}
                              style={{
                                fontSize: liveFontSizeCss,
                                lineHeight: 1.05,
                              }}
                              className={cn(
                                "flex h-full items-center justify-center font-sans font-bold leading-none text-slate-950",
                                cIdx < combCount - 1
                                  ? "border-r border-dashed border-indigo-500/65"
                                  : "",
                              )}
                            >
                              {combChars[cIdx] ?? ""}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span
                          style={{
                            fontSize: liveFontSizeCss,
                            lineHeight: 1.08,
                          }}
                          className="pointer-events-none overflow-visible whitespace-nowrap px-0.5 font-sans font-semibold leading-none text-slate-950"
                        >
                          {field.value || (
                            <span className="italic text-slate-400">
                              {field.label}
                            </span>
                          )}
                        </span>
                      )}

                      {/* Maniglia destra/angolo per allargare o stringere */}
                      <div
                        onPointerDown={(e) =>
                          handlePointerDownItem(e, {
                            kind: "field",
                            id: field.id,
                            mode: "resize",
                            pageNumber: p.pageNumber,
                            xmin,
                            ymin,
                            xmax,
                            ymax,
                            charPositions: field.charPositions,
                          })
                        }
                        onPointerMove={handlePointerMoveItem}
                        onPointerUp={handlePointerUpItem}
                        title="Trascina per regolare la larghezza del campo"
                        className={cn(
                          "absolute -right-1.5 top-0 bottom-0 w-3 touch-none cursor-ew-resize rounded-r transition",
                          isSelected || isComb
                            ? "bg-indigo-600/80 hover:bg-amber-500"
                            : "bg-transparent group-hover:bg-primary-600/70",
                        )}
                      />
                    </div>
                  );
                })}

                {/* Overlay Spazi Firma */}
                {pageSigs.map((slot) => {
                  const isSelected = selectedItemId === slot.id;
                  const sigImgUrl = signaturePreviews[slot.role];
                  return (
                    <div
                      key={slot.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectItem(slot.id);
                      }}
                      onPointerDown={(e) =>
                        handlePointerDownItem(e, {
                          kind: "signature",
                          id: slot.id,
                          mode: "move",
                          pageNumber: p.pageNumber,
                          xmin: slot.xmin,
                          ymin: slot.ymin,
                          xmax: slot.xmax,
                          ymax: slot.ymax,
                        })
                      }
                      onPointerMove={handlePointerMoveItem}
                      onPointerUp={handlePointerUpItem}
                      style={{
                        left: `${slot.xmin / 10}%`,
                        top: `${slot.ymin / 10}%`,
                        width: `${Math.max(3, (slot.xmax - slot.xmin) / 10)}%`,
                        height: `${Math.max(2, (slot.ymax - slot.ymin) / 10)}%`,
                      }}
                      className={cn(
                        "group absolute flex touch-none cursor-grab items-center justify-center border-2 border-dashed border-purple-600/80 bg-purple-500/10 active:cursor-grabbing",
                        isSelected
                          ? "z-20 ring-2 ring-amber-400 shadow-md"
                          : "z-10",
                      )}
                    >
                      {sigImgUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={sigImgUrl}
                          alt={slot.label}
                          draggable={false}
                          className="pointer-events-none max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <span className="pointer-events-none truncate px-1 text-[9px] font-bold text-purple-900">
                          {slot.label}
                        </span>
                      )}

                      <div
                        onPointerDown={(e) =>
                          handlePointerDownItem(e, {
                            kind: "signature",
                            id: slot.id,
                            mode: "resize",
                            pageNumber: p.pageNumber,
                            xmin: slot.xmin,
                            ymin: slot.ymin,
                            xmax: slot.xmax,
                            ymax: slot.ymax,
                          })
                        }
                        onPointerMove={handlePointerMoveItem}
                        onPointerUp={handlePointerUpItem}
                        className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 touch-none cursor-nwse-resize rounded-full bg-purple-600 shadow"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
