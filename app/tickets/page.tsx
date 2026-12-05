"use client";

// Ticket management: find a buyer's order, resend tickets, fix names, cancel or restore single tickets.
// Talks to the shopify-tickets Supabase function (/admin), logged in with the door PIN.
import { useCallback, useEffect, useMemo, useState } from "react";

const API = "https://oalcvgopbghaamckvyox.supabase.co/functions/v1/shopify-tickets/admin";
const LOGIN_API = "https://oalcvgopbghaamckvyox.supabase.co/functions/v1/door";
const TOKEN_KEY = "mn_tickets_admin_v1";
const SHOPIFY_ORDER_URL = "https://admin.shopify.com/store/ypfvvv-es/orders/";

type EventRow = { id: string; city: string; venue: string; date: string };
type OrderRow = {
  order_id: string;
  order_name: string;
  email: string;
  customer_name: string | null;
  total: string;
  currency: string;
  ticket_email_sent_at: string | null;
  fulfilled_at: string | null;
  created_at: string;
  tickets: number;
  valid: number;
  used: number;
  void: number;
  cities: string;
};
type TicketRow = {
  id: string;
  code: string;
  tier: string;
  price: string;
  holder_name: string | null;
  holder_email: string | null;
  status: "valid" | "used" | "void";
  used_at: string | null;
  used_by: string | null;
  voided_at: string | null;
  void_reason: string | null;
  city: string;
  venue: string;
  date: string;
};
type OrderDetail = {
  order: OrderRow;
  tickets: TicketRow[];
  scans: { code: string; result: string; device: string | null; scanned_at: string }[];
  history: { topic: string; status: string | null; received_at: string }[];
};
type Attention = {
  unsent: OrderRow[];
  errors: { topic: string; order_id: string | null; received_at: string; error: string | null }[];
};

const fmtDateTime = (s: string | null) =>
  s ? new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "–";
