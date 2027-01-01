import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatLocalPrice as formatLocalPriceMjs,
  ratingSourceLabel as ratingSourceLabelMjs,
} from '../../scripts/lib/currency.mjs';
import {
  formatAppHeadlinePrice,
  formatLocalPrice,
  ratingSourceLabel,
} from './currency.ts';

test('formatLocalPrice disambiguates dollar-sign currencies cleanly', () => {
  const cases: Array<[string, string, string]> = [
    ['$790.00', 'TWD', 'NT$790'],
    ['$499.00', 'MXN', 'MX$499'],
    ['$320.00', 'TWD', 'NT$320'],
    ['$29.990', 'CLP', 'CL$29.990'],
    ['$\u00a099.900,00', 'COP', 'CO$99.900'],
    ['HK$\u00a0188.00', 'HKD', 'HK$188'],
    ['S$\u00a034.98', 'SGD', 'S$34.98'],
    ['$10.95', 'AUD', 'A$10.95'],
    ['$9.99', 'CAD', 'CA$9.99'],
    ['$13.95', 'NZD', 'NZ$13.95'],
    ['$9.99', 'USD', '$9.99'],
    ['¥1,500', 'JPY', '¥1,500'],
    ['9,99\u00a0€', 'EUR', '9,99 €'],
    ['£6.99', 'GBP', '£6.99'],
    ['Free', 'USD', 'Free'],
  ];

  for (const [raw, cur, expected] of cases) {
    assert.equal(formatLocalPrice(raw, cur), expected, `TS failed for ${raw} (${cur})`);
    assert.equal(formatLocalPriceMjs(raw, cur), expected, `MJS failed for ${raw} (${cur})`);
  }
});

test('formatAppHeadlinePrice respects storefront URL currency', () => {
  assert.equal(
    formatAppHeadlinePrice({
      usFormattedPrice: '$5.99',
      usPrice: 3.41,
      storeUrl: 'https://apps.apple.com/nz/app/nz-driving-test/id6736426892?uo=2',
      hasLookup: false,
    }),
    'NZ$5.99',
  );
  assert.equal(
    formatAppHeadlinePrice({
      usFormattedPrice: '$24.99',
      usPrice: 24.99,
      storeUrl: 'https://apps.apple.com/us/app/ankimobile-flashcards/id373493387?uo=4',
      hasLookup: true,
    }),
    '$24.99',
  );
  assert.equal(
    formatAppHeadlinePrice({
      usFormattedPrice: '',
      usPrice: 0,
      storeUrl: 'https://apps.apple.com/us/app/id453571750',
      hasLookup: false,
    }),
    '—',
  );
});

test('ratingSourceLabel returns storefront code', () => {
  assert.equal(ratingSourceLabel('https://apps.apple.com/us/app/foo/id1', 'en'), 'US ratings');
  assert.equal(ratingSourceLabel('https://apps.apple.com/us/app/foo/id1', 'zh'), '美区评分');
  assert.equal(ratingSourceLabel('https://apps.apple.com/jp/app/foo/id2', 'en'), 'JP ratings');
  assert.equal(ratingSourceLabel('', 'en'), 'Store ratings');
  assert.equal(ratingSourceLabelMjs('https://apps.apple.com/us/app/foo/id1', 'en'), 'US ratings');
});
