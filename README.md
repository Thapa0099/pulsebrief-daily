# PulseBrief Daily

Fast, SEO-optimized static news, newsletter, and verified job-alerts website covering **AI & Tech**, **Sports**, **Entertainment**, and **India & Remote Job Alerts**.

- **Live Site:** https://thapa0099.github.io/pulsebrief-daily/
- **Build Engine:** Zero-dependency Node.js static generator (`scripts/build.mjs`)

## Project Structure

```
data/
  site.json        # Site metadata, base URL, AdSense ID, newsletter endpoint
  articles.json    # Daily AI, Sports, and Entertainment articles
  jobs.json        # Verified active job alerts with official apply URLs
assets/
  styles.css       # Fast, responsive editorial stylesheet (no blocking external fonts)
  images/          # Optimized 16:9 editorial illustrations
scripts/
  build.mjs        # Generates all HTML pages, JSON-LD, sitemap.xml, robots.txt, rss.xml
```

## Local Build

```bash
node scripts/build.mjs
```

## SEO & Monetization Setup

1. **Google Search Console:** Submit `https://thapa0099.github.io/pulsebrief-daily/sitemap.xml`.
2. **Custom Domain:** Add a `CNAME` file at the repo root with your domain (e.g. `pulsebriefdaily.com`), update `baseUrl` in `data/site.json`, re-run `node scripts/build.mjs`, and point your DNS records to GitHub Pages.
3. **Google AdSense:** Add your `ca-pub-...` publisher ID to `adsensePublisherId` in `data/site.json` and rebuild.
4. **Newsletter Capture:** Point `newsletterAction` in `data/site.json` to a Formspree, Buttondown, or Beehiiv form endpoint and rebuild.
