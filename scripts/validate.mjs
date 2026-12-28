#!/usr/bin/env node
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

const site = JSON.parse(readFileSync(join(ROOT, "data/site.json"), "utf8"));
const articles = JSON.parse(readFileSync(join(ROOT, "data/articles.json"), "utf8"));
const jobs = JSON.parse(readFileSync(join(ROOT, "data/jobs.json"), "utf8"));
const BASE = site.baseUrl.replace(/\/+$/, "");
const BUILD_TIME_MS = new Date(site.lastUpdated).getTime();

const errors = [];
const warnings = [];

// 1. Required root files intact
for (const reqFile of ["google1b8b1b59612c385a.html", "ads.txt", "CNAME", "robots.txt", "sitemap.xml", "news-sitemap.xml", "rss.xml", "assets/styles.min.css"]) {
  if (!existsSync(join(ROOT, reqFile))) errors.push(`Missing required file: ${reqFile}`);
}
const adsTxt = readFileSync(join(ROOT, "ads.txt"), "utf8").trim();
if (adsTxt !== "google.com, pub-2391104174189490, DIRECT, f08c47fec0942fa0") {
  errors.push(`ads.txt mismatch: ${adsTxt}`);
}

// 2. Parse sitemap.xml and verify every URL resolves to an HTML file on disk
const sitemapXml = readFileSync(join(ROOT, "sitemap.xml"), "utf8");
const sitemapLocs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const titles = new Map();
const descs = new Map();
let totalInternalIndexHtmlLinks = 0;
let totalBrokenInternalLinks = 0;
let totalJsonLdBlocks = 0;
let truncatedNewsHeadlines = 0;
let freeJobAlertHits = 0;
let verifiedSourceBoxHits = 0;
let seoOptimizedHits = 0;
let manualAdSlotHits = 0;
let rawYoutubeIframes = 0;
let liteYoutubeButtons = 0;
let externalArticleBodyLinks = 0;

