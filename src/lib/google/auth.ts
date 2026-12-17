import { google, type Auth } from "googleapis";
import { and, eq, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { users, type UserRole } from "@/db/schema";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";

/** Solo invio email (pacchetti segreteria / solleciti) + indirizzo profilo: nessuna lettura casella. */
export const GOOGLE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/userinfo.email",
] as const;

export type GoogleOAuthClient = Auth.OAuth2Client;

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
): Promise<string | null> {
  const [user] = await db
    .select({
      googleRefreshToken: users.googleRefreshToken,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user?.googleRefreshToken ?? null;
}

export async function getGoogleAuthForUser(
  userId: string,
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
): Promise<GoogleOAuthClient> {
  const token = await getUserGoogleRefreshToken(userId);
  if (token) return oauthClientFromRefreshToken(token);

  const hub = await getOfficeGoogleHub(studioId);
  if (hub?.googleRefreshToken) {
    return oauthClientFromRefreshToken(hub.googleRefreshToken);
  }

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

/** Un hub Google (solo invio email/solleciti) per ciascuno studio. */
export async function getOfficeGoogleHub(
  studioId = DEFAULT_EUROANSA_STUDIO_ID,
): Promise<ConnectedGoogleUser | null> {
  const [row] = await db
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
    .limit(1);

  if (row?.googleRefreshToken) {
    return row as ConnectedGoogleUser;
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

export async function clearAllGoogleConnections(studioId?: string) {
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
