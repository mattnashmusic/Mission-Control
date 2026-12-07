import { createHmac } from "crypto";
import { prisma } from "@/lib/prisma";

// Talks to the ticket backend (Supabase function shopify-tickets/admin) for the
// actions that need it: resending ticket emails, renaming, voiding, restoring.
// The token is minted here on the server, signed with the ticketing secret from
// the database vault, and lives for one minute. Door-scanner sessions can't make it.

const ADMIN_URL = "https://oalcvgopbghaamckvyox.supabase.co/functions/v1/shopify-tickets/admin";

let secret: string | null = null;
async function ticketSecret() {
  if (secret) return secret;
  const rows = await prisma.$queryRaw<Array<{ s: string }>>`
    select decrypted_secret as s from vault.decrypted_secrets where name = 'ticket_signing_secret'`;
  if (!rows[0]?.s) throw new Error("ticket_signing_secret not found");
  secret = rows[0].s;
  return secret;
}

const b64url = (buf: Buffer) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function mintToken() {
  const body = b64url(Buffer.from(JSON.stringify({ by: "mission-control", exp: Date.now() + 60_000 })));
  const sig = b64url(createHmac("sha256", `mc-admin:${await ticketSecret()}`).update(body).digest());
  return `${body}.${sig}`;
}

export type TicketAdminResult = { ok?: boolean; error?: string; detail?: string; [key: string]: unknown };

export async function ticketAdmin(action: string, payload: Record<string, unknown>): Promise<TicketAdminResult> {
  const response = await fetch(ADMIN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...payload, token: await mintToken() }),
    cache: "no-store",
  });
  const json = (await response.json().catch(() => ({}))) as TicketAdminResult;
  if (!response.ok && !json.error) return { error: `HTTP ${response.status}` };
  return json;
}
