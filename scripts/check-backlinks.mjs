#!/usr/bin/env node
/**
 * PaidAppHunt — Weekly Backlink Re-verification Cron Script.
 *
 * Queries `submissions` where `backlink_verified = 1` via the Cloudflare D1 HTTP API,
 * re-fetches each `backlink_url` using SSRF-safe guards (5s timeout, 250 KB cap,
 * manual redirect checks), and downgrades rows to `backlink_verified = 0,
 * priority_tier = 'normal'` when the PaidAppHunt link/badge/card has been removed.
 *
 * Required environment variables (never hardcoded):
 *   CLOUDFLARE_API_TOKEN
 *   CLOUDFLARE_ACCOUNT_ID
 *   D1_DATABASE_ID
 *
 * Optional flags:
 *   --dry-run   Report changes without executing UPDATE statements against D1.
 *
 * Example weekly cron (Sundays 04:00 UTC):
 *   0 4 * * 0 cd /path/to/site && node scripts/check-backlinks.mjs
 */

const DRY_RUN = process.argv.includes('--dry-run');
const MAX_BACKLINK_BYTES = 250 * 1024;
const MAX_REDIRECTS = 2;

const API_TOKEN = process.env.CLOUDFLARE_API_TOKEN || '';
const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || '';
const DATABASE_ID = process.env.D1_DATABASE_ID || '';

if (!API_TOKEN || !ACCOUNT_ID || !DATABASE_ID) {
  console.error(
    'Missing required env vars: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, D1_DATABASE_ID',
  );
  process.exit(1);
}

const D1_QUERY_URL = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${DATABASE_ID}/query`;

function isDisallowedHostname(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.+$/, '');
  if (!host) return true;
  if (host.startsWith('[') || host.endsWith(']') || host.includes(':')) return true;
  if (!host.includes('.')) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    return true;
  }
  const labels = host.split('.');
  if (/^\d+(?:\.\d+){3}$/.test(host)) return true;
  if (/^(?:0x[0-9a-f]+|\d+)$/.test(host)) return true;
  if (labels.every((l) => /^(?:0x[0-9a-f]+|\d+)$/.test(l))) return true;
  return false;
}

function parseSafePublicUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 512) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;
  if (isDisallowedHostname(parsed.hostname)) return null;
  return parsed;
}

function containsBacklink(html, storeId) {
  const lower = String(html || '').toLowerCase();
  if (
    lower.includes(`paidapphunt.com/api/badge/${storeId}.svg`) ||
    lower.includes(`paidapphunt.com/api/card/${storeId}.svg`)
  ) {
    return true;
  }
  const prefix = `paidapphunt.com/app/${storeId}`;
  let idx = 0;
  while (idx < lower.length) {
    const found = lower.indexOf(prefix, idx);
    if (found === -1) break;
    const nextChar = lower[found + prefix.length] || '';
    if (!/^\d$/.test(nextChar)) return true;
    idx = found + prefix.length;
  }
  return false;
}

async function readTextLimited(response, maxBytes) {
  if (!response.body) {
    return (await response.text()).slice(0, maxBytes);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

/**
 * Returns:
 *   'present'   — HTTP 2xx page still contains backlink/badge/card.
 *   'missing'   — unsafe URL, 404/410, or HTTP 2xx page without backlink.
 *   'transient' — timeout, network error, 429, or 5xx (do not downgrade on brief outage).
 */
async function checkBacklinkStatus(rawUrl, storeId) {
  let current = parseSafePublicUrl(rawUrl);
  if (!current) return 'missing';

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    try {
      const res = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.8',
          'User-Agent': 'PaidAppHunt-BacklinkCheck/1.0 (+https://paidapphunt.com)',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc || hop === MAX_REDIRECTS) return 'missing';
        let nextUrl;
        try {
          nextUrl = new URL(loc, current);
        } catch {
          return 'missing';
        }
        const safeNext = parseSafePublicUrl(nextUrl.toString());
        if (!safeNext) return 'missing';
        current = safeNext;
        continue;
      }

      if (res.status === 404 || res.status === 410) return 'missing';
      if (res.status === 429 || res.status >= 500) return 'transient';
      if (!res.ok) return 'transient';

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (
        ct &&
        !ct.includes('text/html') &&
        !ct.includes('application/xhtml+xml') &&
        !ct.includes('text/plain')
      ) {
        return 'missing';
      }

      const html = await readTextLimited(res, MAX_BACKLINK_BYTES);
      return containsBacklink(html, storeId) ? 'present' : 'missing';
    } catch {
      return 'transient';
    }
  }
  return 'transient';
}

async function d1Query(sql, params = []) {
  const res = await fetch(D1_QUERY_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${API_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql, params }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`D1 HTTP ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  if (!data.success || !Array.isArray(data.result) || !data.result[0]) {
    throw new Error(`D1 query failed: ${JSON.stringify(data.errors || [])}`);
  }
  return data.result[0].results || [];
}

async function main() {
  const rows = await d1Query(
    `SELECT id, store_id, backlink_url, priority_tier
     FROM submissions
     WHERE backlink_verified = 1 AND backlink_url IS NOT NULL AND backlink_url != ''
     ORDER BY COALESCE(last_checked_at, '') ASC
     LIMIT 200`,
  );

  const summary = { checked: 0, kept: 0, downgraded: 0, transient: 0 };
  const nowIso = new Date().toISOString();

  for (const row of rows) {
    const storeId = String(row.store_id || '');
    const url = String(row.backlink_url || '');
    const status = await checkBacklinkStatus(url, storeId);
    summary.checked += 1;

    if (status === 'present') {
      summary.kept += 1;
      if (!DRY_RUN) {
        await d1Query(`UPDATE submissions SET last_checked_at = ? WHERE id = ?`, [nowIso, row.id]);
      }
      console.log(`[KEEP] id=${row.id} store_id=${storeId}`);
    } else if (status === 'missing') {
      summary.downgraded += 1;
      if (!DRY_RUN) {
        await d1Query(
          `UPDATE submissions
           SET backlink_verified = 0, priority_tier = 'normal', last_checked_at = ?
           WHERE id = ?`,
          [nowIso, row.id],
        );
      }
      console.log(`[DOWNGRADE] id=${row.id} store_id=${storeId} url=${url}`);
    } else {
      summary.transient += 1;
      if (!DRY_RUN) {
        await d1Query(`UPDATE submissions SET last_checked_at = ? WHERE id = ?`, [nowIso, row.id]);
      }
      console.log(`[SKIP-TRANSIENT] id=${row.id} store_id=${storeId}`);
    }
  }

  console.log(
    JSON.stringify({ ok: true, dryRun: DRY_RUN, checkedAt: nowIso, ...summary }),
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
