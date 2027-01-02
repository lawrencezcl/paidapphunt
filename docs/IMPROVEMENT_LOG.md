# PaidAppHunt Improvement Log

Rolling log for the 6-hour iterative improvement cycle (`paidapphunt-6h-improver`).
Each run ships 1–2 small, verified improvements, logs exact checks, and queues the next item.

---

## 2026-12-30 (Test Run / Baseline Pass)
- **Live health probe (`https://paidapphunt.com/`, synced to `f77bec7`)**:
  - `/` `200`, `/rankings/` `200`, `/daily/` `200`, `/ppp/` `200`, `/paywall/` `200`
  - `/rss/price-drops.xml` `200`, `/api/badge/904237743.svg` `200`, `/api/card/904237743.svg` `200`
  - `/sitemap.xml` `200` (`193,093 B`), `/llms-full.txt` `200` (`16,964 B` <= `102,400 B`)
  - `/market/us/` -> `301 /rankings/us/`
  - `Content-Security-Policy-Report-Only` header active.
- **Fixed (2 items)**:
  1. `src/lib/analytics.ts`: Fixed `displayValue` fallback under `lens === 'price'` so `grossing:` charts display `IAP` and `free:` charts display `Free` (eliminating `JP · $0` on the 3D globe floating pin).
  2. `src/components/TopBar.tsx`: Moved the date/country pill to `2xl:inline-flex` and tightened nav link padding (`PPP`, `px-1.5 xl:px-2`) so `分析` / `Analytics` never clips at `1280px–1440px`.
- **Verification**: Logged below after `npm run lint && npm test && npm run build`.
- **Next queued items**:
  1. Confirm zero `Content-Security-Policy-Report-Only` violations in live browser (including `/cdn-cgi/rum` if Cloudflare Web Analytics is enabled) before promoting to enforcing `Content-Security-Policy`.
  2. Audit `/paywall/` icon loading (`is1-ssl.mzstatic.com` lazy-loading / `decoding="async"` / `loading="lazy"`) so icons render reliably.
  3. Check `/analytics/` zero-result search queries (if accessible) and expand Thin-Content-passing `/alternatives/*` or `/pricing-model/*` pages using real chart data only.
  4. Audit `llms-full.txt` byte budget and `sitemap.xml` hygiene as daily teardowns grow.

---

## 2026-12-30 14:41 UTC / 22:41 CST (Cycle 2, synced to `daf45d5`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`7,354 B`), `/rankings/` `200` (`45,459 B`), `/daily/` `200` (`28,295 B`), `/ppp/` `200` (`196,473 B`), `/paywall/` `200` (`170,244 B`)
  - `/rss/price-drops.xml` `200` (`2,937 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`193,264 B`), `/llms-full.txt` `200` (`16,970 B` <= `102,400 B`)
  - `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`
  - `Content-Security-Policy-Report-Only` active (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security: max-age=31536000; includeSubDomains`). Note: `daf45d5` migrated inline GA4 (`G-5ZTYX8KBWH`) to GTM (`GTM-5WTTQ959`) across `index.html`, `build-static.mjs`, and `build-growth.mjs`.
- **Fixed (2 items)**:
  1. `scripts/build-static.mjs`: Replaced all remaining internal `/market/<cc>/` links (which hit 301 redirects to `/rankings/<cc>/` after `dist/market` removal) across `dist/index.html` fallback, `/app/<id>/`, `/category/<slug>/`, `/rankings/<cc>/` (self-redirect link), `/404.html`, `/analytics/` click target builder, and `llms.txt` with canonical `/rankings/` routes while preserving external `301` redirects in `public/_redirects`.
  2. `scripts/build-growth.mjs`: Hardened `/paywall/` and growth-page `mzstatic` icon loading — added `prev-charts.json` metadata fallback for apps temporarily outside today's Top 500 (restoring `sun-seeker`'s icon), added `width`/`height`, `decoding="async"`, `referrerpolicy="no-referrer"`, `object-fit: cover`, and CSP-safe capturing `error` fallback to deterministic colored-initials `.icon-fallback` badges (covering missing-icon apps like `knots-3d`).
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `43/43` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`build-rankings`: 40 markets, 286,360 rows; `build-tags`: 11,409 apps, 81 tags; `build-static`: 1,050 URLs; `build-growth`: `diff={trueNew:1550, drops:4, rises:27, movers:40}`, `vs={total:13, indexable:9, noindex:4}`, `paywall=1 (175 items)`, `llms-full.txt=16970 bytes`, `sitemap totalUrls=1101`).
  - Post-build hygiene: `0` `/market/` links in checked `dist/` HTML & `llms.txt`; `sitemap.xml` `1101` unique `<loc>` (`0` `/tag/genre-`); `GTM-5WTTQ959` verified in static templates; `dist/paywall/index.html` `175` items (`0` missing `initials`/`bg`, capturing `error` handler present).
