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
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
          Risorse
        </h1>
        <p className="mt-1 text-xs text-slate-600 sm:mt-2 sm:text-sm">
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
