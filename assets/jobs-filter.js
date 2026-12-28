(function () {
  var wrap = document.querySelector("[data-adv-job-filter]");
  var grid = document.getElementById("jobs-board-grid");
  if (!wrap || !grid) return;
  var origHtml = grid.innerHTML;
  var pag = document.querySelector("[data-jobs-pagination]");
  var qEl = document.getElementById("jobs-q");
  var secEl = document.getElementById("f-sector");
  var stEl = document.getElementById("f-state");
  var qualEl = document.getElementById("f-qual");
  var jtEl = document.getElementById("f-jtype");
  var dlEl = document.getElementById("f-deadline");
  var statusEl = document.getElementById("adv-filter-status");
  var pills = Array.prototype.slice.call(wrap.querySelectorAll("[data-cat-pill]"));
  var curCat = "all";
  var cache = null;

  function escH(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function cardHtml(j) {
    var tags = '<span class="job-tag">' + escH(j.location) + "</span>";
    if (j.vacancies) tags += '<span class="job-tag job-tag-vac">' + escH(j.vacancies) + "</span>";
    if (j.lastDate) tags += '<span class="job-tag job-tag-date">Last date: ' + escH(j.lastDate) + "</span>";
    if (j.typeLabel) tags += '<span class="job-tag">' + escH(j.typeLabel) + "</span>";
    return (
      '<article class="job-card"><div class="job-top"><div>' +
      '<span class="pill pill-jobs jc-' + escH(j.catSlug) + '">' + escH(j.category) + "</span>" +
      (j.sector === "private" ? ' <span class="pill pill-private">Private AI/IT</span>' : "") +
      '<h3 class="job-title" style="margin-top:8px;"><a href="/jobs/' + escH(j.slug) + '/">' + escH(j.title) + "</a></h3>" +
      '<div class="job-company">' + escH(j.company) + "</div></div></div>" +
      '<div class="job-meta">' + tags + "</div>" +
      '<p class="job-summary">' + escH(j.summary) + "</p>" +
      '<div class="job-actions">' +
      '<a class="btn btn-jobs" href="' + escH(j.applyUrl) + '" target="_blank" rel="noopener noreferrer">Apply on Official Site &rarr;</a>' +
      '<a class="btn btn-outline" href="/jobs/' + escH(j.slug) + '/">Job Details</a></div></article>'
    );
  }

  function isFiltered() {
    return (
      curCat !== "all" ||
      (qEl && qEl.value.trim()) ||
      (secEl && secEl.value !== "all") ||
      (stEl && stEl.value !== "all") ||
      (qualEl && qualEl.value !== "all") ||
      (jtEl && jtEl.value !== "all") ||
      (dlEl && dlEl.value !== "all")
    );
  }

  function applyFilter() {
    if (!isFiltered()) {
      grid.innerHTML = origHtml;
      if (pag) pag.style.display = "";
      if (statusEl) statusEl.textContent = "";
      return;
    }
    var run = function (list) {
      var q = qEl ? qEl.value.trim().toLowerCase() : "";
      var terms = q ? q.split(/\s+/) : [];
      var sec = secEl ? secEl.value : "all";
      var st = stEl ? stEl.value : "all";
      var qual = qualEl ? qualEl.value : "all";
      var jt = jtEl ? jtEl.value : "all";
      var dl = dlEl ? parseInt(dlEl.value, 10) : 0;
      var matches = list.filter(function (j) {
        if (curCat !== "all" && j.category !== curCat) return false;
        if (sec !== "all" && j.sector !== sec) return false;
        if (st !== "all" && j.state !== st) return false;
        if (qual !== "all" && j.qual !== qual) return false;
        if (jt !== "all" && j.jtype !== jt) return false;
        if (dl > 0 && !(j.days >= 0 && j.days <= dl)) return false;
        if (terms.length && !terms.every(function (t) { return (j.search || "").indexOf(t) !== -1; })) return false;
        return true;
      });
      if (pag) pag.style.display = "none";
      if (statusEl) statusEl.textContent = "Showing " + matches.length + " matching opening" + (matches.length === 1 ? "" : "s") + " across all active jobs.";
      grid.innerHTML = matches.length
        ? matches.slice(0, 80).map(cardHtml).join("")
        : '<p style="grid-column:1/-1;padding:18px;border:1px solid var(--border);border-radius:12px;">No active jobs match these filters. Try clearing one or more filters.</p>';
    };
    if (cache) { run(cache); return; }
    fetch("/jobs/jobs-index.json").then(function (r) { return r.json(); }).then(function (data) { cache = data; run(cache); });
  }

  pills.forEach(function (p) {
    p.addEventListener("click", function () {
      curCat = p.getAttribute("data-cat-pill") || "all";
      pills.forEach(function (x) {
        var on = x === p;
        x.classList.toggle("active", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
      applyFilter();
    });
  });

  [qEl, secEl, stEl, qualEl, jtEl, dlEl].forEach(function (el) {
    if (!el) return;
    el.addEventListener(el === qEl ? "input" : "change", applyFilter);
  });

  try {
    var params = new URLSearchParams(window.location.search);
    var initQ = params.get("q");
    if (initQ && qEl) { qEl.value = initQ; applyFilter(); }
  } catch (e) {}
})();
