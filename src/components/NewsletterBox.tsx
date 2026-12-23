import { Mail } from 'lucide-react';
import { useState } from 'react';
import { CONTACT_EMAIL } from '../lib/monetize';
import type { Locale } from '../types';

function newsletterEndpoint(): string {
  const v = import.meta.env.VITE_NEWSLETTER_ENDPOINT;
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : '/api/newsletter';
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function NewsletterBox({ locale }: { locale: Locale }) {
  const zh = locale === 'zh';
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'ok' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const endpoint = newsletterEndpoint();

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot.trim() !== '') {
      setStatus('ok');
      setMessage(zh ? '已收到请求。' : 'Request received.');
      return;
    }

    const trimmed = email.trim();
    if (!EMAIL_RE.test(trimmed)) {
      setStatus('error');
      setMessage(zh ? '请输入有效的邮箱地址。' : 'Please enter a valid email address.');
      return;
    }

    setStatus('submitting');
    setMessage('');
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed, source: 'paidapphunt_footer', website: honeypot }),
      });
      if (res.status === 429) {
        setStatus('error');
        setMessage(zh ? '提交过于频繁，请稍后再试。' : 'Too many attempts. Please try again later.');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      let already = false;
      try {
        const data = (await res.json()) as { alreadySubscribed?: boolean };
        already = Boolean(data?.alreadySubscribed);
      } catch {
        // tolerate non-JSON 200 endpoints
      }
      setStatus('ok');
      setMessage(
        already
          ? zh
            ? '你已在订阅名单中，周一见！'
            : "You're already subscribed — see you Monday!"
          : zh
            ? '订阅成功，周一见！'
            : 'Subscribed! See you Monday.',
      );
      setEmail('');
    } catch {
      setStatus('error');
      setMessage(
        zh
          ? `提交暂时失败，请稍后重试或发邮件至 ${CONTACT_EMAIL}。`
          : `Submission failed. Please retry or email ${CONTACT_EMAIL}.`,
      );
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-1.5 w-full max-w-xl">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap" style={{ color: 'var(--fg)' }}>
          <Mail className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <span>{zh ? '每周一发 1 封《本周 3 个值得抄的付费 App 异动》' : 'Weekly Monday brief: 3 paid app moves worth copying'}</span>
        </label>
      </div>
      <div className="flex items-center gap-2">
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
        <input
          type="email"
          name="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (status !== 'idle') setStatus('idle');
          }}
          placeholder={zh ? 'you@example.com' : 'you@example.com'}
          className="min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-xs outline-none"
          style={{
            borderColor: status === 'error' ? 'var(--bad)' : 'var(--border-strong)',
            background: 'var(--surface-solid)',
            color: 'var(--fg)',
          }}
        />
        <button
          type="submit"
          disabled={status === 'submitting'}
          className="shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50"
          style={{ background: 'var(--accent)', color: 'var(--accent-fg)' }}
        >
          {status === 'submitting' ? (zh ? '提交中…' : 'Sending…') : (zh ? '订阅' : 'Subscribe')}
        </button>
      </div>
      {message && (
        <p
          className="text-[11px]"
          style={{
            color: status === 'error' ? 'var(--bad)' : status === 'ok' ? 'var(--good)' : 'var(--fg-muted)',
          }}
        >
          {message}
        </p>
      )}
    </form>
  );
}
