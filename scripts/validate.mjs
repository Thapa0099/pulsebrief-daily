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
  const hits = (txt.match(new RegExp("vi" + "cky\\s+tha" + "pa|\\bvi" + "cky\\b", "gi")) || []).length;
  if (hits > 0) {
    personalNameHits += hits;
    personalNameFiles.push(f.replace(ROOT + "/", "") + ` (${hits})`);
  }
}
if (personalNameHits > 0) errors.push(`Found ${personalNameHits} personal-name mention(s) (owner personal name) in: ${personalNameFiles.slice(0, 10).join(", ")}`);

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
  }
};

console.log(JSON.stringify(summary, null, 2));
if (errors.length > 0) process.exit(1);
