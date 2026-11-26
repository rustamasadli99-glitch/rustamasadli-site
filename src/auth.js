const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const COOKIE = "rs_admin";
const DAYS = 14;

async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function pbkdf2(password, saltB64, iterations = 100000) {
  const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return b64u(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}

export async function hashPassword(password) {
  const salt = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  return `pbkdf2$100000$${salt}$${await pbkdf2(password, salt)}`;
}

async function settingsRow(env, key) {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first();
  return r ? r.value : "";
}

export async function checkPassword(env, password) {
  const stored = await settingsRow(env, "admin_password_hash");
  if (stored) {
    const [, it, salt, hash] = stored.split("$");
    return safeEqual(await pbkdf2(password, salt, Number(it)), hash);
  }
  return !!env.ADMIN_PASSWORD && safeEqual(String(password), env.ADMIN_PASSWORD);
}

async function secret(env) {
  return (env.SESSION_SECRET || env.ADMIN_PASSWORD || "dev-secret") + "|" + (await settingsRow(env, "session_epoch"));
}

export async function issueCookie(env) {
  const exp = Date.now() + DAYS * 864e5;
  const sig = await hmac(await secret(env), String(exp));
  return `${COOKIE}=${exp}.${sig}; Path=/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${DAYS * 86400}`;
}
export const clearCookie = () => `${COOKIE}=; Path=/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export async function isAuthed(req, env) {
  const m = (req.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9]+)\\.([A-Za-z0-9_-]+)`));
  if (!m || Number(m[1]) < Date.now()) return false;
  return safeEqual(await hmac(await secret(env), m[1]), m[2]);
}

export async function tooManyAttempts(env, ip) {
  const since = Date.now() - 15 * 60e3;
  await env.DB.prepare("DELETE FROM login_attempts WHERE ts < ?").bind(since).run();
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ?").bind(ip).first();
  return r.n >= 8;
}
export const recordFail = (env, ip) => env.DB.prepare("INSERT INTO login_attempts (ip, ts) VALUES (?, ?)").bind(ip, Date.now()).run();