- **Next queued items**:
  1. Audit `Content-Security-Policy-Report-Only` against live GTM (`GTM-5WTTQ959` loads `googletagmanager.com`, `google-analytics.com`, `stats.g.doubleclick.net`, etc.) and Cloudflare Web Analytics (`/cdn-cgi/rum`) in browser before promoting to enforcing `Content-Security-Policy` in `public/_headers`.
  2. Review `/analytics/` search telemetry once organic queries accumulate and expand Thin-Content-passing `/alternatives/*` or `/pricing-model/*` pages using real snapshot data only.
  3. Audit `llms-full.txt` byte budget and `sitemap.xml` hygiene as daily teardowns grow.

---

## 2026-12-30 20:40 UTC / 2026-12-31 04:40 CST (Cycle 3, synced to `1ff28f4`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`7,376 B`), `/rankings/` `200` (`45,459 B`), `/daily/` `200` (`28,295 B`), `/ppp/` `200` (`196,765 B`), `/paywall/` `200` (`178,936 B`)
  - `/rss/price-drops.xml` `200` (`2,937 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`193,264 B`), `/llms-full.txt` `200` (`16,970 B` <= `102,400 B`)
  - `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`; `/market/us/` -> `301 /rankings/us/`
  - `Content-Security-Policy-Report-Only` active; live HTML confirms `GTM-5WTTQ959` and no Cloudflare Web Analytics (`cloudflareinsights`/`/cdn-cgi/rum`) snippet injected.
  - Note: Built-in webview browser was unavailable in this headless session (`conversation is not open in any Hub window`), so live browser CSP-Report-Only console verification remains pending before promoting to enforcing `Content-Security-Policy`.
- **Fixed (2 items)**:
  1. `scripts/build-static.mjs`: Eliminated all `663` broken internal links across `dist/` (`501` in `/category/*`, `135` in `/teardown/*`, `13` in `/rankings/*` `#1` summary/JSON-LD, `14` `/tag/genre-*` links on `/tag/index.html`) by gating `/app/<id>/` hrefs and ItemList URLs on `topAppSet.has(id)` (falling back to the verified App Store URL or `/paywall/` CTA) and excluding deleted `genre-*` aliases from `/tag/` hub listings.
  2. `scripts/build-growth.mjs`: Expanded Thin-Content-passing growth pages using 100% real snapshot data — added 3 `/pricing-model/one-time-vs-subscription/<cat>/` hubs (`finance`, `music`, `education`) and 2 `/alternatives/<brand>/` matrices (`/alternatives/camscanner/` in Business 6000 and `/alternatives/logic-pro/` in Music 6011), all 5 passing the 3-rule Thin-Content Gate.
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `43/43` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`vs={total:18, indexable:14, noindex:4}`, `sitemapAdded=56`, `totalUrls=1106`, `llms-full.txt=16970 bytes`).
  - Full `dist/` HTML link audit: `1,114` HTML files scanned -> `0` `/market/` links, `0` broken internal `href`s (down from `663`); `dist/sitemap.xml` `1,106` unique `<loc>` (`0` `/market/`, `0` `/tag/genre-`).
- **Next queued items**:
  1. Verify zero `Content-Security-Policy-Report-Only` console violations in an interactive Hub browser session (checking `GTM-5WTTQ959` tags & `/paywall/` icons) before updating/promoting `Content-Security-Policy` in `public/_headers`.
  2. Inspect `/api/analytics/overview` search telemetry as organic traffic grows, and verify whether `build-daily-report.mjs` / `daily-sync` should also commit `content/daily/<date>.md` or keep CI-only generation.
  3. Audit `llms-full.txt` byte budget and `dist/` asset bundle splitting (`index.js` ~585 kB Vite chunk warning) if needed.

---

## 2026-12-31 02:39 UTC / 2026-12-31 10:39 CST (Cycle 4, synced to `74f1224`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`7,376 B`), `/rankings/` `200` (`45,459 B`), `/daily/` `200` (`28,295 B`), `/ppp/` `200` (`196,765 B`), `/paywall/` `200` (`178,936 B`)
  - `/alternatives/camscanner/` `200` (`23,084 B`), `/pricing-model/one-time-vs-subscription/finance/` `200` (`22,271 B`)
  - `/rss/price-drops.xml` `200` (`2,937 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`194,232 B`), `/llms-full.txt` `200` (`16,970 B` <= `102,400 B`)
  - `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`; `Content-Security-Policy-Report-Only` active on `/` and `/paywall/`.
- **Fixed (2 items)**:
  1. `.github/workflows/daily-sync.yml`: Replaced the remaining `.icu` email regression (`git config user.email "bot@paidapphunt.icu"`) with `bot@paidapphunt.com`.
  2. `src/App.tsx`: Added `React.lazy` + `Suspense` route-level code splitting for secondary views (`DirectoryView`, `TeardownsView`, `SearchView`, `SavedView`, `SubmitPage`), cutting the initial `index` JS bundle from `585.55 kB` (`184.77 kB` gzip) to `455.00 kB` (`148.84 kB` gzip) and eliminating Vite's `> 500 kB` chunk warning.
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `43/43` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`vite build` zero chunk-size warnings; `vs={total:18, indexable:14, noindex:4}`, `sitemap totalUrls=1106`, `llms-full.txt=16970 bytes`).
  - Hygiene: `0` `paidapphunt.icu` occurrences across `.github/`, `scripts/`, `src/`, `public/`, `functions/`, `index.html`, `docs/`; `dist/sitemap.xml` `1,106` unique `<loc>` (`0` `/market/`, `0` `/tag/genre-`).
- **Next queued items**:
  1. Verify zero `Content-Security-Policy-Report-Only` console violations in an interactive Hub browser session (checking `GTM-5WTTQ959` tags & `/paywall/` icons) before updating/promoting `Content-Security-Policy` in `public/_headers`.
  2. Inspect `/api/analytics/overview` search telemetry as organic traffic grows, and wrap angle-bracket placeholders in `scripts/build-daily-report.mjs` (`<国家代码>` / `<分类 slug>`) in backticks so `fulltext-index.json` plain-text extraction never strips them.
  3. Monitor daily sync (`02:00 UTC`) and `llms-full.txt` byte budget (<= `102,400 B`).

---

## 2026-12-31 08:39 UTC / 2026-12-31 16:39 CST (Cycle 5, synced to `22c2477`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`7,300 B`), `/rankings/` `200` (`45,459 B`), `/daily/` `200` (`28,295 B`), `/ppp/` `200` (`196,765 B`), `/paywall/` `200` (`189,922 B`)
  - `/rss/price-drops.xml` `200` (`2,937 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`196,946 B`), `/llms-full.txt` `200` (`16,970 B` <= `102,400 B`)
  - `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`; `Content-Security-Policy-Report-Only` active.
  - Note: Pulled `22c2477` (+15 new teardowns, bringing total teardowns to `190`, `paywall=190`, `sitemap=1,121` URLs); verified `0` broken internal links across all `1,129` `dist/**/*.html` files and `0` `.icu` hits.
- **Fixed (2 items)**:
  1. `scripts/build-daily-report.mjs` & `scripts/build-tags.mjs`: Wrapped `/rankings/<国家代码>/`, `/rankings/<国家代码>/<分类 slug>/`, and `/search` in backticks for future daily reports, and narrowed `cleanInlineMarkdown` HTML-tag stripping to ASCII tag names (`<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[^>]*)?>`) so non-ASCII angle-bracket placeholders across all 6 existing daily reports remain intact in `public/data/fulltext-index.json` (eliminating `/rankings/ /` artifacts).
  2. `src/components/SearchView.tsx`: Upgraded the zero-result empty state with a one-click `resetFilters` button, quick-pick topic/market chips (`买断制`/`Paid Upfront`, `笔记手账`/`Notes`, `离线隐私`/`Offline`, `日本榜`/`Japan`), and direct links to `/paywall/`, `/ppp/`, and `/rankings/`.
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `43/43` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`teardowns=190`, `fulltext=196 docs`, `vite` entry `455.00 kB`, `vs={total:18, indexable:14, noindex:4}`, `paywall=190`, `llms-full.txt=16970 B`, `llms.txt=78264 B`, `sitemap totalUrls=1121`).
  - Verified `public/data/fulltext-index.json` (`daily-2026-12-30` tail) retains `/rankings/<国家代码>/` and `/rankings/<国家代码>/<分类 slug>/` cleanly; `dist/sitemap.xml` `1,121` unique `<loc>` (`0` `/market/`, `0` `/tag/genre-`).
- **Next queued items**:
  1. Verify zero `Content-Security-Policy-Report-Only` console violations in an interactive Hub browser session (checking `GTM-5WTTQ959` tags & `/paywall/` icons) before updating/promoting `Content-Security-Policy` in `public/_headers`.
  2. Cap or summarize the teardown list in `dist/llms.txt` (`78,264 B` at 190 teardowns, approaching `100 KB` as 15 teardowns/day are added) while pointing crawlers to `/teardown/` and `/llms-full.txt`.
  3. Inspect `/api/analytics/overview` search telemetry as organic queries accumulate and monitor `02:00 UTC` daily sync.

---

## 2026-12-31 14:39 UTC / 2026-12-31 22:39 CST (Cycle 6, synced to `a8dcc5e`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`7,300 B`), `/rankings/` `200` (`45,459 B`), `/daily/` `200` (`28,295 B`), `/ppp/` `200` (`196,765 B`), `/paywall/` `200` (`189,922 B`)
  - `/rss/price-drops.xml` `200` (`2,937 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`196,946 B`), `/llms-full.txt` `200` (`16,970 B` <= `102,400 B`)
  - `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`; `Content-Security-Policy-Report-Only` active.
  - Note: Pulled `a8dcc5e` (`2026-12-31` daily sync: `40` markets, `668/668` feeds OK, `11,411` unique apps, `paidAllStats` 40/40 >= 500 rows; `diff-summary` `priceDrops=11`, `priceRises=25`, `movers=40`; `1,130` HTML files with `0` broken internal links).
