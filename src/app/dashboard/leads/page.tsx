import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { getSession, isAdminLike } from "@/lib/auth";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { getStudioSettings } from "@/lib/studio-context";
import { LeadsClient } from "@/components/dashboard/leads-client";
import { defaultProvenancesForStudio } from "@/lib/economics";

export const dynamic = "force-dynamic";

export default async function LeadsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (isAdminLike(session.role)) redirect("/dashboard");

  const [rawRows, studioSettings] = await Promise.all([
    db
      .select()
      .from(leads)
      .where(and(eq(leads.brokerId, session.id), eq(leads.studioId, session.studioId)))
      .orderBy(desc(leads.updatedAt)),
    getStudioSettings(session.studioId),
  ]);

  const rows = rawRows.map((r) => ({
    ...r,
    activityMonth: r.activityMonth instanceof Date ? r.activityMonth.toISOString() : String(r.activityMonth),
  }));

  const provenance =
    studioSettings.provenanceOptions?.length
      ? studioSettings.provenanceOptions
      : defaultProvenancesForStudio(session.studioId);

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
          Leads
        </h1>
        <p className="mt-1 text-xs text-slate-600 sm:mt-2 sm:text-sm">
          Le tue chiamate a freddo: esito e note.
        </p>
      </div>
      <LeadsClient rows={rows} provenanceOptions={provenance} />
    </div>
  );
}
