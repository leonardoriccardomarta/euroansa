import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getSession, isAdminLike } from "@/lib/auth";
import { db } from "@/db";
import { applications, documents, users } from "@/db/schema";
import { evaluateChecklist, evaluateCoupleChecklist } from "@/lib/checklist";
import {
  APPLICATION_STATUS_LABELS,
  splitCoupleNames,
} from "@/lib/config/documents";
import { StatusFilter } from "@/components/dashboard/status-filter";
import {
  ApplicationsListClient,
  type ApplicationItem,
} from "@/components/dashboard/applications-list-client";
import {
  EstimatedPayinPanel,
  type EstimatedPayinItem,
} from "@/components/dashboard/estimated-payin-panel";
import { fullPracticeRevenue } from "@/lib/economics";
import { normalizeStatus } from "@/lib/pipeline-priority";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { status } = await searchParams;
  const adminLike = isAdminLike(session.role);

  const appWhere = adminLike
    ? eq(applications.studioId, session.studioId)
    : and(
        eq(applications.studioId, session.studioId),
        eq(applications.brokerId, session.id),
        eq(applications.isTest, false),
      );

  const appsQuery = db
    .select({
      id: applications.id,
      clientName: applications.clientName,
      clientEmail: applications.clientEmail,
      clientFiscalCode: applications.clientFiscalCode,
      isCouple: applications.isCouple,
      coApplicantName: applications.coApplicantName,
      coApplicantFiscalCode: applications.coApplicantFiscalCode,
      applicantFiscalCodes: applications.applicantFiscalCodes,
      employmentType: applications.employmentType,
      provenance: applications.provenance,
      storageFolders: applications.storageFolders,
      status: applications.status,
      sentToSecretaryAt: applications.sentToSecretaryAt,
      isTest: applications.isTest,
      brokerId: applications.brokerId,
      requiredDocumentTypes: applications.requiredDocumentTypes,
      lastPipelineError: applications.lastPipelineError,
      updatedAt: applications.updatedAt,
      rogitoAt: applications.rogitoAt,
      loanAmount: applications.loanAmount,
      propertyAmount: applications.propertyAmount,
      commissionClient: applications.commissionClient,
      commissionBank: applications.commissionBank,
      commissionPolicy: applications.commissionPolicy,
      commissionCqs: applications.commissionCqs,
      commissionLoans: applications.commissionLoans,
      commissionNotary: applications.commissionNotary,
    })
    .from(applications)
    .where(appWhere);

  const [apps, brokerRows] = await Promise.all([
    appsQuery.orderBy(desc(applications.updatedAt)),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
      })
      .from(users)
      .where(eq(users.studioId, session.studioId)),
  ]);

  // Reset any stuck pipeline error flag in DB (user requirement: strictly transient)
  db.update(applications)
    .set({ lastPipelineError: null, lastPipelineErrorAt: null })
    .where(
      and(
        eq(applications.studioId, session.studioId),
        isNotNull(applications.lastPipelineError),
      ),
    )
    .catch(() => {});

  // Repair / split couple names and distinct CFs in memory and background
  for (const a of apps) {
    if (a.isCouple) {
      const { applicant1, applicant2 } = splitCoupleNames(a.clientName, a.coApplicantName);
      if (a.clientName.includes(" & ") || (applicant2 !== "Richiedente 2" && !a.coApplicantName)) {
        const fixedA2 = applicant2 !== "Richiedente 2" ? applicant2 : a.coApplicantName;
        db.update(applications)
          .set({ clientName: applicant1, coApplicantName: fixedA2 })
          .where(eq(applications.id, a.id))
          .catch(() => {});
        a.clientName = applicant1;
        a.coApplicantName = fixedA2;
      }
      if (a.coApplicantFiscalCode && a.clientFiscalCode && a.coApplicantFiscalCode === a.clientFiscalCode) {
        db.update(applications)
          .set({ coApplicantFiscalCode: null })
          .where(eq(applications.id, a.id))
          .catch(() => {});
        a.coApplicantFiscalCode = null;
        a.applicantFiscalCodes = a.clientFiscalCode ? [a.clientFiscalCode] : [];
      }
    }
  }

  const appIds = apps.map((a) => a.id);
  const docRows =
    appIds.length === 0
      ? []
      : await db
          .select({
            applicationId: documents.applicationId,
            documentType: documents.documentType,
            isValid: documents.isValid,
            storageSubfolder: documents.storageSubfolder,
            rawFileName: documents.rawFileName,
            renamedFileName: documents.renamedFileName,
            extractedData: documents.extractedData,
          })
          .from(documents)
          .where(inArray(documents.applicationId, appIds));

  const docsByApp = new Map<string, typeof docRows>();
  for (const d of docRows) {
    const list = docsByApp.get(d.applicationId) ?? [];
    list.push(d);
    docsByApp.set(d.applicationId, list);
  }



  const statusCounts: Record<string, number> = {
    "": apps.filter((a) => a.status !== "ROGITATA").length,
    IN_ATTESA_RISCONTRO_CLIENTE: apps.filter(
      (a) => a.status === "IN_ATTESA_RISCONTRO_CLIENTE",
    ).length,
    DOCUMENTI_INCOMPLETI: apps.filter(
      (a) => a.status === "DOCUMENTI_INCOMPLETI",
    ).length,
    COMPLETA_DA_INOLTRARE: apps.filter(
      (a) => a.status === "COMPLETA_DA_INOLTRARE",
    ).length,
    INVIATA_IN_BANCA: apps.filter(
      (a) =>
        a.status === "INVIATA_IN_BANCA" ||
        a.status === "INVIATA_A_SEGRETERIA",
    ).length,
    DELIBERATA: apps.filter(
      (a) =>
        a.status === "DELIBERATA" || a.status === "DELIBERA_REDDITUALE",
    ).length,
    PERIZIA_INCARICATA: apps.filter(
      (a) =>
        a.status === "PERIZIA_INCARICATA" ||
        a.status === "PERIZIA_PRESA",
    ).length,
    PERIZIA_EFFETTUATA: apps.filter(
      (a) => a.status === "PERIZIA_EFFETTUATA",
    ).length,
    DELIBERA_FINALE: apps.filter(
      (a) => a.status === "DELIBERA_FINALE",
    ).length,
    PREPARAZIONE_ATTO: apps.filter(
      (a) => a.status === "PREPARAZIONE_ATTO",
    ).length,
    ROGITATA: apps.filter((a) => a.status === "ROGITATA").length,
  };

  const activeApps = apps.filter((a) => a.status !== "ROGITATA" && !a.isTest);
  const payinItems: EstimatedPayinItem[] = activeApps.map((a) => {
    const brokerName =
      brokerRows.find((b) => b.id === a.brokerId)?.name ?? "Non assegnato";
    const estimatedRevenue = fullPracticeRevenue(a);
    return {
      id: a.id,
      clientName: a.clientName,
      status: a.status,
      statusLabel: APPLICATION_STATUS_LABELS[a.status] ?? a.status,
      estimatedRevenue,
      brokerName,
      loanAmount: a.loanAmount,
    };
  });

  const brokers = brokerRows
    .filter((b) => b.role === "BROKER")
    .map((b) => ({
      id: b.id,
      name: b.name,
      email: b.email,
    }));

  const isAdmin = adminLike;

  const allPreparedApps: ApplicationItem[] = apps.map((app) => {
    const docs = docsByApp.get(app.id) ?? [];
    let progressLabel = "";
    let pct = 0;
    let coupleProgress:
      | {
          app1Label: string;
          app1Pct: number;
          app1Name: string;
          app2Label: string;
          app2Pct: number;
          app2Name: string;
        }
      | undefined = undefined;

    if (app.isCouple) {
      const coupleChecklist = evaluateCoupleChecklist({
        requiredTypes: app.requiredDocumentTypes,
        docs,
        clientName: app.clientName,
        coApplicantName: app.coApplicantName,
        clientFiscalCode: app.clientFiscalCode,
        coApplicantFiscalCode: app.coApplicantFiscalCode,
        folders: app.storageFolders ?? [],
      });

      const app1Req = coupleChecklist.applicant1.totalRequired;
      const app1Comp = coupleChecklist.applicant1.completedCount;
      const app1Pct = app1Req > 0 ? (app1Comp / app1Req) * 100 : 0;

      const app2Req = coupleChecklist.applicant2.totalRequired;
      const app2Comp = coupleChecklist.applicant2.completedCount;
      const app2Pct = app2Req > 0 ? (app2Comp / app2Req) * 100 : 0;

      coupleProgress = {
        app1Name: coupleChecklist.applicant1.name,
        app1Label: `${app1Comp}/${app1Req}${coupleChecklist.applicant1.isComplete ? " Completa" : ""}`,
        app1Pct,
        app2Name: coupleChecklist.applicant2.name,
        app2Label: `${app2Comp}/${app2Req}${coupleChecklist.applicant2.isComplete ? " Completa" : ""}`,
        app2Pct,
      };
      progressLabel = coupleChecklist.overall.progressLabel;
      pct =
        coupleChecklist.overall.totalRequired > 0
          ? (coupleChecklist.overall.completedCount /
              coupleChecklist.overall.totalRequired) *
            100
          : 0;
    } else {
      const checklist = evaluateChecklist(
        app.requiredDocumentTypes,
        docs,
      );
      progressLabel = checklist.progressLabel;
      pct =
        checklist.totalRequired > 0
          ? (checklist.completedCount / checklist.totalRequired) * 100
          : 0;
    }

    return {
      id: app.id,
      clientName: app.clientName,
      clientEmail: app.clientEmail,
      clientFiscalCode: app.clientFiscalCode,
      isCouple: app.isCouple,
      coApplicantName: app.coApplicantName,
      coApplicantFiscalCode: app.coApplicantFiscalCode,
      applicantFiscalCodes: app.applicantFiscalCodes,
      provenance: app.provenance,
      status: normalizeStatus(app.status),
      updatedAt: app.updatedAt.toISOString(),
      rogitoAt: app.rogitoAt ? app.rogitoAt.toISOString() : null,
      progressLabel,
      progressPct: pct,
      coupleProgress,
      sentLabel: app.sentToSecretaryAt
        ? `Segreteria ${new Date(app.sentToSecretaryAt).toLocaleDateString("it-IT")}`
        : "Non inviata",
      isTest: app.isTest,
      brokerId: app.brokerId,
    };
  });

  return (
    <div className="space-y-5 sm:space-y-8">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-3xl md:text-4xl">
          Pratiche
        </h1>
        <p className="mt-1 max-w-2xl text-xs text-slate-600 sm:mt-2 sm:text-sm">
          {isAdmin
            ? "Vedi tutte le pratiche attive e assegna i broker."
            : "Le tue pratiche attive assegnate."}
        </p>
      </div>

      <EstimatedPayinPanel items={payinItems} />

      <div className="-mx-3.5 overflow-x-auto px-3.5 pb-1 sm:-mx-4 sm:px-4 md:mx-0 md:overflow-visible md:px-0">
        <StatusFilter current={status} counts={statusCounts} />
      </div>

      <section className="space-y-2.5 sm:space-y-3">
        <h2 className="text-base font-bold text-slate-900 sm:text-xl">
          Elenco pratiche
        </h2>

        <ApplicationsListClient
          initialApplications={allPreparedApps}
          statusFilter={status}
          brokers={brokers}
          isAdmin={isAdmin}
        />
      </section>
    </div>
  );
}
