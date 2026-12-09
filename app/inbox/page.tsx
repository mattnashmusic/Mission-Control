import Link from "next/link";
import { dismissSenderAction } from "@/app/actions/inbox";
import { inboxConfig, listInbox } from "@/lib/inbox";
import { dateTime } from "@/lib/format";
import InboxRefresh from "./InboxRefresh";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const VIEWS = [
  { key: "open", label: "To answer" },
  { key: "skip", label: "No reply needed" },
  { key: "replied", label: "Replied" },
  { key: "done", label: "Done" },
  { key: "auto", label: "Automated" },
] as const;

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ view?: string; msg?: string }> }) {
  const { view: requested, msg } = await searchParams;
  const view = VIEWS.find((v) => v.key === requested)?.key ?? "open";
  const config = inboxConfig();

  if (!config.password) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold">Inbox</h1>
        <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
          <p className="font-medium">One step before the inbox works</p>
          <p>In Vercel → mission-control → Settings → Environment Variables, add:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li><code>MAIL_PASSWORD</code> — the password for {config.user} (IONOS)</li>
            <li><code>ANTHROPIC_API_KEY</code> — so replies get drafted for you (optional; without it you write replies yourself)</li>
          </ul>
          <p>Then redeploy. Nothing is ever sent without you pressing Send.</p>
        </div>
      </div>
    );
  }

  const rows = await listInbox(view);
  // One row per person: their newest email, with a count of the others.
  const groups = new Map<string, typeof rows>();
  for (const r of rows) groups.set(r.payload.fromEmail, [...(groups.get(r.payload.fromEmail) ?? []), r]);
  const people = [...groups.values()];
  const here = view === "open" ? "/inbox" : `/inbox?view=${view}`;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Inbox</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {config.user} · last 3 weeks · drafts are in English and only sent when you press Send. Emails you answered from another device move to Replied.
          </p>
        </div>
        <InboxRefresh />
      </header>

      {msg && <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{msg}</div>}

      <nav className="flex flex-wrap gap-2">
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={v.key === "open" ? "/inbox" : `/inbox?view=${v.key}`}
            className={`rounded-lg border px-3 py-1.5 text-xs ${v.key === view ? "border-white/40 bg-[#1f1f22] text-white" : "border-[#333] text-zinc-400 hover:text-white"}`}
          >
            {v.label}
          </Link>
        ))}
      </nav>

      <div className="divide-y divide-[#222] overflow-hidden rounded-xl border border-[#222] bg-[#111]">
        {people.length === 0 && <div className="px-4 py-8 text-center text-sm text-zinc-500">Nothing here.</div>}
        {people.map((list) => {
          const r = list[0];
          const p = r.payload;
          return (
            <div key={p.fromEmail} className="flex items-start gap-3 px-4 py-3 hover:bg-white/[0.03]">
              <Link href={`/inbox/${r.id}`} className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <div className="truncate text-sm font-medium">
                    {p.fromName ?? p.fromEmail}
                    {list.length > 1 && <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300">{list.length} emails</span>}
                    {p.language && !/^english$/i.test(p.language) ? (
                      <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300">{p.language}</span>
                    ) : null}
                    {p.status === "drafted" && p.draft ? <span className="ml-2 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">draft ready</span> : null}
                    {p.status === "new" && config.aiKey ? <span className="ml-2 rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-500">drafting…</span> : null}
                  </div>
                  <div className="shrink-0 text-xs text-zinc-500">{dateTime(p.date)}</div>
                </div>
                <div className="truncate text-sm text-zinc-300">{p.subject}</div>
                <div className="truncate text-xs text-zinc-500">{(p.translation ?? p.text).slice(0, 160)}</div>
              </Link>
              {(view === "open" || view === "skip") && (
                <form action={dismissSenderAction} className="shrink-0 pt-0.5">
                  <input type="hidden" name="email" value={p.fromEmail} />
                  <input type="hidden" name="back" value={here} />
                  <button
                    title={list.length > 1 ? `Mark all ${list.length} as done` : "Mark as done"}
                    className="rounded-md border border-[#333] px-2 py-1 text-xs text-zinc-400 hover:border-white/40 hover:text-white"
                  >
                    Done
                  </button>
                </form>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
