import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { getShopifyAccessToken } from "@/lib/shopify-sync";

// Live Shopify Admin calls for the inbox: real order/shipping status (the stored
// copy is a snapshot from when the order was placed) and replacement orders.

const API = "2025-10";

async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const { shop, accessToken } = await getShopifyAccessToken();
  const response = await fetch(`https://${shop}.myshopify.com/admin/api/${API}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": accessToken },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || json.errors) throw new Error(`Shopify: ${JSON.stringify(json.errors ?? json).slice(0, 300)}`);
  return json.data as T;
}

export type LiveOrder = {
  id: string;
  name: string;
  status: string; // e.g. FULFILLED, UNFULFILLED
  cancelled: boolean;
  tags: string[];
  shipments: Array<{ at: string; status: string | null; tracking: Array<{ number: string | null; url: string | null; company: string | null }> }>;
};

export async function liveOrders(ids: string[]): Promise<LiveOrder[]> {
  if (ids.length === 0) return [];
  const data = await gql<{ nodes: Array<null | {
    id: string; name: string; displayFulfillmentStatus: string; cancelledAt: string | null; tags: string[];
    fulfillments: Array<{ createdAt: string; displayStatus: string | null; trackingInfo: Array<{ number: string | null; url: string | null; company: string | null }> }>;
  }> }>(
    `query($ids: [ID!]!) { nodes(ids: $ids) { ... on Order {
      id name displayFulfillmentStatus cancelledAt tags
      fulfillments(first: 5) { createdAt displayStatus trackingInfo(first: 3) { number url company } }
    } } }`,
    { ids: ids.map((id) => `gid://shopify/Order/${id}`) }
  );
  return data.nodes.filter(Boolean).map((o) => ({
    id: o!.id.split("/").pop()!,
    name: o!.name,
    status: o!.displayFulfillmentStatus,
    cancelled: Boolean(o!.cancelledAt),
    tags: o!.tags,
    shipments: o!.fulfillments.map((f) => ({ at: f.createdAt, status: f.displayStatus, tracking: f.trackingInfo })),
  }));
}

// Free copy of an order (same physical items and address) so it goes back into
// the PostNL queue. No receipt is emailed; one replacement per original order.
export async function createReplacementOrder(orderId: string, reason: string) {
  const already = await prisma.rawRecord.findUnique({
    where: { source_externalId: { source: "replacement-order", externalId: orderId } },
  });
  if (already) {
    const p = already.payload as { name?: string };
    throw new Error(`A replacement (${p.name ?? "order"}) was already created for this order.`);
  }

  const data = await gql<{ order: null | {
    name: string; email: string | null; customer: { id: string } | null;
    shippingAddress: null | { firstName: string | null; lastName: string | null; address1: string | null; address2: string | null; city: string | null; zip: string | null; countryCodeV2: string | null; provinceCode: string | null; phone: string | null; company: string | null };
    lineItems: { nodes: Array<{ title: string; quantity: number; sku: string | null; requiresShipping: boolean; variant: { id: string } | null }> };
  } }>(
    `query($id: ID!) { order(id: $id) {
      name email customer { id }
      shippingAddress { firstName lastName address1 address2 city zip countryCodeV2 provinceCode phone company }
      lineItems(first: 50) { nodes { title quantity sku requiresShipping variant { id } } }
    } }`,
    { id: `gid://shopify/Order/${orderId}` }
  );
  const order = data.order;
  if (!order) throw new Error("Original order not found in Shopify.");
  if (!order.shippingAddress) throw new Error("Original order has no shipping address.");
  const items = order.lineItems.nodes.filter((li) => li.requiresShipping && !(li.sku ?? "").toUpperCase().startsWith("TIX-"));
  if (items.length === 0) throw new Error("Nothing physical to replace on this order.");

  const zero = { shopMoney: { amount: "0.00", currencyCode: "EUR" } };
  const a = order.shippingAddress;
  const result = await gql<{ orderCreate: { order: { id: string; name: string } | null; userErrors: Array<{ field: string[] | null; message: string }> } }>(
    `mutation($order: OrderCreateOrderInput!, $options: OrderCreateOptionsInput) {
      orderCreate(order: $order, options: $options) { order { id name } userErrors { field message } }
    }`,
    {
      order: {
        email: order.email,
        ...(order.customer ? { customer: { toAssociate: { id: order.customer.id } } } : {}),
        currency: "EUR",
        financialStatus: "PAID",
        lineItems: items.map((li) => ({
          ...(li.variant ? { variantId: li.variant.id } : { title: li.title }),
          quantity: li.quantity,
          priceSet: zero,
          requiresShipping: true,
        })),
        shippingAddress: {
          firstName: a.firstName, lastName: a.lastName, address1: a.address1, address2: a.address2, city: a.city,
          zip: a.zip, countryCode: a.countryCodeV2, provinceCode: a.provinceCode, phone: a.phone, company: a.company,
        },
        shippingLines: [{ title: "Replacement shipment", priceSet: zero }],
        tags: ["replacement", "mission-control"],
        note: `Replacement for ${order.name} — ${reason || "parcel lost"}. Created in Mission Control.`,
      },
      options: { sendReceipt: false, inventoryBehaviour: "DECREMENT_OBEYING_POLICY" },
    }
  );
  const errors = result.orderCreate.userErrors;
  if (errors.length) throw new Error(errors.map((e) => e.message).join("; "));
  const created = result.orderCreate.order!;
  const newId = created.id.split("/").pop()!;
  await prisma.rawRecord.create({
    data: {
      id: randomUUID(),
      source: "replacement-order",
      externalId: orderId,
      payload: { original: order.name, name: created.name, id: newId, reason, at: new Date().toISOString() },
    },
  });
  return { name: created.name, id: newId, original: order.name };
}
