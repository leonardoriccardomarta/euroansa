import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { Folder } from "lucide-react";
import { getSession, isAdminLike } from "@/lib/auth";
import { db } from "@/db";
import { applications, documents } from "@/db/schema";
import { CreateClientFolderForm } from "@/components/dashboard/file-browser-actions";
import { isTutorialPractice } from "@/lib/tutorial";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function FilesIndexPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { tab } = (await searchParams) ?? {};
  const currentTab = tab === "archiviate" ? "archiviate" : "tutte";

  const appWhere = isAdminLike(session.role)
    ? eq(applications.studioId, session.studioId)
    : and(
        eq(applications.studioId, session.studioId),
        eq(applications.brokerId, session.id),
        eq(applications.isTest, false),
      );

  const apps = await db
    .select({
      id: applications.id,
      clientName: applications.clientName,
      clientEmail: applications.clientEmail,
      clientFiscalCode: applications.clientFiscalCode,
      isCouple: applications.isCouple,
      coApplicantName: applications.coApplicantName,
      coApplicantFiscalCode: applications.coApplicantFiscalCode,
      brokerId: applications.brokerId,
      isTest: applications.isTest,
      status: applications.status,
      updatedAt: applications.updatedAt,
      relazioneStorageKey: applications.relazioneStorageKey,
    })
    .from(applications)
    .where(appWhere)
    .orderBy(desc(applications.updatedAt));

  const activeApps = apps.filter((a) => a.status !== "ROGITATA");
  const archivedApps = apps.filter((a) => a.status === "ROGITATA");

  const filtered = currentTab === "archiviate" ? archivedApps : activeApps;
  const appIds = filtered.map((a) => a.id);

  const counts =
    appIds.length === 0
      ? []
      : await db
          .select({
            applicationId: documents.applicationId,
            n: sql<number>`count(*)::int`,
          })
          .from(documents)
          .where(inArray(documents.applicationId, appIds))
          .groupBy(documents.applicationId);

  const countMap = new Map(counts.map((c) => [c.applicationId, c.n]));

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
          File
        </h1>
        <p className="mt-1 text-xs text-slate-600 sm:mt-2 sm:text-sm">
          Crea cartelle clienti, carica documenti con classificazione AI, sostituisci o organizza i file delle pratiche.
        </p>
      </div>

      <CreateClientFolderForm />

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2.5 sm:pb-3">
        <Link
          href="/dashboard/files"
          className={cn(
            "inline-flex min-h-9 shrink-0 items-center rounded-lg px-3 text-xs font-medium transition-colors sm:min-h-10 sm:px-4 sm:text-sm",
            currentTab === "tutte"
              ? "bg-primary-600 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
          )}
        >
          Tutte ({activeApps.length})
        </Link>
        <Link
          href="/dashboard/files?tab=archiviate"
          className={cn(
            "inline-flex min-h-9 shrink-0 items-center rounded-lg px-3 text-xs font-medium transition-colors sm:min-h-10 sm:px-4 sm:text-sm",
            currentTab === "archiviate"
              ? "bg-primary-600 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
          )}
        >
          Archiviate ({archivedApps.length})
        </Link>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
        {filtered.length === 0 ? (
          <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500 sm:p-10 sm:text-sm">
            {currentTab === "archiviate"
              ? "Nessuna cartella archiviata. Le cartelle delle pratiche completate (rogitate) compariranno qui."
              : "Nessuna cartella attiva. Crea una nuova cartella qui sopra per iniziare."}
          </div>
        ) : (
          filtered.map((app) => {
            const n = countMap.get(app.id) ?? 0;
            const hasRelazione = Boolean(app.relazioneStorageKey);
            return (
              <Link
                key={app.id}
                href={`/dashboard/files/${app.id}`}
                prefetch
                className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-primary-300 hover:shadow-md active:scale-[0.99] sm:gap-3 sm:p-4"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 sm:h-11 sm:w-11">
                  <Folder className="h-5 w-5 sm:h-6 sm:w-6" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold text-slate-900">
                      {app.isCouple && app.coApplicantName
                        ? `${app.clientName} & ${app.coApplicantName}`
                        : app.clientName}
                    </p>
                    {isTutorialPractice(app) ? (
                      <Badge
                        variant="outline"
                        className="border-sky-200 bg-sky-50 text-sky-800"
                      >
                        Guida
                      </Badge>
                    ) : null}
                    {app.isTest ? (
                      <Badge
                        variant="outline"
                        className="border-violet-200 bg-violet-50 text-violet-700"
                      >
                        Test
                      </Badge>
                    ) : null}
                  </div>
                  {app.clientFiscalCode || (app.isCouple && app.coApplicantFiscalCode) ? (
                    <p className="truncate text-xs text-slate-500">
                      {[
                        app.clientFiscalCode ? `CF ${app.clientFiscalCode}` : null,
                        app.isCouple && app.coApplicantFiscalCode
                          ? `CF2 ${app.coApplicantFiscalCode}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                  <p className="mt-2 text-xs text-slate-600">
                    {n} file
                    {hasRelazione ? ", relazione ok" : ", senza relazione"}
                  </p>
                </div>
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
