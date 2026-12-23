/**
 * PAH-04/05 (v2): monetization env helpers shared by SubmitPage, TopBar and
 * AppDetailDialog. All env vars are VITE_* (public, build-time only) — safe to
 * ship in a static SPA. Set them in Cloudflare Pages build environment.
 *
 * - VITE_SUBMIT_PRICE_USD : listing price shown to submitters (required alongside checkout URL; no silent fallback)
 * - VITE_CHECKOUT_URL     : payment link (Stripe / Lemon Squeezy / Paddle);
 *                           unset → mailto contact flow fallback
 * - VITE_ENABLE_SUBMIT    : "false" hides every submit touchpoint
 * - VITE_SITE_URL         : canonical origin for badge links (default https://paidapphunt.com)
 */

export const CONTACT_EMAIL = 'submit@paidapphunt.icu';

function envFlag(name: string): string | undefined {
  const v = import.meta.env[name];
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
}

export function submitEnabled(): boolean {
  return envFlag('VITE_ENABLE_SUBMIT') !== 'false';
}

export function submitCheckoutUrl(): string | undefined {
  return envFlag('VITE_CHECKOUT_URL');
}

export function submitPriceUsd(): number | null {
  const raw = Number(envFlag('VITE_SUBMIT_PRICE_USD'));
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

export function siteUrl(): string {
  return (envFlag('VITE_SITE_URL') || 'https://paidapphunt.com').replace(/\/$/, '');
}