- **Fixed (2 items)**:
  1. `scripts/build-static.mjs`: Bounded `dist/llms.txt` to the 25 latest teardowns and 10 latest daily reports with explicit archive pointers (`/teardown/`, `/daily/`, `/paywall/`, `/ppp/`, `/llms-full.txt`), cutting `llms.txt` from `78,497 B` down to `12,409 B` so daily teardown growth never blows past LLM context limits.
  2. `scripts/build-growth.mjs`: Enriched `dist/llms-full.txt` with all `14` Thin-Content-passing `/pricing-model/*` & `/alternatives/*` canonical URLs and the `15` latest deep teardowns (`20,385 B` <= `102,400 B`).
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `43/43` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`2026-12-31` rankings 40 markets / 286,520 rows, `daily-report` generated `2026-12-31.md`, `vs={total:18, indexable:14, noindex:4}`, `paywall=190`, `llms.txt=12409 B`, `llms-full.txt=20385 B`, `sitemap totalUrls=1122`).
  - `dist/sitemap.xml` `1,122` unique `<loc>` (`0` `/market/`, `0` `/tag/genre-`).
- **Next queued items**:
  1. Verify zero `Content-Security-Policy-Report-Only` console violations in an interactive Hub browser session (checking `GTM-5WTTQ959` tags & `/paywall/` icons) before updating/promoting `Content-Security-Policy` in `public/_headers`.
  2. Review `/api/analytics/overview` search telemetry as organic queries accumulate and evaluate additional Thin-Content-passing `/alternatives/*` pages if high-demand topics emerge.
  3. Monitor `fulltext-index.json` size (`5.71 MB` raw / `2.17 MB` gzip at 197 docs) as daily teardowns scale.

