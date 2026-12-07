import { randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { syncShopifyOrdersToDb } from "@/lib/shopify-sync";
import {
  getAttendeeBasePrice,
  getDashboardDateKey,
  isValidAttendee,
  type EventbriteAttendee,
} from "@/lib/eventbrite";

// Background syncs for the new Mission Control pages. Each one copies data from
// an outside service (or from existing tables) into the phase 2 tables, so pages
// read from the database instead of calling Meta/Eventbrite while you wait.
// Every sync is safe to run again; none of them writes to the Classic tables.

const STALE_AFTER_MS = 15 * 60 * 1000;
const RUNNING_TIMEOUT_MS = 5 * 60 * 1000;
const META_VERSION = "v25.0";

type SyncResult = Record<string, unknown>;
export type SyncOutcome =
  | { key: string; status: "ok"; result: SyncResult }
  | { key: string; status: "skipped"; reason: string }
  | { key: string; status: "error"; error: string };

async function setState(key: string, data: { status: string; message?: string; success?: boolean }) {
  const now = new Date();
  const fields = {
    status: data.status,
    message: data.message?.slice(0, 2000) ?? null,
    lastRunAt: now,
    ...(data.success ? { lastSuccessAt: now } : {}),
  };
  await prisma.syncState.upsert({
    where: { key },
    create: { key, ...fields },
    update: fields,
  });
}

// Runs a sync unless it ran successfully within maxAgeMs (or is already running).
async function runSync(
  key: string,
  maxAgeMs: number,
  force: boolean,
  fn: () => Promise<SyncResult>
): Promise<SyncOutcome> {
  const state = await prisma.syncState.findUnique({ where: { key } });
  const now = Date.now();
  if (!force && state?.lastSuccessAt && now - state.lastSuccessAt.getTime() < maxAgeMs) {
    return { key, status: "skipped", reason: "fresh" };
  }
  if (state?.status === "running" && state.lastRunAt && now - state.lastRunAt.getTime() < RUNNING_TIMEOUT_MS) {
    return { key, status: "skipped", reason: "already running" };
  }

  await setState(key, { status: "running" });
  try {
    const result = await fn();
    await setState(key, { status: "ok", message: JSON.stringify(result), success: true });
    return { key, status: "ok", result };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`sync ${key} failed:`, error);
    await setState(key, { status: "error", message });
    return { key, status: "error", error: message };
  }
}

// ─── Fans, fan activity, own-ticketing daily sales (Postgres function) ───

async function refreshCore(): Promise<SyncResult> {
  const eventbriteFans = await refreshEventbriteFans();
  const rows = await prisma.$queryRaw<Array<{ result: SyncResult }>>`select public.mc_refresh_core() as result`;
  // Sources mix "Germany" and "DE": store every fan's country as a 2-letter code.
  const countriesFixed = await prisma.$executeRaw`
    update "Fan" f set country = m.code
    from (values ('Germany','DE'),('Netherlands','NL'),('Belgium','BE'),('Switzerland','CH'),('France','FR'),
                 ('Austria','AT'),('Czechia','CZ'),('Czech Republic','CZ'),('United Kingdom','GB'),('United States','US'),
                 ('Canada','CA'),('Spain','ES'),('Slovakia','SK'),('Denmark','DK'),('Italy','IT'),('Poland','PL'),
                 ('Luxembourg','LU'),('Sweden','SE'),('Norway','NO'),('Ireland','IE'),('Portugal','PT'),('DEFAULT', null)) m(name, code)
    where f.country = m.name`;
  return { ...(rows[0]?.result ?? {}), eventbriteFans, countriesFixed };
}

