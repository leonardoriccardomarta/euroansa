import { notFound, redirect } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import {
  CheckCircle2,
  Circle,
  Folder,
  User,
  Users2,
} from "lucide-react";
import { getSession, isAdminLike } from "@/lib/auth";
import { db } from "@/db";
import {
  applications,
  bankPolicies,
  documents,
  secretarySendLogs,
  users,
} from "@/db/schema";
import {
  DEFAULT_EUROANSA_STUDIO_ID,
  buildStudioChecklistCatalog,
} from "@/lib/config/studio-config";
import {
  getStudioConfigAndFolder,
  getStudioSettings,
} from "@/lib/studio-context";
import {
  ensureBankPolicySeed,
  getEuroansaRogitateBankWeights,
} from "@/lib/banks/ensure-seed";
import { computePreScoring } from "@/lib/prescoring";
import {
  evaluateChecklist,
  evaluateCoupleChecklist,
  inferEmploymentType,
} from "@/lib/checklist";
import { displayClientEmail } from "@/lib/client-email";
import { normalizePracticeDocFolders } from "@/lib/pipeline";
import {
  EMPLOYMENT_TYPE_LABELS,
  sheetRowsForRequired,
  splitCoupleNames,
} from "@/lib/config/documents";
import { isClientChecklistFolder } from "@/lib/resources/client-doc-folders";
import { isSecretaryPackageDoc } from "@/lib/google/secretary-sender-draft";
import { isLegacyDriveKey, isSiteStorageKey } from "@/lib/storage/paths";
import { PACKAGE_LINK_TTL_DAYS } from "@/lib/db/setup-statements";
import { isTutorialPractice } from "@/lib/tutorial";
import { getStatusConfig } from "@/lib/pipeline-priority";
import { Badge } from "@/components/ui/badge";
import { ApplicationActions } from "@/components/dashboard/application-actions";
import { BankPrescoringPanel } from "@/components/dashboard/bank-prescoring-panel";
import { ClosedPracticeCleanup } from "@/components/dashboard/closed-practice-cleanup";
import { PracticeDocumentsSection } from "@/components/dashboard/practice-documents-section";
import { RelazioneUpload } from "@/components/dashboard/relazione-upload";
import { RequiredDocsEditor } from "@/components/dashboard/required-docs-editor";
import { PracticeEconomicsForm } from "@/components/dashboard/practice-economics-form";
import { PracticeTypeSwitcher } from "@/components/dashboard/practice-type-switcher";
import { TutorialPracticeBanner } from "@/components/onboarding/tutorial-practice-banner";
import { syncStorageFoldersForApp } from "@/actions/files";
import { FolderUploadButton } from "@/components/dashboard/file-browser-actions";
import {
  DEFAULT_COLLABORATOR_SHARE,
  defaultProvenancesForStudio,
} from "@/lib/economics";

export const dynamic = "force-dynamic";

