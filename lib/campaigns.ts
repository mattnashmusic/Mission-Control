import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { addDays, amsterdamToday } from "@/lib/format";
import type { DailyPoint } from "@/lib/tours";

// Every campaign (tour sign-ups, on-sales, FSH, vinyl retarget, …) measured the
// same way: ad spend from its linked Meta ad sets, results by campaign type.

type Rule = { products?: string[]; excludeSkuPrefix?: string };

export type CampaignSummary = {
  id: string;
  slug: string;
  name: string;
  type: string; // signup | tickets | merch
  area: string;
  status: string;
  tourSlug: string | null;
  tourName: string | null;
  spend: number;
  spend7: number;
  linkClicks: number;
  results: number;
  results7: number;
  revenue: number;
  resultLabel: string;
  firstSpend: string | null;
  lastSpend: string | null;
};

const RESULT_LABEL: Record<string, string> = { signup: "sign-ups", tickets: "tickets", merch: "orders" };

// Merch orders that contain one of the campaign's products ("[Signed]" variants count too).
function productMatch(rule: Rule) {
  const products = (rule.products ?? []).map((p) => p.toLowerCase());
  return Prisma.sql`lower(regexp_replace(li.title, '\\s*\\[Signed\\]\\s*$', '', 'i')) = any(${products})
    and coalesce(li.sku, '') not ilike 'TIX-%'`;
}

export async function getCampaigns(filter: { status?: string[] } = {}): Promise<CampaignSummary[]> {
  const weekAgo = addDays(amsterdamToday(), -7);
  const campaigns = await prisma.campaign.findMany({
    where: filter.status ? { status: { in: filter.status } } : undefined,
    include: { tour: true },
    orderBy: [{ createdAt: "asc" }],
  });

  return Promise.all(
    campaigns.map(async (c) => {
      const [spend] = await prisma.$queryRaw<Array<{ total: number; week: number; clicks: number; first: string | null; last: string | null }>>`
        select coalesce(sum(md.spend), 0)::float as total,
               coalesce(sum(md.spend) filter (where md.date > ${weekAgo}::date), 0)::float as week,
               coalesce(sum(md."linkClicks"), 0)::int as clicks,
               to_char(min(md.date) filter (where md.spend > 0), 'YYYY-MM-DD') as first,
               to_char(max(md.date) filter (where md.spend > 0), 'YYYY-MM-DD') as last
        from "MetaAdSetDaily" md where md."adSetId" in (select "adSetId" from "CampaignAdSet" where "campaignId" = ${c.id})`;
      const from = c.startDate ? c.startDate.toISOString().slice(0, 10) : spend.first;
      let results = { total: 0, week: 0, revenue: 0 };

      if (c.type === "signup") {
        [results] = await prisma.$queryRaw<typeof results[]>`
          select count(*)::int as total, count(*) filter (where "occurredAt" > ${weekAgo}::date)::int as week, 0::float as revenue
          from "FanActivity" where "campaignId" = ${c.id} and type in ('registration', 'vote')`;
      } else if (c.type === "tickets" && c.tourId) {
        [results] = await prisma.$queryRaw<typeof results[]>`
          select coalesce(sum(d.tickets), 0)::int as total, coalesce(sum(d.tickets) filter (where d.date > ${weekAgo}::date), 0)::int as week,
                 coalesce(sum(d.revenue), 0)::float as revenue
          from "ShowDailySales" d join "TourShow" ts on ts.id = d."showId" where ts."tourId" = ${c.tourId}`;
      } else if (c.type === "merch") {
        const rule = (c.resultRule ?? {}) as Rule;
        [results] = await prisma.$queryRaw<typeof results[]>`
          select count(distinct o.id)::int as total,
                 count(distinct o.id) filter (where o."createdAt" > ${weekAgo}::date)::int as week,
                 coalesce(sum(li.price * li.quantity), 0)::float as revenue
          from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
          where ${productMatch(rule)} ${from ? Prisma.sql`and o."createdAt" >= ${from}::date` : Prisma.empty}`;
      }

      return {
        id: c.id,
        slug: c.slug,
        name: c.name,
        type: c.type,
        area: c.area,
        status: c.status,
        tourSlug: c.tour?.slug ?? null,
        tourName: c.tour?.name ?? null,
        spend: spend.total,
        spend7: spend.week,
        linkClicks: spend.clicks,
        results: results.total,
        results7: results.week,
        revenue: results.revenue,
        resultLabel: RESULT_LABEL[c.type] ?? "results",
        firstSpend: spend.first,
        lastSpend: spend.last,
      };
    })
  );
}

