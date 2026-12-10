"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { authConfigured, SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { refreshInbox } from "@/lib/data-sync";
import { draftPending, draftReply, saveDraft, sendReply, setStatus, setStatusForSender } from "@/lib/inbox";
import { createReplacementOrder } from "@/lib/shopify-admin";

async function requireSignedIn() {
  if (!authConfigured()) return;
  const store = await cookies();
  if (!(await verifySessionValue(store.get(SESSION_COOKIE)?.value))) throw new Error("Not signed in");
}

// Checking mail only copies new messages (quick); drafting runs after the response,
// so the page and its buttons stay usable while replies are written.
function draftInBackground() {
  after(async () => {
    try {
      await draftPending(6);
    } catch (error) {
      console.error("Background drafting failed:", error);
    }
  });
}

export async function syncInboxIfStale() {
  await requireSignedIn();
  const outcome = await refreshInbox(false);
  draftInBackground();
  if (outcome.status === "ok") revalidatePath("/inbox", "layout");
  return { ran: outcome.status === "ok", error: outcome.status === "error" ? outcome.error : null };
}

export async function syncInboxNow() {
  await requireSignedIn();
  const outcome = await refreshInbox(true);
  draftInBackground();
  revalidatePath("/inbox", "layout");
  return { ran: outcome.status === "ok", error: outcome.status === "error" ? outcome.error : outcome.status === "skipped" ? outcome.reason : null };
}

async function back(id: string, message: string) {
  revalidatePath("/inbox", "layout");
  redirect(`/inbox/${id}?msg=${encodeURIComponent(message)}`);
}

export async function sendReplyAction(formData: FormData) {
  await requireSignedIn();
  const id = String(formData.get("id"));
  const text = String(formData.get("text") ?? "");
  let message: string;
  try {
    await saveDraft(id, text);
    const { to } = await sendReply(id, text);
    message = `Sent to ${to}.`;
  } catch (error) {
    message = `⚠ ${error instanceof Error ? error.message : "Sending failed"}`;
  }
  await back(id, message);
}

export async function saveDraftAction(formData: FormData) {
  await requireSignedIn();
  const id = String(formData.get("id"));
  await saveDraft(id, String(formData.get("text") ?? ""));
  await back(id, "Draft saved.");
}

export async function redraftAction(formData: FormData) {
  await requireSignedIn();
  const id = String(formData.get("id"));
  let message = "New draft written — it read the whole conversation and the live order status.";
  try {
    const draft = await draftReply(id);
    if (!draft) message = "Claude thinks this one doesn't need a reply.";
  } catch (error) {
    message = `⚠ ${error instanceof Error ? error.message : "Drafting failed"}`;
  }
  await back(id, message);
}

export async function markDoneAction(formData: FormData) {
  await requireSignedIn();
  const id = String(formData.get("id"));
  await setStatus(id, formData.get("reopen") ? "drafted" : "done");
  await back(id, formData.get("reopen") ? "Moved back to open." : "Marked as done — no reply sent.");
}

export async function replacementAction(formData: FormData) {
  await requireSignedIn();
  const id = String(formData.get("id"));
  const orderId = String(formData.get("orderId"));
  const reason = String(formData.get("reason") ?? "").trim() || "parcel lost in the post";
  // Ticked items: "item" = line item id, "qty_<id>" = how many to resend (defaults to 1).
  const picks: Record<string, number> = {};
  for (const lineId of formData.getAll("item").map(String)) {
    picks[lineId] = Math.max(1, Number(formData.get(`qty_${lineId}`) ?? 1) || 1);
  }
  let message: string;
  try {
    const r = await createReplacementOrder(orderId, reason, picks);
    message = `Replacement ${r.name} created for ${r.original} (${r.items}) — it's in Shopify as a free order and will show in the fulfilment app's queue.`;
  } catch (error) {
    const text = error instanceof Error ? error.message : "Couldn't create the replacement";
    message = /access denied|required access|scope/i.test(text)
      ? "⚠ Shopify said no: the Mission Control app in Shopify needs the draft orders permission (write_draft_orders). Add it to the app's access scopes in Shopify, then try again."
      : `⚠ ${text}`;
  }
  await back(id, message);
}

// Dismiss: everything open from one sender → Done (from the list or a message page).
export async function dismissSenderAction(formData: FormData) {
  await requireSignedIn();
  const email = String(formData.get("email") ?? "");
  const backTo = String(formData.get("back") ?? "/inbox");
  const n = email ? await setStatusForSender(email, "done") : 0;
  revalidatePath("/inbox", "layout");
  redirect(`${backTo}${backTo.includes("?") ? "&" : "?"}msg=${encodeURIComponent(`Marked ${n} email${n === 1 ? "" : "s"} from ${email} as done.`)}`);
}
