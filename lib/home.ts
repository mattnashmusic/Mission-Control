import { prisma } from "@/lib/prisma";
import { addDays, amsterdamToday } from "@/lib/format";

// Live campaigns with last-7-days spend and results (see lib/campaigns.ts).
export async function runningCampaigns() {
  const { getCampaigns } = await import("@/lib/campaigns");
  return getCampaigns({ status: ["live"] });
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
