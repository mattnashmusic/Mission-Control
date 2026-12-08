import Link from "next/link";
import { inboxConfig, listInbox } from "@/lib/inbox";
import { dateTime } from "@/lib/format";
import InboxRefresh from "./InboxRefresh";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const VIEWS = [
  { key: "open", label: "To answer" },
  { key: "replied", label: "Replied" },
  { key: "done", label: "Done" },
  { key: "auto", label: "Automated" },
] as const;

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view: requested } = await searchParams;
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

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Inbox</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {config.user} · last 3 weeks · replies are drafted for you{config.aiKey ? "" : " once ANTHROPIC_API_KEY is added"} and only sent when you press Send.
          </p>
        </div>
        <InboxRefresh />
      </header>

      <nav className="flex gap-2">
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
        {rows.length === 0 && <div className="px-4 py-8 text-center text-sm text-zinc-500">Nothing here.</div>}
        {rows.map((r) => (
          <Link key={r.id} href={`/inbox/${r.id}`} className="block px-4 py-3 hover:bg-white/[0.03]">
            <div className="flex items-baseline justify-between gap-3">
              <div className="truncate text-sm font-medium">
                {r.payload.fromName ?? r.payload.fromEmail}
                {r.payload.language && !/^english$/i.test(r.payload.language) ? (
                  <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-300">{r.payload.language}</span>
                ) : null}
                {r.payload.status === "drafted" && r.payload.draft ? <span className="ml-2 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">draft ready</span> : null}
                {r.payload.status === "new" && config.aiKey ? <span className="ml-2 rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-500">drafting…</span> : null}
              </div>
              <div className="shrink-0 text-xs text-zinc-500">{dateTime(r.payload.date)}</div>
            </div>
            <div className="truncate text-sm text-zinc-300">{r.payload.subject}</div>
            <div className="truncate text-xs text-zinc-500">{(r.payload.translation ?? r.payload.text).slice(0, 160)}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