export default async function ApplicationDetailPage({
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
    redirect("/dashboard");
  }

  const adminLike = isAdminLike(session.role);
  if (app.isTest && !adminLike) {
    redirect("/dashboard");
  }
  // Broker minori: solo pratiche assegnate
  if (!adminLike && app.brokerId !== session.id) {
    redirect("/dashboard");
  }

  const current = app;

  // Una sola cartella DOC ufficiale + caricamento dati studio/utenti/banche in parallelo
  const [
    folders,
    sendLogs,
    settings,
    studioCfg,
    allUsers,
    studioBanks,
    bankPopularityWeights,
  ] = await Promise.all([
    (async () => {
      await normalizePracticeDocFolders(id);
      return syncStorageFoldersForApp(id);
    })(),
    db
      .select()
      .from(secretarySendLogs)
      .where(eq(secretarySendLogs.applicationId, id))
      .orderBy(desc(secretarySendLogs.createdAt))
      .limit(8),
    getStudioSettings(session.studioId),
    getStudioConfigAndFolder(session.studioId),
    db
      .select({
        id: users.id,
        name: users.name,
        payoutSharePercent: users.payoutSharePercent,
        overrideOnOthersPercent: users.overrideOnOthersPercent,
      })
      .from(users)
      .where(eq(users.studioId, session.studioId)),
    (async () => {
      await ensureBankPolicySeed(session.studioId);
      return db
        .select()
        .from(bankPolicies)
        .where(eq(bankPolicies.studioId, session.studioId))
        .orderBy(asc(bankPolicies.sortOrder), asc(bankPolicies.bankName));
    })(),
    getEuroansaRogitateBankWeights(),
  ]);

  const docs = await db
    .select()
    .from(documents)
    .where(eq(documents.applicationId, id))
    .orderBy(asc(documents.displayOrder), desc(documents.createdAt));

  const studioCatalog = buildStudioChecklistCatalog(studioCfg.config);

  const brokerName = current.brokerId
    ? allUsers.find((b) => b.id === current.brokerId)?.name
    : null;

  const practiceBroker = current.brokerId
    ? allUsers.find((b) => b.id === current.brokerId)
    : null;
  const viewer = allUsers.find((b) => b.id === session.id);
  const practiceBrokerShare =
    practiceBroker?.payoutSharePercent ??
    settings?.collaboratorSharePercent ??
    DEFAULT_COLLABORATOR_SHARE;
  const viewerOverride = viewer?.overrideOnOthersPercent ?? 0;
  const showHiddenOverride =
    !adminLike &&
    viewerOverride > 0 &&
    Boolean(current.brokerId) &&
    current.brokerId !== session.id;

  const legacyDocs = docs.filter((d) => isLegacyDriveKey(d.driveFileId));
  const missingStorageDocs = docs.filter(
    (d) => !d.driveFileId || !isSiteStorageKey(d.driveFileId),
  );
  const packageExpired =
    Boolean(current.packageTokenExpiresAt) &&
    // eslint-disable-next-line react-hooks/purity
    current.packageTokenExpiresAt!.getTime() < Date.now();

  const isCouplePractice = Boolean(current.isCouple);
  const { applicant1, applicant2 } = splitCoupleNames(
    current.clientName,
    current.coApplicantName,
  );
  const fixedApp2 =
    applicant2 !== "Richiedente 2" ? applicant2 : (current.coApplicantName ?? null);

  // Mostra eventuale errore pipeline prima di pulirlo in background
  const pipelineWarning = current.lastPipelineError;
  if (current.lastPipelineError) {
    db.update(applications)
      .set({ lastPipelineError: null, lastPipelineErrorAt: null })
      .where(eq(applications.id, current.id))
      .catch(() => {});
  }

  if (
    isCouplePractice &&
    (current.clientName.includes(" & ") || (fixedApp2 && !current.coApplicantName))
  ) {
    db.update(applications)
      .set({ clientName: applicant1, coApplicantName: fixedApp2 })
      .where(eq(applications.id, current.id))
      .catch(() => {});
    current.clientName = applicant1;
    current.coApplicantName = fixedApp2;
  }

  const cf1 = current.clientFiscalCode?.trim().toUpperCase();
  let cf2 =
    current.coApplicantFiscalCode?.trim().toUpperCase() ||
    (current.applicantFiscalCodes?.[1] && current.applicantFiscalCodes[1] !== cf1
      ? current.applicantFiscalCodes[1].trim().toUpperCase()
      : undefined);

  if (cf2 && cf1 && cf2 === cf1) {
    db.update(applications)
      .set({ coApplicantFiscalCode: null })
      .where(eq(applications.id, current.id))
      .catch(() => {});
    cf2 = undefined;
    current.coApplicantFiscalCode = null;
    current.applicantFiscalCodes = cf1 ? [cf1] : [];
  }

  const displayClientName =
    isCouplePractice && current.coApplicantName
      ? `${current.clientName} & ${current.coApplicantName}`
      : current.clientName;

  const displayCf = isCouplePractice
    ? cf1 && cf2 && cf1 !== cf2
      ? `CF ${cf1} · CF ${cf2}`
      : cf1
        ? `CF ${cf1}`
        : cf2
          ? `CF ${cf2}`
          : "CF non ancora rilevato"
    : cf1
      ? `CF ${cf1}`
      : "CF non ancora rilevato";

  const coupleChecklist = isCouplePractice
    ? evaluateCoupleChecklist({
        requiredTypes: current.requiredDocumentTypes,
        docs,
        clientName: current.clientName,
        coApplicantName: current.coApplicantName,
        clientFiscalCode: cf1,
        coApplicantFiscalCode: cf2,
        folders: folders ?? current.storageFolders ?? [],
        officeFolderName: studioCfg.officeFolderName,
      })
    : null;

  const employmentType = inferEmploymentType(docs);
  const checklist = coupleChecklist
    ? coupleChecklist.overall
    : evaluateChecklist(
        current.requiredDocumentTypes,
        docs,
        studioCfg.officeFolderName,
      );
  const progressPct =
    checklist.totalRequired > 0
      ? (checklist.completedCount / checklist.totalRequired) * 100
      : 0;
  const scoring = computePreScoring(docs, {
    isCouple: isCouplePractice,
    clientName: current.clientName,
    coApplicantName: current.coApplicantName,
    clientFiscalCode: cf1,
    coApplicantFiscalCode: cf2,
    employmentType,
    bankName: current.bankName,
    loanAmount: current.loanAmount,
    propertyAmount: current.propertyAmount,
    ltvPercent: current.ltvPercent,
    bankPopularityWeights,
    studioBanks,
  });
  const availableIncome = Math.max(
    (scoring?.net_monthly_income ?? 0) - (scoring?.monthly_obligations ?? 0),
    0,
  );

  return (
    <div className="space-y-5 sm:space-y-8">
      {isTutorialPractice(current) ? <TutorialPracticeBanner /> : null}

      {pipelineWarning ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 sm:px-4 sm:py-3 sm:text-sm">
          <p className="font-semibold">Avviso operativo</p>
          <p className="mt-0.5">{pipelineWarning}</p>
        </div>
      ) : null}

      <div className="flex flex-col gap-4 sm:gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-3xl md:text-4xl">
            {displayClientName}
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:mt-2 sm:text-sm">
            {displayCf}
            {displayClientEmail(current.clientEmail)
              ? ` · ${displayClientEmail(current.clientEmail)}`
              : ""}
            {brokerName ? ` · ${brokerName}` : ""}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:mt-3 sm:gap-2">
            <PracticeTypeSwitcher
              applicationId={current.id}
              clientName={current.clientName}
              clientFiscalCode={cf1 ?? null}
              isCouple={Boolean(current.isCouple)}
              coApplicantName={current.coApplicantName}
              coApplicantFiscalCode={cf2 ?? null}
            />
            {isTutorialPractice(current) ? (
              <Badge
                variant="outline"
                className="border-sky-200 bg-sky-50 text-sky-800"
              >
                Guida
              </Badge>
            ) : null}
            {current.isTest ? (
              <Badge
                variant="outline"
                className="border-violet-200 bg-violet-50 text-violet-700"
              >
                Test
              </Badge>
            ) : null}
            <Badge
              variant="outline"
              className="border-slate-200 bg-slate-50 text-slate-700"
            >
              {EMPLOYMENT_TYPE_LABELS[employmentType]}
            </Badge>
            {(() => {
              const cfg = getStatusConfig(current.status);
              return (
                <Badge
                  variant="outline"
                  className={`${cfg.className} font-medium text-[11px] shadow-none sm:text-xs`}
                >
                  {cfg.label}
                </Badge>
              );
            })()}
          </div>
        </div>
        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:items-end sm:gap-3">
          <ApplicationActions
            applicationId={current.id}
            status={current.status}
            isAdmin={adminLike}
            isTest={current.isTest}
            clientName={displayClientName}
            clientEmail={current.clientEmail}
            hasRelazione={Boolean(
              current.relazioneStorageKey &&
                isSiteStorageKey(current.relazioneStorageKey),
            )}
            hasPackageLink={Boolean(current.packageToken)}
            signature={
              brokerName?.trim() || settings?.brokerName?.trim() || "Broker"
            }
            sendDocs={docs
              .filter((d) => isSecretaryPackageDoc(d, studioCfg.officeFolderName))
              .map((d) => ({
                id: d.id,
                label: d.renamedFileName || d.rawFileName,
                folder: d.storageSubfolder,
              }))}
          />
        </div>
      </div>

      {legacyDocs.length > 0 || missingStorageDocs.length > 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 sm:px-4 sm:py-3 sm:text-sm">
          <p className="font-semibold">
            Documenti da aggiornare ({legacyDocs.length || missingStorageDocs.length})
          </p>
          <p className="mt-1">
            Alcuni file devono essere ricaricati per essere inclusi nel pacchetto
            segreteria. Usa <strong>Sostituisci</strong> o ricarica i PDF qui sotto.
          </p>
        </div>
      ) : null}

      {current.packageToken ? (
        <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700 shadow-sm sm:px-4 sm:py-3 sm:text-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            Link pacchetto
          </p>
          <p className="mt-1">
            {packageExpired ? (
              <span className="font-medium text-amber-700">Scaduto</span>
            ) : current.packageTokenExpiresAt ? (
              <>
                Valido fino al{" "}
                {new Date(current.packageTokenExpiresAt).toLocaleString("it-IT")}{" "}
                ({PACKAGE_LINK_TTL_DAYS} giorni)
              </>
            ) : (
              "Attivo"
            )}
            {current.sentToSecretaryByName
              ? ` · ultimo invio: ${current.sentToSecretaryByName}`
              : null}
            {current.sentToSecretaryAt
              ? ` (${new Date(current.sentToSecretaryAt).toLocaleString("it-IT")})`
              : null}
          </p>
        </div>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-6">
        <RequiredDocsEditor
          applicationId={current.id}
          requiredDocumentTypes={current.requiredDocumentTypes ?? []}
          suggestedPreset={employmentType}
          studioConfig={studioCfg.config}
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            Stato documenti
          </p>
          <p className="text-xs font-semibold text-slate-700 sm:text-sm">
            {checklist.progressLabel}
          </p>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Documenti del cliente e dell&apos;immobile necessari per l&apos;istruttoria.
        </p>
        {(() => {
          const unknownClient = docs.filter(
            (d) =>
              d.documentType === "SCONOSCIUTO" &&
              isClientChecklistFolder(d.storageSubfolder, current.clientName),
          ).length;
          return unknownClient > 0 ? (
            <p className="mt-2 text-sm text-amber-800">
              {unknownClient} file da classificare: assegna il tipo direttamente dall&apos;elenco documenti qui sotto.
            </p>
          ) : null;
        })()}
        {checklist.isUnset ? (
          <p className="mt-3 text-sm text-amber-700">
            Seleziona sopra le voci del foglio documenti richieste per questa
            pratica.
          </p>
        ) : (
          <>
            <div className="mt-3 h-2 rounded-full bg-slate-100">
              <div
                className="h-2 rounded-full bg-primary-600 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {isCouplePractice && coupleChecklist ? (
              <div className="mt-6 space-y-6">
                {/* Richiedente 1 */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-3">
                    <div className="flex items-center gap-2">
                      <User className="h-4 w-4 text-primary-600" />
                      <span className="font-semibold text-slate-900 text-sm">
                        Richiedente 1: {coupleChecklist.applicant1.name}
                      </span>
                      <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-mono text-slate-600">
                        {coupleChecklist.applicant1.folder}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-slate-700">
                        {coupleChecklist.applicant1.progressLabel}
                      </span>
                      <FolderUploadButton
                        applicationId={current.id}
                        folderName={coupleChecklist.applicant1.folder}
                        label="Carica doc"
                      />
                    </div>
                  </div>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {sheetRowsForRequired(coupleChecklist.applicant1.required, studioCatalog).map((row) => {
                      const presentCount = row.types.filter((t) =>
                        coupleChecklist.applicant1.present.includes(t),
                      ).length;
                      const allValid = row.types.every((t) =>
                        coupleChecklist.applicant1.presentValid.includes(t),
                      );
                      const needsReview = row.types.some((t) =>
                        coupleChecklist.applicant1.invalid.includes(t),
                      );
                      const categoryStarted = presentCount > 0;
                      return (
                        <li
                          key={`req1-${row.label}-${row.types.join("-")}`}
                          className="flex items-center gap-2.5 rounded-lg bg-white border border-slate-200/70 px-3 py-2 text-xs font-medium uppercase text-slate-700 sm:text-[13px]"
                        >
                          {allValid ? (
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-emerald-600"
                              aria-label="Presente e valido"
                            />
                          ) : categoryStarted || needsReview ? (
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-primary-600"
                              aria-label="Incompleto o da rivedere"
                            />
                          ) : (
                            <Circle
                              className="h-4 w-4 shrink-0 text-slate-300"
                              aria-label="Mancante"
                            />
                          )}
                          <span
                            className={
                              allValid || categoryStarted
                                ? "text-slate-800"
                                : "text-slate-500"
                            }
                          >
                            {row.label}
                            {!allValid &&
                            categoryStarted &&
                            row.types.length > 1 &&
                            presentCount < row.types.length
                              ? ` (${presentCount}/${row.types.length})`
                              : ""}
                            {needsReview ? " · da rivedere" : ""}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* Richiedente 2 */}
                <div className="rounded-xl border border-sky-200/80 bg-sky-50/30 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-sky-200/60 pb-3">
                    <div className="flex items-center gap-2">
                      <Users2 className="h-4 w-4 text-sky-600" />
                      <span className="font-semibold text-slate-900 text-sm">
                        Richiedente 2: {coupleChecklist.applicant2.name}
                      </span>
                      <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-mono text-slate-600">
                        {coupleChecklist.applicant2.folder}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-slate-700">
                        {coupleChecklist.applicant2.progressLabel}
                      </span>
                      <FolderUploadButton
                        applicationId={current.id}
                        folderName={coupleChecklist.applicant2.folder}
                        label="Carica doc"
                      />
                    </div>
                  </div>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {sheetRowsForRequired(coupleChecklist.applicant2.required, studioCatalog).map((row) => {
                      const presentCount = row.types.filter((t) =>
                        coupleChecklist.applicant2.present.includes(t),
                      ).length;
                      const allValid = row.types.every((t) =>
                        coupleChecklist.applicant2.presentValid.includes(t),
                      );
                      const needsReview = row.types.some((t) =>
                        coupleChecklist.applicant2.invalid.includes(t),
                      );
                      const categoryStarted = presentCount > 0;
                      return (
                        <li
                          key={`req2-${row.label}-${row.types.join("-")}`}
                          className="flex items-center gap-2.5 rounded-lg bg-white border border-slate-200/70 px-3 py-2 text-xs font-medium uppercase text-slate-700 sm:text-[13px]"
                        >
                          {allValid ? (
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-emerald-600"
                              aria-label="Presente e valido"
                            />
                          ) : categoryStarted || needsReview ? (
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-primary-600"
                              aria-label="Incompleto o da rivedere"
                            />
                          ) : (
                            <Circle
                              className="h-4 w-4 shrink-0 text-slate-300"
                              aria-label="Mancante"
                            />
                          )}
                          <span
                            className={
                              allValid || categoryStarted
                                ? "text-slate-800"
                                : "text-slate-500"
                            }
                          >
                            {row.label}
                            {!allValid &&
                            categoryStarted &&
                            row.types.length > 1 &&
                            presentCount < row.types.length
                              ? ` (${presentCount}/${row.types.length})`
                              : ""}
                            {needsReview ? " · da rivedere" : ""}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* Immobile / Pratica */}
                {coupleChecklist.immobile.required.length > 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-3">
                      <div className="flex items-center gap-2">
                        <Folder className="h-4 w-4 text-amber-600" />
                        <span className="font-semibold text-slate-900 text-sm">
                          Immobile / Pratica
                        </span>
                        <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-mono text-slate-600">
                          {coupleChecklist.immobile.folder}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-semibold text-slate-700">
                          {coupleChecklist.immobile.progressLabel}
                        </span>
                        <FolderUploadButton
                          applicationId={current.id}
                          folderName={coupleChecklist.immobile.folder}
                          label="Carica doc"
                        />
                      </div>
                    </div>
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {sheetRowsForRequired(coupleChecklist.immobile.required, studioCatalog).map((row) => {
                        const presentCount = row.types.filter((t) =>
                          coupleChecklist.immobile.present.includes(t),
                        ).length;
                        const allValid = row.types.every((t) =>
                          coupleChecklist.immobile.presentValid.includes(t),
                        );
                        const needsReview = row.types.some((t) =>
                          coupleChecklist.immobile.invalid.includes(t),
                        );
                        const categoryStarted = presentCount > 0;
                        return (
                          <li
                            key={`imm-${row.label}-${row.types.join("-")}`}
                            className="flex items-center gap-2.5 rounded-lg bg-white border border-slate-200/70 px-3 py-2 text-xs font-medium uppercase text-slate-700 sm:text-[13px]"
                          >
                            {allValid ? (
                              <CheckCircle2
                                className="h-4 w-4 shrink-0 text-emerald-600"
                                aria-label="Presente e valido"
                              />
                            ) : categoryStarted || needsReview ? (
                              <CheckCircle2
                                className="h-4 w-4 shrink-0 text-primary-600"
                                aria-label="Incompleto o da rivedere"
                              />
                            ) : (
                              <Circle
                                className="h-4 w-4 shrink-0 text-slate-300"
                                aria-label="Mancante"
                              />
                            )}
                            <span
                              className={
                                allValid || categoryStarted
                                  ? "text-slate-800"
                                  : "text-slate-500"
                              }
                            >
                              {row.label}
                              {!allValid &&
                              categoryStarted &&
                              row.types.length > 1 &&
                              presentCount < row.types.length
                                ? ` (${presentCount}/${row.types.length})`
                                : ""}
                              {needsReview ? " · da rivedere" : ""}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {sheetRowsForRequired(checklist.required, studioCatalog).map((row) => {
                  const presentCount = row.types.filter((t) =>
                    checklist.present.includes(t),
                  ).length;
                  const allPresent = presentCount === row.types.length;
                  const allValid = row.types.every((t) =>
                    checklist.presentValid.includes(t),
                  );
                  const needsReview = row.types.some((t) =>
                    checklist.invalid.includes(t),
                  );
                  const categoryStarted = presentCount > 0;
                  return (
                    <li
                      key={`${row.label}-${row.types.join("-")}`}
                      className="flex items-center gap-2.5 rounded-lg bg-slate-50 px-3 py-2.5 text-xs font-medium uppercase text-slate-700 sm:text-[13px]"
                    >
                      {allValid ? (
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-emerald-600"
                          aria-label="Presente e valido"
                        />
                      ) : categoryStarted || needsReview ? (
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-primary-600"
                          aria-label={
                            allPresent
                              ? "Presente da rivedere"
                              : "Categoria presente (ancora pezzi mancanti sotto)"
                          }
                        />
                      ) : (
                        <Circle
                          className="h-4 w-4 shrink-0 text-slate-300"
                          aria-label="Mancante"
                        />
                      )}
                      <span
                        className={
                          allValid || categoryStarted
                            ? "text-slate-800"
                            : "text-slate-600"
                        }
                      >
                        {row.label}
                        {!allValid &&
                        categoryStarted &&
                        row.types.length > 1 &&
                        presentCount < row.types.length
                          ? ` (${presentCount}/${row.types.length})`
                          : ""}
                        {needsReview ? " · da rivedere" : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            Netto mensile medio
          </p>
          <p className="mt-1.5 text-lg font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
            €{(scoring?.net_monthly_income ?? 0).toFixed(2)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            Obblighi mensili
          </p>
          <p className="mt-1.5 text-lg font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
            €{(scoring?.monthly_obligations ?? 0).toFixed(2)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            {scoring?.selected_bank_name
              ? `Rata max · ${scoring.selected_bank_name} (${scoring.selected_bank_rr_percent ?? 33}%)`
              : "Rata max prudenziale (35%)"}
          </p>
          <p className="mt-1.5 text-lg font-bold text-primary-600 tabular-nums sm:mt-2 sm:text-2xl">
            €{(scoring?.estimated_max_installment ?? 0).toFixed(2)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 sm:text-xs">
            {scoring?.subsistence_minimum
              ? `sussistenza min. €${scoring.subsistence_minimum} · disp. €${availableIncome.toFixed(0)}`
              : `su disponibilità €${availableIncome.toFixed(2)}`}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-5">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:text-xs">
            CU / Reddito lordo
          </p>
          <p className="mt-1.5 text-lg font-bold text-slate-900 tabular-nums sm:mt-2 sm:text-2xl">
            €{(scoring?.cud_gross_annual_income ?? 0).toFixed(2)}
          </p>
        </div>
      </div>

      <BankPrescoringPanel
        banks={studioBanks.map((b) => ({
          slug: b.slug,
          bankName: b.bankName,
          summary: b.summary,
          rows: b.rows,
          detailText: b.detailText,
          scoringRules: b.scoringRules,
        }))}
        netMonthlyIncome={scoring?.net_monthly_income ?? 0}
        monthlyObligations={scoring?.monthly_obligations ?? 0}
        isCouple={isCouplePractice}
        employmentType={employmentType}
        applicantAges={scoring?.applicant_ages ?? []}
        selectedBankName={current.bankName}
        initialLoanAmount={current.loanAmount}
        initialPropertyAmount={current.propertyAmount}
        initialLtvPercent={current.ltvPercent}
        bankPopularityWeights={bankPopularityWeights}
      />

      {(scoring?.monthly_obligations ?? 0) > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 sm:p-4 sm:text-sm">
          <p className="font-semibold">Trattenute rilevate</p>
          <p className="mt-1">
            Obblighi mensili stimati: €
            {scoring?.monthly_obligations.toFixed(2)}. Riducono la rata
            massima sostenibile.
          </p>
        </div>
      )}

      {scoring?.notes && scoring.notes.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-sm sm:p-4">
          <p className="text-xs font-semibold text-slate-900 sm:text-sm">
            Note e suggerimenti
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-600 sm:mt-2 sm:text-sm">
            {scoring.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      )}

      <RelazioneUpload
        applicationId={current.id}
        hasRelazione={Boolean(
          current.relazioneStorageKey &&
            isSiteStorageKey(current.relazioneStorageKey),
        )}
        fileName={current.relazioneFileName}
        uploadedAt={current.relazioneUploadedAt}
        officeFolderName={studioCfg.officeFolderName}
      />

      <PracticeDocumentsSection
        applicationId={current.id}
        clientName={current.clientName}
        docs={docs}
        requiredDocumentTypes={current.requiredDocumentTypes ?? []}
        folders={folders}
        isCouple={Boolean(current.isCouple)}
        officeFolderName={studioCfg.officeFolderName}
      />

      <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-6">
        <h2 className="text-base font-bold text-slate-900 sm:text-lg">
          Economia e audit
        </h2>
        <p className="mt-1 text-xs text-slate-600 sm:text-sm">
          Provvigioni e spunte conformità — da compilare a mano (il sistema non
          le conosce). Totale e quota si calcolano in automatico.
        </p>
        <div className="mt-4 sm:mt-5">
          <PracticeEconomicsForm
            applicationId={current.id}
            collaboratorSharePercent={practiceBrokerShare}
            brokerSharePercent={current.brokerSharePercent}
            showOverride={showHiddenOverride}
            overrideSharePercent={viewerOverride}
            provenanceOptions={
              settings?.provenanceOptions?.length
                ? settings.provenanceOptions
                : defaultProvenancesForStudio(session.studioId)
            }
            values={{
              clientName: current.clientName,
              clientEmail: current.clientEmail,
              provenance: current.provenance,
              bankName: current.bankName,
              operationType: current.operationType,
              phone: current.phone,
              loanAmount: current.loanAmount,
              propertyAmount: current.propertyAmount,
              ltvPercent: current.ltvPercent,
              notaryName: current.notaryName,
              appraiserName: current.appraiserName,
              commissionClient: current.commissionClient,
              commissionBank: current.commissionBank,
              commissionPolicy: current.commissionPolicy,
              commissionCqs: current.commissionCqs,
              commissionLoans: current.commissionLoans,
              commissionNotary: current.commissionNotary,
              rogitoAt: current.rogitoAt,
              auditPrivacy: current.auditPrivacy,
              auditContractSigned: current.auditContractSigned,
              auditInstituteSheet: current.auditInstituteSheet,
              auditDdmBank: current.auditDdmBank,
              auditOriginalsVerified: current.auditOriginalsVerified,
              auditArchive: current.auditArchive,
              economicNotes: current.economicNotes,
            }}
          />
        </div>
      </section>

      {current.status === "ROGITATA" ? (
        <ClosedPracticeCleanup
          applicationId={current.id}
          documents={docs.map((d) => ({
            id: d.id,
            name: d.renamedFileName || d.rawFileName,
            filePurged: Boolean(d.filePurged),
            hasFile: Boolean(d.driveFileId && isSiteStorageKey(d.driveFileId)),
          }))}
          hasRelazione={Boolean(
            current.relazioneStorageKey &&
              isSiteStorageKey(current.relazioneStorageKey),
          )}
        />
      ) : null}

      {sendLogs.length > 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Audit invii segreteria
          </p>
          <ul className="mt-3 space-y-2 text-sm text-slate-700">
            {sendLogs.map((log) => (
              <li
                key={log.id}
                className="flex flex-wrap items-baseline justify-between gap-2 border-t border-slate-100 pt-2 first:border-0 first:pt-0"
              >
                <span>
                  <span className="font-medium">{log.sentByName}</span>
                  {" · "}
                  {new Date(log.createdAt).toLocaleString("it-IT")}
                </span>
                <span className="font-mono text-xs text-slate-500">
                  token …{log.packageToken.slice(-8)}
                  {log.selectedDocumentIds?.length
                    ? ` · ${log.selectedDocumentIds.length} file`
                    : ""}
                  {log.packageExpiresAt
                    ? ` · scade ${new Date(log.packageExpiresAt).toLocaleDateString("it-IT")}`
                    : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="text-xs text-slate-400">
        Firma default: {settings?.brokerName ?? "Broker"}, auto-invio
        segreteria: {settings?.autoSendToSecretary ? "ON" : "OFF"}
      </p>
    </div>
  );
}
