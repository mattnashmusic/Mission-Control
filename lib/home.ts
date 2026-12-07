import { prisma } from "@/lib/prisma";
import { addDays, amsterdamToday } from "@/lib/format";

export type RunningCampaign = {
  slug: string;
  name: string;
  area: string;
  type: string;
  tourSlug: string | null;
  spend7: number;
  results7: number;
  resultLabel: string;
  spendTotal: number;
  resultsTotal: number;
};

// Live campaigns with last-7-days spend and results, from Mission Control's tables.
export async function runningCampaigns(): Promise<RunningCampaign[]> {
  const weekAgo = addDays(amsterdamToday(), -7);
  const campaigns = await prisma.campaign.findMany({ where: { status: "live" }, include: { tour: true }, orderBy: { createdAt: "asc" } });

  return Promise.all(
    campaigns.map(async (c) => {
      const [spend] = await prisma.$queryRaw<Array<{ total: number; week: number }>>`
        select coalesce(sum(md.spend), 0)::float as total,
               coalesce(sum(md.spend) filter (where md.date > ${weekAgo}::date), 0)::float as week
        from "MetaAdSetDaily" md where md."adSetId" in (select "adSetId" from "CampaignAdSet" where "campaignId" = ${c.id})`;
      let spendTotal = spend.total;
      let spend7 = spend.week;
      let results = { total: 0, week: 0 };
      let resultLabel = "results";

      if (c.type === "signup") {
        resultLabel = "sign-ups";
        [results] = await prisma.$queryRaw<Array<{ total: number; week: number }>>`
          select count(*)::int as total, count(*) filter (where "occurredAt" > ${weekAgo}::date)::int as week
          from "FanActivity" where "campaignId" = ${c.id} and type in ('registration', 'vote')`;
      } else if (c.type === "tickets") {
        resultLabel = "tickets";
        [results] = await prisma.$queryRaw<Array<{ total: number; week: number }>>`
          select coalesce(sum(d.tickets), 0)::int as total, coalesce(sum(d.tickets) filter (where d.date > ${weekAgo}::date), 0)::int as week
          from "ShowDailySales" d join "TourShow" ts on ts.id = d."showId" where ts."tourId" = ${c.tourId}`;
      } else if (c.type === "merch") {
        // FSH funnel: orders with a Rebirth CD/vinyl line; spend from the FSH ad campaigns (MetaDaily).
        resultLabel = "orders";
        [results] = await prisma.$queryRaw<Array<{ total: number; week: number }>>`
          select count(distinct o.id)::int as total, count(distinct o.id) filter (where o."createdAt" > ${weekAgo}::date)::int as week
          from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
          where li.title ilike 'Rebirth %' and coalesce(li.sku, '') not ilike 'TIX-%'`;
        if (spendTotal === 0) {
          const [fsh] = await prisma.$queryRaw<Array<{ total: number; week: number }>>`
            select coalesce(sum(spend), 0)::float as total, coalesce(sum(spend) filter (where date > ${weekAgo}::date), 0)::float as week from "MetaDaily"`;
          spendTotal = fsh.total;
          spend7 = fsh.week;
        }
      }

      return {
        slug: c.slug,
        name: c.name,
        area: c.area,
        type: c.type,
        tourSlug: c.tour?.slug ?? null,
        spend7,
        results7: results.week,
        resultLabel,
        spendTotal,
        resultsTotal: results.total,
      };
    })
  );
}

export async function weekNumbers() {
  const weekAgo = addDays(amsterdamToday(), -7);
  const [row] = await prisma.$queryRaw<
    Array<{ merchOrders: number; merchRevenue: number; tickets: number; ticketRevenue: number; newFans: number; registrations: number }>
  >`
    select
      (select count(distinct o.id) from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
        where o."createdAt" > ${weekAgo}::date and coalesce(li.sku, '') not ilike 'TIX-%')::int as "merchOrders",
      (select coalesce(sum(li.price * li.quantity), 0) from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
        where o."createdAt" > ${weekAgo}::date and coalesce(li.sku, '') not ilike 'TIX-%')::float as "merchRevenue",
      (select coalesce(sum(tickets), 0) from "ShowDailySales" where source = 'own' and date > ${weekAgo}::date)::int as tickets,
      (select coalesce(sum(revenue), 0) from "ShowDailySales" where source = 'own' and date > ${weekAgo}::date)::float as "ticketRevenue",
      (select count(*) from "Fan" where "firstSeenAt" > ${weekAgo}::date)::int as "newFans",
      (select count(*) from "TourRegistration" where "createdAt" > ${weekAgo}::date)::int as registrations`;
  return row;
}

export async function attention() {
  const [unsent, webhookErrors, syncErrors] = await Promise.all([
    prisma.$queryRaw<Array<{ orderId: string; ref: string }>>`
      select shopify_order_id::text as "orderId", order_name as ref from ticketing.orders
      where ticket_email_sent_at is null and created_at < now() - interval '2 minutes' order by created_at desc limit 10`,
    prisma.$queryRaw<Array<{ n: number }>>`
      select count(*)::int as n from ticketing.webhook_log where status = 'error' and received_at > now() - interval '3 days'`,
    prisma.syncState.findMany({ where: { status: "error" } }),
  ]);
  return { unsent, webhookErrors: webhookErrors[0]?.n ?? 0, syncErrors };
}

export async function nextShows(limit = 5) {
  return prisma.$queryRaw<Array<{ tour: string; slug: string; city: string; date: string; sold: number; capacity: number | null; ticketing: string }>>`
    select t.slug as tour, ts.slug, ts.city, to_char(ts.date, 'YYYY-MM-DD') as date, ts.capacity, ts.ticketing,
           coalesce((select sum(tickets) from "ShowDailySales" d where d."showId" = ts.id), 0)::int as sold
    from "TourShow" ts join "Tour" t on t.id = ts."tourId"
    where ts.date >= ${amsterdamToday()}::date order by ts.date limit ${limit}`;
}
