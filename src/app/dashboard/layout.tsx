import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getSession, isAdminLike } from "@/lib/auth";
import { StudioBillingGate } from "@/components/billing/studio-billing-gate";
import { AppShell } from "@/components/layout/app-shell";
import { evaluateStudioBilling } from "@/lib/billing/studio-billing";
import { ensureSchema } from "@/lib/db/ensure-schema";
import { SchemaBanner } from "@/components/dashboard/schema-banner";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getStudioById, listAllStudios } from "@/lib/studio-context";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const schema = await ensureSchema();
  const isSuperAdmin = session.role === "SUPER_ADMIN";
  const adminLike = isAdminLike(session.role);

  const [userRow, activeStudio, allStudios] = await Promise.all([
    db
      .select({ tutorialCompletedAt: users.tutorialCompletedAt })
      .from(users)
      .where(eq(users.id, session.id))
      .limit(1),
    getStudioById(session.studioId),
    isSuperAdmin ? listAllStudios() : Promise.resolve([]),
  ]);

  const billingSnapshot = activeStudio
    ? evaluateStudioBilling(activeStudio)
    : null;

  return (
    <AppShell
      userName={session.name}
      isAdmin={adminLike}
      isSuperAdmin={isSuperAdmin}
      activeStudio={
        activeStudio
          ? {
              id: activeStudio.id,
              name: activeStudio.name,
              city: activeStudio.city,
            }
          : null
      }
      allStudios={allStudios.map((s) => ({
        id: s.id,
        name: s.name,
        city: s.city,
      }))}
      tutorialDone={Boolean(userRow[0]?.tutorialCompletedAt)}
    >
      {!schema.ok && schema.error ? (
        <SchemaBanner error={schema.error} />
      ) : null}
      <StudioBillingGate
        studioName={activeStudio?.name ?? "Studio"}
        billing={billingSnapshot}
        isAdmin={adminLike}
        isSuperAdmin={isSuperAdmin}
      >
        {children}
      </StudioBillingGate>
    </AppShell>
  );
}
