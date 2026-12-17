import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// Ready-made groups of fans. Each one is a SQL condition on "Fan" f.
const has = (type: string, extra: Prisma.Sql = Prisma.empty) =>
  Prisma.sql`exists (select 1 from "FanActivity" a where a."fanId" = f.id and a.type = ${type} ${extra})`;
const inCampaign = (slug: string) =>
  Prisma.sql`and a."campaignId" = (select id from "Campaign" where slug = ${slug})`;

// A "ring leader" buys tickets for a group: 4 or more tickets in one order.
export const RING_LEADER_MIN_TICKETS = 4;
const isRingLeader = Prisma.sql`exists (select 1 from "FanActivity" a where a."fanId" = f.id and a.type = 'ticket_order'
  and coalesce((a.meta->>'tickets')::int, 0) >= ${RING_LEADER_MIN_TICKETS})`;

export const SEGMENTS: Record<string, { label: string; hint: string; where: Prisma.Sql }> = {
  all: { label: "Everyone", hint: "every fan Mission Control knows", where: Prisma.sql`true` },
  subscribed: { label: "On the email list", hint: "active MailerLite subscribers", where: has("subscribed") },
  ticket: { label: "Bought a ticket", hint: "any Eventbrite event or mattnash.com", where: has("ticket_order") },
  checkin: { label: "Came to a show", hint: "scanned at the door", where: has("check_in") },
  ringleaders: {
    label: "Ring leaders",
    hint: `bought ${RING_LEADER_MIN_TICKETS}+ tickets in one order — they bring a group`,
    where: isRingLeader,
  },
  merch: { label: "Bought merch", hint: "CD, vinyl and other store orders", where: has("merch_order") },
  superfans: {
    label: "Tickets + merch",
    hint: "bought both",
    where: Prisma.sql`${has("ticket_order")} and ${has("merch_order")}`,
  },
  p2reg: { label: "Part 2 registered", hint: "signed up for Rebirth Part 2", where: has("registration", inCampaign("rebirth-part-2-registrations")) },
  p2reg_noticket: {
    label: "Part 2 registered, no ticket yet",
    hint: "the people to chase when tickets go on sale",
    where: Prisma.sql`${has("registration", inCampaign("rebirth-part-2-registrations"))}
      and not ${has("ticket_order", inCampaign("rebirth-part-2-on-sale"))}`,
  },
  p1_no_p2: {
    label: "Came to a show, not registered for Part 2",
    hint: "past attendees (any tour) who haven't signed up for Part 2",
    where: Prisma.sql`${has("check_in")} and not ${has("registration", inCampaign("rebirth-part-2-registrations"))}`,
  },
};

export type FanFilters = { segment: string; q: string; country: string; city: string; sort: "score" | "recent" | "new" };

function whereFor(filters: FanFilters) {
  const parts: Prisma.Sql[] = [(SEGMENTS[filters.segment] ?? SEGMENTS.all).where];
  const q = filters.q.trim().toLowerCase();
  if (q) parts.push(Prisma.sql`(f.email like ${`%${q}%`} or lower(coalesce(f.name, '')) like ${`%${q}%`})`);
  if (filters.country) parts.push(Prisma.sql`f.country = ${filters.country}`);
  if (filters.city) parts.push(Prisma.sql`lower(f.city) = ${filters.city.toLowerCase()}`);
  return Prisma.join(parts, " and ");
}

export type FanListRow = {
  id: string;
  email: string;
  name: string | null;
  city: string | null;
  country: string | null;
  score: number;
  firstSeenAt: Date;
  lastSeenAt: Date;
  tickets: number;
  checkIns: number;
  biggestOrder: number;
  merch: number;
  signups: number;
};

export async function listFans(filters: FanFilters, limit = 100, offset = 0) {
  const where = whereFor(filters);
  const order =
    filters.sort === "recent" ? Prisma.sql`f."lastSeenAt" desc` : filters.sort === "new" ? Prisma.sql`f."firstSeenAt" desc` : Prisma.sql`f.score desc, f."lastSeenAt" desc`;
  const [rows, [{ total }]] = await Promise.all([
    prisma.$queryRaw<FanListRow[]>`
      select f.id, f.email, f.name, f.city, f.country, f.score, f."firstSeenAt", f."lastSeenAt",
             count(a.id) filter (where a.type = 'ticket_order')::int as tickets,
             -- shows attended: one per show, however many of their tickets were scanned
             count(distinct coalesce(a."showId", a.id)) filter (where a.type = 'check_in')::int as "checkIns",
             coalesce(max((a.meta->>'tickets')::int) filter (where a.type = 'ticket_order'), 0)::int as "biggestOrder",
             count(a.id) filter (where a.type = 'merch_order')::int as merch,
             count(a.id) filter (where a.type in ('registration', 'vote'))::int as signups
      from "Fan" f left join "FanActivity" a on a."fanId" = f.id
      where ${where}
      group by f.id order by ${order} limit ${limit} offset ${offset}`,
    prisma.$queryRaw<Array<{ total: number }>>`select count(*)::int as total from "Fan" f where ${where}`,
  ]);
  return { rows, total };
}

export async function segmentCounts() {
  const entries = await Promise.all(
    Object.entries(SEGMENTS).map(async ([key, seg]) => {
      const [{ n }] = await prisma.$queryRaw<Array<{ n: number }>>`select count(*)::int as n from "Fan" f where ${seg.where}`;
      return [key, n] as const;
    })
  );
  return Object.fromEntries(entries) as Record<string, number>;
}

export async function fanFacets() {
  const [countries, cities] = await Promise.all([
    prisma.$queryRaw<Array<{ value: string; n: number }>>`
      select country as value, count(*)::int as n from "Fan" where country is not null group by 1 order by 2 desc`,
    prisma.$queryRaw<Array<{ value: string; n: number }>>`
      select initcap(lower(city)) as value, count(*)::int as n from "Fan" where city is not null and city <> ''
      group by 1 having count(*) >= 5 order by 2 desc limit 40`,
  ]);
  return { countries, cities };
}

export async function getFan(id: string) {
  const fan = await prisma.fan.findUnique({ where: { id } });
  if (!fan) return null;
  const activity = await prisma.$queryRaw<
    Array<{ type: string; occurredAt: Date; source: string; value: number | null; meta: Record<string, unknown> | null; campaign: string | null; show: string | null }>
  >`
    select a.type, a."occurredAt", a.source, a.value, a.meta, c.name as campaign,
           case when ts.id is not null then ts.city || ' ' || to_char(ts.date, 'YYYY') end as show
    from "FanActivity" a
    left join "Campaign" c on c.id = a."campaignId"
    left join "TourShow" ts on ts.id = a."showId"
    where a."fanId" = ${id} order by a."occurredAt" desc limit 200`;
  return { fan, activity };
}

export async function exportFans(filters: FanFilters) {
  return prisma.$queryRaw<Array<{ email: string; name: string | null; city: string | null; country: string | null; score: number; first_seen: Date; last_seen: Date }>>`
    select f.email, f.name, f.city, f.country, f.score, f."firstSeenAt" as first_seen, f."lastSeenAt" as last_seen
    from "Fan" f where ${whereFor(filters)} order by f.score desc`;
}

export function readFilters(params: Record<string, string | string[] | undefined>): FanFilters {
  const get = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : "");
  const sort = get("sort");
  return {
    segment: SEGMENTS[get("segment")] ? get("segment") : "all",
    q: get("q"),
    country: get("country"),
    city: get("city"),
    sort: sort === "recent" || sort === "new" ? sort : "score",
  };
}
