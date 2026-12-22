import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { existsSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

const site = JSON.parse(readFileSync(join(ROOT, "data/site.json"), "utf8"));
const articles = JSON.parse(readFileSync(join(ROOT, "data/articles.json"), "utf8"));
const jobs = JSON.parse(readFileSync(join(ROOT, "data/jobs.json"), "utf8"));

const BASE = site.baseUrl.replace(/\/+$/, "");

function esc(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function writeOut(relPath, content) {
  const full = join(ROOT, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, "utf8");
}

function relPrefix(depth) {
  return depth === 0 ? "" : "../".repeat(depth);
}

function pillClass(cat) {
  if (cat === "ai") return "pill-ai";
  if (cat === "sports") return "pill-sports";
  if (cat === "entertainment") return "pill-entertainment";
  return "pill-jobs";
}

const PLAY_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>`;

function hasVideo(a) {
  return typeof a.videoUrl === "string" && /^https:\/\/(www\.)?(youtube\.com|youtube-nocookie\.com)\/embed\/[\w-]{6,}/.test(a.videoUrl);
}

function videoBadge(a, label = "Video") {
  return hasVideo(a) ? `<span class="video-badge">${PLAY_SVG}<span>${esc(label)}</span></span>` : "";
}

function searchText(...parts) {
  return esc(parts.flat().filter(Boolean).join(" ").toLowerCase());
}

function fmtDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return esc(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

// Google AdSense: everything stays OFF (no ad script, no ad boxes, no ads.txt)
// until adsenseClientId (e.g. "ca-pub-1234567890123456") is filled in data/site.json.
const ADSENSE_RAW = String(site.adsenseClientId || site.adsensePublisherId || "").trim();
const ADSENSE_CLIENT = /^(ca-)?pub-\d{10,20}$/.test(ADSENSE_RAW)
  ? (ADSENSE_RAW.startsWith("ca-") ? ADSENSE_RAW : "ca-" + ADSENSE_RAW)
  : "";

function renderAdSlot(placement = "infeed") {
  if (!ADSENSE_CLIENT) return "";
  return `<aside class="ad-slot ad-${esc(placement)}" aria-label="Advertisement">
  <span class="ad-slot-label">Advertisement</span>
  <ins class="adsbygoogle" style="display:block" data-ad-client="${esc(ADSENSE_CLIENT)}" data-ad-format="auto" data-full-width-responsive="true"></ins>
  <script>(adsbygoogle = window.adsbygoogle || []).push({});<\/script>
</aside>`;
}

function renderNewsletter() {
  const actionAttr = site.newsletterAction ? ` action="${esc(site.newsletterAction)}" method="POST"` : ` onsubmit="event.preventDefault(); document.getElementById('nl-status').textContent='Thanks! Newsletter signup form is live — connect Formspree or Buttondown in data/site.json to collect subscribers.';"`;
  return `<section class="newsletter-box" id="newsletter" aria-labelledby="newsletter-heading">
  <div>
    <h2 id="newsletter-heading">Get the PulseBrief Morning Digest</h2>
    <p>One crisp daily email with top AI breakthroughs, sports highlights, entertainment picks, and verified India &amp; remote job alerts.</p>
  </div>
  <form class="newsletter-form"${actionAttr}>
    <label for="nl-email" class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;">Email address</label>
    <input id="nl-email" type="email" name="email" placeholder="you@example.com" required autocomplete="email" />
    <button type="submit">Subscribe Free</button>
    <div id="nl-status" class="newsletter-note">Free daily brief · Zero spam · Unsubscribe anytime.</div>
  </form>
</section>`;
}

function trendingItems(p) {
  const sorted = [...articles].sort((a, b) => new Date(b.publishedIso) - new Date(a.publishedIso));
  const picks = [];
  for (const cat of ["ai", "sports", "entertainment"]) {
    const a = sorted.find((x) => x.category === cat);
    if (a) picks.push(a);
  }
  for (const a of sorted) if (picks.length < 5 && !picks.includes(a)) picks.push(a);
  const items = picks.map((a) => `<a class="trending-item" href="${p}articles/${esc(a.slug)}/index.html"><span class="trending-cat cat-${esc(a.category)}">${esc(a.categoryLabel)}</span>${esc(a.title)}${hasVideo(a) ? ` <span class="trending-video" title="Includes video">${PLAY_SVG}</span>` : ""}</a>`);
  if (jobs[0]) items.push(`<a class="trending-item" href="${p}jobs/${esc(jobs[0].slug)}/index.html"><span class="trending-cat cat-jobs">Jobs</span>${esc(jobs[0].title)} · ${esc(jobs[0].company)}</a>`);
  return items.join("\n        ");
}

function renderLayout({ title, description, canonicalPath, ogType = "website", ogImage, depth = 0, activeNav = "", jsonLd = null, bodyHtml, pageType = "", articleMeta = null, noindex = false }) {
  const p = relPrefix(depth);
  const canonicalUrl = canonicalPath ? `${BASE}/${canonicalPath.replace(/^\/+/, "")}` : `${BASE}/`;
  const imageUrl = ogImage ? `${BASE}/${ogImage.replace(/^\/+/, "")}` : `${BASE}/assets/images/ai-news.jpg`;
  const adsenseHead = ADSENSE_CLIENT
    ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(ADSENSE_CLIENT)}" crossorigin="anonymous"></script>`
    : "";

  const ldList = jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]) : [];
  const ldScript = ldList.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/<\//g, "\\u003c")}</script>`).join("\n  ");
  const articleOg = articleMeta
    ? `<meta property="article:published_time" content="${esc(articleMeta.published)}" />
  <meta property="article:modified_time" content="${esc(articleMeta.modified || articleMeta.published)}" />
  <meta property="article:section" content="${esc(articleMeta.section)}" />`
    : "";

  return `<!DOCTYPE html>
<html lang="${esc(site.language)}" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <script>(function(){try{var t=localStorage.getItem("pb-theme");document.documentElement.setAttribute("data-theme",t==="dark"?"dark":"light");}catch(e){document.documentElement.setAttribute("data-theme","light");}})();<\/script>
  <meta name="theme-color" content="#ffffff" />
  <meta name="color-scheme" content="light dark" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <meta name="robots" content="${noindex ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"}" />
  <meta name="googlebot" content="${noindex ? "noindex, follow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"}" />
  <link rel="icon" type="image/png" sizes="96x96" href="${p}favicon-96.png" />
  <link rel="apple-touch-icon" href="${BASE}/assets/images/logo.png" />
  <link rel="canonical" href="${esc(canonicalUrl)}" />
  <link rel="alternate" type="application/rss+xml" title="${esc(site.name)} RSS Feed" href="${BASE}/rss.xml" />
  <meta property="og:site_name" content="${esc(site.name)}" />
  <meta property="og:type" content="${esc(ogType)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:image" content="${esc(imageUrl)}" />
  <meta property="og:image:width" content="1280" />
  <meta property="og:image:height" content="720" />
  <meta property="og:image:alt" content="${esc(title)}" />
  <meta property="og:locale" content="en_IN" />
  ${articleOg}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(imageUrl)}" />
  ${site.googleSiteVerification ? '<meta name="google-site-verification" content="' + esc(site.googleSiteVerification) + '" />' : ""}
  <link rel="stylesheet" href="${p}assets/styles.css" />
  ${adsenseHead}
  ${ldScript}
</head>
<body${pageType === "article" ? ' class="is-article"' : ""}>
  ${pageType === "article" ? '<div class="read-progress" aria-hidden="true"><span id="read-progress-bar"></span></div>' : ""}
  <div class="topbar">
    <div class="container topbar-inner">
      <div>
        <span class="topbar-badge">Daily Edition</span>
        <span>Updated ${esc(site.lastUpdatedLabel)}</span>
      </div>
      <div class="topbar-links">
        <a href="${p}rss.xml">RSS Feed</a>
        <a href="${p}sitemap.xml">Sitemap</a>
        <a href="${p}index.html#newsletter">Newsletter</a>
      </div>
    </div>
  </div>

  <header class="site-header">
    <div class="container header-inner">
      <a href="${p}index.html" class="brand">
        <span class="brand-name">PulseBrief<span>Daily</span></span>
        <span class="brand-tagline">${esc(site.tagline)}</span>
      </a>
      <nav class="main-nav" aria-label="Primary Navigation">
        <a href="${p}index.html"${activeNav === "home" ? ' class="active"' : ""}>Home</a>
        <a href="${p}ai/index.html"${activeNav === "ai" ? ' class="active"' : ""}>AI &amp; Tech</a>
        <a href="${p}sports/index.html"${activeNav === "sports" ? ' class="active"' : ""}>Sports</a>
        <a href="${p}entertainment/index.html"${activeNav === "entertainment" ? ' class="active"' : ""}>Entertainment</a>
        <a href="${p}jobs/index.html"${activeNav === "jobs" ? ' class="active"' : ""}>Job Alerts</a>
        <a href="${p}index.html#newsletter" class="nav-cta">Subscribe</a>
        ${site.youtubeChannelUrl ? `<a href="${esc(site.youtubeChannelUrl)}" class="nav-yt" target="_blank" rel="noopener noreferrer" aria-label="Subscribe to ${esc(site.youtubeChannelName || "YouTube")} on YouTube"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z"/></svg><span>YouTube</span></a>` : ""}
      </nav>
      <button type="button" class="theme-toggle" id="theme-toggle" aria-label="Switch to dark mode" title="Switch to dark mode" aria-pressed="false">
        <svg class="icon-moon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21 14.5A8.5 8.5 0 0 1 9.5 3a7 7 0 1 0 11.5 11.5z"/></svg>
        <svg class="icon-sun" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></g></svg>
        <span class="theme-label">Dark</span>
      </button>
    </div>
  </header>

  <div class="trending-strip" aria-label="Trending today">
    <div class="container trending-inner">
      <span class="trending-label"><span class="trending-dot" aria-hidden="true"></span>Trending Today</span>
      <div class="trending-track">
        ${trendingItems(p)}
      </div>
    </div>
  </div>

  <main>
    ${bodyHtml}
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid footer-grid-4">
        <div>
          <div class="footer-brand">PulseBrief Daily</div>
          <p>${esc(site.description)}</p>
          ${site.youtubeChannelUrl ? `<a href="${esc(site.youtubeChannelUrl)}" class="footer-yt-btn" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8zM9.6 15.6V8.4l6.3 3.6-6.3 3.6z"/></svg><span>Subscribe to ${esc(site.youtubeChannelName || "YouTube")} on YouTube</span></a>` : ""}
        </div>
        <div>
          <h4>Sections</h4>
          <ul>
            <li><a href="${p}ai/index.html">AI &amp; Tech News</a></li>
            <li><a href="${p}sports/index.html">Sports &amp; Cricket</a></li>
            <li><a href="${p}entertainment/index.html">Entertainment &amp; Streaming</a></li>
            <li><a href="${p}jobs/index.html">Verified Job Alerts</a></li>
          </ul>
        </div>
        <div>
          <h4>Feeds &amp; Indexing</h4>
          <ul>
            <li><a href="${p}rss.xml">RSS 2.0 Feed</a></li>
            <li><a href="${p}sitemap.xml">XML Sitemap</a></li>
            <li><a href="${p}news-sitemap.xml">Google News Sitemap</a></li>
            <li><a href="${p}robots.txt">Robots.txt</a></li>
          </ul>
        </div>
        <div>
          <h4>Company &amp; Legal</h4>
          <ul>
            <li><a href="${p}about/index.html">About Us</a></li>
            <li><a href="${p}contact/index.html">Contact</a></li>
            <li><a href="${p}privacy-policy/index.html">Privacy Policy</a></li>
            <li><a href="${p}terms/index.html">Terms &amp; Conditions</a></li>
            <li><a href="${p}editorial-policy/index.html">Editorial &amp; Fact-Checking Policy</a></li>
            <li><a href="${p}disclaimer/index.html">Disclaimer &amp; Disclosure</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <span>&copy; 2026 ${esc(site.name)}. Independent daily coverage of AI &amp; Tech, Sports, Entertainment, and verified career openings.</span>
        <span>Edition: ${esc(site.editionDate)} · Asia/Kolkata (IST)</span>
      </div>
    </div>
  </footer>
  <script>(function () {
    var root = document.documentElement;
    var btn = document.getElementById("theme-toggle");
    function sync() {
      var dark = root.getAttribute("data-theme") === "dark";
      if (btn) {
        btn.setAttribute("aria-pressed", dark ? "true" : "false");
        btn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
        btn.setAttribute("title", dark ? "Switch to light mode" : "Switch to dark mode");
        var lbl = btn.querySelector(".theme-label");
        if (lbl) lbl.textContent = dark ? "Light" : "Dark";
      }
      var mc = document.querySelector('meta[name="theme-color"]');
      if (mc) mc.setAttribute("content", dark ? "#0d1117" : "#ffffff");
    }
    sync();
    if (btn) btn.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("pb-theme", next); } catch (e) {}
      sync();
    });
  
    // Reading progress bar (article pages)
    var bar = document.getElementById("read-progress-bar");
    var art = document.getElementById("article-main");
    if (bar && art) {
      var tick = function () {
        var top = art.getBoundingClientRect().top + window.scrollY;
        var h = art.offsetHeight - window.innerHeight * 0.6;
        var p = h > 0 ? (window.scrollY - top + window.innerHeight * 0.2) / h : 1;
        p = Math.max(0, Math.min(1, p));
        bar.style.width = (p * 100).toFixed(2) + "%";
      };
      window.addEventListener("scroll", tick, { passive: true });
      window.addEventListener("resize", tick);
      tick();
    }
  
    // Share: copy link
    document.querySelectorAll("[data-copy-url]").forEach(function (b) {
      b.addEventListener("click", function () {
        var url = b.getAttribute("data-copy-url") || location.href;
        var label = b.querySelector(".share-copy-label");
        var done = function () { if (label) { var old = label.textContent; label.textContent = "Copied!"; setTimeout(function () { label.textContent = old; }, 1800); } };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(done, function () { window.prompt("Copy this link:", url); });
        } else { window.prompt("Copy this link:", url); }
      });
    });
  
    // Jobs by category filter + job search (homepage Jobs section and /jobs/)
    document.querySelectorAll("[data-job-filter]").forEach(function (bar) {
      var section = bar.closest("section") || bar.parentElement;
      var grid = section.querySelector("[data-job-grid]") || bar.parentElement.querySelector("[data-job-grid]");
      if (!grid) return;
      var cards = Array.prototype.slice.call(grid.querySelectorAll(".job-card"));
      var pillsJ = Array.prototype.slice.call(bar.querySelectorAll(".job-cat-pill"));
      var q = bar.querySelector(".job-search-input");
      var st = bar.querySelector(".job-filter-status");
      var cur = "all";
      function run() {
        var text = q ? q.value.trim().toLowerCase() : "";
        var terms = text ? text.split(/\\s+/) : [];
        var n = 0;
        cards.forEach(function (c) {
          var okC = cur === "all" || c.getAttribute("data-jobcat") === cur;
          var hay = (c.getAttribute("data-search") || "") + " " + (c.textContent || "").toLowerCase();
          var okQ = terms.every(function (t) { return hay.indexOf(t) !== -1; });
          var show = okC && okQ;
          c.classList.toggle("job-hide", !show);
          if (show) n++;
        });
        if (st) st.textContent = (cur === "all" && !text) ? "" : "Showing " + n + (n === 1 ? " job" : " jobs") + (cur !== "all" ? " in " + cur : "") + (text ? ' for "' + q.value.trim() + '"' : "") + (n === 0 ? ". Try another category or search." : "");
      }
      pillsJ.forEach(function (b) {
        b.addEventListener("click", function () {
          cur = b.getAttribute("data-job-filter-value");
          pillsJ.forEach(function (x) { var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-pressed", on ? "true" : "false"); });
          run();
        });
      });
      if (q) q.addEventListener("input", run);
    });

    // Homepage category filter + instant search
    var pills = Array.prototype.slice.call(document.querySelectorAll(".filter-pill"));
    var input = document.getElementById("site-search");
    if (pills.length) {
      var current = "all";
      var status = document.getElementById("filter-status");
      var none = document.getElementById("no-results");
      var apply = function () {
        var q = input ? input.value.trim().toLowerCase() : "";
        var terms = q ? q.split(/\\s+/) : [];
        var shown = 0;
        document.querySelectorAll("[data-cat]").forEach(function (el) {
          var okCat = current === "all" || el.getAttribute("data-cat") === current;
          var hay = el.getAttribute("data-search") || "";
          var okQ = terms.every(function (t) { return hay.indexOf(t) !== -1; });
          var show = okCat && okQ;
          el.hidden = !show;
          if (show && !el.classList.contains("rail-item")) shown++;
        });
        document.querySelectorAll("[data-section]").forEach(function (sec) {
          var any = Array.prototype.some.call(sec.querySelectorAll("[data-cat]"), function (el) { return !el.hidden; });
          sec.hidden = !any;
        });
        var hero = document.querySelector('[data-filter-block="hero"]');
        if (hero) {
          var heroVisible = Array.prototype.some.call(hero.querySelectorAll("[data-cat]"), function (el) { return !el.hidden; });
          hero.hidden = !heroVisible;
          var rail = hero.querySelector(".hero-rail");
          if (rail) rail.hidden = !Array.prototype.some.call(rail.querySelectorAll("[data-cat]"), function (el) { return !el.hidden; });
          var hc = hero.querySelector(".hero-card");
          hero.classList.toggle("hero-single", !!(hc && !hc.hidden && rail && rail.hidden) || !!(hc && hc.hidden));
        }
        if (none) none.hidden = shown !== 0;
        if (status) {
          if (current === "all" && !q) status.textContent = "";
          else status.textContent = shown + (shown === 1 ? " result" : " results") + (q ? ' for "' + input.value.trim() + '"' : "");
        }
      };
      var setFilter = function (f) {
        current = f;
        pills.forEach(function (p) {
          var on = p.getAttribute("data-filter") === f;
          p.classList.toggle("active", on);
          p.setAttribute("aria-pressed", on ? "true" : "false");
        });
        apply();
      };
      pills.forEach(function (p) { p.addEventListener("click", function () { setFilter(p.getAttribute("data-filter")); }); });
      document.querySelectorAll(".linklike[data-filter]").forEach(function (b) {
        b.addEventListener("click", function () { if (input) input.value = ""; setFilter("all"); });
      });
      if (input) input.addEventListener("input", apply);
      try {
        var qp = new URLSearchParams(window.location.search).get("q");
        if (input && qp) { input.value = qp; apply(); }
      } catch (e) {}
    }
  })();
  </script>
