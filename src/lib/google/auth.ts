import { google, type Auth } from "googleapis";
import { and, desc, eq, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  studioGoogleConnections,
  users,
  type UserRole,
} from "@/db/schema";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";

/** Solo invio email (pacchetti segreteria / solleciti) + indirizzo profilo: nessuna lettura casella. */
export const GOOGLE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/userinfo.email",
] as const;

export type GoogleOAuthClient = Auth.OAuth2Client;

let studioGoogleTableReady: Promise<void> | null = null;

/** Assicura che la tabella per-studio esista anche prima del completamento di ensureSchema(). */
async function ensureStudioGoogleTable(): Promise<void> {
  if (!studioGoogleTableReady) {
    studioGoogleTableReady = db
      .execute(
        sql`CREATE TABLE IF NOT EXISTS studio_google_connections (
          studio_id uuid PRIMARY KEY REFERENCES studios(id) ON DELETE CASCADE,
          google_refresh_token text NOT NULL,
          google_email varchar(255),
          connected_by_user_id uuid,
          connected_by_email varchar(255),
          connected_at timestamptz NOT NULL DEFAULT now()
        )`,
      )
      .then(() => undefined)
      .catch((err) => {
        studioGoogleTableReady = null;
        console.warn("[ensureStudioGoogleTable] notice:", err);
      });
  }
  await studioGoogleTableReady;
}

export function getGoogleRedirectUri() {
  if (process.env.GOOGLE_REDIRECT_URI?.trim()) {
    return process.env.GOOGLE_REDIRECT_URI.trim();
  }
  const base =
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000");
  return `${base.replace(/\/$/, "")}/api/google/callback`;
}

function requireClientCredentials() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET richiesti");
  }
  return { clientId, clientSecret };
}

export function createGoogleOAuthClient(redirectUri?: string): GoogleOAuthClient {
  const { clientId, clientSecret } = requireClientCredentials();
  return new google.auth.OAuth2(
    clientId,
    clientSecret,
    redirectUri ?? getGoogleRedirectUri(),
  );
}

export function oauthClientFromRefreshToken(
  refreshToken: string,
): GoogleOAuthClient {
  const client = createGoogleOAuthClient();
  client.setCredentials({ refresh_token: refreshToken });
  return client;
}

/** @deprecated preferisci getGoogleAuthForUser / oauthClientFromRefreshToken */
export function getGoogleOAuthClient(): GoogleOAuthClient {
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN?.trim();
  if (!refreshToken) {
    throw new Error(
      "Nessun token Google configurato: collega Gmail da Impostazioni",
    );
  }
  return oauthClientFromRefreshToken(refreshToken);
}

export async function getUserGoogleRefreshToken(
  userId: string,
  studioId?: string,
): Promise<string | null> {
  const whereClause = studioId
    ? and(eq(users.id, userId), eq(users.studioId, studioId))
    : eq(users.id, userId);
  const [user] = await db
    .select({
      googleRefreshToken: users.googleRefreshToken,
    })
    .from(users)
    .where(whereClause)
    .limit(1);
  return user?.googleRefreshToken ?? null;
}

export async function getGoogleAuthForUser(
  userId: string,
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
): Promise<GoogleOAuthClient> {
  const hub = await getOfficeGoogleHub(studioId);
  if (hub?.googleRefreshToken) {
    return oauthClientFromRefreshToken(hub.googleRefreshToken);
  }

  const token = await getUserGoogleRefreshToken(userId, studioId);
  if (token) return oauthClientFromRefreshToken(token);

  if (studioId === DEFAULT_EUROANSA_STUDIO_ID) {
    const legacy = process.env.GOOGLE_REFRESH_TOKEN?.trim();
    if (legacy) return oauthClientFromRefreshToken(legacy);
  }

  throw new Error(
    "Email invio Google non collegata per questo studio (Impostazioni).",
  );
}

export function getDriveClient(auth?: GoogleOAuthClient) {
  return google.drive({
    version: "v3",
    auth: auth ?? getGoogleOAuthClient(),
  });
}

export function getGmailClient(auth?: GoogleOAuthClient) {
  return google.gmail({
    version: "v1",
    auth: auth ?? getGoogleOAuthClient(),
  });
}

export type ConnectedGoogleUser = {
  id: string;
  studioId: string | null;
  email: string;
  name: string;
  role: UserRole;
  googleEmail: string | null;
  googleRefreshToken: string;
  googleConnectedAt?: Date | null;
};

/** Salva la connessione Google OAuth direttamente per lo studio attivo (anche quando collegata dal Super-Admin in switch). */
export async function saveStudioGoogleConnection(params: {
  studioId: string;
  refreshToken: string;
  googleEmail: string | null;
  actingUser: {
    id: string;
    email: string;
    role: UserRole;
    studioId: string | null;
  };
}): Promise<void> {
  await ensureStudioGoogleTable();
  const now = new Date();

  await db
    .insert(studioGoogleConnections)
    .values({
      studioId: params.studioId,
      googleRefreshToken: params.refreshToken,
      googleEmail: params.googleEmail,
      connectedByUserId: params.actingUser.id,
      connectedByEmail: params.actingUser.email,
      connectedAt: now,
    })
    .onConflictDoUpdate({
      target: studioGoogleConnections.studioId,
      set: {
        googleRefreshToken: params.refreshToken,
        googleEmail: params.googleEmail,
        connectedByUserId: params.actingUser.id,
        connectedByEmail: params.actingUser.email,
        connectedAt: now,
      },
    });

  const actingHomeStudio =
    params.actingUser.studioId ?? DEFAULT_EUROANSA_STUDIO_ID;

  if (actingHomeStudio === params.studioId) {
    await clearGoogleConnectionsExcept(params.actingUser.id, params.studioId);
    await db
      .update(users)
      .set({
        googleRefreshToken: params.refreshToken,
        googleEmail: params.googleEmail,
        googleConnectedAt: now,
      })
      .where(eq(users.id, params.actingUser.id));
    return;
  }

  // Super-Admin in contesto di un altro studio: NON sovrascrivere la riga utente di Euroansa Inzago;
  // aggiorna eventualmente l'utente ADMIN di quello studio se presente.
  const studioAdmins = await db
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.studioId, params.studioId));
  const holder =
    studioAdmins.find((u) => u.role === "ADMIN") ?? studioAdmins[0];

  if (holder) {
    await clearGoogleConnectionsExcept(holder.id, params.studioId);
    await db
      .update(users)
      .set({
        googleRefreshToken: params.refreshToken,
        googleEmail: params.googleEmail,
        googleConnectedAt: now,
      })
      .where(eq(users.id, holder.id));
  } else {
    await clearUserRowsGoogleConnections(params.studioId);
  }
}

