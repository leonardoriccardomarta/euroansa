import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { ChevronLeft, Folder } from "lucide-react";
import { getSession, isAdminLike } from "@/lib/auth";
import { db } from "@/db";
import { applications, documents } from "@/db/schema";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import { syncStorageFoldersForApp } from "@/actions/files";
import { isLegacyDriveKey } from "@/lib/storage/paths";
import {
  CreateFolderForm,
  DeleteFolderButton,
  FolderReorderButtons,
  FolderUploadButton,
  RenameFolderDialog,
} from "@/components/dashboard/file-browser-actions";
import { DraggableFolderFilesList } from "@/components/dashboard/draggable-folder-files-list";
import { RelazioneFileActions } from "@/components/dashboard/relazione-file-actions";
import { ZipDownloadButton } from "@/components/dashboard/zip-download-button";

export const dynamic = "force-dynamic";

export default async function ClientFilesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const [app] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, id))
    .limit(1);

  if (!app) notFound();
  if ((app.studioId ?? DEFAULT_EUROANSA_STUDIO_ID) !== session.studioId) {
    redirect("/dashboard/files");
  }
  const adminLike = isAdminLike(session.role);
  if (app.isTest && !adminLike) redirect("/dashboard/files");
  if (!adminLike && app.brokerId !== session.id) {
    redirect("/dashboard/files");
  }

  const folders = await syncStorageFoldersForApp(id);

  const docs = await db
    .select()
    .from(documents)
    .where(eq(documents.applicationId, id))
    .orderBy(asc(documents.displayOrder), desc(documents.createdAt));

  const fallbackFolder = folders[0] ?? "DOC";

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div>
          <Link
            href="/dashboard/files"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:underline sm:text-sm"
          >
            <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            Tutte le cartelle
          </Link>
          <h1 className="mt-2 flex items-center gap-2 text-xl font-extrabold tracking-tight text-slate-950 sm:mt-3 sm:text-3xl">
            <Folder className="h-5 w-5 shrink-0 text-amber-600 sm:h-8 sm:w-8" />
            {app.isCouple && app.coApplicantName
              ? `${app.clientName} & ${app.coApplicantName}`
              : app.clientName}
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:mt-2 sm:text-sm">
            {app.clientFiscalCode ? `CF ${app.clientFiscalCode} · ` : null}
            {app.isCouple && app.coApplicantFiscalCode
              ? `CF2 ${app.coApplicantFiscalCode} · `
              : null}
            <Link
              href={`/dashboard/applications/${app.id}`}
              className="font-medium text-primary-600 hover:underline"
            >
              Apri pratica
            </Link>
          </p>
        </div>
        <ZipDownloadButton
          applicationId={app.id}
          label="Scarica Dossier (.zip)"
          variant="default"
          className="bg-primary-600 font-semibold text-white hover:bg-primary-700"
        />
      </div>

      {docs.some((d) => isLegacyDriveKey(d.driveFileId)) ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 sm:px-4 sm:py-3 sm:text-sm">
          Alcuni file sono ancora su Drive e non entrano nello ZIP segreteria.
          Usa <strong>Sostituisci</strong> o ricarica i PDF.
        </div>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-5">
        <CreateFolderForm applicationId={app.id} />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <RelazioneFileActions
          applicationId={app.id}
          hasRelazione={Boolean(app.relazioneStorageKey)}
          fileName={app.relazioneFileName}
        />
      </div>

      <div className="space-y-4">
        {folders.map((label, idx) => {
          const list = docs.filter((d) => {
            const key = d.storageSubfolder?.trim() || fallbackFolder;
            return key === label;
          });

          return (
            <section
              key={label}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Folder className="h-5 w-5 text-amber-600" />
                  <div>
                    <h2 className="font-semibold text-slate-900">{label}</h2>
                    <p className="text-xs text-slate-500">{list.length} file</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <FolderReorderButtons
                    applicationId={app.id}
                    folderName={label}
                    isFirst={idx === 0}
                    isLast={idx === folders.length - 1}
                  />
                  <RenameFolderDialog
                    applicationId={app.id}
                    currentName={label}
                  />
                  <ZipDownloadButton
                    applicationId={app.id}
                    folderName={label}
                    label="Scarica (.zip)"
                  />
                  <FolderUploadButton
                    applicationId={app.id}
                    folderName={label}
                  />
                  <DeleteFolderButton
                    applicationId={app.id}
                    folderName={label}
                  />
                </div>
              </div>

              <DraggableFolderFilesList
                applicationId={app.id}
                folderName={label}
                initialDocuments={list}
                availableFolders={folders}
              />
            </section>
          );
        })}
      </div>
    </div>
  );
}
