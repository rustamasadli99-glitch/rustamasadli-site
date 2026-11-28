// IndexNow: tells Bing (and other IndexNow engines) about new or changed URLs right away.
import { LIVE } from "./db.js";

async function setting(env, key) {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first();
  return r ? r.value : null;
}
async function setSetting(env, key, value) {
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, value).run();
}

export async function indexNowKey(env) {
  let k = await setting(env, "indexnow_key");
  if (!k) {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    k = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    await setSetting(env, "indexnow_key", k);
  }
  return k;
}

export async function pingIndexNow(env, siteUrl, paths) {
  try {
    const base = siteUrl.replace(/\/$/, "");
    if (!/^https:\/\//.test(base) || /localhost|workers\.dev/.test(base)) return { skipped: true };
    const urlList = [...new Set(paths.filter(Boolean))].map((p) => (/^https?:/.test(p) ? p : base + p));
    if (!urlList.length) return { skipped: true };
    const key = await indexNowKey(env);
    const r = await fetch("https://www.bing.com/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(base).host, key, keyLocation: `${base}/${key}.txt`, urlList }),
    });
    return { status: r.status, count: urlList.length };
  } catch (e) {
    return { error: String(e && e.message || e) };
  }
}

// One-time submission of every live URL (runs on the first public request after deploy).
let booted = false;
export async function indexNowBootstrap(env, siteUrl) {
  if (booted) return;
  booted = true;
  if (await setting(env, "indexnow_bootstrapped_v2")) return;
  await setSetting(env, "indexnow_bootstrapped_v2", new Date().toISOString());
  const { results } = await env.DB.prepare(`SELECT path FROM items WHERE (${LIVE}) AND noindex = 0`).all();
  const res = await pingIndexNow(env, siteUrl, results.map((r) => r.path));
  await setSetting(env, "indexnow_last", JSON.stringify({ at: new Date().toISOString(), ...res }));
}
