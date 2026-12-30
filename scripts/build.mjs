import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { existsSync, unlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

const site = JSON.parse(readFileSync(join(ROOT, "data/site.json"), "utf8"));
const articles = JSON.parse(readFileSync(join(ROOT, "data/articles.json"), "utf8"));
const jobs = JSON.parse(readFileSync(join(ROOT, "data/jobs.json"), "utf8"));

const BASE = site.baseUrl.replace(/\/+$/, "");
const REDIRECTS = existsSync(join(ROOT, "data/redirects.json"))
  ? JSON.parse(readFileSync(join(ROOT, "data/redirects.json"), "utf8"))
  : [];
const EXPIRED_JOBS = existsSync(join(ROOT, "data/expired-jobs.json"))
  ? JSON.parse(readFileSync(join(ROOT, "data/expired-jobs.json"), "utf8"))
  : [];
const AUTHOR_NAME = (site.editor && site.editor.name) || "Vicky";
const AUTHOR_ROLE = "Founder & Editor";
const AUTHOR_URL = `${BASE}/authors/vicky/`;
const AUTHOR_ID = `${BASE}/authors/vicky/#person`;
const AUTHOR_LD = {
  "@type": "Person",
  "@id": AUTHOR_ID,
  name: AUTHOR_NAME,
  jobTitle: AUTHOR_ROLE,
  url: AUTHOR_URL,
  worksFor: { "@id": `${BASE}/#organization` }
};
const BUILD_TIME_MS = new Date(site.lastUpdated || Date.now()).getTime();
const IMAGE_MANIFEST = existsSync(join(ROOT, "data/image-manifest.json"))
  ? JSON.parse(readFileSync(join(ROOT, "data/image-manifest.json"), "utf8"))
  : {};


// Grammar/source cleanup applied to every job, expired job and article at build time,
// so future posts are corrected automatically. Only a standalone "1" is singularised
// (11, 21, 101 etc. are untouched). URLs/slugs are never modified.
function fixVacancyGrammar(str) {
  return str
    .replace(/(^|[^\d,.])1(\s+)vacancies\b/gi, (m, pre, sp) => pre + "1" + sp + "vacancy")
    .replace(/\bvacancies\)\s*vacancies\b/gi, "vacancies)");
}
function stripGoogleNewsPrefix(str) {
  return str.replace(/^\s*Google News\s*[:\-\u2013\u2014]?\s+/i, "");
}
function normalizeRecord(rec) {
  const walk = (o, key) => {
    if (typeof o === "string") {
      if (/^(slug|url|applyUrl|orgSite|image|canonical)$/i.test(key || "") || /^https?:\/\//i.test(o) || o.startsWith("/")) return o;
      let v = fixVacancyGrammar(o);
      if (/^(summary|description|excerpt|seoDescription|metaDescription)$/i.test(key || "")) v = stripGoogleNewsPrefix(v);
      return v;
    }
    if (Array.isArray(o)) return o.map((x) => walk(x, key));
    if (o && typeof o === "object") { for (const k of Object.keys(o)) o[k] = walk(o[k], k); return o; }
    return o;
  };
  return walk(rec, "");
}
for (const j of jobs) normalizeRecord(j);
for (const j of EXPIRED_JOBS) normalizeRecord(j);
for (const a of articles) normalizeRecord(a);

const RAW_CSS = readFileSync(join(ROOT, "assets/styles.css"), "utf8");
const MIN_CSS = RAW_CSS
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/\s+/g, " ")
  .replace(/\s*([{}:;,>~+])\s*/g, "$1")
  .replace(/;}/g, "}")
  .trim();
writeFileSync(join(ROOT, "assets/styles.min.css"), MIN_CSS + "\n", "utf8");
const CSS_VER = createHash("sha256").update(MIN_CSS).digest("hex").slice(0, 8);

function renderRichText(str = "") {
  const escaped = esc(str);
  return escaped.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, url) =>
    `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`
  );
}

function renderPicture(imgPath, { alt = "", sizes = "(max-width: 640px) 100vw, 480px", priority = false, width = 1280, height = 720, className = "" } = {}) {
  const norm = String(imgPath || "").replace(/^\/+/, "");
  const entry = IMAGE_MANIFEST[norm];
  const w = entry ? entry.width : width;
  const h = entry ? entry.height : height;
  const cls = className ? ` class="${esc(className)}"` : "";
  const loadingAttr = priority ? ` fetchpriority="high" loading="eager" decoding="async"` : ` loading="lazy" decoding="async"`;
  if (entry && entry.variants && entry.variants.length) {
    const srcset = entry.variants.map((v) => `/${v.path} ${v.w}w`).join(", ");
    return `<picture><source type="image/webp" srcset="${esc(srcset)}" sizes="${esc(sizes)}" /><img${cls} src="/${esc(norm)}" alt="${esc(alt)}" width="${w}" height="${h}"${loadingAttr} /></picture>`;
  }
  return `<img${cls} src="/${esc(norm)}" alt="${esc(alt)}" width="${w}" height="${h}"${loadingAttr} />`;
}

function preloadImageTag(imgPath, sizes = "(max-width: 960px) 100vw, 800px") {
  const norm = String(imgPath || "").replace(/^\/+/, "");
  const entry = IMAGE_MANIFEST[norm];
  if (entry && entry.variants && entry.variants.length) {
    const srcset = entry.variants.map((v) => `/${v.path} ${v.w}w`).join(", ");
    return `<link rel="preload" as="image" type="image/webp" imagesrcset="${esc(srcset)}" imagesizes="${esc(sizes)}" fetchpriority="high" />`;
  }
  return `<link rel="preload" as="image" href="/${esc(norm)}" fetchpriority="high" />`;
}

function computeValidThrough(j) {
  if (j.validThroughIso) return j.validThroughIso;
  if (!j.lastDateIso) return null;
  const ld = String(j.lastDate || "");
  const m12 = ld.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (m12) {
    let hh = parseInt(m12[1], 10);
    const mm = m12[2];
    const ap = m12[3].toUpperCase();
    if (ap === "PM" && hh < 12) hh += 12;
    if (ap === "AM" && hh === 12) hh = 0;
    return `${j.lastDateIso}T${String(hh).padStart(2, "0")}:${mm}:00+05:30`;
  }
  const m24 = ld.match(/(\d{1,2}):(\d{2})\s*hrs/i);
  if (m24) {
    return `${j.lastDateIso}T${m24[1].padStart(2, "0")}:${m24[2]}:00+05:30`;
  }
  return `${j.lastDateIso}T23:59:00+05:30`;
}

function isJobExpired(j) {
  const vt = computeValidThrough(j);
  if (!vt) return false;
  const ms = new Date(vt).getTime();
  return !Number.isNaN(ms) && ms < BUILD_TIME_MS;
}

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

const SHOW_MANUAL_AD_SLOTS = site.showManualAdSlots === true;

function renderAdSlot(placement = "infeed") {
  if (!ADSENSE_CLIENT || !SHOW_MANUAL_AD_SLOTS) return "";
  return `<aside class="ad-slot ad-slot-restrained ad-${esc(placement)}" aria-label="Advertisement">
  <span class="ad-slot-label">Advertisement</span>
  <ins class="adsbygoogle" style="display:block" data-ad-client="${esc(ADSENSE_CLIENT)}" data-ad-format="auto" data-full-width-responsive="true"></ins>
  <script>(adsbygoogle = window.adsbygoogle || []).push({});<\/script>
</aside>`;
}

const CHANNELS = {
  telegram: String((site.channels && site.channels.telegram) || "").trim(),
  whatsapp: String((site.channels && site.channels.whatsapp) || "").trim()
};
const CHANNEL_URLS = [CHANNELS.telegram, CHANNELS.whatsapp].filter(Boolean);
const TG_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M21.7 3.3 2.9 10.6c-1.1.4-1.1 1.1-.2 1.4l4.8 1.5 1.9 5.7c.2.6.1.9.8.9.5 0 .7-.2 1-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.2-.5-1.8-1.4-1.4zm-3 3.4-8.8 7.9-.3 3.6-1.4-4.4 10.5-7.1z"/></svg>';
const WA_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3z"/></svg>';

function channelButtons() {
  const out = [];
  if (CHANNELS.telegram) out.push('<a class="channel-btn channel-btn-telegram" href="' + esc(CHANNELS.telegram) + '" target="_blank" rel="noopener" data-track="telegram_channel_click">' + TG_ICON + '<span>Join Telegram</span><span class="sr-only"> Channel (opens in a new tab)</span></a>');
  if (CHANNELS.whatsapp) out.push('<a class="channel-btn channel-btn-whatsapp" href="' + esc(CHANNELS.whatsapp) + '" target="_blank" rel="noopener" data-track="whatsapp_channel_click">' + WA_ICON + '<span>Join WhatsApp</span><span class="sr-only"> Channel (opens in a new tab)</span></a>');
  return out.join('\n    ');
}

function renderChannelBar(variant = 'bar') {
  if (!CHANNEL_URLS.length) return '';
  if (variant === 'detail') {
    return '<aside class="channel-cta channel-cta-detail" aria-labelledby="job-channel-cta-heading">' +
      '<div class="channel-cta-text">' +
      '<h2 id="job-channel-cta-heading" class="channel-cta-title">Get instant verified Govt &amp; AI job alerts</h2>' +
      '<p>Follow the official PulseBrief Daily channels for new verified openings as they are published.</p>' +
      '</div>' +
      '<div class="channel-cta-actions">' + channelButtons() + '</div>' +
      '</aside>';
  }
  const label = variant === 'newsletter' ? 'Prefer instant alerts?' : 'Instant alerts on Telegram &amp; WhatsApp';
  return '<div class="channel-cta channel-cta-' + variant + '" role="group" aria-label="Join official PulseBrief Daily alert channels">' +
    '<span class="channel-cta-label"><span class="channel-cta-dot" aria-hidden="true"></span>' + label + '</span>' +
    '<div class="channel-cta-actions">' + channelButtons() + '</div>' +
    '</div>';
}

function renderNewsletter() {
  const endpoint = String(site.newsletterEndpoint || site.newsletterAction || "").trim();
  const isButtondown = /^https:\/\/buttondown\.com\/api\/emails\/embed-subscribe\//.test(endpoint);
  const formAttrs = endpoint
    ? `action="${esc(endpoint)}" method="post" target="_blank" data-nl-form data-nl-endpoint="${esc(endpoint)}"`
    : `data-nl-form data-nl-endpoint=""`;
  const hiddenFields = endpoint
    ? `
    ${isButtondown ? `<input type="hidden" name="embed" value="1" />` : ""}
    <input type="hidden" name="tag" value="all" data-nl-tag />`
    : "";
  return `<section class="newsletter-box" id="newsletter" aria-labelledby="newsletter-heading">
  <div>
    <h2 id="newsletter-heading">Get Daily Indian Govt Job Alerts &amp; AI Career Briefs</h2>
    <p>Delivered every day: verified Indian Govt, PSU, Bank &amp; Railway recruitment deadlines, AI &amp; tech career alerts, or all daily briefs.</p>
  </div>
  <form class="newsletter-form" ${formAttrs} novalidate>${hiddenFields}
    <div class="nl-segments" role="radiogroup" aria-label="Digest preference">
      <label class="nl-seg-label"><input type="radio" name="segment" value="all" checked /> All Daily Briefs</label>
      <label class="nl-seg-label"><input type="radio" name="segment" value="jobs" /> Govt &amp; Banking Jobs</label>
      <label class="nl-seg-label"><input type="radio" name="segment" value="ai" /> AI &amp; Tech Careers</label>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;width:100%;">
      <label for="nl-email" class="sr-only" style="position:absolute;width:1px;height:1px;overflow:hidden;">Email address</label>
      <input id="nl-email" name="email" type="email" required placeholder="you@example.com" autocomplete="email" style="flex:1 1 220px;" />
      <button type="submit">Subscribe Free</button>
    </div>
    <label class="nl-consent">
      <input type="checkbox" name="consent" required />
      <span>I agree to receive PulseBrief Daily email digests and accept the <a href="/privacy-policy/">Privacy Policy</a>. Double opt-in confirmation &amp; one-click unsubscribe included.</span>
    </label>
    <div class="newsletter-note" data-nl-status role="status" aria-live="polite">Free daily brief · Zero spam · Also available via <a href="/rss.xml">RSS Feed</a>.</div>
  </form>
</section>` + (CHANNEL_URLS.length ? '\n' + renderChannelBar('newsletter') : '');
}

function trendingItems(p) {
  const activeGovt = jobs.filter((j) => !isJobExpired(j) && j.sector !== "private" && j.lastDateIso)
    .sort((a, b) => new Date(a.lastDateIso) - new Date(b.lastDateIso));
  const jobPicks = activeGovt.slice(0, 3);
  const aiPicks = articles
    .filter((a) => a.category === "ai" && a.publishedIso)
    .sort((a, b) => new Date(b.publishedIso) - new Date(a.publishedIso))
    .slice(6, 8);
  const items = [
    ...jobPicks.map((j) => `<a class="trending-item" href="/jobs/${esc(j.slug)}/"><span class="trending-cat cat-jobs">Closing Soon</span>${esc(j.title)}</a>`),
    ...aiPicks.map((a) => `<a class="trending-item" href="/articles/${esc(a.slug)}/"><span class="trending-cat cat-${esc(a.category)}">${esc(a.categoryLabel)}</span>${esc(a.title)}${hasVideo(a) ? ` <span class="trending-video" title="Includes video">${PLAY_SVG}</span>` : ""}</a>`)
  ];
  return items.join("\n        ");
}

function renderLayout({ title, description, canonicalPath, ogType = "website", ogImage, ogImageAlt = "", depth = 0, activeNav = "", jsonLd = null, bodyHtml, pageType = "", articleMeta = null, noindex = false, preloadHtml = "", extraHead = "" }) {
  const p = relPrefix(depth);
  const canonicalUrl = canonicalPath ? `${BASE}/${canonicalPath.replace(/^\/+/, "")}` : `${BASE}/`;
  const imageUrl = ogImage ? `${BASE}/${ogImage.replace(/^\/+/, "")}` : `${BASE}/assets/images/job-alerts.jpg`;
  const resolvedOgAlt = ogImageAlt || title;
  const adsenseHead = ADSENSE_CLIENT
    ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(ADSENSE_CLIENT)}" crossorigin="anonymous"></script>`
    : "";

  const ldList = jsonLd ? (Array.isArray(jsonLd) ? jsonLd : [jsonLd]) : [];
  const ldScript = ldList.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/<\//g, "\\u003c/")}</script>`).join("\n  ");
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
  <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png" />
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
  <meta property="og:image:alt" content="${esc(resolvedOgAlt)}" />
  <meta property="og:locale" content="en_IN" />
  ${articleOg}
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(imageUrl)}" />
  <meta name="twitter:image:alt" content="${esc(resolvedOgAlt)}" />
  ${site.googleSiteVerification ? '<meta name="google-site-verification" content="' + esc(site.googleSiteVerification) + '" />' : ""}
  ${extraHead}
  ${preloadHtml}
  <link rel="stylesheet" href="/assets/styles.min.css?v=${CSS_VER}" />
  ${/^G-[A-Z0-9]+$/i.test(String(site.ga4MeasurementId || "").trim()) ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(site.ga4MeasurementId.trim())}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${esc(site.ga4MeasurementId.trim())}',{anonymize_ip:true});</script>` : ""}
  ${adsenseHead}
  ${ldScript}
