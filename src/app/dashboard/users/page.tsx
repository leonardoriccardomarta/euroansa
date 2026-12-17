import { and, desc, eq, ne } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession, isAdminLike } from "@/lib/auth";
import { getStudioById } from "@/lib/studio-context";
import { StudioUsersClient } from "@/components/dashboard/studio-users-client";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const session = await getSession();
  if (!session || !isAdminLike(session.role)) redirect("/dashboard");

  const [studio, studioUsers] = await Promise.all([
    getStudioById(session.studioId),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        payoutSharePercent: users.payoutSharePercent,
        overrideOnOthersPercent: users.overrideOnOthersPercent,
      })
      .from(users)
      .where(
        and(
          eq(users.studioId, session.studioId),
          ne(users.role, "SUPER_ADMIN"),
        ),
      )
      .orderBy(desc(users.createdAt)),
  ]);

  return (
    <StudioUsersClient
      studioName={studio?.name ?? "Studio"}
      maxBrokers={studio?.maxBrokers ?? 5}
      isSuperAdmin={session.role === "SUPER_ADMIN"}
      users={studioUsers}
    />
  );
}
