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
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
          Sviluppo
        </h1>
        <p className="mt-1 text-xs text-slate-600 sm:mt-2 sm:text-sm">
          I tuoi rapporti con agenzie partner: fase contatto e consolidamento.
        </p>
      </div>
      <SviluppoClient rows={rows} />
    </div>
  );
}
