import { json, normalizePath, nowISO, parseJSON, slugify } from "./util.js";
import { hydrate } from "./db.js";
import { checkPassword, issueCookie, clearCookie, isAuthed, tooManyAttempts, recordFail, hashPassword } from "./auth.js";
import { renderMain, layout } from "./render.js";
import { pingIndexNow } from "./indexnow.js";
import { getSettings } from "./db.js";

const TYPES = ["post", "service", "case", "page", "home"];
const SETTING_KEYS = ["site_name", "site_url", "ga4_id", "gtm_id", "meta_pixel_id", "google_verification", "bing_verification", "robots_extra", "head_extra", "header_html", "footer_html", "llms_intro", "default_og_image", "logos", "steps", "person_jsonld"];
const PARENT = { post: "/bloq/", case: "/portfolio/", service: "/xidmetler/" };
const SUB_STATUSES = ["Yeni", "Əlaqə saxlanıldı", "Müştəri oldu", "Uyğun deyil"];

const bad = (msg, status = 400) => json({ ok: false, error: msg }, status);

function cleanItem(body, existing = {}) {
  const type = TYPES.includes(body.type) ? body.type : existing.type || "post";
  const title = String(body.title ?? existing.title ?? "").trim();
  let path = body.path != null ? normalizePath(body.path) : existing.path;
  if (!path) path = type === "post" ? `/bloq/${slugify(title) || "yazi-" + Date.now()}/` : type === "case" ? `/portfolio/${slugify(title)}/` : `/${slugify(title)}/`;
  const status = ["draft", "published", "scheduled"].includes(body.status) ? body.status : existing.status || "draft";
  let published_at = body.published_at || existing.published_at || null;
  if (status === "published" && !published_at) published_at = nowISO();
  if (status === "scheduled" && !published_at) published_at = nowISO();
  return {
    type, key: body.key ?? existing.key ?? null, path, title,
    meta_title: String(body.meta_title ?? existing.meta_title ?? "").trim(),
    meta_description: String(body.meta_description ?? existing.meta_description ?? "").trim(),
    body_html: String(body.body_html ?? existing.body_html ?? ""),
    data: body.data ?? existing.data ?? {},
    faq: (body.faq ?? existing.faq ?? []).filter((f) => f && f[0]),
    focus_keyword: String(body.focus_keyword ?? existing.focus_keyword ?? "").trim(),
    canonical: String(body.canonical ?? existing.canonical ?? "").trim(),
    noindex: body.noindex != null ? (body.noindex ? 1 : 0) : existing.noindex ? 1 : 0,
    og_image: String(body.og_image ?? existing.og_image ?? "").trim(),
    status, published_at,
  };
}

async function snapshot(env, row, note) {
  await env.DB.prepare("INSERT INTO revisions (item_id, snapshot, note, created_at) VALUES (?, ?, ?, ?)").bind(row.id, JSON.stringify(row), note || "", nowISO()).run();
  await env.DB.prepare("DELETE FROM revisions WHERE item_id = ? AND id NOT IN (SELECT id FROM revisions WHERE item_id = ? ORDER BY id DESC LIMIT 30)").bind(row.id, row.id).run();
}

async function addRedirect(env, from, to, note) {
  if (!from || !to || from === to) return;
  await env.DB.prepare("DELETE FROM redirects WHERE from_path = ?").bind(to).run();
  await env.DB.prepare("UPDATE redirects SET to_path = ? WHERE to_path = ?").bind(to, from).run();
  await env.DB.prepare("INSERT OR REPLACE INTO redirects (from_path, to_path, code, hits, note, created_at) VALUES (?, ?, 301, 0, ?, ?)").bind(from, to, note || "", nowISO()).run();
}

function quickSeo(r) {
  const issues = [];
  const t = r.meta_title || "", d = r.meta_description || "";
  if (!t) issues.push("Meta title yoxdur");
  else if (t.length > 65) issues.push("Meta title uzundur");
  if (!d) issues.push("Meta description yoxdur");
  else if (d.length < 110 || d.length > 165) issues.push("Description uzunluğu uyğun deyil");
  if (!r.focus_keyword && r.type !== "case") issues.push("Fokus açar söz yoxdur");
  return issues;
}

