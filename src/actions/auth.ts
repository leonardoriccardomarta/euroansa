"use server";

import { and, count, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { studioInvites, studios, users } from "@/db/schema";
import {
  authenticateUser,
  createSession,
  destroySession,
  hashPassword,
  isPlatformOwnerEmail,
  requireAdmin,
  requireSession,
  requireSuperAdmin,
  verifyPassword,
} from "@/lib/auth";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import { ensureSchema } from "@/lib/db/ensure-schema";
import { clampSharePercent } from "@/lib/economics";

export async function loginAction(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  const user = await authenticateUser(email, password);
  if (!user) {
    return { error: "Email o password non validi (o account/studio disattivato)" };
  }

  const studioId = user.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;
  await createSession({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    studioId,
    ...(user.role === "SUPER_ADMIN" ? { activeStudioId: studioId } : {}),
  });

  if (user.role === "SUPER_ADMIN") {
    redirect("/dashboard/centrale");
  }
  redirect("/dashboard");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

export async function switchSuperAdminStudioAction(targetStudioId: string) {
  const session = await requireSuperAdmin();
  const cleanId = targetStudioId.trim();
  if (!cleanId) return { error: "Studio non valido" };

  const [studio] = await db
    .select({ id: studios.id, name: studios.name })
    .from(studios)
    .where(eq(studios.id, cleanId))
    .limit(1);

  if (!studio) return { error: "Studio non trovato" };

  await createSession({
    id: session.id,
    email: session.email,
    name: session.name,
    role: "SUPER_ADMIN",
    studioId: studio.id,
    activeStudioId: studio.id,
  });

  revalidatePath("/dashboard", "layout");
  return { ok: true as const, studioName: studio.name };
}

export async function createStudioBrokerAction(
  formData: FormData,
): Promise<{ ok: true; brokerId: string } | { error: string }> {
  const session = await requireAdmin();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const name = String(formData.get("name") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!name) return { error: "Nome e cognome obbligatori" };
  if (!email || !email.includes("@")) {
    return { error: "Inserisci un indirizzo email valido" };
  }
  if (password.length < 6) {
    return { error: "La password deve avere almeno 6 caratteri" };
  }

  const [studio] = await db
    .select({
      id: studios.id,
      maxBrokers: studios.maxBrokers,
    })
    .from(studios)
    .where(eq(studios.id, session.studioId))
    .limit(1);

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing) {
    return { error: `Esiste già un account con email ${email}` };
  }

  if (studio && session.role !== "SUPER_ADMIN") {
    const [brokerCountRow] = await db
      .select({ n: count() })
      .from(users)
      .where(and(eq(users.studioId, session.studioId), eq(users.role, "BROKER")));
    const currentBrokers = Number(brokerCountRow?.n ?? 0);
    if (currentBrokers >= studio.maxBrokers) {
      return {
        error: `Limite piano raggiunto (${currentBrokers}/${studio.maxBrokers} broker). Contatta la Centrale Operativa per aumentare i posti.`,
      };
    }
  }

  const passwordHash = await hashPassword(password);
  const payoutSharePercent = clampSharePercent(
    formData.get("payoutSharePercent"),
    0.3,
  );

  const [inserted] = await db
    .insert(users)
    .values({
      studioId: session.studioId,
      email,
      name,
      passwordHash,
      role: "BROKER",
      isActive: true,
      payoutSharePercent,
      overrideOnOthersPercent: 0,
    })
    .returning({ id: users.id });

  revalidatePath("/dashboard/users");
  revalidatePath("/dashboard");
  return { ok: true, brokerId: inserted!.id };
}

export async function createUserAction(formData: FormData): Promise<void> {
  await createStudioBrokerAction(formData);
}

export async function updateUserSharesAction(formData: FormData): Promise<void> {
  const session = await requireAdmin();
  const userId = String(formData.get("userId") ?? "").trim();
  if (!userId) return;

  const payoutSharePercent = clampSharePercent(
    formData.get("payoutSharePercent"),
    0.3,
  );
  const overrideOnOthersPercent = clampSharePercent(
    formData.get("overrideOnOthersPercent"),
    0,
  );

  await db
    .update(users)
    .set({ payoutSharePercent, overrideOnOthersPercent })
    .where(and(eq(users.id, userId), eq(users.studioId, session.studioId)));

  revalidatePath("/dashboard/users");
  revalidatePath("/dashboard/rogitate");
}

export async function studioAdminUpdateBrokerAction(params: {
  userId: string;
  email?: string;
  newPassword?: string;
  isActive?: boolean;
}): Promise<{ ok: true } | { error: string }> {
  const session = await requireAdmin();
  const [target] = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.id, params.userId),
        eq(users.studioId, session.studioId),
        eq(users.role, "BROKER"),
      ),
    )
    .limit(1);

  if (!target) {
    return { error: "Broker non trovato in questo studio" };
  }

  const patch: Partial<typeof users.$inferInsert> = {};

  if (params.email !== undefined) {
    const cleanEmail = params.email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return { error: "Email non valida" };
    }
    if (cleanEmail !== target.email) {
      const [dup] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, cleanEmail), ne(users.id, target.id)))
        .limit(1);
      if (dup) {
        return { error: `Email ${cleanEmail} già in uso` };
      }
      patch.email = cleanEmail;
    }
  }

  if (params.newPassword && params.newPassword.trim()) {
    const pwd = params.newPassword.trim();
    if (pwd.length < 6) {
      return { error: "La nuova password deve avere almeno 6 caratteri" };
    }
    patch.passwordHash = await hashPassword(pwd);
  }

  if (params.isActive !== undefined) {
    patch.isActive = params.isActive;
  }

  if (Object.keys(patch).length > 0) {
    await db
      .update(users)
      .set(patch)
      .where(and(eq(users.id, target.id), eq(users.studioId, session.studioId)));
  }

  revalidatePath("/dashboard/users");
  return { ok: true };
}