for (const loc of sitemapLocs) {
  const rel = loc.replace(BASE, "").replace(/^\/+/, "");
  const filePath = rel === "" ? join(ROOT, "index.html") : join(ROOT, rel, "index.html");
  if (!existsSync(filePath)) {
    errors.push(`Sitemap URL missing on disk: ${loc} -> ${filePath}`);
    continue;
  }
  const html = readFileSync(filePath, "utf8");

  // Unique <title> and <meta name="description">
  const titleM = html.match(/<title>([^<]+)<\/title>/);
  const descM = html.match(/<meta name="description" content="([^"]+)"/);
  const h1Count = (html.match(/<h1\b/g) || []).length;
  const canonM = html.match(/<link rel="canonical" href="([^"]+)"/);

  if (!titleM) errors.push(`Missing <title> on ${loc}`);
  else if (titles.has(titleM[1])) errors.push(`Duplicate <title> "${titleM[1]}" on ${loc} and ${titles.get(titleM[1])}`);
  else titles.set(titleM[1], loc);

  if (!descM) errors.push(`Missing meta description on ${loc}`);
  else if (descs.has(descM[1])) errors.push(`Duplicate meta description on ${loc} and ${descs.get(descM[1])}`);
  else descs.set(descM[1], loc);

  if (h1Count !== 1) errors.push(`Expected 1 <h1>, found ${h1Count} on ${loc}`);
  if (!canonM || canonM[1] !== loc) errors.push(`Canonical mismatch on ${loc}: got ${canonM ? canonM[1] : "none"}`);

  // Standing user rules
  if (/freejobalert/i.test(html)) freeJobAlertHits++;
  if (/Verified Source:/i.test(html)) verifiedSourceBoxHits++;
  if (/SEO[- ]optimized/i.test(html)) seoOptimizedHits++;
  if (!site.showManualAdSlots && /class="ad-slot/i.test(html)) manualAdSlotHits++;

  // YouTube facade check
  rawYoutubeIframes += (html.match(/<iframe[^>]+youtube/gi) || []).length;
  liteYoutubeButtons += (html.match(/class="yt-lite"/g) || []).length;

  // Internal link checks
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  for (const h of hrefs) {
    if (h.startsWith("http://") || h.startsWith("https://") || h.startsWith("mailto:") || h.startsWith("#")) continue;
    if (h.includes("index.html")) totalInternalIndexHtmlLinks++;
    const clean = h.split("#")[0].split("?")[0];
    if (!clean) continue;
    const targetPath = clean.startsWith("/")
      ? (clean === "/" ? join(ROOT, "index.html") : (clean.endsWith("/") ? join(ROOT, clean.slice(1), "index.html") : join(ROOT, clean.slice(1))))
      : join(dirname(filePath), clean);
    if (!existsSync(targetPath)) {
      totalBrokenInternalLinks++;
      errors.push(`Broken internal link on ${loc}: ${h}`);
    }
  }

  // JSON-LD validation
  const ldMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  for (const m of ldMatches) {
    totalJsonLdBlocks++;
    try {
      const parsed = JSON.parse(m[1]);
      if (parsed["@type"] === "NewsArticle") {
        const slug = rel.replace(/^articles\/|\/$/g, "");
        const art = articles.find((a) => a.slug === slug);
        if (art && parsed.headline !== art.title) {
          truncatedNewsHeadlines++;
          errors.push(`Truncated NewsArticle headline on ${loc}`);
        }
      }
      if (parsed["@type"] === "JobPosting") {
        const slug = rel.replace(/^jobs\/|\/$/g, "");
        const job = jobs.find((j) => j.slug === slug);
        if (job && job.slug === "bhel-engineer-executive-supervisor-trainee-2027") {
          if (parsed.validThrough !== "2026-12-28T23:45:00+05:30") {
            errors.push(`BHEL validThrough mismatch: got ${parsed.validThrough}`);
          }
        }
      }
    } catch (e) {
      errors.push(`Invalid JSON-LD on ${loc}: ${e.message}`);
    }
  }

  // Count inline external links inside article bodies
  if (rel.startsWith("articles/")) {
    const bm = html.match(/<div class="article-body"[^>]*>([\s\S]*?)<\/div>/);
    if (bm) {
      externalArticleBodyLinks += (bm[1].match(/href="https?:\/\/(?!pulsebriefdaily\.com)/g) || []).length;
    }
  }
}

// 3. news-sitemap.xml 48-hour check
const newsXml = readFileSync(join(ROOT, "news-sitemap.xml"), "utf8");
const newsDates = [...newsXml.matchAll(/<news:publication_date>([^<]+)<\/news:publication_date>/g)].map((m) => m[1]);
const newsOver48h = newsDates.filter((d) => (BUILD_TIME_MS - new Date(d).getTime()) > 48 * 3600 * 1000);
if (newsOver48h.length > 0) errors.push(`news-sitemap.xml has ${newsOver48h.length} entries > 48h`);

if (totalInternalIndexHtmlLinks > 0) errors.push(`Found ${totalInternalIndexHtmlLinks} internal links still pointing to index.html`);
if (freeJobAlertHits > 0) errors.push(`Found FreeJobAlert string on ${freeJobAlertHits} pages`);
if (verifiedSourceBoxHits > 0) errors.push(`Found removed Verified Source box on ${verifiedSourceBoxHits} pages`);
if (seoOptimizedHits > 0) errors.push(`Found "SEO-optimized" copy on ${seoOptimizedHits} pages`);
if (manualAdSlotHits > 0) errors.push(`Found visible manual .ad-slot placeholders on ${manualAdSlotHits} pages while showManualAdSlots is false`);
if (rawYoutubeIframes > 0) errors.push(`Found ${rawYoutubeIframes} raw YouTube iframes (expected Lite facade)`);

// 3b. Personal-name guard: no personal name of the site owner (case-insensitive)
// in built HTML/XML, data files, templates, RSS, or README.
// 3a. Job category landing pages, 4-level job breadcrumbs, JobPosting completeness, IndexNow key
const jobCatSlugs = ["all-india-govt-jobs", "state-govt-jobs", "bank-jobs", "teaching-jobs", "engineering-jobs", "railway-jobs", "police-defence-jobs", "it-jobs"];
const jobCatNames = ["All India Govt Jobs", "State Govt Jobs", "Bank Jobs", "Teaching Jobs", "Engineering Jobs", "Railway Jobs", "Police/Defence Jobs", "IT Jobs"];
const catSlugOf = (c = "") => String(c).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
let jobCategoryPagesOk = 0;
let jobCategoryCardsTotal = 0;
for (let i = 0; i < jobCatSlugs.length; i++) {
  const cs = jobCatSlugs[i];
  const loc = `${BASE}/jobs/${cs}/`;
  const fp = join(ROOT, "jobs", cs, "index.html");
  if (!existsSync(fp)) { errors.push(`Missing job category landing page: ${loc}`); continue; }
  if (!sitemapLocs.includes(loc)) errors.push(`Job category page missing from sitemap.xml: ${loc}`);
  const html = readFileSync(fp, "utf8");
  const lds = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } });
  const coll = lds.find((x) => x && x["@type"] === "CollectionPage");
  const bc = lds.find((x) => x && x["@type"] === "BreadcrumbList");
  const cards = (html.match(/class="job-card"/g) || []).length;
  jobCategoryCardsTotal += cards;
  let ok = true;
  if (!coll || !coll.mainEntity || coll.mainEntity["@type"] !== "ItemList") { errors.push(`Missing CollectionPage/ItemList JSON-LD on ${loc}`); ok = false; }
  else if (coll.mainEntity.numberOfItems !== cards) { errors.push(`ItemList count ${coll.mainEntity.numberOfItems} != ${cards} job cards on ${loc}`); ok = false; }
  if (!bc || bc.itemListElement.length !== 3 || bc.itemListElement[1].item !== `${BASE}/jobs/` || bc.itemListElement[2].name !== jobCatNames[i]) { errors.push(`BreadcrumbList invalid on ${loc}`); ok = false; }
  if (cards < 20) { errors.push(`Only ${cards} job cards on ${loc} (expected 20-30 active listings)`); ok = false; }
  for (const other of jobCatSlugs) if (!html.includes(`href="/jobs/${other}/"`)) { errors.push(`Category page ${loc} does not link to /jobs/${other}/`); ok = false; }
  if (!/t\.me\/pulsebriefdaily/.test(html) || !/whatsapp\.com\/channel/.test(html)) { errors.push(`Channel alert links missing on ${loc}`); ok = false; }
  if (!/buttondown/.test(html)) { errors.push(`Newsletter box missing on ${loc}`); ok = false; }
  if (ok) jobCategoryPagesOk++;
}
let jobBreadcrumb4Ok = 0;
let jobPostingPages = 0;
let jobPostingMissingValidThrough = 0;
const jobPostingFieldIssues = [];
for (const j of jobs) {
  const fp = join(ROOT, "jobs", j.slug, "index.html");
  if (!existsSync(fp)) continue;
  const html = readFileSync(fp, "utf8");
  const cs = catSlugOf(j.jobCategory || j.category);
  const lds = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } });
  const bc = lds.find((x) => x && x["@type"] === "BreadcrumbList");
  const nav = (html.match(/<nav class="breadcrumbs"[\s\S]*?<\/nav>/) || [""])[0];
  if (bc && bc.itemListElement.length === 4 && bc.itemListElement[2].item === `${BASE}/jobs/${cs}/` && nav.includes(`href="/jobs/${cs}/"`)) jobBreadcrumb4Ok++;
  else errors.push(`Job page /jobs/${j.slug}/ lacks 4-level breadcrumb to /jobs/${cs}/`);
  const jp = lds.find((x) => x && x["@type"] === "JobPosting");
  if (!jp) continue;
  jobPostingPages++;
  const req = ["@context", "@type", "title", "description", "datePosted", "employmentType", "hiringOrganization"];
  for (const k of req) {
    const val = jp[k];
    if (val === undefined || val === null || val === "" || (k === "hiringOrganization" && !val.name)) jobPostingFieldIssues.push(`${j.slug}:${k}`);
  }
  if (!(jp.jobLocation && jp.jobLocation.address) && !(jp.jobLocationType && jp.applicantLocationRequirements)) jobPostingFieldIssues.push(`${j.slug}:jobLocation`);
  if (jp.datePosted && Number.isNaN(new Date(jp.datePosted).getTime())) jobPostingFieldIssues.push(`${j.slug}:datePosted-invalid`);
  if (jp.validThrough === undefined || jp.validThrough === "") {
    jobPostingMissingValidThrough++;
    if (j.validThroughIso || j.lastDateIso) jobPostingFieldIssues.push(`${j.slug}:validThrough`);
  } else if (Number.isNaN(new Date(jp.validThrough).getTime())) jobPostingFieldIssues.push(`${j.slug}:validThrough-invalid`);
}
if (jobPostingFieldIssues.length) errors.push(`JobPosting field issues: ${jobPostingFieldIssues.slice(0, 10).join(", ")}`);
let indexNowKeyOk = false;
{
  const k = String(site.indexNowKey || "").trim();
  const kf = join(ROOT, k + ".txt");
  indexNowKeyOk = /^[a-f0-9]{8,128}$/i.test(k) && existsSync(kf) && readFileSync(kf, "utf8").trim() === k;
  if (!indexNowKeyOk) errors.push("IndexNow key file missing or does not contain exactly the key from data/site.json");
}
const jobsIndexHtml = readFileSync(join(ROOT, "jobs/index.html"), "utf8");
const homeFooterHtml = readFileSync(join(ROOT, "index.html"), "utf8");
for (const cs of jobCatSlugs) {
  if (!jobsIndexHtml.includes(`href="/jobs/${cs}/"`)) errors.push(`/jobs/ does not link to /jobs/${cs}/`);
  if (!homeFooterHtml.includes(`href="/jobs/${cs}/"`)) errors.push(`Homepage footer does not link to /jobs/${cs}/`);
}

