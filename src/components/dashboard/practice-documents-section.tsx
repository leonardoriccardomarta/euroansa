"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Folder,
  GripVertical,
} from "lucide-react";
import type { Document, DocumentType } from "@/db/schema";
import {
  CHECKLIST_DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABELS,
  defaultStorageFolders,
  isBancaFolder,
  isEuroansaFolder,
  multiSlotGroupFor,
  PAYSLIP_SLOTS,
  storageSubfolderLabel,
} from "@/lib/config/documents";
import { isLegacyDriveKey, isSiteStorageKey } from "@/lib/storage/paths";
import { Badge } from "@/components/ui/badge";
import { AcceptDocumentAnyway } from "@/components/dashboard/accept-document-anyway";
import { ClassifyUnknownDoc } from "@/components/dashboard/classify-unknown-doc";
import { DeletePracticeDoc } from "@/components/dashboard/delete-practice-doc";
import { DocumentPreviewButton } from "@/components/dashboard/document-preview";
import { DocumentUpload } from "@/components/dashboard/document-upload";
import { EditCustomLabelDialog } from "@/components/dashboard/edit-custom-label-dialog";
import {
  CreateFolderForm,
  DeleteFolderButton,
  FolderReorderButtons,
  FolderUploadButton,
  MoveDocumentSelect,
  RenameFolderDialog,
} from "@/components/dashboard/file-browser-actions";
import { RenameDocumentDialog } from "@/components/dashboard/rename-document-dialog";
import { ZipDownloadButton } from "@/components/dashboard/zip-download-button";
import {
  documentRecencyScore,
  rankDuplicateDocuments,
  type DuplicateRankInfo,
} from "@/lib/documents/duplicate-rank";
import { reorderDocumentsAction } from "@/actions/files";
import { toast } from "sonner";

