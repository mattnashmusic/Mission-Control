// Small MIME parser: enough to read the text of an email (headers, multipart,
// base64 / quoted-printable, common charsets, RFC 2047 encoded subjects).

export type ParsedMail = {
  headers: Record<string, string>;
  text: string;
};

function decodeBytes(bytes: Uint8Array, charset = "utf-8") {
  const cs = charset.toLowerCase().replace(/^"|"$/g, "");
  try {
    return new TextDecoder(cs === "us-ascii" ? "utf-8" : cs).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function qpToBytes(input: string) {
  const s = input.replace(/=\r?\n/g, "");
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "=" && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) {
      out.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const code = s.charCodeAt(i);
      if (code < 128) out.push(code);
      else out.push(...new TextEncoder().encode(s[i]));
    }
  }
  return new Uint8Array(out);
}

// =?utf-8?B?...?= and =?iso-8859-1?Q?...?=
export function decodeWords(value: string) {
  return value
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi, (_, charset: string, enc: string, data: string) => {
      const bytes =
        enc.toUpperCase() === "B" ? new Uint8Array(Buffer.from(data, "base64")) : qpToBytes(data.replace(/_/g, " "));
      return decodeBytes(bytes, charset);
    });
}

function parseHeaders(block: string) {
  const headers: Record<string, string> = {};
  const unfolded = block.replace(/\r?\n[ \t]+/g, " ");
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i <= 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    if (!(key in headers)) headers[key] = line.slice(i + 1).trim();
  }
  return headers;
}

function param(header: string | undefined, name: string) {
  if (!header) return undefined;
  const m = header.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|[^;\\s]+)`, "i"));
  return m ? (m[2] ?? m[1]) : undefined;
}

function splitHeadBody(raw: string) {
  const m = raw.match(/\r?\n\r?\n/);
  if (!m || m.index === undefined) return { head: raw, body: "" };
  return { head: raw.slice(0, m.index), body: raw.slice(m.index + m[0].length) };
}

function htmlToText(html: string) {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Returns { plain, html } text found in this part (recursing into multiparts).
function walk(raw: string, depth = 0): { plain?: string; html?: string } {
  const { head, body } = splitHeadBody(raw);
  const headers = parseHeaders(head);
  const type = (headers["content-type"] ?? "text/plain").toLowerCase();
  if (type.startsWith("multipart/") && depth < 6) {
    const boundary = param(headers["content-type"], "boundary");
    if (!boundary) return {};
    const parts = body.split(`--${boundary}`).slice(1).filter((p) => !p.startsWith("--"));
    const found: { plain?: string; html?: string } = {};
    for (const part of parts) {
      const inner = walk(part.replace(/^\r?\n/, ""), depth + 1);
      found.plain ??= inner.plain;
      found.html ??= inner.html;
    }
    return found;
  }
  if ((headers["content-disposition"] ?? "").toLowerCase().startsWith("attachment")) return {};
  if (!type.startsWith("text/")) return {};
  const encoding = (headers["content-transfer-encoding"] ?? "").toLowerCase();
  const charset = param(headers["content-type"], "charset") ?? "utf-8";
  const bytes =
    encoding === "base64"
      ? new Uint8Array(Buffer.from(body.replace(/\s+/g, ""), "base64"))
      : encoding === "quoted-printable"
        ? qpToBytes(body)
        : new Uint8Array(Buffer.from(body, "latin1"));
  const text = decodeBytes(bytes, charset);
  return type.startsWith("text/html") ? { html: text } : { plain: text };
}

// Cut the quoted history ("On … wrote:", "> …") so only the new message remains.
export function stripQuoted(text: string) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    if (/^(On|Op|Am|Le) .{5,250}\b(wrote|schreef|schrieb|a écrit)\b.{0,120}:\s*$/i.test(line.trim())) break;
    if (/^-{2,}\s*(Original Message|Oorspronkelijk bericht|Ursprüngliche Nachricht)/i.test(line.trim())) break;
    if (/^From:\s/i.test(line.trim()) && out.length > 2) break;
    out.push(line);
  }
  return out.filter((l) => !l.startsWith(">")).join("\n").trim();
}

export function parseMail(raw: string): ParsedMail {
  const { head } = splitHeadBody(raw);
  const headers = parseHeaders(head);
  for (const key of ["subject", "from", "to", "reply-to"]) if (headers[key]) headers[key] = decodeWords(headers[key]);
  const found = walk(raw);
  const text = found.plain?.trim() ? found.plain : found.html ? htmlToText(found.html) : "";
  return { headers, text: text.slice(0, 20000) };
}

// "Jane Doe <jane@x.com>" -> { name, email }
export function parseAddress(value: string | undefined) {
  if (!value) return { name: null as string | null, email: "" };
  const m = value.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/);
  if (m) return { name: m[1].trim() || null, email: m[2].trim().toLowerCase() };
  return { name: null, email: value.trim().toLowerCase() };
}
