import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  bankPolicies,
  globalBankCatalog,
  studios,
  type BankScoringRules,
} from "@/db/schema";
import {
  getBankPolicySeedsForStudio,
  hasEuroansaLocalBankContacts,
  type BankSeed,
} from "@/lib/banks/seed-policies";
import {
  DEFAULT_EUROANSA_STUDIO_ID,
  type StudioCustomConfig,
} from "@/lib/config/studio-config";

export type EffectiveBankSeed = BankSeed & {
  scoringRules?: Partial<BankScoringRules> | null;
};

/**
 * Unisce il seed base (Euroansa locale vs nazionale pulito) con eventuali
 * aggiornamenti caricati dal Super-Admin nel `global_bank_catalog`.
 */
export async function getEffectiveBankSeedsForStudio(
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
): Promise<EffectiveBankSeed[]> {
  const baseSeeds = getBankPolicySeedsForStudio(studioId);
  let overrides: Array<typeof globalBankCatalog.$inferSelect> = [];
  try {
    overrides = await db.select().from(globalBankCatalog);
  } catch {
    // Tabella non ancora inizializzata al primo boot
    return baseSeeds;
  }
  if (overrides.length === 0) return baseSeeds;

  const overrideMap = new Map(overrides.map((o) => [o.slug, o]));
  const seenSlugs = new Set<string>();

  const merged: EffectiveBankSeed[] = baseSeeds.map((seed) => {
    seenSlugs.add(seed.slug);
    const ov = overrideMap.get(seed.slug);
    if (!ov) return seed;

    // Per Euroansa Inzago preserviamo eventuali righe/contatti locali in coda a detailText
    let nextDetail = ov.detailText ?? seed.detailText ?? null;
    if (
      studioId === DEFAULT_EUROANSA_STUDIO_ID &&
      seed.detailText &&
      ov.detailText &&
      hasEuroansaLocalBankContacts(seed.detailText) &&
      !hasEuroansaLocalBankContacts(ov.detailText)
    ) {
      const localLines = seed.detailText
        .split(/\r?\n/)
        .filter((ln) => hasEuroansaLocalBankContacts(ln))
        .join("\n")
        .trim();
      if (localLines) {
        nextDetail = `${ov.detailText}\n\n${localLines}`;
      }
    }

    return {
      ...seed,
      bankName: ov.bankName || seed.bankName,
      summary: ov.summary ?? seed.summary,
      rows: Array.isArray(ov.rows) && ov.rows.length > 0 ? ov.rows : seed.rows,
      detailText: nextDetail,
      scoringRules: ov.scoringRules ?? null,
    };
  });

  // Aggiungi eventuali nuovi istituti inseriti tramite aggiornamento Super-Admin
  for (const ov of overrides) {
    if (seenSlugs.has(ov.slug)) continue;
    merged.push({
      bankName: ov.bankName,
      slug: ov.slug,
      summary: ov.summary ?? "",
      sortOrder: ov.sortOrder ?? merged.length + 10,
      rows: ov.rows ?? [],
      detailText: ov.detailText ?? null,
      scoringRules: ov.scoringRules ?? null,
    });
  }

  return merged;
}

/**
 * Upsert completo dal seed effettivo (per slug e studio).
 */
export async function syncBankPoliciesFromSeed(
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
): Promise<{
  inserted: number;
  updated: number;
}> {
  let inserted = 0;
  let updated = 0;
  const studioSeeds = await getEffectiveBankSeedsForStudio(studioId);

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

  for (const seed of studioSeeds) {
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
          ...(seed.scoringRules ? { scoringRules: seed.scoringRules } : {}),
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
        scoringRules: seed.scoringRules ?? null,
        sortOrder: seed.sortOrder,
      });
      inserted += 1;
    }
  }

  return { inserted, updated };
}

/**
 * Se vuoto / seed vecchio / manca dettaglio tab per questo studio: sincronizza dal seed effettivo.
 */
export async function ensureBankPolicySeed(
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
): Promise<number> {
  const studioSeeds = await getEffectiveBankSeedsForStudio(studioId);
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

    const toInsert = studioSeeds.filter((b) =>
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
        scoringRules: b.scoringRules ?? null,
        sortOrder: b.sortOrder,
      })),
    );
    return toInsert.length;
  }

  if (studioId !== DEFAULT_EUROANSA_STUDIO_ID) {
    const nationalBySlug = new Map(studioSeeds.map((s) => [s.slug, s]));
    let cleanedCount = 0;
    for (const row of existing) {
      const cleanSeed = nationalBySlug.get(row.slug);
      if (!cleanSeed) continue;
      const rowHasLocal =
        hasEuroansaLocalBankContacts(row.summary) ||
        hasEuroansaLocalBankContacts(row.detailText) ||
        (Array.isArray(row.rows) &&
          row.rows.some((r) => hasEuroansaLocalBankContacts(r.value)));
      if (!rowHasLocal) continue;

      await db
        .update(bankPolicies)
        .set({
          summary: cleanSeed.summary,
          rows: cleanSeed.rows,
          detailText: cleanSeed.detailText ?? null,
          ...(cleanSeed.scoringRules ? { scoringRules: cleanSeed.scoringRules } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(eq(bankPolicies.id, row.id), eq(bankPolicies.studioId, studioId)),
        );
      cleanedCount += 1;
    }
    return cleanedCount;
  }

  const maxRows = Math.max(
    ...existing.map((e) => (Array.isArray(e.rows) ? e.rows.length : 0)),
    0,
  );
  const hasIntesa = existing.some(
    (e) => e.bankName.toLowerCase() === "intesa",
  );
  const missingDetail = existing.every((e) => !e.detailText);

  if (maxRows < 20 || !hasIntesa || missingDetail) {
    const { inserted, updated } = await syncBankPoliciesFromSeed(studioId);
    return inserted + updated;
  }

  return 0;
}