</body>
</html>
`;
}

function renderArticleCard(a, depth = 0) {
  const p = relPrefix(depth);
  return `<article class="card" data-cat="${esc(a.category)}" data-search="${searchText(a.title, a.summary, a.categoryLabel, a.tags || [], a.sourceName)}">
  <a class="card-img" href="${p}articles/${esc(a.slug)}/index.html" tabindex="-1" aria-hidden="true">
    <img src="${p}${esc(a.image)}" alt="${esc(a.imageAlt)}" loading="lazy" decoding="async" width="640" height="360" />
    ${videoBadge(a)}
  </a>
  <div class="card-body">
    <div class="card-kicker"><span class="pill ${pillClass(a.category)}">${esc(a.categoryLabel)}</span>${hasVideo(a) ? '<span class="watch-chip">&#9654; Watch</span>' : ""}</div>
    <h3 class="card-title"><a href="${p}articles/${esc(a.slug)}/index.html">${esc(a.title)}</a></h3>
    <p class="card-summary">${esc(a.summary)}</p>
    <div class="meta-row">
      <span>${fmtDate(a.date)}</span>
      <span>&middot;</span>
      <span>${esc(a.readTime)}</span>
    </div>
  </div>
</article>`;
}

const JOB_CAT_ICON_PATHS = {
  "all": '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  "all-india-govt-jobs": '<path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10l10-6 10 6z"/>',
  "state-govt-jobs": '<path d="M4 21V4h11l-1.5 4L15 12H4"/>',
  "bank-jobs": '<path d="M3 21h18M4 10h16M12 3 3 8h18zM6 10v8M10 10v8M14 10v8M18 10v8"/>',
  "teaching-jobs": '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/>',
  "engineering-jobs": '<circle cx="12" cy="12" r="3"/><path d="M12 19v3M5 12H2M22 12h-3M12 5V2"/>',
  "railway-jobs": '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 21l-2-4M15 21l2-4"/>',
  "police-defence-jobs": '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  "it-jobs": '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20M9 9l-2 2 2 2M15 9l2 2-2 2"/>'
};
function jobCatIcon(slug) {
  const d = JOB_CAT_ICON_PATHS[slug] || JOB_CAT_ICON_PATHS.all;
  return `<svg class="job-cat-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}