let personalNameHits = 0;
const personalNameFiles = [];
function walkFiles(dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === ".git" || ent.name === "node_modules") continue;
    const full = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}
for (const f of walkFiles(ROOT)) {
  if (!/\.(html|xml|json|mjs|js|md|txt|css)$/i.test(f)) continue;
  const txt = readFileSync(f, "utf8");
  const hits = (txt.match(new RegExp("vi" + "cky\\s+tha" + "pa|\\btha" + "pa\\b", "gi")) || []).length;
  if (hits > 0) {
    personalNameHits += hits;
    personalNameFiles.push(f.replace(ROOT + "/", "") + ` (${hits})`);
  }
}
if (personalNameHits > 0) errors.push(`Found ${personalNameHits} personal-name mention(s) (owner personal name) in: ${personalNameFiles.slice(0, 10).join(", ")}`);

// 3c. Technical SEO & Content Quality Regression Guards
for (const reqSeoFile of ["404.html", "authors/vicky/index.html", "jobs/jobs-index.json"]) {
  if (!existsSync(join(ROOT, reqSeoFile))) errors.push(`Missing required SEO file: ${reqSeoFile}`);
}
// Check for duplicate active jobs by (company + advtNo + normalized title)
const seenJobKeys = new Map();
for (const j of jobs) {
  const key = [String(j.company || "").toLowerCase().trim(), String(j.advtNo || "").toLowerCase().trim(), String(j.title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()].join("|");
  if (j.advtNo && seenJobKeys.has(key)) errors.push(`Duplicate job detected: ${j.slug} matches ${seenJobKeys.get(key)}`);
  seenJobKeys.set(key, j.slug);
  if (/^Google News\s+/i.test(String(j.summary || ""))) errors.push(`Google News prefix in summary: ${j.slug}`);
  if (j.type === "CONTRACT") errors.push(`Invalid JobPosting employmentType CONTRACT on ${j.slug}`);
}
// Check for broken article images/dates
for (const a of articles.filter((x) => x.category === "ai")) {
  if (!a.image || !existsSync(join(ROOT, a.image))) errors.push(`Missing article image for ${a.slug}: ${a.image}`);
  if (!a.publishedIso) errors.push(`Missing publishedIso for ${a.slug}`);
}
// Check RSS feed has no sports/entertainment
const rssXmlText = readFileSync(join(ROOT, "rss.xml"), "utf8");
if (/<category>(Sports|Entertainment)<\/category>/i.test(rssXmlText)) {
  errors.push("rss.xml contains legacy Sports/Entertainment items");
}
// Check sitemap has no redirected URLs and consistent YYYY-MM-DD lastmod
const redirectsList = existsSync(join(ROOT, "data/redirects.json")) ? JSON.parse(readFileSync(join(ROOT, "data/redirects.json"), "utf8")) : [];
for (const rd of redirectsList) {
  if (sitemapLocs.includes(BASE + rd.from)) errors.push(`Redirected URL still in sitemap.xml: ${rd.from}`);
}
const lastmods = [...sitemapXml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]);
const badLastmods = lastmods.filter((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d));
if (badLastmods.length) errors.push(`Inconsistent sitemap lastmod format (${badLastmods.length} non-YYYY-MM-DD entries)`);

