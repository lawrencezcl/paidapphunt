/**
 * ESM mirror of src/lib/currency.ts for build-time static HTML generation.
 * Verified to stay in sync by src/lib/currency.test.ts.
 */

export const AMBIGUOUS_DOLLAR_PREFIXES = {
  TWD: 'NT$',
  MXN: 'MX$',
  CLP: 'CL$',
  COP: 'CO$',
  HKD: 'HK$',
  SGD: 'S$',
  AUD: 'A$',
  CAD: 'CA$',
  NZD: 'NZ$',
};

export const STOREFRONT_CURRENCY = {
  us: 'USD',
  ca: 'CAD',
  mx: 'MXN',
  br: 'BRL',
  ar: 'ARS',
  cl: 'CLP',
  co: 'COP',
  gb: 'GBP',
  de: 'EUR',
  fr: 'EUR',
  it: 'EUR',
  es: 'EUR',
  nl: 'EUR',
  at: 'EUR',
  pt: 'EUR',
  ie: 'EUR',
  fi: 'EUR',
  se: 'SEK',
  no: 'NOK',
  dk: 'DKK',
  ch: 'CHF',
  pl: 'PLN',
  ae: 'AED',
  sa: 'SAR',
  il: 'ILS',
  za: 'ZAR',
  cn: 'CNY',
  hk: 'HKD',
  tw: 'TWD',
  jp: 'JPY',
  kr: 'KRW',
  sg: 'SGD',
  in: 'INR',
  id: 'IDR',
  th: 'THB',
  vn: 'VND',
  my: 'MYR',
  ph: 'PHP',
  au: 'AUD',
  nz: 'NZD',
};

const ZERO_DECIMAL_DISPLAY = new Set(['TWD', 'MXN', 'CLP', 'COP', 'JPY', 'KRW', 'HKD', 'VND', 'IDR']);

function normalizeSpaces(raw) {
  return String(raw ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function stripZeroFraction(numText, currency) {
  if (!ZERO_DECIMAL_DISPLAY.has(currency)) return numText;
  return numText.replace(/[.,]00$/, '');
}

export function formatLocalPrice(rawPrice, currencyCode) {
  const raw = normalizeSpaces(rawPrice);
  if (!raw) return '—';
  const upper = String(currencyCode ?? '').trim().toUpperCase();
  if (/^(free|get|hämta|获取|免費|無料|gratis)$/i.test(raw)) return raw;

  const prefix = AMBIGUOUS_DOLLAR_PREFIXES[upper];
  if (!prefix) {
    return raw.replace(/^([A-Z]{1,3}\$|R\$|S\$|HK\$|NT\$|MX\$|CL\$|CO\$|CA\$|NZ\$|A\$|¥|￥|£|€|₹|₱|฿|₪|￦)\s+/, '$1');
  }

  if (raw.toUpperCase().startsWith(prefix.toUpperCase())) {
    const rest = normalizeSpaces(raw.slice(prefix.length));
    return `${prefix}${stripZeroFraction(rest, upper)}`;
  }

  const bareDollarMatch = /^\$\s*(.+)$/.exec(raw);
  if (bareDollarMatch) {
    return `${prefix}${stripZeroFraction(normalizeSpaces(bareDollarMatch[1]), upper)}`;
  }

  const codePrefixMatch = new RegExp(`^${upper}\\s+(.+)$`, 'i').exec(raw);
  if (codePrefixMatch) {
    return `${prefix}${stripZeroFraction(normalizeSpaces(codePrefixMatch[1]), upper)}`;
  }

  if (/^[\d.,]+$/.test(raw)) {
    return `${prefix}${stripZeroFraction(raw, upper)}`;
  }

  return raw;
}

export function extractStorefrontCode(storeUrl) {
  if (!storeUrl) return null;
  const m = /apps\.apple\.com\/([a-z]{2})\/app\//i.exec(storeUrl);
  return m ? m[1].toUpperCase() : null;
}

export function formatAppHeadlinePrice(app) {
  const sf = extractStorefrontCode(app?.storeUrl)?.toLowerCase() ?? 'us';
  const currency = STOREFRONT_CURRENCY[sf] ?? 'USD';
  if (app?.usFormattedPrice) {
    return formatLocalPrice(app.usFormattedPrice, currency);
  }
  if (typeof app?.usPrice === 'number' && app.usPrice > 0) {
    return `$${app.usPrice.toFixed(2)}`;
  }
  return '—';
}

export function ratingSourceLabel(storeUrl, locale = 'en') {
  const code = extractStorefrontCode(storeUrl);
  if (locale === 'zh') {
    const map = {
      US: '美区', CN: '国区', JP: '日区', KR: '韩区', TW: '台区', HK: '港区',
      GB: '英区', DE: '德区', FR: '法区', AU: '澳区', CA: '加区', SG: '新加坡区',
      MX: '墨区', BR: '巴西区', CL: '智利区', CO: '哥伦比亚区', NZ: '新西兰区',
    };
    if (!code) return '商店评分';
    return map[code] ? `${map[code]}评分` : `${code} 区评分`;
  }
  return code ? `${code} ratings` : 'Store ratings';
}
