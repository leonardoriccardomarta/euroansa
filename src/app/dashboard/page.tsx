import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/db";
import { applications, documents, users } from "@/db/schema";
import { evaluateChecklist, evaluateCoupleChecklist } from "@/lib/checklist";
import {
  APPLICATION_STATUS_LABELS,
  splitCoupleNames,
} from "@/lib/config/documents";
import { StatusFilter } from "@/components/dashboard/status-filter";
import { ApplicationCard } from "@/components/dashboard/application-card";
import {
  EstimatedPayinPanel,
  type EstimatedPayinItem,
} from "@/components/dashboard/estimated-payin-panel";
import { fullPracticeRevenue } from "@/lib/economics";

export const dynamic = "force-dynamic";

function statusBadgeClass(status: string) {
  // Swapped: DELIBERATA takes emerald, INVIATA_IN_BANCA takes amber
  if (
    status === "DELIBERATA" ||
    status === "DELIBERA_REDDITUALE" ||
    status === "ROGITATA"
  )
    return "bg-emerald-100 text-emerald-800 border-emerald-200";
  if (status === "DOCUMENTI_INCOMPLETI")
    return "bg-red-100 text-red-800 border-red-200";
  if (status === "COMPLETA_DA_INOLTRARE")
    return "bg-primary-50 text-primary-700 border-primary-200";
  if (
    status === "INVIATA_IN_BANCA" ||
    status === "INVIATA_A_SEGRETERIA" ||
    status === "PERIZIA_INCARICATA" ||
    status === "PERIZIA_PRESA" ||
    status === "PREPARAZIONE_ATTO" ||
    status === "PERIZIA_EFFETTUATA" ||
    status === "DELIBERA_FINALE"
  )
    return "bg-amber-100 text-amber-800 border-amber-200";
  if (status === "IN_ATTESA_RISCONTRO_CLIENTE")
    return "bg-slate-100 text-slate-500 border-slate-300 dark:bg-slate-800 dark:text-slate-400 opacity-80";
  return "bg-slate-100 text-slate-700 border-slate-200";
}

