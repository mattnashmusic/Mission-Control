import { randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { Imap } from "@/lib/mail/imap";
import { parseAddress, parseMail, stripQuoted } from "@/lib/mail/mime";
import { sendMail } from "@/lib/mail/smtp";
import { liveOrders, type LiveOrder, type ReplacementRecord } from "@/lib/shopify-admin";

// Inbox for m@mattnash.com (IONOS). Messages are copied into RawRecord
// (source "inbox-message"). Replies are drafted in English with the whole
// conversation and live Shopify status as context, and only ever sent when
// Matt presses Send in Mission Control.

const SOURCE = "inbox-message";
const IMAP_HOST = "imap.ionos.co.uk";
const SMTP_HOST = "smtp.ionos.co.uk";
const DRAFT_MODEL = "claude-sonnet-5-5";

export function inboxConfig() {
  return {
    user: process.env.MAIL_USER || "m@mattnash.com",
    password: process.env.MAIL_PASSWORD || "",
    aiKey: process.env.ANTHROPIC_API_KEY || "",
  };
}

export type InboxStatus = "new" | "drafted" | "replied" | "done" | "auto" | "skip";
export type InboxMessage = {
  uid: number;
  uidValidity: string;
  messageId: string | null;
  references: string | null;
  fromEmail: string;
  fromName: string | null;
  subject: string;
  date: string;
  text: string;
  status: InboxStatus;
  language?: string | null;
  translation?: string | null;
  draft?: string | null;
  draftedAt?: string | null;
  draftError?: string | null;
  reply?: string | null;
  repliedAt?: string | null;
};

type Row = { id: string; externalId: string; payload: InboxMessage };

const AUTOMATED = /(no-?reply|mailer-daemon|postmaster|notifications?[@.]|newsletter|bounce|info@mail\.|@shopify\.com|@mailerlite|@eventbrite|@facebookmail|@google\.com|@stripe\.com|@paypal\.|@zapier\.com|@resend\.com|@vercel\.com|@supabase\.)/i;

// Newsletters and promos carry a List-Unsubscribe header or a bulk/auto marker.
function isBulk(headers: Record<string, string>) {
  return Boolean(
    headers["list-unsubscribe"] ||
      headers["list-id"] ||
      /^(bulk|list|junk)$/i.test(headers["precedence"] ?? "") ||
      (headers["auto-submitted"] && !/^no$/i.test(headers["auto-submitted"]))
  );
}

async function openImap() {
  const { user, password } = inboxConfig();
  if (!password) throw new Error("MAIL_PASSWORD is not set in Vercel");
  const imap = new Imap();
  await imap.connect(IMAP_HOST, 993);
  await imap.login(user, password);
  return imap;
}

// ─── Sync: only copies new mail (fast). Drafting happens separately. ───

export async function syncInbox({ maxNew = 40 } = {}) {
  const { user } = inboxConfig();
  const imap = await openImap();
  let added = 0;
  let answeredElsewhere = 0;
  try {
    const { uidValidity } = await imap.select("INBOX");
    const uids = await imap.searchSince(new Date(Date.now() - 21 * 86400000));
    const known = new Set(
      (
        await prisma.rawRecord.findMany({
          where: { source: SOURCE, externalId: { in: uids.map((u) => `${uidValidity}:${u}`) } },
          select: { externalId: true },
        })
      ).map((r) => r.externalId)
    );
    const fresh = uids.filter((u) => !known.has(`${uidValidity}:${u}`)).slice(-maxNew);

    for (const uid of fresh) {
      const raw = await imap.fetchRaw(uid);
      if (!raw) continue;
      const mail = parseMail(raw);
      const from = parseAddress(mail.headers["reply-to"] || mail.headers["from"]);
      const date = mail.headers["date"] ? new Date(mail.headers["date"]) : new Date();
      const message: InboxMessage = {
        uid,
        uidValidity,
        messageId: mail.headers["message-id"] ?? null,
        references: mail.headers["references"] ?? null,
        fromEmail: from.email,
        fromName: from.name,
        subject: mail.headers["subject"] || "(no subject)",
        date: (Number.isNaN(date.getTime()) ? new Date() : date).toISOString(),
        text: stripQuoted(mail.text) || mail.text,
        status:
          AUTOMATED.test(`${from.email} ${mail.headers["from"] ?? ""}`) || isBulk(mail.headers) || from.email === user.toLowerCase() ? "auto" : "new",
      };
      await prisma.rawRecord.create({
        data: { id: randomUUID(), source: SOURCE, externalId: `${uidValidity}:${uid}`, payload: message as unknown as Prisma.InputJsonValue },
      });
      added += 1;
    }
    // Anything already answered from another device (Mail on phone/laptop) moves to Replied.
    answeredElsewhere = await markAnsweredElsewhere(imap);
  } finally {
    await imap.logout();
  }
  return { added, answeredElsewhere };
}

// For each sender with open messages: if the Sent folder has a mail to them dated
// after their latest open message, that conversation has been answered.
async function markAnsweredElsewhere(imap: Imap) {
  const open = await listInbox("open");
  if (open.length === 0) return 0;
  const sent = await imap.sentFolder();
  if (!sent) return 0;
  await imap.select(sent);

  const bySender = new Map<string, Row[]>();
  for (const row of open) bySender.set(row.payload.fromEmail, [...(bySender.get(row.payload.fromEmail) ?? []), row]);

  let marked = 0;
  for (const [email, rows] of bySender) {
    const oldest = rows.reduce((min, r) => (r.payload.date < min ? r.payload.date : min), rows[0].payload.date);
    const uids = await imap.searchAddress("TO", email, new Date(new Date(oldest).getTime() - 86400000));
    if (uids.length === 0) continue;
    const replies: Array<{ date: string; text: string }> = [];
    for (const uid of uids.slice(-5)) {
      const raw = await imap.fetchRaw(uid);
      if (!raw) continue;
      const mail = parseMail(raw);
      const date = new Date(mail.headers["date"] ?? 0);
      if (!Number.isNaN(date.getTime())) replies.push({ date: date.toISOString(), text: stripQuoted(mail.text) || mail.text });
    }
    for (const row of rows) {
      const reply = replies.filter((r) => r.date > row.payload.date).sort((a, b) => a.date.localeCompare(b.date))[0];
      if (!reply) continue;
      await save(row.id, { ...row.payload, status: "replied", reply: reply.text.slice(0, 5000), repliedAt: reply.date });
      marked += 1;
    }
  }
  return marked;
}

// Drafts replies for messages that don't have one yet (run in the background).
export async function draftPending(max = 6) {
  if (!inboxConfig().aiKey) return { drafted: 0 };
  const waiting = (await listInbox("open")).filter((r) => r.payload.status === "new" && !r.payload.draftError).slice(0, max);
  let drafted = 0;
  for (const row of waiting) {
    try {
      await draftReply(row.id);
      drafted += 1;
    } catch (error) {
      const current = await getInboxMessage(row.id);
      if (current) await save(row.id, { ...current.payload, draftError: error instanceof Error ? error.message : String(error) });
    }
  }
  return { drafted };
}

// ─── Reading ───

export async function listInbox(view: "open" | "replied" | "done" | "auto" | "skip" | "all" = "open") {
  const rows = await prisma.$queryRaw<Row[]>`
    select id, "externalId", payload from "RawRecord" where source = ${SOURCE}
    order by (payload->>'date') desc limit 300`;
  return rows.filter((r) => {
    const s = r.payload.status;
    if (view === "all") return true;
    if (view === "open") return s === "new" || s === "drafted";
    return s === view;
  });
}

export async function getInboxMessage(id: string) {
  const row = await prisma.rawRecord.findUnique({ where: { id } });
  if (!row || row.source !== SOURCE) return null;
  return { id: row.id, externalId: row.externalId, payload: row.payload as unknown as InboxMessage };
}

async function save(id: string, payload: InboxMessage) {
  await prisma.rawRecord.update({ where: { id }, data: { payload: payload as unknown as Prisma.InputJsonValue } });
}

export async function openFromSender(email: string) {
  return (await listInbox("open")).filter((r) => r.payload.fromEmail === email);
}

export async function setStatusForSender(email: string, status: InboxStatus) {
  const rows = await openFromSender(email);
  for (const row of rows) await save(row.id, { ...row.payload, status });
  return rows.length;
}

export async function setStatus(id: string, status: InboxStatus) {
  const row = await getInboxMessage(id);
  if (!row) throw new Error("Message not found");
  await save(id, { ...row.payload, status });
}

export async function saveDraft(id: string, draft: string) {
  const row = await getInboxMessage(id);
  if (!row) throw new Error("Message not found");
  await save(id, { ...row.payload, draft, status: row.payload.status === "new" ? "drafted" : row.payload.status });
}

// ─── The whole conversation with this person (their mail + Matt's replies) ───

export type ThreadMessage = { from: "them" | "matt"; date: string; subject: string; text: string };

export async function conversation(m: InboxMessage, limit = 8): Promise<ThreadMessage[]> {
  const since = new Date(Date.now() - 180 * 86400000);
  const out: ThreadMessage[] = [];
  const imap = await openImap();
  try {
    const grab = async (folder: string, field: "FROM" | "TO", who: "them" | "matt") => {
      await imap.select(folder);
      const uids = (await imap.searchAddress(field, m.fromEmail, since)).filter((u) => !(folder === "INBOX" && u === m.uid)).slice(-limit);
      for (const uid of uids) {
        const raw = await imap.fetchRaw(uid);
        if (!raw) continue;
        const mail = parseMail(raw);
        const date = new Date(mail.headers["date"] ?? Date.now());
        out.push({
          from: who,
          date: (Number.isNaN(date.getTime()) ? new Date() : date).toISOString(),
          subject: mail.headers["subject"] ?? "",
          text: (stripQuoted(mail.text) || mail.text).slice(0, 2500),
        });
      }
    };
    await grab("INBOX", "FROM", "them");
    const sent = await imap.sentFolder();
    if (sent) await grab(sent, "TO", "matt");
  } finally {
    await imap.logout();
  }
  // Replies sent from Mission Control are in Sent too; this covers any that weren't saved there.
  if (m.reply && !out.some((t) => t.from === "matt" && t.text.includes(m.reply!.slice(0, 40)))) {
    out.push({ from: "matt", date: m.repliedAt ?? m.date, subject: `Re: ${m.subject}`, text: m.reply });
  }
  return out.filter((t) => t.date <= new Date().toISOString()).sort((a, b) => a.date.localeCompare(b.date)).slice(-limit);
}

// What Mission Control knows about the sender, with live Shopify shipping status.
export async function senderContext(email: string) {
  const [fan] = await prisma.$queryRaw<Array<{ id: string; name: string | null; city: string | null; country: string | null; score: number }>>`
    select id, name, city, country, score from "Fan" where email = ${email.toLowerCase()}`;
  const activity = fan
    ? await prisma.$queryRaw<Array<{ type: string; at: Date; detail: string | null }>>`
        select a.type, a."occurredAt" as at,
               concat_ws(' · ', c.name, case when ts.id is not null then ts.city || ' ' || to_char(ts.date, 'DD Mon YYYY') end, a.meta->>'event', a.meta->>'order') as detail
        from "FanActivity" a left join "Campaign" c on c.id = a."campaignId" left join "TourShow" ts on ts.id = a."showId"
        where a."fanId" = ${fan.id} order by a."occurredAt" desc limit 15`
    : [];
  const merchRows = await prisma.$queryRaw<Array<{ id: string; name: string; at: Date; items: string; total: number }>>`
    select o.id, o.name, o."createdAt" as at, o."totalPrice"::float as total,
           string_agg(li.quantity || '× ' || li.title, ', ') as items
    from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
    where lower(o.email) = ${email.toLowerCase()} and coalesce(li.sku, '') not ilike 'TIX-%'
    group by o.id order by o."createdAt" desc limit 6`;
  let live: LiveOrder[] = [];
  try {
    live = await liveOrders(merchRows.slice(0, 4).map((o) => o.id));
  } catch (error) {
    console.warn("Live Shopify status failed:", error);
  }
  // Replacements are keyed by the new order's id with the original in payload.originalId
  // (older records were keyed by the original's id; both are matched).
  const ids = merchRows.map((o) => o.id);
  const replacementRows = ids.length
    ? await prisma.$queryRaw<Array<{ externalId: string; payload: Partial<ReplacementRecord> }>>`
        select "externalId", payload from "RawRecord" where source = 'replacement-order'
        and (payload->>'originalId' = any(${ids}) or "externalId" = any(${ids}))
        order by payload->>'at'`
    : [];
  const lineRows = ids.length
    ? await prisma.$queryRaw<Array<{ id: string; orderId: string; title: string; quantity: number; productType: string | null }>>`
        select id, "shopifyOrderId" as "orderId", title, quantity, "productType" from "ShopifyOrderLineItem"
        where "shopifyOrderId" = any(${ids}) and coalesce(sku, '') not ilike 'TIX-%' and coalesce("requiresShipping", true)
        order by title`
    : [];
  const merch = merchRows.map((o) => {
    const l = live.find((x) => x.id === o.id);
    const replacements = replacementRows
      .filter((r) => (r.payload.originalId ?? r.externalId) === o.id)
      .map((r) => ({ name: r.payload.name ?? "order", id: r.payload.id ?? null, items: r.payload.items ?? null }));
    return { ...o, live: l ?? null, replacements, lineItems: lineRows.filter((li) => li.orderId === o.id) };
  });
  const tickets = await prisma.$queryRaw<Array<{ orderId: string; ref: string; city: string; count: number; emailedAt: Date | null }>>`
    select o.shopify_order_id::text as "orderId", o.order_name as ref, string_agg(distinct e.city, ', ') as city,
           count(t.id)::int as count, o.ticket_email_sent_at as "emailedAt"
    from ticketing.orders o join ticketing.tickets t on t.shopify_order_id = o.shopify_order_id join ticketing.events e on e.id = t.event_id
    where lower(o.email) = ${email.toLowerCase()} group by o.shopify_order_id`;
  return { fan: fan ?? null, activity, merch, tickets };
}

export function describeShipping(o: { live: LiveOrder | null }) {
  if (!o.live) return "shipping status unknown";
  if (o.live.cancelled) return "cancelled";
  const s = o.live.shipments[0];
  if (!s) return o.live.status === "UNFULFILLED" ? "not shipped yet" : o.live.status.toLowerCase();
  const track = s.tracking[0];
  return `shipped ${s.at.slice(0, 10)}${s.status ? ` (${s.status.toLowerCase().replace(/_/g, " ")})` : ""}${track?.number ? `, tracking ${track.company ?? ""} ${track.number}`.trimEnd() : ""}`;
}

// ─── Drafting (Claude) ───

function extractJson(text: string) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as { language?: string; translation?: string | null; draft?: string; noReply?: boolean };
  } catch {
    return null;
  }
}