function DocRow({
  doc,
  classifyOptions,
  allowClassify,
  dupRank,
  presentTypes,
  allFolders,
  currentFolder,
  officeFolderName,
  isDragging,
  isDragOver,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMoveDocument,
  onRenameDocument,
  onUpdateLabel,
  onClassify,
  onAccept,
  onDelete,
}: {
  doc: Document;
  classifyOptions: DocumentType[];
  allowClassify: boolean;
  dupRank?: DuplicateRankInfo;
  /** Tipi presenti in pratica (anche non validi) per badge multi-slot */
  presentTypes: Set<DocumentType>;
  allFolders?: string[];
  currentFolder?: string;
  officeFolderName?: string;
  isDragging?: boolean;
  isDragOver?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
  onDragEnd?: () => void;
  onMoveDocument?: (docId: string, targetFolder: string) => void;
  onRenameDocument?: (docId: string, newFileName: string) => void;
  onUpdateLabel?: (docId: string, newLabel: string, newFileName?: string) => void;
  onClassify?: (docId: string, newType: DocumentType, newFileName?: string, customLabel?: string) => void;
  onAccept?: (docId: string) => void;
  onDelete?: (docId: string) => void;
}) {
  const also =
    doc.extractedData?.alsoCovers?.filter((t) => t && t !== "SCONOSCIUTO") ??
    [];
  const showClassify =
    allowClassify &&
    (classifyOptions.length > 0 ||
      isBancaFolder(currentFolder) ||
      isEuroansaFolder(currentFolder, officeFolderName));
  const showAccept =
    allowClassify &&
    !doc.isValid &&
    doc.documentType !== "SCONOSCIUTO" &&
    doc.analysisStatus !== "pending" &&
    doc.analysisStatus !== "processing";

  const multiGroup = multiSlotGroupFor(doc.documentType);
  const multiPresent = multiGroup
    ? multiGroup.filter((t) => presentTypes.has(t)).length
    : 0;
  const multiTotal = multiGroup?.length ?? 0;
  const slotIndex = multiGroup
    ? multiGroup.indexOf(doc.documentType) + 1
    : 0;
  const monthHint = doc.extractedData?.referenceMonth?.trim();
  const docLabel =
    doc.customLabel || DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType;

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`group flex items-start gap-2.5 rounded-lg border-t border-slate-100 p-2.5 transition-all first:border-0 first:pt-2.5 ${
        isDragging ? "opacity-30 bg-slate-100" : "hover:bg-slate-50/60"
      } ${
        isDragOver
          ? "border-t-2 border-primary-500 bg-primary-50/20"
          : ""
      }`}
    >
      <div
        className="mt-1 shrink-0 cursor-grab p-0.5 text-slate-300 transition-colors group-hover:text-slate-600 active:cursor-grabbing"
        title="Trascina per riordinare all'interno della cartella"
      >
        <GripVertical className="h-4 w-4" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
              {docLabel}
              {doc.isValid ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 text-red-500" />
              )}
              {multiGroup && multiTotal > 1 ? (
                <Badge
                  variant="outline"
                  className={
                    multiPresent >= multiTotal
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-sky-200 bg-sky-50 text-sky-900"
                  }
                >
                  {monthHint
                    ? `${monthHint} · slot ${slotIndex}/${multiTotal}`
                    : `Slot ${slotIndex}/${multiTotal}`}
                  {multiPresent < multiTotal
                    ? ` · in pratica ${multiPresent}/${multiTotal}`
                    : ""}
                </Badge>
              ) : null}
              {dupRank ? (
                <Badge
                  variant="outline"
                  className={
                    dupRank.isNewest
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-amber-200 bg-amber-50 text-amber-900"
                  }
                >
                  {dupRank.isNewest
                    ? `Copia più recente (1/${dupRank.count})`
                    : dupRank.isOldest
                      ? `Copia più vecchia (${dupRank.rankByRecency}/${dupRank.count})`
                      : `Copia ${dupRank.rankByRecency}/${dupRank.count}`}
                </Badge>
              ) : null}
              {doc.analysisStatus === "pending" ||
              doc.analysisStatus === "processing" ? (
                <Badge
                  variant="outline"
                  className="border-sky-200 bg-sky-50 text-sky-800"
                >
                  {doc.analysisStatus === "processing"
                    ? "Analisi in corso"
                    : "In coda OCR"}
                </Badge>
              ) : doc.analysisStatus === "failed" ? (
                <Badge
                  variant="outline"
                  className="border-red-200 bg-red-50 text-red-700"
                >
                  Analisi fallita
                </Badge>
              ) : null}
              {isLegacyDriveKey(doc.driveFileId) ? (
                <Badge
                  variant="outline"
                  className="border-amber-200 bg-amber-50 text-amber-800"
                >
                  Solo Drive · ricarica
                </Badge>
              ) : doc.filePurged ? (
                <Badge
                  variant="outline"
                  className="border-slate-200 bg-slate-50 text-slate-600"
                >
                  Storico
                </Badge>
              ) : doc.keptForHistory ? (
                <Badge
                  variant="outline"
                  className="border-emerald-200 bg-emerald-50 text-emerald-800"
                >
                  Tenuto
                </Badge>
              ) : !doc.driveFileId ? (
                <Badge
                  variant="outline"
                  className="border-red-200 bg-red-50 text-red-700"
                >
                  Non in storage
                </Badge>
              ) : null}
              {doc.isValid &&
              doc.validationIssues?.some((i) =>
                /accettato manualmente/i.test(i),
              ) ? (
                <Badge
                  variant="outline"
                  className="border-emerald-300 bg-emerald-50 text-emerald-800"
                >
                  Accettato manualmente
                </Badge>
              ) : null}
            </p>
            {also.length > 0 ? (
              <p className="mt-1 text-xs text-primary-700">
                Copre anche:{" "}
                {also.map((t) => DOCUMENT_TYPE_LABELS[t] ?? t).join(", ")}
              </p>
            ) : null}
            <p className="mt-1 text-xs text-slate-500">
              Originale: {doc.rawFileName}
            </p>
            <p className="text-xs text-slate-500">
              Rinominato: {doc.renamedFileName}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <RenameDocumentDialog
                documentId={doc.id}
                currentName={doc.renamedFileName || doc.rawFileName}
                onRenamed={(newName) => onRenameDocument?.(doc.id, newName)}
              />
              {allFolders && currentFolder ? (
                <MoveDocumentSelect
                  documentId={doc.id}
                  currentFolder={currentFolder}
                  availableFolders={allFolders}
                  onMove={(target) => onMoveDocument?.(doc.id, target)}
                />
              ) : null}
              {showClassify ? (
                <ClassifyUnknownDoc
                  documentId={doc.id}
                  options={classifyOptions}
                  currentFolder={currentFolder}
                  currentType={doc.documentType}
                  officeFolderName={officeFolderName}
                  onClassified={(newType, newFileName, customLabel) =>
                    onClassify?.(doc.id, newType, newFileName, customLabel)
                  }
                />
              ) : null}
              <EditCustomLabelDialog
                documentId={doc.id}
                currentLabel={docLabel}
                buttonLabel="Etichetta"
                onLabelUpdated={(newLabel, newFileName) =>
                  onUpdateLabel?.(doc.id, newLabel, newFileName)
                }
              />
              {showAccept ? (
                <AcceptDocumentAnyway
                  documentId={doc.id}
                  onAccepted={() => onAccept?.(doc.id)}
                />
              ) : null}
              {allowClassify ? (
                <DeletePracticeDoc
                  documentId={doc.id}
                  fileName={doc.renamedFileName || doc.rawFileName}
                  onDeleted={() => onDelete?.(doc.id)}
                />
              ) : null}
            </div>
          </div>
          {doc.driveFileUrl && isSiteStorageKey(doc.driveFileId) ? (
            <DocumentPreviewButton
              src={doc.driveFileUrl}
              fileName={doc.renamedFileName}
              label="Anteprima"
              applicationId={doc.applicationId}
            />
          ) : null}
        </div>
        {doc.validationIssues?.length > 0
          ? (() => {
              const isDupNote = (i: string) =>
                /stesso tipo già|copia|secondo file|confronta date|già presente in pratica/i.test(
                  i,
                );
              const isManualAcceptNote = (i: string) =>
                /accettato manualmente/i.test(i);

              // Se il documento è valido (es. accettato manualmente o approvato),
              // non mostrare il riquadro rosso bloccante
              const blocking = doc.isValid
                ? []
                : doc.validationIssues.filter(
                    (i) => !isDupNote(i) && !isManualAcceptNote(i),
                  );
              const discretionary = dupRank
                ? doc.validationIssues.filter(isDupNote)
                : [];
              if (blocking.length === 0 && discretionary.length === 0) return null;
              return (
                <>
                  {blocking.length > 0 ? (
                    <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                      <ul className="list-disc pl-4">
                        {blocking.map((issue) => (
                          <li key={issue}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {discretionary.length > 0 && blocking.length === 0 ? (
                    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                      <ul className="list-disc pl-4">
                        {discretionary.map((issue) => (
                          <li key={issue}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </>
              );
            })()
          : null}
      </div>
    </div>
  );
}

export function PracticeDocumentsSection({
  applicationId,
  clientName,
  docs,
  requiredDocumentTypes,
  folders,
  isCouple,
  officeFolderName,
}: {
  applicationId: string;
  clientName: string;
  docs: Document[];
  requiredDocumentTypes: DocumentType[];
  folders?: string[];
  isCouple?: boolean;
  officeFolderName?: string;
}) {
  const defaultDocLabel = storageSubfolderLabel("DOC", clientName);

  const allFolders = useMemo(
    () =>
      folders && folders.length > 0
        ? folders
        : defaultStorageFolders(clientName, isCouple),
    [folders, clientName, isCouple],
  );

  const fallbackFolder = allFolders[0] ?? defaultDocLabel;

  // Build initial folder map
  const computeByFolder = useCallback(() => {
    const byFolderRaw = new Map<string, Document[]>();
    const targetOfficeFolder =
      officeFolderName && allFolders.includes(officeFolderName)
        ? officeFolderName
        : allFolders.includes("EUROANSA")
          ? "EUROANSA"
          : null;
    for (const doc of docs) {
      let key = doc.storageSubfolder?.trim() || fallbackFolder;
      if (!allFolders.includes(key)) {
        if (/ DOC$/i.test(key) && allFolders.includes(defaultDocLabel)) {
          key = defaultDocLabel;
        } else if (
          isEuroansaFolder(key, officeFolderName) &&
          targetOfficeFolder
        ) {
          key = targetOfficeFolder;
        }
      }
      const list = byFolderRaw.get(key) ?? [];
      list.push({ ...doc });
      byFolderRaw.set(key, list);
    }

    const map = new Map<string, Document[]>();
    for (const [folderKey, folderDocs] of byFolderRaw) {
      // Ordina i file in base a displayOrder, poi createdAt
      folderDocs.sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

      const payslips = folderDocs.filter(
        (d) =>
          PAYSLIP_SLOTS.includes(d.documentType) ||
          /busta.?paga|cedolino|(^|[_\s-])bp([_\s-]|$)/i.test(
            d.renamedFileName || d.rawFileName || "",
          ),
      );

      if (payslips.length >= 2) {
        const sorted = [...payslips].sort(
          (a, b) => documentRecencyScore(b) - documentRecencyScore(a),
        );
        sorted.forEach((p, sIdx) => {
          if (sIdx < PAYSLIP_SLOTS.length) {
            p.documentType = PAYSLIP_SLOTS[sIdx];
          }
        });
      }

      map.set(folderKey, folderDocs);
    }
    return map;
  }, [docs, allFolders, defaultDocLabel, fallbackFolder, officeFolderName]);

  const computedMap = useMemo(() => computeByFolder(), [computeByFolder]);
  const [prevComputedMap, setPrevComputedMap] = useState(computedMap);
  const [folderState, setFolderState] = useState<Map<string, Document[]>>(computedMap);
  if (prevComputedMap !== computedMap) {
    setPrevComputedMap(computedMap);
    setFolderState(computedMap);
  }
  const [draggedDocId, setDraggedDocId] = useState<string | null>(null);
  const [dragOverDocId, setDragOverDocId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const hasPendingAnalysis = useMemo(
    () =>
      docs.some(
        (d) =>
          d.analysisStatus === "pending" || d.analysisStatus === "processing",
      ),
    [docs],
  );

  useEffect(() => {
    if (!hasPendingAnalysis) return;
    const timer = setInterval(() => {
      router.refresh();
    }, 4000);
    return () => clearInterval(timer);
  }, [hasPendingAnalysis, router]);

  // Zero-delay optimistic mutations across practice documents
  const handleMoveDocument = useCallback((docId: string, targetFolder: string) => {
    setFolderState((prev) => {
      const next = new Map<string, Document[]>();
      let foundDoc: Document | null = null;
      for (const [fName, list] of prev) {
        const filtered = list.filter((d) => {
          if (d.id === docId) {
            foundDoc = { ...d, storageSubfolder: targetFolder };
            return false;
          }
          return true;
        });
        next.set(fName, filtered);
      }
      if (foundDoc) {
        const targetList = next.get(targetFolder) ?? [];
        next.set(targetFolder, [...targetList, foundDoc]);
      }
      return next;
    });
  }, []);

  const handleRenameDocument = useCallback((docId: string, newFileName: string) => {
    setFolderState((prev) => {
      const next = new Map<string, Document[]>();
      for (const [fName, list] of prev) {
        next.set(
          fName,
          list.map((d) => (d.id === docId ? { ...d, renamedFileName: newFileName } : d)),
        );
      }
      return next;
    });
  }, []);

  const handleUpdateLabel = useCallback(
    (docId: string, newLabel: string, newFileName?: string) => {
      setFolderState((prev) => {
        const next = new Map<string, Document[]>();
        for (const [fName, list] of prev) {
          next.set(
            fName,
            list.map((d) =>
              d.id === docId
                ? {
                    ...d,
                    customLabel: newLabel,
                    ...(newFileName ? { renamedFileName: newFileName } : {}),
                  }
                : d,
            ),
          );
        }
        return next;
      });
    },
    [],
  );

  const handleClassify = useCallback(
    (docId: string, newType: DocumentType, newFileName?: string, customLabel?: string) => {
      setFolderState((prev) => {
        const next = new Map<string, Document[]>();
        for (const [fName, list] of prev) {
          next.set(
            fName,
            list.map((d) =>
              d.id === docId
                ? {
                    ...d,
                    documentType: newType,
                    isValid: true,
                    ...(newFileName ? { renamedFileName: newFileName } : {}),
                    ...(customLabel !== undefined ? { customLabel } : {}),
                  }
                : d,
            ),
          );
        }
        return next;
      });
    },
    [],
  );

  const handleAccept = useCallback((docId: string) => {
    setFolderState((prev) => {
      const next = new Map<string, Document[]>();
      for (const [fName, list] of prev) {
        next.set(
          fName,
          list.map((d) => (d.id === docId ? { ...d, isValid: true } : d)),
        );
      }
      return next;
    });
  }, []);

  const handleDelete = useCallback((docId: string) => {
    setFolderState((prev) => {
      const next = new Map<string, Document[]>();
      for (const [fName, list] of prev) {
        next.set(
          fName,
          list.filter((d) => d.id !== docId),
        );
      }
      return next;
    });
  }, []);

  const handleDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.setData("text/plain", id);
    setDraggedDocId(id);
  };

  const handleDragOver = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    if (dragOverDocId !== id) {
      setDragOverDocId(id);
    }
  };

  const handleDrop = (e: React.DragEvent, targetDocId: string, folderKey: string) => {
    e.preventDefault();
    setDragOverDocId(null);
    const sourceId = draggedDocId || e.dataTransfer.getData("text/plain");
    setDraggedDocId(null);

    if (!sourceId || sourceId === targetDocId) return;

    const currentList = folderState.get(folderKey) ?? [];
    const sourceIdx = currentList.findIndex((d) => d.id === sourceId);
    const targetIdx = currentList.findIndex((d) => d.id === targetDocId);
    if (sourceIdx === -1 || targetIdx === -1) return;

    const reordered = [...currentList];
    const [moved] = reordered.splice(sourceIdx, 1);
    reordered.splice(targetIdx, 0, moved);

    const nextState = new Map(folderState);
    nextState.set(folderKey, reordered);
    setFolderState(nextState);

    startTransition(async () => {
      const ids = reordered.map((d) => d.id);
      const res = await reorderDocumentsAction(applicationId, folderKey, ids);
      if (res && "error" in res && res.error) {
        toast.error(res.error);
      } else {
        toast.success("Ordine file aggiornato");
      }
    });
  };

  const handleDragEnd = () => {
    setDraggedDocId(null);
    setDragOverDocId(null);
  };

  const allStateDocs = useMemo(() => {
    const arr: Document[] = [];
    for (const list of folderState.values()) {
      arr.push(...list);
    }
    return arr;
  }, [folderState]);

  const presentTypes = useMemo(
    () =>
      new Set(
        allStateDocs
          .filter((d) => d.isValid && d.documentType !== "SCONOSCIUTO")
          .map((d) => d.documentType),
      ),
    [allStateDocs],
  );

  const required = useMemo(
    () =>
      (requiredDocumentTypes ?? []).filter((t) => t && t !== "SCONOSCIUTO"),
    [requiredDocumentTypes],
  );

  const missing = useMemo(
    () => required.filter((t) => !presentTypes.has(t)),
    [required, presentTypes],
  );

  const classifyOptions = useMemo(
    () => [...new Set([...missing, ...required, ...CHECKLIST_DOCUMENT_TYPES])],
    [missing, required],
  );

  const dupRanks = useMemo(() => rankDuplicateDocuments(allStateDocs), [allStateDocs]);

  // Preserve folder order from allFolders, plus any orphan folders that contain documents
  const combinedFolders = useMemo(
    () => [
      ...allFolders,
      ...[...folderState.keys()].filter((k) => !allFolders.includes(k)),
    ],
    [allFolders, folderState],
  );

  return (
    <section id="files" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="mb-1 text-xl font-bold text-slate-900">
            Cartelle e documenti
          </h2>
          <p className="text-sm text-slate-600">
            Cartelle DOC e IMMOBILE alimentano la checklist automatica; BANCA e{" "}
            {officeFolderName} raccolgono la modulistica firmata e operativa. Trascina i file verticalmente per riordinarli, modifica liberamente le etichette o rinomina le cartelle.
          </p>
        </div>
        <ZipDownloadButton
          applicationId={applicationId}
          label="Scarica Dossier (.zip)"
          variant="default"
          className="bg-primary-600 font-semibold text-white hover:bg-primary-700"
        />
      </div>

      <DocumentUpload applicationId={applicationId} />

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <CreateFolderForm applicationId={applicationId} />
      </div>

      {combinedFolders.map((label, idx) => {
        const list = folderState.get(label) ?? [];
        const isEuro = isEuroansaFolder(label, officeFolderName);

        return (
          <div
            key={label}
            className={`rounded-xl border p-5 shadow-sm ${
              isEuro
                ? "border-primary-200 bg-primary-50/40"
                : "border-slate-200 bg-white"
            }`}
          >
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <Folder className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold text-slate-900">{label}</p>
                  <p className="text-xs text-slate-400">{list.length} file</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <FolderReorderButtons
                  applicationId={applicationId}
                  folderName={label}
                  isFirst={idx === 0}
                  isLast={idx === combinedFolders.length - 1}
                />
                <RenameFolderDialog
                  applicationId={applicationId}
                  currentName={label}
                />
                <ZipDownloadButton
                  applicationId={applicationId}
                  folderName={label}
                  label="Scarica Cartella (.zip)"
                />
                <FolderUploadButton
                  applicationId={applicationId}
                  folderName={label}
                  label={isEuro ? "Carica firmati" : "Nuovo file"}
                />
                <DeleteFolderButton
                  applicationId={applicationId}
                  folderName={label}
                />
              </div>
            </div>
            {list.length === 0 ? (
              <p className="text-sm text-slate-500">Cartella vuota.</p>
            ) : (
              <div className="space-y-1">
                {(() => {
                  const folderPresentTypes = new Set<DocumentType>(
                    list
                      .filter((d) => d.documentType && d.documentType !== "SCONOSCIUTO")
                      .flatMap((d) => {
                        const extra =
                          d.extractedData?.alsoCovers?.filter(
                            (t): t is DocumentType => Boolean(t && t !== "SCONOSCIUTO"),
                          ) ?? [];
                        return [d.documentType, ...extra];
                      }),
                  );
                  return list.map((doc) => (
                    <DocRow
                      key={doc.id}
                      doc={doc}
                      classifyOptions={classifyOptions}
                      allowClassify={true}
                      dupRank={dupRanks.get(doc.id)}
                      presentTypes={folderPresentTypes}
                      allFolders={combinedFolders}
                      currentFolder={label}
                      officeFolderName={officeFolderName}
                      isDragging={draggedDocId === doc.id}
                      isDragOver={dragOverDocId === doc.id}
                      onDragStart={(e) => handleDragStart(e, doc.id)}
                      onDragOver={(e) => handleDragOver(e, doc.id)}
                      onDrop={(e) => handleDrop(e, doc.id, label)}
                      onDragEnd={handleDragEnd}
                      onMoveDocument={handleMoveDocument}
                      onRenameDocument={handleRenameDocument}
                      onUpdateLabel={handleUpdateLabel}
                      onClassify={handleClassify}
                      onAccept={handleAccept}
                      onDelete={handleDelete}
                    />
                  ));
                })()}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
