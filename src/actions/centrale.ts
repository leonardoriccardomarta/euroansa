"use server";

import { randomBytes } from "crypto";
import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import {
  studioInvites,
  studios,
  users,
  type DocumentType,
  type UserRole,
} from "@/db/schema";
import {
  hashPassword,
  requireSuperAdmin,
} from "@/lib/auth";
import { BANK_POLICY_SEEDS } from "@/lib/banks/seed-policies";
import {
  DEFAULT_EUROANSA_STUDIO_ID,
  DEFAULT_STUDIO_COUPLE_TEMPLATE,
  DEFAULT_STUDIO_SINGLE_TEMPLATE,
  type StudioCustomConfig,
} from "@/lib/config/studio-config";
import {
  getStudioById,
  syncStudioBanksFromSelection,
  upsertStudioSettings,
} from "@/lib/studio-context";

function slugifyStudio(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return base || `studio-${randomBytes(3).toString("hex")}`;
}

function generateInviteCode(prefixLabel: string): string {
  const prefix = prefixLabel
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "")
    .toUpperCase()
    .slice(0, 10);
  const rand = randomBytes(3).toString("hex").toUpperCase().slice(0, 5);
  return `${prefix || "STUDIO"}-${rand}`;
}

function cleanFolderList(rawList: string[]): string[] {
  return rawList
    .map((s) => s.replace(/[\\/]+/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export async function createStudioFromCentraleAction(params: {
  name: string;
  city: string;
  maxBrokers: number;
  secretaryEmail: string;
  officeFolderName?: string;
  singleSubfolders?: string[];
  coupleSubfolders?: string[];
  enabledDocumentTypes?: DocumentType[];
  customDocumentLabels?: Partial<Record<DocumentType, string>>;
  enabledBankSlugs?: string[];
  customBankNames?: string[];
  generateAdminInvite?: boolean;
  inviteLabel?: string;
  adminName?: string;
  adminEmail?: string;
  adminPassword?: string;
}): Promise<
  | {
      ok: true;
      studioId: string;
      inviteCode: string | null;
      adminCreatedEmail: string | null;
    }
  | { error: string }
> {
  await requireSuperAdmin();

  const name = params.name.trim();
  const city = params.city.trim() || "Milano";
  if (name.length < 2) {
    return { error: "Inserisci il nome dello studio (almeno 2 caratteri)." };
  }

  const maxBrokers = Math.min(500, Math.max(1, Math.round(params.maxBrokers || 5)));
  const secretaryEmail =
    params.secretaryEmail.trim().toLowerCase() || "segreteria@example.com";

  // Pre-valida eventuale admin diretto prima di creare lo studio
  const adminEmail = params.adminEmail?.trim().toLowerCase() || "";
  const adminName = params.adminName?.trim() || "";
  const adminPassword = params.adminPassword?.trim() || "";

  if (adminEmail || adminPassword) {
    if (!adminEmail || !adminEmail.includes("@")) {
      return { error: "Email admin non valida." };
    }
    if (!adminName) {
      return { error: "Inserisci il nome dell'Admin dello studio." };
    }
    if (adminPassword.length < 8) {
      return { error: "La password dell'Admin deve avere almeno 8 caratteri." };
    }
    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, adminEmail))
      .limit(1);
    if (existingUser) {
      return { error: `L'email ${adminEmail} è già registrata sulla piattaforma.` };
    }
  }

  // Risolvi slug unico
  const baseSlug = slugifyStudio(name);
  const [slugCollision] = await db
    .select({ id: studios.id })
    .from(studios)
    .where(eq(studios.slug, baseSlug))
    .limit(1);
  const finalSlug = slugCollision
    ? `${baseSlug}-${randomBytes(2).toString("hex")}`
    : baseSlug;

  const officeFolder = params.officeFolderName?.trim() || "MODULI STUDIO";
  const singleTpl = cleanFolderList(params.singleSubfolders ?? []);
  const coupleTpl = cleanFolderList(params.coupleSubfolders ?? []);
  const enabledDocs = (params.enabledDocumentTypes ?? []).filter(Boolean);
  const selectedBanks = (params.enabledBankSlugs ?? []).filter(Boolean);
  const customBanks = (params.customBankNames ?? []).map((b) => b.trim()).filter(Boolean);

  const config: StudioCustomConfig = {
    officeFolderName: officeFolder,
    singleSubfoldersTemplate:
      singleTpl.length > 0 ? singleTpl : [...DEFAULT_STUDIO_SINGLE_TEMPLATE],
    coupleSubfoldersTemplate:
      coupleTpl.length > 0 ? coupleTpl : [...DEFAULT_STUDIO_COUPLE_TEMPLATE],
    ...(enabledDocs.length > 0 ? { enabledDocumentTypes: enabledDocs } : {}),
    ...(params.customDocumentLabels &&
    Object.keys(params.customDocumentLabels).length > 0
      ? { customDocumentLabels: params.customDocumentLabels }
      : {}),
    ...(selectedBanks.length > 0 || customBanks.length > 0
      ? {
          enabledBanks: [
            ...selectedBanks,
            ...customBanks,
          ],
        }
      : {}),
  };

  const [createdStudio] = await db
    .insert(studios)
    .values({
      name,
      slug: finalSlug,
      city,
      isActive: true,
      maxBrokers,
      config,
    })
    .returning();

  if (!createdStudio) {
    return { error: "Errore creazione studio." };
  }

  await upsertStudioSettings(createdStudio.id, {
    secretaryEmail,
    brokerName: name,
    autoSendToSecretary: true,
    collaboratorSharePercent: 0.35,
  });

  // Popola le banche dello studio (se nessuna selezionata, popola tutte le banche standard)
  const effectiveBankSlugs =
    selectedBanks.length > 0
      ? selectedBanks
      : customBanks.length > 0
        ? []
        : BANK_POLICY_SEEDS.map((b) => b.slug);
  await syncStudioBanksFromSelection({
    studioId: createdStudio.id,
    selectedSlugs: effectiveBankSlugs,
    customBankNames: customBanks,
  });

  let adminCreatedEmail: string | null = null;
  if (adminEmail && adminPassword && adminName) {
    const passwordHash = await hashPassword(adminPassword);
    await db.insert(users).values({
      studioId: createdStudio.id,
      email: adminEmail,
      name: adminName,
      passwordHash,
      role: "ADMIN",
      isActive: true,
      payoutSharePercent: 0.3,
      overrideOnOthersPercent: 0,
    });
    adminCreatedEmail = adminEmail;
  }

  let inviteCode: string | null = null;
  if (params.generateAdminInvite !== false) {
    const code = generateInviteCode(name);
    await db.insert(studioInvites).values({
      studioId: createdStudio.id,
      code,
      role: "ADMIN",
      label: params.inviteLabel?.trim() || `Attivazione Admin - ${name}`,
      maxUses: 1,
      usedCount: 0,
      isActive: true,
    });
    inviteCode = code;
  }

  revalidatePath("/dashboard/centrale");
  revalidatePath("/dashboard", "layout");
  return {
    ok: true,
    studioId: createdStudio.id,
    inviteCode,
    adminCreatedEmail,
  };
}

export async function updateStudioDetailsAndConfigAction(params: {
  studioId: string;
  name: string;
  city: string;
  isActive: boolean;
  maxBrokers: number;
  secretaryEmail: string;
  officeFolderName: string;
  singleSubfolders: string[];
  coupleSubfolders: string[];
  enabledDocumentTypes: DocumentType[];
  customDocumentLabels?: Partial<Record<DocumentType, string>>;
  enabledBankSlugs: string[];
  customBankNames?: string[];
}): Promise<{ ok: true } | { error: string }> {
  await requireSuperAdmin();

  const existingStudio = await getStudioById(params.studioId);
  if (!existingStudio) return { error: "Studio non trovato." };

  const name = params.name.trim();
  if (name.length < 2) return { error: "Nome studio non valido." };
  const city = params.city.trim() || "Milano";
  const maxBrokers = Math.min(500, Math.max(1, Math.round(params.maxBrokers || 5)));

  // Lo studio storico Euroansa Inzago resta sempre attivo per sicurezza operativa
  const isActive =
    params.studioId === DEFAULT_EUROANSA_STUDIO_ID ? true : Boolean(params.isActive);

  const officeFolder =
    params.officeFolderName.trim() ||
    (params.studioId === DEFAULT_EUROANSA_STUDIO_ID
      ? "EUROANSA"
      : "MODULI STUDIO");
  const singleTpl = cleanFolderList(params.singleSubfolders);
  const coupleTpl = cleanFolderList(params.coupleSubfolders);
  const enabledDocs = params.enabledDocumentTypes.filter(Boolean);
  const cleanLabels: Partial<Record<DocumentType, string>> = {};
  for (const [k, v] of Object.entries(params.customDocumentLabels ?? {})) {
    if (typeof v === "string" && v.trim()) {
      cleanLabels[k as DocumentType] = v.trim();
    }
  }

  const selectedBanks = params.enabledBankSlugs.filter(Boolean);
  const customBanks = (params.customBankNames ?? []).map((b) => b.trim()).filter(Boolean);

  const nextConfig: StudioCustomConfig = {
    officeFolderName: officeFolder,
    singleSubfoldersTemplate:
      singleTpl.length > 0 ? singleTpl : [...DEFAULT_STUDIO_SINGLE_TEMPLATE],
    coupleSubfoldersTemplate:
      coupleTpl.length > 0 ? coupleTpl : [...DEFAULT_STUDIO_COUPLE_TEMPLATE],
    ...(enabledDocs.length > 0 ? { enabledDocumentTypes: enabledDocs } : {}),
    ...(Object.keys(cleanLabels).length > 0
      ? { customDocumentLabels: cleanLabels }
      : {}),
    ...(selectedBanks.length > 0 || customBanks.length > 0
      ? { enabledBanks: [...selectedBanks, ...customBanks] }
      : {}),
  };

  await db
    .update(studios)
    .set({
      name,
      city,
      isActive,
      maxBrokers,
      config: nextConfig,
      updatedAt: new Date(),
    })
    .where(eq(studios.id, params.studioId));

  if (params.secretaryEmail.trim()) {
    await upsertStudioSettings(params.studioId, {
      secretaryEmail: params.secretaryEmail.trim().toLowerCase(),
      brokerName: name,
    });
  }

  await syncStudioBanksFromSelection({
    studioId: params.studioId,
    selectedSlugs:
      selectedBanks.length > 0 || customBanks.length > 0
        ? selectedBanks
        : BANK_POLICY_SEEDS.map((b) => b.slug),
    customBankNames: customBanks,
  });

  revalidatePath("/dashboard/centrale");
  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/banche");
  return { ok: true };
}

export async function createStudioInviteAction(params: {
  studioId: string;
  role: "ADMIN" | "BROKER";
  label?: string;
  customCode?: string;
  maxUses?: number;
}) {
  await requireSuperAdmin();
  const studio = await getStudioById(params.studioId);
  if (!studio) return { error: "Studio non trovato." };

  const code = (
    params.customCode?.trim() || generateInviteCode(studio.name)
  )
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

  if (code.length < 4) {
    return { error: "Il codice deve avere almeno 4 caratteri." };
  }

  const maxUses = Math.min(100, Math.max(1, Math.round(params.maxUses ?? 1)));

  try {
    const [invite] = await db
      .insert(studioInvites)
      .values({
        studioId: params.studioId,
        code,
        role: params.role,
        label: params.label?.trim() || null,
        maxUses,
        usedCount: 0,
        isActive: true,
      })
      .returning();

    revalidatePath("/dashboard/centrale");
    return { ok: true as const, invite };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("unique") || msg.includes("duplicate")) {
      return { error: `Il codice "${code}" esiste già.` };
    }
    return { error: msg };
  }
}

