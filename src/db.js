import { parseJSON, nowISO } from "./util.js";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS items (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     type TEXT NOT NULL,
     key TEXT,
     path TEXT NOT NULL UNIQUE,
     title TEXT NOT NULL DEFAULT '',
     meta_title TEXT NOT NULL DEFAULT '',
     meta_description TEXT NOT NULL DEFAULT '',
     body_html TEXT NOT NULL DEFAULT '',
     data TEXT NOT NULL DEFAULT '{}',
     faq TEXT NOT NULL DEFAULT '[]',
     focus_keyword TEXT NOT NULL DEFAULT '',
     canonical TEXT NOT NULL DEFAULT '',
     noindex INTEGER NOT NULL DEFAULT 0,
     og_image TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'draft',
     published_at TEXT,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS items_type ON items(type, status)`,
  `CREATE TABLE IF NOT EXISTS revisions (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id INTEGER NOT NULL, snapshot TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS revisions_item ON revisions(item_id, id)`,
  `CREATE TABLE IF NOT EXISTS media_blobs (key TEXT PRIMARY KEY, data BLOB NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS media (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, filename TEXT, mime TEXT, size INTEGER, width INTEGER, height INTEGER, alt TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS redirects (id INTEGER PRIMARY KEY AUTOINCREMENT, from_path TEXT NOT NULL UNIQUE, to_path TEXT NOT NULL, code INTEGER NOT NULL DEFAULT 301, hits INTEGER NOT NULL DEFAULT 0, note TEXT, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS notfound (path TEXT PRIMARY KEY, hits INTEGER NOT NULL DEFAULT 0, referrer TEXT, last_seen TEXT)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS login_attempts (ip TEXT, ts INTEGER)`,
  `CREATE TABLE IF NOT EXISTS muracietler (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL DEFAULT (datetime('now')), name TEXT, contact TEXT, service TEXT, message TEXT, page TEXT, status TEXT NOT NULL DEFAULT 'Yeni', ip_country TEXT)`,
];

let ready = null;

export async function ensureDB(env, loadSeed) {
  if (!ready) {
    ready = (async () => {
      await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
      const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM items").first();
      if (!row.n && loadSeed) {
        const seed = await loadSeed();
        if (seed) await importSeed(env, seed);
      } else if (loadSeed) {
        await importOnce(env, loadSeed);
      }
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

// Seed items marked "import_once": true are added to D1 a single time (tracked in settings),
// so long posts can ship via git. Deleting such a post in the admin later does not bring it back.
async function importOnce(env, loadSeed) {
  const ver = await env.DB.prepare("SELECT value FROM settings WHERE key = 'seed_once_version'").first();
  const seed = await loadSeed();
  if (!seed || String(seed.version || "") === (ver && ver.value)) return;
  const once = (seed.items || []).filter((it) => it.import_once && it.key);
  for (const it of once) {
    const flag = "seed_once:" + it.key;
    const done = await env.DB.prepare("SELECT 1 FROM settings WHERE key = ?").bind(flag).first();
    if (done) continue;
    await importSeed(env, { items: [it] });
    await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").bind(flag, nowISO()).run();
    importOnce.added.push(it.path);
  }
  // Seed items with "update_once": "<tag>" overwrite the live post a single time per tag
  // (title, meta, body, data, faq). The previous row is kept in revisions.
  const upd = (seed.items || []).filter((it) => it.update_once && it.path);
  for (const it of upd) {
    const flag = "seed_upd:" + it.path + ":" + it.update_once;
    const done = await env.DB.prepare("SELECT 1 FROM settings WHERE key = ?").bind(flag).first();
    if (done) continue;
    const row = await env.DB.prepare("SELECT * FROM items WHERE path = ?").bind(it.path).first();
    if (row) {
      await env.DB.prepare("INSERT INTO revisions (item_id, snapshot, note, created_at) VALUES (?, ?, ?, ?)").bind(row.id, JSON.stringify(row), "seed update " + it.update_once, nowISO()).run();
      await env.DB.prepare("UPDATE items SET title = ?, meta_title = ?, meta_description = ?, body_html = ?, data = ?, faq = ?, updated_at = ? WHERE id = ?").bind(
        it.title || row.title, it.meta_title || row.meta_title, it.meta_description || row.meta_description, it.body_html || row.body_html,
        JSON.stringify(it.data || {}), JSON.stringify(it.faq || []), nowISO(), row.id).run();
    }
    await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").bind(flag, nowISO()).run();
  }
  await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('seed_once_version', ?)").bind(String(seed.version || "")).run();
}
importOnce.added = [];
export const seedOnceAdded = () => importOnce.added.splice(0);

export async function importSeed(env, seed) {
  const now = nowISO();
  const stmts = [];
  for (const [k, v] of Object.entries(seed.settings || {})) {
    stmts.push(env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)").bind(k, typeof v === "string" ? v : JSON.stringify(v)));
  }
  for (const it of seed.items || []) {
    stmts.push(env.DB.prepare(`INSERT OR IGNORE INTO items (type, key, path, title, meta_title, meta_description, body_html, data, faq, focus_keyword, og_image, status, published_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)`).bind(
      it.type, it.key || null, it.path, it.title || "", it.meta_title || "", it.meta_description || "", it.body_html || "",
      JSON.stringify(it.data || {}), JSON.stringify(it.faq || []), it.focus_keyword || "", it.og_image || "",
      it.published_at || now, now, now));
  }
  for (let i = 0; i < stmts.length; i += 40) await env.DB.batch(stmts.slice(i, i + 40));
}

export async function getSettings(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
  const s = {};
  for (const r of results) s[r.key] = r.value;
  s.logos = parseJSON(s.logos, []);
  s.steps = parseJSON(s.steps, []);
  return s;
}

export function hydrate(row) {
  if (!row) return row;
  return { ...row, data: parseJSON(row.data, {}), faq: parseJSON(row.faq, []), noindex: !!row.noindex };
}

export const LIVE = "status = 'published' OR (status = 'scheduled' AND published_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now'))";

export async function listItems(env, type, { liveOnly = true } = {}) {
  const sql = `SELECT * FROM items WHERE type = ?${liveOnly ? ` AND (${LIVE})` : ""}`;
  const { results } = await env.DB.prepare(sql).bind(type).all();
  const rows = results.map(hydrate);
  if (type === "post") rows.sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)));
  else rows.sort((a, b) => (a.data.order ?? 999) - (b.data.order ?? 999) || a.id - b.id);
  return rows;
}
