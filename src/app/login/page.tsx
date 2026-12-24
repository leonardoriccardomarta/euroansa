import type { Metadata } from "next";
import { count, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { ensureSchema } from "@/lib/db/ensure-schema";
import { LoginForm } from "@/components/auth/login-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Accedi",
};

export default async function LoginPage() {
  const session = await getSession();
  if (session) {
    redirect(session.role === "SUPER_ADMIN" ? "/dashboard/centrale" : "/dashboard");
  }

  let showSetupLink = false;
  const schema = await ensureSchema();
  if (schema.ok) {
    try {
      const [row] = await db
        .select({ n: count() })
        .from(users)
        .where(eq(users.role, "SUPER_ADMIN"));
      showSetupLink = Number(row?.n ?? 0) === 0;
    } catch {
      showSetupLink = false;
    }
  }

  return <LoginForm showSetupLink={showSetupLink} />;
}
