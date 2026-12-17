import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getSession, isAdminLike } from "@/lib/auth";
import { db } from "@/db";
import { agencyResources } from "@/db/schema";
import { ResourcesClient } from "@/components/dashboard/resources-client";

export const dynamic = "force-dynamic";

export default async function RisorsePage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const rows = await db
    .select()
    .from(agencyResources)
    .where(eq(agencyResources.studioId, session.studioId))
    .orderBy(desc(agencyResources.createdAt));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Risorse</h1>
        <p className="mt-2 text-slate-600">
          Modulistica, template, policy e documenti di filiale.
        </p>
      </div>
      <ResourcesClient
        rows={rows}
        isAdmin={isAdminLike(session.role)}
      />
    </div>
  );
}