export async function getCampaignDetail(slug: string) {
  const c = await prisma.campaign.findUnique({ where: { slug }, include: { tour: true } });
  if (!c) return null;
  const [summary] = (await getCampaigns()).filter((x) => x.slug === slug);
  const rule = (c.resultRule ?? {}) as Rule;
  const from = c.startDate ? c.startDate.toISOString().slice(0, 10) : summary.firstSpend;

  // Spend and results per day.
  const spendDays = await prisma.$queryRaw<Array<{ date: string; spend: number }>>`
    select to_char(md.date, 'YYYY-MM-DD') as date, sum(md.spend)::float as spend
    from "MetaAdSetDaily" md where md."adSetId" in (select "adSetId" from "CampaignAdSet" where "campaignId" = ${c.id}) group by 1`;
  const resultDays =
    c.type === "signup"
      ? await prisma.$queryRaw<Array<{ date: string; n: number; revenue: number }>>`
          select to_char(("occurredAt" at time zone 'UTC' at time zone 'Europe/Amsterdam')::date, 'YYYY-MM-DD') as date, count(*)::int as n, 0::float as revenue
          from "FanActivity" where "campaignId" = ${c.id} and type in ('registration', 'vote') group by 1`
      : c.type === "tickets" && c.tourId
        ? await prisma.$queryRaw<Array<{ date: string; n: number; revenue: number }>>`
            select to_char(d.date, 'YYYY-MM-DD') as date, sum(d.tickets)::int as n, sum(d.revenue)::float as revenue
            from "ShowDailySales" d join "TourShow" ts on ts.id = d."showId" where ts."tourId" = ${c.tourId} group by 1`
        : c.type === "merch"
          ? await prisma.$queryRaw<Array<{ date: string; n: number; revenue: number }>>`
              select to_char((o."createdAt" at time zone 'UTC' at time zone 'Europe/Amsterdam')::date, 'YYYY-MM-DD') as date,
                     count(distinct o.id)::int as n, coalesce(sum(li.price * li.quantity), 0)::float as revenue
              from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
              where ${productMatch(rule)} ${from ? Prisma.sql`and o."createdAt" >= ${from}::date` : Prisma.empty} group by 1`
          : [];

  const byDate = new Map<string, DailyPoint>();
  const at = (date: string) => byDate.get(date) ?? byDate.set(date, { date, tickets: 0, revenue: 0, spend: 0 }).get(date)!;
  spendDays.forEach((d) => (at(d.date).spend = d.spend));
  resultDays.forEach((d) => Object.assign(at(d.date), { tickets: d.n, revenue: d.revenue }));
  const dates = [...byDate.keys()].sort();
  const daily: DailyPoint[] = [];
  if (dates.length) {
    const end = c.status === "live" ? amsterdamToday() : dates[dates.length - 1];
    for (let d = dates[0]; d <= end; d = addDays(d, 1)) daily.push(byDate.get(d) ?? { date: d, tickets: 0, revenue: 0, spend: 0 });
  }

  const adSets = await prisma.$queryRaw<
    Array<{ adSetId: string; name: string | null; show: string | null; spend: number; spend7: number; clicks: number; budget: number | null; last: string | null }>
  >`
    select a."adSetId", coalesce(max(md."adSetName"), max(a.label)) as name, max(ts.city) as show,
           coalesce(sum(md.spend), 0)::float as spend,
           coalesce(sum(md.spend) filter (where md.date > ${addDays(amsterdamToday(), -7)}::date), 0)::float as spend7,
           coalesce(sum(md."linkClicks"), 0)::int as clicks,
           (max(md."dailyBudget") filter (where md.date = ${amsterdamToday()}::date))::float as budget,
           to_char(max(md.date) filter (where md.spend > 0), 'YYYY-MM-DD') as last
    from "CampaignAdSet" a left join "MetaAdSetDaily" md on md."adSetId" = a."adSetId" left join "TourShow" ts on ts.id = a."showId"
    where a."campaignId" = ${c.id} group by a."adSetId" order by spend desc`;

  const sources =
    c.type === "signup"
      ? await prisma.$queryRaw<Array<{ source: string | null; city: string | null; n: number; week: number }>>`
          select coalesce(p."pageSlug", fa.meta->>'source') as source, coalesce(ts.city, initcap(fa.meta->>'city')) as city,
                 count(*)::int as n, count(*) filter (where fa."occurredAt" > ${addDays(amsterdamToday(), -7)}::date)::int as week
          from "FanActivity" fa
          left join "TourShow" ts on ts.id = fa."showId"
          left join "CampaignPage" p on p."campaignId" = fa."campaignId" and p.source = fa.meta->>'source'
          where fa."campaignId" = ${c.id} and fa.type in ('registration', 'vote')
          group by 1, 2 order by n desc`
      : [];

  const latest =
    c.type === "signup"
      ? await prisma.$queryRaw<Array<{ fanId: string; name: string | null; email: string; city: string | null; source: string | null; at: Date }>>`
          select f.id as "fanId", f.name, f.email, coalesce(fa.meta->>'city', ts.city) as city, fa.meta->>'source' as source, fa."occurredAt" as at
          from "FanActivity" fa join "Fan" f on f.id = fa."fanId" left join "TourShow" ts on ts.id = fa."showId"
          where fa."campaignId" = ${c.id} and fa.type in ('registration', 'vote') order by fa."occurredAt" desc limit 100`
      : [];

  const products =
    c.type === "merch"
      ? await prisma.$queryRaw<Array<{ title: string; units: number; orders: number; revenue: number }>>`
          select regexp_replace(li.title, '\\s*\\[Signed\\]\\s*$', '', 'i') as title, sum(li.quantity)::int as units,
                 count(distinct o.id)::int as orders, coalesce(sum(li.price * li.quantity), 0)::float as revenue
          from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
          where ${productMatch(rule)} ${from ? Prisma.sql`and o."createdAt" >= ${from}::date` : Prisma.empty}
          group by 1 order by units desc`
      : [];

  const pages = await prisma.campaignPage.findMany({ where: { campaignId: c.id }, include: { show: true }, orderBy: { pageSlug: "asc" } });

  return { campaign: c, summary, daily, adSets, sources, latest, products, pages, from };
}
