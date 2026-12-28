/**
 * PaidAppHunt — App Submission Endpoint (Cloudflare Pages Function + D1).
 *
 * POST /api/submit
 *   Body: { app_url, store_id?, maker_email, backlink_url?, note?, turnstile_token?, website? }
 *   - `website` is a honeypot (non-empty -> silent 200 without storing).
 *   - Extracts & validates numeric Apple App Store track ID.
 *   - Verifies Cloudflare Turnstile ONLY if `env.TURNSTILE_SECRET_KEY` is configured.
 *   - Rate limit: max 2 submissions / 24h per hashed IP OR per `store_id`.
 *   - Queries Apple iTunes Lookup API (6s timeout) to populate app metadata; tolerates timeouts.
 *   - Optional SSRF-safe `backlink_url` fetch (5s timeout, 250 KB cap, safe redirects) to award
 *     `backlink_verified=1, priority_tier='accelerated'` when linking back to this app on PaidAppHunt.
 *   - Stores hashed IP only (never raw IP) in D1 `submissions`.
 *   - Optionally sends confirmation email via Resend if `env.RESEND_API_KEY` is set.
 * GET /api/submit -> 405.
 */

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success?: boolean; meta?: { changes?: number; last_row_id?: number } }>;
}

interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
}

interface Env {
  DB?: D1DatabaseLike;
  TURNSTILE_SECRET_KEY?: string;
  RESEND_API_KEY?: string;
}

interface ItunesLookupResult {
  notFound: boolean;
  verified: boolean;
  appName: string | null;
  appIcon: string | null;
  appGenre: string | null;
  appPrice: string | null;
}

const SITE_URL = 'https://paidapphunt.com';
const FROM_EMAIL = 'PaidAppHunt <newsletter@paidapphunt.com>';
const CONTACT_EMAIL = 'submit@paidapphunt.com';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const STORE_ID_RE = /^\d{4,15}$/;
const APP_URL_ID_RE = /\/id(\d{4,15})(?:[/?#]|$)/i;

const MAX_BODY_LEN = 8192;
const MAX_EMAIL_LEN = 254;
const MAX_NOTE_LEN = 1000;
const MAX_SUBS_PER_24H = 2;
const MAX_BACKLINK_BYTES = 250 * 1024;
const MAX_BACKLINK_REDIRECTS = 2;

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function sha256Short(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeNote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, MAX_NOTE_LEN);
}

function extractStoreId(rawAppUrl: unknown, rawStoreId: unknown): {
  storeId: string;
  appUrl: string;
} | null {
  const urlStr = typeof rawAppUrl === 'string' ? rawAppUrl.trim() : '';
  const idStr = typeof rawStoreId === 'string' ? rawStoreId.trim() : '';

  let urlStoreId = '';
  let normalizedUrl = '';

  if (urlStr && urlStr.length <= 512) {
    try {
      const parsed = new URL(urlStr);
      const host = parsed.hostname.toLowerCase();
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        (host === 'apps.apple.com' || host === 'itunes.apple.com')
      ) {
        const match = APP_URL_ID_RE.exec(parsed.pathname);
        if (match) {
          urlStoreId = match[1];
          normalizedUrl = `https://${host}${parsed.pathname}${parsed.search}`.slice(0, 512);
        }
      }
    } catch {
      // Fall back to explicit store_id below if present.
    }
  }

  const explicitId = STORE_ID_RE.test(idStr) ? idStr : '';
  const storeId = urlStoreId || explicitId;
  if (!STORE_ID_RE.test(storeId)) return null;

  const appUrl =
    urlStoreId && (!explicitId || urlStoreId === explicitId) && normalizedUrl
      ? normalizedUrl
      : `https://apps.apple.com/app/id${storeId}`;

  return { storeId, appUrl };
}

function isDisallowedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (!host) return true;

  // Reject IPv6 literals (bracketed or raw) and single-label hostnames.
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

  // Reject all dotted IPv4 literals (covers 127.*, 10.*, 172.16-31.*, 192.168.*, 169.254.*, 0.*, etc.)
  // as well as integer/hex/octal IP encodings (e.g. 2130706433, 0x7f000001).
  const labels = host.split('.');
  if (/^\d+(?:\.\d+){3}$/.test(host)) return true;
  if (/^(?:0x[0-9a-f]+|\d+)$/.test(host)) return true;
  if (labels.every((l) => /^(?:0x[0-9a-f]+|\d+)$/.test(l))) return true;

  return false;
}

function parseSafePublicUrl(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return null;
  let parsed: URL;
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

function containsBacklink(html: string, storeId: string): boolean {
  const lower = html.toLowerCase();
  const badgePath = `paidapphunt.com/api/badge/${storeId}.svg`;
  const cardPath = `paidapphunt.com/api/card/${storeId}.svg`;
  if (lower.includes(badgePath) || lower.includes(cardPath)) return true;

  const appPrefix = `paidapphunt.com/app/${storeId}`;
  let fromIndex = 0;
  while (fromIndex < lower.length) {
    const idx = lower.indexOf(appPrefix, fromIndex);
    if (idx === -1) break;
    const nextChar = lower[idx + appPrefix.length] || '';
    if (!/^\d$/.test(nextChar)) return true;
    fromIndex = idx + appPrefix.length;
  }
  return false;
}

async function readTextLimited(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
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

async function verifyBacklink(initialUrl: URL, storeId: string): Promise<boolean> {
  let current = initialUrl;
  for (let hop = 0; hop <= MAX_BACKLINK_REDIRECTS; hop += 1) {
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
        const location = res.headers.get('location');
        if (!location || hop === MAX_BACKLINK_REDIRECTS) return false;
        let nextParsed: URL;
        try {
          nextParsed = new URL(location, current);
        } catch {
          return false;
        }
        const safeNext = parseSafePublicUrl(nextParsed.toString());
        if (!safeNext) return false;
        current = safeNext;
        continue;
      }

      if (!res.ok) return false;
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (
        ct &&
        !ct.includes('text/html') &&
        !ct.includes('application/xhtml+xml') &&
        !ct.includes('text/plain')
      ) {
        return false;
      }

      const html = await readTextLimited(res, MAX_BACKLINK_BYTES);
      return containsBacklink(html, storeId);
    } catch {
      return false;
    }
  }
  return false;
}

