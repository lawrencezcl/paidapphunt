import { useState } from 'react';
import { CONTACT_EMAIL, submitCheckoutUrl, submitPriceUsd } from '../lib/monetize';
import type { Locale } from '../types';

/**
 * PAH-04 (v2): paid submission flow. See src/lib/monetize.ts for the env
 * contract. The checkout link receives the submitted fields as URL params so
 * the payment provider metadata / success email can prefill them.
 */

interface SubmitForm {
  appName: string;
  storeId: string;
  email: string;
  pitch: string;
}

const INITIAL_FORM: SubmitForm = { appName: '', storeId: '', email: '', pitch: '' };

function buildPrefilledCheckoutUrl(checkoutUrl: string, form: SubmitForm): string {
  const url = new URL(checkoutUrl);
  const params: Array<[string, string]> = [
    ['app_name', form.appName],
    ['app_store_id', form.storeId],
    ['contact_email', form.email],
    ['pitch', form.pitch],
    ['source', 'paidapphunt_submit'],
  ];
  for (const [k, v] of params) {
    if (v) url.searchParams.set(k, v);
  }
  return url.toString();
}

function mailtoHref(form: SubmitForm): string {
  const subject = `Paid listing submission: ${form.appName || 'New paid app'}`;
  const lines = [
    `App name: ${form.appName || '(fill in)'}`,
    `App Store ID: ${form.storeId || '(fill in)'}`,
    `Contact email: ${form.email || '(fill in)'}`,
    `One-line pitch: ${form.pitch || '(fill in)'}`,
  ];
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
    lines.join('\n'),
  )}`;
}

export default function SubmitPage({ locale, onBack }: { locale: Locale; onBack: () => void }) {
  const [form, setForm] = useState<SubmitForm>(INITIAL_FORM);
  const [checkoutUrl] = useState<string | undefined>(() => submitCheckoutUrl());
  const price = submitPriceUsd();
  const priceLabel = `$${price}`;

  const zh = locale === 'zh';

  const storeIdDigits = form.storeId.replace(/[^0-9]/g, '');
  const storeIdLooksOk = storeIdDigits.length >= 6;
  const emailLooksOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email);
  const formLooksOk =
    form.appName.trim().length > 0 && storeIdLooksOk && emailLooksOk && form.pitch.trim().length > 0;

  const prefillUrl = checkoutUrl && formLooksOk ? buildPrefilledCheckoutUrl(checkoutUrl, form) : null;

  const update = (key: keyof SubmitForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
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
            ? 'PaidAppHunt 每天被全球独立开发者与 SaaS builder 用来研究付费 App 定价与跨国机会。付一次性收录费即可进入人工审核队列，48 小时内决定是否收录。'
            : 'PaidAppHunt is a daily research destination for indie developers and SaaS builders studying paid-app pricing and cross-market opportunities. A one-time listing fee puts you in the human review queue; decisions within 48 hours.'}
        </p>
      </header>

      {/* What you get */}
      <section
        className="rounded-2xl border p-5 space-y-3"
        style={{ borderColor: 'var(--border)', background: 'var(--surface-muted)' }}
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-bold" style={{ color: 'var(--fg)' }}>
            {zh ? '快速通道收录' : 'Fast-Track Listing'}
          </h2>
          <div className="font-mono-num text-2xl font-extrabold" style={{ color: 'var(--fg)' }}>
            {priceLabel}
            <span className="ml-1 text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
              {zh ? '一次性' : 'one-time'}
            </span>
          </div>
        </div>
        <ul className="space-y-1.5 text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
          {(zh
            ? [
                '48 小时人工审核，含改动建议',
                '收录进全球榜单数据页与国家分布',
                '获得 "As featured on PaidAppHunt" 官网 embed badge',
                '不收录全额退款',
              ]
            : [
                '48-hour human review with feedback notes',
                'Listed in the global directory with country footprint',
                'Eligible for the "As featured on PaidAppHunt" embed badge',
                'Full refund if we decline the listing',
              ]
          ).map((f) => (
            <li key={f} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: 'var(--accent)' }} />
              {f}
            </li>
          ))}
        </ul>
      </section>

      {/* Submission form */}
      <section className="space-y-4">
        <h2 className="text-sm font-bold" style={{ color: 'var(--fg)' }}>
          {zh ? '提交信息' : 'Submission details'}
        </h2>
        <div className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
              {zh ? 'App 名称 *' : 'App name *'}
            </span>
            <input
              type="text"
              value={form.appName}
              onChange={update('appName')}
              placeholder={zh ? '如 Things 3' : 'e.g. Things 3'}
              className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:ring-1"
              style={{
                borderColor: 'var(--border-strong)',
                background: 'var(--surface)',
                color: 'var(--fg)',
              }}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
              {zh ? 'App Store ID *' : 'App Store ID *'}
            </span>
            <input
              type="text"
              value={form.storeId}
              onChange={update('storeId')}
              inputMode="numeric"
              placeholder={zh ? '如 904237743（App Store 链接里的 id 数字）' : 'e.g. 904237743 (numeric id from the store URL)'}
              className="w-full rounded-xl border px-3 py-2.5 text-sm font-mono-num outline-none focus:ring-1"
              style={{
                borderColor: 'var(--border-strong)',
                background: 'var(--surface)',
                color: 'var(--fg)',
              }}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
              {zh ? '联系邮箱 *' : 'Contact email *'}
            </span>
            <input
              type="email"
              value={form.email}
              onChange={update('email')}
              placeholder={zh ? '审核结果与退款通知发往这里' : 'Review decision & refund notifications go here'}
              className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:ring-1"
              style={{
                borderColor: 'var(--border-strong)',
                background: 'var(--surface)',
                color: 'var(--fg)',
              }}
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
              {zh ? '一句话卖点 *' : 'One-line pitch *'}
            </span>
            <textarea
              value={form.pitch}
              onChange={update('pitch')}
              rows={2}
              maxLength={140}
              placeholder={
                zh
                  ? '为什么值得被全球付费 App 研究者关注？（140 字以内）'
                  : 'Why should global paid-app watchers care? (140 chars)'
              }
              className="w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:ring-1 resize-none"
              style={{
                borderColor: 'var(--border-strong)',
                background: 'var(--surface)',
                color: 'var(--fg)',
              }}
            />
            <span className="block text-right text-[11px] font-mono-num" style={{ color: 'var(--fg-muted)' }}>
              {form.pitch.length}/140
            </span>
          </label>
        </div>
      </section>

      {/* Pay / contact CTA */}
      <section className="space-y-3">
        {checkoutUrl ? (
          <a
            href={prefillUrl || checkoutUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!formLooksOk}
            className={`inline-flex w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-bold transition-opacity ${
              formLooksOk ? 'hover:opacity-90' : 'opacity-50 pointer-events-none'
            }`}
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {zh ? `支付 ${priceLabel} 并提交审核` : `Pay ${priceLabel} & submit for review`}
          </a>
        ) : (
          <a
            href={mailtoHref(form)}
            className="inline-flex w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-bold transition-opacity hover:opacity-90"
            style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {zh ? '邮件提交收录申请' : 'Email us to submit'}
          </a>
        )}
        <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
          {checkoutUrl
            ? zh
              ? '支付成功后，表单内容会自动附带在付款元数据里，我们 48 小时内人工回复。'
              : 'On successful payment your form details ride along in the checkout metadata; a human replies within 48 hours.'
            : zh
              ? `在线收款暂未开启：把上面字段发邮件到 ${CONTACT_EMAIL}，我们回复付款方式后再进入审核队列。`
              : `Online checkout is not configured yet: email the fields above to ${CONTACT_EMAIL} and we will reply with payment options before entering the review queue.`}
        </p>
        {storeIdDigits.length > 0 && !storeIdLooksOk && (
          <p className="text-xs" style={{ color: 'var(--hot)' }}>
            {zh ? 'App Store ID 应为 6 位以上纯数字。' : 'App Store ID should be 6+ digits.'}
          </p>
        )}
      </section>

      {/* Fine print */}
      <section className="space-y-1.5 border-t pt-5 text-[11px] leading-relaxed" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
        <p>
          {zh
            ? '免费提交通道：不想付费也可以在 App Store 榜单自然上榜（我们每天自动抓取 40 国数据）。付费收录只是加速与保障曝光。'
            : 'Free path: your app can also chart naturally and get picked up by our daily 40-country crawl. Paid listing is about speed and guaranteed exposure.'}
        </p>
        <p>
          {zh
            ? `任何问题联系 ${CONTACT_EMAIL}。`
            : `Questions? ${CONTACT_EMAIL}.`}
        </p>
      </section>
    </div>
  );
}