const JOB_CATEGORIES = ["All India Govt Jobs", "State Govt Jobs", "Bank Jobs", "Teaching Jobs", "Engineering Jobs", "Railway Jobs", "Police/Defence Jobs", "IT Jobs"];

function jobCatSlug(c = "") {
  return String(c).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function renderJobFilterBar(depth = 0, withSearch = true) {
  const counts = {};
  for (const j of jobs) counts[j.jobCategory] = (counts[j.jobCategory] || 0) + 1;
  return `<div class="job-filter" data-job-filter>
    <div class="job-filter-head">
      <span class="job-filter-label" id="job-filter-label-${depth}"><span class="job-filter-label-icon" aria-hidden="true">&#128188;</span> Jobs by category</span>
      ${withSearch ? `<label class="job-search"><span class="sr-only">Search jobs</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" class="job-search-input" placeholder="Search jobs, boards, posts…" autocomplete="off" /></label>` : ""}
    </div>
    <div class="job-cat-pills" role="group" aria-labelledby="job-filter-label-${depth}">
      <button type="button" class="job-cat-pill active" data-job-filter-value="all" data-jc="all" aria-pressed="true">${jobCatIcon("all")}<span>All Jobs</span></button>
      ${JOB_CATEGORIES.map((c) => `<button type="button" class="job-cat-pill" data-job-filter-value="${esc(c)}" data-jc="${jobCatSlug(c)}" aria-pressed="false">${jobCatIcon(jobCatSlug(c))}<span>${esc(c)}</span></button>`).join("\n      ")}
    </div>
    <p class="job-filter-status" aria-live="polite"></p>
  </div>`;
}

function jobMetaTags(j) {
  const tags = [`<span class="job-tag">${esc(j.location)}</span>`];
  if (j.vacancies) tags.push(`<span class="job-tag job-tag-vac">${esc(j.vacancies)} ${/^\d/.test(String(j.vacancies)) && !/slot|tentative/i.test(String(j.vacancies)) ? "vacancies" : ""}</span>${/tentative/i.test(String(j.vacancies)) ? "" : ""}`.replace(/ \(/, " vacancies (").replace(/ $/, ""));
  if (j.lastDate) tags.push(`<span class="job-tag job-tag-date">Last date: ${esc(j.lastDate)}</span>`);
  tags.push(`<span class="job-tag">${esc(j.typeLabel)}</span>`);
  return tags.join("\n    ");
}

function renderJobCard(j, depth = 0) {
  const p = relPrefix(depth);
  return `<article class="job-card" data-cat="jobs" data-jobcat="${esc(j.jobCategory || j.category)}" data-search="${searchText(j.title, j.company, j.location, j.summary, j.category, j.jobCategory, j.qualification, "jobs job")}">
  <div class="job-top">
    <div>
      <span class="pill pill-jobs jc-${jobCatSlug(j.jobCategory || j.category)}">${esc(j.jobCategory || j.category)}</span>
      <h3 class="job-title" style="margin-top:8px;"><a href="${p}jobs/${esc(j.slug)}/index.html">${esc(j.title)}</a></h3>
      <div class="job-company">${esc(j.company)}</div>
    </div>
  </div>
  <div class="job-meta">
    ${jobMetaTags(j)}
  </div>
  <p class="job-summary">${esc(j.summary)}</p>
  <div class="job-actions">
    <a class="btn btn-jobs" href="${esc(j.applyUrl)}" target="_blank" rel="noopener noreferrer">Apply on Official Site &rarr;</a>
    <a class="btn btn-outline" href="${p}jobs/${esc(j.slug)}/index.html">Job Details</a>
  </div>
</article>`;
}

// ---- Structured-data helpers (schema.org) ----
const LOGO_URL = `${BASE}/assets/images/logo.png`;
const ORG_ID = `${BASE}/#organization`;
const PUBLISHER_LD = {
  "@type": "NewsMediaOrganization",
  "@id": ORG_ID,
  name: site.name,
  url: BASE + "/",
  logo: { "@type": "ImageObject", url: LOGO_URL, width: 512, height: 512 }
};
function absUrl(path) {
  return `${BASE}/${String(path || "").replace(/^\/+/, "")}`;
}
function breadcrumbLd(items) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: it.url }))
  };
}
function collectionLd({ name, description, path, items }) {
  const url = absUrl(path);
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": url,
    name,
    description,
    url,
    inLanguage: site.language,
    isPartOf: { "@type": "WebSite", "@id": `${BASE}/#website`, name: site.name, url: BASE + "/" },
    publisher: { "@id": ORG_ID },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: items.length,
      itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, url: it.url, name: it.name }))
    }
  };
}

// 1. Homepage
const featured = articles.find((a) => a.featured) || articles[0];
const railStories = articles.filter((a) => a.slug !== featured.slug).slice(0, 4);
const aiArticles = articles.filter((a) => a.category === "ai");
const sportsArticles = articles.filter((a) => a.category === "sports");
const entArticles = articles.filter((a) => a.category === "entertainment");

const homeBody = `
<section class="hero-section">
  <div class="container hero-grid" data-filter-block="hero">
    <article class="hero-card" data-cat="${esc(featured.category)}" data-search="${searchText(featured.title, featured.summary, featured.categoryLabel, featured.tags || [])}">
      <a class="hero-img-wrap" href="articles/${esc(featured.slug)}/index.html" tabindex="-1" aria-hidden="true">
        <img src="${esc(featured.image)}" alt="${esc(featured.imageAlt)}" width="1280" height="720" fetchpriority="high" decoding="async" />
        <span class="hero-img-shade" aria-hidden="true"></span>
        <span class="hero-img-badges">
          <span class="pill ${pillClass(featured.category)}">Top Story · ${esc(featured.categoryLabel)}</span>
          ${videoBadge(featured, "Watch Video")}
        </span>
      </a>
      <div class="hero-body">
        <h1 class="hero-title"><a href="articles/${esc(featured.slug)}/index.html">${esc(featured.title)}</a></h1>
        <p class="hero-summary">${esc(featured.summary)}</p>
        <div class="meta-row">
          <span>${fmtDate(featured.date)}</span>
          <span>&middot;</span>
          <span>${esc(featured.readTime)}</span>
          <a class="hero-cta" href="articles/${esc(featured.slug)}/index.html">${hasVideo(featured) ? "Read &amp; Watch" : "Read Story"} &rarr;</a>
        </div>
      </div>
    </article>

    <aside class="hero-rail" aria-label="Latest Headlines">
      <h2 class="rail-heading">Today's Top Briefs</h2>
      <ul class="rail-list">
        ${railStories.map((a) => `<li class="rail-item" data-cat="${esc(a.category)}" data-search="${searchText(a.title, a.summary, a.categoryLabel, a.tags || [])}">
          <a class="rail-thumb" href="articles/${esc(a.slug)}/index.html" tabindex="-1" aria-hidden="true">
            <img src="${esc(a.image)}" alt="" loading="lazy" decoding="async" width="160" height="90" />
            ${hasVideo(a) ? `<span class="rail-play">${PLAY_SVG}</span>` : ""}
          </a>
          <div class="rail-text">
            <span class="pill ${pillClass(a.category)}">${esc(a.categoryLabel)}</span>
            <h3><a href="articles/${esc(a.slug)}/index.html">${esc(a.title)}</a></h3>
            <span class="rail-meta">${esc(a.readTime)}${hasVideo(a) ? " · &#9654; Video" : ""}</span>
          </div>
        </li>`).join("")}
      </ul>
    </aside>
  </div>
</section>

<div class="container">
  <section class="discover-bar" aria-label="Find stories">
    <div class="discover-head">
      <div>
        <h2 class="discover-title">Explore Today's Edition</h2>
        <p class="discover-sub">AI &amp; Tech · Sports · Entertainment · Active Jobs — pick a topic or search.</p>
      </div>
      <div class="search-box">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <label for="site-search" class="sr-only">Search stories and jobs</label>
        <input type="search" id="site-search" placeholder="Search news, teams, movies, jobs…" autocomplete="off" />
      </div>
    </div>
    <div class="filter-pills" role="group" aria-label="Filter by category">
      <button type="button" class="filter-pill active" data-filter="all" aria-pressed="true">All</button>
      <button type="button" class="filter-pill fp-ai" data-filter="ai" aria-pressed="false">AI &amp; Tech</button>
      <button type="button" class="filter-pill fp-sports" data-filter="sports" aria-pressed="false">Sports</button>
      <button type="button" class="filter-pill fp-entertainment" data-filter="entertainment" aria-pressed="false">Entertainment</button>
      <button type="button" class="filter-pill fp-jobs" data-filter="jobs" aria-pressed="false">Jobs</button>
    </div>
    <p class="filter-status" id="filter-status" aria-live="polite"></p>
  </section>

  ${renderAdSlot("below-lead")}

  <section class="section" aria-labelledby="ai-heading" data-section="ai">
    <div class="section-header section-ai">
      <h2 id="ai-heading" class="section-title">AI &amp; Technology</h2>
      <a class="section-more" href="ai/index.html">All AI News &rarr;</a>
    </div>
    <div class="card-grid">
      ${aiArticles.map((a) => renderArticleCard(a, 0)).join("")}
    </div>
  </section>

  <section class="section" aria-labelledby="sports-heading" data-section="sports">
    <div class="section-header section-sports">
      <h2 id="sports-heading" class="section-title">Sports &amp; Cricket</h2>
      <a class="section-more" href="sports/index.html">All Sports News &rarr;</a>
    </div>
    <div class="card-grid">
      ${sportsArticles.map((a) => renderArticleCard(a, 0)).join("")}
    </div>
  </section>

  <section class="section" aria-labelledby="ent-heading" data-section="entertainment">
    <div class="section-header section-entertainment">
      <h2 id="ent-heading" class="section-title">Entertainment &amp; Streaming</h2>
      <a class="section-more" href="entertainment/index.html">All Entertainment &rarr;</a>
    </div>
    <div class="card-grid">
      ${entArticles.map((a) => renderArticleCard(a, 0)).join("")}
    </div>
  </section>

  ${renderAdSlot("in-feed")}

  <section class="section" aria-labelledby="jobs-heading" data-section="jobs">
    <div class="section-header section-jobs">
      <h2 id="jobs-heading" class="section-title">Verified Job Alerts (Govt, Bank, Railway, Defence &amp; IT)</h2>
      <a class="section-more" href="jobs/index.html">All Open Roles &rarr;</a>
    </div>
    ${renderJobFilterBar(0, false)}
    <div class="job-grid" data-job-grid>
      ${jobs.map((j) => renderJobCard(j, 0)).join("")}
    </div>
  </section>

  <p class="no-results" id="no-results" hidden>No stories match your search. Try another keyword or tap <button type="button" class="linklike" data-filter="all">All</button>.</p>

  ${renderNewsletter()}
</div>
`;

