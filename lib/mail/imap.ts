import tls from "tls";

// Minimal IMAP client (IMAPS, port 993): LOGIN, SELECT, UID SEARCH, UID FETCH of
// whole messages, APPEND (to keep sent replies in Sent), LOGOUT.

type Response = { tagged: string; untagged: Array<{ line: string; literals: Buffer[] }> };

export class Imap {
  private socket!: tls.TLSSocket;
  private buffer = Buffer.alloc(0);
  private tag = 0;
  private waiters: Array<() => void> = [];

  async connect(host: string, port = 993) {
    this.socket = tls.connect({ host, port, servername: host });
    this.socket.on("data", (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.waiters.splice(0).forEach((w) => w());
    });
    this.socket.setTimeout(25_000, () => this.socket.destroy(new Error("IMAP timeout")));
    await new Promise<void>((resolve, reject) => {
      this.socket.once("secureConnect", () => resolve());
      this.socket.once("error", reject);
    });
    await this.readLine(); // greeting
  }

  private async more() {
    await new Promise<void>((resolve, reject) => {
      this.waiters.push(resolve);
      this.socket.once("error", reject);
      this.socket.once("close", () => reject(new Error("IMAP connection closed")));
    });
  }

  private async readLine(): Promise<string> {
    for (;;) {
      const i = this.buffer.indexOf("\r\n");
      if (i >= 0) {
        const line = this.buffer.subarray(0, i).toString("latin1");
        this.buffer = this.buffer.subarray(i + 2);
        return line;
      }
      await this.more();
    }
  }

  private async readBytes(n: number): Promise<Buffer> {
    while (this.buffer.length < n) await this.more();
    const out = this.buffer.subarray(0, n);
    this.buffer = this.buffer.subarray(n);
    return Buffer.from(out);
  }

  async command(text: string, literal?: Buffer): Promise<Response> {
    const tag = `A${++this.tag}`;
    if (literal) {
      this.socket.write(`${tag} ${text} {${literal.length}}\r\n`);
      const cont = await this.readLine();
      if (!cont.startsWith("+")) throw new Error(`IMAP: ${cont}`);
      this.socket.write(Buffer.concat([literal, Buffer.from("\r\n")]));
    } else {
      this.socket.write(`${tag} ${text}\r\n`);
    }
    const untagged: Response["untagged"] = [];
    for (;;) {
      let line = await this.readLine();
      if (line.startsWith(`${tag} `)) {
        if (!/^A\d+ OK/i.test(line)) throw new Error(`IMAP ${text.split(" ")[0]} failed: ${line.slice(tag.length + 1)}`);
        return { tagged: line, untagged };
      }
      const entry = { line, literals: [] as Buffer[] };
      // A line ending in {n} is followed by n raw bytes, then the rest of the line.
      let m = line.match(/\{(\d+)\}$/);
      while (m) {
        entry.literals.push(await this.readBytes(Number(m[1])));
        line = await this.readLine();
        entry.line += ` ${line}`;
        m = line.match(/\{(\d+)\}$/);
      }
      untagged.push(entry);
    }
  }

  async login(user: string, password: string) {
    const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
    await this.command(`LOGIN ${quote(user)} ${quote(password)}`);
  }

  async select(mailbox = "INBOX") {
    const res = await this.command(`SELECT "${mailbox}"`);
    const validity = res.untagged.map((u) => u.line.match(/UIDVALIDITY (\d+)/)?.[1]).find(Boolean);
    return { uidValidity: validity ?? "0" };
  }

  async searchSince(date: Date) {
    const d = date.toUTCString().split(" "); // "Tue, 08 Dec 2026 ..."
    const res = await this.command(`UID SEARCH SINCE ${Number(d[1])}-${d[2]}-${d[3]}`);
    const line = res.untagged.find((u) => u.line.startsWith("* SEARCH"))?.line ?? "";
    return line.replace("* SEARCH", "").trim().split(/\s+/).filter(Boolean).map(Number);
  }

  // Folder names plus flags, e.g. { name: "Sent Items", flags: ["\\Sent"] }.
  async list() {
    const res = await this.command('LIST "" "*"');
    return res.untagged
      .filter((u) => u.line.startsWith("* LIST"))
      .map((u) => {
        const m = u.line.match(/^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (.+)$/);
        if (!m) return null;
        const raw = m[2].trim();
        return { flags: m[1].split(" ").filter(Boolean), name: raw.startsWith('"') ? raw.slice(1, -1).replace(/\\"/g, '"') : raw };
      })
      .filter((x): x is { flags: string[]; name: string } => Boolean(x));
  }

  // The mailbox's Sent folder (by the \Sent flag, else by common names).
  async sentFolder() {
    const folders = await this.list();
    return (
      folders.find((f) => f.flags.some((flag) => flag.toLowerCase() === "\\sent"))?.name ??
      folders.find((f) => /^(sent items|sent|gesendete objekte|verzonden items|inbox\.sent)$/i.test(f.name))?.name ??
      null
    );
  }

  // UID SEARCH FROM/TO an address since a date.
  async searchAddress(field: "FROM" | "TO", email: string, since: Date) {
    const d = since.toUTCString().split(" ");
    const safe = email.replace(/["\\\r\n]/g, "");
    const res = await this.command(`UID SEARCH ${field} "${safe}" SINCE ${Number(d[1])}-${d[2]}-${d[3]}`);
    const line = res.untagged.find((u) => u.line.startsWith("* SEARCH"))?.line ?? "";
    return line.replace("* SEARCH", "").trim().split(/\s+/).filter(Boolean).map(Number);
  }

  // Whole raw message (first 200 KB), without marking it as read.
  async fetchRaw(uid: number): Promise<string | null> {
    const res = await this.command(`UID FETCH ${uid} (UID BODY.PEEK[]<0.200000>)`);
    const hit = res.untagged.find((u) => u.literals.length > 0);
    return hit ? hit.literals[0].toString("latin1") : null;
  }

  async append(mailbox: string, raw: string) {
    await this.command(`APPEND "${mailbox}" (\\Seen)`, Buffer.from(raw, "utf8"));
  }

  async logout() {
    try {
      await this.command("LOGOUT");
    } catch {
      /* closing anyway */
    }
    this.socket.end();
  }
}
