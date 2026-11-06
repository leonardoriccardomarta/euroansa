"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { classifyUnknownDocumentAction } from "@/actions/files";
import type { DocumentType } from "@/db/schema";
import { DOCUMENT_TYPE_LABELS } from "@/lib/config/documents";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export function ClassifyUnknownDoc({
  documentId,
  options,
  currentType,
  onClassified,
}: {
  documentId: string;
  /** Tipi checklist tra cui scegliere */
  options: DocumentType[];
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

  if (!options.length) return null;

  const isUnknown = !currentType || currentType === "SCONOSCIUTO";
  const label = isUnknown ? "Classifica…" : "Cambia tipo…";
  const [customText, setCustomText] = useState("");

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
            <option value="">Tipo checklist…</option>
            {options.map((t) => (
              <option key={t} value={t}>
                {DOCUMENT_TYPE_LABELS[t] ?? t}
              </option>
            ))}
            <option value="__CUSTOM__">+ Altra etichetta (es. DELEGA)…</option>
          </select>
          {isCustomMode ? (
            <input
              type="text"
              placeholder="Es. DELEGA"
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
              const targetDocType = isCustomMode
                ? ("SCONOSCIUTO" as DocumentType)
                : (value as DocumentType);
              if (onClassified) {
                onClassified(
                  targetDocType,
                  undefined,
                  isCustomMode ? customText.trim() : undefined,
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