---

## 2026-12-31 20:40 UTC / 2027-01-01 04:40 CST (Cycle 7, synced to `e4b4399`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`7,300 B`), `/rankings/` `200` (`45,460 B`), `/daily/` `200` (`28,990 B`), `/ppp/` `200` (`196,811 B`), `/paywall/` `200` (`189,926 B`)
  - `/rss/price-drops.xml` `200` (`6,990 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`197,119 B`), `/llms-full.txt` `200` (`20,385 B` <= `102,400 B`), `/llms.txt` `200` (`12,409 B`)
  - `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`; `Content-Security-Policy-Report-Only` active.
- **Fixed (2 items)**:
  1. `public/brand/embed-badge.html`: Added missing `<link rel="canonical" href="https://paidapphunt.com/brand/embed-badge.html" />` and `GTM-5WTTQ959` head snippet (bringing all `1,130` dist HTML pages to `100%` canonical + GTM coverage), plus URL protocol validation and HTML attribute escaping (`escAttr`) on `linkUrl` in `htmlSnippet()` to prevent preview `innerHTML` attribute injection.
  2. `scripts/build-growth.mjs`: Added URL query-parameter sync (`?wall=&trial=&anchor=&cat=`) to `/paywall/` via `applyParamsFromUrl` + `history.replaceState` so filtered Paywall views are directly shareable and bookmarkable.
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `43/43` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`vs={total:18, indexable:14, noindex:4}`, `paywall=190`, `llms-full.txt=20385 B`, `sitemap totalUrls=1122`).
  - Full `dist/` audit across `1,130` HTML files: `0` invalid JSON-LD blocks, `0` missing canonicals on indexable pages, `0` duplicate canonicals, `0` pages missing `GTM-5WTTQ959`; `dist/sitemap.xml` `1,122` unique `<loc>` (`0` `/market/`, `0` `/tag/genre-`).
- **Next queued items**:
  1. Verify zero `Content-Security-Policy-Report-Only` console violations in an interactive Hub browser session (checking `GTM-5WTTQ959` tags & `/paywall/` icons) before updating/promoting `Content-Security-Policy` in `public/_headers`.
  2. Review `/api/analytics/overview` search telemetry as organic queries accumulate and check whether `embed-badge.html` should drop or clarify its `Copy iframe embed` button (since `public/_headers` sends `X-Frame-Options: DENY` / `frame-ancestors 'none'` globally).
  3. Monitor `02:00 UTC` daily sync and `fulltext-index.json` payload size (`5.71 MB` raw / `2.17 MB` gzip).

---

## 2027-01-01 02:40 UTC / 2027-01-01 10:40 CST (Cycle 8, synced to `53fbc1c`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`6,969 B`), `/rankings/` `200` (`45,460 B`), `/daily/` `200` (`28,990 B`), `/ppp/` `200` (`196,811 B`), `/paywall/` `200` (`202,476 B`)
  - `/rss/price-drops.xml` `200` (`6,990 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`199,933 B`), `/llms-full.txt` `200` (`20,612 B` <= `102,400 B`)
  - `/brand/embed-badge.html` -> `308 /brand/embed-badge` -> `200` (`X-Frame-Options: DENY`, `Content-Security-Policy-Report-Only` active); `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`.
  - Note: Pulled `53fbc1c` (+15 new teardowns, bringing total teardowns to `205`, `0` frontmatter/word_count anomalies, `0` `.icu` hits).
