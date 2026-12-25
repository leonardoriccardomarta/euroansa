import { and, asc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import {
  applications,
  bankPolicies,
  studios,
  systemSettings,
  type Application,
  type BudgetTargets,
  type Studio,
  type SystemSettings,
  type UserRole,
} from "@/db/schema";
import { getBankPolicySeedsForStudio } from "@/lib/banks/seed-policies";
import {
  DEFAULT_EUROANSA_STUDIO_ID,
  resolveStudioOfficeFolderName,
  type StudioCustomConfig,
} from "@/lib/config/studio-config";

function slugifyBank(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80) || `banca-${Date.now()}`
  );
}

export async function getStudioById(studioId: string): Promise<Studio | null> {
  const [row] = await db
    .select()
    .from(studios)
    .where(eq(studios.id, studioId))
    .limit(1);
  if (row) return row;

  if (studioId !== DEFAULT_EUROANSA_STUDIO_ID) return null;
  const [fallback] = await db
    .select()
    .from(studios)
    .where(eq(studios.id, DEFAULT_EUROANSA_STUDIO_ID))
    .limit(1);
  return fallback ?? null;
}

export async function listAllStudios(): Promise<Studio[]> {
  return db
    .select()
    .from(studios)
    .orderBy(asc(studios.createdAt), asc(studios.name));
}

export async function getStudioConfigAndFolder(studioId: string): Promise<{
  studio: Studio | null;
  config: StudioCustomConfig;
  officeFolderName: string;
  isDefaultEuroansa: boolean;
}> {
  const studio = await getStudioById(studioId);
  const isDefaultEuroansa = studioId === DEFAULT_EUROANSA_STUDIO_ID;
  const config = (studio?.config ?? {}) as StudioCustomConfig;
  const officeFolderName = resolveStudioOfficeFolderName(
    config,
    isDefaultEuroansa,
  );
  return { studio, config, officeFolderName, isDefaultEuroansa };
}

export async function getStudioSettings(
  studioId: string,
): Promise<SystemSettings> {
  const isDefault = studioId === DEFAULT_EUROANSA_STUDIO_ID;
  const whereClause = isDefault
    ? or(eq(systemSettings.id, "global"), eq(systemSettings.studioId, studioId))
    : or(eq(systemSettings.id, studioId), eq(systemSettings.studioId, studioId));

  const rows = await db.select().from(systemSettings).where(whereClause);
  const preferred =
    (isDefault ? rows.find((r) => r.id === "global") : rows[0]) ?? rows[0];

  if (preferred) {
    return preferred;
  }

  return {
    id: isDefault ? "global" : studioId,
    studioId,
    secretaryEmail:
      process.env.SECRETARY_EMAIL_DEFAULT ?? "segreteria@example.com",
    brokerName: "Broker",
    autoSendToSecretary: true,
    collaboratorSharePercent: 0.35,
    provenanceOptions: [],
    budgetTargets: null,
    budgetYear: "2026",
  };
}

export async function upsertStudioSettings(
  studioId: string,
  patch: {
    secretaryEmail?: string;
    brokerName?: string;
    autoSendToSecretary?: boolean;
    collaboratorSharePercent?: number;
    provenanceOptions?: string[];
    budgetTargets?: BudgetTargets | null;
    budgetYear?: string | null;
  },
): Promise<void> {
  const existing = await getStudioSettings(studioId);
  const targetId =
    existing.id ||
    (studioId === DEFAULT_EUROANSA_STUDIO_ID ? "global" : studioId);

  const [inDb] = await db
    .select({ id: systemSettings.id })
    .from(systemSettings)
    .where(eq(systemSettings.id, targetId))
    .limit(1);

  if (inDb) {
    await db
      .update(systemSettings)
      .set({
        studioId,
        ...(patch.secretaryEmail !== undefined
          ? { secretaryEmail: patch.secretaryEmail }
          : {}),
        ...(patch.brokerName !== undefined
          ? { brokerName: patch.brokerName }
          : {}),
        ...(patch.autoSendToSecretary !== undefined
          ? { autoSendToSecretary: patch.autoSendToSecretary }
          : {}),
        ...(patch.collaboratorSharePercent !== undefined
          ? { collaboratorSharePercent: patch.collaboratorSharePercent }
          : {}),
        ...(patch.provenanceOptions !== undefined
          ? { provenanceOptions: patch.provenanceOptions }
          : {}),
        ...(patch.budgetTargets !== undefined
          ? { budgetTargets: patch.budgetTargets }
          : {}),
        ...(patch.budgetYear !== undefined
          ? { budgetYear: patch.budgetYear }
          : {}),
      })
      .where(eq(systemSettings.id, targetId));
  } else {
    await db.insert(systemSettings).values({
      id: targetId,
      studioId,
      secretaryEmail: patch.secretaryEmail ?? existing.secretaryEmail,
      brokerName: patch.brokerName ?? existing.brokerName,
      autoSendToSecretary:
        patch.autoSendToSecretary ?? existing.autoSendToSecretary,
      collaboratorSharePercent:
        patch.collaboratorSharePercent ?? existing.collaboratorSharePercent,
      provenanceOptions: patch.provenanceOptions ?? existing.provenanceOptions,
      budgetTargets:
        patch.budgetTargets !== undefined
          ? patch.budgetTargets
          : existing.budgetTargets,
      budgetYear: patch.budgetYear ?? existing.budgetYear,
    });
  }
}