const homeLd = [
  {
    "@context": "https://schema.org",
    "@type": "NewsMediaOrganization",
    "@id": ORG_ID,
    name: site.name,
    alternateName: "PulseBrief",
    url: BASE + "/",
    logo: { "@type": "ImageObject", url: LOGO_URL, width: 512, height: 512 },
    description: site.description,
    email: site.contactEmail || "apnastylerule@gmail.com",
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "editorial",
      email: site.contactEmail || "apnastylerule@gmail.com",
      availableLanguage: ["English", "Hindi"]
    },
    publishingPrinciples: `${BASE}/editorial-policy/`
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${BASE}/#website`,
    name: site.name,
    url: BASE + "/",
    description: site.description,
    inLanguage: site.language,
    publisher: { "@id": ORG_ID },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${BASE}/?q={search_term_string}` },
      "query-input": "required name=search_term_string"
    }
  }
];

writeOut("index.html", renderLayout({
  title: `${site.name} — AI, Sports, Entertainment News & Verified Job Alerts`,
  description: site.description,
  canonicalPath: "",
  depth: 0,
  activeNav: "home",
  jsonLd: homeLd,
  bodyHtml: homeBody
}));

// 2. Category Pages (AI, Sports, Entertainment)
for (const cat of site.categories.filter((c) => c.id !== "jobs")) {
  const list = articles.filter((a) => a.category === cat.id);
  const catBody = `
  <section class="cat-banner">
    <div class="container">
      <span class="pill ${pillClass(cat.id)}">${esc(cat.label)}</span>
      <h1>${esc(cat.label)} News</h1>
      <p>${esc(cat.description)}</p>
    </div>
  </section>
  <div class="container">
    ${list.length ? `<a class="cat-hero-img" href="../articles/${esc(list[0].slug)}/index.html" aria-label="${esc(list[0].title)}"><img src="../${esc(list[0].image)}" alt="${esc(list[0].imageAlt)}" width="1280" height="720" fetchpriority="high" decoding="async" /></a>` : ""}
    <div class="card-grid">
      ${list.map((a) => renderArticleCard(a, 1)).join("")}
    </div>
    ${renderAdSlot("category-bottom")}
    ${renderNewsletter()}
  </div>`;

  writeOut(`${cat.id}/index.html`, renderLayout({
    title: `${cat.label} News — Latest ${cat.label} Headlines & Updates | ${site.name}`,
    description: `${cat.description} Read the latest ${cat.label} news, explained in clear, original articles by ${site.name}.`,
    canonicalPath: `${cat.id}/`,
    ogImage: list.length ? list[0].image : undefined,
    depth: 1,
    activeNav: cat.id,
    jsonLd: [
      collectionLd({ name: `${cat.label} News`, description: cat.description, path: `${cat.id}/`, items: list.map((a) => ({ url: `${BASE}/articles/${a.slug}/`, name: a.title })) }),
      breadcrumbLd([{ name: "Home", url: BASE + "/" }, { name: cat.label, url: `${BASE}/${cat.id}/` }])
    ],
    bodyHtml: catBody
  }));
}

// 3. Jobs Category Page
const jobsCat = site.categories.find((c) => c.id === "jobs");
const jobsBody = `
<section class="cat-banner">
  <div class="container">
    <span class="pill pill-jobs">Live Openings</span>
    <h1>Verified Job Alerts: Govt, Bank, Railway, Defence, Teaching &amp; IT</h1>
    <p>Latest government, bank, railway, defence, teaching and IT job openings, each with eligibility, vacancy details, important dates and direct links to the official notification and application portal.</p>
  </div>
</section>
<div class="container">
  <div class="cat-hero-img jobs-hero-img">
    <img src="../assets/images/job-alerts.jpg" alt="North Block of the Central Secretariat, seat of the Government of India, New Delhi" width="1280" height="720" fetchpriority="high" decoding="async" />
    <p class="img-credit-line">Photo: BhuyanBhaskar · CC BY-SA 4.0, via Wikimedia Commons</p>
  </div>
  ${renderJobFilterBar(1, true)}
  <div class="job-grid" data-job-grid>
    ${jobs.map((j) => renderJobCard(j, 1)).join("")}
  </div>
  ${renderAdSlot("jobs-bottom")}
  ${renderNewsletter()}
</div>`;

writeOut("jobs/index.html", renderLayout({
  title: `Verified Govt, Bank, Railway & IT Job Alerts (India) — ${site.name}`,
  description: jobsCat.description,
  canonicalPath: "jobs/",
  ogImage: "assets/images/job-alerts.jpg",
  depth: 1,
  activeNav: "jobs",
  jsonLd: [
    collectionLd({ name: "Job Alerts", description: jobsCat.description, path: "jobs/", items: jobs.map((j) => ({ url: `${BASE}/jobs/${j.slug}/`, name: j.title })) }),
    breadcrumbLd([{ name: "Home", url: BASE + "/" }, { name: "Job Alerts", url: BASE + "/jobs/" }])
  ],
  bodyHtml: jobsBody
}));

// 4. Individual Article Pages with NewsArticle JSON-LD
for (const a of articles) {
  const sameCat = articles.filter((x) => x.slug !== a.slug && x.category === a.category);
  const others = articles.filter((x) => x.slug !== a.slug && x.category !== a.category)
    .sort((x, y) => new Date(y.publishedIso) - new Date(x.publishedIso));
  const related = [...sameCat, ...others].slice(0, 3);
  const pageUrl = `${BASE}/articles/${a.slug}/`;
  const shareText = encodeURIComponent(a.title);
  const shareUrl = encodeURIComponent(pageUrl);
  const modifiedIso = a.modifiedIso || a.publishedIso;
  const articleLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    "@id": `${pageUrl}#article`,
    headline: a.title.slice(0, 110),
    description: a.summary,
    image: [{
      "@type": "ImageObject",
      url: `${BASE}/${a.image}`,
      width: 1280,
      height: 720,
      ...(a.imageAlt ? { caption: a.imageAlt } : {})
    }],
    thumbnailUrl: `${BASE}/${a.image}`,
    datePublished: a.publishedIso,
    dateModified: modifiedIso,
    author: { "@type": "Organization", name: "PulseBrief Editorial Desk", url: `${BASE}/editorial-policy/` },
    publisher: PUBLISHER_LD,
    mainEntityOfPage: { "@type": "WebPage", "@id": pageUrl },
    articleSection: a.categoryLabel,
    keywords: a.tags.join(", "),
    inLanguage: site.language,
    isAccessibleForFree: true
  };
  const articleLdList = [articleLd, breadcrumbLd([
    { name: "Home", url: BASE + "/" },
    { name: a.categoryLabel, url: `${BASE}/${a.category}/` },
    { name: a.title, url: pageUrl }
  ])];
  if (hasVideo(a)) {
    const vid = a.videoUrl.split("/embed/")[1].split(/[?&]/)[0];
    const videoLd = {
      "@type": "VideoObject",
      name: a.videoTitle || a.title,
      description: a.summary,
      thumbnailUrl: [`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`, `${BASE}/${a.image}`],
      uploadDate: a.publishedIso,
      embedUrl: a.videoUrl
    };
    articleLd.video = videoLd;
    articleLdList.push({ "@context": "https://schema.org", ...videoLd });
  }

  const shareRow = `<div class="share-row" aria-label="Share this story">
        <span class="share-label">Share</span>
        <button type="button" class="share-btn share-copy" data-copy-url="${esc(pageUrl)}">
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>
          <span class="share-copy-label">Copy Link</span>
        </button>
        <a class="share-btn share-wa" href="https://wa.me/?text=${shareText}%20${shareUrl}" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.5-.3z"/></svg>
          WhatsApp
        </a>
        <a class="share-btn share-x" href="https://twitter.com/intent/tweet?text=${shareText}&amp;url=${shareUrl}" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M18.9 2H22l-7.3 8.3L23 22h-6.6l-5.2-6.8L5.3 22H2.2l7.8-8.9L1.5 2h6.8l4.7 6.2L18.9 2zm-1.2 18h1.7L7 3.8H5.1L17.7 20z"/></svg>
          X / Twitter
        </a>
      </div>`;

  const videoBlock = hasVideo(a) ? `
      <section class="video-block" aria-labelledby="watch-heading">
        <h2 id="watch-heading" class="video-heading"><span class="video-heading-icon">${PLAY_SVG}</span>Watch: ${esc(a.videoTitle || a.title)}</h2>
        <div class="video-frame">
          <iframe src="${esc(a.videoUrl)}" title="${esc(a.videoTitle || a.title)}" loading="lazy" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
        </div>
        <p class="video-note">Official video via YouTube. <a href="${esc(a.videoUrl.replace("/embed/", "/watch?v="))}" target="_blank" rel="noopener noreferrer">Open on YouTube &rarr;</a></p>
      </section>` : "";

  const articleBody = `
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="../../index.html">Home</a> <span>/</span>
      <a href="../../${esc(a.category)}/index.html">${esc(a.categoryLabel)}</a> <span>/</span>
      <span>${esc(a.title)}</span>
    </nav>

    <article class="article-shell" id="article-main">
      <div class="article-kicker"><span class="pill ${pillClass(a.category)}">${esc(a.categoryLabel)}</span>${hasVideo(a) ? `<a class="watch-chip" href="#watch-heading">&#9654; Watch Video</a>` : ""}</div>
      <h1>${esc(a.title)}</h1>
      <p class="article-lead">${esc(a.summary)}</p>
      <div class="meta-row article-meta">
        <span>By <a href="../../editorial-policy/index.html" class="byline-link">PulseBrief Editorial Desk</a></span>
        <span>&middot;</span>
        <span>Published <time datetime="${esc(a.publishedIso)}">${fmtDate(a.publishedIso)}</time></span>
        <span>&middot;</span>
        <span>${esc(a.readTime)}</span>
      </div>

      ${shareRow}

      <figure class="article-hero-img">
        <img src="../../${esc(a.image)}" alt="${esc(a.imageAlt)}" width="1280" height="720" fetchpriority="high" decoding="async" />
        <figcaption>
          <span class="caption-text">${esc(a.imageAlt)}</span>
          ${a.imageCredit ? `<span class="caption-credit">${esc(a.imageCredit)}</span>` : ""}
        </figcaption>
      </figure>

      <div class="takeaways">
        <h2><span aria-hidden="true">&#9889;</span> Key Takeaways</h2>
        <ul>
          ${a.keyTakeaways.map((t) => `<li>${esc(t)}</li>`).join("")}
        </ul>
      </div>