</head>
<body${pageType === "article" ? ' class="is-article"' : ""}>
  <a class="skip-link" href="#main-content">Skip to main content</a>
  ${pageType === "article" ? '<div class="read-progress" aria-hidden="true"><span id="read-progress-bar"></span></div>' : ""}
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand">
        <span class="brand-name">PulseBrief<span>Daily</span></span>
        <span class="brand-tagline">${esc(site.tagline)}</span>
      </a>
      <nav class="main-nav" aria-label="Primary Navigation">
        <a href="/"${activeNav === "home" ? ' class="active"' : ""}>Home</a>
        <a href="/jobs/"${activeNav === "jobs" ? ' class="active"' : ""}>Govt Jobs</a>
        <a href="/jobs/it-jobs/"${activeNav === "it-jobs" ? ' class="active"' : ""}>Private AI/IT</a>
        <a href="/ai/"${activeNav === "ai" ? ' class="active"' : ""}>AI &amp; Tech</a>
        <a href="/jobs/#hubs"${activeNav === "hubs" ? ' class="active"' : ""}>Guides</a>
        <a href="/about/"${activeNav === "about" ? ' class="active"' : ""}>About</a>
        <a href="/#newsletter" class="nav-cta">Subscribe</a>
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

  <main id="main-content">
    ${bodyHtml}
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid footer-grid-4">
        <div>
          <div class="footer-brand">PulseBrief Daily</div>
          <p>${esc(site.description)}</p>
        </div>
        <div>
          <h4>Sections</h4>
          <ul>
            <li><a href="/jobs/">Indian Govt Job Alerts</a></li>
            <li><a href="/jobs/it-jobs/">Private AI &amp; IT Jobs</a></li>
            <li><a href="/ai/">AI &amp; Tech News</a></li>
            <li><a href="/jobs/#hubs">Recruitment Guides &amp; Hubs</a></li>
            <li><a href="/authors/vicky/">Vicky &mdash; Founder &amp; Editor</a></li>
          </ul>
        </div>
        <div>
          <h4>Feeds &amp; Indexing</h4>
          <ul>
            <li><a href="/rss.xml">RSS 2.0 Feed</a></li>
            ${CHANNELS.telegram ? `<li><a href="${esc(CHANNELS.telegram)}" target="_blank" rel="noopener" data-track="telegram_channel_click">Telegram Channel</a></li>` : ""}
            ${CHANNELS.whatsapp ? `<li><a href="${esc(CHANNELS.whatsapp)}" target="_blank" rel="noopener" data-track="whatsapp_channel_click">WhatsApp Channel</a></li>` : ""}
            <li><a href="/newsletter/">Newsletter &amp; Alerts</a></li>
            <li><a href="/sitemap.xml">XML Sitemap</a></li>
            <li><a href="/news-sitemap.xml">Google News Sitemap</a></li>
            <li><a href="${p}robots.txt">Robots.txt</a></li>
          </ul>
        </div>
        <div>
          <h4>Company &amp; Legal</h4>
          <ul>
            <li><a href="/about/">About Us</a></li>
            <li><a href="/contact/">Contact</a></li>
            <li><a href="/privacy-policy/">Privacy Policy</a></li>
            <li><a href="/terms/">Terms &amp; Conditions</a></li>
            <li><a href="/editorial-policy/">Editorial &amp; Fact-Checking Policy</a></li>
            <li><a href="/disclaimer/">Disclaimer &amp; Disclosure</a></li>
          </ul>
        </div>
      </div>
      <nav class="footer-cat-directory" aria-labelledby="footer-cat-heading">
        <h4 id="footer-cat-heading">Browse by Category</h4>
        <ul>
          ${JOB_CATEGORY_PAGES.map((c) => `<li><a href="/jobs/${esc(c.slug)}/">${esc(c.name)}</a></li>`).join("\n          ")}
        </ul>
      </nav>
      <div class="footer-bottom">
        <span>&copy; 2026 ${esc(site.name)} · Edited by <a href="/authors/vicky/" style="color:inherit;text-decoration:underline;">${esc(AUTHOR_NAME)}, ${esc(AUTHOR_ROLE)}</a>. Verified Indian government jobs, Private AI/IT roles &amp; daily AI coverage.</span>
      </div>
    </div>
  </footer>
  <script>
  window.pbTrack = function (name, params) {
    try { if (typeof window.gtag === "function") window.gtag("event", name, params || {}); } catch (e) {}
  };
  (function () {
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
      var lov = section.querySelector("[data-state-lov]") || bar.querySelector("[data-state-lov]");
      var stateSel = lov ? lov.querySelector("[data-state-select]") : null;
      var stateEmpty = lov ? lov.querySelector("[data-state-empty]") : null;
      var lovAlways = !!(lov && lov.hasAttribute("data-state-lov-always"));
      var curState = "all";
      function stateActive() { return !!lov && (lovAlways || cur === "State Govt Jobs"); }
      function syncLov() {
        if (!lov) return;
        var on = stateActive();
        lov.hidden = !on;
        if (!on && curState !== "all") { curState = "all"; if (stateSel) stateSel.value = "all"; }
      }
      var homeLimit = parseInt(grid.getAttribute("data-home-limit") || "0", 10);
      var expanded = false;
      var moreBtn = section.querySelector("[data-show-all-jobs]");
      function run() {
        var text = q ? q.value.trim().toLowerCase() : "";
        var terms = text ? text.split(/\\s+/) : [];
        var useLimit = homeLimit > 0 && cur === "all" && !text && !expanded;
        var n = 0;
        var shown = 0;
        cards.forEach(function (c) {
          var okC = cur === "all" || c.getAttribute("data-jobcat") === cur;
          var okS = !(stateActive() && curState !== "all") || c.getAttribute("data-state") === curState;
          okC = okC && okS;
          var hay = (c.getAttribute("data-search") || "") + " " + (c.textContent || "").toLowerCase();
          var okQ = terms.every(function (t) { return hay.indexOf(t) !== -1; });
          var match = okC && okQ;
          if (match) n++;
          var show = match && (!useLimit || shown < homeLimit);
          if (show) shown++;
          c.classList.toggle("job-hide", !show);
        });
        if (moreBtn) {
          var wrap = moreBtn.parentElement;
          if (wrap) wrap.style.display = (useLimit && n > homeLimit) ? "" : "none";
        }
        if (stateEmpty) {
          var none = stateActive() && curState !== "all" && n === 0 && !text;
          stateEmpty.hidden = !none;
          stateEmpty.textContent = none ? "No active verified State Govt openings listed for " + curState + " right now. Check All States or All India Govt Jobs, updated every day." : "";
        }
        if (st) st.textContent = (cur === "all" && !text) ? "" : "Showing " + n + (n === 1 ? " job" : " jobs") + (cur !== "all" ? " in " + cur : "") + (text ? ' for "' + q.value.trim() + '"' : "") + (n === 0 ? ". Try another category or search." : "");
      }
      if (moreBtn) {
        moreBtn.addEventListener("click", function () { expanded = true; run(); });
      }
      pillsJ.forEach(function (b) {
        b.addEventListener("click", function () {
          cur = b.getAttribute("data-job-filter-value");
          syncLov();
          pillsJ.forEach(function (x) { var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-pressed", on ? "true" : "false"); });
          run();
        });
      });
      if (q) q.addEventListener("input", run);
      if (stateSel) stateSel.addEventListener("change", function () { curState = stateSel.value || "all"; run(); });
      syncLov();
      run();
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
    document.querySelectorAll(".yt-lite").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var url = btn.getAttribute("data-yt-url");
        var ttl = btn.getAttribute("data-yt-title") || "Video";
        if (!url) return;
        var sep = url.indexOf("?") === -1 ? "?" : "&";
        var iframe = document.createElement("iframe");
        iframe.src = url + sep + "autoplay=1&rel=0";
        iframe.title = ttl;
        iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
        iframe.referrerPolicy = "strict-origin-when-cross-origin";
        iframe.allowFullscreen = true;
        var wrap = btn.parentElement;
        if (wrap) { wrap.innerHTML = ""; wrap.appendChild(iframe); }
      });
    });

    document.querySelectorAll("[data-nl-form]").forEach(function (form) {
      form.addEventListener("submit", function (e) {
        var status = form.querySelector("[data-nl-status]");
        var emailEl = form.querySelector('input[name="email"]');
        var consentEl = form.querySelector('input[name="consent"]');
        var segEl = form.querySelector('input[name="segment"]:checked');
        var email = emailEl ? emailEl.value.trim() : "";
        var seg = segEl ? segEl.value : "all";
        var nativePost = !!(form.getAttribute("action") && (form.getAttribute("method") || "").toLowerCase() === "post");
        if (!nativePost) e.preventDefault();
        if (!email || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
          e.preventDefault();
          if (status) status.textContent = "Please enter a valid email address.";
          if (emailEl) emailEl.focus();
          return;
        }
        if (consentEl && !consentEl.checked) {
          e.preventDefault();
          if (status) status.textContent = "Please confirm email consent before subscribing.";
          consentEl.focus();
          return;
        }
        var endpoint = form.getAttribute("data-nl-endpoint") || "";
        var tagEl = form.querySelector("[data-nl-tag]");
        if (tagEl) tagEl.value = seg;
        if (!endpoint) {
          e.preventDefault();
          if (status) status.innerHTML = 'Email delivery is currently being activated. Follow updates via our <a href="/rss.xml">RSS Feed</a> in the meantime.';
          return;
        }
        if (nativePost) {
          // Native form POST (e.g. Buttondown embed) opens in a new tab; no fetch, so no CORS issues.
          if (status) status.textContent = "Submitting\u2026 Please confirm your subscription from the confirmation tab or your inbox.";
          try { window.pbTrack("newsletter_signup", { segment: seg }); } catch (err) {}
          return;
        }
        e.preventDefault();
        if (status) status.textContent = "Subscribing...";
        fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({ email: email, segment: seg, source: location.pathname })
        }).then(function (r) {
          if (r.ok) {
            if (status) status.textContent = "Confirmed! Check your inbox to complete subscription (" + seg + " digest).";
            form.reset();
            window.pbTrack("newsletter_signup", { segment: seg });
          } else {
            if (status) status.textContent = "Could not complete signup right now (HTTP " + r.status + "). Please try again later.";
          }
        }).catch(function () {
          if (status) status.textContent = "Network error while subscribing. Please try again shortly.";
        });
      });
    });

    document.querySelectorAll("[data-track]").forEach(function (el) {
      el.addEventListener("click", function () {
        var ev = el.getAttribute("data-track");
        var lbl = el.getAttribute("data-track-label") || el.textContent.trim().slice(0, 80);
        if (ev) window.pbTrack(ev, { label: lbl, page_path: location.pathname });
      });
    });
  })();
  </script>
</body>
</html>
`;
}

function renderArticleCard(a, depth = 0) {
  return `<article class="card" data-cat="${esc(a.category)}" data-search="${searchText(a.title, a.categoryLabel, (a.tags || []).slice(0, 4))}">
  <a class="card-img" href="/articles/${esc(a.slug)}/" tabindex="-1" aria-hidden="true">
    ${renderPicture(a.image, { alt: a.imageAlt, sizes: "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 400px", width: 640, height: 360 })}
    ${videoBadge(a)}
  </a>
  <div class="card-body">
    <div class="card-kicker"><span class="pill ${pillClass(a.category)}">${esc(a.categoryLabel)}</span>${hasVideo(a) ? '<span class="watch-chip">&#9654; Watch</span>' : ""}</div>
    <h3 class="card-title"><a href="/articles/${esc(a.slug)}/">${esc(a.title)}</a></h3>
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

// Category-specific social preview images for job pages (og:image / twitter:image).
// Keyed by job category page slug; credits are recorded in data/site.json -> jobOgImages.
const JOB_OG_IMAGES = site.jobOgImages || {};
function jobOgImageForCategorySlug(categorySlug) {
  const entry = JOB_OG_IMAGES[categorySlug];
  return entry && entry.image ? entry.image : "assets/images/job-alerts.jpg";
}
function jobOgImageForJob(j) {
  return jobOgImageForCategorySlug(jobCatSlug((j && (j.jobCategory || j.category)) || ""));
}
function jobOgMetaForJob(j) {
  const slug = jobCatSlug((j && (j.jobCategory || j.category)) || "");
  const entry = JOB_OG_IMAGES[slug];
  return {
    image: (entry && entry.image) ? entry.image : "assets/images/job-alerts.jpg",
    alt: (entry && entry.alt) ? entry.alt : `${(j && j.jobCategory) || "Government"} recruitment alert — ${(j && j.company) || "India"}`,
    credit: (entry && entry.credit) ? entry.credit : ""
  };
}

