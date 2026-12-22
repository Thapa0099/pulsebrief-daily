import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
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

function renderAdSlot(label = "Sponsored / AdSense Slot") {
  if (site.adsensePublisherId) {
    return `<div class="ad-slot" aria-label="Advertisement">
  <span class="ad-slot-label">Advertisement</span>
  <ins class="adsbygoogle" style="display:block" data-ad-client="${esc(site.adsensePublisherId)}" data-ad-format="auto" data-full-width-responsive="true"></ins>
</div>`;
  }
  return `<!-- AdSense-ready slot: add adsensePublisherId in data/site.json to activate -->
<div class="ad-slot" aria-label="Advertisement placeholder">
  <span class="ad-slot-label">${esc(label)}</span>
  <span>Responsive Ad Unit Ready · Connect Google AdSense or Direct Sponsorship in <code>data/site.json</code></span>
</div>`;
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

function renderLayout({ title, description, canonicalPath, ogType = "website", ogImage, depth = 0, activeNav = "", jsonLd = null, bodyHtml }) {
  const p = relPrefix(depth);
  const canonicalUrl = canonicalPath ? `${BASE}/${canonicalPath.replace(/^\/+/, "")}` : `${BASE}/`;
  const imageUrl = ogImage ? `${BASE}/${ogImage.replace(/^\/+/, "")}` : `${BASE}/assets/images/ai-news.jpg`;
  const adsenseHead = site.adsensePublisherId
    ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(site.adsensePublisherId)}" crossorigin="anonymous"></script>`
    : "";

  const ldScript = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`
    : "";

  return `<!DOCTYPE html>
<html lang="${esc(site.language)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}" />
  <link rel="canonical" href="${esc(canonicalUrl)}" />
  <link rel="alternate" type="application/rss+xml" title="${esc(site.name)} RSS Feed" href="${BASE}/rss.xml" />
  <meta property="og:site_name" content="${esc(site.name)}" />
  <meta property="og:type" content="${esc(ogType)}" />
  <meta property="og:title" content="${esc(title)}" />
  <meta property="og:description" content="${esc(description)}" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:image" content="${esc(imageUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${esc(title)}" />
  <meta name="twitter:description" content="${esc(description)}" />
  <meta name="twitter:image" content="${esc(imageUrl)}" />
  <link rel="stylesheet" href="${p}assets/styles.css" />
  ${adsenseHead}
  ${ldScript}
</head>
<body>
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
      </nav>
    </div>
  </header>

  <main>
    ${bodyHtml}
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <div class="footer-brand">PulseBrief Daily</div>
          <p>${esc(site.description)}</p>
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
            <li><a href="${p}robots.txt">Robots.txt</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <span>&copy; 2026 ${esc(site.name)}. All stories link directly to verified primary sources.</span>
        <span>Edition: ${esc(site.editionDate)} · Asia/Kolkata (IST)</span>
      </div>
    </div>
  </footer>
</body>
</html>
`;
}

function renderArticleCard(a, depth = 0) {
  const p = relPrefix(depth);
  return `<article class="card">
  <a class="card-img" href="${p}articles/${esc(a.slug)}/index.html">
    <img src="${p}${esc(a.image)}" alt="${esc(a.imageAlt)}" loading="lazy" width="640" height="360" />
  </a>
  <div class="card-body">
    <div><span class="pill ${pillClass(a.category)}">${esc(a.categoryLabel)}</span></div>
    <h3 class="card-title"><a href="${p}articles/${esc(a.slug)}/index.html">${esc(a.title)}</a></h3>
    <p class="card-summary">${esc(a.summary)}</p>
    <div class="meta-row">
      <span>${esc(a.date)}</span>
      <span>&middot;</span>
      <span>${esc(a.readTime)}</span>
      <span>&middot;</span>
      <span>Source: ${esc(a.sourceName)}</span>
    </div>
  </div>
</article>`;
}

function renderJobCard(j, depth = 0) {
  const p = relPrefix(depth);
  return `<article class="job-card">
  <div class="job-top">
    <div>
      <span class="pill pill-jobs">${esc(j.category)}</span>
      <h3 class="job-title" style="margin-top:8px;"><a href="${p}jobs/${esc(j.slug)}/index.html">${esc(j.title)}</a></h3>
      <div class="job-company">${esc(j.company)}</div>
    </div>
  </div>
  <div class="job-meta">
    <span class="job-tag">${esc(j.location)}</span>
    <span class="job-tag">${esc(j.typeLabel)}</span>
    <span class="job-tag">Posted ${esc(j.postedDate)}</span>
  </div>
  <p class="job-summary">${esc(j.summary)}</p>
  <div class="job-actions">
    <a class="btn btn-jobs" href="${esc(j.applyUrl)}" target="_blank" rel="noopener noreferrer">Apply on Official Site &rarr;</a>
    <a class="btn btn-outline" href="${p}jobs/${esc(j.slug)}/index.html">Job Details</a>
  </div>
</article>`;
}

// 1. Homepage
const featured = articles.find((a) => a.featured) || articles[0];
const railStories = articles.filter((a) => a.slug !== featured.slug).slice(0, 4);
const aiArticles = articles.filter((a) => a.category === "ai");
const sportsArticles = articles.filter((a) => a.category === "sports");
const entArticles = articles.filter((a) => a.category === "entertainment");

const homeBody = `
<section class="hero-section">
  <div class="container hero-grid">
    <article class="hero-card">
      <a class="hero-img-wrap" href="articles/${esc(featured.slug)}/index.html">
        <img src="${esc(featured.image)}" alt="${esc(featured.imageAlt)}" width="960" height="540" fetchpriority="high" />
      </a>
      <div class="hero-body">
        <div><span class="pill ${pillClass(featured.category)}">Lead Story · ${esc(featured.categoryLabel)}</span></div>
        <h1 class="hero-title"><a href="articles/${esc(featured.slug)}/index.html">${esc(featured.title)}</a></h1>
        <p class="hero-summary">${esc(featured.summary)}</p>
        <div class="meta-row">
          <span>${esc(featured.date)}</span>
          <span>&middot;</span>
          <span>${esc(featured.readTime)}</span>
          <span>&middot;</span>
          <span>Via ${esc(featured.sourceName)}</span>
        </div>
      </div>
    </article>

    <aside class="hero-rail" aria-label="Latest Headlines">
      <h2 class="rail-heading">Today's Top Briefs</h2>
      <ul class="rail-list">
        ${railStories.map((a) => `<li class="rail-item">
          <span class="pill ${pillClass(a.category)}">${esc(a.categoryLabel)}</span>
          <h3><a href="articles/${esc(a.slug)}/index.html">${esc(a.title)}</a></h3>
          <p>${esc(a.summary)}</p>
        </li>`).join("")}
      </ul>
    </aside>
  </div>
</section>

<div class="container">
  ${renderAdSlot("Top Leaderboard · AdSense Ready")}

  <section class="section" aria-labelledby="ai-heading">
    <div class="section-header">
      <h2 id="ai-heading" class="section-title">AI &amp; Technology</h2>
      <a class="section-more" href="ai/index.html">All AI News &rarr;</a>
    </div>
    <div class="card-grid">
      ${aiArticles.map((a) => renderArticleCard(a, 0)).join("")}
    </div>
  </section>

  <section class="section" aria-labelledby="sports-heading">
    <div class="section-header">
      <h2 id="sports-heading" class="section-title">Sports &amp; Cricket</h2>
      <a class="section-more" href="sports/index.html">All Sports News &rarr;</a>
    </div>
    <div class="card-grid">
      ${sportsArticles.map((a) => renderArticleCard(a, 0)).join("")}
    </div>
  </section>

  <section class="section" aria-labelledby="ent-heading">
    <div class="section-header">
      <h2 id="ent-heading" class="section-title">Entertainment &amp; Streaming</h2>
      <a class="section-more" href="entertainment/index.html">All Entertainment &rarr;</a>
    </div>
    <div class="card-grid">
      ${entArticles.map((a) => renderArticleCard(a, 0)).join("")}
    </div>
  </section>

  ${renderAdSlot("In-Feed Sponsor / AdSense Slot")}

  <section class="section" aria-labelledby="jobs-heading">
    <div class="section-header">
      <h2 id="jobs-heading" class="section-title">Verified Job Alerts (India &amp; Remote)</h2>
      <a class="section-more" href="jobs/index.html">All ${jobs.length} Open Roles &rarr;</a>
    </div>
    <div class="job-grid">
      ${jobs.map((j) => renderJobCard(j, 0)).join("")}
    </div>
  </section>

  ${renderNewsletter()}
</div>
`;

const homeLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: site.name,
  url: BASE + "/",
  description: site.description,
  inLanguage: site.language
};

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
    <div class="card-grid">
      ${list.map((a) => renderArticleCard(a, 1)).join("")}
    </div>
    ${renderAdSlot("Category Banner · AdSense Ready")}
    ${renderNewsletter()}
  </div>`;

  writeOut(`${cat.id}/index.html`, renderLayout({
    title: `${cat.label} News — ${site.name}`,
    description: cat.description,
    canonicalPath: `${cat.id}/`,
    depth: 1,
    activeNav: cat.id,
    bodyHtml: catBody
  }));
}

// 3. Jobs Category Page
const jobsCat = site.categories.find((c) => c.id === "jobs");
const jobsBody = `
<section class="cat-banner">
  <div class="container">
    <span class="pill pill-jobs">Live Openings</span>
    <h1>Verified Job Alerts (India &amp; Remote)</h1>
    <p>${esc(jobsCat.description)} Every role below links directly to the hiring company's official career portal.</p>
  </div>
</section>
<div class="container">
  <div style="border-radius:10px;overflow:hidden;margin-bottom:24px;max-height:300px;">
    <img src="../assets/images/job-alerts.jpg" alt="Modern remote workspace editorial illustration" style="width:100%;height:100%;object-fit:cover;" />
  </div>
  <div class="job-grid">
    ${jobs.map((j) => renderJobCard(j, 1)).join("")}
  </div>
  ${renderAdSlot("Jobs Board · AdSense Ready")}
  ${renderNewsletter()}
</div>`;

writeOut("jobs/index.html", renderLayout({
  title: `Verified Job Alerts (India & Remote) — ${site.name}`,
  description: jobsCat.description,
  canonicalPath: "jobs/",
  ogImage: "assets/images/job-alerts.jpg",
  depth: 1,
  activeNav: "jobs",
  bodyHtml: jobsBody
}));

// 4. Individual Article Pages with NewsArticle JSON-LD
for (const a of articles) {
  const related = articles.filter((x) => x.slug !== a.slug && x.category === a.category).slice(0, 3);
  const articleLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: a.title,
    description: a.summary,
    image: [`${BASE}/${a.image}`],
    datePublished: a.publishedIso,
    dateModified: a.publishedIso,
    author: { "@type": "Organization", name: site.name, url: BASE + "/" },
    publisher: { "@type": "Organization", name: site.name, url: BASE + "/" },
    mainEntityOfPage: { "@type": "WebPage", "@id": `${BASE}/articles/${a.slug}/` },
    articleSection: a.categoryLabel,
    keywords: a.tags.join(", ")
  };

  const articleBody = `
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="../../index.html">Home</a> <span>/</span>
      <a href="../../${esc(a.category)}/index.html">${esc(a.categoryLabel)}</a> <span>/</span>
      <span>${esc(a.title)}</span>
    </nav>

    <article class="article-shell">
      <span class="pill ${pillClass(a.category)}">${esc(a.categoryLabel)}</span>
      <h1>${esc(a.title)}</h1>
      <p class="article-lead">${esc(a.summary)}</p>
      <div class="meta-row">
        <span>Published ${esc(a.date)}</span>
        <span>&middot;</span>
        <span>${esc(a.readTime)}</span>
        <span>&middot;</span>
        <span>Primary Source: ${esc(a.sourceName)}</span>
      </div>

      <div class="article-hero-img">
        <img src="../../${esc(a.image)}" alt="${esc(a.imageAlt)}" width="960" height="540" />
      </div>

      <div class="takeaways">
        <h2>Key Takeaways</h2>
        <ul>
          ${a.keyTakeaways.map((t) => `<li>${esc(t)}</li>`).join("")}
        </ul>
      </div>

      <div class="article-body">
        ${a.body.map((para) => `<p>${esc(para)}</p>`).join("")}
      </div>

      <div class="source-box">
        <span><strong>Verified Source:</strong> ${esc(a.sourceName)}</span>
        <a href="${esc(a.sourceUrl)}" target="_blank" rel="noopener noreferrer">Read Original Report &rarr;</a>
      </div>

      <div class="tag-list">
        ${a.tags.map((t) => `<span class="tag-chip">#${esc(t)}</span>`).join("")}
      </div>
    </article>

    ${renderAdSlot("In-Article · AdSense Ready")}

    ${related.length ? `<section class="section">
      <div class="section-header">
        <h2 class="section-title">More in ${esc(a.categoryLabel)}</h2>
        <a class="section-more" href="../../${esc(a.category)}/index.html">View All &rarr;</a>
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
    jsonLd: articleLd,
    bodyHtml: articleBody
  }));
}

// 5. Individual Job Pages with JobPosting JSON-LD (only verified fields)
for (const j of jobs) {
  const otherJobs = jobs.filter((x) => x.slug !== j.slug).slice(0, 4);
  const jobLd = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: j.title,
    description: `${j.summary} Requirements: ${j.requirements.join(" ")}`,
    datePosted: j.postedDate,
    employmentType: j.type,
    hiringOrganization: {
      "@type": "Organization",
      name: j.company
    },
    jobLocationType: j.locationType,
    applicantLocationRequirements: {
      "@type": "Country",
      name: j.country === "IN" ? "India" : "Global"
    },
    directApply: false,
    url: `${BASE}/jobs/${j.slug}/`
  };

  const jobBody = `
  <div class="container">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="../../index.html">Home</a> <span>/</span>
      <a href="../../jobs/index.html">Job Alerts</a> <span>/</span>
      <span>${esc(j.title)} at ${esc(j.company)}</span>
    </nav>

    <article class="article-shell">
      <span class="pill pill-jobs">${esc(j.category)}</span>
      <h1>${esc(j.title)} — ${esc(j.company)}</h1>
      <div class="job-meta" style="margin-bottom:18px;">
        <span class="job-tag">${esc(j.location)}</span>
        <span class="job-tag">${esc(j.typeLabel)}</span>
        <span class="job-tag">Verified ${esc(j.postedDate)}</span>
      </div>
      <p class="article-lead">${esc(j.summary)}</p>

      <div class="takeaways" style="border-left-color: var(--jobs);">
        <h2 style="color: var(--jobs);">Key Responsibilities &amp; Requirements</h2>
        <ul>
          ${j.requirements.map((r) => `<li>${esc(r)}</li>`).join("")}
        </ul>
      </div>

      <div style="margin:24px 0;">
        <a class="btn btn-jobs" style="padding:12px 22px;font-size:1rem;" href="${esc(j.applyUrl)}" target="_blank" rel="noopener noreferrer">Apply on Official Site (${esc(j.company)}) &rarr;</a>
      </div>

      <div class="source-box">
        <span><strong>Official Listing Source:</strong> ${esc(j.sourceName)}</span>
        <a href="${esc(j.applyUrl)}" target="_blank" rel="noopener noreferrer">Open Official Application Portal &rarr;</a>
      </div>
    </article>

    <section class="section">
      <div class="section-header">
        <h2 class="section-title">More Verified Open Roles</h2>
        <a class="section-more" href="../../jobs/index.html">All Jobs &rarr;</a>
      </div>
      <div class="job-grid">
        ${otherJobs.map((o) => renderJobCard(o, 2)).join("")}
      </div>
    </section>
  </div>`;

  writeOut(`jobs/${j.slug}/index.html`, renderLayout({
    title: `${j.title} at ${j.company} (${j.location}) — ${site.name}`,
    description: j.summary,
    canonicalPath: `jobs/${j.slug}/`,
    ogImage: "assets/images/job-alerts.jpg",
    depth: 2,
    activeNav: "jobs",
    jsonLd: jobLd,
    bodyHtml: jobBody
  }));
}

// 6. sitemap.xml
const urls = [
  { loc: `${BASE}/`, lastmod: site.editionDate, priority: "1.0" },
  ...site.categories.map((c) => ({ loc: `${BASE}/${c.id}/`, lastmod: site.editionDate, priority: "0.8" })),
  ...articles.map((a) => ({ loc: `${BASE}/articles/${a.slug}/`, lastmod: a.date, priority: "0.9" })),
  ...jobs.map((j) => ({ loc: `${BASE}/jobs/${j.slug}/`, lastmod: j.postedDate, priority: "0.8" }))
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

// 9. .nojekyll so GitHub Pages serves static output directly
writeOut(".nojekyll", "");

console.log(`Built PulseBrief Daily: ${articles.length} articles, ${jobs.length} job alerts, 4 category pages, sitemap.xml, robots.txt, rss.xml.`);
