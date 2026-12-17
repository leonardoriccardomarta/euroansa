import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { bankPolicies, studios } from "@/db/schema";
import { BANK_POLICY_SEEDS } from "@/lib/banks/seed-policies";
import {
  DEFAULT_EUROANSA_STUDIO_ID,
  type StudioCustomConfig,
} from "@/lib/config/studio-config";

/**
 * Upsert completo dal seed (per slug e studio). Aggiorna summary/rows/detailText/sortOrder
 * e inserisce banche mancanti (rispettando eventuali `enabledBanks` dello studio).
 */
export async function syncBankPoliciesFromSeed(
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
): Promise<{
  inserted: number;
  updated: number;
}> {
  let inserted = 0;
  let updated = 0;
  const [studioRow] = await db
    .select({ config: studios.config })
    .from(studios)
    .where(eq(studios.id, studioId))
    .limit(1);
  const enabledBanks = ((studioRow?.config as StudioCustomConfig | null)
    ?.enabledBanks ?? [])
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const filterSet = enabledBanks.length > 0 ? new Set(enabledBanks) : null;

  const existing = await db
    .select()
    .from(bankPolicies)
    .where(eq(bankPolicies.studioId, studioId));
  const bySlug = new Map(existing.map((r) => [r.slug, r]));
  const byName = new Map(
    existing.map((r) => [r.bankName.toLowerCase(), r]),
  );

  for (const seed of BANK_POLICY_SEEDS) {
    if (
      filterSet &&
      !filterSet.has(seed.slug.toLowerCase()) &&
      !filterSet.has(seed.bankName.toLowerCase())
    ) {
      continue;
    }

    const hit =
      bySlug.get(seed.slug) ?? byName.get(seed.bankName.toLowerCase());
    if (hit) {
      await db
        .update(bankPolicies)
        .set({
          studioId,
          bankName: seed.bankName,
          slug: seed.slug,
          summary: seed.summary,
          rows: seed.rows,
          detailText: seed.detailText ?? null,
          sortOrder: seed.sortOrder,
          updatedAt: new Date(),
        })
        .where(and(eq(bankPolicies.id, hit.id), eq(bankPolicies.studioId, studioId)));
      updated += 1;
    } else {
      await db.insert(bankPolicies).values({
        studioId,
        bankName: seed.bankName,
        slug: seed.slug,
        summary: seed.summary,
        rows: seed.rows,
        detailText: seed.detailText ?? null,
        sortOrder: seed.sortOrder,
      });
      inserted += 1;
    }
  }

  return { inserted, updated };
}

/**
 * Se vuoto / seed vecchio / manca dettaglio tab per questo studio: sincronizza dal seed.
 */
export async function ensureBankPolicySeed(
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
): Promise<number> {
  const existing = await db
    .select()
    .from(bankPolicies)
    .where(eq(bankPolicies.studioId, studioId));
  if (existing.length === 0) {
    const [studioRow] = await db
      .select({ config: studios.config })
      .from(studios)
      .where(eq(studios.id, studioId))
      .limit(1);
    const enabledBanks = ((studioRow?.config as StudioCustomConfig | null)
      ?.enabledBanks ?? [])
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const filterSet = enabledBanks.length > 0 ? new Set(enabledBanks) : null;

    const toInsert = BANK_POLICY_SEEDS.filter((b) =>
      filterSet
        ? filterSet.has(b.slug.toLowerCase()) ||
          filterSet.has(b.bankName.toLowerCase())
        : true,
    );
    if (toInsert.length === 0) return 0;

    await db.insert(bankPolicies).values(
      toInsert.map((b) => ({
        studioId,
        bankName: b.bankName,
        slug: b.slug,
        summary: b.summary,
        rows: b.rows,
        detailText: b.detailText ?? null,
        sortOrder: b.sortOrder,
      })),
    );
    return toInsert.length;
  }

  const maxRows = Math.max(
    ...existing.map((e) => (Array.isArray(e.rows) ? e.rows.length : 0)),
    0,
  );
  const hasIntesa = existing.some(
    (e) => e.bankName.toLowerCase() === "intesa",
  );
  const missingDetail = existing.every((e) => !e.detailText);

  if (studioId === DEFAULT_EUROANSA_STUDIO_ID && (maxRows < 20 || !hasIntesa || missingDetail)) {
    const { inserted, updated } = await syncBankPoliciesFromSeed(studioId);
    return inserted + updated;
  }

  return 0;
}
