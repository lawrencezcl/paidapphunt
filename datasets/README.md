# PaidAppHunt Open Dataset — Paid iOS Apps Index (CC BY 4.0)

Ready-to-mirror dataset package for GitHub (`awesome-paid-ios-apps`), Kaggle, and Hugging Face Datasets.

- **Source & Live Explorer**: [https://paidapphunt.com/](https://paidapphunt.com/)
- **Interactive PPP Pricing Tool**: [https://paidapphunt.com/ppp/](https://paidapphunt.com/ppp/)
- **Category × Storefront Benchmarks**: [https://paidapphunt.com/pricing-benchmarks/](https://paidapphunt.com/pricing-benchmarks/)
- **Read-only JSON API**:
  - Top 200 Apps: `https://paidapphunt.com/api/v1/apps.json`
  - 14 Categories × 10 Major Markets Benchmarks: `https://paidapphunt.com/api/v1/benchmarks.json`
- **RSS Feeds**:
  - Price Drops: `https://paidapphunt.com/rss/price-drops.xml`
  - Chart Movers & New Entrants: `https://paidapphunt.com/rss/movers.xml`
- **Monthly Snapshot Files** (generated during site build):
  - `paid-ios-apps-index-YYYY-MM.csv`
  - `paid-ios-apps-index-YYYY-MM.json`
- **Contact**: `submit@paidapphunt.com`

## License & Attribution

Licensed under **Creative Commons Attribution 4.0 International (CC BY 4.0)**.
You may share and adapt the dataset for any purpose (including commercial research), provided you give appropriate credit and link back to **https://paidapphunt.com/**.

```
PaidAppHunt — Global Paid iOS Apps Index (2026-12 snapshot)
https://paidapphunt.com/ | CC BY 4.0
```

## Schema (`paid-ios-apps-index-YYYY-MM.csv`)

| Column | Description |
| --- | --- |
| `rank` | Cross-country rank (1–200), sorted by `country_count`, `chart_appearances`, and `best_rank` |
| `app_id` | Apple App Store track ID |
| `name` | App Store display name |
| `developer` | Developer / seller name |
| `genre_id` | Canonical Apple genre ID (e.g. `6007` = Productivity) |
| `genre_name` | English genre name |
| `us_price_usd` | US storefront list price in USD (when available) |
| `headline_price` | Formatted local storefront headline price |
| `currency` | Currency code for `headline_price` |
| `rating` | Average rating on `rating_storefront` (1–5) |
| `rating_count` | Rating count on `rating_storefront` |
| `rating_storefront` | Storefront ISO code for the rating lookup (typically `US`) |
| `country_count` | Number of tracked markets (out of 40) where the app charts in `paid:*` |
| `chart_appearances` | Total appearances across all `paid:*` charts |
| `best_rank` | Best rank achieved across tracked markets |
| `best_market` | Market code where `best_rank` was observed |
| `min_usd` / `max_usd` | Lowest / highest approximate USD-equivalent price observed across storefronts |
| `teardown_url` | Link to Simplified Chinese deep-dive teardown on PaidAppHunt (if published) |
| `app_url` | PaidAppHunt static archive URL (or App Store URL outside Top 200) |
| `snapshot_date` | Snapshot date (`YYYY-MM-DD`) |
| `license` | `CC-BY-4.0` |

## Methodology & Honesty Notes

- Collected daily from public Apple App Store RSS feeds and iTunes Lookup API across 40 countries/regions and 14 canonical categories.
- **仅展示公开 Storefront 标价，不含税差/汇兑，不提供代充教程。**
- Ranks, prices, and ratings are directly observed public figures; USD equivalents use daily approximate FX conversion derived from the snapshot. Revenue figures referenced in editorial teardowns are directional research signals, never audited developer earnings.
- PaidAppHunt is an independent market-intelligence project and is not affiliated with Apple Inc. or any listed developer.