// Part 1 Eventbrite buyers (from the kept copy) become fans: one "ticket_order"
// per order and one "check_in" per scanned ticket. The scoring in
// mc_refresh_core() then counts them like own-ticketing buyers.
async function refreshEventbriteFans(): Promise<SyncResult> {
  const [, , activities] = await prisma.$transaction([
    prisma.$executeRaw`
      create temp table _eb on commit drop as
      select lower(trim(r.payload->'profile'->>'email')) as email,
             nullif(trim(r.payload->'profile'->>'name'), '') as name,
             ts.id as show_id, ts.city, ts.country,
             r."externalId" as attendee_id, r.payload->>'order_id' as order_id,
             (r.payload->>'created')::timestamptz as created,
             coalesce((r.payload->>'checked_in')::boolean, false) as checked_in,
             coalesce((r.payload->'barcodes'->0->>'changed')::timestamptz, ts.date::timestamptz + interval '20 hours') as checked_in_at,
             coalesce((r.payload->'costs'->'base_price'->>'major_value')::numeric, 0) as price,
             (select c.id from "Campaign" c where c.slug = 'rebirth-part-1-on-sale') as campaign_id
      from "RawRecord" r join "TourShow" ts on ts.id = r.payload->>'showId'
      where r.source = 'eventbrite-attendee'
        and not coalesce((r.payload->>'cancelled')::boolean, false)
        and not coalesce((r.payload->>'refunded')::boolean, false)
        and r.payload->'profile'->>'email' like '%_@_%._%'`,
    prisma.$executeRaw`
      insert into "Fan" (id, email, name, city, country, "firstSeenAt", "lastSeenAt", "updatedAt")
      select gen_random_uuid()::text, email,
             (array_agg(name order by created desc) filter (where name is not null))[1],
             (array_agg(city order by created desc))[1], (array_agg(country order by created desc))[1],
             min(created), max(greatest(created, case when checked_in then checked_in_at end)), now()
      from _eb group by email
      on conflict (email) do update set
        name = coalesce("Fan".name, excluded.name),
        city = coalesce("Fan".city, excluded.city),
        country = coalesce("Fan".country, excluded.country),
        "firstSeenAt" = least("Fan"."firstSeenAt", excluded."firstSeenAt"),
        "lastSeenAt" = greatest("Fan"."lastSeenAt", excluded."lastSeenAt"),
        "updatedAt" = now()`,
    prisma.$executeRaw`
      insert into "FanActivity" (id, "fanId", type, "occurredAt", source, "sourceId", "campaignId", "showId", value, meta)
      select gen_random_uuid()::text, f.id, x.type, x.at, 'eventbrite', x.source_id, x.campaign_id, x.show_id, x.value, x.meta
      from (
        select email, 'ticket_order' as type, min(created) as at, order_id as source_id, max(campaign_id) as campaign_id,
               max(show_id) as show_id, sum(price)::float as value,
               jsonb_build_object('order', order_id, 'tickets', count(*), 'city', max(city)) as meta
        from _eb group by email, order_id
        union all
        select email, 'check_in', checked_in_at, attendee_id, null, show_id, null, jsonb_build_object('city', city)
        from _eb where checked_in
      ) x join "Fan" f on f.email = x.email
      on conflict (source, "sourceId", type) do update set
        "fanId" = excluded."fanId", "occurredAt" = excluded."occurredAt", "showId" = excluded."showId",
        value = excluded.value, meta = excluded.meta`,
  ]);
  return { activities };
}

// ─── Venue-ticketed shows: daily sales from the manual cumulative snapshots ───

async function refreshManualSales(): Promise<SyncResult> {
  const [, inserted] = await prisma.$transaction([
    prisma.$executeRaw`delete from "ShowDailySales" where source = 'manual'`,
    prisma.$executeRaw`
      insert into "ShowDailySales" (id, "showId", date, source, tickets, revenue, "syncedAt")
      select gen_random_uuid()::text, ts.id, d."snapshotDate", 'manual', d.delta,
             d.delta * coalesce(ts."ticketPrice", 0), now()
      from (
        select m."showId", m."snapshotDate",
               m."cumulativeTickets" - coalesce(lag(m."cumulativeTickets") over (
                 partition by m."showId" order by m."snapshotDate"), 0) as delta
        from "ManualTicketSnapshot" m
      ) d
      join "TourShow" ts on ts."legacyShowId" = d."showId" and ts.ticketing = 'venue'
      where d.delta <> 0`,
  ]);
  return { rows: inserted };
}

// ─── Meta: spend per ad set per day ───

type MetaInsightRow = {
  date_start: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  inline_link_clicks?: string;
};

async function metaGet<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json || json.error) {
    throw new Error(`Meta API error: ${json?.error?.message ?? response.status}`);
  }
  return json as T;
}

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

async function inBatches<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(fn));
  }
}