export async function toggleStudioInviteAction(
  inviteId: string,
  nextActive: boolean,
) {
  await requireSuperAdmin();
  await db
    .update(studioInvites)
    .set({ isActive: nextActive })
    .where(eq(studioInvites.id, inviteId));
  revalidatePath("/dashboard/centrale");
  return { ok: true as const };
}

export async function deleteStudioInviteAction(inviteId: string) {
  await requireSuperAdmin();
  await db.delete(studioInvites).where(eq(studioInvites.id, inviteId));
  revalidatePath("/dashboard/centrale");
  return { ok: true as const };
}

export async function centraleCreateStudioUserAction(params: {
  studioId: string;
  name: string;
  email: string;
  password: string;
  role: "ADMIN" | "BROKER";
  payoutSharePercent?: number;
}): Promise<{ ok: true } | { error: string }> {
  await requireSuperAdmin();
  const studio = await getStudioById(params.studioId);
  if (!studio) return { error: "Studio non trovato." };

  const name = params.name.trim();
  const email = params.email.trim().toLowerCase();
  const password = params.password;

  if (!name) return { error: "Nome obbligatorio." };
  if (!email || !email.includes("@")) return { error: "Email non valida." };
  if (!password || password.length < 6) {
    return { error: "La password deve avere almeno 6 caratteri." };
  }

  const [dup] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (dup) return { error: `L'email ${email} è già registrata.` };

  const sharePct =
    typeof params.payoutSharePercent === "number" &&
    Number.isFinite(params.payoutSharePercent)
      ? Math.min(1, Math.max(0, params.payoutSharePercent > 1 ? params.payoutSharePercent / 100 : params.payoutSharePercent))
      : 0.3;

  const passwordHash = await hashPassword(password);
  await db.insert(users).values({
    studioId: params.studioId,
    name,
    email,
    passwordHash,
    role: params.role as UserRole,
    isActive: true,
    payoutSharePercent: params.role === "ADMIN" ? 0 : sharePct,
    overrideOnOthersPercent: 0,
  });

  revalidatePath("/dashboard/centrale");
  revalidatePath("/dashboard/users");
  return { ok: true };
}

