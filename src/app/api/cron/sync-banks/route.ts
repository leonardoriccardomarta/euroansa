import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { studios } from "@/db/schema";
import { BANK_POLICY_SEEDS } from "@/lib/banks/seed-policies";
import { syncBankPoliciesFromSeed } from "@/lib/banks/ensure-seed";

export const maxDuration = 60;

/**
 * Sync settimanale Centro Banche: riallinea le policy di ogni studio al seed
 * SOLO se il seed è cambiato dall'ultima sincronizzazione (hash salvato in
 * studios.config.banksSeedHash). Così le modifiche manuali non vengono
 * sovrascritte inutilmente.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const hash = createHash("sha256")
    .update(JSON.stringify(BANK_POLICY_SEEDS))
    .digest("hex")
    .slice(0, 16);

  const rows = await db.select({ id: studios.id, config: studios.config }).from(studios);
  const results: Array<{ studioId: string; status: string }> = [];

  for (const s of rows) {
    const cfg = (s.config ?? {}) as Record<string, unknown>;
    if (cfg.banksSeedHash === hash) {
      results.push({ studioId: s.id, status: "up-to-date" });
      continue;
    }
    try {
      const r = await syncBankPoliciesFromSeed(s.id);
      await db
        .update(studios)
        .set({
          config: {
            ...cfg,
            banksSeedHash: hash,
            banksSyncedAt: new Date().toISOString(),
          } as never,
        })
        .where(eq(studios.id, s.id));
      results.push({ studioId: s.id, status: `synced +${r.inserted} ~${r.updated}` });
    } catch (e) {
      results.push({ studioId: s.id, status: `error: ${String(e)}` });
    }
  }
  return NextResponse.json({ ok: true, hash, results });
}