// Dedicated crawlable landing pages for each job category (/jobs/<cat-slug>/).
const JOB_CATEGORY_PAGES = [
  {
    name: "All India Govt Jobs",
    title: "Latest All India Govt Jobs 2026–2027 — Verified UPSC, SSC & Central Vacancies",
    h1: "Latest All India Government Jobs",
    description: "Current central government job openings from UPSC, SSC, SEBI and other All India recruiting bodies, each checked against the official notification with eligibility, dates and apply links.",
    intro: "This page brings together active All India recruitment notices issued by central government bodies such as the Union Public Service Commission (UPSC), the Staff Selection Commission (SSC), regulators like SEBI, and other national-level organisations. Every listing links to the official notification or application portal, and we note eligibility, vacancies and the last date to apply so you can decide quickly whether a post suits you."
  },
  {
    name: "State Govt Jobs",
    title: "Latest State Govt Jobs 2026–2027 — Verified State PSC & Department Vacancies",
    h1: "Latest State Government Jobs",
    description: "Active state government vacancies from State Public Service Commissions, state departments, boards and corporations across India, with official links, eligibility and application deadlines.",
    intro: "Here you will find current recruitment notices from State Public Service Commissions, state government departments, subordinate service boards, electricity boards and state corporations across India. Each opening is checked against the official state recruitment portal, and the listing shows the qualification required, the number of posts where announced, and the closing date for applications."
  },
  {
    name: "Bank Jobs",
    title: "Latest Bank Jobs 2026–2027 — Verified SBI, IBPS & RBI Vacancies",
    h1: "Latest Bank Jobs",
    description: "Verified bank recruitment for SBI, IBPS, RBI, NABARD and other public sector banks, including PO, clerk and specialist officer posts, with official portals, eligibility and last dates.",
    intro: "This page tracks active bank recruitment from the State Bank of India (SBI), the Institute of Banking Personnel Selection (IBPS), the Reserve Bank of India (RBI), NABARD and other public sector and regional rural banks. It covers probationary officer, clerk, specialist officer and Grade A/B posts, and every listing points to the bank's or IBPS's official application portal with eligibility and important dates."
  },
  {
    name: "Teaching Jobs",
    title: "Latest Teaching Jobs 2026–2027 — Verified Faculty, Lecturer & Professor Vacancies",
    h1: "Latest Teaching & Faculty Jobs",
    description: "Current teaching and faculty openings at universities, AIIMS and medical institutes, NITs, colleges and state education departments, with official notifications, eligibility and deadlines.",
    intro: "Find active teaching and faculty recruitment from central and state universities, AIIMS and other medical institutes, NITs, colleges, and state education departments. Listings include professor, associate professor, assistant professor, lecturer, senior resident and school-level posts, each linked to the institution's official recruitment notice with qualification and experience requirements."
  },
  {
    name: "Engineering Jobs",
    title: "Latest Engineering Jobs 2026–2027 — Verified PSU & Govt Engineering Vacancies",
    h1: "Latest Government & PSU Engineering Jobs",
    description: "Verified engineering recruitment from PSUs such as BHEL, NHPC, BEL and BARC, plus government engineering departments, covering trainee, executive and apprentice posts with official links.",
    intro: "This page lists current engineering openings with public sector undertakings and government engineering organisations, including BHEL, NHPC, BEL, BARC, NLC and shipbuilding and power companies. It covers engineer trainee, executive trainee, supervisor and apprentice posts for diploma and degree holders, and each entry links to the official PSU careers page or notification."
  },
  {
    name: "Railway Jobs",
    title: "Latest Railway Jobs 2026–2027 — Verified RRB, RRC & Railway Apprentice Vacancies",
    h1: "Latest Railway Jobs",
    description: "Active Indian Railways recruitment from Railway Recruitment Boards (RRB) and zonal Railway Recruitment Cells (RRC), including apprentice and sports quota notices, with official links and dates.",
    intro: "Here we collect active Indian Railways recruitment notices from the Railway Recruitment Boards (RRB) and the zonal Railway Recruitment Cells (RRC), including apprentice, technician, sports quota and departmental openings. Every listing links to the official railway recruitment portal and summarises eligibility, vacancies, fees and the last date to apply."
  },
  {
    name: "Police/Defence Jobs",
    title: "Latest Police & Defence Jobs 2026–2027 — Verified Police, Army, Navy & Paramilitary Vacancies",
    h1: "Latest Police & Defence Jobs",
    description: "Verified police and defence recruitment including UPSC NDA, Indian Army, Navy, Air Force, CAPF, state police and paramilitary openings, with official notifications, eligibility and closing dates.",
    intro: "This page covers active police and defence recruitment, including UPSC NDA and CDS entries, Indian Army, Navy and Air Force openings, Central Armed Police Forces, state police constable and sub-inspector posts, and defence civilian and apprentice vacancies. Each notice is checked against the official recruitment website, with age limits, physical and educational eligibility and application deadlines shown where published."
  },
  {
    name: "IT Jobs",
    title: "Latest IT & AI Jobs in India 2026–2027 — Verified Software, ML & Tech Openings",
    h1: "Latest IT & AI Jobs in India",
    description: "Current software engineering, AI, machine learning and technology roles hiring in India or remotely, sourced directly from official employer career boards with role details and apply links.",
    intro: "Find current IT and AI career openings hiring in India or remotely, including software engineering, machine learning, AI platform, data and technical services roles at technology companies. Unlike government notifications, most of these roles are hired on a rolling basis, so each listing links straight to the employer's official careers page where you can check whether the role is still open."
  }
].map((c) => ({ ...c, slug: jobCatSlug(c.name) }));
const JOB_CATEGORY_HUBS = {
  "bank-jobs": "banking-specialist-officer-jobs",
  "teaching-jobs": "university-teaching-recruitment",
  "engineering-jobs": "indian-engineering-recruitment",
  "railway-jobs": "railway-recruitment",
  "it-jobs": "ai-jobs-india"
};
function jobCategoryPageFor(j) {
  const slug = jobCatSlug(j.jobCategory || j.category);
  return JOB_CATEGORY_PAGES.find((c) => c.slug === slug) || null;
}
function renderJobCategoryDirectory(currentSlug = "", headingId = "job-cat-directory-heading") {
  return `<nav class="job-cat-directory" aria-labelledby="${headingId}">
    <h2 id="${headingId}" class="job-cat-directory-title">Browse Jobs by Category</h2>
    <ul class="job-cat-directory-list">
      ${JOB_CATEGORY_PAGES.map((c) => `<li><a class="job-cat-dir-link${c.slug === currentSlug ? " current" : ""}" href="/jobs/${esc(c.slug)}/"${c.slug === currentSlug ? ' aria-current="page"' : ""}>${jobCatIcon(c.slug)}<span>${esc(c.name)}</span></a></li>`).join("\n      ")}
      <li><a class="job-cat-dir-link job-cat-dir-all" href="/jobs/">${jobCatIcon("all")}<span>All Job Alerts</span></a></li>
    </ul>
  </nav>`;
}
function renderJobCategorySearch(catName) {
  return `<div class="job-filter job-filter-search-only" data-job-filter>
    <div class="job-filter-head">
      <span class="job-filter-label"><span class="job-filter-label-icon" aria-hidden="true">&#128188;</span> Search ${esc(catName)}</span>
      <label class="job-search"><span class="sr-only">Search ${esc(catName)}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" class="job-search-input" placeholder="Search jobs, boards, posts…" autocomplete="off" /></label>
    </div>
    <p class="job-filter-status" aria-live="polite"></p>
  </div>`;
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
    ${renderStateLov("job-state-select-" + depth)}
    <p class="job-filter-status" aria-live="polite"></p>
  </div>`;
}

function formatVacancyLabel(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/vacanc|post|seat|slot|tentative|\+/i.test(s)) return s;
  const numMatch = s.match(/^(\d[\d,]*)\s*(\((.*)\))?$/);
  if (numMatch) {
    const n = parseInt(numMatch[1].replace(/,/g, ""), 10);
    const word = n === 1 ? "vacancy" : "vacancies";
    return numMatch[2] ? `${numMatch[1]} ${word} ${numMatch[2]}` : `${numMatch[1]} ${word}`;
  }
  return s;
}
function jobMetaTags(j) {
  const tags = [`<span class="job-tag">${esc(j.location)}</span>`];
  const vacLabel = formatVacancyLabel(j.vacancies);
  if (vacLabel) tags.push(`<span class="job-tag job-tag-vac">${esc(vacLabel)}</span>`);
  if (j.lastDate) tags.push(`<span class="job-tag job-tag-date">Last date: ${esc(j.lastDate)}</span>`);
  if (j.typeLabel) tags.push(`<span class="job-tag">${esc(j.typeLabel)}</span>`);
  return tags.join("\n    ");
}

// Indian States & Union Territories for the State Govt Jobs "Select State" dropdown (LOV).
const INDIA_STATES_UTS = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
  "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi",
  "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"
].sort((a, b) => a.localeCompare(b, "en"));

// Aliases / well-known places used to infer a state when a State Govt job has no explicit "state".
const STATE_ALIASES = [
  ["Andaman and Nicobar Islands", /\b(andaman|nicobar|port blair)\b/i],
  ["Dadra and Nagar Haveli and Daman and Diu", /\b(dadra|nagar haveli|daman|diu|silvassa)\b/i],
  ["Jammu and Kashmir", /\b(jammu|kashmir|srinagar)\b/i],
  ["Delhi", /\bdelhi\b/i],
  ["Puducherry", /\b(puducherry|pondicherry)\b/i],
  ["Odisha", /\b(odisha|orissa|bhubaneswar)\b/i],
  ["Uttarakhand", /\b(uttarakhand|uttaranchal|dehradun)\b/i],
  ["Chhattisgarh", /\b(chhattisgarh|chattisgarh|raipur)\b/i],
  ["Telangana", /\b(telangana|hyderabad)\b/i],
  ["Karnataka", /\b(karnataka|bengaluru|bangalore)\b/i],
  ["Tamil Nadu", /\b(tamil nadu|tamilnadu|chennai)\b/i],
  ["Kerala", /\b(kerala|thiruvananthapuram|kochi)\b/i],
  ["West Bengal", /\b(west bengal|kolkata)\b/i],
  ["Maharashtra", /\b(maharashtra|mumbai|pune|nagpur)\b/i],
  ["Gujarat", /\b(gujarat|gandhinagar|ahmedabad)\b/i],
  ["Rajasthan", /\b(rajasthan|jaipur)\b/i],
  ["Punjab", /\b(punjab|amritsar|ludhiana|mohali)\b/i],
  ["Haryana", /\b(haryana|panchkula)\b/i],
  ["Himachal Pradesh", /\b(himachal|shimla)\b/i],
  ["Uttar Pradesh", /\b(uttar pradesh|lucknow|prayagraj)\b/i],
  ["Madhya Pradesh", /\b(madhya pradesh|bhopal|indore)\b/i],
  ["Bihar", /\b(bihar|patna)\b/i],
  ["Jharkhand", /\b(jharkhand|ranchi)\b/i],
  ["Assam", /\b(assam|guwahati|dispur)\b/i],
  ["Andhra Pradesh", /\b(andhra pradesh|amaravati|vijayawada|visakhapatnam)\b/i]
];

function normalizeStateName(v) {
  if (!v) return "";
  const t = String(v).trim().toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ");
  return INDIA_STATES_UTS.find((x) => x.toLowerCase() === t) || "";
}

// Normalized Indian state/UT for any job: explicit "state" first, then a smart fallback parser.
function jobStateOf(j) {
  if (!j) return "";
  const explicit = normalizeStateName(j.state);
  if (explicit) return explicit;
  const fields = [j.location, j.company, j.title].map((x) => String(x || ""));
  for (const f of fields) {
    for (const st of INDIA_STATES_UTS) {
      const re = new RegExp("\\b" + st.replace(/ /g, "\\s+") + "\\b", "i");
      if (re.test(f)) return st;
    }
    for (const [st, re] of STATE_ALIASES) if (re.test(f)) return st;
  }
  return "";
}

function jobQualGroup(j) {
  const q = String(j.qualification || "") + " " + String(j.title || "");
  if (/\b(10th|matric|sslc|8th)\b/i.test(q)) return "10th";
  if (/\b(12th|intermediate|hsc|\+2)\b/i.test(q)) return "12th";
  if (/\b(iti|diploma|polytechnic|apprentice)\b/i.test(q)) return "iti-diploma";
  if (/\b(b\.?tech|b\.?e\.?|engineering|m\.?tech)\b/i.test(q)) return "btech";
  if (/\b(mbbs|md|ms|ph\.?d|doctor|medical|nursing|b\.sc nursing|bds)\b/i.test(q)) return "medical-phd";
  if (/\b(post\s*grad|master|m\.?sc|m\.?a|mba|mca|llm|m\.com)\b/i.test(q)) return "pg";
  if (/\b(graduat|degree|b\.?sc|b\.?a|b\.?com|llb|b\.ed|any degree)\b/i.test(q)) return "graduate";
  return "other";
}

function jobTypeGroup(j) {
  const t = String(j.typeLabel || "") + " " + String(j.type || "") + " " + String(j.applyMode || "");
  if (/walk[- ]?in/i.test(t)) return "walk-in";
  if (/apprentice|intern/i.test(t) || /apprentice|intern/i.test(j.title || "")) return "apprentice";
  if (/contract/i.test(t)) return "contract";
  return "full-time";
}

function daysUntilDeadline(j) {
  const vt = computeValidThrough(j);
  if (!vt) return 999;
  const diff = Math.ceil((new Date(vt).getTime() - BUILD_TIME_MS) / (24 * 3600 * 1000));
  return diff < 0 ? -1 : diff;
}

function renderStateLov(id, alwaysVisible = false) {
  return `<div class="job-state-lov" data-state-lov${alwaysVisible ? " data-state-lov-always" : " hidden"}>
      <label class="job-state-lov-label" for="${id}">Select State</label>
      <select class="job-state-select" id="${id}" data-state-select>
        <option value="all" selected>All States</option>
        ${INDIA_STATES_UTS.map((st) => `<option value="${esc(st)}">${esc(st)}</option>`).join("\n        ")}
      </select>
      <p class="job-state-empty" data-state-empty role="status" aria-live="polite" hidden></p>
    </div>`;
}

function renderJobCard(j, depth = 0) {
  const expired = isJobExpired(j);
  const isPrivate = j.sector === "private" || (j.jobCategory || j.category) === "IT Jobs";
  const st = jobStateOf(j);
  const days = daysUntilDeadline(j);
  return `<article class="job-card" data-cat="jobs" data-sector="${isPrivate ? "private" : "govt"}" data-jobcat="${esc(j.jobCategory || j.category)}"${st ? ` data-state="${esc(st)}"` : ""} data-qual="${esc(jobQualGroup(j))}" data-jtype="${esc(jobTypeGroup(j))}" data-days="${days}" data-search="${searchText(j.title, j.company, j.location, j.category, j.jobCategory, j.qualification)}">
  <div class="job-top">
    <div>
      <span class="pill pill-jobs jc-${jobCatSlug(j.jobCategory || j.category)}">${esc(j.jobCategory || j.category)}</span>
      ${isPrivate ? ` <span class="pill pill-private">Private AI/IT</span>` : ""}
      ${expired ? ` <span class="job-expired-pill">Closed</span>` : ""}
      <h3 class="job-title" style="margin-top:8px;"><a href="/jobs/${esc(j.slug)}/">${esc(j.title)}</a></h3>
      <div class="job-company">${esc(j.company)}</div>
    </div>
  </div>
  <div class="job-meta">
    ${jobMetaTags(j)}
  </div>
  <p class="job-summary">${esc(j.summary)}</p>
  <div class="job-actions">
    ${expired ? "" : `<a class="btn btn-jobs" href="${esc(j.applyUrl)}" target="_blank" rel="noopener noreferrer" data-track="official_application_click" data-track-label="${esc(j.slug)}">Apply on Official Site &rarr;</a>`}
    <a class="btn btn-outline" href="/jobs/${esc(j.slug)}/">${expired ? "View Archived Notice" : "Job Details"}</a>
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

// 1. Homepage (Two-Pillar: Verified Indian Govt & AI/IT Jobs Primary + AI & Tech News Secondary)
const aiArticles = articles
  .filter((a) => a.category === "ai")
  .sort((a, b) => new Date(b.publishedIso) - new Date(a.publishedIso));
const featuredAi = aiArticles.find((a) => a.featured) || aiArticles[0];
const homeAi = aiArticles.slice(0, 6);
const activeJobs = jobs.filter((j) => !isJobExpired(j));
const homeJobs = [];
const homeJobSlugs = new Set();
const catBuckets = JOB_CATEGORIES.map((catName) => {
  const slug = jobCatSlug(catName);
  return activeJobs.filter((j) => jobCatSlug(j.jobCategory || j.category || "IT Jobs") === slug);
});
const maxBucket = Math.max(0, ...catBuckets.map((b) => b.length));
for (let i = 0; i < maxBucket; i++) {
  for (const bucket of catBuckets) {
    const m = bucket[i];
    if (m && !homeJobSlugs.has(m.slug)) { homeJobs.push(m); homeJobSlugs.add(m.slug); }
  }
}
for (const j of activeJobs) {
  if (!homeJobSlugs.has(j.slug)) { homeJobs.push(j); homeJobSlugs.add(j.slug); }
}

const TOPIC_HUBS = [
  {
    slug: "indian-engineering-recruitment",
    kicker: "Recruitment Hub",
    title: "Indian Engineering & PSU Recruitment 2026–27",
    description: "Verified BHEL, NHPC, BEL, BARC, NLC, and PSU trainee & engineering notifications with official links and eligibility tables.",
    filterJobs: (j) => jobCatSlug(j.jobCategory || j.category) === "engineering-jobs" || /bhel|nhpc|bel|barc|nlc|mazagon/i.test(j.slug),
    filterArticles: () => false
  },
  {
    slug: "banking-specialist-officer-jobs",
    kicker: "Banking Hub",
    title: "Banking & Specialist Officer (SO / Grade A) Jobs",
    description: "Active SBI SCO, RBI Grade A, NABARD Grade A, Bank of Baroda SO, and PSU bank officer notifications with official portals.",
    filterJobs: (j) => jobCatSlug(j.jobCategory || j.category) === "bank-jobs",
    filterArticles: () => false
  },
  {
    slug: "railway-recruitment",
    kicker: "Railways Hub",
    title: "Indian Railways (RRC / RRB) Recruitment",
    description: "Verified Eastern Railway, Northern Railway, and SECR sports quota and apprentice recruitment notices with official links.",
    filterJobs: (j) => jobCatSlug(j.jobCategory || j.category) === "railway-jobs",
    filterArticles: () => false
  },
  {
    slug: "university-teaching-recruitment",
    kicker: "Faculty & Teaching Hub",
    title: "University, Medical & Teaching Recruitment",
    description: "Verified GNDU, AIIMS Patna, NIT Jalandhar, KEA lecturer, and state education recruitment alerts across India.",
    filterJobs: (j) => jobCatSlug(j.jobCategory || j.category) === "teaching-jobs" || /gndu|aiims|nit-jalandhar|kea|bpsc/i.test(j.slug),
    filterArticles: () => false
  },
  {
    slug: "ai-jobs-india",
    kicker: "AI Careers Hub",
    title: "AI & Remote Machine Learning Jobs in India",
    description: "Curated remote ML, LLM platform, and Staff AI engineering openings hiring in India with direct employer career board links.",
    filterJobs: (j) => /ai|ml|machine-learning/i.test(j.slug + " " + j.title + " " + (j.category || "")),
    filterArticles: (a) => a.category === "ai" && /india|chatgpt|agent|developer/i.test(a.slug + " " + a.title)
  },
  {
    slug: "ai-adoption-india",
    kicker: "India AI Briefings",
    title: "AI Adoption, Policy & Impact in India",
    description: "In-depth reporting on ChatGPT adoption in India, AI regulation, personality rights, and developer tools shaping India's tech economy.",
    filterJobs: (j) => /ai|ml|machine-learning/i.test(j.slug + " " + j.title),
    filterArticles: (a) => a.category === "ai"
  }
];

function renderHubStrip(headingId = "hubs-heading", headingText = "Recruitment Guides & Exam Hubs", sectionId = "") {
  return `<section class="hub-strip"${sectionId ? ` id="${esc(sectionId)}"` : ""} aria-labelledby="${esc(headingId)}">
    <div class="section-header">
      <h2 id="${esc(headingId)}" class="section-title">${headingText}</h2>
      <a class="section-more" href="/jobs/">Browse All Open Roles &rarr;</a>
    </div>
    <div class="hub-grid">
      ${TOPIC_HUBS.map((h) => `<a class="hub-card" href="/hubs/${esc(h.slug)}/" data-track="category_view" data-track-label="${esc(h.slug)}">
        <span class="hub-card-kicker">${esc(h.kicker)}</span>
        <h3>${esc(h.title)}</h3>
        <p>${esc(h.description)}</p>
      </a>`).join("")}
    </div>
  </section>`;
}

const homeGovtJobs = homeJobs.filter((j) => j.sector !== "private").slice(0, 12);
const homePrivateJobs = activeJobs.filter((j) => j.sector === "private").slice(0, 6);
const homeBody = `
<section class="home-pillar-hero" aria-labelledby="home-jobs-h1">
  <div class="container">
    <div class="home-pillar-head">
      <div>
        <span class="pill pill-jobs">Updated Every Day · Official Notification Links</span>
        <h1 id="home-jobs-h1">Verified Indian Government Jobs &amp; Recruitment Alerts</h1>
        <p class="home-pillar-lead">Active UPSC, SSC, Banking, Railway, PSU Engineering, Teaching, Police/Defence, and State Govt notifications checked against official portals — plus a separate Private AI/IT Jobs board and daily AI news.</p>
      </div>
      <a class="btn btn-jobs" href="/jobs/">Browse All Active Govt Jobs &rarr;</a>
    </div>
    ${renderChannelBar("home")}
    ${renderJobCategoryDirectory("", "home-cat-directory-heading")}
    <div class="section-header section-jobs" style="margin-top:20px;">
      <h2 id="latest-govt-jobs-heading" class="section-title">Latest Verified Government Jobs</h2>
      <a class="section-more" href="/jobs/">View All ${activeJobs.filter((j) => j.sector !== "private").length} Govt Jobs &rarr;</a>
    </div>
    <div class="job-grid">
      ${homeGovtJobs.map((j) => renderJobCard(j, 0)).join("")}
    </div>
    <div class="home-jobs-more" style="text-align:center;margin-top:1.25rem;">
      <a class="btn btn-jobs" href="/jobs/">Explore All Active Government Jobs &rarr;</a>
    </div>
  </div>
</section>

<div class="container">
  ${renderAdSlot("below-lead")}

  <section class="section" aria-labelledby="private-it-heading" data-section="private-it">
    <div class="section-header section-jobs">
      <h2 id="private-it-heading" class="section-title">Private AI &amp; IT Jobs (India)</h2>
      <a class="section-more" href="/jobs/it-jobs/">All Private AI &amp; IT Roles &rarr;</a>
    </div>
    <div class="job-grid">
      ${homePrivateJobs.map((j) => renderJobCard(j, 0)).join("")}
    </div>
  </section>

  <section class="section" aria-labelledby="ai-heading" data-section="ai">
    <div class="section-header section-ai">
      <h2 id="ai-heading" class="section-title">AI &amp; Technology News</h2>
      <a class="section-more" href="/ai/">All AI &amp; Tech News &rarr;</a>
    </div>
    <div class="card-grid">
      ${homeAi.map((a) => renderArticleCard(a, 0)).join("")}
    </div>
  </section>

  ${renderAdSlot("in-feed")}

  ${renderHubStrip("home-hubs-heading", "Recruitment Guides &amp; Exam Hubs")}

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
    email: site.contactEmail || "contact@pulsebriefdaily.com",
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "editorial",
      email: site.contactEmail || "contact@pulsebriefdaily.com",
      availableLanguage: ["English", "Hindi"]
    },
    publishingPrinciples: `${BASE}/editorial-policy/`,
    ...(CHANNEL_URLS.length ? { sameAs: CHANNEL_URLS } : {})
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
      target: { "@type": "EntryPoint", urlTemplate: `${BASE}/jobs/?q={search_term_string}` },
      "query-input": "required name=search_term_string"
    }
  }
];

writeOut("index.html", renderLayout({
  title: `${site.name} — Verified Indian Government Jobs, PSU, Bank, Railway & AI Alerts`,
  description: "Verified Indian government jobs across UPSC, SSC, Banking, Railways, PSU Engineering, Teaching, Police/Defence & State Govt — plus Private AI/IT jobs and daily AI news.",
  canonicalPath: "",
  ogImage: "assets/images/job-alerts.jpg",
  ogImageAlt: "North Block of the Central Secretariat, seat of the Government of India, New Delhi",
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
    ${list.length ? `<a class="cat-hero-img" href="/articles/${esc(list[0].slug)}/" aria-label="${esc(list[0].title)}"><img src="../${esc(list[0].image)}" alt="${esc(list[0].imageAlt)}" width="1280" height="720" fetchpriority="high" decoding="async" /></a>` : ""}
    <div class="card-grid">
      ${list.map((a) => renderArticleCard(a, 1)).join("")}
    </div>
    ${renderAdSlot("category-bottom")}
    ${renderNewsletter()}
  </div>`;

  const isArchivedCat = cat.id === "sports" || cat.id === "entertainment";
  writeOut(`${cat.id}/index.html`, renderLayout({
    title: `${cat.label} News — Latest ${cat.label} Headlines & Updates | ${site.name}`,
    description: `${cat.description} Read the latest ${cat.label} news, explained in clear, original articles by ${site.name}.`,
    canonicalPath: `${cat.id}/`,
    ogImage: list.length ? list[0].image : undefined,
    depth: 1,
    activeNav: cat.id,
    noindex: isArchivedCat,
    jsonLd: [
      collectionLd({ name: `${cat.label} News`, description: cat.description, path: `${cat.id}/`, items: list.map((a) => ({ url: `${BASE}/articles/${a.slug}/`, name: a.title })) }),
      breadcrumbLd([{ name: "Home", url: BASE + "/" }, { name: cat.label, url: `${BASE}/${cat.id}/` }])
    ],
    bodyHtml: catBody
  }));
}

// 3. Jobs Board with Crawlable Pagination (/jobs/ + /jobs/page/2/..N/) + Full-Dataset Client Filter
const jobsCat = site.categories.find((c) => c.id === "jobs");
const JOBS_PER_PAGE = 24;
const orderedJobs = [...activeJobs.filter((j) => j.sector !== "private"), ...activeJobs.filter((j) => j.sector === "private")];
const totalJobPages = Math.max(1, Math.ceil(orderedJobs.length / JOBS_PER_PAGE));

// Lightweight JSON index for instant client-side filtering & search across all active jobs
const jobsSearchIndex = orderedJobs.map((j) => ({
  slug: j.slug,
  title: j.title,
  company: j.company,
  location: j.location,
  category: j.jobCategory || j.category,
  catSlug: jobCatSlug(j.jobCategory || j.category),
  sector: j.sector === "private" || (j.jobCategory || j.category) === "IT Jobs" ? "private" : "govt",
  state: jobStateOf(j),
  qual: jobQualGroup(j),
  jtype: jobTypeGroup(j),
  days: daysUntilDeadline(j),
  vacancies: formatVacancyLabel(j.vacancies),
  lastDate: j.lastDate || "",
  typeLabel: j.typeLabel || "",
  summary: j.summary,
  applyUrl: j.applyUrl,
  search: searchText(j.title, j.company, j.location, j.category, j.jobCategory, j.qualification)
}));
writeOut("jobs/jobs-index.json", JSON.stringify(jobsSearchIndex));

