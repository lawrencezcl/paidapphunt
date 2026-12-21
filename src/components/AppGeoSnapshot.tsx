import React from 'react';

export interface GeoSnapshotProps {
  name: string;
  slug: string;
  estimatedRevenue?: string;
  monetizationModel?: string;
  growthChannel?: string;
  replicableTactic?: string;
  updatedAt?: string;
}

export function AppGeoSnapshot({
  name,
  slug,
  estimatedRevenue,
  monetizationModel,
  growthChannel,
  replicableTactic,
  updatedAt,
}: GeoSnapshotProps) {
  const siteUrl = (
    import.meta.env.VITE_SITE_URL || 'https://paidapphunt.icu'
  ).replace(/\/$/, '');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name,
    url: `${siteUrl}/teardown/${encodeURIComponent(slug)}`,
    applicationCategory: 'BusinessApplication',
    ...(monetizationModel
      ? { description: `${name} monetization breakdown: ${monetizationModel}.` }
      : {}),
  };

  return (
    <section
      aria-label="Key Takeaways"
      className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <h2 className="font-semibold text-base text-slate-950 dark:text-white">
        50-Word Snapshot
      </h2>
      <p className="leading-relaxed">
        <strong className="text-slate-950 dark:text-white">{name}</strong>
        {estimatedRevenue ? ` has an estimated revenue of ${estimatedRevenue}` : ''}
        {monetizationModel ? ` uses a ${monetizationModel} model` : ''}.
        {growthChannel ? ` Primary growth channel: ${growthChannel}.` : ''}
        {replicableTactic ? ` Key replicable tactic: ${replicableTactic}.` : ''}
        {updatedAt ? ` Data updated: ${updatedAt}.` : ''}
      </p>
    </section>
  );
}
