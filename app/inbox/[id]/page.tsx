import Link from "next/link";
import { notFound } from "next/navigation";
import { dismissSenderAction, markDoneAction, redraftAction, replacementAction, saveDraftAction, sendReplyAction } from "@/app/actions/inbox";
import SubmitButton from "../SubmitButton";
import { dateTime, eur2 } from "@/lib/format";
import { describeShipping, getInboxMessage, inboxConfig, openFromSender, senderContext } from "@/lib/inbox";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const btn = "rounded-md border border-[#333] px-3 py-1.5 text-sm text-zinc-200 hover:text-white";

export default async function InboxMessagePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { id } = await params;
  const { msg } = await searchParams;
  const row = await getInboxMessage(id);
  if (!row) notFound();
  const m = row.payload;
  const [ctx, open] = await Promise.all([senderContext(m.fromEmail), openFromSender(m.fromEmail)]);
  const others = open.filter((r) => r.id !== id);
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

        {m.translation && (
          <div className="space-y-1">
            <div className="text-xs uppercase tracking-[0.12em] text-sky-300">English translation{m.language ? ` · from ${m.language}` : ""}</div>
            <div className="whitespace-pre-wrap rounded-xl border border-sky-500/20 bg-sky-500/5 p-4 text-sm leading-relaxed text-zinc-100">{m.translation}</div>
          </div>
        )}
        <div className="space-y-1">
          {m.translation && <div className="text-xs uppercase tracking-[0.12em] text-zinc-500">Original</div>}
          <div className="whitespace-pre-wrap rounded-xl border border-[#222] bg-[#111] p-4 text-sm leading-relaxed text-zinc-200">{m.text || "(no text)"}</div>
        </div>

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
              {m.draftedAt ? ` · drafted ${dateTime(m.draftedAt)} — check it before sending` : aiKey && m.status === "new" ? " · a draft is being written in the background, refresh in a moment" : ""}
              {m.draftError ? <span className="text-amber-300"> · drafting failed: {m.draftError}</span> : null}
            </div>
            <textarea
              name="text"
              defaultValue={m.draft ?? ""}
              rows={10}
              placeholder={aiKey ? "No draft yet — press Draft reply, or write your own." : "Write your reply…"}
              className="w-full rounded-xl border border-[#333] bg-[#0b0b0b] p-3 text-sm leading-relaxed outline-none focus:border-white/40"
            />
            <div className="flex flex-wrap gap-2">
              <SubmitButton action={sendReplyAction} busy="Sending…" className="rounded-md bg-white px-4 py-1.5 text-sm font-medium text-black hover:bg-zinc-200">
                Send reply
              </SubmitButton>
              <SubmitButton action={saveDraftAction} busy="Saving…" className={btn}>Save draft</SubmitButton>
              {aiKey && (
                <SubmitButton action={redraftAction} busy="Reading the conversation and drafting…" className={btn}>
                  {m.draft ? "Redraft" : "Draft reply"}
                </SubmitButton>
              )}
              {m.status !== "done" && <SubmitButton action={markDoneAction} busy="…" className={btn}>Done, no reply</SubmitButton>}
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
        {others.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
            <div className="text-xs uppercase tracking-[0.12em] text-amber-300">
              {others.length} more open email{others.length === 1 ? "" : "s"} from this person
            </div>
            <ul className="mt-2 space-y-1 text-xs">
              {others.map((o) => (
                <li key={o.id}>
                  <Link href={`/inbox/${o.id}`} className="hover:underline">{o.payload.subject}</Link>
                  <span className="text-zinc-500"> · {dateTime(o.payload.date)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-zinc-500">Sending a reply here marks these as replied too.</p>
            <form action={dismissSenderAction} className="mt-2">
              <input type="hidden" name="email" value={m.fromEmail} />
              <input type="hidden" name="back" value="/inbox" />
              <button className="rounded-md border border-[#333] px-2 py-1 text-xs text-zinc-300 hover:text-white">
                Mark all {open.length} from {m.fromName ?? m.fromEmail} done
              </button>
            </form>
          </div>
        )}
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
              {ctx.merch.map((o) => {
                const track = o.live?.shipments[0]?.tracking[0];
                const shipped = Boolean(o.live?.shipments.length);
                return (
                  <li key={o.id} className="space-y-1">
                    <div>
                      <a href={`https://admin.shopify.com/store/ypfvvv-es/orders/${o.id}`} target="_blank" rel="noreferrer" className="hover:underline">{o.name} ↗</a> · {dateTime(o.at)} · {eur2(o.total)}
                    </div>
                    <div className="text-zinc-500">{o.items}</div>
                    <div className={shipped ? "text-zinc-300" : "text-amber-300"}>
                      {describeShipping(o)}
                      {track?.url && (
                        <>
                          {" · "}
                          <a href={track.url} target="_blank" rel="noreferrer" className="underline">track ↗</a>
                        </>
                      )}
                    </div>
                    {o.replacements.map((r) => (
                      <div key={r.id ?? r.name} className="text-emerald-300">
                        Replacement{" "}
                        {r.id ? (
                          <a href={`https://admin.shopify.com/store/ypfvvv-es/orders/${r.id}`} target="_blank" rel="noreferrer" className="underline">{r.name} ↗</a>
                        ) : r.name}{" "}
                        created{r.items ? ` · ${r.items}` : ""}
                      </div>
                    ))}
                    {shipped && o.lineItems.length > 0 && (
                      <details>
                        <summary className="cursor-pointer text-zinc-400 hover:text-white">
                          {o.replacements.length ? "Send another replacement…" : "Send a replacement…"}
                        </summary>
                        <form className="mt-2 space-y-2">
                          <input type="hidden" name="id" value={id} />
                          <input type="hidden" name="orderId" value={o.id} />
                          <div className="space-y-1">
                            {o.lineItems.map((li) => (
                              <label key={li.id} className="flex items-center gap-2 text-zinc-200">
                                <input type="checkbox" name="item" value={li.id} className="accent-white" />
                                <span className="flex-1">{li.title}</span>
                                {li.quantity > 1 ? (
                                  <select name={`qty_${li.id}`} defaultValue={li.quantity} className="rounded border border-[#333] bg-[#0b0b0b] px-1 text-xs">
                                    {Array.from({ length: li.quantity }, (_, n) => n + 1).map((n) => (
                                      <option key={n} value={n}>{n}×</option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="text-zinc-500">1×</span>
                                )}
                              </label>
                            ))}
                          </div>
                          <input name="reason" placeholder="Reason (e.g. lost in the post, damaged CD)" className="w-full rounded-md border border-[#333] bg-[#0b0b0b] px-2 py-1 text-xs outline-none focus:border-white/40" />
                          <SubmitButton action={replacementAction} busy="Creating…" className="rounded-md border border-[#333] px-2 py-1 text-xs text-zinc-200 hover:text-white">
                            Create free replacement order
                          </SubmitButton>
                          <p className="text-[11px] text-zinc-500">Only the ticked items, same address, at €0, tagged “replacement”, no receipt emailed. It shows up in the fulfilment app’s queue like any new order.</p>
                        </form>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