function renderAdvancedJobFilters() {
  return `<div class="job-filter" data-adv-job-filter>
    <div class="job-filter-head">
      <span class="job-filter-label" id="adv-filter-label"><span class="job-filter-label-icon" aria-hidden="true">&#128188;</span> Filter &amp; Search Active Jobs</span>
      <label class="job-search"><span class="sr-only">Search jobs</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" id="jobs-q" class="job-search-input" placeholder="Search exam, board, post, qualification…" autocomplete="off" /></label>
    </div>
    <div class="job-cat-pills" role="group" aria-labelledby="adv-filter-label">
      <button type="button" class="job-cat-pill active" data-cat-pill="all" data-jc="all" aria-pressed="true">${jobCatIcon("all")}<span>All Categories</span></button>
      ${JOB_CATEGORIES.map((c) => `<button type="button" class="job-cat-pill" data-cat-pill="${esc(c)}" data-jc="${jobCatSlug(c)}" aria-pressed="false">${jobCatIcon(jobCatSlug(c))}<span>${esc(c)}</span></button>`).join("\n      ")}
    </div>
    <div class="job-adv-filters">
      <div class="job-adv-field">
        <label for="f-sector">Sector</label>
        <select id="f-sector">
          <option value="all">All (Govt &amp; Private AI/IT)</option>
          <option value="govt">Government Jobs Only</option>
          <option value="private">Private AI &amp; IT Jobs Only</option>
        </select>
      </div>
      <div class="job-adv-field">
        <label for="f-state">State / UT</label>
        <select id="f-state">
          <option value="all">All States &amp; UTs</option>
          ${INDIA_STATES_UTS.map((st) => `<option value="${esc(st)}">${esc(st)}</option>`).join("")}
        </select>
      </div>
      <div class="job-adv-field">
        <label for="f-qual">Qualification</label>
        <select id="f-qual">
          <option value="all">Any Qualification</option>
          <option value="10th">10th Pass / Matric</option>
          <option value="12th">12th Pass / Intermediate</option>
          <option value="iti-diploma">ITI / Diploma</option>
          <option value="graduate">Graduate / Any Degree</option>
          <option value="btech">B.Tech / B.E. / Engineering</option>
          <option value="pg">Post Graduate / MBA / M.Sc</option>
          <option value="medical-phd">Medical / Nursing / PhD</option>
        </select>
      </div>
      <div class="job-adv-field">
        <label for="f-jtype">Job Type</label>
        <select id="f-jtype">
          <option value="all">All Job Types</option>
          <option value="full-time">Full-Time / Regular</option>
          <option value="contract">Contractual / Deputation</option>
          <option value="apprentice">Apprentice / Intern</option>
          <option value="walk-in">Walk-in Interview</option>
        </select>
      </div>
      <div class="job-adv-field">
        <label for="f-deadline">Deadline</label>
        <select id="f-deadline">
          <option value="all">Any Deadline</option>
          <option value="7">Closing in 7 Days</option>
          <option value="15">Closing in 15 Days</option>
        </select>
      </div>
    </div>
    <p class="job-filter-status" id="adv-filter-status" aria-live="polite"></p>
  </div>`;
}

function renderPagination(currentPage, totalPages) {
  if (totalPages <= 1) return "";
  const pageUrl = (n) => (n === 1 ? "/jobs/" : `/jobs/page/${n}/`);
  const parts = [];
  if (currentPage > 1) parts.push(`<a class="pagination-link" href="${pageUrl(currentPage - 1)}" rel="prev">&larr; Previous</a>`);
  else parts.push(`<span class="pagination-link disabled" aria-disabled="true">&larr; Previous</span>`);
  for (let i = 1; i <= totalPages; i++) {
    if (i === currentPage) parts.push(`<span class="pagination-link current" aria-current="page">${i}</span>`);
    else parts.push(`<a class="pagination-link" href="${pageUrl(i)}">${i}</a>`);
  }
  if (currentPage < totalPages) parts.push(`<a class="pagination-link" href="${pageUrl(currentPage + 1)}" rel="next">Next &rarr;</a>`);
  else parts.push(`<span class="pagination-link disabled" aria-disabled="true">Next &rarr;</span>`);
  return `<nav class="pagination-nav" aria-label="Jobs pagination" data-jobs-pagination>${parts.join("")}</nav>`;
}

const advFilterScript = '<script src="/assets/jobs-filter.js" defer></script>';

for (let pageNum = 1; pageNum <= totalJobPages; pageNum++) {
  const slice = orderedJobs.slice((pageNum - 1) * JOBS_PER_PAGE, pageNum * JOBS_PER_PAGE);
  const depth = pageNum === 1 ? 1 : 3;
  const canonicalPath = pageNum === 1 ? "jobs/" : `jobs/page/${pageNum}/`;
  const outPath = pageNum === 1 ? "jobs/index.html" : `jobs/page/${pageNum}/index.html`;
  const prevLink = pageNum > 1 ? `<link rel="prev" href="${BASE}${pageNum === 2 ? "/jobs/" : `/jobs/page/${pageNum - 1}/`}" />` : "";
  const nextLink = pageNum < totalJobPages ? `<link rel="next" href="${BASE}/jobs/page/${pageNum + 1}/" />` : "";
  const pageTitle = pageNum === 1
    ? `Verified Indian Government Jobs (UPSC, SSC, Bank, Railway, PSU) & Private AI/IT Alerts — ${site.name}`
    : `Verified Indian Government Jobs — Page ${pageNum} of ${totalJobPages} | ${site.name}`;
  const pageDesc = pageNum === 1
    ? jobsCat.description
    : `Browse page ${pageNum} of ${totalJobPages} active verified Indian government, bank, railway, PSU, teaching, defence and Private AI/IT job openings on ${site.name}.`;

  const jobsBody = `
<section class="cat-banner">
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a> <span>/</span>
      ${pageNum === 1 ? `<span>Jobs</span>` : `<a href="/jobs/">Jobs</a> <span>/</span> <span>Page ${pageNum}</span>`}
    </nav>
    <span class="pill pill-jobs">Live Openings · Page ${pageNum} of ${totalJobPages}</span>
    <h1>${pageNum === 1 ? "Verified Indian Government Jobs &amp; Private AI/IT Alerts" : `Verified Indian Government &amp; AI/IT Jobs — Page ${pageNum}`}</h1>
    <p>Active Indian government, PSU, bank, railway, defence, teaching, and clearly labelled Private AI/IT openings with verified official notification links. Filter by sector, category, state, qualification, job type, or deadline.</p>
  </div>
</section>
<div class="container">
  ${pageNum === 1 ? `<div class="cat-hero-img jobs-hero-img">
    ${renderPicture("assets/images/job-alerts.jpg", { alt: "North Block of the Central Secretariat, seat of the Government of India, New Delhi", sizes: "(max-width: 960px) 100vw, 1140px", priority: true, width: 1280, height: 720 })}
    <p class="img-credit-line">Photo: BhuyanBhaskar · CC BY-SA 4.0, via Wikimedia Commons</p>
  </div>` : ""}
  ${renderChannelBar("jobs")}
  ${renderAdvancedJobFilters()}
  <div class="job-grid" id="jobs-board-grid">
    ${slice.map((j) => renderJobCard(j, depth)).join("")}
  </div>
  ${renderPagination(pageNum, totalJobPages)}
  ${renderJobCategoryDirectory("", "jobs-cat-directory-heading")}
  ${renderHubStrip("jobs-hubs-heading", "Recruitment Guides &amp; Exam Hubs", "hubs")}
  ${renderAdSlot("jobs-bottom")}
  ${renderNewsletter()}
</div>
${advFilterScript}`;

  writeOut(outPath, renderLayout({
    title: pageTitle,
    description: pageDesc,
    canonicalPath,
    ogImage: "assets/images/job-alerts.jpg",
    ogImageAlt: "North Block of the Central Secretariat, seat of the Government of India, New Delhi",
    depth,
    activeNav: "jobs",
    extraHead: [prevLink, nextLink].filter(Boolean).join("\n  "),
    jsonLd: [
      collectionLd({ name: pageNum === 1 ? "Verified Job Alerts" : `Verified Job Alerts — Page ${pageNum}`, description: pageDesc, path: canonicalPath, items: slice.map((j) => ({ url: `${BASE}/jobs/${j.slug}/`, name: j.title })) }),
      breadcrumbLd(pageNum === 1
        ? [{ name: "Home", url: BASE + "/" }, { name: "Jobs", url: BASE + "/jobs/" }]
        : [{ name: "Home", url: BASE + "/" }, { name: "Jobs", url: BASE + "/jobs/" }, { name: `Page ${pageNum}`, url: `${BASE}/jobs/page/${pageNum}/` }])
    ],
    bodyHtml: jobsBody
  }));
}

