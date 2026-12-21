import React from 'react';

const PLANS = [
  {
    name: 'Free Queue',
    price: '$0',
    cadence: '7–14 day review',
    features: ['Standard directory listing', 'Community queue ordering'],
    href: import.meta.env.VITE_CHECKOUT_FREE_FORM_URL,
    cta: 'Join Free Queue',
  },
  {
    name: 'Fast-Track Listing',
    price: '$29',
    cadence: 'One-time',
    features: [
      '48-hour priority review',
      'Dofollow backlink',
      'Dedicated teardown card',
    ],
    href: import.meta.env.VITE_CHECKOUT_FASTTRACK_URL,
    cta: 'Submit Fast-Track ($29)',
    highlight: true,
  },
  {
    name: 'Featured + Newsletter',
    price: '$79/wk',
    cadence: 'or $199/mo',
    features: [
      'Homepage Featured placement',
      'Weekly digest spotlight',
      'Everything in Fast-Track',
    ],
    href: import.meta.env.VITE_CHECKOUT_FEATURED_URL,
    cta: 'Reserve Featured Slot',
  },
];

export default function SubmitPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 space-y-8">
      <header className="space-y-2 text-center">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
          Submit Your App to PaidAppHunt
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Get your paid app teardown in front of indie developers and SaaS builders.
        </p>
      </header>
      <div className="grid gap-6 md:grid-cols-3">
        {PLANS.map((plan) => (
          <div
            key={plan.name}
            className={`rounded-2xl border p-6 flex flex-col justify-between gap-6 bg-white dark:bg-slate-900 ${
              plan.highlight
                ? 'border-blue-600 ring-1 ring-blue-600 dark:border-blue-500 dark:ring-blue-500'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="space-y-3">
              <h2 className="text-lg font-bold text-slate-950 dark:text-white">
                {plan.name}
              </h2>
              <div>
                <div className="text-3xl font-extrabold font-mono text-slate-950 dark:text-white">
                  {plan.price}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {plan.cadence}
                </div>
              </div>
              <ul className="list-disc pl-4 space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                {plan.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>
            {plan.href ? (
              <a
                href={plan.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`block rounded-xl px-4 py-2.5 text-center text-sm font-semibold transition-colors ${
                  plan.highlight
                    ? 'bg-slate-950 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                    : 'border border-slate-300 text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {plan.cta}
              </a>
            ) : (
              <span className="block rounded-xl border border-dashed border-slate-300 px-4 py-2.5 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                Checkout Link Pending Config
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