${videoBlock}
      ${renderAdSlot("article-mid")}
      <div class="article-body">
        ${a.body.map((para) => `<p>${esc(para)}</p>`).join("")}
      </div>

      ${shareRow}

      <div class="tag-list">
        ${a.tags.map((t) => `<span class="tag-chip">#${esc(t)}</span>`).join("")}
      </div>
    </article>

    ${renderAdSlot("article-bottom")}

    ${related.length ? `<section class="section keep-reading">
      <div class="section-header">
        <h2 class="section-title">Keep Reading · More Stories</h2>
        <a class="section-more" href="../../${esc(a.category)}/index.html">More in ${esc(a.categoryLabel)} &rarr;</a>
      </div>
      <div class="card-grid">
        ${related.map((r) => renderArticleCard(r, 2)).join("")}
      </div>
    </section>` : ""}
  </div>`;

  writeOut(`articles/${a.slug}/index.html`, renderLayout({
    title: `${a.title} — ${site.name}`,
    description: a.summary,
    canonicalPath: `articles/${a.slug}/`,
    ogType: "article",
    ogImage: a.image,
    depth: 2,
    activeNav: a.category,
    pageType: "article",
    articleMeta: { published: a.publishedIso, modified: modifiedIso, section: a.categoryLabel },
    jsonLd: articleLdList,
    bodyHtml: articleBody
  }));
}

// 5. Individual Job Pages with JobPosting JSON-LD and structured recruitment details
const listHtml = (items, tag = "ul") => (items && items.length ? "<" + tag + ">" + items.map((x) => "<li>" + esc(x) + "</li>").join("") + "</" + tag + ">" : "");
const parasHtml = (items) => (items && items.length ? items.map((x) => "<p>" + esc(x) + "</p>").join("") : "");

function jobTable(t) {
  if (!t || !t.rows || !t.rows.length) return "";
  return '<div class="job-table-wrap"><table class="job-table"><thead><tr>' +
    t.headers.map((h) => '<th scope="col">' + esc(h) + "</th>").join("") +
    "</tr></thead><tbody>" +
    t.rows.map((r) => "<tr>" + r.map((c, i) => (i === 0 ? '<th scope="row">' + esc(c) + "</th>" : "<td>" + esc(c) + "</td>")).join("") + "</tr>").join("") +
    "</tbody></table></div>" + (t.note ? '<p class="job-table-note">' + esc(t.note) + "</p>" : "");
}

function jobSection(id, heading, inner) {
  if (!inner) return "";
  return '<section class="job-section" id="' + id + '"><h2>' + heading + "</h2>" + inner + "</section>";
}

function jobLdDescription(j) {
  const parts = ["<p>" + esc(j.summary) + "</p>"];
  const sec = (h, inner) => { if (inner) parts.push("<h2>" + h + "</h2>" + inner); };
  sec("About " + esc(j.company), parasHtml(j.about));
  sec("Vacancy Details", jobTable(j.vacancyTable));
  sec("Eligibility", (j.eligibilityIntro ? "<p>" + esc(j.eligibilityIntro) + "</p>" : "") + jobTable(j.eligibilityTable) + listHtml(j.eligibilityNotes));
  sec("Experience", listHtml(j.experience));
  sec("Age Limit and Relaxation", listHtml(j.ageLimit));
  sec("Pay Scale / Salary &amp; Tenure", listHtml(j.payAndTenure));
  sec("Selection Process", listHtml(j.selectionProcess, "ol"));
  sec("Application Fee", listHtml(j.applicationFee));
  sec("How to Apply", listHtml(j.howToApply, "ol"));
  sec("Important Dates", jobTable(j.importantDatesTable));
  if (parts.length === 1) sec("Key Details", listHtml(j.requirements));
  return parts.join("");
}

// Quick FAQ for job pages: answers are built ONLY from verified fields in data/jobs.json.
const endDot = (s) => { s = String(s || "").trim(); return /[.!?]$/.test(s) ? s : s + "."; };
function jobFaqs(j) {
  const isIT = j.jobCategory === "IT Jobs";
  const name = isIT ? `${j.title} role at ${j.company}` : j.title;
  const faqs = [];
  if (!isIT && j.lastDate) {
    faqs.push({
      q: `What is the last date to apply for ${j.title}?`,
      a: `The last date to apply for ${j.title} is ${endDot(j.lastDate)}${j.startDate ? ` Applications ${/online/i.test(j.applyMode || "") ? "open online" : "start"} on ${endDot(j.startDate)}` : ""}`
    });
  }
  if (!isIT && j.vacancies && !/not specified|to be|tba/i.test(j.vacancies)) {
    const v = String(j.vacancies).trim();
    faqs.push({
      q: `How many vacancies are available in ${j.title}?`,
      a: /^\d[\d,]*$/.test(v) ? `${j.title} has ${v} vacancies.` : `${j.title}: ${endDot(v)}`
    });
  }
  if (!isIT && (j.qualification || (j.ageLimit && j.ageLimit.length))) {
    const parts = [];
    if (j.qualification) parts.push(`Eligibility: ${endDot(j.qualification)}`);
    if (j.ageLimit && j.ageLimit.length) parts.push(`Age limit: ${j.ageLimit.map(endDot).join(" ")}`);
    faqs.push({ q: `What is the eligibility and age limit for ${j.title}?`, a: parts.join(" ") });
  }
  if (isIT) {
    const rows = j.eligibilityTable && j.eligibilityTable.rows ? j.eligibilityTable.rows.map((r) => r.join(" ")) : (j.requirements || []);
    if (rows.length) faqs.push({ q: `What are the key requirements for the ${name}?`, a: rows.map(endDot).join(" ") });
    faqs.push({ q: `Where is the ${name} based?`, a: `Location: ${endDot(j.location)}${j.typeLabel ? ` Job type: ${endDot(j.typeLabel)}` : ""}` });
  }
  if (j.howToApply && j.howToApply.length) {
    const online = /online/i.test(j.applyMode || "") || isIT;
    faqs.push({
      q: online ? `How can I apply online for ${isIT ? name : j.title}?` : `How can I apply for ${j.title}?`,
      a: j.howToApply.slice(0, 3).map(endDot).join(" ")
    });
  }
  if (!isIT && j.selectionProcess && j.selectionProcess.length) {
    faqs.push({ q: `What is the selection process for ${j.title}?`, a: j.selectionProcess.map(endDot).join(" ") });
  }
  if (!isIT && j.applicationFee && j.applicationFee.length) {
    faqs.push({ q: `What is the application fee for ${j.title}?`, a: j.applicationFee.map(endDot).join(" ") });
  }
  return faqs;
}

function faqHtml(faqs, heading) {
  if (!faqs.length) return "";
  return `<section class="job-section job-faq" id="faq" aria-labelledby="faq-heading">
        <h2 id="faq-heading">${esc(heading)}</h2>
        <div class="faq-list">
          ${faqs.map((f, i) => `<details class="faq-item"${i === 0 ? " open" : ""}>
            <summary>${esc(f.q)}</summary>
            <p>${esc(f.a)}</p>
          </details>`).join("")}
        </div>
      </section>`;
}

function faqLd(faqs) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } }))
  };
}

for (const j of jobs) {
  const isIT = j.jobCategory === "IT Jobs";
  const sameCat = jobs.filter((x) => x.slug !== j.slug && x.jobCategory === j.jobCategory);
  const rest = jobs.filter((x) => x.slug !== j.slug && x.jobCategory !== j.jobCategory);
  const otherJobs = sameCat.concat(rest).slice(0, 4);
  const officialSite = j.orgSite || (j.officialLinks && j.officialLinks.length ? j.officialLinks[j.officialLinks.length - 1].url : j.applyUrl);
  const jobLd = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: j.title,
    description: jobLdDescription(j),
    datePosted: j.postedDate,
    ...(j.lastDateIso ? { validThrough: j.lastDateIso + "T23:59:00+05:30" } : {}),
    employmentType: j.type,
    hiringOrganization: {
      "@type": "Organization",
      name: j.company,
      sameAs: officialSite
    },
    ...(j.locationType
      ? { jobLocationType: j.locationType, applicantLocationRequirements: { "@type": "Country", name: j.country === "IN" ? "India" : "Worldwide" } }
      : { jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: j.location, addressCountry: "IN" } } }),
    ...(j.salaryLd ? { baseSalary: j.salaryLd } : {}),
    ...(j.advtNo ? { identifier: { "@type": "PropertyValue", name: j.company, value: j.advtNo } } : {}),
    directApply: true,
    url: BASE + "/jobs/" + j.slug + "/"
  };
  const jobBreadcrumbLd = breadcrumbLd([
    { name: "Home", url: BASE + "/" },
    { name: "Job Alerts", url: BASE + "/jobs/" },
    { name: j.title, url: BASE + "/jobs/" + j.slug + "/" }
  ]);

  const facts = [
    ["Organisation", j.company],
    ...(j.advtNo ? [["Advertisement No.", j.advtNo]] : []),
    ["Post Name", j.title],
    ...(j.vacancies ? [["Total Vacancies", j.vacancies]] : []),
    ...(j.qualification ? [["Eligibility", j.qualification]] : []),
    ...(j.startDate ? [["Application Start", j.startDate]] : []),
    ...(j.lastDate ? [["Last Date", j.lastDate]] : []),
    ["Location", j.location],
    ...(j.applyMode ? [["Application Mode", j.applyMode]] : [])
  ];

  const eligibilityInner = (j.eligibilityIntro ? "<p>" + esc(j.eligibilityIntro) + "</p>" : "") +
    (j.eligibilityTable ? "<h3>Educational Qualification</h3>" + jobTable(j.eligibilityTable) : "") +
    listHtml(j.eligibilityNotes) +
    (j.experience ? "<h3>Experience</h3>" + listHtml(j.experience) : "") +
    (j.ageLimit ? "<h3>Age Limit and Relaxation</h3>" + listHtml(j.ageLimit) : "");

  const applyInner = (j.applicationFee ? "<h3>Application Fee</h3>" + listHtml(j.applicationFee) : "") +
    (j.howToApply ? "<h3>How to Apply</h3>" + listHtml(j.howToApply, "ol") : "") +
    (j.documentsRequired ? "<h3>Documents Required</h3>" + listHtml(j.documentsRequired) : "");

  const linksInner = j.officialLinks && j.officialLinks.length
    ? '<div class="job-table-wrap"><table class="job-table job-links-table"><thead><tr><th scope="col">Link</th><th scope="col">Details</th></tr></thead><tbody>' +
      j.officialLinks.map((l) => '<tr><th scope="row"><a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + ' &rarr;</a></th><td>' + esc(l.detail || "") + "</td></tr>").join("") +
      "</tbody></table></div>"
    : "";

  const faqs = jobFaqs(j);
  const toc = [
    ["about", "About"],
    ["vacancy", "Vacancy Details"],
    ["eligibility", isIT ? "Requirements" : "Eligibility"],
    ["pay", "Pay & Tenure"],
    ["selection", "Selection Process"],
    ["apply", "Fee & How to Apply"],
    ["dates", "Important Dates"],
    ["instructions", "Important Instructions"],
    ["links", "Official Links"],
    ["faq", "Quick FAQ"]
  ];
  const has = { about: !!j.about, vacancy: !!j.vacancyTable, eligibility: !!(j.eligibilityIntro || j.eligibilityTable || j.experience || j.ageLimit), pay: !!j.payAndTenure, selection: !!j.selectionProcess, apply: !!(j.applicationFee || j.howToApply || j.documentsRequired), dates: !!j.importantDatesTable, instructions: !!j.importantInstructions, links: !!(j.officialLinks && j.officialLinks.length), faq: faqs.length > 0 };

  const orgShort = j.company.replace(/\s*\(.*?\)\s*/g, " ").trim();

  const jobBody = `
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="../../index.html">Home</a> <span>/</span>
      <a href="../../jobs/index.html">Job Alerts</a> <span>/</span>
      <span>${esc(j.title)}</span>
    </nav>

    <article class="article-shell job-detail">
      <div class="job-detail-kicker"><span class="pill pill-jobs jc-${jobCatSlug(j.jobCategory || j.category)}">${esc(j.jobCategory || j.category)}</span>${isIT && j.category !== "IT Jobs" ? ` <span class="pill pill-jobs">${esc(j.category)}</span>` : ""}</div>
      <h1>${esc(j.title)}${isIT ? " &mdash; " + esc(j.company) : ""}</h1>
      <div class="job-meta" style="margin-bottom:18px;">
    ${jobMetaTags(j)}
        <span class="job-tag">Updated ${esc(j.postedDate)}</span>
      </div>

      <div class="job-hero-card">
        <dl class="job-facts">
          ${facts.map(([k, v]) => "<div><dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd></div>").join("")}
        </dl>
        <div class="job-hero-cta">
          <a class="btn btn-jobs" href="${esc(j.applyUrl)}" target="_blank" rel="noopener noreferrer">${isIT ? "Apply on Official Careers Page" : "Apply Online (Official)"} &rarr;</a>
          ${(() => { const pdf = (j.officialLinks || []).find((l) => /pdf/i.test(l.label)); return pdf ? `<a class="btn btn-outline" href="${esc(pdf.url)}" target="_blank" rel="noopener noreferrer">Official Notification PDF</a>` : ""; })()}
        </div>
      </div>

      <p class="article-lead">${esc(j.summary)}</p>

      <nav class="job-toc" aria-label="On this page">
        ${toc.filter(([id]) => has[id]).map(([id, label]) => `<a href="#${id}">${label}</a>`).join("")}
      </nav>

      ${jobSection("about", "About " + esc(orgShort) + (isIT ? " Job" : " Recruitment"), parasHtml(j.about))}
      ${jobSection("vacancy", "Vacancy Details", jobTable(j.vacancyTable))}
      ${jobSection("eligibility", isIT ? "Key Requirements" : "Eligibility &mdash; Who Can Apply", eligibilityInner)}
      ${jobSection("pay", isIT ? "Role Details" : "Pay Scale / Salary &amp; Tenure", listHtml(j.payAndTenure))}
      ${jobSection("selection", "Selection Process", listHtml(j.selectionProcess, "ol"))}
      ${jobSection("apply", "Application Fee &amp; How to Apply", applyInner)}
      ${jobSection("dates", "Important Dates", jobTable(j.importantDatesTable))}
      ${jobSection("instructions", "Important Instructions", listHtml(j.importantInstructions))}
      ${jobSection("links", isIT ? "Official Application Link" : "Important Official Links", linksInner)}

      ${faqHtml(faqs, isIT ? `Quick FAQ: ${j.title} at ${j.company}` : `Quick FAQ: ${j.title}`)}

      <div class="job-bottom-cta">
        <a class="btn btn-jobs" href="${esc(j.applyUrl)}" target="_blank" rel="noopener noreferrer">${isIT ? "Apply on Official Careers Page" : "Apply Online on the Official Portal"} &rarr;</a>
        <a class="btn btn-outline" href="../../jobs/index.html">Browse More Jobs</a>
      </div>
      ${isIT ? "" : '<p class="job-disclaimer-note">Details above are compiled from the official recruitment notification. Candidates should read the official notification carefully before applying, as dates and vacancies may be revised by the recruiting organisation.</p>'}
    </article>

    <section class="section">
      <div class="section-header">
        <h2 class="section-title">Related Jobs</h2>
        <a class="section-more" href="../../jobs/index.html">All Jobs &rarr;</a>
      </div>
      <div class="job-grid">
        ${otherJobs.map((o) => renderJobCard(o, 2)).join("")}
      </div>
    </section>
  </div>`;

  const seoTitle = j.seoTitle || (isIT ? j.title + " at " + j.company + " (" + j.location + ") | " + site.name : j.title + ": Vacancies, Eligibility, Apply Online & Last Date | " + site.name);
  const seoDesc = j.seoDescription || (j.summary + (j.lastDate ? " Last date: " + j.lastDate + "." : "")).slice(0, 300);

  writeOut("jobs/" + j.slug + "/index.html", renderLayout({
    title: seoTitle,
    description: seoDesc,
    canonicalPath: "jobs/" + j.slug + "/",
    ogImage: "assets/images/job-alerts.jpg",
    depth: 2,
    activeNav: "jobs",
    jsonLd: [jobLd, jobBreadcrumbLd, ...(faqs.length ? [faqLd(faqs)] : [])],
    bodyHtml: jobBody
  }));
}

// 5b. Trust & legal pages (About, Contact, Privacy Policy, Disclaimer)
const CONTACT = site.contactEmail || "apnastylerule@gmail.com";
const mailto = (subject) => "mailto:" + CONTACT + "?subject=" + encodeURIComponent(subject);

function legalShell(p, label, h1, intro, contentHtml) {
  return `
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="${p}index.html">Home</a> <span>/</span> <span>${esc(label)}</span>
    </nav>
    <article class="article-shell legal-page">
      <span class="pill pill-ai">${esc(label)}</span>
      <h1>${esc(h1)}</h1>
      <p class="article-lead">${intro}</p>
      <div class="article-body">
