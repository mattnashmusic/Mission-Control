// Rule-based checks for shipping addresses, before PostNL labels are made.
// Each problem is written so it can go straight into an email to the customer later.

export type ShippingAddress = {
  name?: string | null;
  address1?: string | null;
  address2?: string | null;
  city?: string | null;
  zip?: string | null;
  country_code?: string | null;
  province?: string | null;
};

const POSTCODE: Record<string, { re: RegExp; example: string }> = {
  NL: { re: /^\d{4}\s?[A-Z]{2}$/i, example: "1234 AB" },
  DE: { re: /^\d{5}$/, example: "10115" },
  BE: { re: /^\d{4}$/, example: "1000" },
  FR: { re: /^\d{5}$/, example: "75011" },
  CH: { re: /^\d{4}$/, example: "8001" },
  AT: { re: /^\d{4}$/, example: "1010" },
  LU: { re: /^(L-)?\d{4}$/i, example: "1234" },
  DK: { re: /^\d{4}$/, example: "2100" },
  CZ: { re: /^\d{3}\s?\d{2}$/, example: "110 00" },
  SK: { re: /^\d{3}\s?\d{2}$/, example: "811 01" },
  PL: { re: /^\d{2}-\d{3}$/, example: "00-950" },
  ES: { re: /^\d{5}$/, example: "28013" },
  IT: { re: /^\d{5}$/, example: "00184" },
  GB: { re: /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/i, example: "SW1A 1AA" },
  US: { re: /^\d{5}(-\d{4})?$/, example: "10001" },
};

// Countries where a street address without a house number almost never delivers.
const NEEDS_NUMBER = new Set(["NL", "DE", "BE", "FR", "CH", "AT", "LU", "DK", "CZ", "SK", "PL", "ES", "IT"]);

export function checkAddress(a: ShippingAddress | null | undefined): string[] {
  if (!a) return ["No shipping address on the order."];
  const problems: string[] = [];
  const cc = (a.country_code ?? "").toUpperCase();
  const street = `${a.address1 ?? ""} ${a.address2 ?? ""}`.trim();
  const zip = (a.zip ?? "").trim();

  if (!a.name || a.name.trim().length < 3) problems.push("Name is missing.");
  if (!a.address1 || a.address1.trim().length < 4) problems.push("Street address is missing or too short.");
  else if (NEEDS_NUMBER.has(cc) && !/\d/.test(street)) problems.push("House number is missing.");
  if (!a.city || a.city.trim().length < 2) problems.push("City is missing.");
  if (!zip) problems.push("Postcode is missing.");
  else if (POSTCODE[cc] && !POSTCODE[cc].re.test(zip)) problems.push(`Postcode "${zip}" doesn't look like a ${cc} postcode (e.g. ${POSTCODE[cc].example}).`);
  if (a.city && a.address1 && a.city.trim().toLowerCase() === a.address1.trim().toLowerCase()) problems.push("Street and city are the same.");
  if (/\b(p\.?\s?o\.?\s?box|postbus|postfach)\b/i.test(street)) problems.push("PO box address — PostNL parcels may not deliver there.");
  if (/packstation|postfiliale/i.test(street)) problems.push("DHL Packstation/Postfiliale — check PostNL can deliver there.");
  return problems;
}
