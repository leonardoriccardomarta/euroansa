import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { db } from "@/db";
import { appointments, systemSettings } from "@/db/schema";
import { AppointmentsClient } from "@/components/dashboard/appointments-client";
import { DEFAULT_PROVENANCE_OPTIONS } from "@/lib/economics";

export const dynamic = "force-dynamic";

export default async function AppointmentsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role === "ADMIN") redirect("/dashboard");

  const [rawRows, settings] = await Promise.all([
    db
      .select()
      .from(appointments)
      .where(eq(appointments.brokerId, session.id))
      .orderBy(desc(appointments.appointmentAt)),
    db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.id, "global"))
      .limit(1),
  ]);

  const rows = rawRows.map((r) => ({
    ...r,
    appointmentAt: r.appointmentAt instanceof Date ? r.appointmentAt.toISOString() : String(r.appointmentAt),
  }));

  const provenance =
    settings[0]?.provenanceOptions?.length
      ? settings[0].provenanceOptions
      : [...DEFAULT_PROVENANCE_OPTIONS];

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
