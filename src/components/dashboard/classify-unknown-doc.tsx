"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { classifyUnknownDocumentAction } from "@/actions/files";
import type { DocumentType } from "@/db/schema";
import {
  BANCA_DOCUMENT_LABELS,
  BANCA_DOCUMENT_OPTIONS,
  DOCUMENT_TYPE_LABELS,
  EUROANSA_DOCUMENT_LABELS,
  EUROANSA_DOCUMENT_OPTIONS,
  isBancaFolder,
  isEuroansaFolder,
} from "@/lib/config/documents";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function ClassifyUnknownDoc({
  documentId,
  options,
  currentFolder,
  officeFolderName,
  currentType,
  onClassified,
}: {
  documentId: string;
  /** Tipi checklist tra cui scegliere */
  options: DocumentType[];
  currentFolder?: string;
  officeFolderName?: string;
  /** Se già tipizzato → bottone "Cambia tipo" */
  currentType?: DocumentType | null;
  onClassified?: (
    newType: DocumentType,
    newFileName?: string,
    customLabel?: string,
  ) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [customText, setCustomText] = useState("");

  const isBanca = isBancaFolder(currentFolder);
  const isEuro = isEuroansaFolder(currentFolder, officeFolderName);
  const isEuroansaHistoricalFolder =
    currentFolder?.trim().toUpperCase() === "EUROANSA";

  if (!options.length && !isBanca && !isEuro) return null;

  const isUnknown = !currentType || currentType === "SCONOSCIUTO";
  const label = isUnknown ? "Classifica…" : "Cambia tipo…";

  const isCustomMode = value === "__CUSTOM__";
  const canConfirm = isCustomMode ? customText.trim().length > 0 : Boolean(value);

  return (
    <div className="mt-2">
      {!open ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 text-xs"
          onClick={() => {
            setValue("");
            setCustomText("");
            setOpen(true);
          }}
        >
          {label}
        </Button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="h-8 max-w-[220px] rounded-md border border-slate-200 bg-white px-2 text-xs"
            disabled={pending}
          >
            {isBanca ? (
              <>
                <option value="">Tipo banca…</option>
                {BANCA_DOCUMENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Altra etichetta banca…</option>
              </>
            ) : isEuro ? (
              <>
                <option value="">
                  {isEuroansaHistoricalFolder
                    ? "Tipo Euroansa…"
                    : "Tipo modulo studio…"}
                </option>
                {EUROANSA_DOCUMENT_OPTIONS.filter(
                  (opt) =>
                    isEuroansaHistoricalFolder ||
                    opt.value !== "Youdomus_Adeguata_Verifica",
                ).map((opt) => {
                  const displayLabel =
                    opt.value === "Modulo_Euroansa" &&
                    !isEuroansaHistoricalFolder
                      ? "Modulo Generico Studio"
                      : opt.label;
                  return (
                    <option key={opt.value} value={opt.value}>
                      {displayLabel}
                    </option>
                  );
                })}
                <option value="__CUSTOM__">
                  {isEuroansaHistoricalFolder
                    ? "+ Altra etichetta Euroansa…"
                    : "+ Altra etichetta modulo studio…"}
                </option>
              </>
            ) : (
              <>
                <option value="">Tipo checklist…</option>
                {options.map((t) => (
                  <option key={t} value={t}>
                    {DOCUMENT_TYPE_LABELS[t] ?? t}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Altra etichetta (es. DELEGA)…</option>
              </>
            )}
          </select>
          {isCustomMode ? (
            <input
              type="text"
              placeholder={isBanca ? "Es. DELIBERA BPER" : isEuro ? "Es. MODULO AVC" : "Es. DELEGA"}
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              className="h-8 w-36 rounded-md border border-slate-200 bg-white px-2 text-xs uppercase"
              disabled={pending}
              autoFocus
            />
          ) : null}
          <Button
            type="button"
            size="sm"
            className="h-8 bg-primary-600 text-xs hover:bg-primary-700"
            disabled={pending || !canConfirm}
            onClick={() => {
              const typeToSubmit = isCustomMode ? customText.trim() : value;
              const targetDocType = (isCustomMode || isBanca || isEuro)
                ? ("SCONOSCIUTO" as DocumentType)
                : (value as DocumentType);
              const labelToDisplay = isCustomMode
                ? customText.trim()
                : isBanca
                  ? (BANCA_DOCUMENT_LABELS[value] ?? value)
                  : isEuro
                    ? (EUROANSA_DOCUMENT_LABELS[value] ?? value)
                    : undefined;

              if (onClassified) {
                onClassified(
                  targetDocType,
                  undefined,
                  labelToDisplay,
                );
              }
              startTransition(async () => {
                const res = await classifyUnknownDocumentAction(
                  documentId,
                  typeToSubmit,
                  isCustomMode,
                );
                if ("error" in res) {
                  if (onClassified && currentType) {
                    onClassified(currentType);
                  }
                  toast.error(res.error);
                  return;
                }
                toast.success(
                  res.renamedFileName
                    ? `Aggiornato · ${res.renamedFileName}`
                    : "Tipo aggiornato",
                );
                if (onClassified && (res.renamedFileName || res.customLabel)) {
                  onClassified(
                    targetDocType,
                    res.renamedFileName,
                    res.customLabel,
                  );
                }
                setOpen(false);
                if (!onClassified) {
                  router.refresh();
                }
              });
            }}
          >
            {pending ? "…" : "Conferma"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            disabled={pending}
            onClick={() => {
              setOpen(false);
              setValue("");
              setCustomText("");
            }}
          >
            Annulla
          </Button>
        </div>
      )}
    </div>
  );
}
