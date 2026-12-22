# PaidAppHunt v2

Interactive 3D globe tracking real daily **Apple App Store** paid upfront, top grossing, and category charts across **40 countries spanning 6 continents**.

> Previous v1 codebase is preserved on branch `backup/v1`.

## Architecture

- **Real Daily Data (Zero Cost, Zero Fake Estimates)**
  - `scripts/fetch-global-charts.mjs` pulls 324 live RSS feeds across 40 countries + 14 Tier-1 extended category feeds, normalizes categories by canonical Apple `genreId`, enriches every unique app via batched `itunes.apple.com/lookup` (with per-storefront fallback for regional-only apps), and computes daily `rankDelta` / `ratingDelta` against the prior snapshot.
  - `.github/workflows/daily-sync.yml` runs daily at `02:00 UTC`, validates snapshot integrity, records rolling 30-day metrics in `public/data/sync-history.json`, commits updated snapshots under `public/data/`, and chains `deploy.yml` via `workflow_call` so Cloudflare Pages always redeploys automatically.
  - Clicking the live status pill in the header (or the `Daily sync` button) opens the **Daily Auto-Sync Status** dialog with a live UTC countdown, feed health, daily chart movers, 30-day sync log, snapshot re-check (`cache: 'no-store'`), and one-click live browser refresh for the currently selected country.
  - Daily snapshot (`public/data/global-charts.json`) is ~198 KB gzipped for instant globe load; localized screenshots and store descriptions are fetched live on demand via cached `itunes.apple.com/lookup` calls when opening an app detail modal.
- **Honest Metrics**: Exact Apple ranks, local prices (verbatim + approximate USD equivalent), official ratings & review counts, binary size, version, release/update dates, and cross-country footprint. No fabricated sales/revenue formulas or templated teardowns.
- **Frontend**: React 19 + Vite 8 + Tailwind v4 + Natural Earth 110m (`world-atlas` / `topojson-client`) rendered on a 60fps orthographic Canvas 2D globe with real country choropleth coloring, elevation beacons, great-circle cross-country app arcs, native `<dialog>` modals, dual light/dark themes, and full Chinese/English i18n.

## Scripts

```bash
npm run dev      # Start local dev server
npm run sync     # Refresh 40-country global Apple App Store snapshot
npm test         # Run unit tests (analytics helpers)
npm run lint     # TypeScript type-check
npm run build    # Production build to dist/
```