// Site-wide grammar/excerpt guards: standalone "1 vacancies" (not 11/21/101), "vacancies) vacancies",
// and "Google News" excerpt prefixes, across every generated HTML/XML/JSON output and data file.
const grammarHits = [];
const googleNewsHits = [];
for (const f of walkFiles(ROOT)) {
  const rel = f.replace(ROOT + "/", "");
  if (/^(scripts|templates)\//.test(rel) || /\.md$/i.test(rel)) continue;
  if (!/\.(html|xml|json|txt)$/i.test(rel)) continue;
  const txt = readFileSync(f, "utf8");
  if (/(^|[^\d,.])1\s+vacancies\b/i.test(txt)) grammarHits.push(rel + " [1 vacancies]");
  if (/vacancies\)\s*vacancies/i.test(txt)) grammarHits.push(rel + " [vacancies) vacancies]");
  const gn = [
    /(?:class="(?:article-lead|job-summary|card-summary|hero-summary)"[^>]*>\s*)Google News\s/i,
    /<meta[^>]+(?:name="description"|property="og:description"|name="twitter:description")[^>]+content="Google News\s/i,
    /"(?:description|summary)"\s*:\s*"(?:<p>)?Google News\s/i,
    /<description>(?:<!\[CDATA\[)?\s*Google News\s/i
  ];
  if (gn.some((re) => re.test(txt))) googleNewsHits.push(rel);
}
for (const [file, arr] of [["data/jobs.json", jobs], ["data/articles.json", articles]]) {
  for (const rec of arr) if (/^\s*Google News\s/i.test(String(rec.summary || ""))) googleNewsHits.push(file + ":" + rec.slug);
}
if (grammarHits.length) errors.push(`Grammar regression in ${grammarHits.length} file(s): ${grammarHits.slice(0, 25).join(", ")}`);
if (googleNewsHits.length) errors.push(`"Google News" excerpt prefix in ${googleNewsHits.length} place(s): ${googleNewsHits.slice(0, 25).join(", ")}`);

// Byline wording guards
let badJobByline = 0, badArticleByline = 0, jobPagesChecked = 0, articlePagesChecked = 0;
for (const f of walkFiles(join(ROOT, "jobs"))) {
  if (!f.endsWith("index.html")) continue;
  const txt = readFileSync(f, "utf8");
  if (!txt.includes("job-dates-bar")) continue;
  jobPagesChecked++;
  if (txt.includes("Verified by:") || !/Verified by <a href="\/authors\/vicky\/"[^>]*>Vicky, Founder &amp; Editor<\/a>/.test(txt)) badJobByline++;
}
for (const f of walkFiles(join(ROOT, "articles"))) {
  if (!f.endsWith("index.html")) continue;
  const txt = readFileSync(f, "utf8");
  if (!txt.includes("article-meta")) continue;
  articlePagesChecked++;
  if (!/By <a href="\/authors\/vicky\/"[^>]*>Vicky, Founder &amp; Editor<\/a>/.test(txt)) badArticleByline++;
}
if (badJobByline) errors.push(`${badJobByline}/${jobPagesChecked} job pages lack exact byline "Verified by Vicky, Founder & Editor"`);
if (badArticleByline) errors.push(`${badArticleByline}/${articlePagesChecked} article pages lack exact byline "By Vicky, Founder & Editor"`);

// Job SEO title/description quality guards (all active job pages)
{
  const seoIssues = [];
  const seenT = new Map();
  const decode = (x) => String(x || "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  for (const j of jobs) {
    const file = join(ROOT, "jobs", j.slug, "index.html");
    if (!existsSync(file)) continue;
    const html = readFileSync(file, "utf8");
    const t = decode((html.match(/<title>(.*?)<\/title>/s) || [])[1]);
    const d = decode((html.match(/<meta name="description" content="(.*?)"/) || [])[1]);
    const isPrivate = j.sector === "private";
    if (!/\| PulseBrief Daily$/.test(t)) seoIssues.push(`${j.slug}: title missing brand suffix`);
    if (!isPrivate && !/\b(Recruitment|Apprenticeship|Engagement)\b/.test(t)) seoIssues.push(`${j.slug}: govt title lacks Recruitment structure`);
    if (!isPrivate && /\b\d{1,2}\s+[A-Z][a-z]{2}\s+\d{4}\b/.test(String(j.lastDate || "")) && !/Last Date \d{1,2} [A-Z][a-z]{2}\b/.test(t)) seoIssues.push(`${j.slug}: title missing Last Date`);
    if (/\b1 Posts\b/.test(t) || /\bAdvt\b|Vacancy Notice|Notification No/i.test(t)) seoIssues.push(`${j.slug}: title has plural error or advertisement number`);
    if (/\(\s*\d[\d,]*\s*\(/.test(d) || /\.\./.test(d) || /\)\s*vacancies\)/i.test(d)) seoIssues.push(`${j.slug}: description has nested vacancy parentheses or double punctuation`);
    if (!/\.$/.test(d.trim())) seoIssues.push(`${j.slug}: description is not a complete sentence`);
    if (/\b(in|of|and|or|with|for|the|a|an|across|including|registered)\.$/i.test(d.trim())) seoIssues.push(`${j.slug}: description ends with a dangling word`);
    if (/Eligibility:\s*(Eligible|Second-class|Students registered)\b/i.test(d)) seoIssues.push(`${j.slug}: description has a fragmented eligibility`);
    if (/Location:\s*All India\b/i.test(d) && j.state && !/all india/i.test(j.state)) seoIssues.push(`${j.slug}: description says All India but state is ${j.state}`);
    if (!isPrivate) {
      const sq = String(j.shortQualification || "").trim();
      const rawQ = String(j.qualification || "").trim();
      const unknown = !rawQ || /^(other|as per official notification|required:)/i.test(rawQ) || /to be confirmed/i.test(rawQ);
      if (sq && !d.includes("The eligibility requirement is " + sq.replace(/[.;]+$/, ""))) seoIssues.push(j.slug + ": description omits the short qualification");
      if (!sq && !unknown && !/The eligibility requirement is /.test(d)) seoIssues.push(j.slug + ": description omits qualification although it is known");
      if (!sq && unknown && /eligibility requirement/i.test(d)) seoIssues.push(j.slug + ": description states a qualification that is not known");
      if (/\bRecruitment 20\d\d/.test(d)) seoIssues.push(j.slug + ": description repeats the full recruitment title");
      if (/The job is in (Across|Anywhere|Any)\b/.test(d)) seoIssues.push(j.slug + ": description has an awkward location phrase");
      if (/listed as All India/.test(d) && /^(iit-kharagpur-assistant-security|kudumbashree-buds)/.test(j.slug)) seoIssues.push(j.slug + ": institution-specific job still says All India");
    }
    if (seenT.has(t)) seoIssues.push(`${j.slug}: duplicate title with ${seenT.get(t)}`);
    seenT.set(t, j.slug);
  }
  if (seoIssues.length) errors.push(`Job SEO title/description issues (${seoIssues.length}): ${seoIssues.slice(0, 20).join("; ")}`);
}

// 4. AFTER metrics
const homeHtml = readFileSync(join(ROOT, "index.html"), "utf8");
const homeImgs = (homeHtml.match(/<img\b/g) || []).length;
const homePictures = (homeHtml.match(/<picture>/g) || []).length;
const homeHtmlBytes = Buffer.byteLength(homeHtml);
const rawCssBytes = statSync(join(ROOT, "assets/styles.css")).size;
const minCssBytes = statSync(join(ROOT, "assets/styles.min.css")).size;

const summary = {
  passed: errors.length === 0,
  errorsCount: errors.length,
  errors: errors.slice(0, 15),
  metrics: {
    sitemapUrls: sitemapLocs.length,
    uniqueTitles: titles.size,
    uniqueDescriptions: descs.size,
    totalJsonLdBlocks,
    truncatedNewsHeadlines,
    newsSitemapTotal: newsDates.length,
    newsOver48h: newsOver48h.length,
    totalInternalIndexHtmlLinks,
    totalBrokenInternalLinks,
    homeImgs,
    homePictures,
    homeHtmlBytes,
    rawCssBytes,
    minCssBytes,
    liteYoutubeButtons,
    rawYoutubeIframes,
    externalArticleBodyLinks,
    freeJobAlertHits,
    verifiedSourceBoxHits,
    seoOptimizedHits,
    manualAdSlotHits,
    personalNameHits,
    jobCategoryPagesOk,
    jobCategoryCardsTotal,
    jobBreadcrumb4Ok,
    jobPostingPages,
    jobPostingMissingValidThrough,
    indexNowKeyOk,
  }
};

console.log(JSON.stringify(summary, null, 2));
if (errors.length > 0) process.exit(1);
