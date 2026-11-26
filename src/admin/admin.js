/* rustamasadli.az admin panel */
(function () {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const app = $("#app");
  const TYPES = { post: "Bloq yazıları", service: "Xidmətlər", case: "Keyslər", page: "Səhifələr" };
  const ONE = { post: "yazı", service: "xidmət", case: "keys", page: "səhifə", home: "səhifə" };
  const STATUS = { published: "Dərc olunub", draft: "Qaralama", scheduled: "Planlaşdırılıb" };
  const SUB_ST = ["Yeni", "Əlaqə saxlanıldı", "Müştəri oldu", "Uyğun deyil"];
  const SITE = location.origin;
  let dirty = false, editor = null, current = null, options = null;

  /* ---------- helpers ---------- */
  async function api(path, opts = {}) {
    const o = { method: opts.method || "GET", headers: { "X-RS": "1" } };
    if (opts.body instanceof FormData) o.body = opts.body;
    else if (opts.body !== undefined) { o.body = JSON.stringify(opts.body); o.headers["Content-Type"] = "application/json"; }
    const r = await fetch("/admin/api" + path, o);
    let data = null;
    try { data = await r.json(); } catch { data = {}; }
    if (r.status === 401 && path !== "/login") { renderLogin(); throw new Error("auth"); }
    if (!r.ok) throw new Error(data.error || "Xəta baş verdi");
    return data;
  }
  function toast(msg, err) {
    const t = document.createElement("div");
    t.className = "toast" + (err ? " err" : ""); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), err ? 5000 : 2600);
  }
  const fail = (e) => { if (e.message !== "auth") toast(e.message, true); };
  const fmt = (iso) => { if (!iso) return ""; const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T") + "Z"); return d.toLocaleString("az-AZ", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
  const lower = (s) => String(s || "").toLocaleLowerCase("az");
  const slugify = (s) => String(s || "").replace(/[əƏ]/g, "e").replace(/[ıIİ]/g, "i").replace(/[öÖ]/g, "o").replace(/[üÜ]/g, "u").replace(/[ğĞ]/g, "g").replace(/[şŞ]/g, "s").replace(/[çÇ]/g, "c")
    .toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  const toLocalInput = (iso) => { if (!iso) return ""; const d = new Date(iso); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  window.addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- shell ---------- */
  function shell(active, title, actions, body) {
    app.innerHTML = `<div class="app">
      <nav class="side">
        <div class="brand"><span>RA</span> SEO Panel</div>
        <a href="#/" class="${active === "dash" ? "on" : ""}">📊 İdarə paneli</a>
        <div class="grp">Məzmun</div>
        <a href="#/list/post" class="${active === "post" ? "on" : ""}">✍️ Bloq yazıları</a>
        <a href="#/list/service" class="${active === "service" ? "on" : ""}">🧩 Xidmətlər</a>
        <a href="#/list/case" class="${active === "case" ? "on" : ""}">📁 Keyslər</a>
        <a href="#/list/page" class="${active === "page" ? "on" : ""}">📄 Səhifələr</a>
        <a href="#/media" class="${active === "media" ? "on" : ""}">🖼️ Şəkillər</a>
        <div class="grp">SEO</div>
        <a href="#/redirects" class="${active === "redirects" ? "on" : ""}">↪️ Yönləndirmələr</a>
        <a href="#/notfound" class="${active === "notfound" ? "on" : ""}">⚠️ 404 xətaları</a>
        <a href="#/settings" class="${active === "settings" ? "on" : ""}">⚙️ Parametrlər</a>
        <div class="grp">Müştərilər</div>
        <a href="#/submissions" class="${active === "subs" ? "on" : ""}">📥 Müraciətlər <span class="badge" id="subs-badge" hidden></span></a>
        <div class="bottom">
          <a href="/" target="_blank" rel="noopener">🌐 Sayta bax</a>
          <a href="#" id="logout">🚪 Çıxış</a>
        </div>
      </nav>
      <div class="main">
        <div class="top"><h1>${title}</h1><div class="acts">${actions || ""}</div></div>
        <div class="page">${body}</div>
      </div></div>`;
    $("#logout").onclick = async (e) => { e.preventDefault(); await api("/logout", { method: "POST" }).catch(() => {}); renderLogin(); };
    api("/dashboard").then((d) => { const b = $("#subs-badge"); if (b && d.newSubs) { b.hidden = false; b.textContent = d.newSubs; } }).catch(() => {});
  }

  function renderLogin() {
    dirty = false;
    app.innerHTML = `<div class="login"><form class="card" id="lf">
      <div class="brand" style="color:var(--ink);padding:0 0 18px"><span style="color:#fff">RA</span> SEO Panel</div>
      <div class="field"><label for="pw">Şifrə</label><input class="in" type="password" id="pw" autocomplete="current-password" autofocus required></div>
      <button class="btn pri" style="width:100%;justify-content:center">Daxil ol</button>
      <p class="muted small" id="lerr" style="margin:12px 0 0"></p></form></div>`;
    $("#lf").onsubmit = async (e) => {
      e.preventDefault();
      try { await api("/login", { method: "POST", body: { password: $("#pw").value } }); route(); }
      catch (err) { $("#lerr").textContent = err.message; $("#lerr").style.color = "var(--bad)"; }
    };
  }

  /* ---------- router ---------- */
  async function route() {
    if (dirty && !confirm("Yadda saxlanmamış dəyişikliklər itəcək. Davam edilsin?")) { history.back(); return; }
    dirty = false;
    if (editor) { try { editor.remove(); } catch {} editor = null; }
    const h = location.hash.replace(/^#/, "") || "/";
    const parts = h.split("/").filter(Boolean);
    try {
      if (!parts.length) return await viewDash();
      if (parts[0] === "list") return await viewList(parts[1] || "post");
      if (parts[0] === "edit") return await viewEdit(Number(parts[1]));
      if (parts[0] === "new") return await viewEdit(0, parts[1] || "post");
      if (parts[0] === "media") return await viewMedia();
      if (parts[0] === "redirects") return await viewRedirects();
      if (parts[0] === "notfound") return await viewNotFound();
      if (parts[0] === "submissions") return await viewSubs();
      if (parts[0] === "settings") return await viewSettings();
      return await viewDash();
    } catch (e) { fail(e); }
  }
  window.addEventListener("hashchange", route);

  /* ---------- dashboard ---------- */
  async function viewDash() {
    const d = await api("/dashboard");
    const c = d.counts;
    shell("dash", "İdarə paneli", `<a class="btn pri" href="#/new/post">+ Yeni yazı</a>`, `
      <div class="grid g4">
        <a class="card stat" href="#/list/post"><b>${c.post || 0}</b><span>Bloq yazısı</span></a>
        <a class="card stat" href="#/list/service"><b>${c.service || 0}</b><span>Xidmət</span></a>
        <a class="card stat" href="#/list/case"><b>${c.case || 0}</b><span>Keys</span></a>
        <a class="card stat" href="#/submissions"><b>${d.newSubs}</b><span>Yeni müraciət</span></a>
      </div>
      <div class="grid g2" style="margin-top:16px">
        <div class="card"><h2>SEO problemləri (${d.issues.length})</h2>
          ${d.issues.length ? `<table class="t"><tbody>${d.issues.slice(0, 12).map((x) => `<tr><td><a href="#/edit/${x.id}">${esc(x.title)}</a><div class="muted small mono">${esc(x.path)}</div></td><td><ul class="issues">${x.issues.map((i) => `<li>${esc(i)}</li>`).join("")}</ul></td></tr>`).join("")}</tbody></table>` : `<p class="muted">Əla, əsas SEO sahələrində problem yoxdur. ✅</p>`}
        </div>
        <div class="grid" style="align-content:start">
          <div class="card"><h2>Son müraciətlər</h2>${d.subs.length ? d.subs.map((s) => `<div style="padding:8px 0;border-bottom:1px solid #EEF0F5"><b>${esc(s.name)}</b> <span class="pill">${esc(s.status)}</span><div class="muted small">${esc(s.service || "")} · ${fmt(s.created_at)}</div></div>`).join("") : `<p class="muted">Hələ müraciət yoxdur.</p>`}<p style="margin:10px 0 0"><a href="#/submissions">Hamısına bax →</a></p></div>
          <div class="card"><h2>Diqqət tələb edənlər</h2>
            <p>📝 Qaralama və planlaşdırılmış: <b>${d.drafts}</b></p>
            <p>🖼️ Alt mətni olmayan şəkil: <b>${d.noAlt}</b> ${d.noAlt ? `<a href="#/media">düzəlt →</a>` : ""}</p>
            <p style="margin-bottom:0">⚠️ Ən çox açılan 404 ünvanlar:</p>
            ${d.notfound.length ? `<ul class="small">${d.notfound.map((n) => `<li class="mono">${esc(n.path)} <span class="muted">(${n.hits})</span></li>`).join("")}</ul><a href="#/notfound">Yönləndirmə yarat →</a>` : `<p class="muted small">404 xətası qeydə alınmayıb.</p>`}
          </div>
        </div>
      </div>`);
  }

  /* ---------- content list ---------- */
  async function viewList(type) {
    const rows = (await api("/items")).filter((r) => (type === "page" ? r.type === "page" || r.type === "home" : r.type === type));
    shell(type, TYPES[type], `<a class="btn pri" href="#/new/${type}">+ Yeni ${ONE[type]}</a>`, `
      <div class="flex" style="margin-bottom:14px"><input class="in" id="q" placeholder="Axtar: başlıq və ya URL" style="max-width:340px">
        <select class="in" id="st" style="max-width:180px"><option value="">Bütün statuslar</option>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select>
        <span class="sp"></span>${type === "post" ? `<a class="btn sm" href="#" id="trash">🗑 Silinmiş yazılar</a>` : ""}</div>
      <table class="t"><thead><tr><th>Başlıq</th><th>Status</th><th>SEO</th><th>Yenilənib</th><th></th></tr></thead><tbody id="rows"></tbody></table>`);
    const draw = () => {
      const q = lower($("#q").value), st = $("#st").value;
      const list = rows.filter((r) => (!q || lower(r.title).includes(q) || r.path.includes(q)) && (!st || r.status === st));
      $("#rows").innerHTML = list.map((r) => `<tr>
        <td><a href="#/edit/${r.id}"><b>${esc(r.title)}</b></a><div class="muted small mono">${esc(r.path)}</div>${r.noindex ? `<span class="pill">noindex</span>` : ""}</td>
        <td><span class="pill ${r.status}">${STATUS[r.status]}</span>${r.status === "scheduled" ? `<div class="muted small">${fmt(r.published_at)}</div>` : ""}</td>
        <td>${r.issues.length ? `<ul class="issues">${r.issues.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : `<span style="color:var(--ok)">✓ Qaydasındadır</span>`}</td>
        <td class="muted small">${fmt(r.updated_at)}</td>
        <td style="white-space:nowrap"><a class="btn sm" href="#/edit/${r.id}">Redaktə</a> <a class="btn sm" href="${esc(r.path)}" target="_blank" rel="noopener">Bax</a> <button class="btn sm" data-dup="${r.id}">Dublikat</button> ${r.type === "home" ? "" : `<button class="btn sm dan" data-del="${r.id}">Sil</button>`}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">Heç nə tapılmadı</td></tr>`;
    };
    $("#q").oninput = draw; $("#st").onchange = draw; draw();
    $("#rows").onclick = async (e) => {
      const dup = e.target.closest("[data-dup]"), del = e.target.closest("[data-del]");
      try {
        if (dup) { const r = await api(`/items/${dup.dataset.dup}/duplicate`, { method: "POST" }); location.hash = `#/edit/${r.id}`; }
        if (del) {
          const row = rows.find((x) => x.id === Number(del.dataset.del));
          if (!confirm(`"${row.title}" silinsin?${row.status === "published" ? "\n\nKöhnə ünvan avtomatik olaraq bölmə səhifəsinə 301 ilə yönləndiriləcək." : ""}`)) return;
          const r = await api(`/items/${row.id}`, { method: "DELETE" });
          toast("Silindi" + (r.redirect ? ` · ${row.path} → ${r.redirect}` : "")); viewList(type);
        }
      } catch (err) { fail(err); }
    };
    const tr = $("#trash");
    if (tr) tr.onclick = async (e) => {
      e.preventDefault();
      const list = await api("/deleted");
      modal(`<h2 style="margin-top:0">Silinmiş yazılar</h2>${list.length ? `<table class="t"><tbody>${list.map((x) => `<tr><td><b>${esc(x.title)}</b><div class="muted small mono">${esc(x.path)}</div></td><td class="muted small">${fmt(x.created_at)}</td><td><button class="btn sm" data-res="${x.id}">Bərpa et</button></td></tr>`).join("")}</tbody></table>` : `<p class="muted">Silinmiş yazı yoxdur.</p>`}`, (box, close) => {
        box.onclick = async (ev) => { const b = ev.target.closest("[data-res]"); if (!b) return; try { const r = await api(`/revisions/${b.dataset.res}/restore`, { method: "POST" }); close(); location.hash = `#/edit/${r.id}`; toast("Qaralama kimi bərpa olundu"); } catch (err) { fail(err); } };
      });
    };
  }

  /* ---------- modal + media picker ---------- */
  function modal(html, bind) {
    const m = document.createElement("div");
    m.className = "modal"; m.innerHTML = `<div class="box">${html}</div>`;
    const close = () => m.remove();
    m.addEventListener("click", (e) => { if (e.target === m) close(); });
    document.body.appendChild(m);
    if (bind) bind($(".box", m), close);
    return close;
  }
  function imageSize(file) {
    return new Promise((res) => {
      if (!file.type.startsWith("image/") || file.type === "image/svg+xml") return res({});
      const u = URL.createObjectURL(file), i = new Image();
      i.onload = () => { res({ width: i.naturalWidth, height: i.naturalHeight }); URL.revokeObjectURL(u); };
      i.onerror = () => res({}); i.src = u;
    });
  }
  async function optimize(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1920 / bmp.width);
      if (scale === 1 && file.size < 400 * 1024 && file.type === "image/webp") return file;
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.84));
      if (!blob || blob.size >= file.size) return file;
      return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", { type: "image/webp" });
    } catch { return file; }
  }
  async function upload(file, alt) {
    file = await optimize(file);
    const fd = new FormData();
    const sz = await imageSize(file);
    fd.append("file", file); fd.append("alt", alt || "");
    if (sz.width) { fd.append("width", sz.width); fd.append("height", sz.height); }
    return api("/media", { method: "POST", body: fd });
  }
  function pickMedia() {
    return new Promise(async (resolve) => {
      let list = await api("/media");
      const close = modal(`<div class="flex" style="margin-bottom:14px"><h2 style="margin:0">Şəkil seç</h2><span class="sp"></span><label class="btn pri">+ Yüklə<input type="file" accept="image/*" hidden id="pm-up"></label></div>
        <div class="mgrid" id="pm-grid"></div>`, (box) => {
        const draw = () => { $("#pm-grid", box).innerHTML = list.filter((m) => m.mime.startsWith("image/")).map((m) => `<div class="mcard" data-id="${m.id}"><div class="th" style="background-image:url('/media/${esc(m.key)}')"></div><div class="bd small">${esc(m.alt || "⚠️ alt mətni yoxdur")}</div></div>`).join("") || `<p class="muted">Kitabxana boşdur. Yeni şəkil yükləyin.</p>`; };
        draw();
        $("#pm-grid", box).onclick = (e) => { const c = e.target.closest(".mcard"); if (!c) return; const m = list.find((x) => x.id === Number(c.dataset.id)); close(); resolve({ url: "/media/" + m.key, alt: m.alt }); };
        $("#pm-up", box).onchange = async (e) => {
          const f = e.target.files[0]; if (!f) return;
          const alt = prompt("Şəklin alt mətni (SEO üçün şəkildə nə olduğunu qısa təsvir edin):", "") || "";
          try { const r = await upload(f, alt); close(); resolve({ url: r.url, alt }); } catch (err) { fail(err); }
        };
      });
    });
  }

  /* ---------- repeaters ---------- */
  function repeater(id, rows, cols, opts = {}) {
    // cols: [{k, label, type:'text'|'area'}]
    const wrap = `<div class="rep" id="${id}"></div><button type="button" class="btn sm" data-add="${id}" style="margin-top:8px">+ ${opts.addLabel || "Əlavə et"}</button>`;
    setTimeout(() => {
      const el = $("#" + id);
      const draw = () => {
        el.innerHTML = rows.map((r, i) => `<div class="ri" style="grid-template-columns:${cols.map((c) => c.w || "1fr").join(" ")} auto">${cols.map((c, j) => {
          const v = Array.isArray(r) ? r[j] : r;
          return c.type === "area" ? `<textarea class="in" data-i="${i}" data-j="${j}" rows="${c.rows || 3}" placeholder="${esc(c.label)}">${esc(v)}</textarea>`
            : `<input class="in" data-i="${i}" data-j="${j}" value="${esc(v)}" placeholder="${esc(c.label)}">`;
        }).join("")}<div class="tools"><button type="button" class="iconbtn" data-up="${i}" title="Yuxarı">↑</button><button type="button" class="iconbtn" data-rm="${i}" title="Sil">✕</button></div></div>`).join("") || `<p class="muted small" style="margin:0">Hələ heç nə yoxdur.</p>`;
      };
      draw();
      el.addEventListener("redraw", draw);
      el.oninput = (e) => {
        const t = e.target; if (t.dataset.i == null) return;
        const i = +t.dataset.i, j = +t.dataset.j;
        if (cols.length === 1 && !Array.isArray(rows[i])) rows[i] = t.value; else rows[i][j] = t.value;
        changed();
      };
      el.onclick = (e) => {
        const up = e.target.closest("[data-up]"), rm = e.target.closest("[data-rm]");
        if (up && +up.dataset.up > 0) { const i = +up.dataset.up; [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); changed(); }
        if (rm) { rows.splice(+rm.dataset.rm, 1); draw(); changed(); }
      };
      $(`[data-add="${id}"]`).onclick = () => { rows.push(cols.length === 1 && opts.flat ? "" : cols.map(() => "")); draw(); changed(); };
    });
    return wrap;
  }

  /* ---------- editor ---------- */
  const changed = () => { dirty = true; analyzeSoon(); updateSeoBox(); };

  function blankItem(type) {
    const base = { id: 0, type, title: "", path: "", status: "draft", meta_title: "", meta_description: "", focus_keyword: "", canonical: "", noindex: false, og_image: "", body_html: "", faq: [], data: {} };
    if (type === "post") base.data = { category: "", excerpt: "", cover: "", cover_alt: "", cta: { title: "Bu mövzuda dəstək lazımdır?", text: "Biznesinizə uyğun planı birlikdə hazırlayaq.", button: "Əlaqə saxla", link: "/elaqe/" } };
    if (type === "service") base.data = { name: "", short: "", lead: [""], includes: [], forWhom: [], pricing: [], cases: [], order: 99 };
    if (type === "case") base.data = { company: "", sector: "", period: "", summary: "", kpis: [], channels: [], role: "", task: [], did: [], result: [], resultList: [], order: 99 };
    if (type === "page") base.body_html = `<section class="svc-hero"><div class="wrap">\n  <h1>Başlıq</h1>\n  <p class="lead">Giriş mətni</p>\n</div></section>\n<section class="block"><div class="wrap prose">\n  <p>Mətn</p>\n</div></section>`;
    return base;
  }

  async function viewEdit(id, newType) {
    options = await api("/options");
    const it = id ? await api(`/items/${id}`) : blankItem(newType);
    current = it;
    const d = it.data;
    const type = it.type;
    const isPage = type === "page" || type === "home";
    if (type === "case") { d.resultList = d.resultList || []; d.funnel = d.funnel || []; d.images = d.images || []; d.kpis = d.kpis || []; d.task = d.task || []; d.did = d.did || []; d.result = d.result || []; }
    if (type === "service") { d.lead = d.lead || []; d.includes = d.includes || []; d.forWhom = d.forWhom || []; d.pricing = d.pricing || []; }
    it.faq = it.faq || [];
    const prefix = type === "post" ? "/bloq/" : type === "case" ? "/portfolio/" : "/";
    const slug = it.path ? it.path.replace(prefix, "").replace(/\/$/, "") : "";
    const fixedPath = type === "home";

    let typeFields = "";
    if (type === "post") {
      typeFields = `
        <div class="card"><h3>Yazı məlumatları</h3>
          <div class="row2"><div class="field"><label>Kateqoriya</label><input class="in" id="f-cat" list="cats" value="${esc(d.category)}" placeholder="Məsələn: SEO"><datalist id="cats">${options.categories.map((c) => `<option value="${esc(c)}">`).join("")}</datalist></div>
          <div class="field"><label>Dərc tarixi</label><input class="in" type="datetime-local" id="f-date" value="${toLocalInput(it.published_at)}"><span class="hint">Planlaşdırma üçün gələcək tarix seçin</span></div></div>
          <div class="field"><label>Qısa təsvir (bloq kartında görünür)</label><textarea class="in" id="f-ex" rows="2">${esc(d.excerpt)}</textarea></div>
          <div class="field"><label>Cover şəkli (1200x630 tövsiyə olunur)</label>
            <div class="flex"><img id="cov-img" src="${esc(d.cover || "")}" alt="" style="width:160px;aspect-ratio:1200/630;object-fit:cover;border-radius:10px;background:#EEF0F5;${d.cover ? "" : "display:none"}">
            <button type="button" class="btn sm" id="cov-pick">Şəkil seç</button><button type="button" class="btn sm dan" id="cov-rm" ${d.cover ? "" : "hidden"}>Sil</button></div></div>
          <div class="field"><label>Cover alt mətni</label><input class="in" id="f-covalt" value="${esc(d.cover_alt)}" placeholder="Şəkildə nə var, açar sözlə"></div>
        </div>
        <div class="card"><h3>Mətn</h3><textarea id="body">${esc(it.body_html)}</textarea>
          <p class="muted small" style="margin:8px 0 0">Mündəricat H2 başlıqlarından avtomatik yaranır. Daxili link üçün "Link" düyməsindəki siyahıdan saytın səhifələrini seçə bilərsiniz.</p></div>
        <div class="card"><h3>FAQ (FAQPage schema avtomatik yaranır)</h3>${repeater("faq", it.faq, [{ label: "Sual" }, { label: "Cavab (HTML link olar)", type: "area" }], { addLabel: "Sual əlavə et" })}</div>
        <div class="card"><h3>Yazının sonundakı çağırış (CTA)</h3>
          <div class="row2"><div class="field"><label>Başlıq</label><input class="in" id="cta-t" value="${esc(d.cta?.title)}"></div><div class="field"><label>Düymə yazısı</label><input class="in" id="cta-b" value="${esc(d.cta?.button)}"></div></div>
          <div class="row2"><div class="field"><label>Mətn</label><input class="in" id="cta-x" value="${esc(d.cta?.text)}"></div><div class="field"><label>Link</label><input class="in" id="cta-l" value="${esc(d.cta?.link)}" list="links"></div></div>
        </div>`;
    } else if (type === "service") {
      typeFields = `
        <div class="card"><h3>Xidmət məlumatları</h3>
          <div class="row2"><div class="field"><label>Xidmətin adı (menyuda)</label><input class="in" id="s-name" value="${esc(d.name)}"></div><div class="field"><label>Sıra nömrəsi</label><input class="in" type="number" id="s-order" value="${esc(d.order)}"></div></div>
          <div class="field"><label>Qısa təsvir (xidmət kartında)</label><textarea class="in" id="s-short" rows="2">${esc(d.short)}</textarea></div>
          <div class="field"><label>Giriş abzasları</label>${repeater("lead", d.lead, [{ label: "Abzas", type: "area" }], { flat: true, addLabel: "Abzas əlavə et" })}</div>
        </div>
        <div class="card"><h3>Xidmətə nələr daxildir</h3>${repeater("includes", d.includes, [{ label: "Başlıq", w: "220px" }, { label: "Təsvir", type: "area", rows: 2 }])}</div>
        <div class="card"><div class="row2"><div><h3>Kimlər üçündür</h3>${repeater("forWhom", d.forWhom, [{ label: "Bənd" }], { flat: true })}</div><div><h3>Qiymət nədən asılıdır</h3>${repeater("pricing", d.pricing, [{ label: "Bənd" }], { flat: true })}</div></div></div>
        <div class="card"><h3>Əlaqəli keyslər</h3><div class="flex" id="s-cases">${options.cases.map((c) => `<label class="pill" style="cursor:pointer;padding:6px 10px"><input type="checkbox" value="${esc(c.key)}" ${(d.cases || []).includes(c.key) ? "checked" : ""}> ${esc(c.title)}</label>`).join("")}</div></div>
        <div class="card"><h3>FAQ (FAQPage schema avtomatik yaranır)</h3>${repeater("faq", it.faq, [{ label: "Sual" }, { label: "Cavab (HTML link olar)", type: "area" }], { addLabel: "Sual əlavə et" })}</div>`;
    } else if (type === "case") {
      typeFields = `
        <div class="card"><h3>Keys məlumatları</h3>
          <div class="row3"><div class="field"><label>Sektor</label><input class="in" id="c-sector" value="${esc(d.sector)}"></div><div class="field"><label>Şirkət təsviri</label><input class="in" id="c-company" value="${esc(d.company)}"></div><div class="field"><label>Dövr</label><input class="in" id="c-period" value="${esc(d.period)}"></div></div>
          <div class="field"><label>Qısa xülasə</label><textarea class="in" id="c-summary" rows="3">${esc(d.summary)}</textarea></div>
          <div class="row2"><div class="field"><label>Rolum</label><input class="in" id="c-role" value="${esc(d.role)}"></div><div class="field"><label>Sıra nömrəsi</label><input class="in" type="number" id="c-order" value="${esc(d.order)}"></div></div>
          <div class="field"><label>Kanallar (vergüllə)</label><input class="in" id="c-channels" value="${esc((d.channels || []).join(", "))}"></div>
        </div>
        <div class="card"><h3>Əsas göstəricilər (KPI)</h3>${repeater("kpis", d.kpis, [{ label: "Dəyər (məs. 3.2x)", w: "180px" }, { label: "İzah" }])}</div>
        <div class="card"><h3>Tapşırıq</h3>${repeater("task", d.task, [{ label: "Abzas", type: "area" }], { flat: true, addLabel: "Abzas əlavə et" })}</div>
        <div class="card"><h3>Nə etdik (HTML olar)</h3>${repeater("did", d.did, [{ label: "Bənd", type: "area", rows: 2 }], { flat: true })}</div>
        <div class="card"><h3>Nəticə</h3>${repeater("result", d.result, [{ label: "Abzas", type: "area" }], { flat: true, addLabel: "Abzas əlavə et" })}<h3 style="margin-top:16px">Nəticə siyahısı (istəyə bağlı)</h3>${repeater("resultList", d.resultList, [{ label: "Bənd", type: "area", rows: 2 }], { flat: true })}</div>
        <div class="card"><h3>Satış qıfı (istəyə bağlı)</h3>${repeater("funnel", d.funnel, [{ label: "Mərhələ" }, { label: "Keçid faizi (məs. 26-38%)", w: "220px" }])}</div>
        <div class="card"><h3>Şəkillər (istəyə bağlı)</h3>${repeater("images", d.images, [{ label: "Şəkil URL (/media/...)" }, { label: "Alt mətni" }])}<button type="button" class="btn sm" id="c-img-pick" style="margin-top:8px">Kitabxanadan seç</button></div>`;
    } else {
      typeFields = `
        <div class="card"><div class="flex" style="margin-bottom:10px"><h3 style="margin:0">Səhifənin məzmunu</h3><span class="sp"></span>
          <div class="tabs" style="margin:0"><button type="button" data-mode="html" class="on">HTML kod</button><button type="button" data-mode="visual">Vizual</button></div></div>
          <div class="note" style="margin-bottom:10px">Bu səhifənin dizaynı xüsusi bloklardan qurulub, ona görə HTML rejimi daha təhlükəsizdir. <b>{{...}}</b> işarələri avtomatik dolan bloklardır: <span class="mono">{{home-posts}}</span> son yazılar, <span class="mono">{{cases}}</span> keyslər, <span class="mono">{{home-rows}}</span> xidmətlər, <span class="mono">{{home-slider}}</span> loqolar, <span class="mono">{{home-faq}}</span> FAQ. Onları silməyin.</div>
          <textarea id="body" class="in code" spellcheck="false">${esc(it.body_html)}</textarea></div>
        ${type === "home" || it.faq.length ? `<div class="card"><h3>FAQ (FAQPage schema avtomatik yaranır)</h3>${repeater("faq", it.faq, [{ label: "Sual" }, { label: "Cavab (HTML link olar)", type: "area" }], { addLabel: "Sual əlavə et" })}</div>` : ""}`;
    }

    shell(type === "home" ? "page" : type, id ? `${esc(it.title || "Redaktə")}` : `Yeni ${ONE[type]}`,
      `<span class="pill ${it.status}" id="st-pill">${STATUS[it.status]}</span>
       <a class="btn" href="#/list/${isPage ? "page" : type}">← Siyahı</a>
       <button class="btn" id="b-prev">👁 Önizləmə</button>
       ${id && it.status !== "draft" ? `<a class="btn" href="${esc(it.path)}" target="_blank" rel="noopener">🌐 Sayta bax</a>` : ""}
       <button class="btn pri" id="b-save">💾 Yadda saxla</button>`, `
      <datalist id="links">${options.links.map((l) => `<option value="${esc(l.path)}">${esc(l.title)}</option>`).join("")}</datalist>
      <div class="edit">
        <div class="col">
          <div class="card">
            <div class="field"><label>Başlıq (H1)</label><input class="in big" id="f-title" value="${esc(it.title)}" placeholder="Başlığı yazın"></div>
            <div class="field" style="margin:0"><label>URL</label>
              ${fixedPath ? `<div class="mono">${SITE}/</div>` : `<div class="flex"><div class="urlbox" style="flex:1"><span>${SITE}${prefix}</span><input id="f-slug" value="${esc(slug)}" placeholder="url-adi"></div><button type="button" class="btn sm" id="slug-gen">Başlıqdan yarat</button></div>
              <span class="hint">Yalnız latın hərfləri və defis. Dərc olunmuş səhifənin URL-i dəyişsə, köhnə ünvan avtomatik 301 ilə yönləndiriləcək.</span>`}
            </div>
          </div>
          ${typeFields}
        </div>
        <div class="aside">
          <div class="card"><h3>Dərc</h3>
            <div class="field"><label>Status</label><select class="in" id="f-status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${it.status === k ? "selected" : ""}>${v}</option>`).join("")}</select></div>
            ${type !== "post" ? `<div class="field" id="date-wrap" ${it.status === "scheduled" ? "" : "hidden"}><label>Yayım tarixi</label><input class="in" type="datetime-local" id="f-date" value="${toLocalInput(it.published_at)}"></div>` : ""}
            <div class="flex">${id ? `<button class="btn sm" id="b-dup">Dublikat</button>${type !== "home" ? `<button class="btn sm dan" id="b-del">Sil</button>` : ""}` : ""}<span class="sp"></span><span class="muted small">${id ? "Son: " + fmt(it.updated_at) : ""}</span></div>
          </div>
          <div class="card"><div class="score" style="margin-bottom:14px"><div class="ring" id="score-ring">–</div><div><b>SEO analizi</b><div class="muted small" id="score-txt">Hesablanır...</div></div></div>
            <div class="field"><label>Fokus açar söz</label><input class="in" id="f-kw" value="${esc(it.focus_keyword)}" placeholder="məs. smm xidməti"></div>
            <ul class="checks" id="checks"></ul></div>
          <div class="card"><h3>Google görünüşü</h3>
            <div class="field"><label>Meta title</label><input class="in" id="f-mt" value="${esc(it.meta_title)}"><div class="bar"><i id="mt-bar"></i></div><div class="counter"><span id="mt-hint"></span><span id="mt-n"></span></div></div>
            <div class="field"><label>Meta description</label><textarea class="in" id="f-md" rows="3">${esc(it.meta_description)}</textarea><div class="bar"><i id="md-bar"></i></div><div class="counter"><span id="md-hint"></span><span id="md-n"></span></div></div>
            <div class="serp"><div class="u"><i>RA</i><div><div>Rüstəm Əsədli</div><div style="color:#4d5156" id="serp-url"></div></div></div><div class="tt" id="serp-t"></div><div class="dd" id="serp-d"></div></div>
          </div>
          <div class="card"><h3>Əlavə SEO ayarları</h3>
            <div class="field"><label>Canonical URL</label><input class="in" id="f-can" value="${esc(it.canonical)}" placeholder="Boş qalsa, səhifənin öz ünvanı"></div>
            <label class="flex" style="margin-bottom:14px"><input type="checkbox" id="f-noindex" ${it.noindex ? "checked" : ""}> <span>Google-da göstərmə (noindex)</span></label>
            <div class="field"><label>Sosial şəbəkə şəkli (OG)</label><div class="flex"><input class="in" id="f-og" value="${esc(it.og_image)}" placeholder="Boş qalsa cover və ya standart şəkil" style="flex:1"><button type="button" class="btn sm" id="og-pick">Seç</button></div></div>
          </div>
          ${id ? `<div class="card"><h3>Versiyalar</h3><div id="revs" class="small muted">Yüklənir...</div></div>` : ""}
        </div>
      </div>`);

    /* bind generic fields */
    $$(".edit input, .edit textarea, .edit select").forEach((el) => { if (el.id !== "body") el.addEventListener("input", changed); });
    $("#f-status").addEventListener("change", () => { const w = $("#date-wrap"); if (w) w.hidden = $("#f-status").value !== "scheduled"; });
    const sg = $("#slug-gen");
    if (sg) sg.onclick = () => { $("#f-slug").value = slugify($("#f-title").value); changed(); };
    $("#f-title").addEventListener("input", () => { if (!id && $("#f-slug") && !$("#f-slug").dataset.touched) $("#f-slug").value = slugify($("#f-title").value); });
    if ($("#f-slug")) $("#f-slug").addEventListener("input", (e) => { e.target.dataset.touched = "1"; });
    $("#og-pick").onclick = async () => { const r = await pickMedia(); $("#f-og").value = r.url; changed(); };
    if (type === "post") {
      $("#cov-pick").onclick = async () => { const r = await pickMedia(); d.cover = r.url; delete d.cover_webp; $("#cov-img").src = r.url; $("#cov-img").style.display = ""; $("#cov-rm").hidden = false; if (!$("#f-covalt").value) $("#f-covalt").value = r.alt || ""; changed(); };
      $("#cov-rm").onclick = () => { d.cover = ""; delete d.cover_webp; $("#cov-img").style.display = "none"; $("#cov-rm").hidden = true; changed(); };
    }
    if (type === "case") $("#c-img-pick").onclick = async () => { const r = await pickMedia(); d.images.push([r.url, r.alt || ""]); $("#images").dispatchEvent(new Event("redraw")); changed(); };
    if ($("#b-dup")) $("#b-dup").onclick = async () => { if (dirty && !confirm("Yadda saxlanmamış dəyişikliklər dublikata düşməyəcək. Davam?")) return; const r = await api(`/items/${id}/duplicate`, { method: "POST" }).catch(fail); if (r) { dirty = false; location.hash = `#/edit/${r.id}`; } };
    if ($("#b-del")) $("#b-del").onclick = async () => {
      if (!confirm(`Silinsin?${it.status === "published" ? "\nKöhnə ünvan bölmə səhifəsinə 301 ilə yönləndiriləcək." : ""}`)) return;
      try { const r = await api(`/items/${id}`, { method: "DELETE" }); dirty = false; toast("Silindi" + (r.redirect ? ` · yönləndirmə: ${r.redirect}` : "")); location.hash = `#/list/${isPage ? "page" : type}`; } catch (e) { fail(e); }
    };
    $("#b-save").onclick = save;
    $("#b-prev").onclick = preview;
    document.onkeydown = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); } };

    /* page html/visual mode */
    if (isPage) {
      $$("[data-mode]").forEach((b) => b.onclick = () => {
        $$("[data-mode]").forEach((x) => x.classList.toggle("on", x === b));
        if (b.dataset.mode === "visual") { if (!editor) initTiny("#body", true); }
        else if (editor) { const v = editor.getContent(); editor.remove(); editor = null; $("#body").value = v; }
      });
      $("#body").addEventListener("input", changed);
    } else if (type === "post") initTiny("#body", false);

    if (id) loadRevisions(id);
    updateSeoBox();
    analyzeSoon();
  }

  function initTiny(sel, pageMode) {
    if (!window.tinymce) { toast("Vizual redaktor yüklənmədi, internet bağlantısını yoxlayın", true); return; }
    tinymce.init({
      selector: sel, license_key: "gpl", promotion: false, branding: false, menubar: false, height: 680,
      plugins: "lists link image table code autolink searchreplace wordcount fullscreen anchor charmap",
      toolbar: "blocks | bold italic | bullist numlist | link image table blockquote | alignleft aligncenter | removeformat | searchreplace code fullscreen",
      block_formats: "Abzas=p; Başlıq 2=h2; Başlıq 3=h3; Başlıq 4=h4",
      content_css: "/assets/site.css", body_class: "prose", content_style: "body{padding:24px;max-width:780px;margin:0 auto;background:#fff}",
      convert_urls: false, relative_urls: false, image_caption: true, image_dimensions: false, a11y_advanced_options: true,
      extended_valid_elements: "*[*]", valid_children: "+a[div|h2|h3|p|span|picture|img|small|b|ul|li],+picture[source|img],+div[style]",
      link_list: options.links.map((l) => ({ title: l.title + " (" + l.path + ")", value: l.path })),
      link_default_target: "", rel_list: [{ title: "Yoxdur", value: "" }, { title: "nofollow", value: "nofollow noopener" }],
      images_upload_handler: async (blob) => {
        const alt = prompt("Şəklin alt mətni (SEO):", "") || "";
        const file = blob.blob(); const f = new File([file], blob.filename() || "sekil.png", { type: file.type });
        const r = await upload(f, alt); return r.location;
      },
      file_picker_types: "image",
      file_picker_callback: async (cb) => { const r = await pickMedia(); cb(r.url, { alt: r.alt }); },
      setup: (ed) => { editor = ed; ed.on("input change undo redo SetContent", () => { if (ed.initialized) changed(); }); },
      init_instance_callback: () => analyzeSoon(),
    });
  }

  async function loadRevisions(id) {
    const list = await api(`/items/${id}/revisions`).catch(() => []);
    const el = $("#revs"); if (!el) return;
    el.innerHTML = list.length ? list.map((r) => `<div class="flex" style="padding:6px 0;border-bottom:1px solid #EEF0F5"><span>${fmt(r.created_at)}<br><span class="muted">${esc(r.note || "")}</span></span><span class="sp"></span><button class="btn sm" data-rev="${r.id}">Bərpa et</button></div>`).join("") : "Hələ köhnə versiya yoxdur.";
    el.onclick = async (e) => {
      const b = e.target.closest("[data-rev]"); if (!b) return;
      if (!confirm("Bu versiya bərpa olunsun? İndiki vəziyyət də versiya kimi saxlanacaq.")) return;
      try { await api(`/revisions/${b.dataset.rev}/restore`, { method: "POST" }); dirty = false; toast("Versiya bərpa olundu"); viewEdit(id); } catch (err) { fail(err); }
    };
  }

  /* collect form state into an item payload */
  function collect() {
    const it = JSON.parse(JSON.stringify(current));
    const type = it.type;
    const v = (s) => ($(s) ? $(s).value : undefined);
    it.title = v("#f-title").trim();
    if (type !== "home") {
      const prefix = type === "post" ? "/bloq/" : type === "case" ? "/portfolio/" : "/";
      const sl = slugify(v("#f-slug") || it.title) || "sehife";
      it.path = prefix + sl + "/";
    }
    it.status = v("#f-status");
    const dt = v("#f-date");
    if (dt) it.published_at = new Date(dt).toISOString();
    else if (it.status === "published" && !it.published_at) it.published_at = new Date().toISOString();
    it.focus_keyword = v("#f-kw").trim();
    it.meta_title = v("#f-mt").trim();
    it.meta_description = v("#f-md").trim();
    it.canonical = v("#f-can").trim();
    it.noindex = $("#f-noindex").checked;
    it.og_image = v("#f-og").trim();
    it.body_html = editor ? editor.getContent() : (v("#body") ?? it.body_html);
    const d = it.data;
    if (type === "post") {
      d.category = v("#f-cat").trim(); d.excerpt = v("#f-ex").trim(); d.cover_alt = v("#f-covalt").trim();
      d.cta = { title: v("#cta-t").trim(), text: v("#cta-x").trim(), button: v("#cta-b").trim(), link: v("#cta-l").trim() };
    }
    if (type === "service") {
      d.name = v("#s-name").trim(); d.short = v("#s-short").trim(); d.order = Number(v("#s-order")) || 99;
      d.cases = $$("#s-cases input:checked").map((x) => x.value);
    }
    if (type === "case") {
      d.sector = v("#c-sector").trim(); d.company = v("#c-company").trim(); d.period = v("#c-period").trim(); d.summary = v("#c-summary").trim();
      d.role = v("#c-role").trim(); d.order = Number(v("#c-order")) || 99; d.channels = v("#c-channels").split(",").map((x) => x.trim()).filter(Boolean);
    }
    // repeaters mutate current.data arrays directly; copy them over
    const cd = current.data;
    ["lead", "includes", "forWhom", "pricing", "kpis", "task", "did", "result", "resultList", "funnel", "images"].forEach((k) => { if (cd[k]) d[k] = cd[k].filter((x) => (Array.isArray(x) ? x.some((y) => String(y).trim()) : String(x).trim())); });
    it.faq = (current.faq || []).filter((f) => f && String(f[0] || "").trim());
    return it;
  }

  async function save() {
    const it = collect();
    if (!it.title) return toast("Başlıq boş ola bilməz", true);
    if (it.status === "scheduled" && new Date(it.published_at) <= new Date()) return toast("Planlaşdırma üçün gələcək tarix seçin", true);
    const btn = $("#b-save"); btn.disabled = true;
    try {
      if (it.id) {
        const r = await api(`/items/${it.id}`, { method: "PUT", body: it });
        dirty = false; toast("Yadda saxlanıldı ✓" + (r.redirect ? ` · ${r.redirect} → yeni URL (301)` : ""));
        current = await api(`/items/${it.id}`); current.data = current.data || {};
        $("#st-pill").className = "pill " + current.status; $("#st-pill").textContent = STATUS[current.status];
        loadRevisions(it.id);
      } else {
        const r = await api("/items", { method: "POST", body: it });
        dirty = false; toast("Yaradıldı ✓"); location.hash = `#/edit/${r.id}`;
      }
    } catch (e) { fail(e); } finally { btn.disabled = false; }
  }

  function preview() {
    const f = document.createElement("form");
    f.method = "POST"; f.action = "/admin/preview"; f.target = "_blank";
    const i = document.createElement("input"); i.type = "hidden"; i.name = "payload"; i.value = JSON.stringify(collect());
    f.appendChild(i); document.body.appendChild(f); f.submit(); f.remove();
  }

  /* ---------- SEO box (counters + SERP) ---------- */
  function meter(n, min, max, hard) {
    if (!n) return ["#D93025", 0, "Boşdur"];
    if (n < min) return ["#E08A00", n / max * 100, "Qısadır"];
    if (n > hard) return ["#D93025", 100, "Çox uzundur, Google kəsəcək"];
    if (n > max) return ["#E08A00", 100, "Bir az uzundur"];
    return ["#12A150", n / max * 100, "Yaxşıdır"];
  }
  function updateSeoBox() {
    if (!$("#f-mt")) return;
    const t = $("#f-mt").value, d = $("#f-md").value;
    const [c1, w1, h1] = meter(t.length, 30, 60, 65), [c2, w2, h2] = meter(d.length, 110, 160, 170);
    Object.assign($("#mt-bar").style, { width: w1 + "%", background: c1 }); $("#mt-n").textContent = `${t.length} / 60`; $("#mt-hint").textContent = h1;
    Object.assign($("#md-bar").style, { width: w2 + "%", background: c2 }); $("#md-n").textContent = `${d.length} / 160`; $("#md-hint").textContent = h2;
    let path = current.path || "/";
    if ($("#f-slug")) { const prefix = current.type === "post" ? "/bloq/" : current.type === "case" ? "/portfolio/" : "/"; path = prefix + (slugify($("#f-slug").value) || "...") + "/"; }
    $("#serp-url").textContent = "rustamasadli.az" + path.replace(/\/$/, "").split("/").join(" › ");
    const tt = t || $("#f-title").value || "Başlıq";
    $("#serp-t").textContent = tt.length > 62 ? tt.slice(0, 60) + "..." : tt;
    $("#serp-d").textContent = d ? (d.length > 160 ? d.slice(0, 157) + "..." : d) : "Description yazılmayıb. Google səhifədən özü mətn seçəcək.";
  }

  /* ---------- SEO analysis ---------- */
  const analyzeSoon = debounce(analyze, 700);
  async function analyze() {
    if (!$("#checks")) return;
    let it;
    try { it = collect(); } catch { return; }
    let html = "";
    try { html = (await api("/render", { method: "POST", body: it })).html; } catch { return; }
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
    const root = doc.body;
    $$("nav.toc, .breadcrumbs", root).forEach((x) => x.remove());
    const text = root.textContent.replace(/\s+/g, " ").trim();
    const words = text ? text.split(" ").length : 0;
    const kw = lower(it.focus_keyword);
    const kwSlug = slugify(it.focus_keyword);
    const has = (s) => kw && lower(s).includes(kw);
    const count = kw ? (lower(text).match(new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length : 0;
    const density = words ? (count * kw.split(" ").length / words) * 100 : 0;
    const h1s = $$("h1", root), h2s = $$("h2, h3", root);
    const firstP = ($$("p", root).find((p) => p.textContent.trim().length > 40) || { textContent: "" }).textContent;
    const imgs = $$("img", root), noAlt = imgs.filter((i) => !(i.getAttribute("alt") || "").trim());
    const links = $$("a[href]", root).map((a) => a.getAttribute("href"));
    const internal = links.filter((h) => h.startsWith("/") || h.startsWith(SITE)).length, external = links.filter((h) => /^https?:/.test(h) && !h.startsWith(SITE)).length;
    const dash = /[—–]/.test(text + it.meta_title + it.meta_description);
    const longP = $$("p", root).filter((p) => p.textContent.split(/\s+/).length > 150).length;
    const isLong = it.type === "post";
    const C = [];
    const add = (ok, w, good, badTxt, level) => C.push({ ok, w, txt: ok ? good : badTxt, level: ok ? "ok" : level || "bad" });
    add(!!kw, 3, "Fokus açar söz təyin olunub", "Fokus açar söz yazın, analiz ona görə aparılır");
    if (kw) {
      add(has(it.meta_title), 3, "Açar söz meta title-dadır", "Açar sözü meta title-a əlavə edin");
      add(has(it.meta_title) && lower(it.meta_title).indexOf(kw) < it.meta_title.length / 2, 1, "Açar söz title-ın əvvəlindədir", "Açar sözü title-ın əvvəlinə yaxın qoyun", "warn");
      add(has(it.meta_description), 2, "Açar söz description-dadır", "Açar sözü meta description-a əlavə edin");
      add(has(h1s.map((h) => h.textContent).join(" ") || it.title), 3, "Açar söz H1 başlıqdadır", "Açar sözü H1 başlığa əlavə edin");
      add(it.type === "home" || slugify(it.path).includes(kwSlug), 1, "Açar söz URL-dədir", "URL-də açar söz yoxdur", "warn");
      add(has(firstP), 2, "Açar söz ilk abzasdadır", "Açar sözü ilk abzasda işlədin");
      add(h2s.some((h) => has(h.textContent)), 2, "Açar söz H2/H3 başlıqlarındadır", "Açar sözü ən azı bir H2 və ya H3 başlığa əlavə edin", "warn");
      add(density >= 0.4 && density <= 3, 1, `Açar söz sıxlığı ${density.toFixed(1)}% (${count} dəfə)`, density < 0.4 ? `Açar söz az işlənib: ${density.toFixed(1)}% (${count} dəfə)` : `Açar söz çox işlənib: ${density.toFixed(1)}%, təbii yazın`, "warn");
    }
    const tl = (it.meta_title || "").length, dl = (it.meta_description || "").length;
    add(tl >= 30 && tl <= 65, 2, `Meta title uzunluğu yaxşıdır (${tl})`, tl ? `Meta title ${tl} simvoldur, 30-65 arası olmalıdır` : "Meta title boşdur");
    add(dl >= 110 && dl <= 165, 2, `Description uzunluğu yaxşıdır (${dl})`, dl ? `Description ${dl} simvoldur, 120-160 arası olmalıdır` : "Meta description boşdur");
    add(h1s.length === 1, 2, "Səhifədə bir H1 var", h1s.length ? `Səhifədə ${h1s.length} H1 var, bir dənə olmalıdır` : "H1 başlıq yoxdur");
    const minW = isLong ? 800 : 300;
    add(words >= minW, 2, `Mətn ${words} sözdür`, `Mətn ${words} sözdür, ən azı ${minW} söz tövsiyə olunur`, words >= minW / 2 ? "warn" : "bad");
    add(!noAlt.length, 2, imgs.length ? `Bütün şəkillərin (${imgs.length}) alt mətni var` : "Şəkil yoxdur (alt mətni problemi yoxdur)", `${noAlt.length} şəklin alt mətni yoxdur`);
    if (isLong) add(imgs.length > 0, 1, "Mətndə şəkil var", "Mətnə ən azı bir izahedici şəkil əlavə edin", "warn");
    add(internal >= (isLong ? 2 : 1), 2, `${internal} daxili link var`, `Daxili link azdır (${internal}). Xidmət və digər yazılara link verin`, "warn");
    if (isLong) add(h2s.length >= 3, 1, `${h2s.length} alt başlıq var`, "Mətni H2 başlıqlarla bölmələrə ayırın", "warn");
    add(!longP, 1, "Abzaslar oxunaqlıdır", `${longP} abzas 150 sözdən uzundur, bölün`, "warn");
    add(!dash, 1, "Uzun tire işlənməyib", "Mətndə uzun tire (— və ya –) var", "warn");
    if (isLong) add((it.faq || []).length >= 3, 1, `FAQ-da ${(it.faq || []).length} sual var`, "FAQ-a ən azı 3 sual əlavə edin (AI və Google üçün faydalıdır)", "warn");
    C.push({ level: "info", w: 0, txt: `${external} xarici link · ${imgs.length} şəkil · ${h2s.length} alt başlıq` });
    if (it.noindex) C.unshift({ level: "warn", w: 0, txt: "Səhifə noindex-dir, Google-da görünməyəcək" });
    const total = C.reduce((a, c) => a + c.w, 0), got = C.reduce((a, c) => a + (c.ok ? c.w : 0), 0);
    const score = total ? Math.round(got / total * 100) : 0;
    const col = score >= 80 ? "#12A150" : score >= 55 ? "#E08A00" : "#D93025";
    $("#score-ring").style.background = col; $("#score-ring").textContent = score;
    $("#score-txt").textContent = score >= 80 ? "Əla, səhifə SEO üçün hazırdır" : score >= 55 ? "Yaxşıdır, bir neçə şeyi düzəldin" : "Təkmilləşdirmə lazımdır";
    const order = { bad: 0, warn: 1, ok: 2, info: 3 };
    $("#checks").innerHTML = C.sort((a, b) => order[a.level] - order[b.level]).map((c) => `<li><span class="ic ${c.level}">${c.level === "ok" ? "✓" : c.level === "info" ? "i" : "!"}</span><span>${esc(c.txt)}</span></li>`).join("");
  }

  /* ---------- media ---------- */
  async function viewMedia() {
    let list = await api("/media");
    shell("media", "Şəkillər", `<label class="btn pri">+ Şəkil yüklə<input type="file" accept="image/*,application/pdf" multiple hidden id="up"></label>`, `
      <div class="drop" id="drop">Şəkilləri bura sürükləyin və ya yuxarıdakı düymə ilə seçin. Yükləndikdən sonra hər şəklə <b>alt mətni</b> yazın.</div>
      <div class="flex" style="margin:16px 0"><div class="tabs" style="margin:0"><button class="on" data-f="all">Hamısı</button><button data-f="noalt">Alt mətni olmayanlar</button></div></div>
      <div class="mgrid" id="grid"></div>
      <p class="muted small" style="margin-top:20px">Qeyd: saytın ilkin dizayn şəkilləri (cover-lər, infoqrafikalar, loqolar) kitabxanada deyil. Onların alt mətnini yazının redaktorunda dəyişə bilərsiniz.</p>`);
    let filter = "all";
    const draw = () => {
      const l = filter === "noalt" ? list.filter((m) => !m.alt) : list;
      $("#grid").innerHTML = l.map((m) => `<div class="mcard ${m.alt ? "" : "noalt"}" data-id="${m.id}">
        <a class="th" href="/media/${esc(m.key)}" target="_blank" style="background-image:url('${m.mime.startsWith("image/") ? "/media/" + esc(m.key) : ""}')">${m.mime.startsWith("image/") ? "" : "📄"}</a>
        <div class="bd"><input class="in" data-alt="${m.id}" value="${esc(m.alt)}" placeholder="Alt mətni yazın"><div class="muted small">${esc(m.filename)} · ${Math.round(m.size / 1024)} KB${m.width ? ` · ${m.width}×${m.height}` : ""}</div>
        <div class="flex"><button class="btn sm" data-copy="/media/${esc(m.key)}">URL kopyala</button><button class="btn sm dan" data-del="${m.id}">Sil</button></div></div></div>`).join("") || `<p class="muted">${filter === "noalt" ? "Bütün şəkillərin alt mətni var ✅" : "Kitabxana boşdur."}</p>`;
    };
    draw();
    $$("[data-f]").forEach((b) => b.onclick = () => { filter = b.dataset.f; $$("[data-f]").forEach((x) => x.classList.toggle("on", x === b)); draw(); });
    const doUpload = async (files) => {
      for (const f of files) { try { await upload(f, ""); } catch (e) { fail(e); } }
      list = await api("/media"); draw(); toast("Yükləndi. İndi alt mətnlərini yazın.");
    };
    $("#up").onchange = (e) => doUpload([...e.target.files]);
    const dr = $("#drop");
    dr.onclick = () => $("#up").click();
    dr.ondragover = (e) => { e.preventDefault(); dr.classList.add("over"); };
    dr.ondragleave = () => dr.classList.remove("over");
    dr.ondrop = (e) => { e.preventDefault(); dr.classList.remove("over"); doUpload([...e.dataTransfer.files]); };
    $("#grid").addEventListener("change", async (e) => {
      const id = e.target.dataset.alt; if (!id) return;
      try { await api(`/media/${id}`, { method: "PUT", body: { alt: e.target.value } }); const m = list.find((x) => x.id === +id); m.alt = e.target.value; e.target.closest(".mcard").classList.toggle("noalt", !m.alt); toast("Alt mətni saxlanıldı"); } catch (err) { fail(err); }
    });
    $("#grid").onclick = async (e) => {
      const c = e.target.closest("[data-copy]"), d = e.target.closest("[data-del]");
      if (c) { navigator.clipboard.writeText(c.dataset.copy).then(() => toast("URL kopyalandı: " + c.dataset.copy)); }
      if (d && confirm("Fayl silinsin? Onu istifadə edən səhifələrdə şəkil görünməyəcək.")) { try { await api(`/media/${d.dataset.del}`, { method: "DELETE" }); list = list.filter((x) => x.id !== +d.dataset.del); draw(); } catch (err) { fail(err); } }
    };
  }

  /* ---------- redirects & 404 ---------- */
  async function viewRedirects(prefill) {
    const list = await api("/redirects");
    shell("redirects", "Yönləndirmələr (301)", "", `
      <form class="card" id="rf" style="margin-bottom:16px"><h3>Yeni yönləndirmə</h3>
        <div class="row3" style="grid-template-columns:1fr 1fr 140px auto;align-items:end">
          <div class="field" style="margin:0"><label>Köhnə ünvan</label><input class="in" id="r-from" placeholder="/kohne-sehife/" value="${esc(prefill || "")}" required></div>
          <div class="field" style="margin:0"><label>Yeni ünvan</label><input class="in" id="r-to" placeholder="/yeni-sehife/" list="rlinks" required><datalist id="rlinks"></datalist></div>
          <div class="field" style="margin:0"><label>Növ</label><select class="in" id="r-code"><option value="301">301 (daimi)</option><option value="302">302 (müvəqqəti)</option></select></div>
          <button class="btn pri">Əlavə et</button></div>
        <p class="muted small" style="margin:10px 0 0">URL-i dəyişdirilən və ya silinən dərc olunmuş səhifələr üçün yönləndirmə avtomatik yaranır.</p></form>
      <table class="t"><thead><tr><th>Köhnə</th><th>Yeni</th><th>Növ</th><th>Keçid sayı</th><th>Qeyd</th><th></th></tr></thead><tbody>
      ${list.map((r) => `<tr><td class="mono">${esc(r.from_path)}</td><td class="mono"><a href="${esc(r.to_path)}" target="_blank">${esc(r.to_path)}</a></td><td>${r.code}</td><td>${r.hits}</td><td class="muted small">${esc(r.note || "")}<br>${fmt(r.created_at)}</td><td><button class="btn sm dan" data-del="${r.id}">Sil</button></td></tr>`).join("") || `<tr><td colspan="6" class="empty">Yönləndirmə yoxdur</td></tr>`}</tbody></table>`);
    api("/options").then((o) => { $("#rlinks").innerHTML = o.links.map((l) => `<option value="${esc(l.path)}">${esc(l.title)}</option>`).join(""); });
    $("#rf").onsubmit = async (e) => { e.preventDefault(); try { await api("/redirects", { method: "POST", body: { from_path: $("#r-from").value, to_path: $("#r-to").value, code: +$("#r-code").value } }); toast("Əlavə olundu"); viewRedirects(); } catch (err) { fail(err); } };
    $("tbody").onclick = async (e) => { const d = e.target.closest("[data-del]"); if (d && confirm("Silinsin?")) { await api(`/redirects/${d.dataset.del}`, { method: "DELETE" }).catch(fail); viewRedirects(); } };
  }
  async function viewNotFound() {
    const list = await api("/notfound");
    shell("notfound", "404 xətaları", list.length ? `<button class="btn" id="clr">Siyahını təmizlə</button>` : "", `
      <div class="note" style="margin-bottom:16px">Ziyarətçilərin və ya Google-un açdığı, amma saytda olmayan ünvanlar. Lazımlı olanları uyğun səhifəyə yönləndirin.</div>
      <table class="t"><thead><tr><th>Ünvan</th><th>Sayı</th><th>Haradan gəlib</th><th>Son dəfə</th><th></th></tr></thead><tbody>
      ${list.map((r) => `<tr><td class="mono">${esc(r.path)}</td><td><b>${r.hits}</b></td><td class="small muted">${esc(r.referrer || "")}</td><td class="small muted">${fmt(r.last_seen)}</td><td style="white-space:nowrap"><button class="btn sm pri" data-red="${esc(r.path)}">Yönləndir</button> <button class="btn sm" data-rm="${esc(r.path)}">Gizlət</button></td></tr>`).join("") || `<tr><td colspan="5" class="empty">404 xətası yoxdur ✅</td></tr>`}</tbody></table>`);
    if ($("#clr")) $("#clr").onclick = async () => { if (confirm("Bütün siyahı silinsin?")) { await api("/notfound", { method: "DELETE" }).catch(fail); viewNotFound(); } };
    $("tbody").onclick = async (e) => {
      const r = e.target.closest("[data-red]"), m = e.target.closest("[data-rm]");
      if (r) { location.hash = "#/redirects"; setTimeout(() => { if ($("#r-from")) $("#r-from").value = r.dataset.red; $("#r-to") && $("#r-to").focus(); }, 300); }
      if (m) { await api("/notfound?path=" + encodeURIComponent(m.dataset.rm), { method: "DELETE" }).catch(fail); viewNotFound(); }
    };
  }

  /* ---------- submissions ---------- */
  async function viewSubs() {
    const list = await api("/submissions");
    shell("subs", "Müraciətlər", `<a class="btn" href="/admin/api/submissions.csv">⬇ CSV yüklə</a>`, `
      <div class="tabs" id="sf"><button class="on" data-s="">Hamısı (${list.length})</button>${SUB_ST.map((s) => `<button data-s="${s}">${s} (${list.filter((x) => x.status === s).length})</button>`).join("")}</div>
      <table class="t"><thead><tr><th>Tarix</th><th>Ad və əlaqə</th><th>Xidmət</th><th>Mesaj</th><th>Status</th><th></th></tr></thead><tbody id="sb"></tbody></table>`);
    let f = "";
    const draw = () => {
      $("#sb").innerHTML = list.filter((x) => !f || x.status === f).map((r) => `<tr><td class="small muted" style="white-space:nowrap">${fmt(r.created_at)}</td>
        <td><b>${esc(r.name)}</b><div class="small">${/^[+\d\s()-]{7,}$/.test(r.contact) ? `<a href="tel:${esc(r.contact.replace(/\s/g, ""))}">${esc(r.contact)}</a> · <a href="https://wa.me/${esc(r.contact.replace(/\D/g, ""))}" target="_blank">WhatsApp</a>` : /@/.test(r.contact) ? `<a href="mailto:${esc(r.contact)}">${esc(r.contact)}</a>` : esc(r.contact)}</div></td>
        <td>${esc(r.service || "")}<div class="small muted mono">${esc(r.page || "")}</div></td><td style="max-width:380px;white-space:pre-wrap">${esc(r.message || "")}</td>
        <td><select class="in" data-st="${r.id}" style="min-width:150px">${SUB_ST.map((s) => `<option ${s === r.status ? "selected" : ""}>${s}</option>`).join("")}</select></td>
        <td><button class="iconbtn" data-del="${r.id}" title="Sil">✕</button></td></tr>`).join("") || `<tr><td colspan="6" class="empty">Müraciət yoxdur</td></tr>`;
    };
    draw();
    $("#sf").onclick = (e) => { const b = e.target.closest("[data-s]"); if (!b) return; f = b.dataset.s; $$("#sf button").forEach((x) => x.classList.toggle("on", x === b)); draw(); };
    $("#sb").onchange = async (e) => { const id = e.target.dataset.st; if (!id) return; try { await api(`/submissions/${id}`, { method: "PUT", body: { status: e.target.value } }); list.find((x) => x.id === +id).status = e.target.value; toast("Status yeniləndi"); } catch (err) { fail(err); } };
    $("#sb").onclick = async (e) => { const d = e.target.closest("[data-del]"); if (d && confirm("Müraciət silinsin?")) { await api(`/submissions/${d.dataset.del}`, { method: "DELETE" }).catch(fail); viewSubs(); } };
  }

  /* ---------- settings ---------- */
  async function viewSettings() {
    const s = await api("/settings");
    const logos = (() => { try { return JSON.parse(s.logos || "[]").map((l) => [l.n, l.f, l.sq ? "1" : ""]); } catch { return []; } })();
    const steps = (() => { try { return JSON.parse(s.steps || "[]"); } catch { return []; } })();
    current = { data: { logos, steps }, faq: [] };
    const F = (k, label, hint, ph) => `<div class="field"><label>${label}</label><input class="in" id="s-${k}" value="${esc(s[k] || "")}" placeholder="${esc(ph || "")}">${hint ? `<span class="hint">${hint}</span>` : ""}</div>`;
    const A = (k, label, hint, rows = 4, cls = "") => `<div class="field"><label>${label}</label><textarea class="in ${cls}" id="s-${k}" rows="${rows}" spellcheck="false">${esc(s[k] || "")}</textarea>${hint ? `<span class="hint">${hint}</span>` : ""}</div>`;
    shell("settings", "Parametrlər", `<button class="btn pri" id="ss">💾 Yadda saxla</button>`, `
      <div class="grid g2">
        <div class="card"><h2>Ümumi</h2>${F("site_name", "Saytın adı")}${F("site_url", "Saytın ünvanı", "Canonical, sitemap və OG linkləri bu ünvanla qurulur", "https://rustamasadli.az")}${F("default_og_image", "Standart sosial şəbəkə şəkli", "Öz şəkli olmayan səhifələrdə istifadə olunur")}${A("llms_intro", "llms.txt giriş mətni", "AI alətləri üçün saytın qısa təsviri", 3)}</div>
        <div class="card"><h2>İzləmə kodları</h2>${F("gtm_id", "Google Tag Manager ID", "GTM varsa, GA4-ü GTM içində qurun", "GTM-XXXXXXX")}${F("ga4_id", "Google Analytics 4 ID", "GTM yoxdursa birbaşa qoşulur", "G-XXXXXXXXXX")}${F("meta_pixel_id", "Meta Pixel ID", "Forma göndəriləndə Lead hadisəsi avtomatik ötürülür", "123456789012345")}
          <h2 style="margin-top:18px">Təsdiq kodları</h2>${F("google_verification", "Google Search Console", "HTML teq üsulundakı content dəyəri", "abc123...")}${F("bing_verification", "Bing Webmaster Tools", "msvalidate.01 content dəyəri")}</div>
        <div class="card"><h2>robots.txt</h2><p class="muted small">Əsas qaydalar avtomatikdir: bütün sayt açıqdır, /admin bağlıdır, Googlebot, Bingbot, OAI-SearchBot icazəlidir, sitemap qoşulub. Əlavə qaydalar:</p>${A("robots_extra", "Əlavə qaydalar", "", 5, "mono")}<p class="small"><a href="/robots.txt" target="_blank">robots.txt</a> · <a href="/sitemap.xml" target="_blank">sitemap.xml</a> · <a href="/llms.txt" target="_blank">llms.txt</a></p></div>
        <div class="card"><h2>Şifrəni dəyiş</h2><div class="field"><label>Hazırkı şifrə</label><input class="in" type="password" id="pw-cur" autocomplete="current-password"></div><div class="field"><label>Yeni şifrə (ən azı 10 simvol)</label><input class="in" type="password" id="pw-new" autocomplete="new-password"></div><button class="btn" id="pw-save">Şifrəni dəyiş</button></div>
        <div class="card"><h2>Müştəri loqoları (slayder)</h2><p class="muted small">Yol: <span class="mono">azeronline.png</span> (sayt loqoları) və ya <span class="mono">/media/...</span> (yüklənən şəkil). Kvadrat loqolar üçün 3-cü sahəyə 1 yazın.</p>${repeater("logos", logos, [{ label: "Ad" }, { label: "Şəkil yolu" }, { label: "Kvadrat (1)", w: "90px" }])}<button class="btn sm" id="logo-pick" style="margin-top:8px">Kitabxanadan loqo əlavə et</button></div>
        <div class="card"><h2>İş prosesi addımları</h2>${repeater("steps", steps, [{ label: "Başlıq", w: "180px" }, { label: "Təsvir" }])}</div>
      </div>
      <div class="card" style="margin-top:16px"><h2>Qabaqcıl</h2><div class="note" style="margin-bottom:12px">Bu sahələr bütün səhifələrə təsir edir. Dəyişməzdən əvvəl ehtiyatlı olun, səhv HTML dizaynı poza bilər.</div>
        ${A("head_extra", "&lt;head&gt; bölməsinə əlavə kod", "Məsələn, əlavə izləmə skriptləri", 4, "mono")}${A("person_jsonld", "Şəxs (Person) strukturlaşdırılmış datası, JSON-LD", "", 8, "mono")}${A("header_html", "Header HTML (menyu)", "", 8, "mono")}${A("footer_html", "Footer HTML", "", 8, "mono")}</div>`);
    $$(".page input, .page textarea").forEach((el) => el.addEventListener("input", () => (dirty = true)));
    $("#logo-pick").onclick = async () => { const r = await pickMedia(); current.data.logos.push([r.alt || "Loqo", r.url, ""]); dirty = true; $("#logos").dispatchEvent(new Event("redraw")); toast("Loqo siyahıya əlavə olundu, yadda saxlayın"); };
    $("#ss").onclick = async () => {
      const body = {};
      ["site_name", "site_url", "default_og_image", "llms_intro", "gtm_id", "ga4_id", "meta_pixel_id", "google_verification", "bing_verification", "robots_extra", "head_extra", "person_jsonld", "header_html", "footer_html"].forEach((k) => { body[k] = $("#s-" + k).value.trim(); });
      if (body.person_jsonld) { try { JSON.parse(body.person_jsonld); } catch { return toast("Person JSON-LD düzgün JSON deyil", true); } }
      if (body.gtm_id && !/^GTM-[A-Z0-9]+$/.test(body.gtm_id)) return toast("GTM ID formatı: GTM-XXXXXXX", true);
      if (body.ga4_id && !/^G-[A-Z0-9]+$/.test(body.ga4_id)) return toast("GA4 ID formatı: G-XXXXXXXXXX", true);
      body.logos = current.data.logos.filter((l) => l[0] || l[1]).map(([n, f, sq]) => (sq ? { n, f, sq: true } : { n, f }));
      body.steps = current.data.steps.filter((x) => x[0]);
      try { await api("/settings", { method: "PUT", body }); dirty = false; toast("Parametrlər saxlanıldı ✓"); } catch (e) { fail(e); }
    };
    $("#pw-save").onclick = async () => {
      try { await api("/password", { method: "POST", body: { current: $("#pw-cur").value, next: $("#pw-new").value } }); $("#pw-cur").value = $("#pw-new").value = ""; toast("Şifrə dəyişdirildi ✓"); } catch (e) { fail(e); }
    };
  }

  /* ---------- boot ---------- */
  api("/dashboard").then(() => route()).catch((e) => { if (e.message !== "auth") renderLogin(); });
})();