${contentHtml}
      </div>
      <div class="source-box">
        <span><strong>Questions?</strong> Email <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a></span>
        <a href="${p}contact/index.html">Contact page &rarr;</a>
      </div>
    </article>
  </div>`;
}

const staticPages = [
  {
    slug: "about",
    label: "About Us",
    ldType: "AboutPage",
    title: "About PulseBrief Daily — Our Mission & Editorial Standards",
    description: "Learn about PulseBrief Daily, an independent daily digest of AI & Tech, Sports, and Entertainment news plus verified India job alerts, and the editorial standards behind our original articles.",
    h1: "About PulseBrief Daily",
    intro: "PulseBrief Daily is an independent daily news and job-alerts digest for readers in India and around the world who want the day's most important stories, quickly and with sources they can check.",
    content: (p) => `
        <h2>What We Cover</h2>
        <ul>
          <li><strong><a href="${p}ai/index.html">AI &amp; Tech</a>:</strong> frontier model releases, AI policy and regulation, developer tools, and the technology industry.</li>
          <li><strong><a href="${p}sports/index.html">Sports</a>:</strong> Indian and international cricket, football, and major global sporting events.</li>
          <li><strong><a href="${p}entertainment/index.html">Entertainment</a>:</strong> box office results, streaming releases, music, and awards-season news.</li>
          <li><strong><a href="${p}jobs/index.html">Job Alerts</a>:</strong> active tech, AI, and engineering openings across India and remote roles worldwide, each linked to the employer's official application page.</li>
        </ul>
        <h2>Our Editorial Standards</h2>
        <ul>
          <li><strong>Source-based reporting:</strong> every story is based on published reports from established news organisations and industry sources. We do not invent facts, quotes, or statistics.</li>
          <li><strong>Independent writing:</strong> every article is researched from reliable published reports and official announcements, then written from scratch in our own words by the PulseBrief Editorial Desk.</li>
          <li><strong>Original summaries:</strong> we write our own concise summaries and key takeaways rather than republishing full articles from other publishers.</li>
          <li><strong>Verified job listings:</strong> job alerts are checked against official company careers or applicant-tracking pages before they are listed, and closed listings are removed during updates.</li>
          <li><strong>Corrections:</strong> if you spot an error, please let us know via our <a href="${p}contact/index.html">Contact page</a> and we will review and correct it promptly.</li>
        </ul>
        <h2>How We Are Funded</h2>
        <p>PulseBrief Daily is free to read. We may fund the site through advertising (such as Google AdSense), sponsorships, and affiliate links. Advertising and sponsorship do not influence which stories we cover or how we summarise them. See our <a href="${p}disclaimer/index.html">Disclaimer &amp; Disclosure</a> for details.</p>
        <h2>Contact</h2>
        <p>For news tips, corrections, job-listing submissions, or business inquiries, email <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>.</p>`
  },
  {
    slug: "contact",
    label: "Contact",
    ldType: "ContactPage",
    title: "Contact PulseBrief Daily — News Tips, Corrections & Partnerships",
    description: "Contact PulseBrief Daily for news tips, corrections, job-listing submissions, and sponsorship or business inquiries at apnastylerule@gmail.com.",
    h1: "Contact Us",
    intro: "We'd love to hear from you. Whether you have a news tip, found a mistake, want a job opening listed, or are interested in advertising or sponsorship, reach our team by email.",
    content: () => `
        <h2>Email Us</h2>
        <p><strong>Editorial &amp; business email:</strong> <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a></p>
        <div class="job-grid contact-grid">
          <div class="job-card"><h3 class="job-title">News Tips</h3><p class="job-summary">Share breaking AI, sports, or entertainment news you think we should cover.</p><a class="btn btn-outline" href="${esc(mailto("News Tip - PulseBrief Daily"))}">Send a tip</a></div>
          <div class="job-card"><h3 class="job-title">Corrections</h3><p class="job-summary">Spotted an error or outdated information? Tell us the page and the correction.</p><a class="btn btn-outline" href="${esc(mailto("Correction Request - PulseBrief Daily"))}">Request a correction</a></div>
          <div class="job-card"><h3 class="job-title">Job-Listing Submissions</h3><p class="job-summary">Employers and recruiters can send current openings along with the official application link.</p><a class="btn btn-outline" href="${esc(mailto("Job Listing Submission - PulseBrief Daily"))}">Submit a job</a></div>
          <div class="job-card"><h3 class="job-title">Sponsorship &amp; Advertising</h3><p class="job-summary">For advertising, sponsorship, or partnership inquiries, contact our business team.</p><a class="btn btn-outline" href="${esc(mailto("Sponsorship Inquiry - PulseBrief Daily"))}">Discuss sponsorship</a></div>
        </div>
        <h2>What to Include</h2>
        <p>To help us respond quickly, please include the URL of the page you are writing about, a short description of your request, and any relevant links. We aim to review messages as soon as possible.</p>`
  },
  {
    slug: "privacy-policy",
    label: "Privacy Policy",
    ldType: "WebPage",
    title: "Privacy Policy — PulseBrief Daily",
    description: "PulseBrief Daily privacy policy: how we handle log data, cookies, Google AdSense and third-party advertising (DoubleClick DART cookie), newsletter emails, and external links.",
    h1: "Privacy Policy",
    intro: "This Privacy Policy explains how PulseBrief Daily collects, uses, and protects information when you visit our website.",
    content: (p) => `
        <p><em>Last updated: ${esc(site.editionDate)}</em></p>
        <p>At PulseBrief Daily, accessible from <a href="${BASE}/">${BASE}/</a>, one of our main priorities is the privacy of our visitors. This Privacy Policy describes the types of information that are collected and recorded by PulseBrief Daily and how we use it. If you have additional questions or require more information about our Privacy Policy, contact us at <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>.</p>
        <h2>Log Files</h2>
        <p>PulseBrief Daily follows a standard procedure of using log files. Our hosting provider (GitHub Pages) may collect information such as IP addresses, browser type, Internet Service Provider (ISP), date and time stamps, referring/exit pages, and possibly the number of clicks. These are not linked to any information that is personally identifiable. The purpose of the information is for analyzing trends, administering the site, and gathering demographic information.</p>
        <h2>Cookies and Web Beacons</h2>
        <p>Like any other website, PulseBrief Daily uses cookies. These cookies are used to store information including visitors' preferences and the pages on the website that the visitor accessed or visited. The information is used to optimize the users' experience by customizing our web page content based on visitors' browser type and/or other information.</p>
        <h2>Google AdSense and Third-Party Advertising</h2>
        <p>PulseBrief Daily may display advertisements served by Google AdSense. Third-party vendors, including Google, use cookies to serve ads based on a user's prior visits to this website or other websites. Google's use of advertising cookies enables it and its partners to serve ads to our visitors based on their visits to our site and/or other sites on the internet.</p>
        <p>Google is a third-party vendor on our site. It may use cookies, including the DoubleClick DART cookie, to serve ads to our site visitors based upon their visit to our site and other sites on the internet. Visitors may choose to decline the use of DART cookies by visiting the Google ad and content network Privacy Policy at the following URL: <a href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener noreferrer">https://policies.google.com/technologies/ads</a>. You can also manage or opt out of personalized advertising in <a href="https://adssettings.google.com/" target="_blank" rel="noopener noreferrer">Google Ad Settings</a>.</p>
        <p>Third-party ad servers or ad networks may use technologies such as cookies, JavaScript, or web beacons in their respective advertisements and links that appear on PulseBrief Daily, which are sent directly to users' browsers. They automatically receive your IP address when this occurs. These technologies are used to measure the effectiveness of their advertising campaigns and/or to personalize the advertising content that you see on websites that you visit. Note that PulseBrief Daily has no access to or control over these cookies that are used by third-party advertisers.</p>
        <p>You may opt out of personalized advertising by visiting <a href="https://www.google.com/settings/ads" target="_blank" rel="noopener noreferrer">Google Ads Settings</a> (<a href="https://adssettings.google.com/" target="_blank" rel="noopener noreferrer">https://www.google.com/settings/ads</a>). You can also opt out of some third-party vendors' use of cookies for personalized advertising by visiting <a href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer">www.aboutads.info/choices</a>. If other third-party ad networks are used in future, they may also use cookies or similar technologies, and you can review their opt-out options in their own privacy policies.</p>
        <h2>Local Storage and Embedded Videos</h2>
        <p>We use your browser's local storage only to remember your light or dark theme preference. Some articles embed official videos from YouTube; YouTube may set cookies or collect data when a video is loaded or played, subject to Google's Privacy Policy.</p>
        <h2>Your Privacy Rights</h2>
        <p>Depending on where you live, you may have the right to ask what personal information we hold about you, to request a copy of it, to ask us to correct it, or to ask us to delete it (for example, your newsletter email address). To exercise any of these rights, email <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>. We will respond within a reasonable time. You can also control or delete cookies through your browser settings at any time.</p>
        <h2>Third-Party Privacy Policies</h2>
        <p>PulseBrief Daily's Privacy Policy does not apply to other advertisers or websites. Thus, we advise you to consult the respective Privacy Policies of these third-party ad servers for more detailed information. It may include their practices and instructions about how to opt out of certain options. You can choose to disable cookies through your individual browser options.</p>
        <h2>Newsletter Emails</h2>
        <p>If you subscribe to our newsletter, we (or our newsletter service provider) collect the email address you submit. We use it only to send you the newsletter and related updates. We do not sell or rent subscriber email addresses. You can unsubscribe at any time using the unsubscribe link in any newsletter email, or by emailing <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>.</p>
        <h2>External Links</h2>
        <p>Our articles and job alerts link to third-party websites, including original news sources and employer career portals. Once you leave our site, the privacy practices of those websites apply, and we are not responsible for their content or privacy practices.</p>
        <h2>Children's Information</h2>
        <p>Another part of our priority is adding protection for children while using the internet. We encourage parents and guardians to observe, participate in, and/or monitor and guide their online activity. PulseBrief Daily does not knowingly collect any Personal Identifiable Information from children.</p>
        <h2>Consent</h2>
        <p>By using our website, you hereby consent to our Privacy Policy and agree to its terms and conditions.</p>
        <h2>Contact Us</h2>
        <p>If you have any questions about this Privacy Policy, contact us at <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a> or visit our <a href="${p}contact/index.html">Contact page</a>.</p>`
  },
  {
    slug: "disclaimer",
    label: "Disclaimer & Disclosure",
    ldType: "WebPage",
    title: "Disclaimer & Affiliate Disclosure — PulseBrief Daily",
    description: "Editorial, affiliate, and job alerts disclaimer for PulseBrief Daily: external job listings link to official employer portals, affiliate links may earn commissions, and advertising disclosure.",
    h1: "Editorial, Affiliate & Job Alerts Disclaimer",
    intro: "Please read this disclaimer carefully before using PulseBrief Daily. It explains how we source news, how we list jobs, and how advertising and affiliate links may support the site.",
    content: (p) => `
        <p><em>Last updated: ${esc(site.editionDate)}</em></p>
        <h2>Editorial Disclaimer</h2>
        <p>The information on PulseBrief Daily is provided for general information purposes only. Our articles are original summaries based on reports published by third-party news organisations and other sources, then written independently in our own words. While we aim for accuracy, we make no guarantees about the completeness, reliability, or timeliness of any information. Readers should consult the original sources for full details. PulseBrief Daily is not affiliated with the news organisations, companies, sports teams, or studios mentioned on the site.</p>
        <h2>Job Alerts Disclaimer</h2>
        <p>Job alerts on PulseBrief Daily are informational listings of openings found on official employer career pages and established applicant-tracking portals. Each listing links to the employer's official application page, and applications are submitted directly to the employer or its chosen platform, not to PulseBrief Daily.</p>
        <ul>
          <li>We are not the employer, recruiter, or hiring agency for the roles listed, unless explicitly stated.</li>
          <li>Job details such as availability, location, and requirements may change, or the role may be closed, after we list it. Always verify details on the official employer page before applying.</li>
          <li>We never charge job seekers any fee. Be cautious of anyone asking for payment in connection with a job application.</li>
          <li>PulseBrief Daily is not responsible for hiring decisions, communications, or the conduct of third-party employers or recruitment platforms.</li>
        </ul>
        <h2>Affiliate Disclosure</h2>
        <p>Some links on PulseBrief Daily may be affiliate links. This means that if you click on a link and make a purchase or sign up, we may earn a commission at no additional cost to you. Affiliate relationships do not influence our editorial coverage.</p>
        <h2>Advertising Disclosure</h2>
        <p>PulseBrief Daily may display advertisements served by third parties such as Google AdSense. Advertisers are responsible for their own ad content, and the appearance of an ad does not constitute an endorsement by PulseBrief Daily.</p>
        <h2>External Links</h2>
        <p>Our website contains links to external websites. We have no control over the nature, content, and availability of those sites, and the inclusion of any links does not necessarily imply a recommendation or endorsement of the views expressed within them.</p>
        <h2>Contact</h2>
        <p>If you have questions about this disclaimer, or would like to report an inaccurate or closed job listing, email <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a> or use our <a href="${p}contact/index.html">Contact page</a>.</p>`
  },
  {
    slug: "terms",
    label: "Terms & Conditions",
    ldType: "WebPage",
    title: "Terms & Conditions — PulseBrief Daily",
    description: "Terms and Conditions for using PulseBrief Daily: acceptable use, intellectual property, news and job information disclaimers, external links, advertising, and limitation of liability.",
    h1: "Terms & Conditions",
    intro: "These Terms & Conditions govern your use of PulseBrief Daily. By accessing or using this website, you agree to these terms.",
    content: (p) => `
        <p><em>Last updated: ${esc(site.editionDate)}</em></p>
        <h2>1. About These Terms</h2>
        <p>These Terms &amp; Conditions apply to your use of PulseBrief Daily at <a href="${BASE}/">${BASE}/</a> ("we", "us", or "our"). If you do not agree with any part of these terms, please do not use the website.</p>
        <h2>2. Use of the Website</h2>
        <ul>
          <li>You may read, share, and link to our pages for personal, non-commercial use.</li>
          <li>You agree not to use the website for any unlawful purpose, to attempt to disrupt or overload it, or to scrape or republish our content in bulk without written permission.</li>
        </ul>
        <h2>3. Intellectual Property</h2>
        <p>The articles, job guides, design, and layout on PulseBrief Daily are original work owned by PulseBrief Daily unless stated otherwise. Photographs and embedded videos belong to their respective owners and are credited where they appear. Short quotations with a link back to the original page are welcome; copying full articles is not permitted.</p>
        <h2>4. News Content</h2>
        <p>Our news articles are written for general information. While we work to keep information accurate and current, we do not guarantee that every detail is complete or error-free, and content may be updated or corrected without notice.</p>
        <h2>5. Job Alerts</h2>
        <p>Job alerts are informational summaries of recruitment notifications. PulseBrief Daily is not a recruiting agency and never charges candidates any fee. Always read the official notification and apply only through the official portal of the recruiting organisation. We are not responsible for changes to vacancies, dates, eligibility, or selection made by employers.</p>
        <h2>6. External Links and Embedded Media</h2>
        <p>Our website links to and embeds content from third-party websites. We do not control and are not responsible for the content, availability, or privacy practices of those websites.</p>
        <h2>7. Advertising</h2>
        <p>PulseBrief Daily may display advertisements, including ads served by Google AdSense. The appearance of an advertisement does not mean that PulseBrief Daily endorses the advertiser or its products. How advertising cookies are used is explained in our <a href="${p}privacy-policy/index.html">Privacy Policy</a>.</p>
        <h2>8. Limitation of Liability</h2>
        <p>To the fullest extent permitted by law, PulseBrief Daily is not liable for any loss or damage arising from your use of, or reliance on, the information on this website.</p>
        <h2>9. Changes to These Terms</h2>
        <p>We may update these Terms &amp; Conditions from time to time. Changes take effect when they are posted on this page.</p>
        <h2>10. Governing Law</h2>
        <p>These terms are governed by the laws of India.</p>
        <h2>Contact</h2>
        <p>Questions about these terms can be sent to <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a> or through our <a href="${p}contact/index.html">Contact page</a>.</p>`
  },
  {
    slug: "editorial-policy",
    label: "Editorial & Fact-Checking Policy",
    ldType: "WebPage",
    title: "Editorial & Fact-Checking Policy — PulseBrief Daily",
    description: "How the PulseBrief Editorial Desk researches, fact-checks, writes, and corrects AI & Tech, Sports and Entertainment news, and how job alerts are verified against official recruitment notifications.",
    h1: "Editorial & Fact-Checking Policy",
    intro: "This policy explains how PulseBrief Daily researches, checks, writes, and corrects its news stories and job alerts.",
    content: (p) => `
        <p><em>Last updated: ${esc(site.editionDate)}</em></p>
        <h2>Our Mission</h2>
        <p>PulseBrief Daily helps readers quickly understand the day's most important developments in AI and technology, sports, and entertainment, and find genuine, active job openings in India. We aim to be accurate, clear, and fair.</p>
        <h2>Who Writes Our Stories</h2>
        <p>Stories are prepared by the <strong>PulseBrief Editorial Desk</strong>, which is responsible for selecting, checking, and writing every article published on the site.</p>
        <h2>Research and Sourcing</h2>
        <ul>
          <li>We base stories on reporting from established news organisations, official statements, company announcements, sports bodies, studios, and other primary material.</li>
          <li>We check key facts such as names, figures, dates, scores, and results before publishing, and prefer information confirmed by more than one reliable report or by an official announcement.</li>
          <li>We do not invent facts, quotes, statistics, or events.</li>
        </ul>
        <h2>Original Writing</h2>
        <p>Every article is written from scratch in our own words. We do not copy or lightly reword other publishers' articles; we summarise, explain context, and highlight why a story matters to our readers.</p>
        <h2>Job Alert Verification</h2>
        <ul>
          <li>Government, bank, railway, defence, teaching, and engineering job alerts are checked against the official recruitment notification and the recruiting organisation's official website or application portal.</li>
          <li>Vacancy numbers, eligibility, age limits, fees, and important dates are taken from the official notification. If a detail is not stated officially, we say so rather than guessing.</li>
          <li>Only genuine, active openings are listed, and closed openings are removed during updates.</li>
          <li>Every job page links directly to the official notification and application portal.</li>
        </ul>
        <h2>Images and Videos</h2>
        <p>We use real photographs and official videos, and we credit photographers, image libraries, and video publishers beneath the media. We do not use AI-generated images to illustrate news.</p>
        <h2>Corrections</h2>
        <p>If we publish an error, we correct it promptly and, where the change is significant, update the article. To report an error, email <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a> or use our <a href="${p}contact/index.html">Contact page</a> with the page URL and details.</p>
        <h2>Independence and Funding</h2>
        <p>PulseBrief Daily is free to read and may be supported by advertising, sponsorships, or affiliate links. Advertisers and sponsors do not influence which stories we cover or how we report them. See our <a href="${p}disclaimer/index.html">Disclaimer &amp; Disclosure</a>.</p>`
  }
];

for (const pg of staticPages) {
  const ld = {
    "@context": "https://schema.org",
    "@type": pg.ldType,
    name: pg.title,
    description: pg.description,
    url: `${BASE}/${pg.slug}/`,
    isPartOf: { "@type": "WebSite", name: site.name, url: BASE + "/" }
  };
  writeOut(`${pg.slug}/index.html`, renderLayout({
    title: pg.title,
    description: pg.description,
    canonicalPath: `${pg.slug}/`,
    depth: 1,
    activeNav: pg.slug,
    jsonLd: ld,
    bodyHtml: legalShell("../", pg.label, pg.h1, esc(pg.intro), pg.content("../"))
  }));
}


// 6. sitemap.xml
const urls = [
  { loc: `${BASE}/`, lastmod: site.editionDate, priority: "1.0" },
  ...site.categories.map((c) => ({ loc: `${BASE}/${c.id}/`, lastmod: site.editionDate, priority: "0.8" })),
  ...staticPages.map((pg) => ({ loc: `${BASE}/${pg.slug}/`, lastmod: site.editionDate, priority: "0.5" })),
  ...articles.map((a) => ({ loc: `${BASE}/articles/${a.slug}/`, lastmod: a.date, priority: "0.9" })),
  ...jobs.map((j) => ({ loc: `${BASE}/jobs/${j.slug}/`, lastmod: j.postedDate, priority: "0.9" }))
];

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>
    <loc>${esc(u.loc)}</loc>
    <lastmod>${esc(u.lastmod)}</lastmod>
    <priority>${u.priority}</priority>
  </url>`).join("\n")}