async function verifyTurnstile(
  secret: string,
  token: string,
  remoteIp: string,
): Promise<boolean> {
  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', token);
  if (remoteIp && remoteIp !== 'unknown') {
    form.set('remoteip', remoteIp);
  }

  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

async function lookupAppleApp(storeId: string): Promise<ItunesLookupResult> {
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${storeId}&country=us`, {
      method: 'GET',
      headers: { 'User-Agent': 'PaidAppHunt-Submit/1.0 (+https://paidapphunt.com)' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      return {
        notFound: false,
        verified: false,
        appName: null,
        appIcon: null,
        appGenre: null,
        appPrice: null,
      };
    }

    const data = (await res.json()) as {
      resultCount?: number;
      results?: Array<{
        trackName?: string;
        artworkUrl512?: string;
        artworkUrl100?: string;
        artworkUrl60?: string;
        primaryGenreName?: string;
        formattedPrice?: string;
        price?: number;
      }>;
    };

    if (Number(data.resultCount ?? 0) === 0 || !data.results || data.results.length === 0) {
      return {
        notFound: true,
        verified: false,
        appName: null,
        appIcon: null,
        appGenre: null,
        appPrice: null,
      };
    }

    const item = data.results[0];
    const price =
      typeof item.formattedPrice === 'string' && item.formattedPrice.trim()
        ? item.formattedPrice.trim()
        : typeof item.price === 'number'
          ? item.price === 0
            ? 'Free'
            : `$${item.price.toFixed(2)}`
          : null;

    return {
      notFound: false,
      verified: true,
      appName: typeof item.trackName === 'string' ? item.trackName.trim().slice(0, 120) : null,
      appIcon:
        (typeof item.artworkUrl512 === 'string' && item.artworkUrl512) ||
        (typeof item.artworkUrl100 === 'string' && item.artworkUrl100) ||
        (typeof item.artworkUrl60 === 'string' && item.artworkUrl60) ||
        null,
      appGenre:
        typeof item.primaryGenreName === 'string'
          ? item.primaryGenreName.trim().slice(0, 64)
          : null,
      appPrice: price,
    };
  } catch {
    return {
      notFound: false,
      verified: false,
      appName: null,
      appIcon: null,
      appGenre: null,
      appPrice: null,
    };
  }
}

async function sendSubmissionEmail(
  env: Env,
  params: {
    makerEmail: string;
    storeId: string;
    appName: string | null;
    priorityTier: string;
    backlinkVerified: boolean;
  },
): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false;
  const displayName = params.appName || `App #${params.storeId}`;
  const safeName = escapeHtml(displayName);
  const tierLabel = params.priorityTier === 'accelerated' ? '加速队列（已验证反链）' : '标准审核队列';

  const text = [
    `我们已收到你提交的应用：${displayName} (ID: ${params.storeId})`,
    `当前队列：${tierLabel}`,
    `反链验证：${params.backlinkVerified ? '已通过' : '未验证'}`,
    '',
    `你可以查看应用页或继续浏览榜单：${SITE_URL}/app/${params.storeId}/`,
    `如需补充资料，请直接回复或联系：${CONTACT_EMAIL}`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="zh-CN"><body style="font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#111827;padding:24px;max-width:560px;">
  <h1 style="font-size:20px;margin:0 0 12px;">已收到应用提交</h1>
  <p>感谢提交 <strong>${safeName}</strong>（App Store ID：${escapeHtml(params.storeId)}）。</p>
  <p style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;">
    当前队列：<strong>${escapeHtml(tierLabel)}</strong><br/>
    反链验证：<strong>${params.backlinkVerified ? '已通过' : '未验证'}</strong>
  </p>
  <p style="font-size:12px;color:#6b7280;margin-top:24px;">
    PaidAppHunt · <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>
  </p>
</body></html>`;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'User-Agent': 'PaidAppHunt-Submit/1.0',
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        reply_to: CONTACT_EMAIL,
        to: [params.makerEmail],
        subject: `已收到提交：${displayName} · PaidAppHunt`,
        text,
        html,
      }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;
  if (!env.DB) {
    return json({ ok: false, error: 'DB_NOT_CONFIGURED' }, 503);
  }

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return json({ ok: false, error: 'INVALID_CONTENT_TYPE' }, 415);
  }

  let payload: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_LEN) return json({ ok: false, error: 'PAYLOAD_TOO_LARGE' }, 413);
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ ok: false, error: 'INVALID_JSON' }, 400);
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: 'INVALID_JSON' }, 400);
  }

  // Honeypot trap: silent 200 without storing anything.
  if (typeof payload.website === 'string' && payload.website.trim() !== '') {
    return json(
      {
        ok: true,
        id: null,
        storeId: '',
        appName: null,
        priorityTier: 'normal',
        backlinkVerified: false,
        appLookupVerified: false,
        turnstileVerified: false,
      },
      200,
    );
  }

  const makerEmail =
    typeof payload.maker_email === 'string' ? payload.maker_email.trim().toLowerCase() : '';
  if (!makerEmail || makerEmail.length > MAX_EMAIL_LEN || !EMAIL_RE.test(makerEmail)) {
    return json({ ok: false, error: 'INVALID_EMAIL' }, 400);
  }

  const extracted = extractStoreId(payload.app_url, payload.store_id);
  if (!extracted) {
    return json({ ok: false, error: 'INVALID_APP_URL' }, 400);
  }
  const { storeId, appUrl } = extracted;

  let safeBacklinkUrl: URL | null = null;
  if (typeof payload.backlink_url === 'string' && payload.backlink_url.trim() !== '') {
    safeBacklinkUrl = parseSafePublicUrl(payload.backlink_url);
    if (!safeBacklinkUrl) {
      return json({ ok: false, error: 'INVALID_BACKLINK_URL' }, 400);
    }
  }

  const note = sanitizeNote(payload.note);
  const rawIp = request.headers.get('cf-connecting-ip') || 'unknown';
  const ipHash = await sha256Short(`pah-submit:${rawIp}`);

  // Turnstile verification ONLY when TURNSTILE_SECRET_KEY is configured.
  let turnstileVerified = false;
  if (env.TURNSTILE_SECRET_KEY && env.TURNSTILE_SECRET_KEY.trim() !== '') {
    const token = typeof payload.turnstile_token === 'string' ? payload.turnstile_token.trim() : '';
    if (!token) {
      return json({ ok: false, error: 'TURNSTILE_REQUIRED' }, 400);
    }
    turnstileVerified = await verifyTurnstile(env.TURNSTILE_SECRET_KEY.trim(), token, rawIp);
    if (!turnstileVerified) {
      return json({ ok: false, error: 'TURNSTILE_FAILED' }, 403);
    }
  }

  const nowIso = new Date().toISOString();
  const dayAgoIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  try {
    const counts = await env.DB.prepare(
      `SELECT
         SUM(CASE WHEN submit_ip_hash = ?1 THEN 1 ELSE 0 END) AS ip_cnt,
         SUM(CASE WHEN store_id = ?2 THEN 1 ELSE 0 END) AS store_cnt
       FROM submissions
       WHERE created_at >= ?3 AND (submit_ip_hash = ?1 OR store_id = ?2)`,
    )
      .bind(ipHash, storeId, dayAgoIso)
      .first<{ ip_cnt: number | null; store_cnt: number | null }>();

    if (
      Number(counts?.ip_cnt ?? 0) >= MAX_SUBS_PER_24H ||
      Number(counts?.store_cnt ?? 0) >= MAX_SUBS_PER_24H
    ) {
      return json({ ok: false, error: 'RATE_LIMITED' }, 429);
    }
  } catch {
    return json({ ok: false, error: 'STORAGE_ERROR' }, 500);
  }

  const lookup = await lookupAppleApp(storeId);
  if (lookup.notFound) {
    return json({ ok: false, error: 'APP_NOT_FOUND' }, 400);
  }

  let backlinkVerified = false;
  if (safeBacklinkUrl) {
    backlinkVerified = await verifyBacklink(safeBacklinkUrl, storeId);
  }
  const priorityTier = backlinkVerified ? 'accelerated' : 'normal';
  const lastCheckedAt = safeBacklinkUrl ? nowIso : null;

  try {
    const result = await env.DB.prepare(
      `INSERT INTO submissions
         (store_id, app_url, maker_email, backlink_url, backlink_verified, priority_tier, status,
          app_name, app_icon, app_genre, app_price, note, submit_ip_hash, created_at, last_checked_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'pending', ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)`,
    )
      .bind(
        storeId,
        appUrl,
        makerEmail,
        safeBacklinkUrl ? safeBacklinkUrl.toString() : null,
        backlinkVerified ? 1 : 0,
        priorityTier,
        lookup.appName,
        lookup.appIcon,
        lookup.appGenre,
        lookup.appPrice,
        note || null,
        ipHash,
        nowIso,
        lastCheckedAt,
      )
      .run();

    const id = result.meta?.last_row_id ?? null;
    await sendSubmissionEmail(env, {
      makerEmail,
      storeId,
      appName: lookup.appName,
      priorityTier,
      backlinkVerified,
    });

    return json(
      {
        ok: true,
        id,
        storeId,
        appName: lookup.appName,
        priorityTier,
        backlinkVerified,
        appLookupVerified: lookup.verified,
        turnstileVerified,
      },
      200,
    );
  } catch {
    return json({ ok: false, error: 'STORAGE_ERROR' }, 500);
  }
}

export async function onRequestGet(): Promise<Response> {
  return json({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
}
