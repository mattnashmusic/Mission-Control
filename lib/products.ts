export type ProductItemKey = "cd1" | "cd2" | "cd3" | "vinyl";

/** Physical CD products — used for shipping tier and packaging logic. */
export const CD_ITEM_KEYS: ProductItemKey[] = ["cd1", "cd2", "cd3"];

/**
 * Funnel v2 (CD1 → CD2 → Vinyl → CD3) go-live. Take rates on the FSH page are
 * measured from this date forward, with no backfill.
 */
export const FUNNEL_V2_START_DATE = "2026-09-27";

/**
 * Event tickets sold through the store (every ticket variant's SKU starts with
 * "TIX-"). They are not merch: the FSH and home dashboards leave them out of
 * revenue, order counts, COGS and shipping.
 */
export const TICKET_SKU_PREFIX = "TIX-";

export function isTicketLine(item: { sku?: string | null }) {
  return (item.sku ?? "").toUpperCase().startsWith(TICKET_SKU_PREFIX);
}

/**
 * Removes ticket lines from an order. Returns null when the order held only
 * tickets; otherwise the remaining lines and the total minus the ticket lines.
 */
export function withoutTicketLines<T extends { sku?: string | null; price?: number | null; quantity: number }>(
  totalPrice: number,
  lineItems: T[],
): { totalPrice: number; lineItems: T[] } | null {
  const tickets = lineItems.filter(isTicketLine);
  if (tickets.length === 0) return { totalPrice, lineItems };
  const rest = lineItems.filter((item) => !isTicketLine(item));
  if (rest.length === 0) return null;
  const ticketTotal = tickets.reduce((sum, item) => sum + (item.price ?? 0) * item.quantity, 0);
  return { totalPrice: Math.max(0, totalPrice - ticketTotal), lineItems: rest };
}

export const PRODUCT_ITEMS: Array<{ itemKey: ProductItemKey; itemName: string }> = [
  { itemKey: "cd1", itemName: "CD1" },
  { itemKey: "cd2", itemName: "CD2" },
  { itemKey: "cd3", itemName: "CD3" },
  { itemKey: "vinyl", itemName: "Vinyl" },
];

export function normalizeText(value: string) {
  return value
    .toLowerCase()
    .replace(/["']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Maps a Shopify line-item title to a physical product bucket, regardless of
 * which listing it came from (the "funnel" products like "Rebirth CD DELUXE"
 * or the "[Signed]" store products like "Rebirth CD DELUXE [Signed]" both
 * resolve to the same itemKey, since they draw from the same physical stock).
 */
export function getProductItemKey(productName: string): ProductItemKey | null {
  const name = normalizeText(productName);

  // CD3 = "Matt Nash Live In Amsterdam". Checked first; its title has no "cd".
  if (name.includes("live in amsterdam")) {
    return "cd3";
  }

  if (
    name.includes("rebirth cd deluxe") ||
    name.includes("cd deluxe") ||
    name.includes("deluxe cd")
  ) {
    return "cd2";
  }

  if (name.includes("rebirth vinyl") || name.includes("vinyl")) {
    return "vinyl";
  }

  if (name.includes("rebirth cd") || name.includes("cd")) {
    return "cd1";
  }

  return null;
}