</urlset>
`;
writeOut("sitemap.xml", sitemapXml);

// 7. robots.txt
const robotsTxt = `User-agent: *
Allow: /

Sitemap: ${BASE}/sitemap.xml
Sitemap: ${BASE}/news-sitemap.xml
`;
writeOut("robots.txt", robotsTxt);

// 8. rss.xml
const rssItems = [
  ...articles.map((a) => ({
    title: `[${a.categoryLabel}] ${a.title}`,
    link: `${BASE}/articles/${a.slug}/`,
    description: a.summary,
    pubDate: new Date(a.publishedIso).toUTCString(),
    guid: `${BASE}/articles/${a.slug}/`
  })),
  ...jobs.map((j) => ({
    title: `[Job Alert] ${j.title} — ${j.company} (${j.location})`,
    link: `${BASE}/jobs/${j.slug}/`,
    description: j.summary,
    pubDate: new Date(`${j.postedDate}T09:00:00+05:30`).toUTCString(),
    guid: `${BASE}/jobs/${j.slug}/`
  }))
];

const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(site.name)}</title>
    <link>${BASE}/</link>
    <description>${esc(site.description)}</description>
    <language>${esc(site.language)}</language>
    <lastBuildDate>${new Date(site.lastUpdated).toUTCString()}</lastBuildDate>
    <atom:link href="${BASE}/rss.xml" rel="self" type="application/rss+xml" />
${rssItems.map((item) => `    <item>
      <title>${esc(item.title)}</title>
      <link>${esc(item.link)}</link>
      <guid isPermaLink="true">${esc(item.guid)}</guid>
      <pubDate>${esc(item.pubDate)}</pubDate>
      <description>${esc(item.description)}</description>
    </item>`).join("\n")}
  </channel>
</rss>
`;
writeOut("rss.xml", rssXml);


