import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

const COOKIE_NAME = "euroansa_session";

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Static assets, SEO & GEO crawlers, and internal next paths
  if (
    pathname === "/" ||
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    pathname === "/favicon.jpg" ||
    pathname === "/icon.png" ||
    pathname === "/icon-192.png" ||
    pathname === "/apple-touch-icon.png" ||
    pathname === "/oauth-logo.png" ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml" ||
    pathname === "/llms.txt" ||
    pathname === "/llms-full.txt" ||
    pathname.startsWith("/public")
  ) {
    return NextResponse.next();
  }

  // Public pages
  if (
    pathname.startsWith("/login") ||
    pathname.startsWith("/signup") ||
    pathname.startsWith("/centrale-setup") ||
    pathname.startsWith("/privacy") ||
    pathname.startsWith("/terms") ||
    pathname.startsWith("/package/") ||
    pathname === "/pitch" ||
    pathname.startsWith("/pitch/") ||
    pathname === "/demo" ||
    pathname.startsWith("/demo/")
  ) {
    return NextResponse.next();
  }

  // Public API endpoints
  if (
    pathname.startsWith("/api/cron") ||
    pathname.startsWith("/api/google/callback") ||
    pathname.startsWith("/api/google/connect") ||
    pathname.startsWith("/api/packages") ||
    pathname.startsWith("/api/share") ||
    pathname.startsWith("/api/setup")
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get(COOKIE_NAME)?.value;
  const secret = process.env.AUTH_SECRET?.trim();

  // Protected API routes
  if (pathname.startsWith("/api/")) {
    if (!token || !secret) {
      return NextResponse.json(
        { error: "Accesso non autorizzato" },
        { status: 403 },
      );
    }

    try {
      const { payload } = await jwtVerify(
        token,
        new TextEncoder().encode(secret),
      );
      if (!payload.id || !payload.email) {
        return NextResponse.json(
          { error: "Accesso non autorizzato" },
          { status: 403 },
        );
      }
      return NextResponse.next();
    } catch {
      return NextResponse.json(
        { error: "Accesso non autorizzato" },
        { status: 403 },
      );
    }
  }

  // Protected Dashboard pages
  if (pathname.startsWith("/dashboard")) {
    if (!token || !secret) {
      return NextResponse.redirect(new URL("/login", req.url));
    }

    try {
      const { payload } = await jwtVerify(
        token,
        new TextEncoder().encode(secret),
      );
      if (!payload.id || !payload.email) {
        return NextResponse.redirect(new URL("/login", req.url));
      }
      return NextResponse.next();
    } catch {
      return NextResponse.redirect(new URL("/login", req.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/api/:path*"],
};