// 4. Individual Article Pages with NewsArticle JSON-LD
for (const a of articles) {
  const sameCat = articles.filter((x) => x.slug !== a.slug && x.category === a.category)
    .sort((x, y) => new Date(y.publishedIso) - new Date(x.publishedIso));
  const related = sameCat.slice(0, 3);
  const pageUrl = `${BASE}/articles/${a.slug}/`;
  const shareText = encodeURIComponent(a.title);
  const shareUrl = encodeURIComponent(pageUrl);
  const modifiedIso = a.modifiedIso || a.publishedIso;
  const articleLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    "@id": `${pageUrl}#article`,
    headline: a.title,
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
    author: AUTHOR_LD,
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
        <a class="share-btn share-tg" href="https://t.me/share/url?url=${shareUrl}&amp;text=${shareText}" target="_blank" rel="noopener noreferrer">
          Telegram
        </a>
        <a class="share-btn share-x" href="https://twitter.com/intent/tweet?text=${shareText}&amp;url=${shareUrl}" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M18.9 2H22l-7.3 8.3L23 22h-6.6l-5.2-6.8L5.3 22H2.2l7.8-8.9L1.5 2h6.8l4.7 6.2L18.9 2zm-1.2 18h1.7L7 3.8H5.1L17.7 20z"/></svg>
          X
        </a>
        <a class="share-btn share-li" href="https://www.linkedin.com/sharing/share-offsite/?url=${shareUrl}" target="_blank" rel="noopener noreferrer">
          LinkedIn
        </a>
      </div>`;

  const videoBlock = hasVideo(a) ? (() => {
    const vid = a.videoUrl.split("/embed/")[1].split(/[?&]/)[0];
    return `
      <section class="video-block" aria-labelledby="watch-heading">
        <h2 id="watch-heading" class="video-heading"><span class="video-heading-icon">${PLAY_SVG}</span>Watch: ${esc(a.videoTitle || a.title)}</h2>
        <div class="video-frame">
          <button type="button" class="yt-lite" data-yt-url="${esc(a.videoUrl)}" data-yt-title="${esc(a.videoTitle || a.title)}" aria-label="Play video: ${esc(a.videoTitle || a.title)}">
            <img src="https://i.ytimg.com/vi/${esc(vid)}/hqdefault.jpg" alt="${esc(a.videoTitle || a.title)}" loading="lazy" decoding="async" width="480" height="360" />
            <span class="yt-lite-play" aria-hidden="true">${PLAY_SVG}</span>
            <span class="yt-lite-caption">Click to load YouTube video</span>
          </button>
        </div>
        <p class="video-note">Official video via YouTube. <a href="${esc(a.videoUrl.replace("/embed/", "/watch?v="))}" target="_blank" rel="noopener noreferrer">Open on YouTube &rarr;</a></p>
      </section>`;
  })() : "";

  const articleBody = `
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a> <span>/</span>
      <a href="/${esc(a.category)}/">${esc(a.categoryLabel)}</a> <span>/</span>
      <span>${esc(a.title)}</span>
    </nav>

    <article class="article-shell" id="article-main">
      <div class="article-kicker"><span class="pill ${pillClass(a.category)}">${esc(a.categoryLabel)}</span>${hasVideo(a) ? `<a class="watch-chip" href="#watch-heading">&#9654; Watch Video</a>` : ""}</div>
      <h1>${esc(a.title)}</h1>
      <p class="article-lead">${esc(a.summary)}</p>
      <div class="meta-row article-meta">
        <span>By <a href="/authors/vicky/" class="byline-link">${esc(AUTHOR_NAME)}, ${esc(AUTHOR_ROLE)}</a></span>
        <span>&middot;</span>
        <span>Published <time datetime="${esc(a.publishedIso)}">${fmtDate(a.publishedIso)}</time></span>
        <span>&middot;</span>
        <span>Updated <time datetime="${esc(modifiedIso)}">${fmtDate(modifiedIso)}</time></span>
        <span>&middot;</span>
        <span>${esc(a.readTime)}</span>
      </div>

      ${shareRow}

      <figure class="article-hero-img">
        ${renderPicture(a.image, { alt: a.imageAlt, sizes: "(max-width: 960px) 100vw, 820px", priority: true, width: 1280, height: 720 })}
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
        ${a.body.map((para) => `<p>${renderRichText(para)}</p>`).join("")}
      </div>

      ${(() => {
        const rawUrl = String(a.sourceUrl || "").trim();
        if (!/^https?:\/\//i.test(rawUrl) || /freejobalert/i.test(rawUrl)) return "";
        let label = String(a.sourceName || a.source || "").trim();
        if (!label || /freejobalert/i.test(label)) {
          try { label = new URL(rawUrl).hostname.replace(/^www\./, ""); } catch { label = "Original Report"; }
        }
        return `<p class="article-source-note">Primary reporting &amp; reference: <a href="${esc(rawUrl)}" target="_blank" rel="noopener noreferrer nofollow">${esc(label)}</a></p>`;
      })()}

      ${shareRow}

      <div class="tag-list">
        ${a.tags.map((t) => `<span class="tag-chip">#${esc(t)}</span>`).join("")}
      </div>
    </article>

    ${renderAdSlot("article-bottom")}

    ${related.length ? `<section class="section keep-reading">
      <div class="section-header">
        <h2 class="section-title">Keep Reading · More Stories</h2>
        <a class="section-more" href="/${esc(a.category)}/">More in ${esc(a.categoryLabel)} &rarr;</a>
      </div>
      <div class="card-grid">
        ${related.map((r) => renderArticleCard(r, 2)).join("")}
      </div>
    </section>` : ""}
  </div>`;

  const isArchivedArt = a.category === "sports" || a.category === "entertainment";
  writeOut(`articles/${a.slug}/index.html`, renderLayout({
    title: `${a.title} — ${site.name}`,
    description: a.summary,
    canonicalPath: `articles/${a.slug}/`,
    ogType: "article",
    ogImage: a.image,
    ogImageAlt: a.imageAlt || a.title,
    depth: 2,
    activeNav: a.category,
    pageType: "article",
    noindex: isArchivedArt,
    preloadHtml: preloadImageTag(a.image, "(max-width: 960px) 100vw, 820px"),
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


// Remote (TELECOMMUTE) jobs: Google allows jobLocationType + applicantLocationRequirements
// instead of jobLocation for 100%-remote roles. Where the listing is tied to a verified
// country, we ALSO emit jobLocation with addressCountry (and a city/region only when the
// official listing names that place as the role's location). Nothing is invented: if no
// country is verified (e.g. "Remote (Global)"), jobLocation is left out.
function remoteJobLocation(j) {
  const loc = String(j.location || "");
  if (j.country === "IN") {
    const address = { "@type": "PostalAddress", addressCountry: "IN" };
    if (/^Noida,\s*Uttar Pradesh/i.test(loc)) { address.addressLocality = "Noida"; address.addressRegion = "Uttar Pradesh"; }
    else if (/^Bangalore,\s*India/i.test(loc)) { address.addressLocality = "Bangalore"; }
    return { "@type": "Place", address };
  }
  return null;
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
      a: /^\d[\d,]*$/.test(v) ? `${j.title} has ${v} ${v.replace(/,/g, "") === "1" ? "vacancy" : "vacancies"}.` : `${j.title}: ${endDot(fixVacancyGrammar(v))}`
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

// Truncate at a word boundary (never mid-word) and drop dangling punctuation/connectors.
function truncateAtWord(str, max) {
  const s = String(str || "").trim();
  if (s.length <= max) return s;
  let cut = s.slice(0, max + 1);
  const sp = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf(","));
  cut = sp > 0 ? cut.slice(0, sp) : s.slice(0, max);
  cut = cut.replace(/[\s,;:\-\u2013\u2014(\/&]+$/, "");
  cut = cut.replace(/\s+(and|or|of|the|for|in|at|to|with|&)$/i, "");
  if ((cut.match(/\(/g) || []).length > (cut.match(/\)/g) || []).length) cut = cut.slice(0, cut.lastIndexOf("(")).trim().replace(/[\s,;:\-]+$/, "");
  return cut.trim();
}
const VALID_EMP_TYPES = new Set(["FULL_TIME", "PART_TIME", "CONTRACTOR", "TEMPORARY", "INTERN", "VOLUNTEER", "PER_DIEM", "OTHER"]);
function cleanSchemaJobTitle(rawTitle) {
  return String(rawTitle || "")
    .replace(/\s*[—–-]\s*\d[\d,]*\+?\s*(Posts?|Vacancies|Seats)\b.*$/i, "")
    .replace(/\s*\((Rs\.|₹|Last Date)[^)]*\)/gi, "")
    .trim();
}
function shortLastDateLabel(raw) {
  const s = String(raw || "").trim();
  const m = s.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s*(202\d)?/);
  if (!m) return "";
  return `${m[1]} ${m[2]}`;
}
function seoCleanSpaces(s) {
  return String(s || "").replace(/\\'/g, "'").replace(/\s+/g, " ").trim();
}
function seoRepairTitle(j) {
  let t = seoCleanSpaces(j.title);
  // Repair a source title that was cut mid-word, using the post names in the verified vacancy table.
  if (/Assistant Genera\s+\d/.test(t) && j.vacancyTable && j.vacancyTable.rows && j.vacancyTable.rows[0]) {
    const posts = String(j.vacancyTable.rows[0][0] || "");
    if (/Assistant General Manager/.test(posts)) t = "NHB " + posts + " Recruitment " + (t.match(/20\d\d(?:-\d\d)?/) || [""])[0] + " - 2 Posts";
  }
  return t;
}
function seoStripAdvt(t) {
  return t.replace(/\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g, (m, inner) => {
    if (/\bcourse\b/i.test(inner)) return m;
    if (/advt|advertisement|notification\s*no|vacancy notice|rectt|cat\.?\s*no|notice no/i.test(inner)) return "";
    if (/\d/.test(inner) && /[\/:]/.test(inner)) return "";
    return m;
  }).replace(/\s+/g, " ").trim();
}
function seoVacancyInfo(j) {
  const v = seoCleanSpaces(j.vacancies);
  const title = String(j.title || "");
  let m = v.match(/^(\d[\d,]*)(\+)?/);
  if (!m) {
    const tm = title.match(/(\d[\d,]*)\s*\+?\s*(?:[A-Za-z& ]{0,30}?\s)?(Posts?|Vacancies|Seats|Positions)\b/i);
    if (tm) m = [tm[0], tm[1], ""];
  }
  const seats = /\bseats?\b|\bslots?\b/i.test(v) || /\bseats?\b/i.test(title);
  const backlog = /backlog/i.test(v) || /backlog/i.test(title);
  if (m) {
    const n = m[1];
    const plus = m[2] || "";
    const one = n.replace(/,/g, "") === "1" && !plus;
    return { n: n + plus, one, seats, backlog, multiple: false };
  }
  if (/multiple/i.test(v) || /multiple/i.test(title)) return { n: "", one: false, seats, backlog, multiple: true };
  return null;
}
function seoYear(j, t) {
  const m = t.match(/\b(20\d\d(?:\s*[-–]\s*\d{2})?)\b/);
  if (m) return m[1];
  const p = String(j.postedDate || "").match(/(20\d\d)/);
  return p ? p[1] : "";
}
function seoShortOrg(company) {
  const c = seoCleanSpaces(company);
  const ac = c.match(/\(([A-Z][A-Z&.\-]{1,14})\)/);
  if (ac) return ac[1];
  return c.split(/,|—|–|\(/)[0].trim();
}
function seoGovtHead(j) {
  let t = seoStripAdvt(seoRepairTitle(j));
  t = t.replace(/\s*[—–-]\s*\d[\d,]*\+?\s*(?:[A-Za-z& ]{0,30}?\s)?(?:Posts?|Vacancies|Seats|Positions)\b.*$/i, "");
  t = t.replace(/\s*\((?:\d[\d,]*\s+)?(?:Posts?|Vacancies|Seats)\)\s*$/i, "");
  t = t.replace(/\s-\s\d[\d,]*\s+[A-Za-z-]+\s+(?:Posts?|Vacancies|Seats)\b\s*$/i, "");
  t = t.replace(/\s*\(1 Post\)\s*$/i, "");
  const year = seoYear(j, t);
  let head = t;
  let noun = "Recruitment";
  const rm = t.match(/^(.*?)\b(Recruitment|Apprenticeship|Engagement)\b(.*)$/i);
  if (rm) {
    head = rm[1].trim();
    noun = rm[2];
    let tail = rm[3];
    if (year && !/\([^)]*\bcourse\b[^)]*\)/i.test(tail)) tail = tail.replace(year, "");
    else if (year) tail = tail.replace(new RegExp("^\\s*" + year), "");
    tail = tail.replace(/^[\s:—–-]+|[\s:—–-]+$/g, "").trim();
    tail = tail.replace(/^[—–-]\s*/, "").trim();
    tail = tail.replace(/\s*-\s*\d[\d,]*\s*(?:City-Wise\s+)?(?:Posts?|Vacancies|Seats)\b.*$/i, "").trim();
    if (/^\((.*)\)$/.test(tail)) tail = tail.replace(/^\((.*)\)$/, "$1").trim();
    const dep = tail.match(/^on (Deputation|Contract)\b[,\s]*(.*)$/i);
    if (dep) {
      const depPlace = dep[2].replace(/^[\s—–-]+/, "").trim();
      head = head + " (" + dep[1][0].toUpperCase() + dep[1].slice(1).toLowerCase() + (depPlace ? ", " + depPlace : "") + ")";
    } else if (tail) {
      head = head + (/\b(Course|Entry)\b/i.test(tail) || /^[A-Z]{2,}\b/.test(tail) && tail.length < 12 ? " (" + tail + ")" : " – " + tail);
    }
  } else {
    head = t.replace(/\b20\d\d(?:-\d\d)?\b/, "").replace(/[\s:—–-]+$/, "").trim();
    let org = seoShortOrg(j.company);
    const zone = seoCleanSpaces(j.company).match(/,\s*([A-Za-z ]+Railway)\s*\(([^)]+)\)/);
    if (zone) org = zone[2];
    const orgWords = seoCleanSpaces(j.company).toLowerCase();
    if (org && !head.toLowerCase().includes(org.toLowerCase()) && !orgWords.split(/\W+/).some((w) => w.length > 3 && head.toLowerCase().includes(w))) {
      head = org + " " + head;
    } else if (org && !head.toLowerCase().includes(org.toLowerCase())) {
      head = org + " " + head;
    }
  }
  head = head.replace(/\s*[—–-]\s*(?=\()/g, " ").replace(/\s*[—–-]\s*$/, "").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").replace(/\s+/g, " ").trim();
  return { head, noun, year };
}
function seoShortQual(j) {
  let q = seoCleanSpaces(j.qualification);
  if (!q || /^(other|as per official notification|required:)/i.test(q)) return "";
  q = q.replace(/\b10TH\b/g, "10th").replace(/\b12TH\b/g, "12th").replace(/\b8TH\b/g, "8th");
  if (q.length > 34) return "";
  return q;
}
function buildJobSeoTitle(j, isIT) {
  if (isIT) {
    let role = seoCleanSpaces(j.title);
    const company = seoCleanSpaces(j.company);
    if (role.includes("—")) {
      const parts = role.split("—");
      const after = parts.slice(1).join("—").trim();
      // Titles like "Company Role Hiring 2026 — City" put the city after the dash.
      // Older titles like "Company — Role (City)" put the role after the dash.
      if (/^(Bengaluru|Bangalore|Hyderabad|Mumbai|Gurugram|Chennai|Noida|Pune|Delhi|Remote)(\b|\s|\/|$)/i.test(after)) {
        role = parts[0].trim();
      } else {
        role = after;
      }
    }
    if (company && role.toLowerCase().startsWith(company.toLowerCase())) role = role.slice(company.length).trim();
    else {
      const shortCompany = company.split(/[,]/)[0].trim().split(/\s+/)[0];
      if (shortCompany && shortCompany.length > 2 && role.toLowerCase().startsWith(shortCompany.toLowerCase() + " ")) role = role.slice(shortCompany.length).trim();
    }
    role = role.replace(/^Hiring\s+/i, "").replace(/\s+Hiring\s+20\d\d\b/i, "").trim();
    role = role.replace(/\s*\((?:Bengaluru|Bangalore|Hyderabad|Mumbai|Gurugram|Chennai|Noida|Pune)(?:\s*\/\s*[A-Za-z]+)?\)\s*$/i, "");
    const city = seoCityOf(j);
    const base = role.toLowerCase().includes(company.toLowerCase()) ? role : role + " at " + company;
    return base + (city ? " (" + city + ")" : "") + " | " + site.name;
  }
  const { head, noun, year } = seoGovtHead(j);
  const vi = seoVacancyInfo(j);
  const ld = shortLastDateLabel(j.lastDate);
  const detail = [];
  if (vi && vi.n) {
    const unit = vi.seats ? (vi.one ? "Seat" : "Seats") : (vi.one ? "Post" : "Posts");
    detail.push(vi.n + (vi.backlog ? " Backlog" : "") + " " + unit);
  } else if (vi && vi.multiple) {
    detail.push("Multiple Posts");
  }
  const q = seoShortQual(j);
  if (q) detail.push("Eligibility: " + q);
  if (ld) detail.push("Last Date " + ld);
  const left = head + " " + noun + (year ? " " + year : "");
  return left + (detail.length ? ": " + detail.join(", ") : "") + " | " + site.name;
}
function seoCityOf(j) {
  const loc = seoCleanSpaces(j.location);
  if (/remote\s*\(global\)/i.test(loc)) return "Remote";
  if (/^india\s*\(remote\)/i.test(loc)) return "Remote, India";
  const m = loc.match(/^(?:Remote\s*-\s*)?([A-Za-z]+)/);
  if (!m) return "";
  const c = m[1];
  if (/^(india|remote|across|all)$/i.test(c)) return /remote/i.test(loc) ? "Remote, India" : "";
  return c;
}
// Concise qualification for meta descriptions. Prefers the curated shortQualification field;
// otherwise compresses the stored qualification without inventing anything.
function seoQualificationUnknown(q) {
  return !q || /^(other|as per official notification|required:|to be confirmed|not specified|n\/?a$)/i.test(q) || /to be confirmed/i.test(q);
}
function seoShortQualification(j) {
  const stored = seoCleanSpaces(j.shortQualification);
  if (stored) return seoQualificationUnknown(stored) ? "" : stored;
  let q = seoCleanSpaces(j.qualification);
  if (seoQualificationUnknown(q)) return "";
  q = q.replace(/\b10TH\b/g, "10th pass").replace(/\b12TH\b/g, "12th pass").replace(/\b8TH\b/g, "8th pass").replace(/\b4th\b/gi, "4th pass");
  q = q.replace(/\s*\([^)]*\)/g, "").replace(/;?\s*age limit.*$/i, "").replace(/;?\s*(maximum |minimum )?age\b.*$/i, "");
  // A bare comma-separated list of qualifications is read as alternatives.
  if (!/[;:]/.test(q) && /,/.test(q) && q.length <= 90) {
    const items = q.split(/,\s*/).map((x) => x.trim()).filter(Boolean);
    if (items.length > 1) q = items.slice(0, -1).join(", ") + " or " + items[items.length - 1];
  }
  q = q.replace(/\s*\/\s*/g, "/");
  if (/^graduate$/i.test(q)) return "graduation";
  if (/^(10th|12th|8th|4th) pass$/i.test(q)) return q;
  if (/^(a|an|the|any|graduation|post ?graduate|class|intermediate|sslc|matric|[0-9])/i.test(q)) return q.replace(/[.;]+$/, "").trim();
  const vowelSound = /^[aeiou]/i.test(q) || /^(M.?|L.?L.?|N.?|F.?|S.?|X.?|H.?|R.?)/.test(q) || /^ITI/.test(q);
  return ((vowelSound ? "an " : "a ") + q).replace(/[.;]+$/, "").trim();
}

function seoDescQual(j) {
  let q = seoCleanSpaces(j.qualification);
  if (!q || /^(other|as per official notification|required:)/i.test(q)) return "";
  q = q.replace(/\b10TH\b/g, "10th pass").replace(/\b12TH\b/g, "12th pass").replace(/\b8TH\b/g, "8th pass").replace(/\b4th\b/g, "4th pass");
  q = q.replace(/\.$/, "");
  return q;
}
function seoStripDangling(text) {
  let acc = seoCleanSpaces(text);
  let prev;
  do {
    prev = acc;
    acc = acc.replace(/[\s,;:\/\-–—+]+$/, "").replace(/\s+(in|of|or|and|with|for|the|a|an|to|plus|from|as|per|across|including|any|under|recognised|registered|&)$/i, "");
    if ((acc.match(/\(/g) || []).length > (acc.match(/\)/g) || []).length) acc = acc.slice(0, acc.lastIndexOf("(")).trim();
  } while (acc !== prev);
  return acc;
}
// Return a complete qualification phrase that fits in max chars, or "" if only a fragment would fit.
function seoQualFit(q, max) {
  const s = seoCleanSpaces(q).replace(/[.;]+$/, "");
  if (!s) return "";
  if (s.length <= max) return s;
  if (max < 12) return "";
  const clauses = s.split(/;\s*/);
  if (clauses[0].length <= max && clauses[0].length >= 12) return seoStripDangling(clauses[0]);
  const items = clauses[0].split(/,\s+/);
  let acc = "";
  for (const p of items) {
    const next = acc ? acc + ", " + p : p;
    if (next.length > max) break;
    acc = next;
  }
  acc = seoStripDangling(acc);
  if (acc && acc !== clauses[0] && /\sin\s/i.test(acc)) return "";
  if (acc.length >= 12 && !/:/.test(acc)) return acc;
  return "";
}
const SEO_PLACE_STATE = [
  [/\b(jalgaon|amalner|erandol|pachora)\b/i, "Jalgaon district, Maharashtra"],
  [/\bgoa\b/i, "Goa"]
];
const SEO_LOCATION_OVERRIDE = {
  "iit-kharagpur-assistant-security-officer-gr-ii-securit-2026-27": "Kharagpur",
  "kudumbashree-buds-teacher-2026": "Kerala",
  "maha-metro-section-engineer-assistant-manager-and-mo-2026-27": "Maharashtra",
  "mrvc-assistant-manager-engineering-planning-2026-27": "Mumbai",
  "mirb-rseti-kolasib-office-assistant-2026": "Kolasib, Mizoram",
  "jkssb-warder-2026-27": "Jammu and Kashmir",
  "a-and-n-police-iti-trade-apprentices-2026": "Andaman and Nicobar Islands",
  "msetcl-assistant-engineer-2026-27": "Maharashtra",
  "bseidc-assistant-engineer-junior-engineer-2026": "Bihar",
  "tgpsc-technical-assistant-tracer-and-more-2026-27": "Telangana",
  "cgssb-sub-engineer-2026-27": "Chhattisgarh",
  "pdtc-mpmkvvcl-graduate-apprentice-technician-diploma-2026-27": "Madhya Pradesh",
  "iocl-trade-apprentice-and-technician-apprentice-2026": "Haldia, West Bengal",
  "iocl-trade-apprentice-technician-apprentice-2026-27-2": "Digboi, Assam",
  "tmc-scientific-assistant-technician-and-more-2026-27": "Mumbai",
  "pstcl-graduate-and-technician-apprentices-2026-27": "Punjab",
  "iiit-kota-junior-assistant-junior-technician-and-mo-2026-27": "Kota",
  "appsc-senior-lecturer-lecturer-2026": "Andhra Pradesh",
  "aiims-raebareli-professor-associate-professor-and-more-2026-27": "Raebareli",
  "ggu-bilaspur-guest-faculty-2026-27": "Bilaspur",
  "raichur-university-guest-lecturer-2026": "Raichur",
  "pgich-noida-professor-associate-professor-and-more-2026-27": "Noida",
  "mpsc-high-school-teacher-2026-27": "Mizoram",
  "asmc-bahraich-professor-associate-professor-and-more-2026-27": "Bahraich",
  "aiims-bibinagar-professor-associate-professor-and-more-2026-27": "Bibinagar, Hyderabad",
  "nit-kolhapur-assistant-professor-associate-professor-a-2026-27": "Kolhapur",
  "gmc-baramati-professor-associate-professor-and-more-2026": "Baramati",
  "gmc-doda-professor-associate-professor-2026": "Doda",
  "sainik-bank-satara-junior-officer-2026": "Satara",
  "mcc-bank-junior-assistant-senior-manager-and-more-2026": "Mangalore",
  "dccb-appraiser-2026": "Visakhapatnam",
  "blw-staff-nurse-pharmacist-and-more-2026-27": "Varanasi",
  "tehsil-office-chandur-railway-revenue-servant-kotwal-2026": "Chandur Railway, Amravati, Maharashtra",
  "svnirtar-deo-occupational-therapist-and-more-2026": "Cuttack, Odisha",
  "arde-computer-operator-and-programming-assistant-2026-27": "Pune, Maharashtra",
  "arde-graduate-apprentice-diploma-apprentice-2026-27": "Pune, Maharashtra",
  "drdo-chess-graduate-apprentice-technician-apprentice-2026": "Hyderabad",
  "echs-clerk-deo-and-more-2026": "Bhubaneswar and Cuttack, Odisha",
  "dharamputra-college-of-law-clerk-cum-typist-assistant-professor-and-2026-27": "Sonipat, Haryana"
};
function seoDescLocation(j) {
  if (SEO_LOCATION_OVERRIDE[j.slug] && /^all india\b/i.test(seoCleanSpaces(j.location))) return SEO_LOCATION_OVERRIDE[j.slug];
  let loc = seoCleanSpaces(j.location).replace(/,\s*India\b/g, "").trim();
  const state = jobStateOf(j);
  if (/^all india\b/i.test(loc) || !loc) {
    if (state && !/^all india$/i.test(state)) return state;
    const blob = [j.title, j.summary, j.company, JSON.stringify(j.about || "")].join(" ");
    for (const [re, st] of SEO_PLACE_STATE) if (re.test(blob)) return st;
    return loc ? "All India" : "";
  }
  if (/^(various|across|multiple)\b/i.test(loc)) return /india/i.test(loc) ? "Across India" : seoStripDangling(loc);
  loc = loc.replace(/\s*\((?:or )?anywhere in India[^)]*\)/i, " / anywhere in India");
  if (loc.length > 60) {
    const first = loc.split(/\s*\/\s*|\s*\(/)[0].replace(/[,\s]+$/, "").trim();
    if (first && first.length <= 60 && !/^all india$/i.test(first) && !/^(various|across)/i.test(first)) return first;
    if (state && !/^all india$/i.test(state)) return state;
    return seoStripDangling(truncateAtWord(loc, 60));
  }
  return loc;
}
function seoLastDateText(j) {
  const s = seoCleanSpaces(j.lastDate).replace(/\s*\([^)]*\)\s*$/, "");
  return s;
}
function buildJobSeoDesc(j, isIT) {
  if (isIT) {
    let role = seoCleanSpaces(j.title);
    const company = seoCleanSpaces(j.company);
    if (role.includes("—")) {
      const parts = role.split("—");
      const after = parts.slice(1).join("—").trim();
      // Titles like "Company Role Hiring 2026 — City" put the city after the dash.
      // Older titles like "Company — Role (City)" put the role after the dash.
      if (/^(Bengaluru|Bangalore|Hyderabad|Mumbai|Gurugram|Chennai|Noida|Pune|Delhi|Remote)(\b|\s|\/|$)/i.test(after)) {
        role = parts[0].trim();
      } else {
        role = after;
      }
    }
    if (company && role.toLowerCase().startsWith(company.toLowerCase())) role = role.slice(company.length).trim();
    else {
      const shortCompany = company.split(/[,]/)[0].trim().split(/\s+/)[0];
      if (shortCompany && shortCompany.length > 2 && role.toLowerCase().startsWith(shortCompany.toLowerCase() + " ")) role = role.slice(shortCompany.length).trim();
    }
    role = role.replace(/^Hiring\s+/i, "").replace(/\s+Hiring\s+20\d\d\b/i, "").trim();
    role = role.replace(/\s*\((?:Bengaluru|Bangalore|Hyderabad|Mumbai|Gurugram|Chennai)(?:\s*\/\s*[A-Za-z]+)?\)\s*$/i, "");
    const loc = seoCleanSpaces(j.location).replace(/,\s*India\b/g, "");
    const article = /^([aeiou]|ML\b|MBA\b|HR\b)/i.test(role) ? "an" : "a";
    let where = loc ? " in " + loc : "";
    if (/^remote\s*\(global\)$/i.test(loc)) where = " for a remote (global) role";
    const sentences = [company + " is hiring " + article + " " + role + where + "."];
    const reqs = Array.isArray(j.requirements) ? j.requirements.map(seoCleanSpaces).filter(Boolean) : [];
    const q = seoDescQual(j) || reqs[0] || "";
    const qFit = seoQualFit(q.replace(/[.;]+$/, ""), 80);
    if (qFit && qFit === seoCleanSpaces(q).replace(/[.;]+$/, "") && !/^strong hands-on software engineering, ai\/ml, cloud/i.test(qFit)) sentences.push("Key requirement: " + qFit + ".");
    sentences.push("View role details and the official apply link.");
    let out = "";
    for (const s of sentences) {
      const next = out ? out + " " + s : s;
      if (next.length > 165 && out) break;
      out = next;
    }
    return out;
  }
  const { head, noun } = seoGovtHead(j);
  const vi = seoVacancyInfo(j);
  let vacText = "";
  if (vi && vi.n) {
    const unit = vi.seats ? (vi.one ? "seat" : "seats") : (vi.one ? "vacancy" : "vacancies");
    vacText = vi.n + (vi.backlog ? " backlog" : "") + " " + unit;
  } else if (vi && vi.multiple) vacText = "multiple posts";
  // Use the post name without repeating "Recruitment <year>" so the qualification fits naturally.
  let subject = head.replace(/\s+/g, " ").trim();
  // Drop advertisement codes such as "(CMRL-HR-CON-DEP-11-2026)" from the description subject only.
  subject = subject.replace(/\s*[\u2013\u2014-]?\s*\(([A-Z0-9]+(?:-[A-Z0-9]+){2,})\)/g, (m, code) => (/\d/.test(code) ? "" : m)).trim();
  subject = subject.replace(/;/g, ",");
  subject = subject.replace(/\s*[\u2013\u2014-]\s*[A-Z]{2,}(?:-[A-Z0-9]+){2,}\s*$/, (m) => (/\d/.test(m) ? "" : m)).trim();
  if (/^Apprenticeship$/i.test(noun) && !/apprentice/i.test(subject)) subject += " Apprenticeship";
  if (/^Engagement$/i.test(noun) && !/engagement/i.test(subject)) subject += " Engagement";
  subject = subject.replace(/\s+Walk-in$/i, " Walk-in Interview").replace(/\s+Direct$/i, " Direct Recruitment").replace(/\s+Contract$/i, " Contract Engagement");
  const first = vacText ? subject + " has " + vacText + "." : (j.slug === "wbprb-west-bengal-police-constable-recruitment-2026" ? "WBPRB is inviting applications for West Bengal Police Constable posts." : subject + " is inviting applications.");
  const qual = seoShortQualification(j);
  const loc = seoDescLocation(j);
  const ld = seoLastDateText(j);
  const parts = [first];
  if (qual) parts.push("The eligibility requirement is " + qual.replace(/[.;]+$/, "") + ".");
  let locPhrase = "";
  if (loc) {
    if (/^all india$/i.test(loc)) locPhrase = "The job location is listed as All India";
    else if (/^across\b/i.test(loc)) locPhrase = "The job is " + loc.charAt(0).toLowerCase() + loc.slice(1);
    else if (/^anywhere\b/i.test(loc)) locPhrase = "The job can be " + loc.charAt(0).toLowerCase() + loc.slice(1);
    else if (/^any\b/i.test(loc)) locPhrase = "The job can be at " + loc.charAt(0).toLowerCase() + loc.slice(1);
    else locPhrase = "The job is in " + loc;
  }
  const ldText = /^(to be announced|tba)$/i.test(ld) ? "yet to be announced" : (/^to be announced\b/i.test(ld) ? ld.charAt(0).toLowerCase() + ld.slice(1) : ld);
  if (locPhrase && ld) parts.push(locPhrase + ", and the last date to apply is " + ldText + ".");
  else if (locPhrase) parts.push(locPhrase + ".");
  else if (ld) parts.push("The last date to apply is " + ldText + ".");
  return parts.join(" ").replace(/\.\.+/g, ".").replace(/\s+/g, " ").trim();
}

function relatedJobsFor(j) {
  const myState = jobStateOf(j);
  const myQual = jobQualGroup(j);
  const myOrg = String(j.company || "").toLowerCase();
  const myCat = j.jobCategory || j.category;
  return activeJobs
    .filter((x) => x.slug !== j.slug)
    .map((x) => {
      let score = 0;
      if (String(x.company || "").toLowerCase() === myOrg) score += 5;
      if (myState && jobStateOf(x) === myState) score += 3;
      if (myQual !== "other" && jobQualGroup(x) === myQual) score += 2;
      if ((x.jobCategory || x.category) === myCat) score += 2;
      if (x.sector === j.sector) score += 1;
      return { x, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((r) => r.x);
}
function relevantHubLinksFor(j) {
  const links = [];
  const cat = j.jobCategory || j.category;
  const q = jobQualGroup(j);
  const add = (label, href) => { if (!links.some((l) => l.href === href)) links.push({ label, href }); };
  if (cat === "All India Govt Jobs") add("UPSC & SSC Central Govt Jobs", "/jobs/all-india-govt-jobs/");
  if (cat === "Bank Jobs") { add("Banking Jobs", "/jobs/bank-jobs/"); add("Banking SO & Grade A Hub", "/hubs/banking-specialist-officer-jobs/"); }
  if (cat === "Railway Jobs") { add("Railway Jobs", "/jobs/railway-jobs/"); add("Indian Railways Hub", "/hubs/railway-recruitment/"); }
  if (cat === "Engineering Jobs") { add("PSU & Engineering Jobs", "/jobs/engineering-jobs/"); add("Engineering & PSU Hub", "/hubs/indian-engineering-recruitment/"); }
  if (cat === "Teaching Jobs") { add("Teaching & Faculty Jobs", "/jobs/teaching-jobs/"); add("University & Teaching Hub", "/hubs/university-teaching-recruitment/"); }
  if (cat === "Police/Defence Jobs") add("Police & Defence Jobs", "/jobs/police-defence-jobs/");
  if (cat === "State Govt Jobs") add("State-wise Govt Jobs", "/jobs/state-govt-jobs/");
  if (cat === "IT Jobs") { add("Private AI & IT Jobs", "/jobs/it-jobs/"); add("AI Jobs in India Hub", "/hubs/ai-jobs-india/"); }
  if (q === "10th") add("10th Pass Govt Jobs", "/jobs/?q=10th");
  if (q === "12th") add("12th Pass Govt Jobs", "/jobs/?q=12th");
  if (q === "graduate") add("Graduate Govt Jobs", "/jobs/?q=Graduate");
  add("All Active Govt Jobs", "/jobs/");
  return links.slice(0, 6);
}

const usedJobTitles = new Set();
const usedJobDescs = new Set();

for (const j of jobs) {
  const isIT = j.sector === "private" || j.jobCategory === "IT Jobs";
  const otherJobs = relatedJobsFor(j);
  const officialSite = j.orgSite || (j.officialLinks && j.officialLinks.length ? j.officialLinks[j.officialLinks.length - 1].url : j.applyUrl);
  const validThrough = computeValidThrough(j);
  const expired = isJobExpired(j);
  const empType = VALID_EMP_TYPES.has(j.type) ? j.type : (j.type === "CONTRACT" ? "CONTRACTOR" : "FULL_TIME");
  const isOnlineApply = isIT || /online/i.test(String(j.applyMode || ""));
  const jobUrl = BASE + "/jobs/" + j.slug + "/";
  const jobOg = jobOgMetaForJob(j);

  const jobLd = expired ? null : {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: cleanSchemaJobTitle(j.title),
    description: jobLdDescription(j),
    datePosted: j.postedDate,
    ...(validThrough ? { validThrough } : {}),
    employmentType: empType,
    hiringOrganization: {
      "@type": "Organization",
      name: j.company,
      sameAs: officialSite
    },
    ...(j.locationType
      ? { jobLocationType: j.locationType, applicantLocationRequirements: { "@type": "Country", name: j.country === "IN" ? "India" : "Worldwide" }, ...(remoteJobLocation(j) ? { jobLocation: remoteJobLocation(j) } : {}) }
      : { jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: j.location, addressCountry: "IN" } } }),
    ...(j.salaryLd ? { baseSalary: j.salaryLd } : {}),
    ...(j.advtNo ? { identifier: { "@type": "PropertyValue", name: j.company, value: j.advtNo } } : {}),
    ...(isOnlineApply ? { directApply: true } : {}),
    url: jobUrl
  };
  const jobCatPage = jobCategoryPageFor(j);
  const jobBreadcrumbLd = breadcrumbLd([
    { name: "Home", url: BASE + "/" },
    { name: "Jobs", url: BASE + "/jobs/" },
    ...(jobCatPage ? [{ name: jobCatPage.name, url: BASE + "/jobs/" + jobCatPage.slug + "/" }] : []),
    { name: j.title, url: jobUrl }
  ]);

  const hasFee = Array.isArray(j.applicationFee) && j.applicationFee.length > 0;
  const facts = isIT ? [
    ["Role", j.title],
    ["Company", j.company],
    ["Sector", "Private AI / IT"],
    ["Location", j.location || "Not disclosed in official listing"],
    ["Experience", (j.experience && j.experience.length) ? j.experience[0] : "Not disclosed in official listing"],
    ["Eligibility", j.qualification || "Not disclosed in official listing"],
    ["Salary / Compensation", (j.payAndTenure && j.payAndTenure.length) ? j.payAndTenure[0] : "Not disclosed in official listing"],
    ["Deadline / Status", j.lastDate || "Rolling / Open (check official careers page)"]
  ] : [
    ["Organisation", j.company],
    ...(j.advtNo ? [["Advertisement No.", j.advtNo]] : []),
    ["Post Name", j.title],
    ...(j.vacancies ? [["Total Vacancies", formatVacancyLabel(j.vacancies)]] : []),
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

  const applyHeading = hasFee ? "Application Fee &amp; How to Apply" : "How to Apply";
  const applyTocLabel = hasFee ? "Fee & How to Apply" : "How to Apply";
  const applyInner = (hasFee ? "<h3>Application Fee</h3>" + listHtml(j.applicationFee) : "") +
    (j.howToApply ? "<h3>How to Apply</h3>" + listHtml(j.howToApply, "ol") : "") +
    (j.documentsRequired ? "<h3>Documents Required</h3>" + listHtml(j.documentsRequired) : "");

  const linksInner = j.officialLinks && j.officialLinks.length
    ? '<div class="job-table-wrap"><table class="job-table job-links-table"><thead><tr><th scope="col">Official Source / Link</th><th scope="col">Details</th></tr></thead><tbody>' +
      j.officialLinks.map((l) => '<tr><th scope="row"><a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer" data-track="notification_pdf_click" data-track-label="' + esc(j.slug) + '">' + esc(l.label) + ' &rarr;</a></th><td>' + esc(l.detail || "") + "</td></tr>").join("") +
      "</tbody></table></div>"
    : "";

  const faqs = jobFaqs(j);
  const toc = [
    ["about", "About"],
    ["vacancy", "Vacancy Details"],
    ["eligibility", isIT ? "Requirements" : "Eligibility"],
    ["pay", "Pay & Tenure"],
    ["selection", "Selection Process"],
    ["apply", applyTocLabel],
    ["dates", "Important Dates"],
    ["instructions", "Important Instructions"],
    ["links", "Official Links"],
    ["faq", "Quick FAQ"]
  ];
  const has = { about: !!j.about, vacancy: !!j.vacancyTable, eligibility: !!(j.eligibilityIntro || j.eligibilityTable || j.experience || j.ageLimit), pay: !!j.payAndTenure, selection: !!j.selectionProcess, apply: !!(hasFee || j.howToApply || j.documentsRequired), dates: !!j.importantDatesTable, instructions: !!j.importantInstructions, links: !!(j.officialLinks && j.officialLinks.length), faq: faqs.length > 0 };

  const orgShort = j.company.replace(/\s*\(.*?\)\s*/g, " ").trim();
  const shareText = encodeURIComponent(j.title + (j.lastDate ? " — Last Date: " + j.lastDate : ""));
  const shareUrl = encodeURIComponent(jobUrl);
  const jobShareRow = `<div class="share-row" aria-label="Share this job alert">
        <span class="share-label">Share</span>
        <button type="button" class="share-btn share-copy" data-copy-url="${esc(jobUrl)}">
          <span class="share-copy-label">Copy Link</span>
        </button>
        <a class="share-btn share-wa" href="https://wa.me/?text=${shareText}%20${shareUrl}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <a class="share-btn share-tg" href="https://t.me/share/url?url=${shareUrl}&amp;text=${shareText}" target="_blank" rel="noopener noreferrer">Telegram</a>
        <a class="share-btn share-x" href="https://twitter.com/intent/tweet?text=${shareText}&amp;url=${shareUrl}" target="_blank" rel="noopener noreferrer">X</a>
        <a class="share-btn share-li" href="https://www.linkedin.com/sharing/share-offsite/?url=${shareUrl}" target="_blank" rel="noopener noreferrer">LinkedIn</a>
      </div>`;

  const updatedIso = j.verifiedAt || j.postedDate || site.editionDate;
  const hubLinks = relevantHubLinksFor(j);

  const jobBody = `
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a> <span>/</span>
      <a href="/jobs/">Jobs</a> <span>/</span>
      ${jobCatPage ? `<a href="/jobs/${esc(jobCatPage.slug)}/">${esc(jobCatPage.name)}</a> <span>/</span>` : ""}
      <span>${esc(j.title)}</span>
    </nav>

    <article class="article-shell job-detail">
      <div class="job-detail-kicker"><span class="pill pill-jobs jc-${jobCatSlug(j.jobCategory || j.category)}">${esc(j.jobCategory || j.category)}</span>${isIT ? ` <span class="pill pill-private">Private AI/IT Job</span>` : ""}</div>
      <h1>${esc(j.title)}${isIT && !j.title.toLowerCase().includes(j.company.toLowerCase()) ? " &mdash; " + esc(j.company) : ""}</h1>
      <div class="job-dates-bar">
        <span><strong>Published:</strong> <time datetime="${esc(j.postedDate)}">${esc(j.postedDate)}</time></span>
        <span><strong>Last Updated:</strong> <time datetime="${esc(updatedIso)}">${esc(j.verifiedLabel ? j.verifiedLabel.replace(/^Verified on\s*/i, "") : updatedIso)}</time></span>
        <span>Verified by <a href="/authors/vicky/" style="text-decoration:underline;">${esc(AUTHOR_NAME)}, ${esc(AUTHOR_ROLE)}</a></span>
        <span><strong>Official Source:</strong> <a href="${esc(officialSite)}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;">${esc(orgShort)}</a></span>
      </div>
      <div class="job-meta" style="margin-bottom:10px;">
    ${jobMetaTags(j)}
        ${expired ? `<span class="job-expired-pill">Applications Closed</span>` : ""}
      </div>
      ${expired ? `<div class="job-expired-banner"><strong>Applications Closed:</strong> The application deadline for this notification (${esc(j.lastDate || j.lastDateIso)}) has passed. This page is preserved as a reference archive. <a href="/jobs/">Browse active openings &rarr;</a></div>` : ""}
      ${j.verificationNote ? `<div class="verification-callout">${esc(j.verificationNote)}</div>` : ""}

      <figure class="job-featured-figure">
        ${renderPicture(jobOg.image, { alt: jobOg.alt, sizes: "(max-width: 960px) 100vw, 820px", priority: true, width: 1280, height: 720 })}
        <figcaption>${esc(jobOg.alt)}${jobOg.credit ? ` &middot; ${esc(jobOg.credit)}` : ""}</figcaption>
      </figure>

      <p class="article-lead">${esc(j.summary)}</p>

      ${jobShareRow}

      <div class="job-hero-card">
        <dl class="job-facts">
          ${facts.map(([k, v]) => "<div><dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd></div>").join("")}
        </dl>
        <div class="job-hero-cta">
          <a class="btn btn-jobs" href="${esc(j.applyUrl)}" target="_blank" rel="noopener noreferrer" data-track="official_application_click" data-track-label="${esc(j.slug)}">${isIT ? "Apply on Official Careers Page" : (isOnlineApply ? "Apply Online (Official)" : "View Official Application Notice")} &rarr;</a>
          ${(() => { const pdf = (j.officialLinks || []).find((l) => /pdf/i.test(l.label)); return pdf ? `<a class="btn btn-outline" href="${esc(pdf.url)}" target="_blank" rel="noopener noreferrer">Official Notification PDF</a>` : ""; })()}
        </div>
      </div>

      <nav class="job-toc" aria-label="On this page">
        ${toc.filter(([id]) => has[id]).map(([id, label]) => `<a href="#${id}">${label}</a>`).join("")}
      </nav>

      ${jobSection("about", "About " + esc(orgShort) + (isIT ? " Role" : " Recruitment"), parasHtml(j.about))}
      ${jobSection("vacancy", "Vacancy Details", jobTable(j.vacancyTable))}
      ${jobSection("eligibility", isIT ? "Key Requirements" : "Eligibility &mdash; Who Can Apply", eligibilityInner)}
      ${jobSection("pay", isIT ? "Role Details" : "Pay Scale / Salary &amp; Tenure", listHtml(j.payAndTenure))}
      ${jobSection("selection", "Selection Process", listHtml(j.selectionProcess, "ol"))}
      ${jobSection("apply", applyHeading, applyInner)}
      ${jobSection("dates", "Important Dates", jobTable(j.importantDatesTable))}
      ${jobSection("instructions", "Important Instructions", listHtml(j.importantInstructions))}
      ${jobSection("links", isIT ? "Official Application Link" : "Official Notification &amp; Apply Links", linksInner)}

      <section class="job-reminder-cta" aria-labelledby="reminder-heading">
        <h2 id="reminder-heading">Last Date Reminder &amp; Official Alerts</h2>
        <p>${j.lastDate && !/rolling/i.test(j.lastDate) ? `Don&apos;t miss the <strong>${esc(j.lastDate)}</strong> deadline for ${esc(orgShort)}.` : `Stay updated on new verified Indian government &amp; AI/IT openings.`} Get instant deadline reminders, admit card notices, and result updates via our free channels:</p>
        <div class="job-reminder-actions">
          ${CHANNELS.telegram ? `<a class="channel-btn channel-btn-telegram" href="${esc(CHANNELS.telegram)}" target="_blank" rel="noopener">${TG_ICON}<span>Join Telegram Channel</span></a>` : ""}
          ${CHANNELS.whatsapp ? `<a class="channel-btn channel-btn-whatsapp" href="${esc(CHANNELS.whatsapp)}" target="_blank" rel="noopener">${WA_ICON}<span>Join WhatsApp Channel</span></a>` : ""}
          <a class="btn btn-outline" href="/newsletter/">Email Newsletter</a>
        </div>
      </section>

      ${faqHtml(faqs, isIT ? `Quick FAQ: ${j.title} at ${j.company}` : `Quick FAQ: ${j.title}`)}

      <nav class="job-hub-links" aria-label="Related Recruitment Hubs">
        <p class="job-hub-links-title">Explore Related Job Categories &amp; Hubs</p>
        <div class="job-hub-links-list">
          ${hubLinks.map((hl) => `<a href="${esc(hl.href)}">${esc(hl.label)}</a>`).join("")}
        </div>
      </nav>

      <div class="job-bottom-cta">
        <a class="btn btn-jobs" href="${esc(j.applyUrl)}" target="_blank" rel="noopener noreferrer" data-track="official_application_click" data-track-label="${esc(j.slug)}">${isIT ? "Apply on Official Careers Page" : "Open Official Portal"} &rarr;</a>
        <a class="btn btn-outline" href="/jobs/">Browse More Jobs</a>
        ${jobCatPage ? `<a class="btn btn-outline" href="/jobs/${esc(jobCatPage.slug)}/">More ${esc(jobCatPage.name)}</a>` : ""}
      </div>
      ${isIT ? '<p class="job-disclaimer-note">This is a private-sector technology opening linked directly to the employer&apos;s official careers page. Where salary, vacancies, or deadline are not published by the employer, they are marked as not disclosed.</p>' : '<p class="job-disclaimer-note">Details above are compiled from the official recruitment notification and verified by <a href="/authors/vicky/">' + esc(AUTHOR_NAME) + '</a>. Candidates should read the official notification carefully before applying, as dates and vacancies may be revised by the recruiting organisation.</p>'}
    </article>

    <section class="section">
      <div class="section-header">
        <h2 class="section-title">Related Jobs</h2>
        <a class="section-more" href="/jobs/">All Jobs &rarr;</a>
      </div>
      <div class="job-grid">
        ${otherJobs.map((o) => renderJobCard(o, 2)).join("")}
      </div>
    </section>
  </div>`;

  let seoTitle = buildJobSeoTitle(j, isIT);
  if (usedJobTitles.has(seoTitle)) seoTitle = `${truncateAtWord(cleanSchemaJobTitle(j.title), 50)} (${truncateAtWord(j.company, 18)}) | ${site.name}`;
  if (usedJobTitles.has(seoTitle)) seoTitle = `${j.title} | ${site.name}`;
  usedJobTitles.add(seoTitle);

  let seoDesc = buildJobSeoDesc(j, isIT);
  if (usedJobDescs.has(seoDesc)) seoDesc = `${truncateAtWord(seoDesc, 130)} (${j.company})`;
  usedJobDescs.add(seoDesc);

  writeOut("jobs/" + j.slug + "/index.html", renderLayout({
    title: seoTitle,
    description: seoDesc,
    canonicalPath: "jobs/" + j.slug + "/",
    ogImage: jobOg.image,
    ogImageAlt: jobOg.alt,
    depth: 2,
    activeNav: isIT ? "it-jobs" : "jobs",
    jsonLd: [...(jobLd ? [jobLd] : []), jobBreadcrumbLd, ...(faqs.length ? [faqLd(faqs)] : [])],
    bodyHtml: jobBody
  }));
}

// 5b. Trust & legal pages (About, Contact, Privacy Policy, Disclaimer)
const CONTACT = site.contactEmail || "contact@pulsebriefdaily.com";
const mailto = (subject) => "mailto:" + CONTACT + "?subject=" + encodeURIComponent(subject);

function legalShell(p, label, h1, intro, contentHtml) {
  return `
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a> <span>/</span> <span>${esc(label)}</span>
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
        <a href="/contact/">Contact page &rarr;</a>
      </div>
    </article>
  </div>`;
}

const staticPages = [
  {
    slug: "about",
    label: "About Us",
    ldType: "AboutPage",
    title: "About PulseBrief Daily — Founder, Mission & Editorial Standards",
    description: "About the founder of PulseBrief Daily, an independent tech founder in India, and learn how we verify Indian government, PSU, bank, railway, and AI/IT job alerts alongside daily AI & technology briefings.",
    h1: "About PulseBrief Daily",
    intro: "PulseBrief Daily is an independent Indian publication focused on verified government and AI/IT job alerts alongside clear daily coverage of artificial intelligence and technology.",
    content: (p) => `
        <section id="editor" class="editor-card" aria-labelledby="editor-heading">
          <h2 id="editor-heading" class="editor-card-title">Founder &amp; Editor: <a href="/authors/vicky/" style="text-decoration:underline;">${esc(AUTHOR_NAME)}</a></h2>
          <span class="editor-card-role">${esc(AUTHOR_ROLE)}, PulseBrief Daily &middot; India</span>
          <p>PulseBrief Daily is founded and edited by <a href="/authors/vicky/">${esc(AUTHOR_NAME)}</a> to help job seekers in India find verified government, PSU, banking, railway, teaching, defence, and clearly labelled Private AI/IT openings with direct official links, alongside clear daily AI &amp; technology coverage.</p>
          <p>View full author profile and verified listings on <a href="/authors/vicky/">${esc(AUTHOR_NAME)}&apos;s Author Page &rarr;</a>, or email <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>.</p>
        </section>
        <h2>What We Cover</h2>
        <ul>
          <li><strong><a href="/jobs/">Indian Government &amp; AI/IT Job Alerts</a> (Primary):</strong> verified UPSC, SSC, Banking, Railway, PSU Engineering, Teaching, Police/Defence, and AI/ML career openings with eligibility tables, important dates, and direct links to official recruitment notifications and application portals.</li>
          <li><strong><a href="/ai/">AI &amp; Tech News</a> (Secondary):</strong> daily coverage of frontier AI models, India's AI ecosystem, policy updates, developer tools, and technology careers.</li>
          <li><strong><a href="/jobs/#hubs">Recruitment Guides &amp; Exam Hubs</a>:</strong> curated sector hubs for Engineering &amp; PSU, Banking SO/Grade A, Indian Railways, University/Teaching, and India AI roles.</li>
        </ul>
        <p><em>Archive note:</em> Earlier Sports and Entertainment articles published on PulseBrief Daily remain accessible as read-only archive pages so existing links do not break, while all new daily coverage focuses exclusively on Government Jobs and AI News &amp; Careers.</p>
        <h2>Our Editorial Standards</h2>
        <ul>
          <li><strong>Official-source job verification:</strong> every recruitment alert is checked against the official notification PDF or employer careers portal before publication, with direct official links on every listing.</li>
          <li><strong>Source-linked reporting:</strong> AI &amp; technology briefings are based on primary announcements and established news reports, with clickable primary reference links so readers can verify every claim.</li>
          <li><strong>Original summaries:</strong> we write concise, reader-first summaries and key takeaways rather than copying other publishers.</li>
          <li><strong>Fast corrections:</strong> if you spot an error or a revised recruitment deadline, email <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a> or use our <a href="/contact/">Contact page</a> and we will review and update the page promptly.</li>
        </ul>
        <h2>How We Are Funded</h2>
        <p>PulseBrief Daily is free to read. We may fund the site through advertising (such as Google AdSense), sponsorships, and affiliate links. Advertising and sponsorship do not influence which stories we cover or how we summarise them. See our <a href="/disclaimer/">Disclaimer &amp; Disclosure</a> for details.</p>
        <h2>Contact</h2>
        <p>For news tips, corrections, job-listing submissions, or business inquiries, email <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>.</p>`
  },
  {
    slug: "contact",
    label: "Contact",
    ldType: "ContactPage",
    title: "Contact PulseBrief Daily — News Tips, Corrections & Partnerships",
    description: "Contact PulseBrief Daily for news tips, corrections, job-listing submissions, and sponsorship or business inquiries at " + CONTACT + ".",
    h1: "Contact Us",
    intro: "We'd love to hear from you. Whether you have a news tip, found a mistake, want a job opening listed, or are interested in advertising or sponsorship, reach our team by email.",
    content: () => `
        <h2>Email Us</h2>
        <p><strong>Editorial &amp; business email:</strong> <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a></p>
        <div class="job-grid contact-grid">
          <div class="job-card"><h3 class="job-title">News Tips</h3><p class="job-summary">Share verified Indian government recruitment updates or breaking AI &amp; technology news we should cover.</p><a class="btn btn-outline" href="${esc(mailto("News Tip - PulseBrief Daily"))}">Send a tip</a></div>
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
        <h2>Funding, Advertising &amp; Consent Management (EEA, UK &amp; Switzerland)</h2>
        <p>PulseBrief Daily is funded through display advertising (Google AdSense, publisher ID <code>ca-pub-2391104174189490</code>, verified via <a href="/ads.txt">/ads.txt</a>). Advertising never influences which job notifications we verify or how we cover technology and news. For visitors in the European Economic Area (EEA), the United Kingdom, and Switzerland, personalized advertising requires user consent collected through a Google-certified Consent Management Platform (CMP) compliant with IAB TCF v2.2; non-personalized ads or restricted data processing apply where consent is not granted.</p>
        <h2>Consent</h2>
        <p>By using our website, you consent to this Privacy Policy and may manage cookie preferences through your browser settings or applicable regional consent controls.</p>
        <h2>Contact Us</h2>
        <p>If you have any questions about this Privacy Policy, contact us at <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a> or visit our <a href="/contact/">Contact page</a>.</p>`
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
        <p>If you have questions about this disclaimer, or would like to report an inaccurate or closed job listing, email <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a> or use our <a href="/contact/">Contact page</a>.</p>`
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
        <p>PulseBrief Daily may display advertisements, including ads served by Google AdSense. The appearance of an advertisement does not mean that PulseBrief Daily endorses the advertiser or its products. How advertising cookies are used is explained in our <a href="/privacy-policy/">Privacy Policy</a>.</p>
        <h2>8. Limitation of Liability</h2>
        <p>To the fullest extent permitted by law, PulseBrief Daily is not liable for any loss or damage arising from your use of, or reliance on, the information on this website.</p>
        <h2>9. Changes to These Terms</h2>
        <p>We may update these Terms &amp; Conditions from time to time. Changes take effect when they are posted on this page.</p>
        <h2>10. Governing Law</h2>
        <p>These terms are governed by the laws of India.</p>
        <h2>Contact</h2>
        <p>Questions about these terms can be sent to <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a> or through our <a href="/contact/">Contact page</a>.</p>`
  },
  {
    slug: "editorial-policy",
    label: "Editorial & Fact-Checking Policy",
    ldType: "WebPage",
    title: "Editorial & Fact-Checking Policy — PulseBrief Daily",
    description: "How Vicky, Founder & Editor of PulseBrief Daily, verifies Indian government job notifications, handles expired listings, and fact-checks AI & technology stories.",
    h1: "Editorial & Fact-Checking Policy",
    intro: "This policy explains how PulseBrief Daily verifies Indian government and Private AI/IT job notifications, handles expired listings, and researches and corrects its daily AI & technology stories.",
    content: (p) => `
        <p><em>Last updated: ${esc(site.editionDate)}</em></p>
        <h2>Our Mission</h2>
        <p>PulseBrief Daily helps readers in India find genuine, active government, PSU, banking, railway, teaching, defence, and clearly labelled Private AI/IT job openings with direct official links, alongside clear daily coverage of artificial intelligence and technology.</p>
        <h2>Ownership &amp; Editorial Accountability</h2>
        <p>PulseBrief Daily is independently founded and edited by <strong><a href="/authors/vicky/">${esc(AUTHOR_NAME)}, ${esc(AUTHOR_ROLE)}</a></strong>, who is directly accountable for verifying recruitment links, checking facts, and issuing corrections. Reach the editor at <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a>.</p>
        <h2>Research and Sourcing</h2>
        <ul>
          <li>We base every story on primary announcements, official government releases, research papers, regulatory filings, and established news organisations.</li>
          <li>We verify names, figures, dates, and official URLs before publishing, and link directly to primary sources so readers can inspect them.</li>
          <li>We never invent job vacancies, salaries, fees, eligibility rules, advertisement numbers, or dates. Where an official listing omits a detail, we clearly state that it is not disclosed.</li>
        </ul>
        <h2>Original Writing</h2>
        <p>Every article and job summary is written from scratch in clear, plain language. We do not copy other publishers; we summarise key facts and highlight what matters to applicants and readers.</p>
        <h2>Job Alert Verification &amp; Expired-Job Policy</h2>
        <ul>
          <li>Government, PSU, bank, railway, defence, teaching, and engineering job alerts are checked against the official recruitment notification and the recruiting organisation&apos;s official portal.</li>
          <li>Private AI &amp; IT roles are clearly labelled as Private AI/IT and kept separate from Government Jobs so readers always know the employer type.</li>
          <li>Each official notification has one canonical page on PulseBrief Daily; duplicate notices are merged and redirected.</li>
          <li><strong>Expired-Job Policy:</strong> Once a notification&apos;s application deadline passes, it is removed from active job boards and sitemaps, clearly marked with an &ldquo;Applications Closed&rdquo; banner, and stripped of active <code>JobPosting</code> structured data so expired jobs never appear as active in Google Jobs.</li>
        </ul>
        <h2>Images and Videos</h2>
        <p>We use real photographs and official videos, and we credit photographers, image libraries, and video publishers beneath the media. We do not use AI-generated images to illustrate news.</p>
        <h2>Corrections</h2>
        <p>If we publish an error, we correct it promptly and, where the change is significant, update the article. To report an error, email <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a> or use our <a href="/contact/">Contact page</a> with the page URL and details.</p>
        <h2>Independence and Funding</h2>
        <p>PulseBrief Daily is free to read and may be supported by advertising, sponsorships, or affiliate links. Advertisers and sponsors do not influence which stories we cover or how we report them. See our <a href="/disclaimer/">Disclaimer &amp; Disclosure</a>.</p>`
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

// 5c. Newsletter & instant alerts page
{
  const nlTitle = 'Newsletter & Instant Job Alerts — PulseBrief Daily';
  const nlDesc = 'Subscribe to the free PulseBrief Daily email newsletter or join the official Telegram and WhatsApp Channels for verified Indian government and AI/IT job alerts, updated every day.';
  const nlBody = legalShell('../', 'Newsletter', 'Newsletter & Instant Job Alerts',
    'Get verified Indian government, PSU, bank, railway, and AI/IT job alerts by email, or follow our official Telegram and WhatsApp Channels for instant updates.',
    '<h2>Instant alerts on Telegram &amp; WhatsApp</h2>' +
    '<p>Join the official PulseBrief Daily channels to receive new verified job alerts as they are published. Joining is free, and you can leave a channel at any time.</p>' +
    (CHANNEL_URLS.length ? '<ul class="channel-link-list">' +
      (CHANNELS.telegram ? '<li><a href="' + esc(CHANNELS.telegram) + '" target="_blank" rel="noopener" data-track="telegram_channel_click">PulseBrief Daily on Telegram &rarr;</a></li>' : '') +
      (CHANNELS.whatsapp ? '<li><a href="' + esc(CHANNELS.whatsapp) + '" target="_blank" rel="noopener" data-track="whatsapp_channel_click">PulseBrief Daily on WhatsApp &rarr;</a></li>' : '') +
      '</ul>' : '') +
    '<h2>Free email newsletter</h2>' +
    '<p>Prefer email? Subscribe below and choose all daily briefs, Govt &amp; Banking Jobs, or AI &amp; Tech Careers. Every subscription uses double opt-in confirmation, and you can unsubscribe in one click.</p>') +
    '\n<div class="container">' + renderNewsletter() + '</div>';
  writeOut('newsletter/index.html', renderLayout({
    title: nlTitle,
    description: nlDesc,
    canonicalPath: 'newsletter/',
    depth: 1,
    activeNav: 'newsletter',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: nlTitle,
      description: nlDesc,
      url: BASE + '/newsletter/',
      isPartOf: { '@type': 'WebSite', name: site.name, url: BASE + '/' }
    },
    bodyHtml: nlBody
  }));
}


// 5d. Author Profile Page (/authors/vicky/) with Person + ProfilePage schema
{
  const recentAuthoredArticles = aiArticles.slice(0, 8);
  const recentVerifiedJobs = activeJobs.slice(0, 8);
  const authorBody = `
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a> <span>/</span>
      <a href="/about/">About</a> <span>/</span>
      <span>${esc(AUTHOR_NAME)}</span>
    </nav>

    <section class="author-card" aria-labelledby="author-h1">
      <div class="author-avatar-placeholder" aria-label="Author photo placeholder">V</div>
      <div class="author-meta-body">
        <h1 id="author-h1">${esc(AUTHOR_NAME)}</h1>
        <p class="author-role">${esc(AUTHOR_ROLE)}, ${esc(site.name)}</p>
        <p>Founder and editor of PulseBrief Daily, responsible for verifying Indian government, PSU, banking, railway, teaching, defence, and Private AI/IT recruitment notifications against official sources, and publishing daily AI &amp; technology briefings.</p>
        <p><strong>Editorial Contact:</strong> <a href="mailto:${esc(CONTACT)}" style="text-decoration:underline;">${esc(CONTACT)}</a> &middot; <a href="/editorial-policy/" style="text-decoration:underline;">Editorial &amp; Fact-Checking Policy</a></p>
      </div>
    </section>

    <div class="author-placeholder-note">
      <strong>Profile details to be completed by author:</strong> [PLACEHOLDER: Real author headshot photo] &middot; [PLACEHOLDER: Short personal bio] &middot; [PLACEHOLDER: Verified qualifications &amp; editorial experience] &middot; [PLACEHOLDER: Official social profile links (X / LinkedIn)].
    </div>

    <section class="section" aria-labelledby="author-jobs-heading">
      <div class="section-header section-jobs">
        <h2 id="author-jobs-heading" class="section-title">Recently Verified Job Notifications</h2>
        <a class="section-more" href="/jobs/">All Verified Jobs &rarr;</a>
      </div>
      <div class="job-grid">
        ${recentVerifiedJobs.map((j) => renderJobCard(j, 2)).join("")}
      </div>
    </section>

    <section class="section" aria-labelledby="author-articles-heading">
      <div class="section-header section-ai">
        <h2 id="author-articles-heading" class="section-title">Recent AI &amp; Tech Articles by ${esc(AUTHOR_NAME)}</h2>
        <a class="section-more" href="/ai/">All AI &amp; Tech News &rarr;</a>
      </div>
      <div class="card-grid">
        ${recentAuthoredArticles.map((a) => renderArticleCard(a, 2)).join("")}
      </div>
    </section>
  </div>`;

  writeOut("authors/vicky/index.html", renderLayout({
    title: `${AUTHOR_NAME} — ${AUTHOR_ROLE}, ${site.name}`,
    description: `Author profile for ${AUTHOR_NAME}, ${AUTHOR_ROLE} at ${site.name}. View verified Indian government job alerts and AI & technology briefings.`,
    canonicalPath: "authors/vicky/",
    ogImage: "assets/images/job-alerts.jpg",
    ogImageAlt: `${AUTHOR_NAME}, ${AUTHOR_ROLE} at ${site.name}`,
    depth: 2,
    activeNav: "about",
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "ProfilePage",
        "@id": AUTHOR_URL,
        url: AUTHOR_URL,
        name: `${AUTHOR_NAME} — ${AUTHOR_ROLE}, ${site.name}`,
        mainEntity: {
          ...AUTHOR_LD,
          email: `mailto:${CONTACT}`,
          description: `Founder & Editor at ${site.name}, verifying Indian government job notifications and covering AI & technology news.`
        }
      },
      breadcrumbLd([
        { name: "Home", url: BASE + "/" },
        { name: "About", url: BASE + "/about/" },
        { name: AUTHOR_NAME, url: AUTHOR_URL }
      ])
    ],
    bodyHtml: authorBody
  }));
}

// 5e. Redirect pages for merged duplicate URLs (canonical + 0-second meta refresh; excluded from sitemap & RSS)
for (const rd of REDIRECTS) {
  const fromPath = rd.from.replace(/^\/+|\/+$/g, "");
  const targetUrl = `${BASE}${rd.to}`;
  const html = `<!DOCTYPE html>
<html lang="en-IN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Moved: ${esc(rd.title)} | ${esc(site.name)}</title>
  <link rel="canonical" href="${esc(targetUrl)}" />
  <meta http-equiv="refresh" content="0; url=${esc(targetUrl)}" />
  <meta name="robots" content="follow" />
</head>
<body style="font-family:system-ui,sans-serif;max-width:640px;margin:48px auto;padding:0 20px;line-height:1.6;">
  <h1>This job listing has moved</h1>
  <p>We merged duplicate listings for this recruitment into one verified page:</p>
  <p><a href="${esc(targetUrl)}">${esc(rd.title)} &rarr;</a></p>
  <script>location.replace(${JSON.stringify(targetUrl)});</script>
</body>
</html>
`;
  writeOut(`${fromPath}/index.html`, html);
}

// 5f. Archived expired job pages (Applications Closed banner, NO JobPosting schema, noindex, excluded from sitemap & RSS)
for (const ej of EXPIRED_JOBS) {
  const jobCatPage = JOB_CATEGORY_PAGES.find((c) => c.name === ej.jobCategory) || JOB_CATEGORY_PAGES[0];
  const ejBody = `
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a> <span>/</span>
      <a href="/jobs/">Jobs</a> <span>/</span>
      <a href="/jobs/${esc(jobCatPage.slug)}/">${esc(jobCatPage.name)}</a> <span>/</span>
      <span>${esc(ej.title)}</span>
    </nav>
    <article class="article-shell job-detail">
      <div class="job-detail-kicker"><span class="pill pill-jobs jc-${esc(jobCatPage.slug)}">${esc(jobCatPage.name)}</span> <span class="job-expired-pill">Applications Closed</span></div>
      <h1>${esc(ej.title)}</h1>
      <div class="job-dates-bar">
        <span><strong>Published:</strong> <time datetime="${esc(ej.postedDate)}">${esc(ej.postedDate)}</time></span>
        <span><strong>Status:</strong> Closed (Last date: ${esc(ej.lastDate)})</span>
        <span>Verified by <a href="/authors/vicky/" style="text-decoration:underline;">${esc(AUTHOR_NAME)}, ${esc(AUTHOR_ROLE)}</a></span>
      </div>
      <div class="job-expired-banner"><strong>Applications Closed:</strong> The application deadline for this recruitment (${esc(ej.lastDate)}) has passed. This listing is preserved as a closed reference archive and is no longer accepting applications. <a href="/jobs/">Browse active verified openings &rarr;</a></div>
      <p class="article-lead">${esc(ej.summary)}</p>
      <div class="job-hero-card">
        <dl class="job-facts">
          <div><dt>Organisation</dt><dd>${esc(ej.company)}</dd></div>
          ${ej.advtNo ? `<div><dt>Advertisement No.</dt><dd>${esc(ej.advtNo)}</dd></div>` : ""}
          ${ej.vacancies ? `<div><dt>Vacancies</dt><dd>${esc(formatVacancyLabel(ej.vacancies))}</dd></div>` : ""}
          <div><dt>Location</dt><dd>${esc(ej.location)}</dd></div>
          <div><dt>Last Date (Closed)</dt><dd>${esc(ej.lastDate)}</dd></div>
        </dl>
      </div>
      <div class="job-bottom-cta">
        <a class="btn btn-jobs" href="/jobs/${esc(jobCatPage.slug)}/">Active ${esc(jobCatPage.name)} &rarr;</a>
        <a class="btn btn-outline" href="/jobs/">Browse All Active Jobs</a>
      </div>
    </article>
  </div>`;

  writeOut(`jobs/${ej.slug}/index.html`, renderLayout({
    title: `[Closed] ${ej.title} | ${site.name}`,
    description: `Applications closed for ${ej.title} (${ej.company}). Browse current active verified Indian government jobs on ${site.name}.`,
    canonicalPath: `jobs/${ej.slug}/`,
    ogImage: jobOgImageForCategorySlug(jobCatPage.slug),
    depth: 2,
    activeNav: "jobs",
    noindex: true,
    jsonLd: [breadcrumbLd([
      { name: "Home", url: BASE + "/" },
      { name: "Jobs", url: BASE + "/jobs/" },
      { name: jobCatPage.name, url: `${BASE}/jobs/${jobCatPage.slug}/` },
      { name: ej.title, url: `${BASE}/jobs/${ej.slug}/` }
    ])],
    bodyHtml: ejBody
  }));
}

// 5g. Custom Branded 404 Page (root 404.html served by GitHub Pages)
{
  const body404 = `
  <div class="container">
    <section class="error-404-shell" aria-labelledby="err-404-h1">
      <p class="error-404-code" aria-hidden="true">404</p>
      <h1 id="err-404-h1">Page Not Found</h1>
      <p>The page or recruitment link you opened may have moved, expired, or been typed incorrectly. Search active jobs below or jump straight to a section:</p>
      <form class="error-404-search" action="/jobs/" method="get" role="search">
        <label class="sr-only" for="q-404">Search active government and AI/IT jobs</label>
        <input id="q-404" type="search" name="q" placeholder="Search SSC, Railway, Bank, UPSC, AI jobs…" />
        <button type="submit" class="btn btn-jobs">Search Jobs</button>
      </form>
      <div class="error-404-links">
        <a class="btn btn-outline" href="/">Homepage</a>
        <a class="btn btn-jobs" href="/jobs/">Latest Govt Jobs</a>
        <a class="btn btn-outline" href="/jobs/bank-jobs/">Banking Jobs</a>
        <a class="btn btn-outline" href="/jobs/railway-jobs/">Railway Jobs</a>
        <a class="btn btn-outline" href="/jobs/all-india-govt-jobs/">SSC &amp; All India Govt</a>
        <a class="btn btn-outline" href="/jobs/it-jobs/">Private AI &amp; IT Jobs</a>
        <a class="btn btn-outline" href="/ai/">AI &amp; Tech News</a>
      </div>
    </section>
  </div>`;

  writeOut("404.html", renderLayout({
    title: `Page Not Found (404) — ${site.name}`,
    description: `The page you requested was not found on ${site.name}. Search active verified Indian government jobs, Banking, Railway, SSC, and AI news.`,
    canonicalPath: "404.html",
    ogImage: "assets/images/job-alerts.jpg",
    depth: 0,
    activeNav: "",
    noindex: true,
    bodyHtml: body404
  }));
}

// 7a. sitemap.xml (consistent YYYY-MM-DD real lastmod dates; only canonical, indexable, HTTP 200 pages)
{
  const toYmd = (v) => {
    const s = String(v || "").trim();
    const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : site.editionDate;
  };
  const latestDateOf = (arr, getter) => {
    const dates = arr.map((x) => toYmd(getter(x))).filter(Boolean).sort();
    return dates.length ? dates[dates.length - 1] : site.editionDate;
  };
  const urls = [
    { loc: `${BASE}/`, lastmod: toYmd(site.lastUpdated), changefreq: "daily", priority: "1.0" },
    { loc: `${BASE}/jobs/`, lastmod: latestDateOf(activeJobs, (j) => j.verifiedAt || j.postedDate), changefreq: "daily", priority: "0.95" },
    { loc: `${BASE}/ai/`, lastmod: latestDateOf(aiArticles, (a) => a.verifiedAt || a.publishedIso), changefreq: "daily", priority: "0.9" },
    ...JOB_CATEGORY_PAGES.map((c) => {
      const catJobs = activeJobs.filter((j) => jobCatSlug(j.jobCategory || j.category) === c.slug);
      return { loc: `${BASE}/jobs/${c.slug}/`, lastmod: latestDateOf(catJobs, (j) => j.verifiedAt || j.postedDate), changefreq: "daily", priority: "0.85" };
    }),
    ...TOPIC_HUBS.map((h) => {
      const hJobs = activeJobs.filter(h.filterJobs);
      return { loc: `${BASE}/hubs/${h.slug}/`, lastmod: latestDateOf(hJobs, (j) => j.verifiedAt || j.postedDate), changefreq: "daily", priority: "0.85" };
    }),
    ...aiArticles.map((a) => ({ loc: `${BASE}/articles/${a.slug}/`, lastmod: toYmd(a.verifiedAt || a.publishedIso), changefreq: "weekly", priority: "0.8" })),
    ...activeJobs.map((j) => ({ loc: `${BASE}/jobs/${j.slug}/`, lastmod: toYmd(j.verifiedAt || j.postedDate), changefreq: "daily", priority: "0.8" })),
    { loc: `${BASE}/authors/vicky/`, lastmod: toYmd(site.editionDate), changefreq: "weekly", priority: "0.6" },
    ...staticPages.map((pg) => ({ loc: `${BASE}/${pg.slug}/`, lastmod: toYmd(site.editionDate), changefreq: "monthly", priority: "0.4" })),
    { loc: `${BASE}/newsletter/`, lastmod: toYmd(site.editionDate), changefreq: "weekly", priority: "0.5" }
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>
    <loc>${esc(u.loc)}</loc>
    <lastmod>${esc(u.lastmod)}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`).join("\n")}
