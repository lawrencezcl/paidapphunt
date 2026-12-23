/**
 * Explicit unambiguous prefixes for currencies that Apple RSS / Storefront
 * feeds frequently render as a bare "$" symbol.
 */
export const AMBIGUOUS_DOLLAR_PREFIXES: Record<string, string> = {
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

/**
 * Storefront code (lowercase) → ISO currency code for fallback formatting when
 * an app's `usFormattedPrice` comes from a regional storefront (`hasLookup: false`).
 */
export const STOREFRONT_CURRENCY: Record<string, string> = {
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

function normalizeSpaces(raw: string): string {
  return raw.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function stripZeroFraction(numText: string, currency: string): string {
  if (!ZERO_DECIMAL_DISPLAY.has(currency)) return numText;
  return numText.replace(/[.,]00$/, '');
}

/**
 * Formats a raw storefront price string with an unambiguous currency prefix.
 *
 * Examples:
 *   formatLocalPrice('$790.00', 'TWD')     -> 'NT$790'
 *   formatLocalPrice('$499.00', 'MXN')     -> 'MX$499'
 *   formatLocalPrice('$320.00', 'TWD')     -> 'NT$320'
 *   formatLocalPrice('$29.990', 'CLP')     -> 'CL$29.990'
 *   formatLocalPrice('$ 99.900,00', 'COP') -> 'CO$99.900'
 *   formatLocalPrice('HK$ 188.00', 'HKD')  -> 'HK$188'
 *   formatLocalPrice('$10.95', 'AUD')      -> 'A$10.95'
 *   formatLocalPrice('$9.99', 'USD')       -> '$9.99'
 */
export function formatLocalPrice(rawPrice: string | null | undefined, currencyCode?: string | null): string {
  const raw = normalizeSpaces(String(rawPrice ?? ''));
  if (!raw) return '—';
  const upper = String(currencyCode ?? '').trim().toUpperCase();
  if (/^(free|get|hämta|获取|免費|無料|gratis)$/i.test(raw)) return raw;

  const prefix = AMBIGUOUS_DOLLAR_PREFIXES[upper];
  if (!prefix) {
    return raw.replace(/^([A-Z]{1,3}\$|R\$|S\$|HK\$|NT\$|MX\$|CL\$|CO\$|CA\$|NZ\$|A\$|¥|￥|£|€|₹|₱|฿|₪|￦)\s+/, '$1');
  }

  // Already has the right prefix (e.g. "HK$ 188.00", "S$ 34.98")
  if (raw.toUpperCase().startsWith(prefix.toUpperCase())) {
    const rest = normalizeSpaces(raw.slice(prefix.length));
    return `${prefix}${stripZeroFraction(rest, upper)}`;
  }

  // Bare "$" prefix or "USD/TWD/MXN ..." style prefix
  const bareDollarMatch = /^\$\s*(.+)$/.exec(raw);
  if (bareDollarMatch) {
    return `${prefix}${stripZeroFraction(normalizeSpaces(bareDollarMatch[1]), upper)}`;
  }

  const codePrefixMatch = new RegExp(`^${upper}\\s+(.+)$`, 'i').exec(raw);
  if (codePrefixMatch) {
    return `${prefix}${stripZeroFraction(normalizeSpaces(codePrefixMatch[1]), upper)}`;
  }

  // Bare numeric string
  if (/^[\d.,]+$/.test(raw)) {
    return `${prefix}${stripZeroFraction(raw, upper)}`;
  }

  return raw;
}

/**
 * Extracts the uppercase Apple App Store storefront code from `storeUrl`,
 * e.g. `https://apps.apple.com/us/app/...` -> `'US'`.
 */
export function extractStorefrontCode(storeUrl?: string | null): string | null {
  if (!storeUrl) return null;
  const m = /apps\.apple\.com\/([a-z]{2})\/app\//i.exec(storeUrl);
  return m ? m[1].toUpperCase() : null;
}

/**
 * Formats an app's `usFormattedPrice` safely, applying the storefront prefix
 * when `hasLookup === false` or `storeUrl` points at a non-US storefront.
 */
export function formatAppHeadlinePrice(app: {
  usFormattedPrice?: string | null;
  usPrice?: number | null;
  storeUrl?: string | null;
  hasLookup?: boolean;
}): string {
  const sf = extractStorefrontCode(app.storeUrl)?.toLowerCase() ?? 'us';
  const currency = app.hasLookup === false ? STOREFRONT_CURRENCY[sf] ?? 'USD' : STOREFRONT_CURRENCY[sf] ?? 'USD';
  if (app.usFormattedPrice) {
    // Only apply non-US dollar disambiguation when the formatted string actually looks like a regional price
    if (currency === 'USD' || app.usFormattedPrice.startsWith('$') || app.usFormattedPrice.includes('$')) {
      return formatLocalPrice(app.usFormattedPrice, currency);
    }
    return formatLocalPrice(app.usFormattedPrice, currency);
  }
  if (typeof app.usPrice === 'number' && app.usPrice > 0) {
    return `$${app.usPrice.toFixed(2)}`;
  }
  return '—';
}

const ZH_STOREFRONT_NAMES: Record<string, string> = {
  US: '美区',
  CN: '国区',
  JP: '日区',
  KR: '韩区',
  TW: '台区',
  HK: '港区',
  GB: '英区',
  DE: '德区',
  FR: '法区',
  AU: '澳区',
  CA: '加区',
  SG: '新加坡区',
  MX: '墨区',
  BR: '巴西区',
  CL: '智利区',
  CO: '哥伦比亚区',
  NZ: '新西兰区',
  SE: '瑞典区',
  CH: '瑞士区',
  NL: '荷兰区',
  IT: '意区',
  ES: '西区',
  IN: '印区',
};

export function ratingSourceLabel(
  storeUrl: string | null | undefined,
  locale: 'zh' | 'en' = 'en',
): string {
  const code = extractStorefrontCode(storeUrl);
  if (locale === 'zh') {
    if (!code) return '商店评分';
    return ZH_STOREFRONT_NAMES[code] ? `${ZH_STOREFRONT_NAMES[code]}评分` : `${code} 区评分`;
  }
  return code ? `${code} ratings` : 'Store ratings';
}
