"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authConfigured, SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { refreshInbox } from "@/lib/data-sync";
import { draftReply, saveDraft, sendReply, setStatus } from "@/lib/inbox";

async function requireSignedIn() {
  if (!authConfigured()) return;
  const store = await cookies();
  if (!(await verifySessionValue(store.get(SESSION_COOKIE)?.value))) throw new Error("Not signed in");
}

export async function syncInboxIfStale() {
  await requireSignedIn();
  const outcome = await refreshInbox(false);
  if (outcome.status === "ok") revalidatePath("/inbox", "layout");
  return { ran: outcome.status === "ok", error: outcome.status === "error" ? outcome.error : null };
}

export async function syncInboxNow() {
  await requireSignedIn();
  const outcome = await refreshInbox(true);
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
  let message = "New draft written.";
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