// 7b. Google News sitemap: articles published in the last 48 hours
{
  const now = Date.now();
  const cutoff = now - 48 * 60 * 60 * 1000;
  let recent = articles.filter((a) => {
    const t = new Date(a.publishedIso).getTime();
    return !isNaN(t) && t >= cutoff && t <= now + 60 * 60 * 1000;
  });
  if (!recent.length) {
    // Keep the news sitemap valid and useful even if a daily run is late.
    recent = [...articles].sort((a, b) => new Date(b.publishedIso) - new Date(a.publishedIso)).slice(0, 10);
  }
  recent = recent.sort((a, b) => new Date(b.publishedIso) - new Date(a.publishedIso)).slice(0, 1000);
  const newsXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${recent.map((a) => `  <url>
    <loc>${esc(`${BASE}/articles/${a.slug}/`)}</loc>
    <news:news>
      <news:publication>
        <news:name>PulseBrief Daily</news:name>
        <news:language>en</news:language>
      </news:publication>
      <news:publication_date>${esc(a.publishedIso)}</news:publication_date>
      <news:title>${esc(a.title)}</news:title>
    </news:news>
  </url>`).join("\n")}
</urlset>
`;
  writeOut("news-sitemap.xml", newsXml);
}

// 7c. ads.txt: only published once an AdSense client ID is configured
{
  const adsTxtPath = join(ROOT, "ads.txt");
  if (ADSENSE_CLIENT) {
    writeOut("ads.txt", `google.com, ${ADSENSE_CLIENT.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n`);
  } else if (existsSync(adsTxtPath)) {
    unlinkSync(adsTxtPath);
  }
}

// 9. .nojekyll so GitHub Pages serves static output directly
writeOut(".nojekyll", "");

// 10. CNAME so the GitHub Pages custom domain survives every daily rebuild.
// Derived from baseUrl when it is a custom domain; otherwise keep pulsebriefdaily.com.
{
  const host = new URL(BASE).hostname;
  const customDomain = host.endsWith(".github.io") ? "pulsebriefdaily.com" : host.replace(/^www\./, "");
  writeOut("CNAME", customDomain + "\n");
}

console.log(`Built PulseBrief Daily: ${articles.length} articles, ${jobs.length} job alerts, 4 category pages, sitemap.xml, robots.txt, rss.xml.`);
