import Link from "next/link";
import { notFound } from "next/navigation";
import { Section, Stat, Table } from "@/components/mc/ui";
import { getFan } from "@/lib/fans";
import { dateTime, eur2, n } from "@/lib/format";

export const dynamic = "force-dynamic";

const LABEL: Record<string, string> = {
  ticket_order: "Bought tickets",
  check_in: "Came to the show",
  merch_order: "Bought merch",
  registration: "Registered",
  vote: "Voted for a city",
  subscribed: "Joined the email list",
};

function detail(meta: Record<string, unknown> | null) {
  if (!meta) return "";
  const bits: string[] = [];
  if (meta.order) bits.push(`order ${meta.order}`);
  if (meta.tickets) bits.push(`${meta.tickets} ticket${meta.tickets === 1 ? "" : "s"}`);
  if (meta.event) bits.push(String(meta.event));
  if (meta.city && !meta.order && !meta.event) bits.push(String(meta.city));
  if (meta.source) bits.push(`via ${meta.source}`);
  return bits.join(" · ");
}

export default async function FanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getFan(id);
  if (!data) notFound();
  const { fan, activity } = data;
  const count = (type: string) => activity.filter((a) => a.type === type).length;
  const spent = activity.filter((a) => a.type === "ticket_order" || a.type === "merch_order").reduce((s, a) => s + (a.value ?? 0), 0);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="space-y-1">
        <Link href="/fans" className="text-xs text-zinc-500 hover:text-white">← Fans</Link>
        <h1 className="text-2xl font-bold">{fan.name ?? fan.email}</h1>
        <p className="text-sm text-zinc-400">
          {fan.email}
          {fan.city || fan.country ? ` · ${[fan.city, fan.country].filter(Boolean).join(", ")}` : ""} · fan since {dateTime(fan.firstSeenAt)}
        </p>
      </div>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Engagement" value={Math.round(fan.score)} />
        <Stat label="Shows attended" value={n(count("check_in"))} sub={`${n(count("ticket_order"))} ticket orders`} />
        <Stat label="Merch orders" value={n(count("merch_order"))} />
        <Stat label="Spent" value={eur2(spent)} sub="tickets + merch" />
      </section>

      <Section title="Everything they've done">
        <Table head={["When", "What", "Show / campaign", "Detail", "Amount"]}>
          {activity.map((a, i) => (
            <tr key={i}>
              <td className="whitespace-nowrap">{dateTime(a.occurredAt)}</td>
              <td>{LABEL[a.type] ?? a.type}</td>
              <td className="text-zinc-400">{a.show ?? a.campaign ?? "—"}</td>
              <td className="text-xs text-zinc-500">{detail(a.meta)}</td>
              <td>{a.value ? eur2(a.value) : ""}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </div>
  );
}
