import { neon } from "@neondatabase/serverless";
import { SETUP_STATEMENTS } from "@/lib/db/setup-statements";

const globalEnsure = globalThis as unknown as {
  __euroansaSchemaReady?: boolean;
  __euroansaSchemaPromise?: Promise<{ ok: boolean; error?: string }>;
};

/**
 * Applica ALTER/CREATE idempotenti una volta per cold start.
 * Evita crash post-deploy per colonne mancanti.
 */
export async function ensureSchema(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (globalEnsure.__euroansaSchemaReady) {
    return { ok: true };
  }
  if (globalEnsure.__euroansaSchemaPromise) {
    return globalEnsure.__euroansaSchemaPromise;
  }

  globalEnsure.__euroansaSchemaPromise = (async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      return { ok: false, error: "DATABASE_URL mancante" };
    }
    try {
      const sql = neon(databaseUrl);
      let fatalError: string | undefined;

      for (const statement of SETUP_STATEMENTS) {
        try {
          await sql.query(statement);
        } catch (stErr) {
          const msg = stErr instanceof Error ? stErr.message : String(stErr);
          const isHarmless =
            msg.includes("already exists") ||
            msg.includes("duplicate") ||
            msg.includes("already a member");
          if (!isHarmless) {
            console.warn("[ensureSchema] Non-fatal statement notice:", msg);
            fatalError = msg;
          }
        }
      }
      globalEnsure.__euroansaSchemaReady = true;
      return { ok: true, error: fatalError };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("ensureSchema critical failure", message);
      return { ok: false, error: message };
    }
  })();

  return globalEnsure.__euroansaSchemaPromise;
}

export function isMissingColumnError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("does not exist") ||
    (msg.includes("column") && msg.includes("undefined")) ||
    /relation .* does not exist/i.test(msg)
  );
}
