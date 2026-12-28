/**
 * PaidAppHunt — Scoped Alert Subscription Endpoint (Cloudflare Pages Function + D1).
 *
 * POST /api/subscribe
 *   Body: { email: string, scope_type?: 'weekly' | 'app' | 'category', scope_value?: string, website?: string }
 *   - `website` is a honeypot (non-empty -> silent 200 without touching D1).
 *   - Soft rate cap: <= 10 new subscriptions / hour per hashed IP via D1 `alert_subscriptions`.
 *   - Generates CSPRNG `unsub_token` for token-based RFC 8058 unsubscribe.
 *   - Idempotent: re-submitting an active `(email, scope_type, scope_value)` returns 200 `alreadySubscribed: true`.
 *   - Mirrors `'weekly'` subscriptions into `newsletter_subscribers` (tolerating schema differences).
 *   - Sends confirmation/welcome email via Resend when `env.RESEND_API_KEY` is configured.
 * GET /api/subscribe -> 405 (never exposes subscriber emails).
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
  RESEND_API_KEY?: string;
}

type ScopeType = 'weekly' | 'app' | 'category';

const SITE_URL = 'https://paidapphunt.com';
const FROM_EMAIL = 'PaidAppHunt <newsletter@paidapphunt.com>';
const CONTACT_EMAIL = 'submit@paidapphunt.com';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const APP_ID_RE = /^\d{4,15}$/;
const CATEGORY_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ALLOWED_SCOPES: ReadonlySet<string> = new Set(['weekly', 'app', 'category']);

const MAX_EMAIL_LEN = 254;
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

function randomHexToken(bytesLen = 24): string {
  const buf = new Uint8Array(bytesLen);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseScope(
  rawType: unknown,
  rawValue: unknown,
): { ok: true; scopeType: ScopeType; scopeValue: string } | { ok: false; error: string } {
  const t = rawType === undefined || rawType === null || rawType === '' ? 'weekly' : rawType;
  if (typeof t !== 'string' || !ALLOWED_SCOPES.has(t.trim().toLowerCase())) {
    return { ok: false, error: 'INVALID_SCOPE_TYPE' };
  }
  const scopeType = t.trim().toLowerCase() as ScopeType;

  if (scopeType === 'weekly') {
    return { ok: true, scopeType, scopeValue: '' };
  }

  const val = typeof rawValue === 'string' ? rawValue.trim().toLowerCase() : '';
  if (scopeType === 'app') {
    if (!APP_ID_RE.test(val)) return { ok: false, error: 'INVALID_SCOPE_VALUE' };
    return { ok: true, scopeType, scopeValue: val };
  }

  if (!CATEGORY_RE.test(val)) return { ok: false, error: 'INVALID_SCOPE_VALUE' };
  return { ok: true, scopeType, scopeValue: val };
}

function describeScope(scopeType: ScopeType, scopeValue: string): {
  subject: string;
  heading: string;
  bodyText: string;
  ctaUrl: string;
  ctaLabel: string;
} {
  if (scopeType === 'app') {
    return {
      subject: `已开启 App #${scopeValue} 榜单与价格提醒 · PaidAppHunt`,
      heading: `已开启 App #${scopeValue} 异动提醒`,
      bodyText: `我们会在 App Store 付费榜中追踪 #${scopeValue} 的排名与价格变动，有重要异动时第一时间通知你（无广告、不刷屏）。`,
      ctaUrl: `${SITE_URL}/app/${scopeValue}/`,
      ctaLabel: '查看应用档案',
    };
  }
  if (scopeType === 'category') {
    return {
      subject: `已订阅「${scopeValue}」分类榜提醒 · PaidAppHunt`,
      heading: `已订阅「${scopeValue}」分类榜提醒`,
      bodyText: `当该分类的全球 App Store 付费榜出现值得关注的新品或大幅异动时，我们会发送简报通知你（无广告、不刷屏）。`,
      ctaUrl: `${SITE_URL}/`,
      ctaLabel: '浏览全球付费榜',
    };
  }
  return {
    subject: '欢迎订阅 PaidAppHunt 每周付费榜情报',
    heading: '欢迎订阅 PaidAppHunt 周报',
    bodyText: '每周我们会同步 40 国 App Store 付费榜异动、独立开发者新品上榜观察与深度拆解文章（纯干货、无广告）。',
    ctaUrl: `${SITE_URL}/teardown/`,
    ctaLabel: '阅读深度拆解',
  };
}

async function sendConfirmationEmail(
  env: Env,
  email: string,
  scopeType: ScopeType,
  scopeValue: string,
  unsubToken: string,
): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false;

  const unsubUrl = `${SITE_URL}/api/unsubscribe?token=${encodeURIComponent(unsubToken)}`;
  const copy = describeScope(scopeType, scopeValue);
  const safeUnsub = escapeHtml(unsubUrl);
  const safeHeading = escapeHtml(copy.heading);
  const safeBody = escapeHtml(copy.bodyText);
  const safeCtaUrl = escapeHtml(copy.ctaUrl);
  const safeCtaLabel = escapeHtml(copy.ctaLabel);

  const text = [
    copy.heading,
    '',
    copy.bodyText,
    `${copy.ctaLabel}：${copy.ctaUrl}`,
    `浏览全球榜单：${SITE_URL}/`,
    '',
    `如需退订，请点击：${unsubUrl}`,
    `联系我们：${CONTACT_EMAIL}`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="zh-CN"><body style="font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#111827;padding:24px;max-width:560px;">
  <h1 style="font-size:20px;margin:0 0 12px;">${safeHeading}</h1>
  <p>${safeBody}</p>
  <p style="margin:22px 0;">
    <a href="${safeCtaUrl}" style="background:#0f172a;color:#ffffff;padding:11px 18px;border-radius:6px;text-decoration:none;display:inline-block;margin-right:8px;">${safeCtaLabel}</a>
    <a href="${SITE_URL}/" style="background:#f1f5f9;color:#0f172a;padding:11px 18px;border-radius:6px;text-decoration:none;display:inline-block;">查看全球付费榜</a>
  </p>
  <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0;" />
  <p style="font-size:12px;color:#6b7280;">
    PaidAppHunt · <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> · <a href="${safeUnsub}">一键退订</a>
  </p>
</body></html>`;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'User-Agent': 'PaidAppHunt-Alerts/1.0',
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        reply_to: CONTACT_EMAIL,
        to: [email],
        subject: copy.subject,
        text,
        html,
        headers: {
          'List-Unsubscribe': `<${unsubUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function mirrorWeeklySubscriber(
  db: D1DatabaseLike,
  email: string,
  ipHash: string,
  ua: string,
  nowIso: string,
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO newsletter_subscribers (email, source, status, ip_hash, user_agent, created_at, updated_at)
         VALUES (?1, 'paidapphunt-subscribe', 'active', ?2, ?3, ?4, ?4)
         ON CONFLICT(email) DO UPDATE SET updated_at = excluded.updated_at, status = 'active'`,
      )
      .bind(email, ipHash, ua, nowIso)
      .run();
  } catch {
    // Gently ignore if newsletter_subscribers is missing or uses a different schema.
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
    if (raw.length > 4096) return json({ ok: false, error: 'PAYLOAD_TOO_LARGE' }, 413);
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ ok: false, error: 'INVALID_JSON' }, 400);
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: 'INVALID_JSON' }, 400);
  }

  // Honeypot trap: silent 200 without touching D1.
  if (typeof payload.website === 'string' && payload.website.trim() !== '') {
    return json({ ok: true, alreadySubscribed: false }, 200);
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  if (!email || email.length > MAX_EMAIL_LEN || !EMAIL_RE.test(email)) {
    return json({ ok: false, error: 'INVALID_EMAIL' }, 400);
  }

  const scope = parseScope(payload.scope_type, payload.scope_value);
  if (!scope.ok) {
    return json({ ok: false, error: scope.error }, 400);
  }
  const { scopeType, scopeValue } = scope;

  const rawIp = request.headers.get('cf-connecting-ip') || 'unknown';
  const ipHash = await sha256Short(`pah-sub:${rawIp}`);
  const ua = (request.headers.get('user-agent') || '').slice(0, 120);
  const nowIso = new Date().toISOString();
  const oneHourAgoIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  try {
    const existing = await env.DB.prepare(
      `SELECT id, status, unsub_token FROM alert_subscriptions
       WHERE email = ?1 AND scope_type = ?2 AND scope_value = ?3 LIMIT 1`,
    )
      .bind(email, scopeType, scopeValue)
      .first<{ id: number; status: string; unsub_token: string }>();

    if (existing) {
      await env.DB.prepare(
        `UPDATE alert_subscriptions SET status = 'active', updated_at = ?1 WHERE id = ?2`,
      )
        .bind(nowIso, existing.id)
        .run();

      if (scopeType === 'weekly') {
        await mirrorWeeklySubscriber(env.DB, email, ipHash, ua, nowIso);
      }

      if (existing.status === 'active') {
        return json(
          {
            ok: true,
            alreadySubscribed: true,
            scopeType,
            scopeValue,
          },
          200,
        );
      }

      const token = existing.unsub_token || randomHexToken(24);
      const welcomeEmailSent = await sendConfirmationEmail(env, email, scopeType, scopeValue, token);
      return json(
        {
          ok: true,
          alreadySubscribed: false,
          reactivated: true,
          scopeType,
          scopeValue,
          welcomeEmailSent,
        },
        200,
      );
    }

    const recent = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM alert_subscriptions WHERE ip_hash = ?1 AND created_at >= ?2`,
    )
      .bind(ipHash, oneHourAgoIso)
      .first<{ cnt: number }>();

    if (Number(recent?.cnt ?? 0) >= MAX_NEW_PER_HOUR_PER_IP) {
      return json({ ok: false, error: 'RATE_LIMITED' }, 429);
    }

    const unsubToken = randomHexToken(24);
    await env.DB.prepare(
      `INSERT INTO alert_subscriptions
         (email, scope_type, scope_value, status, verify_token, unsub_token, ip_hash, created_at, updated_at)
       VALUES (?1, ?2, ?3, 'active', NULL, ?4, ?5, ?6, ?6)
       ON CONFLICT(email, scope_type, scope_value)
       DO UPDATE SET status = 'active', updated_at = excluded.updated_at`,
    )
      .bind(email, scopeType, scopeValue, unsubToken, ipHash, nowIso)
      .run();

    if (scopeType === 'weekly') {
      await mirrorWeeklySubscriber(env.DB, email, ipHash, ua, nowIso);
    }

    const welcomeEmailSent = await sendConfirmationEmail(
      env,
      email,
      scopeType,
      scopeValue,
      unsubToken,
    );

    return json(
      {
        ok: true,
        alreadySubscribed: false,
        scopeType,
        scopeValue,
        welcomeEmailSent,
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
