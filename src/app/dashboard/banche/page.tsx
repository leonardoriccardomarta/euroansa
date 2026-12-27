import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { getSession, isAdminLike } from "@/lib/auth";
import { db } from "@/db";
import { bankPolicies } from "@/db/schema";
import { ensureBankPolicySeed } from "@/lib/banks/ensure-seed";
import { BanksClient } from "@/components/dashboard/banks-client";

export const dynamic = "force-dynamic";

export default async function BanchePage() {
  const session = await getSession();
  if (!session) redirect("/login");

  await ensureBankPolicySeed(session.studioId);
  const rows = await db
    .select()
    .from(bankPolicies)
    .where(eq(bankPolicies.studioId, session.studioId))
    .orderBy(asc(bankPolicies.sortOrder), asc(bankPolicies.bankName));

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
          Banche
        </h1>
        <p className="mt-1 text-xs text-slate-600 sm:mt-2 sm:text-sm">
          Schede policy, parametri LTV, rapporti rata/reddito e procedure operative degli istituti di credito.
        </p>
      </div>
      <BanksClient rows={rows} isAdmin={isAdminLike(session.role)} />
    </div>
  );
}