</urlset>
`;
  writeOut("sitemap.xml", xml);
}

// 7d. Fresh RSS 2.0 feed (only active jobs + AI & Tech articles; zero legacy sports/entertainment or expired jobs)
{
  const rssItems = [
    ...activeJobs.slice(0, 30).map((j) => ({
      title: j.title,
      link: `${BASE}/jobs/${j.slug}/`,
      description: j.summary,
      pubDate: new Date(j.verifiedAt || j.postedDate || site.lastUpdated).toUTCString(),
      category: j.jobCategory || "Govt Jobs"
    })),
    ...aiArticles.slice(0, 30).map((a) => ({
      title: a.title,
      link: `${BASE}/articles/${a.slug}/`,
      description: a.summary,
      pubDate: new Date(a.publishedIso || site.lastUpdated).toUTCString(),
      category: "AI & Tech"
    }))
  ].sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 45);

  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(site.name)}</title>
    <link>${BASE}/</link>
    <description>${esc(site.description)}</description>
    <language>en-in</language>
    <lastBuildDate>${new Date(site.lastUpdated).toUTCString()}</lastBuildDate>
    <atom:link href="${BASE}/rss.xml" rel="self" type="application/rss+xml" />
${rssItems.map((it) => `    <item>
      <title>${esc(it.title)}</title>
      <link>${esc(it.link)}</link>
      <guid isPermaLink="true">${esc(it.link)}</guid>
      <pubDate>${esc(it.pubDate)}</pubDate>
      <category>${esc(it.category)}</category>
      <description>${esc(it.description)}</description>
    </item>`).join("\n")}
  </channel>
</rss>
`;
  writeOut("rss.xml", rssXml);
}

