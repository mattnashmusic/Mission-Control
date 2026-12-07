"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { authConfigured, SESSION_COOKIE, verifySessionValue } from "@/lib/auth";
import { refreshAll } from "@/lib/data-sync";

async function signedIn() {
  if (!authConfigured()) return true;
  const store = await cookies();
  return verifySessionValue(store.get(SESSION_COOKIE)?.value);
}

// Called when a page opens: only syncs what's more than 15 minutes old.
export async function refreshIfStale() {
  if (!(await signedIn())) return { ran: false };
  const outcomes = await refreshAll();
  const ran = outcomes.some((o) => o.status === "ok");
  if (ran) revalidatePath("/", "layout");
  return { ran };
}

// The Refresh button: syncs everything now.
export async function refreshNow() {
  if (!(await signedIn())) return { ok: false, errors: ["Not signed in"] };
  const outcomes = await refreshAll({ force: true });
  revalidatePath("/", "layout");
  const errors = outcomes.flatMap((o) => (o.status === "error" ? [`${o.key}: ${o.error}`] : []));
  return { ok: errors.length === 0, errors };
}
