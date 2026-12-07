import { prisma } from "@/lib/prisma";
import { addDays, amsterdamToday } from "@/lib/format";
import type { DailyPoint } from "@/lib/tours";

// Merch = every Shopify order line that isn't a ticket (SKU TIX-…).
const NOT_TICKET = `coalesce(li.sku, '') not ilike 'TIX-%'`;

export async function merchSummary(days: number) {
  const since = addDays(amsterdamToday(), -days);
  const [row] = await prisma.$queryRawUnsafe<Array<{ orders: number; revenue: number; units: number; spend: number; customers: number }>>(
    `select count(distinct o.id)::int as orders,
            coalesce(sum(li.price * li.quantity), 0)::float as revenue,
            coalesce(sum(li.quantity), 0)::int as units,
            (select coalesce(sum(spend), 0) from "MetaDaily" where date > $1::date)::float as spend,
            count(distinct lower(o.email))::int as customers
     from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
     where o."createdAt" > $1::date and ${NOT_TICKET}`,
    since
  );
  return row;
}

export async function merchDaily(days: number): Promise<DailyPoint[]> {
  const since = addDays(amsterdamToday(), -days);
  const rows = await prisma.$queryRawUnsafe<Array<{ date: string; orders: number; revenue: number; spend: number }>>(
    `with d as (select generate_series($1::date + 1, $2::date, interval '1 day')::date as date)
     select to_char(d.date, 'YYYY-MM-DD') as date,
            coalesce((select count(distinct o.id) from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
                      where (o."createdAt" at time zone 'UTC' at time zone 'Europe/Amsterdam')::date = d.date and ${NOT_TICKET}), 0)::int as orders,
            coalesce((select sum(li.price * li.quantity) from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
                      where (o."createdAt" at time zone 'UTC' at time zone 'Europe/Amsterdam')::date = d.date and ${NOT_TICKET}), 0)::float as revenue,
            coalesce((select spend from "MetaDaily" m where m.date::date = d.date), 0)::float as spend
     from d order by d.date`,
    since,
    amsterdamToday()
  );
  return rows.map((r) => ({ date: r.date, tickets: r.orders, revenue: r.revenue, spend: r.spend }));
}

export async function merchProducts(days: number) {
  const since = addDays(amsterdamToday(), -days);
  return prisma.$queryRawUnsafe<Array<{ title: string; units: number; revenue: number; orders: number }>>(
    `select regexp_replace(li.title, '\\s*\\[Signed\\]$', '') as title,
            sum(li.quantity)::int as units, coalesce(sum(li.price * li.quantity), 0)::float as revenue, count(distinct o.id)::int as orders
     from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
     where o."createdAt" > $1::date and ${NOT_TICKET}
     group by 1 order by units desc limit 20`,
    since
  );
}

export async function merchOrders(q: string, limit = 100) {
  const like = `%${q.trim().toLowerCase()}%`;
  return prisma.$queryRawUnsafe<
    Array<{ id: string; name: string; email: string | null; customer: string | null; country: string | null; total: number; at: Date; items: string; financial: string | null }>
  >(
    `select o.id, o.name, o.email, nullif(trim(concat_ws(' ', o."customerFirstName", o."customerLastName")), '') as customer,
            o."customerCountryCode" as country, o."totalPrice"::float as total, o."createdAt" as at, o."financialStatus" as financial,
            string_agg(li.quantity || '× ' || li.title, ', ' order by li.title) as items
     from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
     where ${NOT_TICKET}
       and ($1 = '%%' or lower(o.email) like $1 or lower(o.name) like $1
            or lower(concat_ws(' ', o."customerFirstName", o."customerLastName")) like $1)
     group by o.id order by o."createdAt" desc limit ${Number(limit)}`,
    like
  );
}

// Recent orders (default last 14 days) whose shipping address fails a check.
export async function addressProblems(days = 14) {
  const { checkAddress } = await import("@/lib/address-check");
  const since = addDays(amsterdamToday(), -days);
  const rows = await prisma.$queryRawUnsafe<
    Array<{ id: string; name: string; email: string | null; at: Date; address: Record<string, string | null> | null; items: string }>
  >(
    `select o.id, o.name, o.email, o."createdAt" as at, o."rawJson"->'shipping_address' as address,
            string_agg(li.quantity || '× ' || li.title, ', ') as items
     from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
     where o."createdAt" > $1::date
       and o."rawJson"->>'cancelled_at' is null
       and coalesce(li.sku, '') not ilike 'TIX-%'
       and coalesce((li."requiresShipping")::boolean, true)
     group by o.id order by o."createdAt" desc`,
    since
  );
  return rows
    .map((r) => ({ ...r, problems: checkAddress(r.address) }))
    .filter((r) => r.problems.length > 0);
}