async function refreshMetaAdSets(): Promise<SyncResult> {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) throw new Error("Missing META_ACCESS_TOKEN");

  const links = await prisma.campaignAdSet.findMany({
    select: { adSetId: true, campaignId: true, campaign: { select: { status: true } } },
  });
  const latest = await prisma.metaAdSetDaily.groupBy({ by: ["adSetId"], _max: { date: true } });
  const latestByAdSet = new Map(latest.map((row) => [row.adSetId, row._max.date]));

  // One entry per ad set. A finished campaign's ad sets are pulled once, then frozen.
  const adSets = new Map<string, { campaignId: string; finished: boolean }>();
  for (const link of links) {
    const finished = link.campaign.status === "ended" || link.campaign.status === "finished";
    const existing = adSets.get(link.adSetId);
    if (!existing || (existing.finished && !finished)) {
      adSets.set(link.adSetId, { campaignId: link.campaignId, finished });
    }
  }
  const todo = [...adSets.entries()].filter(([id, info]) => !(info.finished && latestByAdSet.has(id)));
  if (todo.length === 0) return { adSets: 0, rows: 0, frozen: adSets.size };

  // Names and current daily budgets (Meta returns cents for this EUR account).
  const details: Record<string, { name?: string; daily_budget?: string }> = {};
  for (let i = 0; i < todo.length; i += 40) {
    const ids = todo.slice(i, i + 40).map(([id]) => id);
    const url = new URL(`https://graph.facebook.com/${META_VERSION}/`);
    url.searchParams.set("ids", ids.join(","));
    url.searchParams.set("fields", "name,daily_budget");
    url.searchParams.set("access_token", token);
    try {
      Object.assign(details, await metaGet<typeof details>(url.toString()));
    } catch (error) {
      // A deleted ad set makes the whole batch fail; carry on without names/budgets.
      console.warn("Meta ad set details failed:", error);
    }
  }

  const today = isoDay(new Date());
  let rows = 0;
  const failed: string[] = [];

  await inBatches(todo, 6, async ([adSetId, info]) => {
    const last = latestByAdSet.get(adSetId);
    const url = new URL(`https://graph.facebook.com/${META_VERSION}/${adSetId}/insights`);
    url.searchParams.set("fields", "spend,impressions,clicks,inline_link_clicks");
    url.searchParams.set("time_increment", "1");
    url.searchParams.set("limit", "500");
    url.searchParams.set("access_token", token);
    if (last) {
      // Re-pull the last few days: Meta keeps adjusting recent totals.
      const since = new Date(last.getTime() - 3 * 86400000);
      url.searchParams.set("time_range", JSON.stringify({ since: isoDay(since), until: today }));
    } else {
      url.searchParams.set("date_preset", "maximum");
    }

    try {
      const data: MetaInsightRow[] = [];
      let next: string | undefined = url.toString();
      while (next) {
        const page: { data?: MetaInsightRow[]; paging?: { next?: string } } = await metaGet(next);
        data.push(...(page.data ?? []));
        next = page.paging?.next;
      }

      const name = details[adSetId]?.name ?? null;
      const budgetCents = details[adSetId]?.daily_budget;
      const dailyBudget = budgetCents ? Number(budgetCents) / 100 : null;

      for (const row of data) {
        const fields = {
          campaignId: info.campaignId,
          adSetName: name,
          spend: Number(row.spend ?? 0),
          impressions: Number(row.impressions ?? 0),
          clicks: Number(row.clicks ?? 0),
          linkClicks: Number(row.inline_link_clicks ?? 0),
          ...(row.date_start === today ? { dailyBudget } : {}),
          syncedAt: new Date(),
        };
        const date = new Date(`${row.date_start}T00:00:00.000Z`);
        await prisma.metaAdSetDaily.upsert({
          where: { adSetId_date: { adSetId, date } },
          create: { adSetId, date, ...fields },
          update: fields,
        });
        rows += 1;
      }
    } catch (error) {
      console.warn(`Meta insights failed for ad set ${adSetId}:`, error);
      failed.push(adSetId);
    }
  });

  if (failed.length === todo.length) throw new Error(`Meta: every ad set failed (${failed.length})`);
  return { adSets: todo.length, rows, failed };
}

// ─── Eventbrite (Part 1): copy every attendee once and keep it for good ───

