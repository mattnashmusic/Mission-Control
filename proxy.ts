import { NextResponse, type NextRequest } from "next/server";
import { authConfigured, SESSION_COOKIE, verifySessionValue } from "@/lib/auth";

// Every Mission Control page needs the login. Left open on purpose:
// - /api/* : called by Shopify bridge pages, the registration and vote forms, cron jobs
// - the door scanner (/door.html and its icons), which has its own PIN
// - /login itself and Next.js assets
// Until MC_PASSWORD and MC_SESSION_SECRET are set in Vercel, everything stays open as before.
export async function proxy(req: NextRequest) {
  if (!authConfigured()) return NextResponse.next();
  if (await verifySessionValue(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

  const url = req.nextUrl.clone();
  const next = req.nextUrl.pathname + req.nextUrl.search;
  url.pathname = "/login";
  url.search = next && next !== "/" ? `?next=${encodeURIComponent(next)}` : "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!api/|_next/|login|door\\.html|door-icon|door\\.webmanifest|favicon\\.ico|.*\\.(?:png|jpg|jpeg|svg|ico|webmanifest|txt)$).*)",
  ],
};