const fmtShowDate = (s: string) =>
  new Date(s + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const eur = (n: string | number) => "€" + Number(n).toFixed(2).replace(".", ",");

const ERRORS: Record<string, string> = {
  wrong_pin: "Wrong PIN.",
  bad_email: "That email address doesn't look right.",
  too_soon: "Tickets were just resent for this order. Wait 30 seconds before sending again.",
  no_valid_tickets: "This order has no valid tickets to send.",
  not_found: "Not found.",
  not_changed: "Nothing changed.",
  name_required: "Enter a name.",
  server_error: "Something went wrong on the server.",
};

function StatusBadge({ status }: { status: TicketRow["status"] }) {
  const map = {
    valid: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    used: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    void: "bg-red-500/15 text-red-300 border-red-500/30",
  } as const;
  const label = { valid: "Valid", used: "Checked in", void: "Cancelled" }[status];
  return <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${map[status]}`}>{label}</span>;
}

export default function TicketsPage() {
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [pin, setPin] = useState("");
  const [loginError, setLoginError] = useState("");

  const [events, setEvents] = useState<EventRow[]>([]);
  const [eventId, setEventId] = useState("");
  const [q, setQ] = useState("");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [attention, setAttention] = useState<Attention | null>(null);
  const [showAttention, setShowAttention] = useState(false);

  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [resendTo, setResendTo] = useState("");
  const [saveEmail, setSaveEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    try {
      setToken(localStorage.getItem(TOKEN_KEY));
    } catch {}
    setReady(true);
  }, []);

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {}
    setToken(null);
  }, []);

  const call = useCallback(
    async (body: Record<string, unknown>) => {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, token }),
      });
      const data = await res.json().catch(() => ({ error: "server_error" }));
      if (data?.error === "not_logged_in") {
        logout();
        throw new Error("Logged out");
      }
      return data;
    },
    [token, logout],
  );

  async function login() {
    setLoginError("");
    try {
      const res = await fetch(LOGIN_API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", pin, device: "Mission Control" }),
      });
      const d = await res.json();
      if (d.error || !d.token) {
        setLoginError(ERRORS[d.error] ?? "Could not log in.");
        return;
      }
      try {
        localStorage.setItem(TOKEN_KEY, d.token);
      } catch {}
      setPin("");
      setToken(d.token);
    } catch {
      setLoginError("No connection.");
    }
  }

  // events + attention list once logged in
  useEffect(() => {
    if (!token) return;
    call({ action: "events" }).then((d) => setEvents(d.events ?? [])).catch(() => {});
    call({ action: "attention" }).then((d) => setAttention(d)).catch(() => {});
  }, [token, call]);

  // search (debounced)
  useEffect(() => {
    if (!token) return;
    setLoading(true);
    const t = setTimeout(() => {
      call({ action: "search", q, event_id: eventId || undefined })
        .then((d) => setOrders(d.orders ?? []))
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [token, q, eventId, call]);

  const loadDetail = useCallback(
    async (orderId: string) => {
      const d = await call({ action: "order", order_id: orderId });
      if (d.error) {
        setFlash({ kind: "err", text: ERRORS[d.error] ?? d.error });
        return;
      }
      setDetail(d);
      setResendTo(d.order.email);
      setSaveEmail(false);
    },
    [call],
  );

  useEffect(() => {
    setFlash(null);
    setDetail(null);
    if (selected) loadDetail(selected).catch(() => {});
  }, [selected, loadDetail]);

  async function refreshAfterChange() {
    if (selected) await loadDetail(selected);
    call({ action: "search", q, event_id: eventId || undefined }).then((d) => setOrders(d.orders ?? [])).catch(() => {});
    call({ action: "attention" }).then((d) => setAttention(d)).catch(() => {});
  }

  async function resend() {
    if (!detail) return;
    const to = resendTo.trim();
    const changing = to.toLowerCase() !== detail.order.email.toLowerCase();
    const msg = changing
      ? `Send the tickets for ${detail.order.order_name} to ${to}?` + (saveEmail ? "\n\nThis also saves it as their email." : "")
      : `Resend the tickets for ${detail.order.order_name} to ${to}?`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    setFlash(null);
    try {
      const d = await call({ action: "resend", order_id: detail.order.order_id, to, save: saveEmail });
      if (d.error) setFlash({ kind: "err", text: ERRORS[d.error] ?? d.detail ?? d.error });
      else {
        setFlash({ kind: "ok", text: `Sent ${d.count} ticket${d.count === 1 ? "" : "s"} to ${d.to}.` });
        await refreshAfterChange();
      }
    } catch {
      setFlash({ kind: "err", text: "Could not send. Check the connection." });
    }
    setBusy(false);
  }

  async function ticketAction(t: TicketRow, action: "rename" | "void" | "restore") {
    let extra: Record<string, unknown> = {};
    if (action === "rename") {
      const name = window.prompt("Name on this ticket", t.holder_name ?? "");
      if (name == null || !name.trim()) return;
      extra = { holder_name: name.trim() };
    }
    if (action === "void") {
      const reason = window.prompt(
        `Cancel ticket ${t.code}? It will be refused at the door.\n\nThis does NOT refund the money; refund in Shopify for that.\n\nReason (optional):`,
        "",
      );
      if (reason == null) return;
      extra = { reason };
    }
    if (action === "restore" && !window.confirm(`Make ticket ${t.code} valid again?`)) return;
    setBusy(true);
    setFlash(null);
    try {
      const d = await call({ action, ticket_id: t.id, ...extra });
      if (d.error) setFlash({ kind: "err", text: ERRORS[d.error] ?? d.error });
      else await refreshAfterChange();
    } catch {
      setFlash({ kind: "err", text: "Could not save. Check the connection." });
    }
    setBusy(false);
  }

  const attentionCount = (attention?.unsent.length ?? 0) + (attention?.errors.length ?? 0);
  const totals = useMemo(
    () => orders.reduce((a, o) => ({ orders: a.orders + 1, tickets: a.tickets + o.tickets - o.void }), { orders: 0, tickets: 0 }),
    [orders],
  );

  if (!ready) return null;

  if (!token) {
    return (
      <div className="mx-auto mt-16 max-w-sm rounded-2xl border border-[#222] bg-[#111] p-6">
        <h1 className="text-xl font-bold">Tickets</h1>
        <p className="mt-1 text-sm text-gray-400">Enter the door PIN to manage tickets.</p>
        <form
          className="mt-5 flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            login();
          }}
        >
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="PIN"
            className="rounded-lg border border-[#333] bg-[#181818] px-3 py-2 text-lg tracking-widest outline-none focus:border-gray-400"
          />
          <button type="submit" className="rounded-lg bg-white px-3 py-2 font-semibold text-black hover:bg-gray-200">
            Log in
          </button>
          {loginError && <p className="text-sm text-red-400">{loginError}</p>}
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Tickets</h1>
          <p className="text-sm text-gray-400">Find an order, resend tickets, fix names, cancel or restore tickets.</p>
        </div>
        <button onClick={logout} className="text-sm text-gray-400 hover:text-white">
          Log out
        </button>
      </div>

      {attentionCount > 0 && (
        <div className="mt-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <button className="flex w-full items-center justify-between text-left" onClick={() => setShowAttention((v) => !v)}>
            <span className="font-semibold text-amber-200">
              Needs attention: {attention!.unsent.length} order{attention!.unsent.length === 1 ? "" : "s"} without a ticket email
              {attention!.errors.length ? `, ${attention!.errors.length} failed webhook${attention!.errors.length === 1 ? "" : "s"}` : ""}
            </span>
            <span className="text-amber-200">{showAttention ? "Hide" : "Show"}</span>
          </button>
          {showAttention && (
            <div className="mt-3 space-y-2 text-sm">
              {attention!.unsent.map((o) => (
                <button
                  key={o.order_id}
                  onClick={() => setSelected(o.order_id)}
                  className="block w-full rounded-lg bg-black/30 px-3 py-2 text-left hover:bg-black/50"
                >
                  <b>{o.order_name}</b> · {o.customer_name ?? "–"} · {o.email} · {o.cities} · placed {fmtDateTime(o.created_at)}
                </button>
              ))}
              {attention!.errors.map((e, i) => (
                <div key={i} className="rounded-lg bg-black/30 px-3 py-2">
                  <div>
                    <b>{e.topic}</b> {e.order_id ? `· order id ${e.order_id}` : ""} · {fmtDateTime(e.received_at)}
                    {e.order_id && (
                      <button className="ml-2 underline" onClick={() => setSelected(e.order_id)}>
                        open
                      </button>
                    )}
                  </div>
                  {e.error && <div className="mt-1 truncate text-xs text-gray-400">{e.error}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-5 flex flex-col gap-3 md:flex-row">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, email, order number or ticket code"
          className="flex-1 rounded-lg border border-[#333] bg-[#181818] px-3 py-2 outline-none focus:border-gray-400"
        />
        <select
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
          className="rounded-lg border border-[#333] bg-[#181818] px-3 py-2 outline-none"
        >
          <option value="">All shows</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {fmtShowDate(e.date)} · {e.city}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* order list */}
        <div className="rounded-xl border border-[#222] bg-[#111]">
          <div className="border-b border-[#222] px-4 py-2 text-xs text-gray-400">
            {loading ? "Searching…" : `${totals.orders} order${totals.orders === 1 ? "" : "s"} · ${totals.tickets} active ticket${totals.tickets === 1 ? "" : "s"}${orders.length >= 60 ? " (showing latest 60)" : ""}`}
          </div>
          {orders.length === 0 && !loading && <p className="p-4 text-sm text-gray-400">No orders found.</p>}
          <ul className="divide-y divide-[#1d1d1d]">
            {orders.map((o) => (
              <li key={o.order_id}>
                <button
                  onClick={() => setSelected(o.order_id)}
                  className={`w-full px-4 py-3 text-left hover:bg-[#181818] ${selected === o.order_id ? "bg-[#1a1a1a]" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {o.order_name} · {o.customer_name ?? "–"}
                    </span>
                    <span className="shrink-0 text-xs text-gray-400">{fmtDateTime(o.created_at)}</span>
                  </div>
                  <div className="mt-0.5 truncate text-sm text-gray-400">
                    {o.email} · {o.cities}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2 text-xs">
                    <span className="text-gray-300">
                      {o.tickets} ticket{o.tickets === 1 ? "" : "s"}
                    </span>
                    {o.used > 0 && <span className="text-sky-300">{o.used} checked in</span>}
                    {o.void > 0 && <span className="text-red-300">{o.void} cancelled</span>}
                    {!o.ticket_email_sent_at && <span className="text-amber-300">email not sent</span>}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* detail */}
        <div className="rounded-xl border border-[#222] bg-[#111] p-4">
          {!selected && <p className="text-sm text-gray-400">Pick an order to see its tickets.</p>}
          {selected && !detail && <p className="text-sm text-gray-400">Loading…</p>}
          {detail && (
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold">
                    {detail.order.order_name} · {detail.order.customer_name ?? "–"}
                  </h2>
                  <p className="text-sm text-gray-400">
                    {detail.order.email} · {eur(detail.order.total)} · placed {fmtDateTime(detail.order.created_at)}
                  </p>
                  <p className="mt-1 text-xs text-gray-500">
                    Ticket email: {detail.order.ticket_email_sent_at ? `sent ${fmtDateTime(detail.order.ticket_email_sent_at)}` : "not sent"} ·
                    Fulfilled: {detail.order.fulfilled_at ? fmtDateTime(detail.order.fulfilled_at) : "no"}
                  </p>
                </div>
                <a
                  href={SHOPIFY_ORDER_URL + detail.order.order_id}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-[#333] px-3 py-1.5 text-sm hover:bg-[#181818]"
                >
                  Open in Shopify
                </a>
              </div>

              {flash && (
                <div
                  className={`mt-3 rounded-lg px-3 py-2 text-sm ${flash.kind === "ok" ? "bg-emerald-500/15 text-emerald-200" : "bg-red-500/15 text-red-200"}`}
                >
                  {flash.text}
                </div>
              )}

              {/* resend */}
              <div className="mt-4 rounded-lg border border-[#262626] bg-[#151515] p-3">
                <div className="text-sm font-semibold">Resend tickets</div>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="email"
                    value={resendTo}
                    onChange={(e) => setResendTo(e.target.value)}
                    className="flex-1 rounded-lg border border-[#333] bg-[#181818] px-3 py-2 text-sm outline-none focus:border-gray-400"
                  />
                  <button
                    disabled={busy}
                    onClick={resend}
                    className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-black hover:bg-gray-200 disabled:opacity-50"
                  >
                    {busy ? "Sending…" : "Resend"}
                  </button>
                </div>
                {resendTo.trim().toLowerCase() !== detail.order.email.toLowerCase() && (
                  <label className="mt-2 flex items-center gap-2 text-sm text-gray-300">
                    <input type="checkbox" checked={saveEmail} onChange={(e) => setSaveEmail(e.target.checked)} />
                    Also save this as their email
                  </label>
                )}
                <p className="mt-2 text-xs text-gray-500">Sends the same QR codes again (valid and checked-in tickets). Old emails keep working.</p>
              </div>

              {/* tickets */}
              <div className="mt-4 space-y-2">
                {detail.tickets.map((t) => (
                  <div key={t.id} className="rounded-lg border border-[#262626] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-mono text-sm font-semibold">{t.code}</div>
                      <StatusBadge status={t.status} />
                    </div>
                    <div className="mt-1 text-sm text-gray-300">
                      {t.tier} · {eur(t.price)} · {t.city}, {fmtShowDate(t.date)}
                    </div>
                    <div className="mt-0.5 text-sm text-gray-400">Name: {t.holder_name ?? "–"}</div>
                    {t.used_at && <div className="mt-0.5 text-xs text-sky-300">Checked in {fmtDateTime(t.used_at)}{t.used_by ? ` (${t.used_by})` : ""}</div>}
                    {t.status === "void" && (
                      <div className="mt-0.5 text-xs text-red-300">
                        Cancelled {fmtDateTime(t.voided_at)}
                        {t.void_reason ? `: ${t.void_reason}` : ""}
                      </div>
                    )}
                    <div className="mt-2 flex flex-wrap gap-2 text-xs">
                      <button disabled={busy} onClick={() => ticketAction(t, "rename")} className="rounded-md border border-[#333] px-2 py-1 hover:bg-[#181818]">
                        Edit name
                      </button>
                      {t.status !== "void" ? (
                        <button disabled={busy} onClick={() => ticketAction(t, "void")} className="rounded-md border border-red-500/40 px-2 py-1 text-red-300 hover:bg-red-500/10">
                          Cancel ticket
                        </button>
                      ) : (
                        <button disabled={busy} onClick={() => ticketAction(t, "restore")} className="rounded-md border border-emerald-500/40 px-2 py-1 text-emerald-300 hover:bg-emerald-500/10">
                          Restore
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* activity */}
              {(detail.scans.length > 0 || detail.history.length > 0) && (
                <div className="mt-4">
                  <div className="text-sm font-semibold">Activity</div>
                  <ul className="mt-2 space-y-1 text-xs text-gray-400">
                    {[
                      ...detail.scans.map((s) => ({ at: s.scanned_at, text: `Scan ${s.code}: ${s.result}${s.device ? ` (${s.device})` : ""}` })),
                      ...detail.history.map((h) => ({ at: h.received_at, text: `${h.topic}: ${h.status ?? ""}` })),
                    ]
                      .sort((a, b) => (a.at < b.at ? 1 : -1))
                      .map((r, i) => (
                        <li key={i}>
                          <span className="text-gray-500">{fmtDateTime(r.at)}</span> · {r.text}
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
