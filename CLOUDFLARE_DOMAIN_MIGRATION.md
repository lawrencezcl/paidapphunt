# Cloudflare Domain Upgrade & 301 Migration Spec

> **Trigger condition**: Do **not** execute DNS or redirect changes until monthly revenue reaches **≥ $500/mo**.

## Migration Steps

1. **Update Canonical Site URL & Rebuild**
   - Set `VITE_SITE_URL=https://<new-domain>` in Cloudflare Pages environment variables (Production and Preview).
   - Rebuild and redeploy so `public/sitemap.xml` (via `scripts/generate-sitemap.mjs`), `functions/sitemap.xml.ts`, JSON-LD (`AppGeoSnapshot` / `src/lib/seo.ts`), and `EmbedBadge` emit `https://<new-domain>` as the canonical domain.

2. **Configure Single-Hop 301 Redirect on `paidapphunt.icu`**
   - In Cloudflare Dashboard → `paidapphunt.icu` → **Rules** → **Redirect Rules** (or **Bulk Redirects**), create a permanent redirect rule preserving the full path and query string:
     - **Source**: `https://paidapphunt.icu/*` (and `https://www.paidapphunt.icu/*`)
     - **Target**: `https://<new-domain>/${1}`
     - **Status Code**: `301` (Permanent Redirect)
     - **Preserve query string**: Enabled

3. **Verify Single-Hop Redirect Chain**
   - Confirm that root, static, and teardown URLs redirect in a **single hop** (`301` → `200`) with zero redirect loops:
     ```bash
     curl -I https://paidapphunt.icu/submit
     curl -I https://paidapphunt.icu/teardown/<slug>
     ```
   - Expected result: `HTTP/2 301` with `location: https://<new-domain>/submit` (or `/teardown/<slug>`), followed by `HTTP/2 200` on the target URL.

4. **Google Search Console Change of Address**
   - Add and verify `https://<new-domain>` as a Domain property in Google Search Console.
   - Submit `https://<new-domain>/sitemap.xml`.
   - Open the `paidapphunt.icu` property → **Settings** → **Change of address** and point it to `<new-domain>`.
