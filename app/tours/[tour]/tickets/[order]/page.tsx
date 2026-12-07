import Link from "next/link";
import { notFound } from "next/navigation";
import { renameTicket, resendTickets, restoreTicket, voidTicket } from "@/app/actions/tickets";
import { Section, Table } from "@/components/mc/ui";
import { dateTime, eur2, showDate } from "@/lib/format";
import { getTicketOrder, getTour } from "@/lib/tours";

export const dynamic = "force-dynamic";

const field = "rounded-md border border-[#333] bg-[#0b0b0b] px-2 py-1.5 text-sm outline-none focus:border-white/40";
const button = "rounded-md border border-[#333] px-3 py-1.5 text-sm text-zinc-200 hover:text-white";

const STATUS: Record<string, string> = {
  valid: "text-emerald-300",
  used: "text-sky-300",
  void: "text-red-300",
};

export default async function TicketOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ tour: string; order: string }>;
  searchParams: Promise<{ msg?: string }>;
}) {
  const { tour: slug, order: orderId } = await params;
  const { msg } = await searchParams;
  const tour = await getTour(slug);
  if (!tour) notFound();
  const data = await getTicketOrder(orderId);
  if (!data) notFound();
  const { order, tickets, log } = data;
  const back = `/tours/${tour.slug}/tickets/${order.orderId}`;
  const sendable = tickets.filter((t) => t.status !== "void").length;

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <Link href={`/tours/${tour.slug}/tickets`} className="text-xs text-zinc-500 hover:text-white">
          ← All orders
        </Link>
        <h2 className="text-xl font-semibold">
          {order.name ?? order.email} <span className="font-normal text-zinc-400">· {order.ref}</span>
        </h2>
        <p className="text-sm text-zinc-400">
          {order.email} · paid {eur2(order.total)} on {dateTime(order.at)} ·{" "}
          {order.emailedAt ? `tickets emailed ${dateTime(order.emailedAt)}` : <span className="text-amber-300">tickets not emailed yet</span>}
          {order.fulfilledAt ? " · marked fulfilled in Shopify" : ""}
        </p>
      </div>

      {msg && (
        <div className={`rounded-xl border px-4 py-3 text-sm ${msg.startsWith("⚠") ? "border-amber-500/30 bg-amber-500/10 text-amber-200" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"}`}>
          {msg}
        </div>
      )}

      <Section title="Resend tickets">
        <form action={resendTickets} className="flex flex-wrap items-end gap-3 rounded-xl border border-[#222] bg-[#111] p-4">
          <input type="hidden" name="orderId" value={order.orderId} />
          <input type="hidden" name="back" value={back} />
          <label className="space-y-1">
            <div className="text-xs text-zinc-500">Send to</div>
            <input name="to" type="email" defaultValue={order.email} className={`${field} w-72`} />
          </label>
          <label className="flex items-center gap-2 pb-2 text-xs text-zinc-400">
            <input type="checkbox" name="save" /> Also save this as the order&apos;s email
          </label>
          <button className={button} disabled={sendable === 0}>
            Resend {sendable} ticket{sendable === 1 ? "" : "s"}
          </button>
          <p className="w-full text-xs text-zinc-500">Sends the same email with QR codes and PDF from tickets@mattnash.com. Voided tickets are left out.</p>
        </form>
      </Section>

      <Section title={`Tickets · ${tickets.length}`}>
        <div className="space-y-3">
          {tickets.map((t) => (
            <div key={t.id} className="rounded-xl border border-[#222] bg-[#111] p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="font-mono">{t.code}</div>
                  <div className="text-xs text-zinc-500">
                    {t.city} · {showDate(t.date)} · {t.tier ?? "—"} · {eur2(t.price)}
                  </div>
                </div>
                <div className={`text-sm font-medium ${STATUS[t.status] ?? ""}`}>
                  {t.status === "used" ? `checked in ${dateTime(t.usedAt)}` : t.status === "void" ? `void${t.voidReason ? ` · ${t.voidReason}` : ""}` : "valid"}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <form action={renameTicket} className="flex items-end gap-2">
                  <input type="hidden" name="ticketId" value={t.id} />
                  <input type="hidden" name="back" value={back} />
                  <label className="space-y-1">
                    <div className="text-xs text-zinc-500">Name on ticket</div>
                    <input name="name" defaultValue={t.holderName ?? ""} className={`${field} w-56`} />
                  </label>
                  <button className={button}>Save name</button>
                </form>
                {t.status === "void" ? (
                  <form action={restoreTicket}>
                    <input type="hidden" name="ticketId" value={t.id} />
                    <input type="hidden" name="back" value={back} />
                    <button className={button}>Restore ticket</button>
                  </form>
                ) : (
                  <details className="group">
                    <summary className="cursor-pointer list-none rounded-md border border-red-500/30 px-3 py-1.5 text-sm text-red-300 hover:bg-red-500/10">
                      Void…
                    </summary>
                    <form action={voidTicket} className="mt-2 flex items-end gap-2">
                      <input type="hidden" name="ticketId" value={t.id} />
                      <input type="hidden" name="back" value={back} />
                      <input name="reason" placeholder="Reason (optional)" className={`${field} w-56`} />
                      <button className="rounded-md bg-red-500/80 px-3 py-1.5 text-sm text-white hover:bg-red-500">Void this ticket</button>
                    </form>
                  </details>
                )}
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-zinc-500">Voiding doesn&apos;t refund the money — refund in Shopify and the ticket is voided automatically.</p>
      </Section>

      <Section title="Log">
        <Table head={["When", "What", "Detail"]} empty={log.length ? undefined : "Nothing logged yet."}>
          {log.map((l, i) => (
            <tr key={i}>
              <td className="whitespace-nowrap">{dateTime(l.at)}</td>
              <td>{l.what}</td>
              <td className="max-w-md truncate text-xs text-zinc-400" title={l.detail ?? ""}>{l.detail}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </div>
  );
}
