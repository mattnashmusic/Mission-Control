import { cookies } from "next/headers";
import { authConfigured, SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { exportFans, readFilters } from "@/lib/fans";

export const dynamic = "force-dynamic";

const cell = (value: unknown) => {
  const text = value instanceof Date ? value.toISOString().slice(0, 10) : value == null ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// CSV of the fans currently filtered on /fans (for MailerLite or Meta audiences).
export async function GET(request: Request) {
  if (authConfigured()) {
    const store = await cookies();
    if (!(await verifySessionValue(store.get(SESSION_COOKIE)?.value))) return new Response("Not signed in", { status: 401 });
  }
  const params = Object.fromEntries(new URL(request.url).searchParams.entries());
  const filters = readFilters(params);
  const rows = await exportFans(filters);
  const lines = [
    "email,name,city,country,engagement,first_seen,last_seen",
    ...rows.map((r) => [r.email, r.name, r.city, r.country, Math.round(r.score), r.first_seen, r.last_seen].map(cell).join(",")),
  ];
  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="fans-${filters.segment}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