- **Fixed (2 items)**:
  1. `public/brand/embed-badge.html` & `src/pages/SubmitPage.tsx`: Aligned canonical URL to extensionless `https://paidapphunt.com/brand/embed-badge` (matching Cloudflare Pages' `200` route instead of the `308`-redirecting `.html`), updated `SubmitPage` link to `/brand/embed-badge`, and replaced the non-functional `Copy iframe embed` button (blocked by global `X-Frame-Options: DENY` / `frame-ancestors 'none'`) with a zero-JS `Copy SVG` button + `/api/badge/<app_id>.svg` guidance.
  2. `scripts/build-static.mjs`: Added a concise cross-navigation bar on `/teardown/index.html` (`205` articles) linking directly to `/paywall/`, `/search`, `/ppp/`, and `/vs/`.
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `43/43` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`teardowns=205`, `fulltext=212 docs`, `vs={total:18, indexable:14, noindex:4}`, `paywall=205`, `llms.txt=12504 B`, `llms-full.txt=20612 B`, `sitemap totalUrls=1137`).
  - Full `dist/` audit across `1,145` HTML files: `0` JSON-LD errors, `0` missing/duplicate canonicals, `0` missing `GTM-5WTTQ959`, `0` broken internal links; `dist/sitemap.xml` `1,137` unique `<loc>` (`0` `/market/`, `0` `/tag/genre-`).
- **Next queued items**:
  1. Verify zero `Content-Security-Policy-Report-Only` console violations in an interactive Hub browser session (checking `GTM-5WTTQ959` tags & `/paywall/` icons) before updating/promoting `Content-Security-Policy` in `public/_headers`.
  2. Review `/api/analytics/overview` search telemetry as organic queries accumulate and check `fulltext-index.json` growth (`6.16 MB` raw / `2.34 MB` gzip at 212 docs).
  3. Monitor `02:00 UTC` daily sync health and `llms-full.txt` byte budget (`20,612 B` / `102,400 B`).

---

## 2027-01-01 08:39 UTC / 2027-01-01 16:39 CST (Cycle 9, synced to `336f114`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`6,969 B`), `/rankings/` `200` (`45,460 B`), `/daily/` `200` (`28,990 B`), `/ppp/` `200` (`196,811 B`), `/paywall/` `200` (`202,476 B`)
  - `/rss/price-drops.xml` `200` (`6,990 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`199,933 B`), `/llms-full.txt` `200` (`20,612 B` <= `102,400 B`), `/brand/embed-badge` `200` (`8,500 B`)
  - `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`; `Content-Security-Policy-Report-Only` active.
- **Fixed (2 items)**:
  1. `src/components/AppDetailDialog.tsx`: Added direct `40-Country PPP` deep link (`/ppp/<genre-slug>/?price=<usPrice>`) on the category Top 20 median comparison bar and `<CC> Top 500 →` link (`/rankings/<countryKey>/`) in the Country Footprint header so interactive modal users can jump straight into PPP pricing simulation and full Top 500 charts.
  2. `scripts/build-static.mjs`: Added `40 国 PPP 定价模拟 →` (`/ppp/<genre-slug>/?price=<pppPrice>`) and `<Genre> Hub →` (`/category/<genre-slug>/`) CTA links across all `200` static `/app/<id>/` pages by sharing `CATEGORY_GENRE_BY_ID`.
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `43/43` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`vite` entry `455.86 kB`, `vs={total:18, indexable:14, noindex:4}`, `paywall=205`, `llms-full.txt=20612 B`, `sitemap totalUrls=1137`).
  - Full `dist/` audit across `1,145` HTML files: `0` JSON-LD errors, `0` missing `GTM-5WTTQ959`, `0` broken internal links; `dist/app/904237743/index.html` includes `/ppp/productivity/?price=9.99` and `/category/productivity/`; `dist/sitemap.xml` `1,137` unique `<loc>` (`0` `/market/`, `0` `/tag/genre-`).
- **Next queued items**:
  1. Verify zero `Content-Security-Policy-Report-Only` console violations in an interactive Hub browser session (checking `GTM-5WTTQ959` tags & `/paywall/` icons) before updating/promoting `Content-Security-Policy` in `public/_headers`.
  2. Review `/api/analytics/overview` search telemetry as organic queries accumulate and evaluate `fulltext-index.json` growth (`6.16 MB` raw / `2.34 MB` gzip at 212 docs).
  3. Monitor `02:00 UTC` daily sync health and `llms-full.txt` byte budget (`20,612 B` / `102,400 B`).

---

## 2027-01-01 14:40 UTC / 2027-01-01 22:40 CST (Cycle 10, synced to `9f0c84d`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`6,969 B`), `/rankings/` `200` (`45,460 B`), `/daily/` `200` (`28,990 B`), `/ppp/` `200` (`196,811 B`), `/paywall/` `200` (`202,476 B`)
  - `/rss/price-drops.xml` `200` (`6,990 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`199,933 B`), `/llms-full.txt` `200` (`20,612 B` <= `102,400 B`), `/app/904237743/` `200` (`31,945 B`)
  - `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`; `Content-Security-Policy-Report-Only` active.
  - Note: Pulled `9f0c84d` (`2027-01-01` daily sync: `40` markets, `668/668` feeds OK, `11,342` unique apps, `paidAllStats` 40/40 >= 500 rows; `diff-summary` `priceDrops=13`, `priceRises=33`, `movers=40`). Confirmed live `/teardown/daily-2026-12-28/` returned `404` due to `/analytics/` linking `daily-YYYY-MM-DD` view slugs under `/teardown/`.
