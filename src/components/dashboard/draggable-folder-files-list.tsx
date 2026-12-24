"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { GripVertical } from "lucide-react";
import type { Document } from "@/db/schema";
import { DOCUMENT_TYPE_LABELS } from "@/lib/config/documents";
import { isLegacyDriveKey } from "@/lib/storage/paths";
import { reorderDocumentsAction } from "@/actions/files";
import { DocumentFileRow } from "@/components/dashboard/file-browser-actions";
import { EditCustomLabelDialog } from "@/components/dashboard/edit-custom-label-dialog";
import { toast } from "sonner";

export function DraggableFolderFilesList({
  applicationId,
  folderName,
  initialDocuments,
  availableFolders,
}: {
  applicationId: string;
  folderName: string;
  initialDocuments: Document[];
  availableFolders: string[];
}) {
  const router = useRouter();
  const [docs, setDocs] = useState<Document[]>(initialDocuments);
  const [prevInitialDocs, setPrevInitialDocs] = useState(initialDocuments);
  if (prevInitialDocs !== initialDocuments) {
    setPrevInitialDocs(initialDocuments);
    setDocs(initialDocuments);
  }
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const hasPendingAnalysis = docs.some(
    (d) => d.analysisStatus === "pending" || d.analysisStatus === "processing",
  );

  useEffect(() => {
    if (!hasPendingAnalysis) return;
    const timer = window.setInterval(() => {
      router.refresh();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [hasPendingAnalysis, router]);

  const handleDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.setData("text/plain", id);
    setDraggedId(id);
  };

  const handleDragOver = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    if (dragOverId !== id) {
      setDragOverId(id);
    }
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    setDragOverId(null);
    const sourceId = draggedId || e.dataTransfer.getData("text/plain");
    setDraggedId(null);

    if (!sourceId || sourceId === targetId) return;

    const sourceIdx = docs.findIndex((d) => d.id === sourceId);
    const targetIdx = docs.findIndex((d) => d.id === targetId);
    if (sourceIdx === -1 || targetIdx === -1) return;

    const reordered = [...docs];
    const [moved] = reordered.splice(sourceIdx, 1);
    reordered.splice(targetIdx, 0, moved);

    setDocs(reordered);

    startTransition(async () => {
      const ids = reordered.map((d) => d.id);
      const res = await reorderDocumentsAction(applicationId, folderName, ids);
      if (res && "error" in res && res.error) {
        toast.error(res.error);
      } else {
        toast.success("Ordine file aggiornato");
      }
    });
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  if (docs.length === 0) {
    return <p className="text-sm text-slate-500">Cartella vuota.</p>;
  }

  return (
    <div className="space-y-1">
      {docs.map((doc) => {
        const isDragging = draggedId === doc.id;
        const isDragOver = dragOverId === doc.id;
        const labelText =
          doc.customLabel || DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType;
        const statusSuffix =
          doc.analysisStatus === "pending" || doc.analysisStatus === "processing"
            ? ", in analisi…"
            : doc.isValid
              ? ""
              : ", da verificare";

        return (
          <div
            key={doc.id}
            draggable
            onDragStart={(e) => handleDragStart(e, doc.id)}
            onDragOver={(e) => handleDragOver(e, doc.id)}
            onDrop={(e) => handleDrop(e, doc.id)}
            onDragEnd={handleDragEnd}
            className={`group flex items-center gap-2 rounded-lg p-1 transition-all ${
              isDragging ? "opacity-30 bg-slate-100" : ""
            } ${
              isDragOver
                ? "border-t-2 border-primary-500 bg-primary-50/20"
                : "border border-transparent"
            }`}
          >
            <div
              className="cursor-grab p-1 text-slate-300 transition-colors hover:text-slate-600 active:cursor-grabbing"
              title="Trascina per riordinare verticalmente"
            >
              <GripVertical className="h-4 w-4" />
            </div>

            <div className="min-w-0 flex-1">
              <DocumentFileRow
                documentId={doc.id}
                name={doc.renamedFileName}
                downloadUrl={doc.driveFileUrl}
                legacyDrive={isLegacyDriveKey(doc.driveFileId)}
                meta={`${labelText}${statusSuffix}`}
                availableFolders={availableFolders}
                currentFolder={folderName}
              />
            </div>

            <div className="shrink-0 pr-2">
              <EditCustomLabelDialog
                documentId={doc.id}
                currentLabel={labelText}
                buttonLabel="Etichetta"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