export async function changeOwnPasswordAction(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: true } | { error: string }> {
  const session = await requireSession();
  if (!params.newPassword || params.newPassword.length < 8) {
    return { error: "La nuova password deve avere almeno 8 caratteri" };
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.id))
    .limit(1);
  if (!user) return { error: "Utente non trovato" };

  const ok = await verifyPassword(params.currentPassword, user.passwordHash);
  if (!ok) return { error: "Password attuale non corretta" };

  const passwordHash = await hashPassword(params.newPassword);
  await db
    .update(users)
    .set({ passwordHash })
    .where(eq(users.id, session.id));

  return { ok: true };
}

export async function deleteUserAction(formData: FormData) {
  const session = await requireAdmin();
  const userId = String(formData.get("userId") ?? "");
  if (!userId || session.id === userId) return;

  const [target] = await db
    .select({ id: users.id, role: users.role, studioId: users.studioId })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.studioId, session.studioId)))
    .limit(1);

  if (!target || target.role !== "BROKER") {
    return;
  }

  await db
    .delete(users)
    .where(and(eq(users.id, userId), eq(users.studioId, session.studioId)));

  revalidatePath("/dashboard/users");
}

export async function inspectStudioInviteAction(rawCode: string): Promise<
  | {
      ok: true;
      studioName: string;
      studioCity: string;
      role: "ADMIN" | "BROKER";
      label: string | null;
      remainingUses: number;
    }
  | { ok: false; error: string }
> {
  await ensureSchema();
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    return { ok: false, error: "Inserisci un codice invito valido." };
  }

  const [row] = await db
    .select({
      invite: studioInvites,
      studioName: studios.name,
      studioCity: studios.city,
      studioActive: studios.isActive,
    })
    .from(studioInvites)
    .innerJoin(studios, eq(studioInvites.studioId, studios.id))
    .where(eq(studioInvites.code, code))
    .limit(1);

  if (!row) {
    return { ok: false, error: "Codice invito non trovato." };
  }
  if (!row.studioActive) {
    return { ok: false, error: "Questo studio è momentaneamente sospeso." };
  }
  if (!row.invite.isActive || row.invite.usedCount >= row.invite.maxUses) {
    return { ok: false, error: "Questo codice invito è già stato utilizzato o disattivato." };
  }
  if (row.invite.expiresAt && row.invite.expiresAt.getTime() < Date.now()) {
    return { ok: false, error: "Questo codice invito è scaduto." };
  }

  return {
    ok: true,
    studioName: row.studioName,
    studioCity: row.studioCity,
    role: row.invite.role === "BROKER" ? "BROKER" : "ADMIN",
    label: row.invite.label,
    remainingUses: Math.max(0, row.invite.maxUses - row.invite.usedCount),
  };
}

