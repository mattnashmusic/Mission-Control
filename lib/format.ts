const euro0 = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const euro2 = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = new Intl.NumberFormat("nl-NL");

export const eur = (value: number | null | undefined) => (value == null ? "—" : euro0.format(value));
export const eur2 = (value: number | null | undefined) => (value == null || !Number.isFinite(value) ? "—" : euro2.format(value));
export const n = (value: number | null | undefined) => (value == null ? "—" : num.format(value));
export const pct = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value) ? "—" : `${Math.round(value * 100)}%`;

// "2027-05-06" -> "Thu 6 May"
export function showDate(dateKey: string, withYear = false) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  }).format(new Date(`${dateKey}T00:00:00Z`));
}

export function dateTime(value: Date | string | null | undefined) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Amsterdam",
  }).format(new Date(value));
}

export function amsterdamToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date());
}

export function addDays(dateKey: string, days: number) {
  const d = new Date(`${dateKey}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
