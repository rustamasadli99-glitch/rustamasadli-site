import { ensureDB, getSettings, hydrate, LIVE, seedOnceAdded } from "./db.js";
import { layout, renderMain, notFoundItem, notFoundMain } from "./render.js";
import { sitemap, robots, llms } from "./seofiles.js";
import { adminApi, adminPreview } from "./adminapi.js";
import { ADMIN_HTML } from "./adminui.js";
import { SITE_JS } from "./sitejs.js";
import { indexNowKey, indexNowBootstrap, pingIndexNow } from "./indexnow.js";
import { json, normalizePath, nowISO } from "./util.js";

const ASSET_RE = /^\/(img|logos|files|assets)\/|^\/(favicon\.svg|favicon-32\.png|apple-touch-icon\.png|seed\.json)$/;

async function assetFetch(req, env, path) {
  if (env.ASSETS) return env.ASSETS.fetch(new Request(new URL(path, req.url), req));
  if (env.ASSET_ORIGIN) return fetch(env.ASSET_ORIGIN.replace(/\/$/, "") + path);
  return new Response("Not found", { status: 404 });
}

async function submitForm(req, env) {
  const clip = (v, n) => String(v ?? "").trim().slice(0, n);
  let f;
  try { f = await req.formData(); } catch { return json({ ok: false }, 400); }
  if (f.get("bot-field")) return json({ ok: true });
  const name = clip(f.get("name"), 120), contact = clip(f.get("contact"), 160);
  if (!name || !contact) return json({ ok: false, error: "missing" }, 400);
  await env.DB.prepare("INSERT INTO muracietler (name, contact, service, message, page, ip_country) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(name, contact, clip(f.get("service"), 80), clip(f.get("message"), 3000), clip(f.get("page"), 200), req.cf?.country || "").run();
  return json({ ok: true });
}

async function logNotFound(env, path, ref) {
  if (/\.(php|asp|env|git|sql|bak|xml\.gz)$|wp-|\/\.|cgi-bin/i.test(path)) return;
  await env.DB.prepare("INSERT INTO notfound (path, hits, referrer, last_seen) VALUES (?, 1, ?, ?) ON CONFLICT(path) DO UPDATE SET hits = hits + 1, referrer = COALESCE(excluded.referrer, referrer), last_seen = excluded.last_seen")
    .bind(path.slice(0, 300), ref ? ref.slice(0, 300) : null, nowISO()).run();
}

const html = (body, status = 200, extra = {}) => new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...extra } });

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    let path = url.pathname;

    if (url.hostname.startsWith("www.")) { url.hostname = url.hostname.slice(4); return Response.redirect(url.toString(), 301); }
    if (ASSET_RE.test(path) && path !== "/assets/site.js") return assetFetch(req, env, path);
    if (path === "/assets/site.js") return new Response(SITE_JS, { headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600" } });

    await ensureDB(env, async () => {
      const r = await assetFetch(req, env, "/seed.json");
      return r.ok ? r.json() : null;
    });

    if (path.startsWith("/media/")) {
      const mkey = decodeURIComponent(path.slice(7));
      if (!env.MEDIA) {
        const row = await env.DB.prepare("SELECT b.data, m.mime FROM media_blobs b JOIN media m ON m.key = b.key WHERE b.key = ?").bind(mkey).first();
        if (!row) return new Response("Not found", { status: 404 });
        return new Response(new Uint8Array(row.data), { headers: { "Content-Type": row.mime, "Cache-Control": "public, max-age=31536000, immutable" } });
      }
      const obj = await env.MEDIA.get(mkey);
      if (!obj) return new Response("Not found", { status: 404 });
      const h = new Headers(); obj.writeHttpMetadata(h); h.set("ETag", obj.httpEtag); h.set("Cache-Control", "public, max-age=31536000, immutable");
      return new Response(obj.body, { headers: h });
    }
    if (path === "/api/elaqe" && req.method === "POST") return submitForm(req, env);

    if (path === "/admin" || path === "/admin/") return html(ADMIN_HTML, 200, { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "X-Frame-Options": "DENY", "Referrer-Policy": "same-origin" });
    if (path === "/admin/preview" && req.method === "POST") return adminPreview(req, env);
    if (path.startsWith("/admin/api/")) {
      try { return await adminApi(req, env, url); }
      catch (e) { return json({ ok: false, error: "Server xətası: " + (e && e.message || e) }, 500); }
    }
    if (path.startsWith("/admin")) return Response.redirect(url.origin + "/admin", 302);

    const s = await getSettings(env);
    if (!s.site_url) s.site_url = url.origin;
    if (/^\/[a-f0-9]{32}\.txt$/.test(path)) {
      const key = await indexNowKey(env);
      if (path === `/${key}.txt`) return new Response(key, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    if (url.hostname === new URL(s.site_url).hostname) ctx.waitUntil(indexNowBootstrap(env, s.site_url).catch(() => {}));
    { const added = seedOnceAdded(); if (added.length && url.hostname === new URL(s.site_url).hostname) ctx.waitUntil(pingIndexNow(env, s.site_url, added).catch(() => {})); }
    if (path === "/sitemap.xml") return sitemap(env, s);
    if (path === "/robots.txt") return robots(s);
    if (path === "/llms.txt") return llms(env, s);
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method Not Allowed", { status: 405 });

    const norm = normalizePath(path);
    const red = await env.DB.prepare("SELECT * FROM redirects WHERE from_path = ? OR from_path = ?").bind(path, norm).first();
    if (red) {
      ctx.waitUntil(env.DB.prepare("UPDATE redirects SET hits = hits + 1 WHERE id = ?").bind(red.id).run());
      const to = /^https?:\/\//.test(red.to_path) ? red.to_path : url.origin + red.to_path + url.search;
      return Response.redirect(to, red.code === 302 ? 302 : 301);
    }
    if (norm !== path && !path.endsWith("/")) {
      const exists = await env.DB.prepare(`SELECT id FROM items WHERE path = ? AND (${LIVE})`).bind(norm).first();
      if (exists) return Response.redirect(url.origin + norm + url.search, 301);
    }
    const item = hydrate(await env.DB.prepare(`SELECT * FROM items WHERE path = ? AND (${LIVE})`).bind(path).first());
    if (!item) {
      ctx.waitUntil(logNotFound(env, path, req.headers.get("Referer")));
      const nf = notFoundItem();
      return html(layout(s, nf, notFoundMain, { status: 404 }), 404);
    }
    const page = layout(s, item, await renderMain(env, s, item));
    return html(page, 200, { "Cache-Control": "public, max-age=0, must-revalidate", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" });
  },
};
