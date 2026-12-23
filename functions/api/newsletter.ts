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
}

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

    return json({ ok: true, alreadySubscribed: false }, 200);
  } catch {
    return json({ ok: false, error: 'STORAGE_ERROR' }, 500);
  }
}

export async function onRequestGet(): Promise<Response> {
  return json({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405);
}
