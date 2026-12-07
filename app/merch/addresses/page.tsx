import Link from "next/link";
import { Section } from "@/components/mc/ui";
import { dateTime } from "@/lib/format";
import { addressProblems } from "@/lib/merch";

export const dynamic = "force-dynamic";

const SHOPIFY_ORDER = (id: string) => `https://admin.shopify.com/store/ypfvvv-es/orders/${id}`;

export default async function AddressCheckPage() {
  const orders = await addressProblems(14);

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="space-y-1">
        <Link href="/merch" className="text-xs text-zinc-500 hover:text-white">← Merch</Link>
        <h1 className="text-2xl font-bold">Address check</h1>
        <p className="text-sm text-zinc-400">
          Merch orders from the last 14 days whose shipping address looks wrong — fix them in Shopify before the PostNL labels are made.
        </p>
      </div>

      <Section title={`${orders.length} order${orders.length === 1 ? "" : "s"} to check`}>
        {orders.length === 0 ? (
          <p className="rounded-xl border border-[#222] bg-[#111] px-4 py-6 text-center text-sm text-zinc-500">Every recent address passes the checks.</p>
        ) : (
          <div className="space-y-3">
            {orders.map((o) => {
              const a: Record<string, string | null> = o.address ?? {};
              return (
                <div key={o.id} className="rounded-xl border border-[#222] bg-[#111] p-4 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <a href={SHOPIFY_ORDER(o.id)} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                        {o.name} ↗
                      </a>
                      <span className="ml-2 text-xs text-zinc-500">{dateTime(o.at)} · {o.email}</span>
                      <div className="mt-2 whitespace-pre-line text-zinc-300">
                        {[a.name, a.address1, a.address2, `${a.zip ?? ""} ${a.city ?? ""}`.trim(), a.country_code].filter(Boolean).join("\n")}
                      </div>
                      <div className="mt-1 text-xs text-zinc-500">{o.items}</div>
                    </div>
                    <ul className="space-y-1 text-amber-200">
                      {o.problems.map((p) => (
                        <li key={p}>⚠ {p}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Section>
      <p className="text-xs text-zinc-500">
        Next step (once you approve the email wording): customers with a flagged address get an email with a link to correct it, reminders after 48 and 96 hours, and you approve each change before Shopify is updated.
      </p>
    </div>
  );
}
