import { asc, desc } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import {
  applications,
  bankPolicies,
  studioInvites,
  studios,
  users,
} from "@/db/schema";
import { listRecentCatalogUpdates } from "@/actions/bank-catalog-intelligence";
import { getAppBaseUrl } from "@/lib/app-url";
import { getSession } from "@/lib/auth";
import { DEFAULT_EUROANSA_STUDIO_ID, type StudioCustomConfig } from "@/lib/config/studio-config";
import {
  ensureBankPolicySeed,
  getEffectiveBankSeedsForStudio,
} from "@/lib/banks/ensure-seed";
import { isStripeConfigured } from "@/lib/billing/stripe-api";
import { evaluateStudioBilling } from "@/lib/billing/studio-billing";
import { getStudioSettings } from "@/lib/studio-context";
import {
  CentraleOperativaClient,
  type CentraleStudioItem,
} from "@/components/centrale/centrale-operativa-client";

export const dynamic = "force-dynamic";

export default async function CentraleOperativaPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "SUPER_ADMIN") redirect("/dashboard");

  await ensureBankPolicySeed(DEFAULT_EUROANSA_STUDIO_ID);
  const stripeReady = isStripeConfigured();

  const [
    allStudios,
    allUsers,
    allInvites,
    allApps,
    allBankRows,
    effectiveSeeds,
    recentBankUpdates,
  ] = await Promise.all([
    db
      .select()
      .from(studios)
      .orderBy(asc(studios.createdAt), asc(studios.name)),
    db
      .select({
        id: users.id,
        studioId: users.studioId,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        payoutSharePercent: users.payoutSharePercent,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.role), desc(users.createdAt)),
    db
      .select()
      .from(studioInvites)
      .orderBy(desc(studioInvites.createdAt)),
    db
      .select({
        id: applications.id,
        studioId: applications.studioId,
        status: applications.status,
        isTest: applications.isTest,
      })
      .from(applications),
    db
      .select({
        studioId: bankPolicies.studioId,
        slug: bankPolicies.slug,
        bankName: bankPolicies.bankName,
      })
      .from(bankPolicies),
    getEffectiveBankSeedsForStudio("national-catalog"),
    listRecentCatalogUpdates(),
  ]);

  const seedSlugSet = new Set(effectiveSeeds.map((b) => b.slug));

  const studiosData: CentraleStudioItem[] = await Promise.all(
    allStudios.map(async (studio) => {
      const sUsers = allUsers.filter(
        (u) => (u.studioId ?? DEFAULT_EUROANSA_STUDIO_ID) === studio.id,
      );
      const sInvites = allInvites.filter((i) => i.studioId === studio.id);
      const sApps = allApps.filter(
        (a) =>
          (a.studioId ?? DEFAULT_EUROANSA_STUDIO_ID) === studio.id &&
          !a.isTest,
      );
      const sBanks = allBankRows.filter(
        (b) => (b.studioId ?? DEFAULT_EUROANSA_STUDIO_ID) === studio.id,
      );
      const settings = await getStudioSettings(studio.id);
      const billing = evaluateStudioBilling(studio);

      const activeBankSlugs = sBanks
        .filter((b) => seedSlugSet.has(b.slug))
        .map((b) => b.slug);
      const customBankNames = sBanks
        .filter((b) => !seedSlugSet.has(b.slug))
        .map((b) => b.bankName);

      return {
        id: studio.id,
        name: studio.name,
        slug: studio.slug,
        city: studio.city,
        isActive: studio.isActive,
        maxBrokers: studio.maxBrokers,
        config: (studio.config ?? {}) as StudioCustomConfig,
        createdAtIso: studio.createdAt.toISOString(),
        secretaryEmail: settings.secretaryEmail,
        brokerCount: sUsers.filter((u) => u.role === "BROKER").length,
        adminCount: sUsers.filter((u) => u.role === "ADMIN").length,
        applicationCount: sApps.length,
        rogitateCount: sApps.filter((a) => a.status === "ROGITATA").length,
        billing,
        users: sUsers.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          isActive: u.isActive,
          payoutSharePercent: u.payoutSharePercent,
          createdAtIso: u.createdAt.toISOString(),
        })),
        invites: sInvites.map((i) => ({
          id: i.id,
          code: i.code,
          role: i.role,
          label: i.label,
          maxUses: i.maxUses,
          usedCount: i.usedCount,
          isActive: i.isActive,
          createdAtIso: i.createdAt.toISOString(),
        })),
        activeBankSlugs,
        customBankNames,
      };
    }),
  );

  return (
    <CentraleOperativaClient
      activeStudioId={session.studioId}
      baseUrl={getAppBaseUrl()}
      stripeConfigured={stripeReady}
      studios={studiosData}
      seedBanks={effectiveSeeds.map((b) => ({
        slug: b.slug,
        bankName: b.bankName,
      }))}
      recentBankUpdates={recentBankUpdates.map((u) => ({
        slug: u.slug,
        bankName: u.bankName,
        lastSourceFile: u.lastSourceFile,
        lastChangeNote: u.lastChangeNote,
        updatedAtIso: u.updatedAt.toISOString(),
      }))}
    />
  );
}
