export const SITE_JS = `(function () {
  var $ = function (s) { return document.querySelector(s); };
  var path = location.pathname;
  document.querySelectorAll(".site-header nav a[href]:not(.btn)").forEach(function (a) {
    var h = a.getAttribute("href");
    if (h && h !== "/" && h.charAt(0) === "/" && path.indexOf(h) === 0) a.setAttribute("aria-current", "page");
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
})();`;
