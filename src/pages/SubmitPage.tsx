import { Check, Copy, ExternalLink, ShieldCheck, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CONTACT_EMAIL, siteUrl, submitCheckoutUrl, submitPriceUsd } from '../lib/monetize';
import type { Locale } from '../types';

/**
 * PAH-F04: Direct API submission flow (`POST /api/submit`) with dynamic
 * App Store ID badge snippet preview, optional backlink verification boost,
 * honeypot spam protection, and optional lazy-loaded Cloudflare Turnstile.
 */

interface SubmitApiResponse {
  ok?: boolean;
  priorityTier?: 'accelerated' | 'normal' | string;
  backlinkVerified?: boolean;
  submissionId?: string | number;
  id?: string | number;
  appId?: string;
  appName?: string;
  error?: string;
  code?: string;
  message?: string;
}

interface TurnstileRenderOptions {
  sitekey: string;
  theme?: 'auto' | 'light' | 'dark';
  callback: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
}

interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove?: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const STORE_ID_RE = /id(\d{4,15})/;
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let turnstileLoadPromise: Promise<TurnstileApi | null> | null = null;

function getTurnstileSitekey(): string | undefined {
  const v = import.meta.env.VITE_TURNSTILE_SITEKEY;
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
}

function loadTurnstileScript(): Promise<TurnstileApi | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (turnstileLoadPromise) return turnstileLoadPromise;

  turnstileLoadPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TURNSTILE_SCRIPT_SRC}"]`,
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(window.turnstile ?? null), { once: true });
      existing.addEventListener('error', () => resolve(null), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.turnstile ?? null);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
  });

  return turnstileLoadPromise;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function buildBadgeSnippet(baseUrl: string, storeId: string | null): string {
  const idPart = storeId || '<id>';
  return `<a href="${baseUrl}/app/${idPart}/"><img src="${baseUrl}/api/badge/${idPart}.svg?type=featured&theme=auto" alt="Featured on PaidAppHunt" /></a>`;
}

