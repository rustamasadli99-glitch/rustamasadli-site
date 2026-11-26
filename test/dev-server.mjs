// Local test server: runs the Worker with D1/R2/ASSETS shims on Node 22 (node:sqlite).
import http from "node:http";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import worker from "../src/index.js";

const PORT = Number(process.env.PORT || 8787);
const db = new DatabaseSync(process.env.DB_FILE || ":memory:");

class Stmt {
  constructor(sql, args = []) { this.sql = sql; this.args = args; }
  bind(...a) { return new Stmt(this.sql, a.map((v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v))); }
  async first() { const r = db.prepare(this.sql).get(...this.args); return r ? { ...r } : null; }
  async all() { return { results: db.prepare(this.sql).all(...this.args).map((r) => ({ ...r })), success: true }; }
  async run() { const r = db.prepare(this.sql).run(...this.args); return { success: true, meta: { changes: r.changes, last_row_id: Number(r.lastInsertRowid) } }; }
}
const D1 = {
  prepare: (sql) => new Stmt(sql),
  async batch(stmts) { const out = []; db.exec("BEGIN"); try { for (const s of stmts) out.push(await s.run()); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; } return out; },
};

const store = new Map();
const R2 = {
  async put(key, body, opts = {}) { const buf = Buffer.from(await new Response(body).arrayBuffer()); store.set(key, { buf, meta: opts.httpMetadata || {} }); },
  async get(key) {
    const o = store.get(key); if (!o) return null;
    return { body: o.buf, httpEtag: '"x"', writeHttpMetadata(h) { if (o.meta.contentType) h.set("Content-Type", o.meta.contentType); } };
  },
  async delete(key) { store.delete(key); },
};

const PUB = path.resolve(new URL("../public", import.meta.url).pathname);
const MIME = { ".css": "text/css", ".js": "application/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".pdf": "application/pdf" };
const ASSETS = {
  async fetch(req) {
    const p = decodeURIComponent(new URL(req.url).pathname);
    const f = path.join(PUB, p);
    if (!f.startsWith(PUB)) return new Response("no", { status: 403 });
    try { return new Response(await readFile(f), { headers: { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" } }); }
    catch { return new Response("Not found", { status: 404 }); }
  },
};

const env = { DB: D1, MEDIA: R2, ASSETS, ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || "test-password-123", SESSION_SECRET: "dev" };

http.createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const r = new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : body });
    const waits = [];
    const out = await worker.fetch(r, env, { waitUntil: (p) => waits.push(p) });
    const headers = {};
    out.headers.forEach((v, k) => { headers[k] = k === "set-cookie" ? v.replace(/;\s*Secure/i, "") : v; });
    res.writeHead(out.status, headers);
    res.end(Buffer.from(await out.arrayBuffer()));
    await Promise.all(waits).catch((e) => console.error("waitUntil", e));
  } catch (e) { console.error(e); res.writeHead(500); res.end(String(e && e.stack || e)); }
}).listen(PORT, () => console.log("dev server on", PORT));
