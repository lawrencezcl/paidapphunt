/**
 * PaidAppHunt — Signed & Token-Based One-Click Unsubscribe Endpoint (RFC 8058 + Browser Link).
 *
 * Supports:
 *   GET/POST /api/unsubscribe?token=<hex>                      (alert_subscriptions unsub_token)
 *   GET/POST /api/unsubscribe?email=<addr>&sig=<hmac-sha256>   (legacy newsletter HMAC flow)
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
  NEWSLETTER_UNSUB_SECRET?: string;
}

const TOKEN_RE = /^[a-f0-9]{32,128}$/;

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

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function htmlPage(title: string, body: string, status = 200): Response {
  return new Response(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escapeHtml(title)}</title></head><body style="font-family:system-ui,-apple-system,sans-serif;background:#090d14;color:#f0f4fa;padding:48px 20px;display:flex;justify-content:center;"><main style="max-width:460px;width:100%;background:#111827;border:1px solid #1f2937;border-radius:12px;padding:28px;"><h1 style="font-size:20px;margin:0 0 12px;">${escapeHtml(title)}</h1><p style="color:#94a3b8;line-height:1.6;margin:0 0 20px;">${escapeHtml(body)}</p><a href="https://paidapphunt.com/" style="color:#38bdf8;text-decoration:none;">← 返回 PaidAppHunt</a></main></body></html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      },
    },
  );
}

async function handleTokenUnsubscribe(request: Request, env: Env, rawToken: string): Promise<Response> {
  if (!env.DB) {
    return request.method === 'POST'
      ? jsonResponse({ ok: false, error: 'DB_NOT_CONFIGURED' }, 503)
      : htmlPage('暂时无法退订', '服务配置未就绪，请稍后再试或发信至 submit@paidapphunt.com。', 503);
  }

  const token = rawToken.trim().toLowerCase();
  if (!TOKEN_RE.test(token)) {
    return request.method === 'POST'
      ? jsonResponse({ ok: false, error: 'INVALID_TOKEN' }, 403)
      : htmlPage('链接无效', '该退订链接包含无效的令牌参数。', 403);
  }

  try {
    const row = await env.DB.prepare(
      `SELECT id, email, scope_type, scope_value FROM alert_subscriptions WHERE unsub_token = ?1 LIMIT 1`,
    )
      .bind(token)
      .first<{ id: number; email: string; scope_type: string; scope_value: string }>();

    if (!row) {
      return request.method === 'POST'
        ? jsonResponse({ ok: false, error: 'TOKEN_NOT_FOUND' }, 404)
        : htmlPage('未找到订阅记录', '该退订链接无效、已失效或对应订阅不存在。', 404);
    }

    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE alert_subscriptions SET status = 'unsubscribed', updated_at = ?1 WHERE id = ?2`,
    )
      .bind(nowIso, row.id)
      .run();

    if (row.scope_type === 'weekly' && row.email) {
      try {
        await env.DB.prepare(
          `UPDATE newsletter_subscribers SET status = 'unsubscribed', updated_at = ?1 WHERE email = ?2`,
        )
          .bind(nowIso, row.email.trim().toLowerCase())
          .run();
      } catch {
        // Gently ignore if legacy table is absent or differs.
      }
    }

    if (request.method === 'POST') {
      return jsonResponse(
        {
          ok: true,
          status: 'unsubscribed',
          scopeType: row.scope_type,
          scopeValue: row.scope_value,
        },
        200,
      );
    }

    const desc =
      row.scope_type === 'app'
        ? `你已取消订阅 App #${row.scope_value} 的异动提醒。`
        : row.scope_type === 'category'
          ? `你已取消订阅「${row.scope_value}」分类榜提醒。`
          : '你不会再收到 PaidAppHunt 的每周付费榜周报。随时可以回到首页重新订阅。';

    return htmlPage('已成功退订', desc, 200);
  } catch {
    return request.method === 'POST'
      ? jsonResponse({ ok: false, error: 'STORAGE_ERROR' }, 500)
      : htmlPage('暂时无法退订', '处理退订请求时出现异常，请稍后再试或联系 submit@paidapphunt.com。', 500);
  }
}

async function handleUnsubscribe(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (url.searchParams.has('token')) {
    return handleTokenUnsubscribe(request, env, url.searchParams.get('token') || '');
  }

  if (!env.DB || !env.NEWSLETTER_UNSUB_SECRET || env.NEWSLETTER_UNSUB_SECRET.length < 16) {
    return request.method === 'POST'
      ? jsonResponse({ ok: false, error: 'SERVICE_UNAVAILABLE' }, 503)
      : htmlPage('暂时无法退订', '服务配置未就绪，请稍后再试或发信至 submit@paidapphunt.com。', 503);
  }

  const email = (url.searchParams.get('email') || '').trim().toLowerCase();
  const sig = (url.searchParams.get('sig') || '').trim().toLowerCase();

  if (!email || !/^[a-f0-9]{64}$/.test(sig)) {
    return request.method === 'POST'
      ? jsonResponse({ ok: false, error: 'INVALID_SIGNATURE' }, 403)
      : htmlPage('链接无效', '该退订链接缺少有效签名参数。', 403);
  }

  const expected = await signUnsubscribe(email, env.NEWSLETTER_UNSUB_SECRET);
  if (!timingSafeHexEqual(expected, sig)) {
    return request.method === 'POST'
      ? jsonResponse({ ok: false, error: 'INVALID_SIGNATURE' }, 403)
      : htmlPage('链接验证失败', '退订签名无效或已过期，请联系 submit@paidapphunt.com。', 403);
  }

  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE newsletter_subscribers SET status = 'unsubscribed', updated_at = ?1 WHERE email = ?2`,
  )
    .bind(nowIso, email)
    .run();

  if (request.method === 'POST') {
    return jsonResponse({ ok: true, status: 'unsubscribed' }, 200);
  }
  return htmlPage('已成功退订', '你不会再收到 PaidAppHunt 的每周付费榜周报。随时可以回到首页重新订阅。', 200);
}

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  return handleUnsubscribe(context.request, context.env);
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  return handleUnsubscribe(context.request, context.env);
}
