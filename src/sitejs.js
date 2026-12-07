export const SITE_JS = `(function () {
  var $ = function (s) { return document.querySelector(s); };
  var path = location.pathname;
  document.querySelectorAll(".site-header nav a[href]:not(.btn)").forEach(function (a) {
    var h = a.getAttribute("href");
    if (h && h !== "/" && h.charAt(0) === "/" && path.indexOf(h) === 0) a.setAttribute("aria-current", "page");
  });
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('.toc a[href^="#"], .prose a[href^="#"]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var el = document.getElementById(decodeURIComponent(a.getAttribute("href").slice(1)));
    if (!el) return;
    e.preventDefault();
    var smooth = !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    var fix = function () { var t = el.getBoundingClientRect().top; if (Math.abs(t - 90) > 8) el.scrollIntoView({ behavior: "auto", block: "start" }); };
    setTimeout(fix, 900); setTimeout(fix, 1800);
  });
  var mail = (function () { var m = document.querySelector('a[href^="mailto:"]'); return m ? m.getAttribute("href").slice(7) : ""; })();
  var mb = $("#menu-btn"), nav = $("#nav");
  if (mb && nav) mb.addEventListener("click", function () { var o = nav.classList.toggle("open"); mb.setAttribute("aria-expanded", String(o)); });
  var cm = document.getElementById("copy-mail");
  if (cm) cm.addEventListener("click", function () {
    var done = function (t) { cm.textContent = t; setTimeout(function () { cm.textContent = "Kopyala"; }, 2000); };
    if (navigator.clipboard && mail) navigator.clipboard.writeText(mail).then(function () { done("Kopyalandı"); }, function () { done("Seçib kopyalayın"); });
    else done("Seçib kopyalayın");
  });
  var filters = $("#filters");
  if (filters) filters.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-cat]"); if (!b) return;
    filters.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
    var cat = b.dataset.cat;
    document.querySelectorAll("#blog-posts .post").forEach(function (p) {
      var t = p.querySelector(".tag"); var show = cat === "Hamısı" || (t && t.textContent.trim() === cat); p.hidden = !show; p.style.display = show ? "" : "none";
    });
  });
  var sel = $("#f-service"), q = new URLSearchParams(location.search).get("xidmet");
  if (sel && q) { var o = sel.querySelector('option[data-slug="' + q + '"]'); if (o) sel.value = o.value; }
  var form = $("#contact-form"), ok = $("#form-ok");
  if (form) form.addEventListener("submit", function (e) {
    e.preventDefault();
    var name = $("#f-name").value.trim(), contact = $("#f-phone").value.trim();
    if (!name || !contact) { ok.textContent = "Zəhmət olmasa adınızı və telefon və ya e-poçtunuzu yazın."; ok.classList.add("show"); return; }
    var fd = new FormData(form); fd.append("page", location.pathname);
    var btn = form.querySelector("button[type=submit]"); btn.disabled = true;
    fetch("/api/elaqe", { method: "POST", body: new URLSearchParams(fd) })
      .then(function (r) { if (!r.ok) throw 0; ok.textContent = "Təşəkkürlər, " + name + "! Müraciətiniz göndərildi, tezliklə sizinlə əlaqə saxlayacağam."; form.reset(); if (window.dataLayer) window.dataLayer.push({ event: "form_submit_contact" }); if (window.fbq) fbq("track", "Lead"); })
      .catch(function () { ok.textContent = "Göndərmək alınmadı. Zəhmət olmasa e-poçt və ya WhatsApp ilə əlaqə saxlayın."; })
      .finally(function () { ok.classList.add("show"); btn.disabled = false; });
  });

  /* QR elan zolağı */
  var bar = document.getElementById("qr-bar");
  if (bar) {
    var KEY = "qrbar_closed", closed = false;
    try { var t = +localStorage.getItem(KEY); closed = !!t && (Date.now() - t < 7 * 864e5); } catch (e) {}
    bar.hidden = closed;
    bar.querySelector(".qr-bar-x").addEventListener("click", function () { bar.hidden = true; try { localStorage.setItem(KEY, Date.now()); } catch (e) {} });
    bar.querySelector(".qr-bar-link").addEventListener("click", function () { (window.dataLayer = window.dataLayer || []).push({ event: "qr_bar_click" }); });
  }

/* SMART məqsəd şablonu */
(function(){
  var box=document.getElementById("smart-sablon"); if(!box) return;
  var out=document.getElementById("smart-result");
  function v(k){var e=box.querySelector('[data-f="'+k+'"]');return e?e.value.trim():"";}
  function cap(s){return s? s.charAt(0).toUpperCase()+s.slice(1):s;}
  function upd(){
    var s=v("s"),m=v("m"),m1=v("m1"),m2=v("m2"),a=v("a"),r=v("r"),t=v("t"),o=v("o");
    var ok={s:!!s,m:!!(m&&m2),a:!!a,r:!!r,t:!!t};
    box.querySelectorAll(".smart-badges span").forEach(function(b){b.classList.toggle("ok",ok[b.dataset.k]);});
    var parts=[];
    var first=(t?t+" tarixinə qədər ":"")+(s||"");
    if(first.trim()) parts.push(cap(first.trim())+".");
    if(m&&m2) parts.push(cap(m)+(m1?" indiki "+m1+" səviyyəsindən":"")+" "+m2+" səviyyəsinə qalxmalıdır.");
    if(a) parts.push("Bunun üçün "+a+" ayrılır.");
    if(r) parts.push("Bu məqsəd vacibdir, çünki "+r+".");
    if(o) parts.push("Məqsədə "+o+" cavabdehdir.");
    if(parts.length){out.textContent=parts.join(" ").split("..").join(".");out.classList.remove("empty");}
    else{out.textContent="Xanaları doldurduqca məqsədiniz burada yaranacaq.";out.classList.add("empty");}
  }
  box.addEventListener("input",upd); upd();
  document.getElementById("smart-clear").addEventListener("click",function(){box.querySelectorAll("input").forEach(function(i){i.value="";});upd();});
  document.getElementById("smart-pdf").addEventListener("click",function(){
    var t=box.cloneNode(true); t.id="smart-print";
    t.querySelectorAll("input").forEach(function(i,n){i.setAttribute("value",box.querySelectorAll("input")[n].value);});
    document.body.appendChild(t); document.body.classList.add("print-smart"); window.print();
    setTimeout(function(){t.remove();document.body.classList.remove("print-smart");},800);
  });
})();


})();`;
