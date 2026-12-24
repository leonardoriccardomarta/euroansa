"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadFilesDirectToR2 } from "@/lib/storage/direct-upload";
import { toast } from "sonner";

export function DocumentUpload({ applicationId }: { applicationId: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [progressText, setProgressText] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    startTransition(async () => {
      try {
        const res = await uploadFilesDirectToR2({
          applicationId,
          files,
          onProgress: (txt) => setProgressText(txt),
        });
        if (res.count > 0) {
          toast.success(
            `${res.count} ${res.count === 1 ? "documento caricato e smistato" : "documenti caricati e smistati"}`,
          );
        }
        if (res.errors.length > 0) {
          toast.error(
            res.errors.slice(0, 2).join("; ") +
              (res.errors.length > 2 ? ` (+${res.errors.length - 2})` : ""),
          );
        } else if (res.count === 0) {
          toast.message("Nessun nuovo documento elaborato");
        }
        router.refresh();
      } catch {
        toast.error("Caricamento non riuscito. Riprova");
        router.refresh();
      } finally {
        setProgressText(null);
      }
    });
  }

  return (
    <div
      data-tour="tour-upload"
      className={`rounded-xl border-2 border-dashed p-5 text-center transition ${
        dragOver
          ? "border-primary-600 bg-primary-50"
          : "border-slate-300 bg-slate-50/70"
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        handleFiles(e.dataTransfer.files);
      }}
    >
      <p className="text-sm font-medium text-slate-800">
        Trascina qui i documenti del cliente (anche più file insieme)
      </p>
      <p className="mt-1 mb-3 text-xs text-slate-500">
        PDF o immagini (JPG, PNG) — vengono rinominati e inseriti automaticamente nella sottocartella giusta
      </p>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,image/*"
        className="hidden"
        onChange={(e) => {
          const list = e.target.files;
          handleFiles(list);
          e.target.value = "";
        }}
      />
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        className="min-h-10 cursor-pointer gap-2 rounded-lg bg-white font-semibold active:scale-95"
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="h-4 w-4 text-primary-600" />
        {pending ? progressText || "Caricamento..." : "Seleziona documenti"}
      </Button>
    </div>
  );
}
