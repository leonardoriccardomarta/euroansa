import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { getSession, isAdminLike } from "@/lib/auth";
import { db } from "@/db";
import { appointments } from "@/db/schema";
import { getStudioSettings } from "@/lib/studio-context";
import { AppointmentsClient } from "@/components/dashboard/appointments-client";
import { defaultProvenancesForStudio } from "@/lib/economics";

export const dynamic = "force-dynamic";

export default async function AppointmentsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (isAdminLike(session.role)) redirect("/dashboard");

  const [rawRows, studioSettings] = await Promise.all([
    db
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.brokerId, session.id),
          eq(appointments.studioId, session.studioId),
        ),
      )
      .orderBy(desc(appointments.appointmentAt)),
    getStudioSettings(session.studioId),
  ]);

  const rows = rawRows.map((r) => ({
    ...r,
    appointmentAt: r.appointmentAt instanceof Date ? r.appointmentAt.toISOString() : String(r.appointmentAt),
  }));

  const provenance =
    studioSettings.provenanceOptions?.length
      ? studioSettings.provenanceOptions
      : defaultProvenancesForStudio(session.studioId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Appuntamenti</h1>
        <p className="mt-2 text-slate-600">
          Le tue prime visite e consulenze. Con incarico puoi creare la pratica
          documenti.
        </p>
      </div>
      <AppointmentsClient rows={rows} provenanceOptions={provenance} />
    </div>
  );
}