async function freezeEventbrite(): Promise<SyncResult> {
  const token = process.env.EVENTBRITE_PRIVATE_TOKEN;
  if (!token) throw new Error("Missing EVENTBRITE_PRIVATE_TOKEN");

  const shows = await prisma.tourShow.findMany({
    where: { eventbriteEventId: { not: null } },
    select: { id: true, slug: true, eventbriteEventId: true },
  });

  const summary: Record<string, number> = {};
  for (const show of shows) {
    const eventId = show.eventbriteEventId!;
    const attendees: EventbriteAttendee[] = [];
    let page = 1;
    let more = false;
    do {
      const url = new URL(`https://www.eventbriteapi.com/v3/events/${eventId}/attendees/`);
      url.searchParams.set("page", String(page));
      const response = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`Eventbrite ${show.slug}: ${response.status} ${await response.text()}`);
      }
      const json = (await response.json()) as {
        attendees?: EventbriteAttendee[];
        pagination?: { has_more_items?: boolean };
      };
      attendees.push(...(json.attendees ?? []));
      more = json.pagination?.has_more_items ?? false;
      page += 1;
    } while (more);

    const daily = new Map<string, { tickets: number; revenue: number }>();
    for (const attendee of attendees.filter(isValidAttendee)) {
      const day = attendee.created ? getDashboardDateKey(attendee.created) : null;
      if (!day) continue;
      const entry = daily.get(day) ?? { tickets: 0, revenue: 0 };
      entry.tickets += 1;
      entry.revenue += getAttendeeBasePrice(attendee);
      daily.set(day, entry);
    }

    await prisma.$transaction([
      ...attendees
        .filter((attendee) => attendee.id)
        .map((attendee) =>
          prisma.rawRecord.upsert({
            where: { source_externalId: { source: "eventbrite-attendee", externalId: attendee.id! } },
            create: {
              id: randomUUID(),
              source: "eventbrite-attendee",
              externalId: attendee.id!,
              payload: { eventId, showId: show.id, ...attendee } as unknown as Prisma.InputJsonValue,
            },
            update: {
              payload: { eventId, showId: show.id, ...attendee } as unknown as Prisma.InputJsonValue,
              fetchedAt: new Date(),
            },
          })
        ),
      prisma.showDailySales.deleteMany({ where: { showId: show.id, source: "eventbrite" } }),
      prisma.showDailySales.createMany({
        data: [...daily.entries()].map(([day, entry]) => ({
          id: randomUUID(),
          showId: show.id,
          date: new Date(`${day}T00:00:00.000Z`),
          source: "eventbrite",
          tickets: entry.tickets,
          revenue: entry.revenue,
        })),
      }),
    ]);
    summary[show.slug] = attendees.length;
  }
  return { attendeesByShow: summary };
}

// ─── Entry points ───

export async function refreshAll({ force = false }: { force?: boolean } = {}) {
  // Recent Shopify orders first (same sync the Classic button runs), so merch
  // numbers and the fan list include today's orders.
  const shopify = await runSync("shopify-orders", STALE_AFTER_MS, force, async () => ({
    result: await syncShopifyOrdersToDb(2),
  }));
  const outcomes = await Promise.all([
    runSync("core-refresh", STALE_AFTER_MS, force, refreshCore),
    runSync("manual-sales", STALE_AFTER_MS, force, refreshManualSales),
    runSync("meta-adsets", STALE_AFTER_MS, force, refreshMetaAdSets),
    // Part 1 is over: pull Eventbrite once and never again (unless forced from the nightly job).
    runSync("eventbrite-freeze", Number.POSITIVE_INFINITY, false, freezeEventbrite),
  ]);
  return [shopify, ...outcomes];
}

export async function getLastUpdated(): Promise<Date | null> {
  const states = await prisma.syncState.findMany({
    where: { key: { in: ["core-refresh", "meta-adsets", "manual-sales", "shopify-orders"] } },
    select: { lastSuccessAt: true },
  });
  const times = states.map((s) => s.lastSuccessAt).filter((d): d is Date => Boolean(d));
  if (times.length === 0) return null;
  return new Date(Math.min(...times.map((d) => d.getTime())));
}

// Inbox (m@mattnash.com): pulled when the Inbox page opens, at most every 5 minutes.
export async function refreshInbox(force = false) {
  const { inboxConfig, syncInbox } = await import("@/lib/inbox");
  if (!inboxConfig().password) return { key: "inbox", status: "skipped", reason: "MAIL_PASSWORD not set" } as SyncOutcome;
  return runSync("inbox", 5 * 60 * 1000, force, () => syncInbox());
}
