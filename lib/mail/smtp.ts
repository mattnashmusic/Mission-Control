import tls from "tls";
import { randomUUID } from "crypto";

// Minimal SMTP client (SMTPS, port 465, AUTH LOGIN) for sending one plain-text reply.

export async function sendMail(opts: {
  host: string;
  port?: number;
  user: string;
  password: string;
  from: string;
  to: string;
  subject: string;
  text: string;
  inReplyTo?: string | null;
  references?: string | null;
}) {
  const socket = tls.connect({ host: opts.host, port: opts.port ?? 465, servername: opts.host });
  socket.setTimeout(25_000, () => socket.destroy(new Error("SMTP timeout")));
  let buffer = "";
  const waiters: Array<() => void> = [];
  socket.on("data", (c) => {
    buffer += c.toString("utf8");
    waiters.splice(0).forEach((w) => w());
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("secureConnect", () => resolve());
    socket.once("error", reject);
  });

  // Reads one (possibly multi-line) reply and checks its code.
  async function reply(expect: number) {
    for (;;) {
      const lines = buffer.split("\r\n");
      const done = lines.findIndex((l) => /^\d{3} /.test(l));
      if (done >= 0) {
        const text = lines.slice(0, done + 1).join("\n");
        buffer = lines.slice(done + 1).join("\r\n");
        const code = Number(lines[done].slice(0, 3));
        if (Math.floor(code / 100) !== Math.floor(expect / 100)) throw new Error(`SMTP: ${text}`);
        return text;
      }
      await new Promise<void>((resolve, reject) => {
        waiters.push(resolve);
        socket.once("error", reject);
      });
    }
  }
  const send = async (line: string, expect: number) => {
    socket.write(`${line}\r\n`);
    return reply(expect);
  };

  const domain = opts.from.split("@")[1] ?? "localhost";
  const messageId = `<${randomUUID()}@${domain}>`;
  const encodedSubject = /^[\x20-\x7e]*$/.test(opts.subject)
    ? opts.subject
    : `=?UTF-8?B?${Buffer.from(opts.subject, "utf8").toString("base64")}?=`;
  const body = Buffer.from(opts.text.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64").replace(/.{76}/g, "$&\r\n");
  const raw = [
    `From: Matt Nash <${opts.from}>`,
    `To: ${opts.to}`,
    `Subject: ${encodedSubject}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    ...(opts.inReplyTo ? [`In-Reply-To: ${opts.inReplyTo}`, `References: ${[opts.references, opts.inReplyTo].filter(Boolean).join(" ")}`] : []),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ].join("\r\n");

  try {
    await reply(220);
    await send(`EHLO ${domain}`, 250);
    await send("AUTH LOGIN", 334);
    await send(Buffer.from(opts.user).toString("base64"), 334);
    await send(Buffer.from(opts.password).toString("base64"), 235);
    await send(`MAIL FROM:<${opts.from}>`, 250);
    await send(`RCPT TO:<${opts.to}>`, 250);
    await send("DATA", 354);
    // Lines starting with "." are doubled (SMTP dot-stuffing); base64 never starts with ".".
    await send(`${raw}\r\n.`, 250);
    await send("QUIT", 221).catch(() => undefined);
  } finally {
    socket.end();
  }
  return { messageId, raw };
}
