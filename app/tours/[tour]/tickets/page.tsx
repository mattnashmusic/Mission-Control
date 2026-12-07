import Link from "next/link";
import { notFound } from "next/navigation";
import { Section, Table } from "@/components/mc/ui";
import { dateTime, eur2, n } from "@/lib/format";
import { getTicketAttention, getTour, getTourOrders } from "@/lib/tours";

export const dynamic = "force-dynamic";

export default async function TourTickets({
  params,
  searchParams,
}: {
  params: Promise<{ tour: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { tour: slug } = await params;
  const { q = "" } = await searchParams;
  const tour = await getTour(slug);
  if (!tour) notFound();

  if (tour.status === "finished") {
    return (
      <p className="text-sm text-zinc-500">
        This tour sold through Eventbrite. Every buyer is kept on each show&apos;s page — open a show from{" "}
        <Link href={`/tours/${tour.slug}`} className="underline">Overview</Link>.
      </p>
    );
  }

  const [orders, attention] = await Promise.all([getTourOrders(tour, q), getTicketAttention()]);
  const base = `/tours/${tour.slug}/tickets`;

  return (
    <div className="space-y-6">
      <form className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search name, email, order number or ticket code"
          className="w-full max-w-md rounded-lg border border-[#333] bg-[#111] px-3 py-2 text-sm outline-none focus:border-white/40"
        />
        <button className="rounded-lg border border-[#333] px-3 py-2 text-sm text-zinc-300 hover:text-white">Search</button>
      </form>

      {(attention.unsent.length > 0 || attention.errors.length > 0) && (
        <Section title="Needs attention">
          <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
            {attention.unsent.map((o) => (
              <div key={o.orderId}>
                <Link href={`${base}/${o.orderId}`} className="underline">{o.ref}</Link> · {o.email} · paid {dateTime(o.at)} but tickets not emailed — open it and press Resend.
              </div>
            ))}
            {attention.errors.map((e, i) => (
              <div key={i} className="text-xs">
                {dateTime(e.at)} · {e.topic} failed
                {e.orderId && (
                  <> for order <Link href={`${base}/${e.orderId}`} className="underline">{e.orderId}</Link></>
                )}
                {e.error ? ` · ${e.error}` : ""}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title={`Orders on mattnash.com · ${n(orders.length)}${orders.length === 200 ? "+" : ""}`}>
        <Table
          head={["Customer", "Order", "Show", "Tickets", "Paid", "Bought", "Tickets emailed", "Checked in"]}
          empty={orders.length ? undefined : q ? "No orders match that search." : "No ticket orders yet."}
        >
          {orders.map((o) => (
            <tr key={o.orderId}>
              <td>
                <Link href={`${base}/${o.orderId}`} className="hover:underline">{o.name ?? "—"}</Link>
                <div className="text-xs text-zinc-500">{o.email}</div>
              </td>
              <td className="text-zinc-400">{o.ref}</td>
              <td>{o.city}</td>
              <td>
                {n(o.tickets)}
                {o.voided > 0 && <span className="text-xs text-red-300"> +{o.voided} void</span>}
              </td>
              <td>{eur2(o.amount)}</td>
              <td>{dateTime(o.at)}</td>
              <td>{o.emailedAt ? dateTime(o.emailedAt) : <span className="text-amber-300">not yet</span>}</td>
              <td>{n(o.checkedIn)}</td>
            </tr>
          ))}
        </Table>
      </Section>
      <p className="text-xs text-zinc-500">Click a customer to resend tickets, change the email or name, void or restore tickets, and see the full log.</p>
    </div>
  );
}
