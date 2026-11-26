import { LIVE, hydrate } from "./db.js";
import { esc } from "./util.js";

export async function sitemap(env, s) {
  const { results } = await env.DB.prepare(`SELECT path, type, updated_at, noindex, canonical FROM items WHERE (${LIVE}) AND noindex = 0 ORDER BY type, path`).all();
  const prio = (r) => (r.path === "/" ? "1.0" : r.type === "service" ? "0.9" : r.type === "post" ? "0.8" : r.type === "case" ? "0.6" : "0.7");
  const urls = results.filter((r) => !r.canonical).map((r) =>
    `  <url><loc>${esc(s.site_url + r.path)}</loc><lastmod>${(r.updated_at || "").slice(0, 10)}</lastmod><priority>${prio(r)}</priority></url>`).join("\n");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=600" } });
}

export function robots(s) {
  const body = `User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: Googlebot
Allow: /
Disallow: /admin

User-agent: Bingbot
Allow: /
Disallow: /admin

User-agent: OAI-SearchBot
Allow: /

User-agent: ChatGPT-User
Allow: /

User-agent: PerplexityBot
Allow: /
${s.robots_extra ? "\n" + s.robots_extra.trim() + "\n" : ""}
Sitemap: ${s.site_url}/sitemap.xml
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=600" } });
}

export async function llms(env, s) {
  const { results } = await env.DB.prepare(`SELECT * FROM items WHERE (${LIVE}) AND noindex = 0`).all();
  const rows = results.map(hydrate);
  const by = (t) => rows.filter((r) => r.type === t);
  const line = (r) => `- [${r.data.name || r.title}](${s.site_url}${r.path})${r.meta_description ? ": " + r.meta_description : ""}`;
  const pages = rows.filter((r) => r.type === "page" || r.type === "home");
  const txt = [`# ${s.site_name}`, "", `> ${s.llms_intro || ""}`, "", "## Xidmətlər", ...by("service").map(line), "", "## Bloq", ...by("post").map(line),
    "", "## Keyslər", ...by("case").map(line), "", "## Səhifələr", ...pages.map(line), ""].join("\n");
  return new Response(txt, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=600" } });
}