const PIPELINE_PRIORITY: Record<string, number> = {
  IN_ATTESA_RISCONTRO_CLIENTE: 1,
  DOCUMENTI_INCOMPLETI: 2,
  COMPLETA_DA_INOLTRARE: 3,
  INVIATA_IN_BANCA: 4,
  INVIATA_A_SEGRETERIA: 4,
  DELIBERATA: 5,
  DELIBERA_REDDITUALE: 5,
  PERIZIA_INCARICATA: 6,
  PERIZIA_PRESA: 6,
  PERIZIA_EFFETTUATA: 7,
  DELIBERA_FINALE: 8,
  PREPARAZIONE_ATTO: 9,
  ROGITATA: 10,
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { status } = await searchParams;

  const appWhere =
    session.role === "ADMIN"
      ? undefined
      : and(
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
    .$dynamic();

  const [apps, brokerRows] = await Promise.all([
    (appWhere ? appsQuery.where(appWhere) : appsQuery).orderBy(
      desc(applications.updatedAt),
    ),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
      })
      .from(users),
  ]);

  // Reset any stuck pipeline error flag in DB (user requirement: strictly transient)
  db.update(applications)
    .set({ lastPipelineError: null, lastPipelineErrorAt: null })
    .where(isNotNull(applications.lastPipelineError))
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

  let filtered: typeof apps = [];
  if (status === "ROGITATA") {
    filtered = apps
      .filter((a) => a.status === "ROGITATA")
      .slice()
      .sort((a, b) => {
        const timeA = a.rogitoAt
          ? new Date(a.rogitoAt).getTime()
          : a.updatedAt.getTime();
        const timeB = b.rogitoAt
          ? new Date(b.rogitoAt).getTime()
          : b.updatedAt.getTime();
        return timeB - timeA;
      });
  } else if (status) {
    filtered = apps
      .filter((a) => {
        if (status === "INVIATA_IN_BANCA") {
          return (
            a.status === "INVIATA_IN_BANCA" || a.status === "INVIATA_A_SEGRETERIA"
          );
        }
        if (status === "DELIBERATA") {
          return (
            a.status === "DELIBERATA" || a.status === "DELIBERA_REDDITUALE"
          );
        }
        if (status === "PERIZIA_INCARICATA") {
          return (
            a.status === "PERIZIA_INCARICATA" || a.status === "PERIZIA_PRESA"
          );
        }
        if (status === "PERIZIA_EFFETTUATA") {
          return a.status === "PERIZIA_EFFETTUATA";
        }
        if (status === "PREPARAZIONE_ATTO") {
          return a.status === "PREPARAZIONE_ATTO";
        }
        return a.status === status;
      })
      .slice()
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  } else {
    // "Tutti" tab: esclude categoricamente le pratiche ROGITATA
    // Ordine di pipeline: 1. Doc incompleti, 2. Completa da inoltrare, 3. Inviata banca,
    // 4. Deliberata, 5. Perizia incaricata, 6. Preparazione atto, 7. Delibera finale
    // In attesa di riscontro cliente va automaticamente in fondo.
    // Ordinamento secondario: updatedAt decrescente
    filtered = apps
      .filter((a) => a.status !== "ROGITATA")
      .slice()
      .sort((a, b) => {
        const prioA = PIPELINE_PRIORITY[a.status] ?? 99;
        const prioB = PIPELINE_PRIORITY[b.status] ?? 99;
        if (prioA !== prioB) {
          return prioA - prioB;
        }
        return b.updatedAt.getTime() - a.updatedAt.getTime();
      });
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

  const isAdmin = session.role === "ADMIN";

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900 md:text-4xl">
          Pratiche
        </h1>
        <p className="mt-2 max-w-2xl text-slate-600">
          {isAdmin
            ? "Vedi tutte le pratiche attive e assegna i broker."
            : "Le tue pratiche attive assegnate."}
        </p>
      </div>

      <EstimatedPayinPanel items={payinItems} />

      <div className="-mx-4 overflow-x-auto px-4 pb-1 md:mx-0 md:overflow-visible md:px-0">
        <StatusFilter current={status} counts={statusCounts} />
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-bold text-slate-900">Elenco pratiche</h2>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="font-medium text-slate-900">Nessuna pratica ancora</p>
            <p className="mt-2 text-sm text-slate-500">
              {isAdmin
                ? "Quando arrivano documenti sulla mail ufficio, assegna la pratica a un broker se serve."
                : "Quando l'admin ti assegna una pratica, compare qui."}
            </p>
          </div>
        ) : (
          filtered.map((app) => {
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

            return (
              <ApplicationCard
                key={app.id}
                id={app.id}
                clientName={app.clientName}
                clientEmail={app.clientEmail}
                clientFiscalCode={app.clientFiscalCode}
                isCouple={app.isCouple}
                coApplicantName={app.coApplicantName}
                coApplicantFiscalCode={app.coApplicantFiscalCode}
                applicantFiscalCodes={app.applicantFiscalCodes}
                provenance={app.provenance}
                status={app.status}
                statusLabel={
                  APPLICATION_STATUS_LABELS[app.status] ?? app.status
                }
                statusClass={statusBadgeClass(app.status)}
                progressLabel={progressLabel}
                progressPct={pct}
                coupleProgress={coupleProgress}
                sentLabel={
                  app.sentToSecretaryAt
                    ? `Segreteria ${new Date(app.sentToSecretaryAt).toLocaleDateString("it-IT")}`
                    : "Non inviata"
                }
                isTest={app.isTest}
                brokerId={app.brokerId}
                brokers={brokers}
                canAssignBroker={isAdmin}
              />
            );
          })
        )}
      </section>
    </div>
  );
}
