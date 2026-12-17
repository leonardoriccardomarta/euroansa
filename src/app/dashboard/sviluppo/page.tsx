import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { getSession, isAdminLike } from "@/lib/auth";
import { db } from "@/db";
import { agencyDevelopment } from "@/db/schema";
import { SviluppoClient } from "@/components/dashboard/sviluppo-client";

export const dynamic = "force-dynamic";

export default async function SviluppoPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (isAdminLike(session.role)) redirect("/dashboard");

  const rows = await db
    .select()
    .from(agencyDevelopment)
    .where(
      and(
        eq(agencyDevelopment.brokerId, session.id),
        eq(agencyDevelopment.studioId, session.studioId),
      ),
    )
    .orderBy(desc(agencyDevelopment.updatedAt));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Sviluppo</h1>
        <p className="mt-2 text-slate-600">
          I tuoi rapporti con agenzie partner: fase contatto e consolidamento.
        </p>
      </div>
      <SviluppoClient rows={rows} />
    </div>
  );
}
