import { count, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { ensureSchema } from "@/lib/db/ensure-schema";
import { CentraleSetupForm } from "@/components/auth/centrale-setup-form";

export const dynamic = "force-dynamic";

export default async function CentraleSetupPage() {
  const session = await getSession();
  if (session?.role === "SUPER_ADMIN") {
    redirect("/dashboard/centrale");
  }

  let hasExistingSuperAdmin = false;
  const schema = await ensureSchema();
  if (schema.ok) {
    try {
      const [row] = await db
        .select({ n: count() })
        .from(users)
        .where(eq(users.role, "SUPER_ADMIN"));
      hasExistingSuperAdmin = Number(row?.n ?? 0) > 0;
    } catch {
      hasExistingSuperAdmin = false;
    }
  }

  return <CentraleSetupForm hasExistingSuperAdmin={hasExistingSuperAdmin} />;
}