export async function centraleResetUserPasswordAction(params: {
  userId: string;
  newPassword: string;
}): Promise<{ ok: true } | { error: string }> {
  await requireSuperAdmin();
  const pwd = params.newPassword.trim();
  if (pwd.length < 6) {
    return { error: "La password deve avere almeno 6 caratteri." };
  }

  const [target] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, params.userId))
    .limit(1);
  if (!target) return { error: "Utente non trovato." };
  if (target.role === "SUPER_ADMIN") {
    return { error: "Usa Cambio Password per il tuo profilo Super-Admin." };
  }

  const passwordHash = await hashPassword(pwd);
  await db
    .update(users)
    .set({ passwordHash })
    .where(eq(users.id, params.userId));

  revalidatePath("/dashboard/centrale");
  return { ok: true };
}

export async function centraleToggleUserActiveAction(params: {
  userId: string;
  isActive: boolean;
}): Promise<{ ok: true } | { error: string }> {
  const session = await requireSuperAdmin();
  if (params.userId === session.id) {
    return { error: "Non puoi disattivare il tuo account Super-Admin." };
  }

  const [target] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, params.userId))
    .limit(1);
  if (!target || target.role === "SUPER_ADMIN") {
    return { error: "Operazione non consentita." };
  }

  await db
    .update(users)
    .set({ isActive: params.isActive })
    .where(eq(users.id, params.userId));

  revalidatePath("/dashboard/centrale");
  return { ok: true };
}

export async function centraleDeleteUserAction(params: {
  userId: string;
}): Promise<{ ok: true } | { error: string }> {
  const session = await requireSuperAdmin();
  if (params.userId === session.id) {
    return { error: "Non puoi eliminare te stesso." };
  }

  const [target] = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.id, params.userId))
    .limit(1);
  if (!target || target.role === "SUPER_ADMIN") {
    return { error: "Non è possibile eliminare un Super-Admin." };
  }

  await db
    .delete(users)
    .where(and(eq(users.id, params.userId), ne(users.role, "SUPER_ADMIN")));

  revalidatePath("/dashboard/centrale");
  revalidatePath("/dashboard/users");
  return { ok: true };
}
