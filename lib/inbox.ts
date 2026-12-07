import { randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { Imap } from "@/lib/mail/imap";
import { parseAddress, parseMail, stripQuoted } from "@/lib/mail/mime";
import { sendMail } from "@/lib/mail/smtp";

// Inbox for m@mattnash.com (IONOS). Messages are copied into RawRecord
// (source "inbox-message"); replies are drafted for Matt and only ever sent
// when he presses Send in Mission Control.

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

export type InboxStatus = "new" | "drafted" | "replied" | "done" | "auto";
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
  draft?: string | null;
  draftedAt?: string | null;
  reply?: string | null;
  repliedAt?: string | null;
};

type Row = { id: string; externalId: string; payload: InboxMessage };

const AUTOMATED = /(no-?reply|mailer-daemon|postmaster|notifications?@|newsletter|bounce|@shopify\.com|@mailerlite|@eventbrite|@facebookmail|@google\.com|@stripe\.com|@paypal\.)/i;

// ─── Sync ───

export async function syncInbox({ maxNew = 40, maxDrafts = 8 } = {}) {
  const { user, password, aiKey } = inboxConfig();
  if (!password) throw new Error("MAIL_PASSWORD is not set in Vercel");

  const imap = new Imap();
  await imap.connect(IMAP_HOST, 993);
  let added = 0;
  try {
    await imap.login(user, password);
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
        status: AUTOMATED.test(`${from.email} ${mail.headers["from"] ?? ""}`) || from.email === user.toLowerCase() ? "auto" : "new",
      };
      await prisma.rawRecord.create({
        data: { id: randomUUID(), source: SOURCE, externalId: `${uidValidity}:${uid}`, payload: message as unknown as Prisma.InputJsonValue },
      });
      added += 1;
    }
  } finally {
    await imap.logout();
  }

  let drafted = 0;
  if (aiKey) {
    const waiting = (await listInbox("new")).slice(0, maxDrafts);
    for (const row of waiting) {
      try {
        await draftReply(row.id);
        drafted += 1;
      } catch (error) {
        console.warn("draft failed", error);
      }
    }
  }
  return { added, drafted };
}

// ─── Reading ───

