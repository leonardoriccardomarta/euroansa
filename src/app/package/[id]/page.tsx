import Image from "next/image";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { getPackageBundle } from "@/lib/package-bundle";
import { PACKAGE_LINK_TTL_DAYS } from "@/lib/db/setup-statements";
import { APP_NAME } from "@/lib/brand";
import { PackageFileList } from "@/components/dashboard/package-file-list";

export const dynamic = "force-dynamic";

export default async function PackagePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { id } = await params;
  const { t } = await searchParams;
  const token = t?.trim();
  if (!token) notFound();

  const bundle = await getPackageBundle(id, token);
  if (bundle.status === "invalid") notFound();

  const displayTitle =
    bundle.app.isCouple && bundle.app.coApplicantName
      ? `${bundle.app.clientName} & ${bundle.app.coApplicantName}`
      : bundle.app.clientName;
  const headerSubtitle = bundle.studioName
    ? `${bundle.studioName} · ${APP_NAME}`
    : APP_NAME;

  if (bundle.status === "expired") {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-white px-3.5 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-4 sm:py-12">
        <div className="mx-auto w-full max-w-lg rounded-xl border border-amber-200 bg-white p-4 shadow-sm sm:rounded-2xl sm:p-8">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            <Image
              src="/icon-192.png"
              alt={APP_NAME}
              width={24}
              height={24}
              className="h-5 w-5 rounded-md sm:h-6 sm:w-6"
            />
            <span>{headerSubtitle}</span>
          </div>
          <h1 className="mt-2.5 text-lg font-extrabold text-slate-900 sm:mt-3 sm:text-2xl">
            {displayTitle}
          </h1>
          <p className="mt-3 text-xs text-amber-800 sm:mt-4 sm:text-sm">
            Questo link è scaduto (validità {PACKAGE_LINK_TTL_DAYS} giorni).
            Chiedi al referente dello studio di rigenerare il pacchetto dalla pratica.
          </p>
        </div>
      </div>
    );
  }

  const { app, files, legacyCount } = bundle;
  const downloadUrl = `/api/packages/${id}?t=${encodeURIComponent(token)}`;
  const expiresLabel = app.packageTokenExpiresAt
    ? new Date(app.packageTokenExpiresAt).toLocaleDateString("it-IT")
    : null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100 via-slate-50 to-white px-3.5 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-4 sm:py-12">
      <div className="mx-auto w-full max-w-lg overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm sm:rounded-2xl sm:shadow-lg sm:shadow-slate-200/60">
        <div className="bg-gradient-to-br from-primary-600 to-primary-800 px-4 py-5 text-white sm:px-8 sm:py-8">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-white/80 sm:text-xs">
            <Image
              src="/icon-192.png"
              alt={APP_NAME}
              width={24}
              height={24}
              className="h-5 w-5 rounded-md bg-white/10 sm:h-6 sm:w-6"
            />
            <span>{headerSubtitle}</span>
          </div>
          <h1 className="mt-2.5 text-lg font-extrabold tracking-tight sm:mt-3 sm:text-2xl">
            {displayTitle}
          </h1>
          <p className="mt-1.5 text-xs text-white/85 sm:mt-2 sm:text-sm">
            {files.length} documenti pronti
            {expiresLabel ? ` · valido fino al ${expiresLabel}` : ""}
          </p>
        </div>

        <div className="px-4 py-4 sm:px-8 sm:py-6">
          {legacyCount > 0 ? (
            <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 sm:mb-4">
              {legacyCount} documenti meno recenti non sono inclusi in questo pacchetto.
              Chiedi al referente dello studio di ricaricarli nella pratica.
            </p>
          ) : null}

          {files.length === 0 ? (
            <p className="text-xs text-amber-700 sm:text-sm">
              Nessun documento disponibile in questo pacchetto. Contatta il
              referente dello studio per ricevere un nuovo invio.
            </p>
          ) : (
            <>
              <PackageFileList
                applicationId={id}
                token={token}
                files={files.map((f) => ({
                  name: f.name,
                  storageKey: f.storageKey,
                }))}
              />

              <a
                href={downloadUrl}
                className="mt-4 flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-primary-700 active:scale-[0.99] sm:mt-6 sm:min-h-12 sm:text-sm"
              >
                <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                Scarica tutti ({files.length})
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
