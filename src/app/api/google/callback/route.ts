import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { jwtVerify } from "jose";
import { eq } from "drizzle-orm";
import { google } from "googleapis";
import { db } from "@/db";
import { users } from "@/db/schema";
import { isAdminLike } from "@/lib/auth";
import { DEFAULT_EUROANSA_STUDIO_ID } from "@/lib/config/studio-config";
import {
  createGoogleOAuthClient,
  getGoogleRedirectUri,
  getOfficeGoogleHub,
  saveStudioGoogleConnection,
} from "@/lib/google/auth";

function getSecret() {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret) throw new Error("AUTH_SECRET non configurata");
  return new TextEncoder().encode(secret);
}

export async function GET(req: NextRequest) {
  const base = req.nextUrl.origin;
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const oauthError = req.nextUrl.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(`${base}/dashboard/settings?google=denied`);
  }

  if (!code || !state) {
    return NextResponse.redirect(
      `${base}/dashboard/settings?google=error&msg=missing_code`,
    );
  }

  try {
    const { payload } = await jwtVerify(state, getSecret());
    if (payload.purpose !== "google_oauth" || !payload.userId) {
      throw new Error("State OAuth non valido");
    }
    const userId = String(payload.userId);
    const stateStudioId =
      typeof payload.studioId === "string" && payload.studioId.trim()
        ? payload.studioId.trim()
        : DEFAULT_EUROANSA_STUDIO_ID;

    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        studioId: users.studioId,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!user || !isAdminLike(user.role)) {
      return NextResponse.redirect(
        `${base}/dashboard?google=error&msg=${encodeURIComponent(
          "Solo admin può collegare Google",
        )}`,
      );
    }

    const targetStudioId =
      user.role === "SUPER_ADMIN"
        ? stateStudioId
        : (user.studioId ?? DEFAULT_EUROANSA_STUDIO_ID);

    const client = createGoogleOAuthClient(getGoogleRedirectUri());
    const { tokens } = await client.getToken(code);

    client.setCredentials(tokens);
    const oauth2 = google.oauth2({ version: "v2", auth: client });
    const me = await oauth2.userinfo.get();
    const googleEmail = me.data.email?.toLowerCase() ?? null;

    let refreshToken = tokens.refresh_token ?? null;
    if (!refreshToken) {
      const existingHub = await getOfficeGoogleHub(targetStudioId);
      if (
        existingHub?.googleRefreshToken &&
        (!googleEmail || existingHub.googleEmail === googleEmail)
      ) {
        refreshToken = existingHub.googleRefreshToken;
      }
    }

    if (!refreshToken) {
      return NextResponse.redirect(
        `${base}/dashboard/settings?google=error&msg=${encodeURIComponent(
          "Nessun refresh_token ricevuto da Google: revoca l'accesso app su https://myaccount.google.com/permissions e riprova",
        )}`,
      );
    }

    await saveStudioGoogleConnection({
      studioId: targetStudioId,
      refreshToken,
      googleEmail,
      actingUser: user,
    });

    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard", "layout");

    return NextResponse.redirect(`${base}/dashboard/settings?google=ok`);
  } catch (error) {
    console.error("google callback error", error);
    return NextResponse.redirect(
      `${base}/dashboard/settings?google=error&msg=${encodeURIComponent(
        error instanceof Error ? error.message : "callback failed",
      )}`,
    );
  }
}
