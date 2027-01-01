import { esc, stripTags, slugify, readingMinutes, azDate } from "./util.js";
import { listItems } from "./db.js";

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700;800&family=Noto+Sans:wght@400;500;600&display=swap">`;

// Footer copyright year follows the current year in Baku (UTC+4).
function footerYear(html) {
  const year = new Date(Date.now() + 4 * 3600 * 1000).getUTCFullYear();
  return html.replace(/(©|&copy;)(\s*)20\d\d/g, (m, sign, gap) => sign + gap + year);
}

export const abs = (s, url) => (!url ? "" : /^https?:\/\//.test(url) ? url : s.site_url.replace(/\/$/, "") + (url.startsWith("/") ? url : "/" + url));
const logoSrc = (f) => (f.startsWith("/") || /^https?:/.test(f) ? f : `/logos/${f.replace(/\.png$/, ".webp")}`);

/* ---------- small blocks ---------- */
export const faqHTML = (list) => (list || []).map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join("");
const chips = (arr) => (arr || []).map((x) => `<span class="chip">${esc(x)}</span>`).join("");
const kpis = (arr) => (arr || []).map(([v, l]) => `<div class="kpi"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("");

function rowsHTML(services, except) {
  return services.map((s, i) => s.id === except ? "" : `
    <a class="row" href="${s.path}">
      <span class="num">0${i + 1}</span>
      <h3>${esc(s.data.name || s.title)}</h3>
      <p>${esc(s.data.short || "")}</p>
      <span class="arrow">Ətraflı →</span>
    </a>`).join("");
}
const stepsHTML = (steps) => (steps || []).map(([t, d]) => `<div class="step"><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join("");
function sliderHTML(logos) {
  const one = (hidden) => (logos || []).map((l) => `<div class="logo-card"${hidden ? ' aria-hidden="true"' : ""}><img${l.sq ? ' class="sq"' : ""} src="${esc(logoSrc(l.f))}" alt="${hidden ? "" : esc(l.n)}" decoding="async"></div>`).join("");
  return `<div class="slider-track">${one(false)}${one(true)}</div>`;
}
export function caseCard(c) {
  const d = c.data;
  return `<a class="case" href="${c.path}">
    <div class="case-top"><span class="case-tag">${esc(d.sector)}</span><small>${esc(d.period)}</small></div>
    <p class="case-client">${esc(d.company)}</p>
    <h3>${esc(c.title)}</h3>
    <p>${esc(d.summary)}</p>
    <div class="kpis">${kpis(d.kpis)}</div>
    <div class="chips">${chips(d.channels)}</div>
    <span class="arrow">Keysi oxu →</span>
  </a>`;
}
function coverPicture(d, alt, cls, sizes, eager) {
  if (!d.cover) return "";
  const img = `<img src="${esc(d.cover)}" alt="${esc(alt)}" width="1200" height="630"${eager ? ' fetchpriority="high"' : ""} decoding="async">`;
  if (d.cover_webp) return `<picture${cls ? ` class="${cls}"` : ""}><source srcset="${esc(d.cover_webp)}-600.webp 600w, ${esc(d.cover_webp)}.webp 1200w" sizes="${sizes}" type="image/webp">${img}</picture>`;
  return cls ? `<picture class="${cls}">${img}</picture>` : img;
}
function postCard(p) {
  const d = p.data;
  const img = coverPicture(d, d.cover_alt || p.title, "post-thumb", "(max-width: 760px) 100vw, 360px");
  return `<a class="post${img ? " has-img" : ""}" href="${p.path}">${img}
    <span class="tag">${esc(d.category || "Bloq")}</span>
    <h3>${esc(p.title)}</h3>
    <p>${esc(d.excerpt || "")}</p>
    <div class="meta"><span>${readingMinutes(p.body_html)} dəq oxuma</span></div>
  </a>`;
}

/* ---------- dynamic tokens inside page bodies ---------- */
async function fillTokens(env, s, item, html) {
  const need = (t) => html.includes(`{{${t}}}`);
  const services = need("home-rows") || need("svc-rows") ? await listItems(env, "service") : [];
  const cases = need("home-cases") || need("cases") ? await listItems(env, "case") : [];
  const posts = need("home-posts") || need("blog-posts") || need("filters") ? await listItems(env, "post") : [];
  const cats = ["Hamısı", ...new Set(posts.map((p) => p.data.category || "Bloq"))];
  const map = {
    "home-rows": () => rowsHTML(services),
    "svc-rows": () => rowsHTML(services),
    "home-steps": () => stepsHTML(s.steps),
    "home-faq": () => faqHTML(item.faq),
    "home-slider": () => sliderHTML(s.logos),
    "portfolio-slider": () => sliderHTML(s.logos),
    "home-cases": () => cases.slice(0, 2).map(caseCard).join(""),
    "cases": () => cases.map(caseCard).join(""),
    "home-posts": () => posts.slice(0, 3).map(postCard).join(""),
    "blog-posts": () => posts.map(postCard).join("") || `<p class="muted">Tezliklə yeni yazılar.</p>`,
    "filters": () => cats.map((c, i) => `<button type="button" aria-pressed="${i === 0}" data-cat="${esc(c)}">${esc(c)}</button>`).join(""),
    "faq": () => faqHTML(item.faq),
  };
  return html.replace(/\{\{([a-z-]+)\}\}/g, (m, t) => (map[t] ? map[t]() : m));
}

/* ---------- page bodies ---------- */
export async function renderService(env, s, item) {
  const d = item.data;
  const services = await listItems(env, "service");
  const allCases = await listItems(env, "case");
  const related = (d.cases || []).map((k) => allCases.find((c) => c.key === k || c.path === k)).filter(Boolean);
  const list = (arr) => `<ul class="ticks">${(arr || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
  const name = d.name || item.title;
  const slug = item.key || item.path.replace(/\//g, "");
  return `
    <section class="svc-hero">
      <div class="wrap">
        <nav class="breadcrumbs" aria-label="Naviqasiya yolu"><a href="/">Ana səhifə</a><span>/</span><a href="/xidmetler/">Xidmətlər</a><span>/</span><span>${esc(name)}</span></nav>
        <h1 style="margin-top:18px">${esc(item.title)}</h1>
        ${(d.lead || []).map((p, i) => `<p class="lead"${i ? ' style="margin-top:12px"' : ""}>${esc(p)}</p>`).join("")}
        <div class="actions">
          <a class="btn btn-primary" href="/elaqe/?xidmet=${esc(slug)}">Pulsuz konsultasiya al</a>
          <a class="btn btn-ghost" href="/portfolio/">Keyslərə bax</a>
        </div>
      </div>
    </section>
    <section class="block"><div class="wrap">
      <div class="section-head"><div class="stack" style="gap:10px"><p class="eyebrow">Xidmətə daxildir</p><h2>${esc(name)}nə nələr daxildir</h2></div></div>
      <div class="includes">${(d.includes || []).map(([t, x]) => `<div class="include"><h3>${esc(t)}</h3><p>${esc(x)}</p></div>`).join("")}</div>
    </div></section>
    <section class="block"><div class="wrap two-col">
      <div class="stack" style="gap:14px"><h2>Kimlər üçündür</h2>${list(d.forWhom)}</div>
      <div class="stack" style="gap:14px"><h2>Qiymət nədən asılıdır</h2>${list(d.pricing)}<p class="muted">Konsultasiyadan sonra işin həcminə uyğun konkret təklif göndərirəm.</p></div>
    </div></section>
    <section class="block"><div class="wrap">
      <div class="section-head"><div class="stack" style="gap:10px"><p class="eyebrow">İş prosesi</p><h2>Necə işləyirik</h2></div></div>
      <div class="steps">${stepsHTML(s.steps)}</div>
    </div></section>
    ${related.length ? `<section class="block"><div class="wrap">
      <div class="section-head"><div class="stack" style="gap:10px"><p class="eyebrow">Nəticələr</p><h2>Bu sahədə gördüyüm işlər</h2></div><a class="btn btn-ghost" href="/portfolio/">Bütün keyslər</a></div>
      <div class="cases">${related.map(caseCard).join("")}</div>
    </div></section>` : ""}
    ${(item.faq || []).length ? `<section class="block"><div class="wrap">
      <div class="section-head"><div class="stack" style="gap:10px"><p class="eyebrow">Suallar</p><h2>${esc(name)} haqqında tez-tez verilən suallar</h2></div></div>
      <div class="faq">${faqHTML(item.faq)}</div>
    </div></section>` : ""}
    <section class="block"><div class="wrap">
      <div class="section-head"><div class="stack" style="gap:10px"><p class="eyebrow">Digər xidmətlər</p><h2>Bunlar da lazım ola bilər</h2></div></div>
      <div class="rows">${services.map((o, i) => (o.id === item.id ? "" : `<a class="row" href="${o.path}"><span class="num">0${i + 1}</span><h3>${esc(o.data.name || o.title)}</h3><p>${esc(o.data.short || "")}</p><span class="arrow">Ətraflı →</span></a>`)).join("")}</div>
    </div></section>`;
}

export async function renderCase(env, s, item) {
  const c = item.data;
  const paras = (arr) => (arr || []).map((t) => `<p>${esc(t)}</p>`).join("");
  const others = (await listItems(env, "case")).filter((x) => x.id !== item.id).slice(0, 2);
  const images = c.images || (c.image ? [[c.image, c.imageAlt]] : []);
  return `
  <article class="case-page">
    <section class="svc-hero"><div class="wrap">
      <nav class="breadcrumbs" aria-label="Naviqasiya yolu"><a href="/">Ana səhifə</a><span>/</span><a href="/portfolio/">Portfolio</a><span>/</span><span>${esc(c.sector)}</span></nav>
      <div class="head"><span class="case-tag">${esc(c.sector)}</span><span>${esc(c.company)} · ${esc(c.period)}</span></div>
      <h1>${esc(item.title)}</h1>
      <p class="lead">${esc(c.summary)}</p>
      <div class="kpis">${kpis(c.kpis)}</div>
    </div></section>
    <section class="block"><div class="wrap"><div class="case-body">
      <div class="prose">
        <h2>Tapşırıq</h2>${paras(c.task)}
        <h2>Nə etdik</h2><ul>${(c.did || []).map((t) => `<li>${t}</li>`).join("")}</ul>
        ${c.funnel && c.funnel.length ? `<h2>Satış qıfı</h2><p class="muted">Mərhələlər arasındakı konversiya, yanvar-sentyabr aylarının ən aşağı və ən yüksək göstəricisi.</p><div class="funnel">${c.funnel.map(([n, r], i) => `${i ? `<span class="funnel-rate">${esc(r)} →</span>` : ""}<span class="funnel-step">${esc(n)}</span>`).join("")}</div>` : ""}
        <h2>Nəticə</h2>${paras(c.result)}${c.resultList && c.resultList.length ? `<ul>${c.resultList.map((t) => `<li>${t}</li>`).join("")}</ul>` : ""}
      </div>
      <aside class="case-side">
        ${images.map(([src, alt]) => `<img src="${esc(src)}" alt="${esc(alt || "")}" loading="lazy">`).join("")}
        ${c.role ? `<div class="role">${esc(c.role)}</div>` : ""}
        <div class="include"><h3>Kanallar</h3><div class="chips">${chips(c.channels)}</div></div>
        <a class="btn btn-primary" href="/elaqe/">Oxşar layihə üçün müraciət et</a>
      </aside>
    </div></div></section>
    ${others.length ? `<section class="block"><div class="wrap">
      <div class="section-head"><div class="stack" style="gap:10px"><p class="eyebrow">Digər keyslər</p><h2>Bunlara da baxın</h2></div><a class="btn btn-ghost" href="/portfolio/">Bütün keyslər</a></div>
      <div class="cases">${others.map(caseCard).join("")}</div>
    </div></section>` : ""}
  </article>`;
}

/* Adds ids to h2/h3 and builds a table of contents placed before the first h2. */
export function withToc(html, minHeadings = 3) {
  const used = new Set();
  const toc = [];
  const out = html.replace(/<h([23])([^>]*)>([\s\S]*?)<\/h\1>/gi, (m, lvl, attrs, inner) => {
    let id = (attrs.match(/\sid="([^"]+)"/) || [])[1];
    if (!id) {
      let base = slugify(stripTags(inner)) || "bolme", n = base, i = 2;
      while (used.has(n)) n = `${base}-${i++}`;
      id = n; attrs += ` id="${id}"`;
    }
    used.add(id);
    if (lvl === "2") toc.push([id, stripTags(inner)]);
    return `<h${lvl}${attrs}>${inner}</h${lvl}>`;
  });
  if (toc.length < minHeadings) return out;
  const nav = `<nav class="toc" aria-label="Mündəricat"><h2>Mündəricat</h2><ol>${toc.map(([id, t]) => `<li><a href="#${id}">${esc(t)}</a></li>`).join("")}</ol></nav>`;
  const i = out.search(/<h2[\s>]/i);
  return i < 0 ? out : out.slice(0, i) + nav + "\n" + out.slice(i);
}

export async function renderPost(env, s, item) {
  const d = item.data;
  const updated = item.updated_at && item.updated_at > (item.published_at || "") ? item.updated_at : item.published_at;
  const faq = item.faq || [];
  const cta = d.cta && d.cta.title ? d.cta : null;
  const body = withToc((item.body_html || "") + (faq.length ? `\n<h2 id="faq">Tez-tez verilən suallar</h2>` : ""));
  return `<div data-view="${esc(item.key || "post")}" class="active">
  <article class="article"><div class="wrap"><div class="prose">
    <nav class="breadcrumbs" aria-label="Naviqasiya yolu"><a href="/">Ana səhifə</a><span>/</span><a href="/bloq/">Bloq</a><span>/</span><span>${esc(d.category || "Bloq")}</span></nav>
    <h1>${esc(item.title)}</h1>
    <div class="meta" style="margin:0 0 28px"><span class="tag">${esc(d.category || "Bloq")}</span><span><a href="/haqqimda/">Rüstəm Əsədli</a></span><span>${readingMinutes(item.body_html)} dəq oxuma</span><span>Yenilənib: ${azDate(updated)}</span></div>
    ${d.cover ? `<figure class="post-cover">${coverPicture(d, d.cover_alt || item.title, "", "(max-width: 760px) 100vw, 720px", true)}</figure>` : ""}
    ${body}
    ${faq.length ? `<div class="faq">${faqHTML(faq)}</div>` : ""}
    ${cta ? `<div class="callout"><h3>${esc(cta.title)}</h3><p>${esc(cta.text)}</p><a class="btn btn-primary" href="${esc(cta.link || "/elaqe/")}">${esc(cta.button || "Əlaqə saxla")}</a></div>` : ""}
    ${authorBox(s)}
  </div></div></article>${await relatedPosts(env, item)}</div>`;
}

const AUTHOR_BIO = "Rəqəmsal marketinq sahəsində 5 ilə yaxın təcrübəm var və hazırda Endovia-da rəqəmsal marketinq komandasına rəhbərlik edirəm. Bizneslər üçün marketinq strategiyası hazırlayır, reklam, SEO, kontent və analitikanı satışa xidmət edən vahid sistem kimi qururam. Telekom, səhiyyə, təhsil, qida və e-ticarət sahələrində brendlərin böyüməsində iştirak etmişəm. Bu bloqda real layihələrdə sınaqdan keçirdiyim yanaşmaları paylaşıram.";

function authorBox(s) {
  const bio = s.author_bio || AUTHOR_BIO;
  const role = s.author_role || "Rəqəmsal marketinq mütəxəssisi";
  return `<aside class="author-box" aria-label="Müəllif haqqında"><picture><source srcset="/img/rustam-esedli-avatar.webp" type="image/webp"><img src="/img/rustam-esedli-avatar.jpg" alt="Rüstəm Əsədli" width="80" height="80" loading="lazy" decoding="async"></picture><div><p class="ab-name">Rüstəm Əsədli</p><p class="ab-role">${esc(role)}</p><p class="ab-text">${esc(bio)}</p><div class="ab-links"><a href="/haqqimda/">Haqqımda</a><a href="https://www.linkedin.com/in/rstmasadli99/" target="_blank" rel="noopener">LinkedIn</a></div></div></aside>`;
}

async function relatedPosts(env, item) {
  let posts = [];
  try { posts = (await listItems(env, "post")).filter((p) => p.id !== item.id && p.path !== item.path); } catch { return ""; }
  if (!posts.length) return "";
  const cat = (item.data && item.data.category) || "";
  const same = posts.filter((p) => (p.data.category || "") === cat);
  const rest = posts.filter((p) => (p.data.category || "") !== cat);
  const pick = [...same, ...rest].slice(0, 3);
  return `<section class="block related-posts" aria-labelledby="related-h"><div class="wrap">
    <div class="section-head"><h2 id="related-h">Oxşar yazılar</h2><a href="/bloq/">Bütün yazılar →</a></div>
    <div class="posts">${pick.map(postCard).join("")}</div>
  </div></section>`;
}

export async function renderMain(env, s, item) {
  if (item.type === "service") return `<div data-view="service" class="active"><div id="service-view">${await renderService(env, s, item)}</div></div>`;
  if (item.type === "case") return `<div data-view="case" class="active"><div id="case-view">${await renderCase(env, s, item)}</div></div>`;
  if (item.type === "post") return renderPost(env, s, item);
  return `<div data-view="${esc(item.key || "page")}" class="active">${await fillTokens(env, s, item, item.body_html || "")}</div>`;
}

/* ---------- head, structured data, layout ---------- */
function jsonLd(s, item, url) {
  const graph = [];
  const crumbs = [{ name: "Ana səhifə", url: s.site_url + "/" }];
  const d = item.data || {};
  if (item.type === "service") {
    crumbs.push({ name: "Xidmətlər", url: s.site_url + "/xidmetler/" }, { name: d.name || item.title, url });
    graph.push({ "@type": "Service", name: d.name || item.title, description: item.meta_description, url, provider: { "@id": s.site_url + "/#person" }, areaServed: { "@type": "Country", name: "Azərbaycan" } });
  } else if (item.type === "post") {
    crumbs.push({ name: "Bloq", url: s.site_url + "/bloq/" }, { name: item.title, url });
    const a = { "@type": "BlogPosting", headline: item.title, description: item.meta_description, url, mainEntityOfPage: url, inLanguage: "az",
      datePublished: item.published_at, dateModified: item.updated_at || item.published_at, author: { "@id": s.site_url + "/#person" }, publisher: { "@id": s.site_url + "/#person" } };
    const img = item.og_image || d.cover || s.default_og_image;
    if (img) a.image = abs(s, img);
    if (d.category) a.articleSection = d.category;
    const words = stripTags(item.body_html || "").split(/\s+/).filter(Boolean).length;
    if (words) a.wordCount = words;
    if (item.focus_keyword) a.keywords = item.focus_keyword;
    graph.push(a);
  } else if (item.type === "case") {
    crumbs.push({ name: "Portfolio", url: s.site_url + "/portfolio/" }, { name: item.title, url });
    const c = { "@type": "Article", headline: item.title, description: item.meta_description, url, mainEntityOfPage: url, inLanguage: "az",
      datePublished: item.published_at, dateModified: item.updated_at || item.published_at, author: { "@id": s.site_url + "/#person" }, publisher: { "@id": s.site_url + "/#person" } };
    if (d.sector) c.about = d.sector;
    const cimg = item.og_image || (d.images && d.images[0] && d.images[0][0]) || s.default_og_image;
    if (cimg) c.image = abs(s, cimg);
    graph.push(c);
  } else if (item.path === "/") {
    graph.push({ "@type": "WebSite", "@id": s.site_url + "/#website", name: s.site_name || "Rüstəm Əsədli", alternateName: ["Rustam Asadli", "rustamasadli.az"], url: s.site_url + "/", inLanguage: "az", publisher: { "@id": s.site_url + "/#person" } });
  } else if (item.path.indexOf("/aletler/") === 0 && item.path !== "/aletler/") {
    crumbs.push({ name: "Alətlər", url: s.site_url + "/aletler/" }, { name: d.name || item.title, url });
    graph.push({ "@type": "WebApplication", name: d.name || item.title, description: item.meta_description, url, inLanguage: "az", applicationCategory: d.app_category || "UtilitiesApplication", operatingSystem: "Any", browserRequirements: "Requires JavaScript", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "AZN" }, author: { "@id": s.site_url + "/#person" } });
  } else {
    crumbs.push({ name: item.title, url });
    if (item.path === "/haqqimda/") graph.push({ "@type": "ProfilePage", name: item.title, url, inLanguage: "az", dateModified: item.updated_at, mainEntity: { "@id": s.site_url + "/#person" } });
  }
  if (crumbs.length > 1) graph.push({ "@type": "BreadcrumbList", itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.url })) });
  if ((item.faq || []).length) graph.push({ "@type": "FAQPage", mainEntity: item.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: stripTags(a) } })) });
  return graph.length ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>` : "";
}

function tracking(s) {
  let h = "";
  if (s.gtm_id) h += `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer',${JSON.stringify(s.gtm_id)});</script>`;
  if (s.ga4_id && !s.gtm_id) h += `<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(s.ga4_id)}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(s.ga4_id)});</script>`;
  if (s.meta_pixel_id) h += `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${JSON.stringify(s.meta_pixel_id)});fbq('track','PageView');</script>`;
  return h;
}

const QR_BAR = "<div class=\"qr-bar\" id=\"qr-bar\" hidden>\n  <div class=\"wrap\">\n    <a class=\"qr-bar-link\" href=\"/aletler/qr-kod-generator/\">\n      <span class=\"qr-bar-ico\" aria-hidden=\"true\"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>\n      <span class=\"qr-bar-new\">Yeni</span>\n      <span class=\"qr-bar-txt\"><span class=\"qr-bar-d\">Saytımızda <b>pulsuz QR kod</b> yarada bilərsiniz</span><span class=\"qr-bar-m\"><b>Pulsuz QR kod</b> generator</span></span>\n      <span class=\"qr-bar-cta\"><span class=\"qr-bar-d\">QR kod yarat</span><span class=\"qr-bar-m\">Yarat</span></span>\n    </a>\n    <button class=\"qr-bar-x\" type=\"button\" aria-label=\"Bağla\">×</button>\n  </div>\n</div>";

export function layout(s, item, main, { status = 200, preview = false } = {}) {
  const url = s.site_url + item.path;
  const title = item.meta_title || item.title || s.site_name;
  const desc = item.meta_description || "";
  const robots = item.noindex || status !== 200 || preview ? "noindex, follow" : "index, follow, max-image-preview:large";
  const og = abs(s, item.og_image || (item.data && item.data.cover) || s.default_og_image);
  const canonical = item.canonical ? abs(s, item.canonical) : url;
  const isPost = item.type === "post";
  return `<!DOCTYPE html>
<html lang="az">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="${robots}">
${status === 200 ? `<link rel="canonical" href="${esc(canonical)}">` : ""}
<meta property="og:type" content="${isPost ? "article" : "website"}">
<meta property="og:locale" content="az_AZ">
<meta property="og:site_name" content="${esc(s.site_name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(og)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(og)}">
${isPost && item.published_at ? `<meta property="article:published_time" content="${esc(item.published_at)}"><meta property="article:author" content="Rüstəm Əsədli">` : ""}
<meta name="theme-color" content="#1F4BFF">
${s.google_verification ? `<meta name="google-site-verification" content="${esc(s.google_verification)}">` : ""}
${s.bing_verification ? `<meta name="msvalidate.01" content="${esc(s.bing_verification)}">` : ""}
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
${FONTS}
<link rel="stylesheet" href="/assets/site.css?v=12">
${s.person_jsonld ? `<script type="application/ld+json">${s.person_jsonld}</script>` : ""}
${status === 200 ? jsonLd(s, item, url) : ""}
${preview ? "" : tracking(s)}
${s.head_extra || ""}
</head>
<body>${s.gtm_id ? `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${esc(s.gtm_id)}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>` : ""}
${preview ? `<div style="position:sticky;top:0;z-index:99;background:#FFB020;color:#0E1726;text-align:center;padding:8px;font:600 14px system-ui">Önizləmə: bu versiya hələ yayımlanmayıb</div>` : ""}
${item.path === "/aletler/qr-kod-generator/" || status !== 200 ? "" : QR_BAR}
${s.header_html || ""}
<main id="main">${main}</main>
${footerYear(s.footer_html || "")}
<script src="/assets/site.js?v=8" defer></script>
</body>
</html>`;
}

export function notFoundItem() {
  return { type: "page", key: "404", path: "/404/", title: "Bu səhifə tapılmadı", meta_title: "Səhifə tapılmadı", meta_description: "Axtardığınız səhifə tapılmadı.", faq: [], data: {}, noindex: true };
}
export const notFoundMain = `<div data-view="404" class="active"><section class="svc-hero"><div class="wrap stack" style="gap:18px;max-width:640px">
  <p class="eyebrow">404</p><h1>Bu səhifə tapılmadı</h1>
  <p class="lead">Axtardığınız səhifə silinib və ya ünvanı dəyişib. Aşağıdakı bölmələrdən birinə keçə bilərsiniz.</p>
  <div class="actions"><a class="btn btn-primary" href="/">Ana səhifə</a><a class="btn btn-ghost" href="/xidmetler/">Xidmətlər</a><a class="btn btn-ghost" href="/bloq/">Bloq</a></div>
</div></section></div>`;
