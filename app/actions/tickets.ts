"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authConfigured, SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { ticketAdmin } from "@/lib/ticket-admin";

async function requireSignedIn() {
  if (!authConfigured()) return;
  const store = await cookies();
  if (!(await verifySessionValue(store.get(SESSION_COOKIE)?.value))) throw new Error("Not signed in");
}

const MESSAGES: Record<string, string> = {
  too_soon: "Already sent less than 30 seconds ago — wait a moment.",
  bad_email: "That email address doesn't look right.",
  no_valid_tickets: "This order has no valid tickets to send.",
  not_found: "Order or ticket not found.",
  not_changed: "Nothing changed — it was already in that state.",
  name_required: "Enter a name.",
  not_logged_in: "The ticket system refused the request (sign-in key mismatch).",
};

// Every action returns to the order page with a short message on top.
async function run(formData: FormData, action: string, payload: Record<string, unknown>, success: (r: Record<string, unknown>) => string) {
  await requireSignedIn();
  const back = String(formData.get("back") ?? "/tours");
  let message: string;
  try {
    const result = await ticketAdmin(action, payload);
    message = result.error ? `⚠ ${MESSAGES[result.error] ?? result.error}${result.detail ? ` (${result.detail})` : ""}` : success(result);
  } catch (error) {
    message = `⚠ ${error instanceof Error ? error.message : "Something went wrong"}`;
  }
  revalidatePath(back);
  redirect(`${back}?msg=${encodeURIComponent(message)}`);
}

export async function resendTickets(formData: FormData) {
  const to = String(formData.get("to") ?? "").trim();
  await run(
    formData,
    "resend",
    { order_id: String(formData.get("orderId")), to, save: formData.get("save") === "on" },
    (r) => `Sent ${r.count} ticket${r.count === 1 ? "" : "s"} to ${r.to}.`
  );
}

export async function renameTicket(formData: FormData) {
  await run(formData, "rename", { ticket_id: String(formData.get("ticketId")), holder_name: String(formData.get("name") ?? "") }, () => "Name updated. Resend the tickets if they need the new name on them.");
}

export async function voidTicket(formData: FormData) {
  await run(formData, "void", { ticket_id: String(formData.get("ticketId")), reason: String(formData.get("reason") ?? "") }, () => "Ticket voided — it will be refused at the door.");
}

export async function restoreTicket(formData: FormData) {
  await run(formData, "restore", { ticket_id: String(formData.get("ticketId")) }, () => "Ticket restored.");
}