export async function draftReply(id: string) {
  const { aiKey } = inboxConfig();
  if (!aiKey) throw new Error("ANTHROPIC_API_KEY is not set in Vercel");
  const row = await getInboxMessage(id);
  if (!row) throw new Error("Message not found");
  const m = row.payload;
  const [ctx, thread] = await Promise.all([senderContext(m.fromEmail), conversation(m).catch(() => [] as ThreadMessage[])]);

  const facts = [
    ctx.fan ? `Fan record: ${ctx.fan.name ?? "no name"}, ${[ctx.fan.city, ctx.fan.country].filter(Boolean).join(", ")}, engagement ${Math.round(ctx.fan.score)}.` : "Not in the fan list yet.",
    ...ctx.activity.map((a) => `- ${a.at.toISOString().slice(0, 10)} ${a.type}${a.detail ? ` (${a.detail})` : ""}`),
    ...ctx.merch.map(
      (o) =>
        `Merch order ${o.name} placed ${o.at.toISOString().slice(0, 10)}: ${o.items}, €${o.total.toFixed(2)}. Live Shopify status: ${describeShipping(o)}.` +
        o.replacements.map((r) => ` A free replacement ${r.name} has already been created${r.items ? ` (resending ${r.items})` : ""}.`).join("")
    ),
    ...ctx.tickets.map((t) => `Ticket order ${t.ref}: ${t.count} ticket(s) for ${t.city}, ticket email ${t.emailedAt ? `sent ${t.emailedAt.toISOString().slice(0, 10)}` : "NOT sent yet"}.`),
  ].join("\n");
  const history = thread.length
    ? thread.map((t) => `[${t.date.slice(0, 10)}] ${t.from === "matt" ? "MATT" : "THEM"} — ${t.subject}\n${t.text}`).join("\n\n---\n\n")
    : "(no earlier messages with this person)";

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": aiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: DRAFT_MODEL,
      max_tokens: 1500,
      system:
        "You help Matt Nash, an independent musician in the Netherlands, answer fans and customers at m@mattnash.com. " +
        "Matt only writes in English, even when the fan writes in Dutch, German or another language. " +
        "Read the whole conversation and the facts first: the live Shopify status is the truth about shipping, and earlier messages show what Matt already said or promised — never contradict them or repeat questions already answered. " +
        "Write the reply as Matt: warm, direct, short (2-6 sentences), no corporate phrasing, sign off with just 'Matt'. " +
        "Never promise refunds, discounts, free items, replacements, guest list or dates that aren't in the facts — say Matt will check instead. " +
        "If a parcel shipped more than ~10 days ago and still hasn't arrived, acknowledge it's likely lost and say Matt will sort it (he can send a replacement). " +
        "Tickets are re-sent from Mission Control and arrive from tickets@mattnash.com. Merch ships with PostNL. " +
        'Answer ONLY with JSON: {"language": "<language of their latest message>", "translation": "<English translation of their latest message, or null if it is already English>", "noReply": <true if no reply is needed: spam, automated mail, a thank-you with nothing to answer>, "draft": "<Matt\'s reply in English, empty if noReply>"}',
      messages: [
        {
          role: "user",
          content: `FACTS about ${m.fromEmail}:\n${facts}\n\nEARLIER CONVERSATION (oldest first):\n${history}\n\nTHEIR LATEST EMAIL (${m.date.slice(0, 10)}), subject "${m.subject}":\n"""\n${m.text.slice(0, 6000)}\n"""`,
        },
      ],
    }),
    cache: "no-store",
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Drafting failed: ${json?.error?.message ?? response.status}`);
  const text = (json?.content ?? []).map((b: { type: string; text?: string }) => (b.type === "text" ? b.text : "")).join("").trim();
  const parsed = extractJson(text);
  const draft = parsed ? (parsed.noReply ? "" : (parsed.draft ?? "").trim()) : text;
  await save(id, {
    ...m,
    language: parsed?.language ?? null,
    translation: parsed?.translation && parsed.translation !== "null" ? parsed.translation : null,
    draft,
    draftedAt: new Date().toISOString(),
    draftError: null,
    // Nothing to answer (promo, thank-you, …): off the To answer list, into "No reply needed".
    status: m.status === "new" || m.status === "drafted" || m.status === "skip" ? (parsed?.noReply ? "skip" : "drafted") : m.status,
  });
  return draft;
}

// ─── Sending (only from Matt pressing Send) ───

export async function sendReply(id: string, text: string) {
  const { user, password } = inboxConfig();
  if (!password) throw new Error("MAIL_PASSWORD is not set in Vercel");
  const row = await getInboxMessage(id);
  if (!row) throw new Error("Message not found");
  const m = row.payload;
  if (!text.trim()) throw new Error("The reply is empty");
  if (m.status === "replied") throw new Error("Already replied to this message");

  const subject = /^re:/i.test(m.subject) ? m.subject : `Re: ${m.subject}`;
  const sent = await sendMail({
    host: SMTP_HOST,
    user,
    password,
    from: user,
    to: m.fromEmail,
    subject,
    text: text.trim(),
    inReplyTo: m.messageId,
    references: m.references,
  });
  await save(id, { ...m, reply: text.trim(), repliedAt: new Date().toISOString(), status: "replied" });
  // One reply covers this person's other open emails too.
  for (const other of await openFromSender(m.fromEmail)) {
    if (other.id !== id) await save(other.id, { ...other.payload, status: "replied", reply: `(covered by your reply to "${m.subject}")`, repliedAt: new Date().toISOString() });
  }

  // Keep a copy in the mailbox's Sent folder so the thread looks normal in Mail too.
  try {
    const imap = await openImap();
    const folder = await imap.sentFolder();
    if (folder) await imap.append(folder, sent.raw);
    await imap.logout();
  } catch (error) {
    console.warn("Could not save reply to Sent:", error);
  }
  return { to: m.fromEmail };
}