- **Fixed (2 items)**:
  1. `scripts/build-static.mjs`: Fixed `/analytics/` dashboard routing so `daily-YYYY-MM-DD` slugs (both in top-read articles and search click attribution) link to `/daily/YYYY-MM-DD/` instead of 404 `/teardown/daily-YYYY-MM-DD/`, and gated `c.kind === 'app'` links against `APP_PAGES` (top 200 static `/app/<id>/` pages), falling back to the App Store URL when an app has no static page.
  2. `scripts/build-static.mjs`: Updated `/about/` and `/analytics/` privacy/telemetry descriptions to accurately disclose `GTM-5WTTQ959` alongside PaidAppHunt's own hashed cookie-free D1 telemetry (replacing outdated "no third-party analytics script" wording after `daf45d5`).
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `43/43` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`2027-01-01` rankings 40 markets / 286,040 rows, `daily-report` generated `2027-01-01.md`, `vs={total:18, indexable:14, noindex:4}`, `paywall=205`, `llms-full.txt=20664 B`, `sitemap totalUrls=1138`).
  - Verified all 3 inline `<script>` blocks in `dist/analytics/index.html` parse cleanly via `vm.Script`; `dist/sitemap.xml` `1,138` unique `<loc>` (`0` `/market/`, `0` `/tag/genre-`).
- **Next queued items**:
  1. Verify zero `Content-Security-Policy-Report-Only` console violations in an interactive Hub browser session (checking `GTM-5WTTQ959` tags & `/paywall/` icons) before updating/promoting `Content-Security-Policy` in `public/_headers`.
  2. Review `/api/analytics/overview` search telemetry as organic queries accumulate and evaluate `fulltext-index.json` growth (`6.20 MB` raw / `2.36 MB` gzip at 213 docs).
  3. Monitor `02:00 UTC` daily sync health and `llms-full.txt` byte budget (`20,664 B` / `102,400 B`).

---

