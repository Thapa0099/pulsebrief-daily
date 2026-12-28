# PulseBrief Daily — Publishing & Technical SEO Checklist

Use this checklist before every daily update to keep PulseBrief Daily compliant with technical SEO, Google Jobs, E-E-A-T, and reader quality standards.

## 1. Duplicate Check (Before Adding Any Job)
Check `data/jobs.json` using the composite key:
- **Organisation + Advertisement Number + Post Name**
- Never create a second slug for the same official notification. If a recruitment extends its last date or adds a corrigendum, **update the existing canonical record** and update `verifiedAt` / `verifiedLabel` instead of creating a duplicate page.
- If two pages were accidentally created for the same notice, merge all unique official details into the stronger canonical URL, remove the duplicate from `data/jobs.json`, and add an entry to `data/redirects.json`.
- Only use distinct slugs (such as division/refinery unit variants) when the notifications have genuinely different official PDFs/offices, and always include the unit/division name in `title`.

## 2. Required Fields for Every Job (`data/jobs.json`)
- `slug`: concise, descriptive, lowercase hyphenated (never truncated)
- `title`: clean recruitment title (no salary, no "Last Date Extended", no "1 Posts" — use singular "1 Post")
- `company`: official recruiting organisation name
- `sector`: `"govt"` for Government/PSU/Bank/Railway/Defence/Teaching/State/Central jobs, or `"private"` for Private AI & IT jobs (never mix private roles into Government categories)
- `jobCategory` & `category`: one of the 8 standard categories (`All India Govt Jobs`, `State Govt Jobs`, `Bank Jobs`, `Teaching Jobs`, `Engineering Jobs`, `Railway Jobs`, `Police/Defence Jobs`, `IT Jobs`)
- `advtNo`: official advertisement/notification number (if officially issued)
- `postedDate`: `YYYY-MM-DD` real first-published date
- `verifiedAt`: ISO-8601 IST timestamp (`YYYY-MM-DDTHH:MM:SS+05:30`) of real verification
- `verifiedLabel`: `Verified on DD MMM YYYY (IST)`
- `lastDate` & `lastDateIso`: real closing date from official notification (or `"Rolling (Apply Early)"` for rolling private roles)
- `type`: Google-valid `employmentType` ONLY (`FULL_TIME`, `PART_TIME`, `CONTRACTOR`, `TEMPORARY`, `INTERN`, `VOLUNTEER`, `PER_DIEM`, `OTHER` — never `CONTRACT`)
- `applyMode`: `"Online"`, `"Offline"`, or `"Walk-in"` (`directApply: true` is emitted ONLY for online applications)
- `summary`: original plain-language summary (NEVER start with `"Google News "`)
- `applicationFee`: include ONLY if fee data is officially stated (omit field if unavailable so no empty "Application Fee" heading is rendered)
- `officialLinks`: verified HTTP 200 official notification PDF + official application portal (NEVER mention FreeJobAlert)
- Never invent vacancies, salary, dates, fees, eligibility, or links. For private roles where details are not published, leave blank so the template displays `"Not disclosed in official listing"`.

## 3. Required Fields for Every Article (`data/articles.json`)
- `slug`, `title`, `category` (`"ai"`), `categoryLabel` (`"AI & Tech"`)
- `date` (`DD MMM YYYY`), `publishedIso` (`YYYY-MM-DDTHH:MM:SS+05:30`), `readTime`
- `image`: real credited photo saved in `assets/images/<slug>.jpg` (NO AI-generated images), plus `imageAlt` and `imageCredit`
- `summary`, `keyTakeaways`, `body`, `tags`, `sourceName`, `sourceUrl`
- `verifiedAt`, `verifiedLabel`

## 4. Expired-Job Handling (Consistent Policy)
When a job's closing date passes:
1. Move its summary record from `data/jobs.json` to `data/expired-jobs.json`.
2. Run `node scripts/build.mjs`: the builder automatically keeps the URL live as a closed archive with an **"Applications Closed"** banner, removes `JobPosting` schema, adds `noindex, follow`, and removes it from `sitemap.xml`, `rss.xml`, and active job listings.

## 5. Recruitment Lifecycle Process (Major Exams)
For major multi-stage recruitments (UPSC, SSC, RRB, IBPS, SBI, State PSC):
1. **Notification → Apply Online**: Publish the canonical recruitment page with official PDF and apply link.
2. **Admit Card → Exam Date → Answer Key → Result**: Update the same canonical recruitment page with a dated status update, updated `verifiedAt`, and official links — OR if a separate major update article is published, link bidirectionally between the recruitment page and the update article.

## 6. Author, Trust & Standing Rules
- Author / Verifier: **Vicky, Founder & Editor** (`/authors/vicky/`). Never include the founder's surname anywhere on the site.
- Public contact email: **`contact@pulsebriefdaily.com`**, set once in `data/site.json` (`contactEmail` and `editor.email`). Every page, mailto link, and structured-data block takes it from there, so do not hardcode any other address. Never publish the founder's personal Gmail or any older Gmail contact address. Leave official recruitment contact emails in job listings unchanged.
- Never mention FreeJobAlert anywhere.
- Never mention exact daily posting hours (say "updated every day").
- Keep no count numbers in job category filter pills.
- Keep 20–30+ active verified jobs per category where possible without inventing openings.

## 7. Build & Pre-Push Verification
```bash
python3 scripts/optimize-images.py
node scripts/build.mjs
node scripts/validate.mjs
```
Do not push unless `node scripts/validate.mjs` exits with `0` (`"passed": true`).

## Job meta description: short qualification (`shortQualification`)

- Every government job should carry a `shortQualification` field in `data/jobs.json` (see `templates/job-template.json`).
- Write it as a short phrase that reads naturally after "The eligibility requirement is ", for example "a postgraduate degree and 8 years of supervisory experience" or "12th pass or graduation".
- Use only what the official notification or the verified `qualification` text says. Shorten by dropping marks, age limits and minor conditions, but never add or change eligibility. For multi-post lists, add "depending on the post" or "by post" where the qualifications differ by post.
- If the qualification is genuinely unknown ("Other", "As per official notification", "To be confirmed"), leave `shortQualification` out. The description will then omit eligibility instead of guessing.
- If `shortQualification` is missing but `qualification` is known, the build creates a short fallback automatically (it expands 10TH/12TH, joins comma lists with "or", and removes age limits). Review that fallback before publishing.
- The generated description keeps the post name, total vacancies, qualification, location and last date, and does not repeat "Recruitment <year>".
- For location, record the specific city or state when the notification gives one. Do not leave "All India" for a job at a specific institution or in a specific state.
- Run `node scripts/build.mjs && node scripts/validate.mjs`. The validator fails if a known qualification is missing from a government job description.
