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
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Banche</h1>
        <p className="mt-2 text-slate-600">
          Contenuto completo foglio SCHEDA BANCHE: matrice rapida + policy
          estesa da ogni tab (processo, RRR, particolarità…). Anche INTESA.
        </p>
      </div>
      <BanksClient rows={rows} isAdmin={isAdminLike(session.role)} />
    </div>
  );
}
