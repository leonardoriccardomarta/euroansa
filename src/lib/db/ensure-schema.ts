import { createHash } from "crypto";
import { neon } from "@neondatabase/serverless";
import { SETUP_STATEMENTS } from "@/lib/db/setup-statements";

const SCHEMA_FINGERPRINT = createHash("sha256")
  .update(SETUP_STATEMENTS.join("\n"))
  .digest("hex")
  .slice(0, 24);

const globalEnsure = globalThis as unknown as {
  __euroansaSchemaReady?: boolean;
  __euroansaSchemaPromise?: Promise<{ ok: boolean; error?: string }>;
};

/**
 * Verifica in 1 sola query su cold start se lo schema Neon corrisponde già
 * all'impronta corrente di SETUP_STATEMENTS; esegue gli ALTER/CREATE completi
 * solo quando cambia lo schema dopo un nuovo deploy.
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
      globalEnsure.__euroansaSchemaPromise = undefined;
      return { ok: false, error: "DATABASE_URL mancante" };
    }
    try {
      const sql = neon(databaseUrl);

      try {
        const rows = (await sql.query(
          `SELECT version FROM _prontopratica_schema_meta WHERE id = 'current' LIMIT 1`,
        )) as Array<{ version?: string }>;
        if (rows?.[0]?.version === SCHEMA_FINGERPRINT) {
          globalEnsure.__euroansaSchemaReady = true;
          return { ok: true };
        }
      } catch {
        // Tabella meta non ancora creata o schema non ancora allineato: procedi con SETUP_STATEMENTS
      }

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

      if (!fatalError) {
        try {
          await sql.query(
            `CREATE TABLE IF NOT EXISTS _prontopratica_schema_meta (
              id varchar(32) PRIMARY KEY NOT NULL,
              version varchar(64) NOT NULL,
              updated_at timestamptz NOT NULL DEFAULT now()
            )`,
          );
          await sql.query(
            `INSERT INTO _prontopratica_schema_meta (id, version, updated_at)
             VALUES ('current', $1, now())
             ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version, updated_at = now()`,
            [SCHEMA_FINGERPRINT],
          );
        } catch {
          // Non bloccare mai l'app se il salvataggio meta fallisce
        }
      }

      globalEnsure.__euroansaSchemaReady = true;
      return { ok: true, error: fatalError };
    } catch (err) {
      globalEnsure.__euroansaSchemaPromise = undefined;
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