// 7b. news-sitemap.xml (strictly enforced Google News 48-hour window — zero stale entries)
{
  const WINDOW_MS = 48 * 3600 * 1000;
  const recent = articles
    .filter((a) => {
      if (a.category === "sports" || a.category === "entertainment") return false;
      if (!a.publishedIso) return false;
      const age = BUILD_TIME_MS - new Date(a.publishedIso).getTime();
      return age >= 0 && age <= WINDOW_MS;
    })
    .sort((a, b) => new Date(b.publishedIso) - new Date(a.publishedIso))
    .slice(0, 1000);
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

// 8b. IndexNow key file: https://pulsebriefdaily.com/<key>.txt must contain only the key.
{
  const indexNowKey = String(site.indexNowKey || "").trim();
  if (/^[a-f0-9]{8,128}$/i.test(indexNowKey)) writeOut(indexNowKey + ".txt", indexNowKey);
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
// 5b. Topic Hub pages (/hubs/<slug>/index.html)
for (const hub of TOPIC_HUBS) {
  const hubJobs = jobs.filter(hub.filterJobs);
  const hubArticles = articles.filter(hub.filterArticles);
  const hubUrl = `${BASE}/hubs/${hub.slug}/`;
  const hubItems = [
    ...hubJobs.map((j) => ({ url: `${BASE}/jobs/${j.slug}/`, name: j.title })),
    ...hubArticles.map((a) => ({ url: `${BASE}/articles/${a.slug}/`, name: a.title }))
  ];
  const hubBody = `
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a> <span>/</span>
      <a href="/jobs/">Topic Hubs</a> <span>/</span>
      <span>${esc(hub.title)}</span>
    </nav>
    <header class="cat-header">
      <span class="pill pill-jobs">${esc(hub.kicker)}</span>
      <h1>${esc(hub.title)}</h1>
      <p>${esc(hub.description)}</p>
    </header>
    ${hubJobs.length ? `<section class="section" aria-labelledby="hub-jobs-heading">
      <div class="section-header section-jobs">
        <h2 id="hub-jobs-heading" class="section-title">Verified Openings in This Hub</h2>
        <a class="section-more" href="/jobs/">All Job Alerts &rarr;</a>
      </div>
      <div class="job-grid">${hubJobs.map((j) => renderJobCard(j, 2)).join("")}</div>
    </section>` : ""}
    ${hubArticles.length ? `<section class="section" aria-labelledby="hub-articles-heading">
      <div class="section-header section-ai">
        <h2 id="hub-articles-heading" class="section-title">Related Coverage &amp; Analysis</h2>
        <a class="section-more" href="/ai/">All AI &amp; Tech &rarr;</a>
      </div>
      <div class="card-grid">${hubArticles.slice(0, 9).map((a) => renderArticleCard(a, 2)).join("")}</div>
    </section>` : ""}
    <section class="section" aria-labelledby="other-hubs-heading">
      <div class="section-header">
        <h2 id="other-hubs-heading" class="section-title">Explore Other Topic Hubs</h2>
      </div>
      <div class="hub-grid">
        ${TOPIC_HUBS.filter((x) => x.slug !== hub.slug).map((h) => `<a class="hub-card" href="/hubs/${esc(h.slug)}/" data-track="related_article_click" data-track-label="${esc(h.slug)}">
          <span class="hub-card-kicker">${esc(h.kicker)}</span>
          <h3>${esc(h.title)}</h3>
          <p>${esc(h.description)}</p>
        </a>`).join("")}
      </div>
    </section>
    ${renderNewsletter()}
  </div>`;

  writeOut(`hubs/${hub.slug}/index.html`, renderLayout({
    title: `${hub.title} — ${site.name}`,
    description: hub.description,
    canonicalPath: `hubs/${hub.slug}/`,
    depth: 2,
    activeNav: hub.slug === "ai-adoption-india" ? "ai" : "jobs",
    jsonLd: [
      collectionLd({ name: hub.title, description: hub.description, path: `hubs/${hub.slug}/`, items: hubItems }),
      breadcrumbLd([
        { name: "Home", url: BASE + "/" },
        { name: hub.title, url: hubUrl }
      ])
    ],
    bodyHtml: hubBody
  }));
}


// 11. Dedicated job category landing pages (/jobs/<cat-slug>/)
for (const cat of JOB_CATEGORY_PAGES) {
  const catJobs = jobs.filter((j) => jobCatSlug(j.jobCategory || j.category) === cat.slug);
  const activeCatJobs = catJobs.filter((j) => !isJobExpired(j));
  const listedJobs = activeCatJobs.length ? activeCatJobs : catJobs;
  const catUrl = `${BASE}/jobs/${cat.slug}/`;
  const hubSlug = JOB_CATEGORY_HUBS[cat.slug];
  const hub = hubSlug ? TOPIC_HUBS.find((h) => h.slug === hubSlug) : null;
  const body = `
<section class="cat-banner job-cat-banner">
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Home</a> <span>/</span>
      <a href="/jobs/">Govt &amp; IT Jobs</a> <span>/</span>
      <span>${esc(cat.name)}</span>
    </nav>
    <span class="pill pill-jobs">${esc(cat.name)} &middot; Updated Daily</span>
    <h1>${esc(cat.h1)}</h1>
    <p>${esc(cat.intro)}</p>
  </div>
</section>
<div class="container">
  ${renderChannelBar("jobs")}
  <section class="section job-cat-listing" aria-labelledby="job-cat-list-heading">
    <div class="section-header section-jobs">
      <h2 id="job-cat-list-heading" class="section-title">Active ${esc(cat.name)}</h2>
      <a class="section-more" href="/jobs/">All Job Alerts &rarr;</a>
    </div>
    ${renderJobCategorySearch(cat.name)}
    ${cat.slug === "state-govt-jobs" ? renderStateLov("job-state-select-cat", true) : ""}
    <div class="job-grid" data-job-grid>
      ${listedJobs.map((j) => renderJobCard(j, 2)).join("")}
    </div>
  </section>
  ${hub ? `<section class="section" aria-labelledby="job-cat-hub-heading">
    <div class="section-header">
      <h2 id="job-cat-hub-heading" class="section-title">Related Recruitment Guide</h2>
    </div>
    <div class="hub-grid">
      <a class="hub-card" href="/hubs/${esc(hub.slug)}/" data-track="category_view" data-track-label="${esc(hub.slug)}">
        <span class="hub-card-kicker">${esc(hub.kicker)}</span>
        <h3>${esc(hub.title)}</h3>
        <p>${esc(hub.description)}</p>
      </a>
    </div>
  </section>` : `<p class="job-cat-guide-link">Preparing for exams? See our <a href="/jobs/#hubs">Recruitment Guides &amp; Exam Hubs</a>.</p>`}
  ${renderJobCategoryDirectory(cat.slug, "job-cat-" + cat.slug + "-directory-heading")}
  ${renderNewsletter()}
</div>`;

  writeOut(`jobs/${cat.slug}/index.html`, renderLayout({
    title: `${cat.title} | ${site.name}`,
    description: cat.description,
    canonicalPath: `jobs/${cat.slug}/`,
    ogImage: jobOgImageForCategorySlug(cat.slug),
    depth: 2,
    activeNav: "jobs",
    jsonLd: [
      collectionLd({ name: cat.h1, description: cat.description, path: `jobs/${cat.slug}/`, items: listedJobs.map((j) => ({ url: `${BASE}/jobs/${j.slug}/`, name: j.title })) }),
      breadcrumbLd([
        { name: "Home", url: BASE + "/" },
        { name: "Govt & IT Jobs", url: BASE + "/jobs/" },
        { name: cat.name, url: catUrl }
      ])
    ],
    bodyHtml: body
  }));
}