/**
 * Sincronizza le schede banca attive di uno studio a partire dalla selezione
 * effettuata nella Centrale Operativa (+ eventuali banche custom).
 */
export async function syncStudioBanksFromSelection(params: {
  studioId: string;
  selectedSlugs: string[];
  customBankNames?: string[];
}): Promise<{ activeSlugs: string[] }> {
  const { studioId } = params;
  const studioSeeds = getBankPolicySeedsForStudio(studioId);
  const seedBySlug = new Map(studioSeeds.map((b) => [b.slug, b]));
  const seedByName = new Map(
    studioSeeds.map((b) => [b.bankName.toLowerCase(), b]),
  );

  const selectedSet = new Set(
    params.selectedSlugs.map((s) => s.trim().toLowerCase()).filter(Boolean),
  );
  const customNames = (params.customBankNames ?? [])
    .map((n) => n.trim())
    .filter(Boolean);

  const existing = await db
    .select()
    .from(bankPolicies)
    .where(eq(bankPolicies.studioId, studioId));
  const existingBySlug = new Map(existing.map((r) => [r.slug, r]));

  const desiredSlugs = new Set<string>();

  for (const seed of studioSeeds) {
    const match =
      selectedSet.has(seed.slug.toLowerCase()) ||
      selectedSet.has(seed.bankName.toLowerCase());
    if (!match) continue;
    desiredSlugs.add(seed.slug);

    const hit = existingBySlug.get(seed.slug);
    if (!hit) {
      await db.insert(bankPolicies).values({
        studioId,
        bankName: seed.bankName,
        slug: seed.slug,
        summary: seed.summary,
        rows: seed.rows,
        detailText: seed.detailText ?? null,
        sortOrder: seed.sortOrder,
      });
    }
  }

  let customSort = 500;
  for (const rawName of customNames) {
    const matchedSeed =
      seedByName.get(rawName.toLowerCase()) ??
      seedBySlug.get(slugifyBank(rawName));
    if (matchedSeed) {
      if (!desiredSlugs.has(matchedSeed.slug)) {
        desiredSlugs.add(matchedSeed.slug);
        if (!existingBySlug.has(matchedSeed.slug)) {
          await db.insert(bankPolicies).values({
            studioId,
            bankName: matchedSeed.bankName,
            slug: matchedSeed.slug,
            summary: matchedSeed.summary,
            rows: matchedSeed.rows,
            detailText: matchedSeed.detailText ?? null,
            sortOrder: matchedSeed.sortOrder,
          });
        }
      }
      continue;
    }

    const customSlug = slugifyBank(rawName);
    desiredSlugs.add(customSlug);
    if (!existingBySlug.has(customSlug)) {
      await db.insert(bankPolicies).values({
        studioId,
        bankName: rawName.slice(0, 120),
        slug: customSlug,
        summary: `Policy operativa ${rawName}`,
        rows: [],
        detailText: null,
        sortOrder: customSort++,
      });
    }
  }

  // Rimuovi le banche deselezionate (solo per questo studio!)
  for (const row of existing) {
    if (!desiredSlugs.has(row.slug)) {
      await db
        .delete(bankPolicies)
        .where(
          and(eq(bankPolicies.id, row.id), eq(bankPolicies.studioId, studioId)),
        );
    }
  }

  return { activeSlugs: [...desiredSlugs] };
}

export async function assertStudioApplicationAccess(
  session: { id: string; role: UserRole; studioId: string },
  applicationId: string,
): Promise<{ app: Application } | { error: string }> {
  const [app] = await db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .limit(1);

  if (!app) {
    return { error: "Pratica non trovata" };
  }

  const appStudioId = app.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;
  if (appStudioId !== session.studioId) {
    return { error: "Pratica appartenente ad un altro studio" };
  }

  const adminLike =
    session.role === "ADMIN" || session.role === "SUPER_ADMIN";
  if (app.isTest && !adminLike) {
    return { error: "Accesso negato" };
  }
  if (!adminLike && app.brokerId !== session.id) {
    return { error: "Accesso negato" };
  }

  return { app };
}