## 2027-01-02 02:42 UTC / 2027-01-02 10:42 CST (Cycle 12, synced to `a718d8f`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`7,545 B`), `/rankings/` `200` (`45,459 B`), `/daily/` `200` (`29,684 B`), `/ppp/` `200` (`196,738 B`), `/paywall/` `200` (`213,364 B`), `/analytics/` `200` (`42,400 B`)
  - `/rss/price-drops.xml` `200` (`8,141 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`202,816 B`), `/llms-full.txt` `200` (`20,508 B` <= `102,400 B`)
  - `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`; `Content-Security-Policy-Report-Only` active.
  - `/api/analytics/overview?days=30`: `views.total=47`, `views.uniqueVisitors=39`, `views.trackedArticles=37`; `search.total=6`, `search.uniqueQueries=4`, `search.zeroResultTotal=2` (`zzzzzz_not_exist`), `search.clicks=1` (`ctr=16.7%`).
  - Pulled `a718d8f` (15 new teardowns, bringing corpus to 220 teardowns + 8 daily reports = 228 docs; `fulltext-index.json` raw `6,692,773 B`).
- **Fixed (2 items)**:
  1. `scripts/build-static.mjs`: Updated `rkAppMeta()` + `rkTableHtml()` with `genreName` and `EXTRA_RANKINGS_GENRE_NAMES` (`6003` Travel, `6004` Sports, `6006` Reference, `6009` News, `6010` Navigation, `6020` Medical, `6021` Magazines & Newspapers, `6023` Food & Drink, `6024` Shopping, `6026` Developer Tools, `6027` Graphics & Design), eliminating all **274** raw numeric `<td>60xx</td>` genre cells across the 40 country Top-500 `/rankings/*/` pages.
  2. `scripts/build-growth.mjs`: Added `PAYWALL_EXTRA_GENRES` (`travel`/`旅游`, `sports`/`体育`, `navigation`/`导航`, `medical`/`医疗`, `graphics-design`/`图形与设计`, etc.) in `/paywall/` index generation so the 15 teardowns outside the 14 chart categories no longer collapse into a single `'other'` filter option mislabeled `"Graphics & Design"` in English inside `#pw-cat`.
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `44/44` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`40` markets / `286,040` rows; `teardowns=220`, `fulltext=228` docs; Vite entry `456.34 kB` / `149.32 kB` gz; `vs={total:18, indexable:14, noindex:4}`; `paywall=220`; `llms-full.txt=20508 B`; `sitemapUrls=1153`).
  - Full `dist/` audit across `1,161` HTML files: `rawGenreCells=0`, `missingGtm=0`, `icuHits=0`, `jsonLdErrs=0`; `dist/sitemap.xml` `1,153` URLs (`0` `/market/`, `0` `/tag/genre-`); `dist/paywall/index.html` `#pw-cat` cleanly lists all 19 Chinese categories.
- **Next queued items**:
  1. Verify zero `Content-Security-Policy-Report-Only` console violations in an interactive Hub browser session (checking `GTM-5WTTQ959` tags & `/paywall/` icons) before updating/promoting `Content-Security-Policy` in `public/_headers`.
  2. Monitor `/api/analytics/overview` search telemetry as organic queries accumulate and watch `fulltext-index.json` growth (`6,692,773 B` raw at 228 docs) if corpus keeps scaling at +15 articles/day.
  3. Monitor `02:00 UTC` daily sync (`global-charts.json` still at `2027-01-01`; check next `2027-01-02` charts sync) and `llms-full.txt` byte budget (`20,508 B` / `102,400 B`).

---

## 2027-01-01 20:41 UTC / 2027-01-02 04:41 CST (Cycle 11, synced to `45cc1ed`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`6,969 B`), `/rankings/` `200` (`45,459 B`), `/daily/` `200` (`29,684 B`), `/ppp/` `200` (`196,738 B`), `/paywall/` `200` (`202,521 B`), `/analytics/` `200` (`42,400 B`)
  - `/rss/price-drops.xml` `200` (`8,141 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`200,112 B`), `/llms-full.txt` `200` (`20,664 B` <= `102,400 B`)
  - `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`; `Content-Security-Policy-Report-Only` active.
  - `/api/analytics/overview?days=30`: `views.total=47`, `views.uniqueVisitors=39`, `views.trackedArticles=37`; `search.total=6`, `search.uniqueQueries=4`, `search.zeroResultTotal=2` (`zzzzzz_not_exist`), `search.clicks=1` (`ctr=16.7%`).
- **Fixed (2 items)**:
  1. `src/components/TeardownsView.tsx` + `src/lib/shareCard.ts` (+ `src/lib/currency.test.ts`): Removed fabricated `$9.99` fallback pricing (`usPrice: 0, usFormattedPrice: ''`) in `buildFallbackAppMeta()` for teardowns absent from the current Top 500 snapshot (`mail-plus-for-outlook`, `sun-seeker`, `knots-3d`, `speedometer-55-pro-gps-kit`), and updated `shareCard.ts` monetization cards (`16:9` / `4:5` KPI tiles, summary bullets, and spread bar) to show `—` / `暂无实时快照价` / `暂无今日 Top 榜单跨国价格样本` instead of fabricated `$9.99` or `$0.00`.
  2. `src/components/SearchView.tsx` + `src/lib/searchEngine.ts` (+ `src/lib/searchEngine.test.ts`): Deferred loading the `6.20 MB` (`2.36 MB` gzip) `/data/fulltext-index.json` payload on `/search` until a non-empty text query is entered (`hasQuery`), while adding `teardownTags` / `teardownInverted` AND-filtering and `totalTeardownsMatched` to `searchCatalog()` so `/search` landing and `?tag=...` browsing work immediately without downloading multi-megabyte article bodies.
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `44/44` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`2027-01-01` rankings 40 markets / 286,040 rows, `tags.json` 326.3 KB gz, `search-index.json` 587.5 KB gz, `fulltext-index.json` 2,301.4 KB gz at 213 docs, Vite entry `456.34 kB` / `149.32 kB` gz, `SearchView` `32.24 kB`, `TeardownsView` `58.89 kB`, `vs={total:18, indexable:14, noindex:4}`, `paywall=205`, `llms-full.txt=20664 B`, `sitemap totalUrls=1138`).
  - `dist/` audit across `1,146` HTML files: `0` missing `GTM-5WTTQ959`, `0` `.icu` emails, `dist/sitemap.xml` `1,138` URLs (`0` `/market/`, `0` `/tag/genre-`).
- **Next queued items**:
  1. Verify zero `Content-Security-Policy-Report-Only` console violations in an interactive Hub browser session (checking `GTM-5WTTQ959` tags & `/paywall/` icons) before updating/promoting `Content-Security-Policy` in `public/_headers`.
  2. Review `/api/analytics/overview` search telemetry as organic queries accumulate and consider compacting/splitting `fulltext-index.json` (`6,201,104 B` raw / `2,356,655 B` gzip at 213 docs) if corpus size doubles.
  3. Monitor `02:00 UTC` daily sync health and `llms-full.txt` byte budget (`20,664 B` / `102,400 B`).

---

## 2027-01-02 02:42 UTC / 2027-01-02 10:42 CST (Cycle 12, synced to `a718d8f`)
- **Live health probe (`https://paidapphunt.com/`)**:
  - `/` `200` (`7,545 B`), `/rankings/` `200` (`45,459 B`), `/daily/` `200` (`29,684 B`), `/ppp/` `200` (`196,738 B`), `/paywall/` `200` (`213,364 B`), `/analytics/` `200` (`42,400 B`)
  - `/rss/price-drops.xml` `200` (`8,141 B`), `/api/badge/904237743.svg` `200` (`1,203 B`), `/api/card/904237743.svg` `200` (`3,414 B`)
  - `/sitemap.xml` `200` (`202,816 B`), `/llms-full.txt` `200` (`20,508 B` <= `102,400 B`)
  - `http://paidapphunt.com/` -> `301 https://paidapphunt.com/`; `Content-Security-Policy-Report-Only` active.
  - `/api/analytics/overview?days=30`: `views.total=47`, `views.uniqueVisitors=39`, `views.trackedArticles=37`; `search.total=6`, `search.uniqueQueries=4`, `search.zeroResultTotal=2` (`zzzzzz_not_exist`), `search.clicks=1` (`ctr=16.7%`).
  - Pulled `a718d8f` (15 new teardowns, bringing corpus to 220 teardowns + 8 daily reports = 228 docs; `fulltext-index.json` raw `6,692,773 B`).
- **Fixed (2 items)**:
  1. `scripts/build-static.mjs`: Updated `rkAppMeta()` + `rkTableHtml()` with `genreName` and `EXTRA_RANKINGS_GENRE_NAMES` (`6003` Travel, `6004` Sports, `6006` Reference, `6009` News, `6010` Navigation, `6020` Medical, `6021` Magazines & Newspapers, `6023` Food & Drink, `6024` Shopping, `6026` Developer Tools, `6027` Graphics & Design), eliminating all **274** raw numeric `<td>60xx</td>` genre cells across the 40 country Top-500 `/rankings/*/` pages.
  2. `scripts/build-growth.mjs`: Added `PAYWALL_EXTRA_GENRES` (`travel`/`旅游`, `sports`/`体育`, `navigation`/`导航`, `medical`/`医疗`, `graphics-design`/`图形与设计`, etc.) in `/paywall/` index generation so the 15 teardowns outside the 14 chart categories no longer collapse into a single `'other'` filter option mislabeled `"Graphics & Design"` in English inside `#pw-cat`.
- **Verification**:
  - `npm run lint`: `tsc --noEmit` exited 0.
  - `npm test`: `44/44` passed (`0` failed, `0` skipped).
  - `npm run build`: exited 0 (`40` markets / `286,040` rows; `teardowns=220`, `fulltext=228` docs; Vite entry `456.34 kB` / `149.32 kB` gz; `vs={total:18, indexable:14, noindex:4}`; `paywall=220`; `llms-full.txt=20508 B`; `sitemapUrls=1153`).
  - Full `dist/` audit across `1,161` HTML files: `rawGenreCells=0`, `missingGtm=0`, `icuHits=0`, `jsonLdErrs=0`; `dist/sitemap.xml` `1,153` URLs (`0` `/market/`, `0` `/tag/genre-`); `dist/paywall/index.html` `#pw-cat` cleanly lists all 19 Chinese categories.
- **Next queued items**:
  1. Verify zero `Content-Security-Policy-Report-Only` console violations in an interactive Hub browser session (checking `GTM-5WTTQ959` tags & `/paywall/` icons) before updating/promoting `Content-Security-Policy` in `public/_headers`.
  2. Monitor `/api/analytics/overview` search telemetry as organic queries accumulate and watch `fulltext-index.json` growth (`6,692,773 B` raw at 228 docs) if corpus keeps scaling at +15 articles/day.
  3. Monitor `02:00 UTC` daily sync (`global-charts.json` still at `2027-01-01`; check next `2027-01-02` charts sync) and `llms-full.txt` byte budget (`20,508 B` / `102,400 B`).
