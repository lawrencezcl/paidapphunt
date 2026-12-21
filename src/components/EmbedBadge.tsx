import React, { useState } from 'react';

interface EmbedBadgeProps {
  slug: string;
  name: string;
}

export function EmbedBadge({ slug, name }: EmbedBadgeProps) {
  const [copied, setCopied] = useState(false);
  const siteUrl = (
    import.meta.env.VITE_SITE_URL || 'https://paidapphunt.icu'
  ).replace(/\/$/, '');
  const snippet = `<a href="${siteUrl}/teardown/${encodeURIComponent(slug)}?ref=badge" target="_blank" rel="noopener"><svg xmlns="http://www.w3.org/2000/svg" width="214" height="44" viewBox="0 0 214 44" role="img" aria-label="Featured on PaidAppHunt"><rect x="0.75" y="0.75" width="212.5" height="42.5" rx="10" fill="#111111" stroke="#333333" stroke-width="1.5"/><circle cx="22" cy="22" r="8" fill="#0ebc5f"/><path d="M18.5 22.3l2.2 2.2 4.8-4.8" fill="none" stroke="#111111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><text x="38" y="17" font-family="system-ui, -apple-system, sans-serif" font-size="10" fill="#b3b3b3">FEATURED ON</text><text x="38" y="31" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="600" fill="#ffffff">PaidAppHunt</text></svg></a>`;

  async function handleCopy() {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-slate-950 dark:text-white">
          Featured on PaidAppHunt Badge
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Built {name}? Embed this badge on your launch page or footer.
        </p>
      </div>
      <div dangerouslySetInnerHTML={{ __html: snippet }} />
      <pre className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
        <code>{snippet}</code>
      </pre>
      <button
        type="button"
        onClick={handleCopy}
        className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
      >
        {copied ? 'Copied HTML Snippet' : 'Copy Badge HTML'}
      </button>
    </section>
  );
}