export async function listInbox(view: "open" | "new" | "replied" | "done" | "auto" | "all" = "open") {
  const rows = await prisma.$queryRaw<Row[]>`
    select id, "externalId", payload from "RawRecord" where source = ${SOURCE}
    order by (payload->>'date') desc limit 300`;
  return rows.filter((r) => {
    const s = r.payload.status;
    if (view === "all") return true;
    if (view === "open") return s === "new" || s === "drafted";
    return s === view || (view === "new" && s === "new");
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

// What Mission Control knows about the sender: fan history, ticket and merch orders.
export async function senderContext(email: string) {
  const [fan] = await prisma.$queryRaw<Array<{ id: string; name: string | null; city: string | null; country: string | null; score: number }>>`
    select id, name, city, country, score from "Fan" where email = ${email.toLowerCase()}`;
  const activity = fan
    ? await prisma.$queryRaw<Array<{ type: string; at: Date; detail: string | null }>>`
        select a.type, a."occurredAt" as at,
               concat_ws(' · ', c.name, case when ts.id is not null then ts.city || ' ' || to_char(ts.date, 'DD Mon YYYY') end, a.meta->>'order') as detail
        from "FanActivity" a left join "Campaign" c on c.id = a."campaignId" left join "TourShow" ts on ts.id = a."showId"
        where a."fanId" = ${fan.id} order by a."occurredAt" desc limit 15`
    : [];
  const merch = await prisma.$queryRaw<Array<{ id: string; name: string; at: Date; items: string; fulfilment: string | null; total: number }>>`
    select o.id, o.name, o."createdAt" as at, o."totalPrice"::float as total,
           coalesce(o."rawJson"->>'fulfillment_status', 'unfulfilled') as fulfilment,
           string_agg(li.quantity || '× ' || li.title, ', ') as items
    from "ShopifyOrder" o join "ShopifyOrderLineItem" li on li."shopifyOrderId" = o.id
    where lower(o.email) = ${email.toLowerCase()} group by o.id order by o."createdAt" desc limit 8`;
  const tickets = await prisma.$queryRaw<Array<{ orderId: string; ref: string; city: string; count: number; emailedAt: Date | null }>>`
    select o.shopify_order_id::text as "orderId", o.order_name as ref, string_agg(distinct e.city, ', ') as city,
           count(t.id)::int as count, o.ticket_email_sent_at as "emailedAt"
    from ticketing.orders o join ticketing.tickets t on t.shopify_order_id = o.shopify_order_id join ticketing.events e on e.id = t.event_id
    where lower(o.email) = ${email.toLowerCase()} group by o.shopify_order_id`;
  return { fan: fan ?? null, activity, merch, tickets };
}

// ─── Drafting (Claude) ───

export async function draftReply(id: string) {
  const { aiKey } = inboxConfig();
  if (!aiKey) throw new Error("ANTHROPIC_API_KEY is not set in Vercel");
  const row = await getInboxMessage(id);
  if (!row) throw new Error("Message not found");
  const m = row.payload;
  const ctx = await senderContext(m.fromEmail);

  const facts = [
    ctx.fan ? `Fan record: ${ctx.fan.name ?? "no name"}, ${[ctx.fan.city, ctx.fan.country].filter(Boolean).join(", ")}, engagement ${Math.round(ctx.fan.score)}.` : "Not in the fan list yet.",
    ...ctx.activity.map((a) => `- ${a.at.toISOString().slice(0, 10)} ${a.type}${a.detail ? ` (${a.detail})` : ""}`),
    ...ctx.merch.map((o) => `Merch order ${o.name} on ${o.at.toISOString().slice(0, 10)}: ${o.items}, €${o.total.toFixed(2)}, ${o.fulfilment}.`),
    ...ctx.tickets.map((t) => `Ticket order ${t.ref}: ${t.count} ticket(s) for ${t.city}, ticket email ${t.emailedAt ? `sent ${t.emailedAt.toISOString().slice(0, 10)}` : "NOT sent yet"}.`),
  ].join("\n");

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": aiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: DRAFT_MODEL,
      max_tokens: 700,
      system:
        "You draft email replies for Matt Nash, an independent musician in the Netherlands, answering fans and customers at m@mattnash.com. " +
        "Write as Matt: warm, direct, short (2-6 sentences), no corporate phrasing, sign off with just 'Matt'. Reply in the sender's language. " +
        "Use the order and fan facts given to answer concretely (order status, ticket emails, show dates). " +
        "Never promise refunds, discounts, free items, guest list or dates that aren't in the facts — say Matt will check instead. " +
        "Tickets are re-sent from Mission Control and arrive from tickets@mattnash.com. Merch ships with PostNL. " +
        "If no reply is needed (spam, automated mail, a simple thank-you with nothing to answer), reply with exactly: NO_REPLY_NEEDED",
      messages: [
        {
          role: "user",
          content: `Facts about the sender (${m.fromEmail}):\n${facts}\n\nTheir email, subject "${m.subject}":\n"""\n${m.text.slice(0, 6000)}\n"""\n\nDraft Matt's reply (body only).`,
        },
      ],
    }),
    cache: "no-store",
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`Drafting failed: ${json?.error?.message ?? response.status}`);
  const text = (json?.content ?? []).map((b: { type: string; text?: string }) => (b.type === "text" ? b.text : "")).join("").trim();
  const draft = text === "NO_REPLY_NEEDED" ? "" : text;
  await save(id, { ...m, draft, draftedAt: new Date().toISOString(), status: m.status === "new" ? "drafted" : m.status });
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

  // Keep a copy in the mailbox's Sent folder so the thread looks normal in Mail too.
  try {
    const imap = new Imap();
    await imap.connect(IMAP_HOST, 993);
    await imap.login(user, password);
    for (const folder of ["Sent Items", "Sent", "Gesendete Objekte", "Verzonden items"]) {
      try {
        await imap.append(folder, sent.raw);
        break;
      } catch {
        /* try the next folder name */
      }
    }
    await imap.logout();
  } catch (error) {
    console.warn("Could not save reply to Sent:", error);
  }
  return { to: m.fromEmail };
}
