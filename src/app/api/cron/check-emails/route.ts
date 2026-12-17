import { NextRequest, NextResponse, after } from "next/server";
import { processPendingDocumentAnalyses } from "@/lib/pipeline";
import { ensureSchema } from "@/lib/db/ensure-schema";
import {
  readOcrPendingFlag,
  shouldWakeNeon,
  syncOcrPendingFlagFromDb,
} from "@/lib/cron/neon-gate";

export const maxDuration = 60;

const WORK_BUDGET_MS = 55_000;
/** Quanti OCR tentare per run (si ferma prima se finisce il budget). */
const MAX_ANALYSES_PER_RUN = 4;

async function runOcrQueueWork() {
  const started = Date.now();
  const withinBudget = () => Date.now() - started < WORK_BUDGET_MS;

  const analysis = await processPendingDocumentAnalyses(MAX_ANALYSES_PER_RUN);

  let analysisAfter: Awaited<
    ReturnType<typeof processPendingDocumentAnalyses>
  > | null = null;
  if (withinBudget() && analysis.attempted > 0) {
    analysisAfter = await processPendingDocumentAnalyses(MAX_ANALYSES_PER_RUN);
  }

  try {
    await syncOcrPendingFlagFromDb();
  } catch (flagErr) {
    console.error("syncOcrPendingFlagFromDb end", flagErr);
  }

  console.log("cron process-queue done", {
    elapsedMs: Date.now() - started,
    analysis,
    analysisAfter,
    neon: true,
  });

  return {
    ok: true as const,
    elapsedMs: Date.now() - started,
    analysis,
    analysisAfter,
    neon: true,
  };
}

/**
 * Gate senza Neon: controlla flag OCR su R2.
 * Solo se ci sono documenti in coda (o force / flag sconosciuto) → ensureSchema + OCR AI.
 * La lettura email automatica è disattivata.
 */
async function runQueueCronWithNeonGate(force: boolean) {
  const started = Date.now();

  let ocrFlag: boolean | null = null;
  try {
    ocrFlag = await readOcrPendingFlag();
  } catch (err) {
    console.error("readOcrPendingFlag", err);
    ocrFlag = null;
  }

  const wake = shouldWakeNeon({ force, ocrFlag });
  if (!wake) {
    console.log("cron process-queue idle (no neon)", {
      ocrFlag,
      elapsedMs: Date.now() - started,
    });
    return {
      ok: true as const,
      skipped: "idle" as const,
      ocrFlag,
      neon: false,
      elapsedMs: Date.now() - started,
    };
  }

  const schema = await ensureSchema();
  if (!schema.ok) {
    return {
      ok: false as const,
      error: schema.error ?? "Schema DB non aggiornato",
      neon: true,
    };
  }

  const result = await runOcrQueueWork();
  return { ...result, ocrFlag };
}

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const secret = process.env.CRON_SECRET?.trim();

  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const force =
    req.nextUrl.searchParams.get("force") === "1" ||
    req.nextUrl.searchParams.get("force") === "true";

  // Rispondi subito a cron-job.org; il lavoro continua su Vercel (maxDuration).
  after(async () => {
    try {
      await runQueueCronWithNeonGate(force);
    } catch (error) {
      console.error("cron process-queue background error", error);
    }
  });

  return NextResponse.json({
    ok: true,
    accepted: true,
    mode: "ocr-queue-only",
    force,
    neonGate: true,
  });
}

/** cron-job.org / curl possono usare GET o POST */
export const POST = GET;
