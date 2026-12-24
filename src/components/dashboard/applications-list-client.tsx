"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ApplicationCard } from "./application-card";
import type { ApplicationStatus } from "@/db/schema";
import { normalizeStatus, sortApplications } from "@/lib/pipeline-priority";

export type ApplicationItem = {
  id: string;
  clientName: string;
  clientEmail: string;
  clientFiscalCode: string | null;
  isCouple?: boolean;
  coApplicantName?: string | null;
  coApplicantFiscalCode?: string | null;
  applicantFiscalCodes?: string[] | null;
  provenance?: string | null;
  status: ApplicationStatus;
  updatedAt: string | Date;
  rogitoAt?: string | Date | null;
  progressLabel: string;
  progressPct: number;
  coupleProgress?: {
    app1Label: string;
    app1Pct: number;
    app1Name: string;
    app2Label: string;
    app2Pct: number;
    app2Name: string;
  };
  sentLabel: string;
  isTest?: boolean;
  brokerId: string | null;
};

export function ApplicationsListClient({
  initialApplications,
  statusFilter,
  brokers,
  isAdmin,
}: {
  initialApplications: ApplicationItem[];
  statusFilter?: string;
  brokers: Array<{ id: string; name: string; email: string }>;
  isAdmin: boolean;
}) {
  const [applications, setApplications] = useState<ApplicationItem[]>(() =>
    initialApplications.map((a) => ({
      ...a,
      status: normalizeStatus(a.status),
    })),
  );
  const [prevInitial, setPrevInitial] = useState(initialApplications);

  // Re-sync if initialApplications changes from server navigation,
  // but protect any locally updated application status from being overwritten by stale server payloads
  if (prevInitial !== initialApplications) {
    setPrevInitial(initialApplications);
    setApplications((currentLocal) => {
      const localMap = new Map(currentLocal.map((a) => [a.id, a]));
      return initialApplications.map((incoming) => {
        const local = localMap.get(incoming.id);
        if (!local) {
          return { ...incoming, status: normalizeStatus(incoming.status) };
        }
        const localTime = new Date(local.updatedAt).getTime();
        const incomingTime = new Date(incoming.updatedAt).getTime();
        // If local item was updated at or after incoming time, preserve local status
        if (localTime >= incomingTime) {
          return {
            ...incoming,
            status: normalizeStatus(local.status),
            updatedAt: local.updatedAt,
            rogitoAt:
              local.status === "ROGITATA"
                ? (local.rogitoAt ?? incoming.rogitoAt)
                : incoming.rogitoAt,
          };
        }
        return { ...incoming, status: normalizeStatus(incoming.status) };
      });
    });
  }

  // Synchronously filter and sort applications at t=0ms whenever list or status changes
  const visibleApplications = useMemo(
    () => sortApplications(applications, statusFilter),
    [applications, statusFilter],
  );

  const handleStatusChange = (
    id: string,
    newStatus: ApplicationStatus,
    serverApplication?: {
      status: ApplicationStatus;
      updatedAt?: Date | string | null;
      rogitoAt?: Date | string | null;
    },
  ) => {
    const canonical = normalizeStatus(serverApplication?.status ?? newStatus);
    // Immediately patch the item inside the local list state:
    setApplications((prev) => {
      return prev.map((app) =>
        app.id === id
          ? {
              ...app,
              status: canonical,
              updatedAt: serverApplication?.updatedAt
                ? new Date(serverApplication.updatedAt).toISOString()
                : new Date().toISOString(),
              rogitoAt:
                canonical === "ROGITATA"
                  ? serverApplication?.rogitoAt
                    ? new Date(serverApplication.rogitoAt).toISOString()
                    : new Date().toISOString()
                  : null,
            }
          : app,
      );
    });
  };

  const handleStatusRevert = (id: string, prevStatus: ApplicationStatus) => {
    const canonical = normalizeStatus(prevStatus);
    setApplications((prev) =>
      prev.map((app) =>
        app.id === id
          ? {
              ...app,
              status: canonical,
            }
          : app,
      ),
    );
  };

  if (visibleApplications.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <p className="font-semibold text-slate-900">Nessuna pratica presente</p>
        <p className="mt-2 text-sm text-slate-500">
          {isAdmin
            ? "Crea la prima cartella cliente dalla sezione File e carica i documenti per avviare la pratica."
            : "Crea una nuova cartella cliente dalla sezione File oppure attendi l'assegnazione di una pratica."}
        </p>
        <Link
          href="/dashboard/files"
          className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white shadow-xs transition hover:bg-primary-700"
        >
          Crea nuova pratica
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {visibleApplications.map((app) => (
        <ApplicationCard
          key={app.id}
          id={app.id}
          clientName={app.clientName}
          clientEmail={app.clientEmail}
          clientFiscalCode={app.clientFiscalCode}
          isCouple={app.isCouple}
          coApplicantName={app.coApplicantName}
          coApplicantFiscalCode={app.coApplicantFiscalCode}
          applicantFiscalCodes={app.applicantFiscalCodes ?? undefined}
          provenance={app.provenance}
          status={app.status}
          progressLabel={app.progressLabel}
          progressPct={app.progressPct}
          coupleProgress={app.coupleProgress}
          sentLabel={app.sentLabel}
          isTest={app.isTest}
          brokerId={app.brokerId}
          brokers={brokers}
          canAssignBroker={isAdmin}
          onStatusChange={handleStatusChange}
          onStatusRevert={handleStatusRevert}
        />
      ))}
    </div>
  );
}