/** Un hub Google (solo invio email/solleciti) per ciascuno studio. */
export async function getOfficeGoogleHub(
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
): Promise<ConnectedGoogleUser | null> {
  try {
    await ensureStudioGoogleTable();
    const [studioConn] = await db
      .select()
      .from(studioGoogleConnections)
      .where(eq(studioGoogleConnections.studioId, studioId))
      .limit(1);

    if (studioConn?.googleRefreshToken) {
      return {
        id: studioConn.connectedByUserId ?? studioId,
        studioId,
        email:
          studioConn.connectedByEmail ??
          studioConn.googleEmail ??
          "Admin Studio",
        name: "Admin Studio",
        role: "ADMIN",
        googleEmail: studioConn.googleEmail,
        googleRefreshToken: studioConn.googleRefreshToken,
        googleConnectedAt: studioConn.connectedAt,
      };
    }
  } catch (err) {
    console.warn("[getOfficeGoogleHub] studio_google_connections fallback:", err);
  }

  const rows = await db
    .select({
      id: users.id,
      studioId: users.studioId,
      email: users.email,
      name: users.name,
      role: users.role,
      googleEmail: users.googleEmail,
      googleRefreshToken: users.googleRefreshToken,
      googleConnectedAt: users.googleConnectedAt,
    })
    .from(users)
    .where(and(eq(users.studioId, studioId), isNotNull(users.googleRefreshToken)))
    .orderBy(desc(users.googleConnectedAt));

  // Preferisci l'ADMIN dello studio rispetto al SUPER_ADMIN (evita collisioni da switch precedenti)
  const preferredRow =
    rows.find((r) => r.role === "ADMIN" && r.googleRefreshToken) ??
    rows.find((r) => Boolean(r.googleRefreshToken));

  if (preferredRow?.googleRefreshToken) {
    return preferredRow as ConnectedGoogleUser;
  }

  // Fallback legacy GOOGLE_REFRESH_TOKEN limitato ESCLUSIVAMENTE allo studio storico Euroansa Inzago
  if (studioId !== DEFAULT_EUROANSA_STUDIO_ID) {
    return null;
  }

  const legacy = process.env.GOOGLE_REFRESH_TOKEN?.trim();
  if (!legacy) return null;

  const [admin] = await db
    .select({
      id: users.id,
      studioId: users.studioId,
      email: users.email,
      name: users.name,
      role: users.role,
      googleEmail: users.googleEmail,
      googleConnectedAt: users.googleConnectedAt,
    })
    .from(users)
    .where(and(eq(users.studioId, studioId), eq(users.role, "ADMIN")))
    .limit(1);

  if (!admin) return null;
  return {
    ...admin,
    googleRefreshToken: legacy,
  };
}

/** Rimuove OAuth da tutti gli utenti di uno studio tranne keepUserId. */
export async function clearGoogleConnectionsExcept(
  keepUserId: string,
  studioId?: string,
) {
  const conds = [
    isNotNull(users.googleRefreshToken),
    ne(users.id, keepUserId),
  ];
  if (studioId) {
    conds.push(eq(users.studioId, studioId));
  }
  await db
    .update(users)
    .set({
      googleRefreshToken: null,
      googleEmail: null,
      googleConnectedAt: null,
    })
    .where(and(...conds));
}

async function clearUserRowsGoogleConnections(studioId?: string) {
  const conds = [isNotNull(users.googleRefreshToken)];
  if (studioId) {
    conds.push(eq(users.studioId, studioId));
  }
  await db
    .update(users)
    .set({
      googleRefreshToken: null,
      googleEmail: null,
      googleConnectedAt: null,
    })
    .where(and(...conds));
}

export async function clearAllGoogleConnections(studioId?: string) {
  try {
    await ensureStudioGoogleTable();
    if (studioId) {
      await db
        .delete(studioGoogleConnections)
        .where(eq(studioGoogleConnections.studioId, studioId));
    } else {
      await db.delete(studioGoogleConnections);
    }
  } catch (err) {
    console.warn("[clearAllGoogleConnections] studio_google_connections notice:", err);
  }
  await clearUserRowsGoogleConnections(studioId);
}

export async function listConnectedGoogleUsers(
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
): Promise<ConnectedGoogleUser[]> {
  const hub = await getOfficeGoogleHub(studioId);
  return hub ? [hub] : [];
}

export function buildGoogleAuthUrl(state: string): string {
  const client = createGoogleOAuthClient();
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [...GOOGLE_OAUTH_SCOPES],
    state,
  });
}