export async function registerWithStudioInviteAction(params: {
  code: string;
  name: string;
  email: string;
  password: string;
}): Promise<{ ok: true } | { error: string }> {
  await ensureSchema();
  const code = params.code.trim().toUpperCase();
  const name = params.name.trim();
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (!code) return { error: "Codice invito obbligatorio." };
  if (name.length < 2) return { error: "Inserisci il nome e cognome." };
  if (!email || !email.includes("@")) return { error: "Email non valida." };
  if (!password || password.length < 8) {
    return { error: "La password deve contenere almeno 8 caratteri." };
  }

  const [row] = await db
    .select({
      invite: studioInvites,
      studio: studios,
    })
    .from(studioInvites)
    .innerJoin(studios, eq(studioInvites.studioId, studios.id))
    .where(eq(studioInvites.code, code))
    .limit(1);

  if (!row) return { error: "Codice invito non valido." };
  if (!row.studio.isActive) {
    return { error: "Lo studio collegato all'invito non è attivo." };
  }
  if (!row.invite.isActive || row.invite.usedCount >= row.invite.maxUses) {
    return { error: "Codice invito esaurito o disattivato." };
  }
  if (row.invite.expiresAt && row.invite.expiresAt.getTime() < Date.now()) {
    return { error: "Codice invito scaduto." };
  }

  const [dup] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (dup) {
    return {
      error: "Esiste già un account con questa email. Effettua il login.",
    };
  }

  const assignedRole = row.invite.role === "BROKER" ? "BROKER" : "ADMIN";

  if (assignedRole === "BROKER") {
    const [brokerCountRow] = await db
      .select({ n: count() })
      .from(users)
      .where(
        and(eq(users.studioId, row.studio.id), eq(users.role, "BROKER")),
      );
    if (Number(brokerCountRow?.n ?? 0) >= row.studio.maxBrokers) {
      return {
        error: `Limite massimo broker (${row.studio.maxBrokers}) raggiunto per ${row.studio.name}.`,
      };
    }
  }

  const passwordHash = await hashPassword(password);
  const [createdUser] = await db
    .insert(users)
    .values({
      studioId: row.studio.id,
      email,
      name,
      passwordHash,
      role: assignedRole,
      isActive: true,
      payoutSharePercent: 0.3,
      overrideOnOthersPercent: 0,
    })
    .returning();

  const nextUsed = row.invite.usedCount + 1;
  await db
    .update(studioInvites)
    .set({
      usedCount: nextUsed,
      isActive: nextUsed < row.invite.maxUses,
    })
    .where(eq(studioInvites.id, row.invite.id));

  await createSession({
    id: createdUser!.id,
    email: createdUser!.email,
    name: createdUser!.name,
    role: createdUser!.role,
    studioId: row.studio.id,
  });

  return { ok: true };
}

export async function bootstrapSuperAdminAction(params: {
  name: string;
  email: string;
  password: string;
  masterSecret?: string;
}): Promise<{ ok: true } | { error: string }> {
  await ensureSchema();
  const email = params.email.trim().toLowerCase();
  const name = params.name.trim();
  const password = params.password;

  if (!isPlatformOwnerEmail(email)) {
    return {
      error:
        "Email non autorizzata per il bootstrap Centrale Operativa.",
    };
  }
  if (name.length < 2) return { error: "Nome obbligatorio." };
  if (!password || password.length < 8) {
    return { error: "La password deve avere almeno 8 caratteri." };
  }

  const [saRow] = await db
    .select({ n: count() })
    .from(users)
    .where(eq(users.role, "SUPER_ADMIN"));
  const superAdminCount = Number(saRow?.n ?? 0);

  if (superAdminCount > 0) {
    const provided = params.masterSecret?.trim() ?? "";
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authSecret = process.env.AUTH_SECRET?.trim();
    const validSecret =
      Boolean(provided) &&
      ((cronSecret && provided === cronSecret) ||
        (authSecret && provided === authSecret));
    if (!validSecret) {
      return {
        error:
          "Un account Super-Admin esiste già. Accedi dal login oppure inserisci il master secret.",
      };
    }
  }

  const passwordHash = await hashPassword(password);
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  let targetUserId: string;
  let targetStudioId = DEFAULT_EUROANSA_STUDIO_ID;

  if (existing) {
    await db
      .update(users)
      .set({
        name,
        passwordHash,
        role: "SUPER_ADMIN",
        isActive: true,
      })
      .where(eq(users.id, existing.id));
    targetUserId = existing.id;
    targetStudioId = existing.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;
  } else {
    const [inserted] = await db
      .insert(users)
      .values({
        studioId: DEFAULT_EUROANSA_STUDIO_ID,
        email,
        name,
        passwordHash,
        role: "SUPER_ADMIN",
        isActive: true,
        payoutSharePercent: 0,
        overrideOnOthersPercent: 0,
      })
      .returning();
    targetUserId = inserted!.id;
  }

  await createSession({
    id: targetUserId,
    email,
    name,
    role: "SUPER_ADMIN",
    studioId: targetStudioId,
    activeStudioId: targetStudioId,
  });

  return { ok: true };
}
