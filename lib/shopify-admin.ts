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

// Free replacement for an order (some or all of its physical items, same address) so it
// goes back into the PostNL queue. No receipt is emailed. `picks` maps the original
// line item id (numeric, as stored in ShopifyOrderLineItem) to how many to resend.
// An order can have more than one replacement (e.g. if the replacement also goes missing).
export type ReplacementRecord = { originalId: string; original: string; name: string; id: string; items: string; reason: string; at: string };

export async function createReplacementOrder(orderId: string, reason: string, picks: Record<string, number>) {
  const wanted = Object.entries(picks).filter(([, q]) => q > 0);
  if (wanted.length === 0) throw new Error("Tick at least one item to resend.");

  const data = await gql<{ order: null | {
    name: string; email: string | null; customer: { id: string } | null;
    shippingAddress: null | { firstName: string | null; lastName: string | null; address1: string | null; address2: string | null; city: string | null; zip: string | null; countryCodeV2: string | null; provinceCode: string | null; phone: string | null; company: string | null };
    lineItems: { nodes: Array<{ id: string; title: string; quantity: number; sku: string | null; requiresShipping: boolean; variant: { id: string } | null }> };
  } }>(
    `query($id: ID!) { order(id: $id) {
      name email customer { id }
      shippingAddress { firstName lastName address1 address2 city zip countryCodeV2 provinceCode phone company }
      lineItems(first: 50) { nodes { id title quantity sku requiresShipping variant { id } } }
    } }`,
    { id: `gid://shopify/Order/${orderId}` }
  );
  const order = data.order;
  if (!order) throw new Error("Original order not found in Shopify.");
  if (!order.shippingAddress) throw new Error("Original order has no shipping address.");
  const items = order.lineItems.nodes
    .filter((li) => li.requiresShipping && !(li.sku ?? "").toUpperCase().startsWith("TIX-"))
    .map((li) => {
      const q = picks[li.id.split("/").pop()!] ?? 0;
      return { ...li, quantity: Math.min(Math.max(0, Math.floor(q)), li.quantity) };
    })
    .filter((li) => li.quantity > 0);
  if (items.length === 0) throw new Error("None of the ticked items can be resent (nothing physical selected).");

  // Shopify only allows orderCreate for apps with offline tokens; Mission Control uses
  // client-credentials tokens, so the replacement is made as a draft order at €0 and
  // completed straight away (needs the write_draft_orders scope). The completed order
  // is a normal paid order, tagged "replacement", and joins the PostNL queue. Draft
  // orders never email the customer unless an invoice is sent, which this doesn't do.
  const a = order.shippingAddress;
  const summary = items.map((li) => `${li.quantity}× ${li.title}`).join(", ");
  const draft = await gql<{ draftOrderCreate: { draftOrder: { id: string } | null; userErrors: Array<{ field: string[] | null; message: string }> } }>(
    `mutation($input: DraftOrderInput!) {
      draftOrderCreate(input: $input) { draftOrder { id } userErrors { field message } }
    }`,
    {
      input: {
        email: order.email,
        ...(order.customer ? { purchasingEntity: { customerId: order.customer.id } } : {}),
        lineItems: items.map((li) =>
          li.variant
            ? { variantId: li.variant.id, quantity: li.quantity, appliedDiscount: { valueType: "PERCENTAGE", value: 100, title: "Replacement" } }
            : { title: li.title, quantity: li.quantity, originalUnitPrice: "0.00", requiresShipping: true }
        ),
        shippingAddress: {
          firstName: a.firstName, lastName: a.lastName, address1: a.address1, address2: a.address2, city: a.city,
          zip: a.zip, countryCode: a.countryCodeV2, provinceCode: a.provinceCode, phone: a.phone, company: a.company,
        },
        shippingLine: { title: "Replacement shipment", price: "0.00" },
        tags: ["replacement", "mission-control"],
        note: `Replacement for ${order.name} — ${reason || "parcel lost"}. Resending: ${summary}. Created in Mission Control.`,
      },
    }
  );
  const draftErrors = draft.draftOrderCreate.userErrors;
  if (draftErrors.length || !draft.draftOrderCreate.draftOrder) throw new Error(draftErrors.map((e) => e.message).join("; ") || "Couldn't create the draft order.");

  const done = await gql<{ draftOrderComplete: { draftOrder: { order: { id: string; name: string } | null } | null; userErrors: Array<{ field: string[] | null; message: string }> } }>(
    `mutation($id: ID!) {
      draftOrderComplete(id: $id) { draftOrder { order { id name } } userErrors { field message } }
    }`,
    { id: draft.draftOrderCreate.draftOrder.id }
  );
  const errors = done.draftOrderComplete.userErrors;
  const created = done.draftOrderComplete.draftOrder?.order;
  if (errors.length || !created) throw new Error(errors.map((e) => e.message).join("; ") || "Draft order created but couldn't be completed — check Drafts in Shopify.");
  const newId = created.id.split("/").pop()!;
  const record: ReplacementRecord = { originalId: orderId, original: order.name, name: created.name, id: newId, items: summary, reason, at: new Date().toISOString() };
  // Keyed by the NEW order's id, so one original can have several replacements.
  await prisma.rawRecord.create({
    data: { id: randomUUID(), source: "replacement-order", externalId: newId, payload: record },
  });
  return record;
}
