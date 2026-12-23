/**
 * PaidAppHunt — Signed One-Click Newsletter Unsubscribe Endpoint (RFC 8058 + Browser Link).
 *
 * Supports:
 *   GET  /api/unsubscribe?email=<addr>&sig=<hmac-sha256-hex>
 *   POST /api/unsubscribe?email=<addr>&sig=<hmac-sha256-hex>  (List-Unsubscribe=One-Click)
 */

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  run(): Promise<{ success?: boolean; meta?: { changes?: number } }>;
}

interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
}

interface Env {
  DB?: D1DatabaseLike;
  NEWSLETTER_UNSUB_SECRET?: string;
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

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function htmlPage(title: string, body: string, status = 200): Response {
  return new Response(
    `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${title}</title></head><body style="font-family:system-ui,-apple-system,sans-serif;background:#090d14;color:#f0f4fa;padding:48px 20px;display:flex;justify-content:center;"><main style="max-width:460px;width:100%;background:#111827;border:1px solid #1f2937;border-radius:12px;padding:28px;"><h1 style="font-size:20px;margin:0 0 12px;">${title}</h1><p style="color:#94a3b8;line-height:1.6;margin:0 0 20px;">${body}</p><a href="https://paidapphunt.com/" style="color:#38bdf8;text-decoration:none;">← 返回 PaidAppHunt</a></main></body></html>`,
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

async function handleUnsubscribe(request: Request, env: Env): Promise<Response> {
  if (!env.DB || !env.NEWSLETTER_UNSUB_SECRET || env.NEWSLETTER_UNSUB_SECRET.length < 16) {
    return htmlPage('暂时无法退订', '服务配置未就绪，请稍后再试或发信至 submit@paidapphunt.icu。', 503);
  }

  const url = new URL(request.url);
  const email = (url.searchParams.get('email') || '').trim().toLowerCase();
  const sig = (url.searchParams.get('sig') || '').trim().toLowerCase();

  if (!email || !/^[a-f0-9]{64}$/.test(sig)) {
    return htmlPage('链接无效', '该退订链接缺少有效签名参数。', 403);
  }

  const expected = await signUnsubscribe(email, env.NEWSLETTER_UNSUB_SECRET);
  if (!timingSafeHexEqual(expected, sig)) {
    return htmlPage('链接验证失败', '退订签名无效或已过期，请联系 submit@paidapphunt.icu。', 403);
  }

  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE newsletter_subscribers SET status = 'unsubscribed', updated_at = ?1 WHERE email = ?2`,
  )
    .bind(nowIso, email)
    .run();

  if (request.method === 'POST') {
    return new Response(JSON.stringify({ ok: true, status: 'unsubscribed' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  return htmlPage('已成功退订', '你不会再收到 PaidAppHunt 的每周付费榜周报。随时可以回到首页重新订阅。', 200);
}

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  return handleUnsubscribe(context.request, context.env);
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  return handleUnsubscribe(context.request, context.env);
}