async function csv(env) {
  const { results } = await env.DB.prepare("SELECT * FROM muracietler ORDER BY id DESC").all();
  const cell = (v) => { v = String(v ?? ""); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const head = ["Tarix (UTC)", "Ad", "Əlaqə", "Xidmət", "Mesaj", "Səhifə", "Status"];
  return new Response("﻿" + [head.map(cell).join(",")].concat(results.map((r) => [r.created_at, r.name, r.contact, r.service, r.message, r.page, r.status].map(cell).join(","))).join("\r\n"),
    { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="muracietler.csv"', "Cache-Control": "no-store" } });
}

export async function adminApi(req, env, url) {
  const p = url.pathname.replace(/^\/admin\/api/, "") || "/";
  const m = req.method;
  const ip = req.headers.get("CF-Connecting-IP") || "local";

  if (p === "/login" && m === "POST") {
    if (await tooManyAttempts(env, ip)) return bad("Çox sayda uğursuz cəhd. 15 dəqiqə sonra yenidən yoxlayın.", 429);
    const b = await req.json().catch(() => ({}));
    if (!(await checkPassword(env, String(b.password || "")))) { await recordFail(env, ip); return bad("Şifrə yanlışdır", 401); }
    return json({ ok: true }, 200, { "Set-Cookie": await issueCookie(env) });
  }
  if (!(await isAuthed(req, env))) return bad("Giriş tələb olunur", 401);
  if (m !== "GET" && req.headers.get("X-RS") !== "1") return bad("Forbidden", 403);
  if (p === "/logout") return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });

  /* ---- dashboard ---- */
  if (p === "/dashboard") {
    const { results: items } = await env.DB.prepare("SELECT id, type, title, path, status, meta_title, meta_description, focus_keyword, updated_at FROM items").all();
    const counts = {};
    for (const r of items) counts[r.type] = (counts[r.type] || 0) + 1;
    const issues = items.map((r) => ({ id: r.id, title: r.title, path: r.path, type: r.type, issues: quickSeo(r) })).filter((x) => x.issues.length);
    const subs = (await env.DB.prepare("SELECT * FROM muracietler ORDER BY id DESC LIMIT 5").all()).results;
    const newSubs = (await env.DB.prepare("SELECT COUNT(*) AS n FROM muracietler WHERE status = 'Yeni'").first()).n;
    const nf = (await env.DB.prepare("SELECT * FROM notfound ORDER BY hits DESC LIMIT 5").all()).results;
    const noAlt = (await env.DB.prepare("SELECT COUNT(*) AS n FROM media WHERE alt = ''").first()).n;
    const drafts = items.filter((r) => r.status !== "published").length;
    return json({ counts, issues, subs, newSubs, notfound: nf, noAlt, drafts, total: items.length });
  }

  /* ---- items ---- */
  if (p === "/items" && m === "GET") {
    const type = url.searchParams.get("type");
    const q = type ? env.DB.prepare("SELECT id, type, key, title, path, status, published_at, updated_at, meta_title, meta_description, focus_keyword, noindex, data FROM items WHERE type = ? ORDER BY updated_at DESC").bind(type)
      : env.DB.prepare("SELECT id, type, key, title, path, status, published_at, updated_at, meta_title, meta_description, focus_keyword, noindex, data FROM items ORDER BY updated_at DESC");
    const { results } = await q.all();
    return json(results.map((r) => ({ ...r, data: parseJSON(r.data, {}), issues: quickSeo(r) })));
  }
  const ping = async (paths) => { try { const s = await getSettings(env); if (s.site_url) await pingIndexNow(env, s.site_url, paths); } catch {} };
  if (p === "/items" && m === "POST") {
    const b = await req.json();
    const it = cleanItem(b);
    if (!it.title) return bad("Başlıq boş ola bilməz");
    if (await env.DB.prepare("SELECT id FROM items WHERE path = ?").bind(it.path).first()) return bad("Bu URL artıq istifadə olunur: " + it.path);
    const now = nowISO();
    const r = await env.DB.prepare(`INSERT INTO items (type, key, path, title, meta_title, meta_description, body_html, data, faq, focus_keyword, canonical, noindex, og_image, status, published_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`).bind(it.type, it.key, it.path, it.title, it.meta_title, it.meta_description, it.body_html,
      JSON.stringify(it.data), JSON.stringify(it.faq), it.focus_keyword, it.canonical, it.noindex, it.og_image, it.status, it.published_at, now, now).first();
    if (it.status === "published" && !it.noindex) await ping([it.path]);
    return json({ ok: true, id: r.id });
  }
  let mm = p.match(/^\/items\/(\d+)(\/[a-z]+)?$/);
  if (mm) {
    const id = Number(mm[1]), sub = mm[2] || "";
    const row = hydrate(await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(id).first());
    if (!row) return bad("Tapılmadı", 404);
    if (!sub && m === "GET") return json(row);
    if (!sub && m === "PUT") {
      const b = await req.json();
      const it = cleanItem(b, row);
      if (!it.title) return bad("Başlıq boş ola bilməz");
      if (it.path !== row.path && (await env.DB.prepare("SELECT id FROM items WHERE path = ? AND id != ?").bind(it.path, id).first())) return bad("Bu URL artıq istifadə olunur: " + it.path);
      await snapshot(env, row, b.note || "Yadda saxlamadan əvvəl");
      await env.DB.prepare(`UPDATE items SET type=?, key=?, path=?, title=?, meta_title=?, meta_description=?, body_html=?, data=?, faq=?, focus_keyword=?, canonical=?, noindex=?, og_image=?, status=?, published_at=?, updated_at=? WHERE id=?`)
        .bind(it.type, it.key, it.path, it.title, it.meta_title, it.meta_description, it.body_html, JSON.stringify(it.data), JSON.stringify(it.faq), it.focus_keyword, it.canonical, it.noindex, it.og_image, it.status, it.published_at, nowISO(), id).run();
      let redirect = null;
      if (it.path !== row.path && row.status === "published") { await addRedirect(env, row.path, it.path, "URL dəyişdi"); redirect = row.path; }
      if (it.status === "published" || row.status === "published") await ping([it.path, redirect]);
      return json({ ok: true, redirect });
    }
    if (!sub && m === "DELETE") {
      if (row.type === "home") return bad("Ana səhifəni silmək olmaz");
      await snapshot(env, row, "Silinmədən əvvəl");
      await env.DB.prepare("DELETE FROM items WHERE id = ?").bind(id).run();
      let redirect = null;
      if (row.status === "published" && url.searchParams.get("redirect") !== "0") { redirect = PARENT[row.type] || "/"; await addRedirect(env, row.path, redirect, "Səhifə silindi"); }
      if (row.status === "published") await ping([row.path]);
      return json({ ok: true, redirect });
    }
    if (sub === "/duplicate" && m === "POST") {
      const now = nowISO();
      const path = row.path.replace(/\/$/, "") + "-kopya/";
      const r = await env.DB.prepare(`INSERT INTO items (type, key, path, title, meta_title, meta_description, body_html, data, faq, focus_keyword, canonical, noindex, og_image, status, published_at, created_at, updated_at)
        VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, 'draft', NULL, ?, ?) RETURNING id`).bind(row.type, path, row.title + " (kopya)", row.meta_title, row.meta_description, row.body_html,
        JSON.stringify(row.data), JSON.stringify(row.faq), row.focus_keyword, row.noindex ? 1 : 0, row.og_image, now, now).first();
      return json({ ok: true, id: r.id });
    }
    if (sub === "/revisions" && m === "GET") {
      const { results } = await env.DB.prepare("SELECT id, note, created_at FROM revisions WHERE item_id = ? ORDER BY id DESC LIMIT 30").bind(id).all();
      return json(results);
    }
  }
  mm = p.match(/^\/revisions\/(\d+)\/restore$/);
  if (mm && m === "POST") {
    const rev = await env.DB.prepare("SELECT * FROM revisions WHERE id = ?").bind(Number(mm[1])).first();
    if (!rev) return bad("Tapılmadı", 404);
    const snap = parseJSON(rev.snapshot, {});
    const cur = hydrate(await env.DB.prepare("SELECT * FROM items WHERE id = ?").bind(rev.item_id).first());
    if (cur) {
      await snapshot(env, cur, "Bərpadan əvvəl");
      const it = cleanItem({ ...snap, path: cur.path }, cur);
      await env.DB.prepare(`UPDATE items SET title=?, meta_title=?, meta_description=?, body_html=?, data=?, faq=?, focus_keyword=?, canonical=?, noindex=?, og_image=?, updated_at=? WHERE id=?`)
        .bind(it.title, it.meta_title, it.meta_description, it.body_html, JSON.stringify(it.data), JSON.stringify(it.faq), it.focus_keyword, it.canonical, it.noindex, it.og_image, nowISO(), cur.id).run();
      return json({ ok: true, id: cur.id });
    }
    const it = cleanItem({ ...snap, status: "draft" });
    if (await env.DB.prepare("SELECT id FROM items WHERE path = ?").bind(it.path).first()) it.path = it.path.replace(/\/$/, "") + "-berpa/";
    const now = nowISO();
    const r = await env.DB.prepare(`INSERT INTO items (type, key, path, title, meta_title, meta_description, body_html, data, faq, focus_keyword, canonical, noindex, og_image, status, published_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', NULL, ?, ?) RETURNING id`).bind(it.type, it.key, it.path, it.title, it.meta_title, it.meta_description, it.body_html, JSON.stringify(it.data), JSON.stringify(it.faq), it.focus_keyword, it.canonical, it.noindex, it.og_image, now, now).first();
    return json({ ok: true, id: r.id });
  }
  if (p === "/deleted" && m === "GET") {
    const { results } = await env.DB.prepare("SELECT r.id, r.snapshot, r.created_at FROM revisions r WHERE r.note = 'Silinmədən əvvəl' AND r.item_id NOT IN (SELECT id FROM items) ORDER BY r.id DESC LIMIT 30").all();
    return json(results.map((r) => { const s = parseJSON(r.snapshot, {}); return { id: r.id, title: s.title, path: s.path, type: s.type, created_at: r.created_at }; }));
  }
  if (p === "/render" && m === "POST") {
    const b = await req.json();
    const s = await getSettings(env);
    const it = { id: b.id || 0, ...cleanItem(b), updated_at: nowISO() };
    return json({ html: await renderMain(env, s, it) });
  }
  if (p === "/options" && m === "GET") {
    const { results } = await env.DB.prepare("SELECT id, type, key, title, path, data FROM items WHERE type IN ('case','service','post')").all();
    const cats = [...new Set(results.filter((r) => r.type === "post").map((r) => parseJSON(r.data, {}).category).filter(Boolean))];
    return json({ cases: results.filter((r) => r.type === "case").map((r) => ({ key: r.key || r.path, title: r.title })), services: results.filter((r) => r.type === "service").map((r) => ({ key: r.key, title: r.title, path: r.path })),
      categories: cats, links: results.map((r) => ({ title: r.title, path: r.path })) });
  }

  /* ---- media ---- */
  if (p === "/media" && m === "GET") return json((await env.DB.prepare("SELECT * FROM media ORDER BY id DESC").all()).results);
  if (p === "/media" && m === "POST") {
    const f = await req.formData();
    const file = f.get("file");
    if (!file || typeof file === "string") return bad("Fayl yoxdur");
    const limit = env.MEDIA ? 8 * 1024 * 1024 : 1900 * 1024;
    if (file.size > limit) return bad(`Fayl ${env.MEDIA ? "8 MB" : "1.9 MB"}-dan böyükdür. Şəkli kiçildin.`);
    const okTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml", "image/avif", "application/pdf"];
    if (!okTypes.includes(file.type)) return bad("Bu fayl növü dəstəklənmir");
    const ext = (file.name.match(/\.([a-z0-9]+)$/i) || [, "bin"])[1].toLowerCase();
    const base = slugify(file.name.replace(/\.[^.]+$/, "")) || "fayl";
    const d = new Date();
    const key = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${base}-${crypto.randomUUID().slice(0, 6)}.${ext}`;
    if (env.MEDIA) await env.MEDIA.put(key, file.stream(), { httpMetadata: { contentType: file.type, cacheControl: "public, max-age=31536000, immutable" } });
    else await env.DB.prepare("INSERT INTO media_blobs (key, data) VALUES (?, ?)").bind(key, new Uint8Array(await file.arrayBuffer())).run();
    const alt = String(f.get("alt") || "").trim();
    const r = await env.DB.prepare("INSERT INTO media (key, filename, mime, size, width, height, alt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id")
      .bind(key, file.name, file.type, file.size, Number(f.get("width")) || null, Number(f.get("height")) || null, alt, nowISO()).first();
    return json({ ok: true, id: r.id, url: `/media/${key}`, location: `/media/${key}`, alt });
  }
  mm = p.match(/^\/media\/(\d+)$/);
  if (mm) {
    const row = await env.DB.prepare("SELECT * FROM media WHERE id = ?").bind(Number(mm[1])).first();
    if (!row) return bad("Tapılmadı", 404);
    if (m === "PUT") { const b = await req.json(); await env.DB.prepare("UPDATE media SET alt = ? WHERE id = ?").bind(String(b.alt || "").trim(), row.id).run(); return json({ ok: true }); }
    if (m === "DELETE") { if (env.MEDIA) await env.MEDIA.delete(row.key); await env.DB.prepare("DELETE FROM media_blobs WHERE key = ?").bind(row.key).run(); await env.DB.prepare("DELETE FROM media WHERE id = ?").bind(row.id).run(); return json({ ok: true }); }
  }

  /* ---- redirects & 404 ---- */
  if (p === "/redirects" && m === "GET") return json((await env.DB.prepare("SELECT * FROM redirects ORDER BY id DESC").all()).results);
  if (p === "/redirects" && m === "POST") {
    const b = await req.json();
    const from = normalizePath(b.from_path), to = /^https?:\/\//.test(b.to_path || "") ? b.to_path : normalizePath(b.to_path);
    if (!b.from_path || !b.to_path || from === to) return bad("Ünvanlar düzgün deyil");
    await env.DB.prepare("INSERT OR REPLACE INTO redirects (from_path, to_path, code, hits, note, created_at) VALUES (?, ?, ?, 0, ?, ?)").bind(from, to, b.code === 302 ? 302 : 301, b.note || "", nowISO()).run();
    await env.DB.prepare("DELETE FROM notfound WHERE path = ?").bind(from).run();
    return json({ ok: true });
  }
  mm = p.match(/^\/redirects\/(\d+)$/);
  if (mm && m === "DELETE") { await env.DB.prepare("DELETE FROM redirects WHERE id = ?").bind(Number(mm[1])).run(); return json({ ok: true }); }
  if (p === "/notfound" && m === "GET") return json((await env.DB.prepare("SELECT * FROM notfound ORDER BY hits DESC LIMIT 200").all()).results);
  if (p === "/notfound" && m === "DELETE") {
    const path = url.searchParams.get("path");
    if (path) await env.DB.prepare("DELETE FROM notfound WHERE path = ?").bind(path).run(); else await env.DB.prepare("DELETE FROM notfound").run();
    return json({ ok: true });
  }

  /* ---- settings ---- */
  if (p === "/settings" && m === "GET") {
    const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
    const out = {};
    for (const r of results) if (SETTING_KEYS.includes(r.key)) out[r.key] = r.value;
    return json(out);
  }
  if (p === "/settings" && m === "PUT") {
    const b = await req.json();
    const stmts = [];
    for (const [k, v] of Object.entries(b)) if (SETTING_KEYS.includes(k)) stmts.push(env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").bind(k, typeof v === "string" ? v : JSON.stringify(v)));
    if (stmts.length) await env.DB.batch(stmts);
    return json({ ok: true });
  }
  if (p === "/password" && m === "POST") {
    const b = await req.json();
    if (!(await checkPassword(env, String(b.current || "")))) return bad("Hazırkı şifrə yanlışdır", 401);
    if (String(b.next || "").length < 10) return bad("Yeni şifrə ən azı 10 simvol olmalıdır");
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('admin_password_hash', ?)").bind(await hashPassword(String(b.next))),
      env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('session_epoch', ?)").bind(String(Date.now())),
    ]);
    return json({ ok: true }, 200, { "Set-Cookie": await issueCookie(env) });
  }

  /* ---- submissions ---- */
  if (p === "/submissions" && m === "GET") return json((await env.DB.prepare("SELECT * FROM muracietler ORDER BY id DESC LIMIT 1000").all()).results);
  if (p === "/submissions.csv" && m === "GET") return csv(env);
  mm = p.match(/^\/submissions\/(\d+)$/);
  if (mm && m === "PUT") { const b = await req.json(); if (!SUB_STATUSES.includes(b.status)) return bad("Status yanlışdır"); await env.DB.prepare("UPDATE muracietler SET status = ? WHERE id = ?").bind(b.status, Number(mm[1])).run(); return json({ ok: true }); }
  if (mm && m === "DELETE") { await env.DB.prepare("DELETE FROM muracietler WHERE id = ?").bind(Number(mm[1])).run(); return json({ ok: true }); }

  return bad("Tapılmadı", 404);
}

export async function adminPreview(req, env) {
  if (!(await isAuthed(req, env))) return new Response("Giriş tələb olunur", { status: 401 });
  const f = await req.formData();
  const b = parseJSON(f.get("payload"), {});
  const s = await getSettings(env);
  const it = { id: b.id || 0, ...cleanItem(b), updated_at: nowISO() };
  const html = layout(s, it, await renderMain(env, s, it), { preview: true });
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
