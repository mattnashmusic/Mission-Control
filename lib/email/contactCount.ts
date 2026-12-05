import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { getMergedAudience } from "@/lib/email/mergedAudience";

// The home dashboard's "Total Contacts" used to page through the whole
// MailerLite list on every load, which used up MailerLite's 120 req/min limit
// and caused live registration signups to be rate-limited. The count is now
// stored in AppSetting and refreshed in the background at most once an hour.

const COUNT_KEY = "total_contacts";
const LOCK_KEY = "total_contacts_refresh_lock";
const MAX_AGE_MS = 60 * 60 * 1000; // refresh at most hourly
const LOCK_MS = 10 * 60 * 1000; // a refresh that started <10 min ago is still running
const PAGE_DELAY_MS = 1000; // ~60 MailerLite requests/min during a refresh

type StoredCount = { count: number; updatedAt: string };

async function readStoredCount(): Promise<StoredCount | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: COUNT_KEY } });
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.value) as StoredCount;
    return typeof parsed.count === "number" ? parsed : null;
  } catch {
    return null;
  }
}

async function claimRefreshLock(): Promise<boolean> {
  const now = Date.now();
  const lock = await prisma.appSetting.findUnique({ where: { key: LOCK_KEY } });
  if (lock && now - Number(lock.value) < LOCK_MS) return false;
  await prisma.appSetting.upsert({
    where: { key: LOCK_KEY },
    create: { key: LOCK_KEY, value: String(now) },
    update: { value: String(now) },
  });
  return true;
}

export async function refreshTotalContacts(): Promise<number> {
  const merged = await getMergedAudience({ mailerLitePageDelayMs: PAGE_DELAY_MS });
  const value: StoredCount = {
    count: merged.allRows.length,
    updatedAt: new Date().toISOString(),
  };
  await prisma.appSetting.upsert({
    where: { key: COUNT_KEY },
    create: { key: COUNT_KEY, value: JSON.stringify(value) },
    update: { value: JSON.stringify(value) },
  });
  await prisma.appSetting.deleteMany({ where: { key: LOCK_KEY } });
  return value.count;
}

/**
 * Returns the stored contact count straight away. If it is older than an hour
 * (or missing), a throttled refresh runs after the page has been sent.
 */
export async function getTotalContacts(): Promise<{
  count: number | null;
  updatedAt: string | null;
}> {
  const stored = await readStoredCount();
  const isStale =
    !stored || Date.now() - new Date(stored.updatedAt).getTime() > MAX_AGE_MS;

  if (isStale) {
    after(async () => {
      try {
        if (await claimRefreshLock()) await refreshTotalContacts();
      } catch (error) {
        console.error("Total contacts refresh failed:", error);
      }
    });
  }

  return { count: stored?.count ?? null, updatedAt: stored?.updatedAt ?? null };
}
