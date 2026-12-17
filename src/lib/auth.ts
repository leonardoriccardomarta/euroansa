import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { studios, users, type User, type UserRole } from "@/db/schema";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import { ensureSchema } from "@/lib/db/ensure-schema";

const COOKIE_NAME = "euroansa_session";

function getSecret() {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) throw new Error("AUTH_SECRET non configurata");
  return new TextEncoder().encode(secret);
}

/**
 * Email proprietario piattaforma abilitate al ruolo SUPER_ADMIN (Centrale Operativa).
 * info.inzago@euroansa.it e gli altri account @euroansa.it restano ADMIN/BROKER del loro studio.
 */
export const PLATFORM_OWNER_EMAILS = [
  "leonardoriccar.marta01@universitadipavia.it",
  "aiorchestratoor@gmail.com",
  "martaleo110@gmail.com",
];

export function isPlatformOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  const norm = email.trim().toLowerCase();
  if (PLATFORM_OWNER_EMAILS.some((e) => e.toLowerCase() === norm)) return true;
  const envOwner = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  return Boolean(envOwner && norm === envOwner);
}

export type { UserRole };

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  studioId: string;
};

export function isAdminLike(role: UserRole | string | null | undefined): boolean {
  return role === "ADMIN" || role === "SUPER_ADMIN";
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function createSession(
  user: SessionUser & { activeStudioId?: string },
) {
  const token = await new SignJWT({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    studioId: user.studioId,
    ...(user.activeStudioId ? { activeStudioId: user.activeStudioId } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("14d")
    .sign(getSecret());

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function destroySession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export const getSession = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(token, getSecret());
    payload = verified.payload as Record<string, unknown>;
  } catch {
    return null;
  }

  const userId = String(payload.id ?? "").trim();
  if (!userId) return null;

  const schema = await ensureSchema();
  if (!schema.ok) return null;

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      studioId: users.studioId,
      isActive: users.isActive,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user || user.isActive === false) {
    return null;
  }

  let resolvedStudioId = user.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;

  if (user.role === "SUPER_ADMIN") {
    const requestedStudio =
      typeof payload.activeStudioId === "string"
        ? payload.activeStudioId.trim()
        : "";
    if (requestedStudio) {
      const [targetStudio] = await db
        .select({ id: studios.id })
        .from(studios)
        .where(eq(studios.id, requestedStudio))
        .limit(1);
      if (targetStudio) {
        resolvedStudioId = targetStudio.id;
      }
    }
  } else {
    const [studioRow] = await db
      .select({ id: studios.id, isActive: studios.isActive })
      .from(studios)
      .where(eq(studios.id, resolvedStudioId))
      .limit(1);
    if (studioRow && studioRow.isActive === false) {
      return null;
    }
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    studioId: resolvedStudioId,
  };
});

export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new Error("Non autenticato");
  return session;
}

export async function requireAdmin(): Promise<SessionUser> {
  const session = await requireSession();
  if (!isAdminLike(session.role)) throw new Error("Permesso negato");
  return session;
}

export async function requireSuperAdmin(): Promise<SessionUser> {
  const session = await requireSession();
  if (session.role !== "SUPER_ADMIN") {
    throw new Error("Accesso riservato alla Centrale Operativa (Super-Admin)");
  }
  return session;
}

export async function authenticateUser(
  email: string,
  password: string,
): Promise<User | null> {
  const schema = await ensureSchema();
  if (!schema.ok) return null;

  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, normalized))
    .limit(1);

  if (!user || user.isActive === false) return null;

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return null;

  // Se non è Super-Admin, verifica che il proprio studio sia attivo
  if (user.role !== "SUPER_ADMIN") {
    const [studioRow] = await db
      .select({ isActive: studios.isActive })
      .from(studios)
      .where(eq(studios.id, user.studioId ?? DEFAULT_EUROANSA_STUDIO_ID))
      .limit(1);
    if (studioRow && studioRow.isActive === false) {
      return null;
    }
  }

  if (isPlatformOwnerEmail(user.email) && user.role !== "SUPER_ADMIN") {
    const [promoted] = await db
      .update(users)
      .set({ role: "SUPER_ADMIN" })
      .where(eq(users.id, user.id))
      .returning();
    if (promoted) return promoted;
  }

  return user;
}
