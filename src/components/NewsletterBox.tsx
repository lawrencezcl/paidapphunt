import { Mail } from 'lucide-react';
import { useState } from 'react';
import { CONTACT_EMAIL } from '../lib/monetize';
import type { Locale } from '../types';

function newsletterEndpoint(): string | undefined {
  const v = import.meta.env.VITE_NEWSLETTER_ENDPOINT;
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function NewsletterBox({ locale }: { locale: Locale }) {
  const zh = locale === 'zh';
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<'idle' | 'submitting' | 'ok' | 'mailto' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const endpoint = newsletterEndpoint();

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot.trim() !== '') {
      // Silently ignore bot submissions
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

    if (endpoint) {
      setStatus('submitting');
      setMessage('');
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: trimmed, source: 'paidapphunt_footer' }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setStatus('ok');
        setMessage(zh ? '订阅成功，周一见！' : 'Subscribed! See you Monday.');
        setEmail('');
      } catch {
        setStatus('error');
        setMessage(
          zh
            ? `提交暂时失败，你也可以发邮件到 ${CONTACT_EMAIL} 订阅。`
            : `Submission failed. You can also email ${CONTACT_EMAIL} to subscribe.`,
        );
      }
      return;
    }

    // No backend endpoint configured — stay completely honest, never fake server success.
    const subject = encodeURIComponent('订阅周报：《本周 3 个值得抄的付费 App 异动》');
    const body = encodeURIComponent(`请将此邮箱加入 PaidAppHunt 每周一精选周报：\n${trimmed}`);
    setStatus('mailto');
    setMessage(
      zh
        ? '当前未接入自动订阅接口，已为你打开邮件客户端完成发送（绝不伪造已入库）。'
        : 'Automated signup endpoint is not configured yet — opening your email client to confirm honestly.',
    );
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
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
