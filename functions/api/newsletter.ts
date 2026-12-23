/**
 * PaidAppHunt — Minimal Weekly Newsletter Subscription Endpoint (Cloudflare Pages Function + D1).
 *
 * POST /api/newsletter  { email: string, source?: string, website?: string }
 *   - `website` is a honeypot (non-empty -> silent 200 without storing).
 *   - Stores normalized lowercase email + truncated SHA-256 hash of client IP (no raw IP).
 *   - Enforces a soft per-IP cap (<= 10 new subscriptions / hour) via D1.
 *   - Idempotent: re-submitting an existing email returns 200 { ok: true, alreadySubscribed: true }.
 * GET /api/newsletter -> 405 (never exposes subscriber emails).
 */

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success?: boolean; meta?: { changes?: number } }>;
}

interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
}

interface Env {
  DB?: D1DatabaseLike;
  RESEND_API_KEY?: string;
  NEWSLETTER_UNSUB_SECRET?: string;
}

const SITE_URL = 'https://paidapphunt.com';
const FROM_EMAIL = 'PaidAppHunt <newsletter@paidapphunt.com>';
const CONTACT_EMAIL = 'submit@paidapphunt.icu';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_EMAIL_LEN = 254;
const MAX_SOURCE_LEN = 64;
const MAX_NEW_PER_HOUR_PER_IP = 10;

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

async function signUnsubscribe(email: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`unsub:${email}`));
  return [...new Uint8Array(sig)]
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

async function sendWelcomeEmail(env: Env, email: string): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false;

  let unsubUrl = `${SITE_URL}/about/`;
  if (env.NEWSLETTER_UNSUB_SECRET && env.NEWSLETTER_UNSUB_SECRET.length >= 16) {
    const sig = await signUnsubscribe(email, env.NEWSLETTER_UNSUB_SECRET);
    unsubUrl = `${SITE_URL}/api/unsubscribe?email=${encodeURIComponent(email)}&sig=${sig}`;
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${env.RESEND_API_KEY}`,
    'Content-Type': 'application/json',
    'User-Agent': 'PaidAppHunt-Newsletter/1.0',
  };
  if (unsubUrl.includes('/api/unsubscribe')) {
    headers['List-Unsubscribe'] = `<${unsubUrl}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }

  const safeUnsub = escapeHtml(unsubUrl);
  const subject = '欢迎订阅 PaidAppHunt 每周付费榜情报';
  const text = [
    '感谢订阅 PaidAppHunt 周报！',
    '',
    '每周我们会同步 40 国 App Store 付费榜异动、独立开发者新品上榜观察与深度拆解文章（无广告、不刷屏）。',
    `立即浏览最新榜单：${SITE_URL}/`,
    `阅读深度拆解：${SITE_URL}/teardown/`,
    '',
    `如需退订，请点击：${unsubUrl}`,
    `联系我们：${CONTACT_EMAIL}`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="zh-CN"><body style="font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#111827;padding:24px;max-width:560px;">
  <h1 style="font-size:20px;margin:0 0 12px;">欢迎订阅 PaidAppHunt 周报</h1>
  <p>感谢订阅！每周我们会从 40 国 App Store 付费总榜与分类榜中筛选值得关注的异动、新品和独立开发者深度拆解（纯干货、无广告）。</p>
  <p style="margin:22px 0;">
    <a href="${SITE_URL}/" style="background:#0f172a;color:#ffffff;padding:11px 18px;border-radius:6px;text-decoration:none;display:inline-block;margin-right:8px;">查看全球付费榜</a>
    <a href="${SITE_URL}/teardown/" style="background:#f1f5f9;color:#0f172a;padding:11px 18px;border-radius:6px;text-decoration:none;display:inline-block;">阅读深度拆解</a>
  </p>
  <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;" />
  <p style="font-size:12px;color:#6b7280;">
    PaidAppHunt · <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> · <a href="${safeUnsub}">一键退订</a>
  </p>
</body></html>`;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: [email],
        subject,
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

function sanitizeSource(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return 'paidapphunt';
  return s.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, MAX_SOURCE_LEN) || 'paidapphunt';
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
    if (raw.length > 4096) return json({ ok: false, error: 'PAYLOAD_TOO_LARGE' }, 413);
    payload = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: 'INVALID_JSON' }, 400);
  }

  // Honeypot trap: pretend OK without touching D1
  if (typeof payload.website === 'string' && payload.website.trim() !== '') {
    return json({ ok: true, alreadySubscribed: false }, 200);
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!email || email.length > MAX_EMAIL_LEN || !EMAIL_RE.test(email)) {
    return json({ ok: false, error: 'INVALID_EMAIL' }, 400);
  }

  const source = sanitizeSource(payload.source);
  const rawIp = request.headers.get('cf-connecting-ip') || 'unknown';
  const ipHash = await sha256Short(`pah-nl:${rawIp}`);
  const ua = (request.headers.get('user-agent') || '').slice(0, 120);
  const nowIso = new Date().toISOString();
  const oneHourAgoIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  try {
    const existing = await env.DB.prepare(
      'SELECT id FROM newsletter_subscribers WHERE email = ?1 LIMIT 1',
    )
      .bind(email)
      .first<{ id: number }>();

    if (existing) {
      await env.DB.prepare(
        'UPDATE newsletter_subscribers SET updated_at = ?1, status = ?2 WHERE id = ?3',
      )
        .bind(nowIso, 'active', existing.id)
        .run();
      return json({ ok: true, alreadySubscribed: true }, 200);
    }

    const recent = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM newsletter_subscribers WHERE ip_hash = ?1 AND created_at >= ?2',
    )
      .bind(ipHash, oneHourAgoIso)
      .first<{ cnt: number }>();

    if (Number(recent?.cnt ?? 0) >= MAX_NEW_PER_HOUR_PER_IP) {
      return json({ ok: false, error: 'RATE_LIMITED' }, 429);
    }

    await env.DB.prepare(
      `INSERT INTO newsletter_subscribers (email, source, status, ip_hash, user_agent, created_at, updated_at)
       VALUES (?1, ?2, 'active', ?3, ?4, ?5, ?5)
       ON CONFLICT(email) DO UPDATE SET updated_at = excluded.updated_at, status = 'active'`,
    )
      .bind(email, source, ipHash, ua, nowIso)
      .run();

    const welcomeEmailSent = await sendWelcomeEmail(env, email);
    return json({ ok: true, alreadySubscribed: false, welcomeEmailSent }, 200);
  } catch {
    return json({ ok: false, error: 'STORAGE_ERROR' }, 500);
  }
}

export async function onRequestGet(): Promise<Response> {
  return json({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
}
