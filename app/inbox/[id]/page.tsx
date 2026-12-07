import Link from "next/link";
import { notFound } from "next/navigation";
import { markDoneAction, redraftAction, saveDraftAction, sendReplyAction } from "@/app/actions/inbox";
import { dateTime, eur2 } from "@/lib/format";
import { getInboxMessage, inboxConfig, senderContext } from "@/lib/inbox";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const btn = "rounded-md border border-[#333] px-3 py-1.5 text-sm text-zinc-200 hover:text-white";

export default async function InboxMessagePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { id } = await params;
  const { msg } = await searchParams;
  const row = await getInboxMessage(id);
  if (!row) notFound();
  const m = row.payload;
  const ctx = await senderContext(m.fromEmail);
  const { aiKey } = inboxConfig();

  return (
    <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <div className="space-y-1">
          <Link href="/inbox" className="text-xs text-zinc-500 hover:text-white">← Inbox</Link>
          <h1 className="text-xl font-semibold">{m.subject}</h1>
          <p className="text-sm text-zinc-400">
            {m.fromName ? `${m.fromName} · ` : ""}{m.fromEmail} · {dateTime(m.date)}
          </p>
        </div>

        {msg && (
          <div className={`rounded-xl border px-4 py-3 text-sm ${msg.startsWith("⚠") ? "border-amber-500/30 bg-amber-500/10 text-amber-200" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"}`}>
            {msg}
          </div>
        )}

        <div className="whitespace-pre-wrap rounded-xl border border-[#222] bg-[#111] p-4 text-sm leading-relaxed text-zinc-200">{m.text || "(no text)"}</div>

        {m.status === "replied" ? (
          <div className="space-y-2">
            <div className="text-xs uppercase tracking-[0.12em] text-zinc-500">Your reply · {dateTime(m.repliedAt ?? null)}</div>
            <div className="whitespace-pre-wrap rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-sm text-zinc-200">{m.reply}</div>
          </div>
        ) : (
          <form className="space-y-3">
            <input type="hidden" name="id" value={id} />
            <div className="text-xs uppercase tracking-[0.12em] text-zinc-500">
              Reply to {m.fromEmail}
              {m.draftedAt ? ` · drafted ${dateTime(m.draftedAt)} — check it before sending` : ""}
            </div>
            <textarea
              name="text"
              defaultValue={m.draft ?? ""}
              rows={10}
              placeholder={aiKey ? "No draft yet — press Draft reply, or write your own." : "Write your reply…"}
              className="w-full rounded-xl border border-[#333] bg-[#0b0b0b] p-3 text-sm leading-relaxed outline-none focus:border-white/40"
            />
            <div className="flex flex-wrap gap-2">
              <button formAction={sendReplyAction} className="rounded-md bg-white px-4 py-1.5 text-sm font-medium text-black hover:bg-zinc-200">
                Send reply
              </button>
              <button formAction={saveDraftAction} className={btn}>Save draft</button>
              {aiKey && <button formAction={redraftAction} className={btn}>{m.draft ? "Redraft" : "Draft reply"}</button>}
              {m.status !== "done" && <button formAction={markDoneAction} className={btn}>Done, no reply</button>}
            </div>
            <p className="text-xs text-zinc-500">Sends from {inboxConfig().user} as a reply in the same thread. Nothing is sent until you press Send reply.</p>
          </form>
        )}
        {m.status === "done" && (
          <form action={markDoneAction}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="reopen" value="1" />
            <button className={btn}>Move back to open</button>
          </form>
        )}
      </div>

      <aside className="space-y-4 text-sm">
        <div className="rounded-xl border border-[#222] bg-[#111] p-4">
          <div className="text-xs uppercase tracking-[0.12em] text-zinc-500">Who is this</div>
          {ctx.fan ? (
            <div className="mt-2 space-y-1">
              <Link href={`/fans/${ctx.fan.id}`} className="font-medium hover:underline">{ctx.fan.name ?? m.fromEmail}</Link>
              <div className="text-xs text-zinc-400">{[ctx.fan.city, ctx.fan.country].filter(Boolean).join(", ")} · engagement {Math.round(ctx.fan.score)}</div>
              <ul className="mt-2 space-y-1 text-xs text-zinc-400">
                {ctx.activity.slice(0, 8).map((a, i) => (
                  <li key={i}>{dateTime(a.at)} · {a.type.replace("_", " ")}{a.detail ? ` · ${a.detail}` : ""}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-2 text-xs text-zinc-500">Not in the fan list.</p>
          )}
        </div>

        {ctx.tickets.length > 0 && (
          <div className="rounded-xl border border-[#222] bg-[#111] p-4">
            <div className="text-xs uppercase tracking-[0.12em] text-zinc-500">Ticket orders</div>
            <ul className="mt-2 space-y-1 text-xs">
              {ctx.tickets.map((t) => (
                <li key={t.orderId}>
                  <Link href={`/tours/rebirth-part-2/tickets/${t.orderId}`} className="hover:underline">{t.ref}</Link> · {t.count}× {t.city} ·{" "}
                  {t.emailedAt ? "emailed" : <span className="text-amber-300">not emailed</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {ctx.merch.length > 0 && (
          <div className="rounded-xl border border-[#222] bg-[#111] p-4">
            <div className="text-xs uppercase tracking-[0.12em] text-zinc-500">Merch orders</div>
            <ul className="mt-2 space-y-2 text-xs">
              {ctx.merch.map((o) => (
                <li key={o.id}>
                  <a href={`https://admin.shopify.com/store/ypfvvv-es/orders/${o.id}`} target="_blank" rel="noreferrer" className="hover:underline">{o.name} ↗</a> · {dateTime(o.at)} · {eur2(o.total)}
                  <div className="text-zinc-500">{o.items}</div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