export default function SubmitPage({ locale, onBack }: { locale: Locale; onBack: () => void }) {
  const zh = locale === 'zh';
  const baseUrl = useMemo(() => siteUrl(), []);
  const turnstileSitekey = useMemo(() => getTurnstileSitekey(), []);
  const [checkoutUrl] = useState<string | undefined>(() => submitCheckoutUrl());
  const price = submitPriceUsd();
  const paidEnabled = Boolean(checkoutUrl && price !== null);

  const [appUrl, setAppUrl] = useState('');
  const [makerEmail, setMakerEmail] = useState('');
  const [backlinkUrl, setBacklinkUrl] = useState('');
  const [note, setNote] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileLoadFailed, setTurnstileLoadFailed] = useState(false);

  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [badgePreviewError, setBadgePreviewError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<{ kind: '429' | '400' | 'validation' | 'network'; message: string } | null>(null);
  const [successState, setSuccessState] = useState<{
    priorityTier: 'accelerated' | 'normal';
    backlinkVerified: boolean;
    appName?: string;
    appId?: string;
    submissionId?: string | number;
  } | null>(null);

  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  const extractedStoreId = useMemo(() => {
    const match = STORE_ID_RE.exec(appUrl);
    return match ? match[1] : null;
  }, [appUrl]);

  useEffect(() => {
    setBadgePreviewError(false);
  }, [extractedStoreId]);

  const badgeSnippet = useMemo(
    () => buildBadgeSnippet(baseUrl, extractedStoreId),
    [baseUrl, extractedStoreId],
  );

  // Lazy-load & render Cloudflare Turnstile only when VITE_TURNSTILE_SITEKEY is configured.
  useEffect(() => {
    if (!turnstileSitekey || successState) return;
    let cancelled = false;

    void loadTurnstileScript().then((api) => {
      if (cancelled || !turnstileContainerRef.current) return;
      if (!api) {
        setTurnstileLoadFailed(true);
        return;
      }
      if (turnstileWidgetIdRef.current !== null) return;
      try {
        turnstileWidgetIdRef.current = api.render(turnstileContainerRef.current, {
          sitekey: turnstileSitekey,
          theme: 'auto',
          callback: (token: string) => {
            if (!cancelled) {
              setTurnstileToken(token);
              setErrorState((prev) => (prev?.kind === 'validation' ? null : prev));
            }
          },
          'expired-callback': () => {
            if (!cancelled) setTurnstileToken('');
          },
          'error-callback': () => {
            if (!cancelled) setTurnstileToken('');
          },
        });
      } catch {
        if (!cancelled) setTurnstileLoadFailed(true);
      }
    });

    return () => {
      cancelled = true;
      if (turnstileWidgetIdRef.current !== null && window.turnstile?.remove) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore cleanup errors
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [turnstileSitekey, successState]);

  const resetTurnstile = () => {
    setTurnstileToken('');
    if (turnstileWidgetIdRef.current !== null && window.turnstile?.reset) {
      try {
        window.turnstile.reset(turnstileWidgetIdRef.current);
      } catch {
        // ignore reset errors
      }
    }
  };

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(badgeSnippet);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = badgeSnippet;
      ta.setAttribute('readonly', 'true');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore fallback copy errors
      }
      ta.remove();
    }
    setCopiedSnippet(true);
    window.setTimeout(() => setCopiedSnippet(false), 1800);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorState(null);

    const trimmedUrl = appUrl.trim();
    const trimmedEmail = makerEmail.trim();
    const trimmedBacklink = backlinkUrl.trim();
    const trimmedNote = note.trim();

    if (!trimmedUrl || !STORE_ID_RE.test(trimmedUrl)) {
      setErrorState({
        kind: 'validation',
        message: zh
          ? '请填写包含 id 数字的完整 App Store 链接，例如 https://apps.apple.com/us/app/things-3/id904237743。'
          : 'Please enter a full App Store URL containing an id number, e.g. https://apps.apple.com/us/app/things-3/id904237743.',
      });
      return;
    }

    if (!EMAIL_RE.test(trimmedEmail)) {
      setErrorState({
        kind: 'validation',
        message: zh ? '请填写有效的开发者联系邮箱。' : 'Please enter a valid maker email address.',
      });
      return;
    }

    if (trimmedBacklink && !isValidHttpUrl(trimmedBacklink)) {
      setErrorState({
        kind: 'validation',
        message: zh
          ? '反链页面 URL 必须以 https:// 或 http:// 开头。'
          : 'Backlink URL must start with https:// or http://.',
      });
      return;
    }

    if (turnstileSitekey && !turnstileLoadFailed && !turnstileToken) {
      setErrorState({
        kind: 'validation',
        message: zh
          ? '请先完成 Cloudflare 人机验证后再提交。'
          : 'Please complete the Turnstile verification check before submitting.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app_url: trimmedUrl,
          maker_email: trimmedEmail,
          backlink_url: trimmedBacklink,
          note: trimmedNote,
          turnstile_token: turnstileToken,
          website: honeypot,
        }),
      });

      let data: SubmitApiResponse = {};
      try {
        data = (await res.json()) as SubmitApiResponse;
      } catch {
        data = {};
      }

      if (res.status === 429) {
        resetTurnstile();
        setErrorState({
          kind: '429',
          message: zh
            ? '提交过于频繁：每个来源 24 小时内最多提交 2 次，请明日再试。'
            : 'Rate limit reached: maximum 2 submissions per 24 hours. Please try again tomorrow.',
        });
        return;
      }

      if (res.status === 400) {
        resetTurnstile();
        const errCode = (data.code || data.error || '').toUpperCase();
        let message = zh
          ? '提交信息有误，请检查 App Store 链接、邮箱与反链 URL 后重试。'
          : 'Invalid submission details. Please check your App Store URL, email, and backlink URL.';

        if (errCode === 'APP_NOT_FOUND') {
          message = zh
            ? '未在 Apple App Store 找到该应用（APP_NOT_FOUND），请确认链接与区域 storefront 是否正确且已上架。'
            : 'App not found on the Apple App Store (APP_NOT_FOUND). Please verify the link and confirm the app is live.';
        } else if (errCode === 'INVALID_EMAIL') {
          message = zh ? '邮箱格式无效，请重新填写。' : 'Invalid email address format.';
        } else if (errCode === 'INVALID_APP_URL' || errCode === 'INVALID_APP_ID') {
          message = zh
            ? 'App Store 链接格式无效，请使用包含 /id数字 的官方商店链接。'
            : 'Invalid App Store URL. Please use an official store link containing /id<digits>.';
        } else if (errCode === 'INVALID_BACKLINK_URL') {
          message = zh ? '反链页面 URL 格式无效，请填写可公开访问的 https:// 链接。' : 'Invalid backlink URL. Please use a publicly accessible https:// URL.';
        } else if (errCode === 'TURNSTILE_FAILED' || errCode === 'CAPTCHA_FAILED') {
          message = zh ? '人机验证未通过，请重新勾选 Turnstile 后再次提交。' : 'Turnstile verification failed. Please retry the check and submit again.';
        } else if (data.message) {
          message = data.message;
        }

        setErrorState({ kind: '400', message });
        return;
      }

      if (!res.ok) {
        resetTurnstile();
        setErrorState({
          kind: 'network',
          message: zh
            ? `服务暂时异常（HTTP ${res.status}），请稍后重试。`
            : `Submission service error (HTTP ${res.status}). Please try again shortly.`,
        });
        return;
      }

      const tier = data.priorityTier === 'accelerated' ? 'accelerated' : 'normal';
      setSuccessState({
        priorityTier: tier,
        backlinkVerified: Boolean(data.backlinkVerified || tier === 'accelerated'),
        appName: data.appName,
        appId: data.appId || extractedStoreId || undefined,
        submissionId: data.submissionId ?? data.id,
      });
    } catch {
      resetTurnstile();
      setErrorState({
        kind: 'network',
        message: zh
          ? '网络连接失败，无法到达 /api/submit，请检查网络后重试。'
          : 'Network error reaching /api/submit. Please check your connection and retry.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setSuccessState(null);
    setErrorState(null);
    setAppUrl('');
    setBacklinkUrl('');
    setNote('');
    setTurnstileToken('');
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 space-y-8">
      <header className="space-y-3">
        <button
          type="button"
          onClick={onBack}
          className="text-xs font-medium cursor-pointer hover:opacity-80"
          style={{ color: 'var(--fg-muted)' }}
        >
          ← {zh ? '返回 PaidAppHunt' : 'Back to PaidAppHunt'}
        </button>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight" style={{ color: 'var(--fg)' }}>
          {zh ? '提交你的付费 App' : 'Submit your paid app'}
        </h1>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
          {zh
            ? 'PaidAppHunt 每天追踪 40 国 App Store 付费榜与定价锚点。直接在线提交即可进入审核队列；在官网或 GitHub README 挂上认证徽章并填写反链地址，可自动触发加速审核。'
            : 'PaidAppHunt tracks 40-country App Store paid charts and pricing anchors daily. Submit directly into our review queue below — add the PaidAppHunt badge to your site or GitHub README to trigger automatic accelerated verification.'}
        </p>
      </header>

      {/* Queue benefits summary */}
      <section
        className="rounded-2xl border p-5 space-y-3"
        style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)' }}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-sm font-bold" style={{ color: 'var(--fg)' }}>
            {zh ? '免费在线提交 · 挂徽章自动加速' : 'Free Direct Queue · Badge Acceleration'}
          </h2>
          <div className="font-mono-num text-xl font-extrabold" style={{ color: 'var(--accent)' }}>
            {zh ? '免费队列' : 'Free Queue'}
          </div>
        </div>
        <ul className="space-y-1.5 text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
          {(zh
            ? [
                '提交直连 /api/submit，自动校验 App Store 元数据并入队',
                '挂上 PaidAppHunt SVG 徽章后填写 backlink_url，触发自动反链验证',
                '验证通过即享：加速审核队列 + Maker 认证徽章 + 周报摘要推荐',
                '防刷限制：每个来源 24 小时内最多提交 2 次',
              ]
            : [
                'Direct /api/submit pipeline with automatic App Store verification',
                'Hang our SVG badge & include backlink_url for auto backlink verification',
                'Verified makers unlock: accelerated review queue + Maker badge + weekly digest inclusion',
                'Fair-use limit: max 2 submissions per 24 hours',
              ]
          ).map((f) => (
            <li key={f} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: 'var(--accent)' }} />
              {f}
            </li>
          ))}
        </ul>
      </section>

      {/* Success state */}
      {successState ? (
        <section
          className="rounded-2xl border p-6 space-y-4"
          style={{
            borderColor:
              successState.priorityTier === 'accelerated'
                ? 'color-mix(in srgb, var(--good) 45%, transparent)'
                : 'color-mix(in srgb, var(--cool) 40%, transparent)',
            background:
              successState.priorityTier === 'accelerated'
                ? 'color-mix(in srgb, var(--good) 8%, transparent)'
                : 'color-mix(in srgb, var(--cool) 8%, transparent)',
          }}
        >
          <div className="flex items-start gap-3">
            {successState.priorityTier === 'accelerated' ? (
              <ShieldCheck className="h-6 w-6 shrink-0 mt-0.5" style={{ color: 'var(--good)' }} />
            ) : (
              <Sparkles className="h-6 w-6 shrink-0 mt-0.5" style={{ color: 'var(--cool)' }} />
            )}
            <div className="space-y-2 min-w-0">
              <h2 className="text-base font-bold" style={{ color: 'var(--fg)' }}>
                {successState.priorityTier === 'accelerated'
                  ? zh
                    ? '已进入加速审核队列（反链已验证）'
                    : 'Submitted to Accelerated Queue (Backlink Verified)'
                  : zh
                    ? '已成功进入标准审核队列'
                    : 'Submitted to Standard Review Queue'}
              </h2>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                {successState.priorityTier === 'accelerated'
                  ? zh
                    ? '系统已检测到有效的 PaidAppHunt 徽章反链：你的应用已优先排入加速审核队列，审核通过后将获得 Maker 认证徽章并纳入每周精选摘要候选。'
                    : 'We verified your PaidAppHunt badge backlink! Your app is fast-tracked into the accelerated review queue, eligible for the Maker verified badge and weekly digest inclusion.'
                  : zh
                    ? '我们已收到你的提交信息并加入免费人工审核队列。如果你稍后在官网或 GitHub README 挂上下方徽章，可提升审核与收录曝光优先级。'
                    : 'Your app is now in the standard review queue. You can still embed the badge below on your site or GitHub README to boost future visibility and verification.'}
              </p>
              <div className="flex flex-wrap gap-2 text-[11px] font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                {successState.appName && (
                  <span className="rounded-md border px-2 py-0.5" style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}>
                    {successState.appName}
                  </span>
                )}
                {successState.appId && (
                  <span className="rounded-md border px-2 py-0.5" style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}>
                    ID {successState.appId}
                  </span>
                )}
                {successState.submissionId !== undefined && (
                  <span className="rounded-md border px-2 py-0.5" style={{ borderColor: 'var(--border)', background: 'var(--surface-solid)' }}>
                    #{successState.submissionId}
                  </span>
                )}
                <span
                  className="rounded-md px-2 py-0.5 font-semibold"
                  style={{
                    background:
                      successState.priorityTier === 'accelerated'
                        ? 'color-mix(in srgb, var(--good) 18%, transparent)'
                        : 'color-mix(in srgb, var(--cool) 18%, transparent)',
                    color: successState.priorityTier === 'accelerated' ? 'var(--good)' : 'var(--cool)',
                  }}
                >
                  {successState.priorityTier === 'accelerated' ? 'priority: accelerated' : 'priority: normal'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            {successState.appId && (
              <a
                href={`/app/${encodeURIComponent(successState.appId)}/`}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold hover:opacity-90"
                style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {zh ? '查看应用页' : 'View app page'}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer hover:opacity-85"
              style={{ borderColor: 'var(--border-strong)', background: 'var(--surface)', color: 'var(--fg)' }}
            >
              {zh ? '继续提交其他 App' : 'Submit another app'}
            </button>
          </div>
        </section>
      ) : (
        /* Submission Form */
        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* Honeypot anti-spam field */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="hidden"
          />

          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="flex items-center justify-between gap-2 text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                <span>{zh ? 'App Store 链接 *' : 'App Store URL *'}</span>
                {extractedStoreId && (
                  <span className="font-mono-num text-[11px] font-semibold" style={{ color: 'var(--good)' }}>
                    {zh ? `已识别 ID: ${extractedStoreId}` : `Detected ID: ${extractedStoreId}`}
                  </span>
                )}
              </span>
              <input
                type="url"
                name="app_url"
                required
                value={appUrl}
                onChange={(e) => {
                  setAppUrl(e.target.value);
                  if (errorState) setErrorState(null);
                }}
                placeholder="https://apps.apple.com/us/app/things-3/id904237743"
                className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:ring-1"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--surface)',
                  color: 'var(--fg)',
                }}
              />
              {appUrl.trim().length > 0 && !extractedStoreId && (
                <p className="text-[11px]" style={{ color: 'var(--hot)' }}>
                  {zh
                    ? '未识别到 App Store ID，请粘贴包含 /id数字 的完整链接（例如 /id904237743）。'
                    : 'No App Store ID detected. Include /id<digits> in the URL (e.g. /id904237743).'}
                </p>
              )}
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                {zh ? '开发者联系邮箱 *' : 'Maker email *'}
              </span>
              <input
                type="email"
                name="maker_email"
                required
                value={makerEmail}
                onChange={(e) => {
                  setMakerEmail(e.target.value);
                  if (errorState) setErrorState(null);
                }}
                placeholder={zh ? '审核进度与结果通知发往这里' : 'Review updates & verification results go here'}
                className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:ring-1"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--surface)',
                  color: 'var(--fg)',
                }}
              />
            </label>

            {/* Optional Backlink URL + Live Badge Preview */}
            <div
              className="rounded-2xl border p-4 space-y-3"
              style={{
                borderColor: backlinkUrl.trim()
                  ? 'color-mix(in srgb, var(--good) 40%, transparent)'
                  : 'var(--border)',
                background: 'var(--surface-solid)',
              }}
            >
              <label className="block space-y-1.5">
                <span className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
                  <span style={{ color: 'var(--fg)' }}>
                    {zh ? '反链验证地址（可选 · 加速审核）' : 'Backlink URL (Optional · Accelerated Review)'}
                  </span>
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                    style={{
                      background: 'color-mix(in srgb, var(--accent) 16%, transparent)',
                      color: 'var(--accent)',
                    }}
                  >
                    {zh ? '自动验证加速' : 'Auto-verified Boost'}
                  </span>
                </span>
                <input
                  type="url"
                  name="backlink_url"
                  value={backlinkUrl}
                  onChange={(e) => {
                    setBacklinkUrl(e.target.value);
                    if (errorState) setErrorState(null);
                  }}
                  placeholder={
                    zh
                      ? '例如 https://yourapp.com 或 https://github.com/you/repo'
                      : 'e.g. https://yourapp.com or https://github.com/you/repo'
                  }
                  className="w-full rounded-xl border px-3 py-2 text-sm outline-none focus:ring-1"
                  style={{
                    borderColor: 'var(--border-strong)',
                    background: 'var(--surface)',
                    color: 'var(--fg)',
                  }}
                />
              </label>

              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                {zh ? (
                  <>
                    在你的官网页脚或 GitHub README 挂载 PaidAppHunt SVG 徽章后填写页面链接，后端将自动抓取校验反链 →
                    <strong style={{ color: 'var(--fg)' }}> 加速审核队列 + Maker 认证徽章 + 每周周报摘要入选</strong>。
                  </>
                ) : (
                  <>
                    Embed the PaidAppHunt SVG badge on your website or GitHub README and paste that URL here to trigger automatic backlink verification →
                    <strong style={{ color: 'var(--fg)' }}> accelerated review queue + Maker verified badge + weekly digest inclusion</strong>.
                  </>
                )}
              </p>

              {/* Dynamic SVG badge preview */}
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>
                    {extractedStoreId
                      ? zh
                        ? `徽章实时预览（ID ${extractedStoreId}）`
                        : `Live badge preview (ID ${extractedStoreId})`
                      : zh
                        ? '徽章 HTML 代码模板（填写上方链接后自动填入 ID）'
                        : 'Badge HTML snippet (auto-fills ID from App Store URL)'}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySnippet}
                    className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium cursor-pointer hover:opacity-85"
                    style={{
                      borderColor: 'var(--border-strong)',
                      background: 'var(--surface-muted)',
                      color: copiedSnippet ? 'var(--good)' : 'var(--fg)',
                    }}
                  >
                    {copiedSnippet ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedSnippet ? (zh ? '已复制' : 'Copied') : (zh ? '复制代码' : 'Copy snippet')}
                  </button>
                </div>

                {extractedStoreId && !badgePreviewError && (
                  <div
                    className="flex items-center gap-3 rounded-xl border px-3 py-2.5"
                    style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)' }}
                  >
                    <img
                      src={`/api/badge/${extractedStoreId}.svg?type=featured&theme=auto`}
                      alt="Featured on PaidAppHunt"
                      className="h-8 w-auto"
                      onError={() => setBadgePreviewError(true)}
                    />
                    <span className="text-[11px] font-mono-num truncate" style={{ color: 'var(--fg-muted)' }}>
                      /api/badge/{extractedStoreId}.svg?type=featured&amp;theme=auto
                    </span>
                  </div>
                )}

                {extractedStoreId && badgePreviewError && (
                  <div
                    className="rounded-xl border border-dashed px-3 py-2 text-[11px]"
                    style={{ borderColor: 'var(--border-strong)', color: 'var(--fg-muted)' }}
                  >
                    {zh
                      ? `预览端点 /api/badge/${extractedStoreId}.svg 当前不可用（本地预览环境常见），上线部署后将自动渲染 SVG 徽章。`
                      : `Live preview for /api/badge/${extractedStoreId}.svg is unavailable in this environment; it renders dynamically in production.`}
                  </div>
                )}

                <pre
                  className="overflow-x-auto rounded-xl border p-2.5 text-[11px] leading-relaxed font-mono-num"
                  style={{
                    borderColor: 'var(--border)',
                    background: 'var(--surface-muted)',
                    color: 'var(--fg)',
                  }}
                >
                  <code>{badgeSnippet}</code>
                </pre>
              </div>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                {zh ? '备注 / 一句话亮点（可选）' : 'Note / One-line pitch (optional)'}
              </span>
              <textarea
                name="note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder={
                  zh
                    ? '定价策略、目标市场或为何值得被全球付费 App 研究者关注…'
                    : 'Pricing model, target markets, or why paid-app builders should study this app…'
                }
                className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:ring-1 resize-none"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--surface)',
                  color: 'var(--fg)',
                }}
              />
              <span className="block text-right text-[11px] font-mono-num" style={{ color: 'var(--fg-muted)' }}>
                {note.length}/500
              </span>
            </label>
          </div>

          {/* Optional Cloudflare Turnstile (rendered only when VITE_TURNSTILE_SITEKEY is set) */}
          {turnstileSitekey && (
            <div className="space-y-1.5">
              <div ref={turnstileContainerRef} />
              {turnstileLoadFailed && (
                <p className="text-[11px]" style={{ color: 'var(--hot)' }}>
                  {zh
                    ? 'Turnstile 脚本加载失败，若提交被拒请检查浏览器拦截设置后刷新页面。'
                    : 'Turnstile failed to load. If submission is rejected, check content blockers and refresh.'}
                </p>
              )}
            </div>
          )}

          {/* Error feedback */}
          {errorState && (
            <div
              role="alert"
              className="rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed"
              style={{
                borderColor:
                  errorState.kind === '429'
                    ? 'color-mix(in srgb, var(--hot) 45%, transparent)'
                    : 'color-mix(in srgb, var(--bad) 45%, transparent)',
                background:
                  errorState.kind === '429'
                    ? 'color-mix(in srgb, var(--hot) 10%, transparent)'
                    : 'color-mix(in srgb, var(--bad) 10%, transparent)',
                color: errorState.kind === '429' ? 'var(--hot)' : 'var(--bad)',
              }}
            >
              {errorState.message}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-bold cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {submitting
              ? zh
                ? '正在校验并提交…'
                : 'Verifying & submitting…'
              : backlinkUrl.trim()
                ? zh
                  ? '提交并验证反链加速'
                  : 'Submit & verify backlink boost'
                : zh
                  ? '提交至审核队列'
                  : 'Submit to review queue'}
          </button>

          {paidEnabled && checkoutUrl && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)', color: 'var(--fg-muted)' }}
            >
              <span>
                {zh
                  ? `需要人工加急置顶评审？可选付费快速通道（$${price} 一次性）`
                  : `Need priority sponsored review? Optional fast-track ($${price} one-time)`}
              </span>
              <a
                href={checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline whitespace-nowrap"
                style={{ color: 'var(--cool)' }}
              >
                {zh ? '前往付款 →' : 'Checkout →'}
              </a>
            </div>
          )}
        </form>
      )}

      {/* Fine print & tiny non-primary inquiry footnote */}
      <section
        className="space-y-2 border-t pt-5 text-[11px] leading-relaxed"
        style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
      >
        <p>
          {zh
            ? '自然上榜通道：我们每天自动抓取 40 国 App Store 付费榜单，进入榜单的应用会被自动收录。提交表单适合希望主动入队、校验徽章反链或申请深度拆解的独立开发者。'
            : 'Organic indexing: we crawl 40 App Store paid charts daily, so charting apps are indexed automatically. Use the form above to queue your app, verify a badge backlink, or request review.'}
        </p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            {zh
              ? `商务 / 定制拆解咨询：${CONTACT_EMAIL}`
              : `Partnerships / custom inquiries: ${CONTACT_EMAIL}`}
          </span>
          <a href="/brand/embed-badge.html" className="underline" style={{ color: 'var(--cool)' }}>
            {zh ? 'Embed Badge 指南' : 'Embed Badge Guide'}
          </a>
          <a href="/about/" className="underline" style={{ color: 'var(--cool)' }}>
            {zh ? '关于 / 隐私 / 免责' : 'About / Privacy / Disclaimer'}
          </a>
        </p>
      </section>
    </div>
  );
}
