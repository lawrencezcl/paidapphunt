import { APP_MEDIA } from './appMedia';
import type {
  AppRecord,
  DailyRanking,
  GithubTool,
  TeardownComment,
  TeardownRecord,
} from '../types/radar';

export const SEED_SNAPSHOT_DATE = '2026-12-08';

type SeedAppInput = Omit<AppRecord, 'iconUrl' | 'screenshots'> & {
  iconUrl?: string;
  screenshots?: string[];
};

function hydrateApp(app: SeedAppInput): AppRecord {
  const media = APP_MEDIA[app.storeId];
  return {
    ...app,
    iconUrl: app.iconUrl || media?.iconUrl || '',
    screenshots: app.screenshots?.length ? app.screenshots : (media?.screenshots ?? []),
  };
}

const RAW_SEED_APPS: SeedAppInput[] = [
  {
    id: 'ios_1164801111',
    platform: 'ios',
    storeId: '1164801111',
    bundleId: 'com.tantsissa.autosleep',
    name: 'AutoSleep Track Sleep on Watch',
    developer: 'Tantsissa',
    iconUrl: '',
    iconAccent: '#1D4ED8',
    storeUrl: 'https://apps.apple.com/us/app/autosleep-track-sleep-on-watch/id1164801111',
    primaryGenre: 'Health & Fitness',
    averageRating: 4.8,
    ratingCount: 54210,
    fileSizeBytes: 31_457_280,
    releaseDate: '2016-12-10',
    currentVersionReleaseDate: '2026-11-18',
    monetizationType: 'paid_upfront',
    soloBuildDifficulty: 3,
    backendDependency: 'local_only',
    estimatedMvpWeeks: 3,
    hasTeardown: true,
    teardownSlug: 'autosleep-ios-1164801111',
  },
  {
    id: 'ios_932747118',
    platform: 'ios',
    storeId: '932747118',
    bundleId: 'com.liguangming.Shadowrocket',
    name: 'Shadowrocket',
    developer: 'Shadow Launch Technology Limited',
    iconUrl: '',
    iconAccent: '#4338CA',
    storeUrl: 'https://apps.apple.com/us/app/shadowrocket/id932747118',
    primaryGenre: 'Utilities',
    averageRating: 4.8,
    ratingCount: 79840,
    fileSizeBytes: 49_283_072,
    releaseDate: '2015-04-14',
    currentVersionReleaseDate: '2026-12-01',
    monetizationType: 'paid_upfront',
    soloBuildDifficulty: 6,
    backendDependency: 'local_only',
    estimatedMvpWeeks: 5,
    hasTeardown: true,
    teardownSlug: 'shadowrocket-ios-932747118',
  },
  {
    id: 'ios_904237743',
    platform: 'ios',
    storeId: '904237743',
    bundleId: 'com.culturedcode.ThingsiPhone',
    name: 'Things 3',
    developer: 'Cultured Code GmbH & Co. KG',
    iconUrl: '',
    iconAccent: '#0284C7',
    storeUrl: 'https://apps.apple.com/us/app/things-3/id904237743',
    primaryGenre: 'Productivity',
    averageRating: 4.9,
    ratingCount: 44120,
    fileSizeBytes: 44_040_192,
    releaseDate: '2017-05-18',
    currentVersionReleaseDate: '2026-11-26',
    monetizationType: 'paid_upfront',
    soloBuildDifficulty: 5,
    backendDependency: 'light_cloud',
    estimatedMvpWeeks: 6,
    hasTeardown: true,
    teardownSlug: 'things-3-ios-904237743',
  },
  {
    id: 'ios_963034692',
    platform: 'ios',
    storeId: '963034692',
    bundleId: 'com.crunchybagel.streaks',
    name: 'Streaks',
    developer: 'Crunchy Bagel',
    iconUrl: '',
    iconAccent: '#EA580C',
    storeUrl: 'https://apps.apple.com/us/app/streaks/id963034692',
    primaryGenre: 'Health & Fitness',
    averageRating: 4.8,
    ratingCount: 19450,
    fileSizeBytes: 38_797_312,
    releaseDate: '2015-05-20',
    currentVersionReleaseDate: '2026-11-12',
    monetizationType: 'paid_upfront',
    soloBuildDifficulty: 2,
    backendDependency: 'local_only',
    estimatedMvpWeeks: 2,
    hasTeardown: true,
    teardownSlug: 'streaks-ios-963034692',
  },
  {
    id: 'ios_373493387',
    platform: 'ios',
    storeId: '373493387',
    bundleId: 'net.ichi2.anki',
    name: 'AnkiMobile Flashcards',
    developer: 'Ankitect Pty Ltd',
    iconUrl: '',
    iconAccent: '#0F766E',
    storeUrl: 'https://apps.apple.com/us/app/ankimobile-flashcards/id373493387',
    primaryGenre: 'Education',
    averageRating: 4.8,
    ratingCount: 16890,
    fileSizeBytes: 24_117_248,
    releaseDate: '2010-06-15',
    currentVersionReleaseDate: '2026-11-22',
    monetizationType: 'paid_upfront',
    soloBuildDifficulty: 4,
    backendDependency: 'light_cloud',
    estimatedMvpWeeks: 4,
    hasTeardown: true,
    teardownSlug: 'ankimobile-ios-373493387',
  },
  {
    id: 'ios_866450515',
    platform: 'ios',
    storeId: '866450515',
    bundleId: 'com.seekrtech.Forest',
    name: 'Forest: Focus for Productivity',
    developer: 'SEEKRTECH CO., LTD.',
    iconUrl: '',
    iconAccent: '#15803D',
    storeUrl: 'https://apps.apple.com/us/app/forest-focus-for-productivity/id866450515',
    primaryGenre: 'Productivity',
    averageRating: 4.8,
    ratingCount: 48920,
    fileSizeBytes: 185_597_952,
    releaseDate: '2014-05-07',
    currentVersionReleaseDate: '2026-11-25',
    monetizationType: 'paid_upfront',
    soloBuildDifficulty: 3,
    backendDependency: 'light_cloud',
    estimatedMvpWeeks: 3,
    hasTeardown: true,
    teardownSlug: 'forest-focus-ios-866450515',
  },
  {
    id: 'ios_1059922058',
    platform: 'ios',
    storeId: '1059922058',
    bundleId: 'com.moneystats.app',
    name: 'MoneyStats: Budget & Cashflow',
    developer: 'Marius H.',
    iconUrl: '',
    iconAccent: '#0369A1',
    storeUrl: 'https://apps.apple.com/de/app/moneystats/id1059922058',
    primaryGenre: 'Finance',
    averageRating: 4.7,
    ratingCount: 8310,
    fileSizeBytes: 29_360_128,
    releaseDate: '2016-03-04',
    currentVersionReleaseDate: '2026-11-08',
    monetizationType: 'paid_upfront',
    soloBuildDifficulty: 3,
    backendDependency: 'local_only',
    estimatedMvpWeeks: 3,
    hasTeardown: true,
    teardownSlug: 'moneystats-ios-1059922058',
  },
  {
    id: 'ios_1454778585',
    platform: 'ios',
    storeId: '1454778585',
    bundleId: 'com.vitalii.waterllama',
    name: 'Waterllama: Hydration Tracker',
    developer: 'Vitalii Mogylevets',
    iconUrl: '',
    iconAccent: '#0891B2',
    storeUrl: 'https://apps.apple.com/us/app/waterllama/id1454778585',
    primaryGenre: 'Health & Fitness',
    averageRating: 4.9,
    ratingCount: 33200,
    fileSizeBytes: 61_865_984,
    releaseDate: '2019-11-11',
    currentVersionReleaseDate: '2026-12-03',
    monetizationType: 'freemium_iap',
    soloBuildDifficulty: 2,
    backendDependency: 'local_only',
    estimatedMvpWeeks: 2,
    hasTeardown: true,
    teardownSlug: 'waterllama-ios-1454778585',
  },
  {
    id: 'ios_916366645',
    platform: 'ios',
    storeId: '916366645',
    bundleId: 'au.com.savageinteractive.procreatepocket',
    name: 'Procreate Pocket',
    developer: 'Savage Interactive Pty Ltd',
    iconUrl: '',
    iconAccent: '#7C3AED',
    storeUrl: 'https://apps.apple.com/us/app/procreate-pocket/id916366645',
    primaryGenre: 'Graphics & Design',
    averageRating: 4.6,
    ratingCount: 38120,
    fileSizeBytes: 268_435_456,
    releaseDate: '2014-12-18',
    currentVersionReleaseDate: '2026-10-14',
    monetizationType: 'paid_upfront',
    soloBuildDifficulty: 9,
    backendDependency: 'local_only',
    estimatedMvpWeeks: 16,
    hasTeardown: false,
  },
  {
    id: 'ios_1444383602',
    platform: 'ios',
    storeId: '1444383602',
    bundleId: 'com.goodnotesapp.x',
    name: 'Goodnotes 6',
    developer: 'Time Base Technology Limited',
    iconUrl: '',
    iconAccent: '#2563EB',
    storeUrl: 'https://apps.apple.com/us/app/goodnotes-6/id1444383602',
    primaryGenre: 'Productivity',
    averageRating: 4.7,
    ratingCount: 289400,
    fileSizeBytes: 412_090_368,
    releaseDate: '2019-01-15',
    currentVersionReleaseDate: '2026-12-04',
    monetizationType: 'subscription',
    soloBuildDifficulty: 8,
    backendDependency: 'light_cloud',
    estimatedMvpWeeks: 14,
    hasTeardown: false,
  },
  {
    id: 'ios_885697368',
    platform: 'ios',
    storeId: '885697368',
    bundleId: 'co.bergen.Halide',
    name: 'Halide Mark II - Pro Camera',
    developer: 'Lux Optics Incorporated',
    iconUrl: '',
    iconAccent: '#334155',
    storeUrl: 'https://apps.apple.com/us/app/halide-mark-ii-pro-camera/id885697368',
    primaryGenre: 'Photo & Video',
    averageRating: 4.7,
    ratingCount: 24500,
    fileSizeBytes: 74_448_896,
    releaseDate: '2017-05-30',
    currentVersionReleaseDate: '2026-11-30',
    monetizationType: 'subscription',
    soloBuildDifficulty: 7,
    backendDependency: 'local_only',
    estimatedMvpWeeks: 8,
    hasTeardown: false,
  },
  {
    id: 'ios_1062022008',
    platform: 'ios',
    storeId: '1062022008',
    bundleId: 'com.luma-touch.LumaFusion',
    name: 'LumaFusion',
    developer: 'Luma Touch LLC',
    iconUrl: '',
    iconAccent: '#1E293B',
    storeUrl: 'https://apps.apple.com/us/app/lumafusion/id1062022008',
    primaryGenre: 'Photo & Video',
    averageRating: 4.8,
    ratingCount: 21340,
    fileSizeBytes: 345_000_000,
    releaseDate: '2016-12-21',
    currentVersionReleaseDate: '2026-11-14',
    monetizationType: 'paid_upfront',
    soloBuildDifficulty: 9,
    backendDependency: 'local_only',
    estimatedMvpWeeks: 20,
    hasTeardown: false,
  },
];

export const SEED_APPS: AppRecord[] = RAW_SEED_APPS.map(hydrateApp);

export const SEED_RANKINGS: DailyRanking[] = [
  // US Top Paid
  { appId: 'ios_1164801111', country: 'us', chartType: 'top_paid', rank: 1, rankDelta: 2, price: 5.99, currency: 'USD', formattedPrice: '$5.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_932747118', country: 'us', chartType: 'top_paid', rank: 2, rankDelta: 0, price: 2.99, currency: 'USD', formattedPrice: '$2.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_904237743', country: 'us', chartType: 'top_paid', rank: 3, rankDelta: 1, price: 9.99, currency: 'USD', formattedPrice: '$9.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_963034692', country: 'us', chartType: 'top_paid', rank: 4, rankDelta: 5, price: 5.99, currency: 'USD', formattedPrice: '$5.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_373493387', country: 'us', chartType: 'top_paid', rank: 5, rankDelta: 999, price: 24.99, currency: 'USD', formattedPrice: '$24.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_866450515', country: 'us', chartType: 'top_paid', rank: 6, rankDelta: -1, price: 3.99, currency: 'USD', formattedPrice: '$3.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_916366645', country: 'us', chartType: 'top_paid', rank: 7, rankDelta: 0, price: 5.99, currency: 'USD', formattedPrice: '$5.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_1062022008', country: 'us', chartType: 'top_paid', rank: 9, rankDelta: 3, price: 29.99, currency: 'USD', formattedPrice: '$29.99', snapshotDate: SEED_SNAPSHOT_DATE },

  // US Top Grossing Tools
  { appId: 'ios_1444383602', country: 'us', chartType: 'top_grossing_tools', rank: 1, rankDelta: 0, price: 0, currency: 'USD', formattedPrice: 'Sub $9.99/yr', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_1454778585', country: 'us', chartType: 'top_grossing_tools', rank: 4, rankDelta: 6, price: 0, currency: 'USD', formattedPrice: 'IAP $9.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_885697368', country: 'us', chartType: 'top_grossing_tools', rank: 7, rankDelta: 2, price: 0, currency: 'USD', formattedPrice: 'Sub $11.99/yr', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_904237743', country: 'us', chartType: 'top_grossing_tools', rank: 11, rankDelta: 3, price: 9.99, currency: 'USD', formattedPrice: '$9.99', snapshotDate: SEED_SNAPSHOT_DATE },

  // JP Top Paid
  { appId: 'ios_373493387', country: 'jp', chartType: 'top_paid', rank: 1, rankDelta: 1, price: 4000, currency: 'JPY', formattedPrice: '¥4,000', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_1164801111', country: 'jp', chartType: 'top_paid', rank: 2, rankDelta: 3, price: 900, currency: 'JPY', formattedPrice: '¥900', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_866450515', country: 'jp', chartType: 'top_paid', rank: 3, rankDelta: 4, price: 600, currency: 'JPY', formattedPrice: '¥600', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_904237743', country: 'jp', chartType: 'top_paid', rank: 4, rankDelta: 0, price: 1500, currency: 'JPY', formattedPrice: '¥1,500', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_932747118', country: 'jp', chartType: 'top_paid', rank: 6, rankDelta: 999, price: 480, currency: 'JPY', formattedPrice: '¥480', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_916366645', country: 'jp', chartType: 'top_paid', rank: 8, rankDelta: -2, price: 900, currency: 'JPY', formattedPrice: '¥900', snapshotDate: SEED_SNAPSHOT_DATE },

  // JP Top Grossing Tools
  { appId: 'ios_1444383602', country: 'jp', chartType: 'top_grossing_tools', rank: 1, rankDelta: 0, price: 0, currency: 'JPY', formattedPrice: 'Sub ¥1,350/yr', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_1454778585', country: 'jp', chartType: 'top_grossing_tools', rank: 8, rankDelta: 999, price: 0, currency: 'JPY', formattedPrice: 'IAP ¥1,500', snapshotDate: SEED_SNAPSHOT_DATE },

  // GB Top Paid
  { appId: 'ios_1164801111', country: 'gb', chartType: 'top_paid', rank: 1, rankDelta: 0, price: 5.99, currency: 'GBP', formattedPrice: '£5.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_963034692', country: 'gb', chartType: 'top_paid', rank: 2, rankDelta: 3, price: 5.99, currency: 'GBP', formattedPrice: '£5.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_1059922058', country: 'gb', chartType: 'top_paid', rank: 4, rankDelta: 7, price: 4.99, currency: 'GBP', formattedPrice: '£4.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_904237743', country: 'gb', chartType: 'top_paid', rank: 5, rankDelta: -1, price: 9.99, currency: 'GBP', formattedPrice: '£9.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_866450515', country: 'gb', chartType: 'top_paid', rank: 7, rankDelta: 2, price: 3.99, currency: 'GBP', formattedPrice: '£3.99', snapshotDate: SEED_SNAPSHOT_DATE },

  // GB Top Grossing Tools
  { appId: 'ios_1444383602', country: 'gb', chartType: 'top_grossing_tools', rank: 2, rankDelta: 1, price: 0, currency: 'GBP', formattedPrice: 'Sub £9.99/yr', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_1454778585', country: 'gb', chartType: 'top_grossing_tools', rank: 5, rankDelta: 4, price: 0, currency: 'GBP', formattedPrice: 'IAP £9.99', snapshotDate: SEED_SNAPSHOT_DATE },

  // DE Top Paid
  { appId: 'ios_1059922058', country: 'de', chartType: 'top_paid', rank: 1, rankDelta: 4, price: 5.99, currency: 'EUR', formattedPrice: '€5.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_1164801111', country: 'de', chartType: 'top_paid', rank: 2, rankDelta: 0, price: 6.99, currency: 'EUR', formattedPrice: '€6.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_904237743', country: 'de', chartType: 'top_paid', rank: 3, rankDelta: 1, price: 9.99, currency: 'EUR', formattedPrice: '€9.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_373493387', country: 'de', chartType: 'top_paid', rank: 5, rankDelta: 2, price: 29.99, currency: 'EUR', formattedPrice: '€29.99', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_963034692', country: 'de', chartType: 'top_paid', rank: 8, rankDelta: -1, price: 5.99, currency: 'EUR', formattedPrice: '€5.99', snapshotDate: SEED_SNAPSHOT_DATE },

  // DE Top Grossing Tools
  { appId: 'ios_1444383602', country: 'de', chartType: 'top_grossing_tools', rank: 1, rankDelta: 0, price: 0, currency: 'EUR', formattedPrice: 'Sub €10.99/yr', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_885697368', country: 'de', chartType: 'top_grossing_tools', rank: 6, rankDelta: 3, price: 0, currency: 'EUR', formattedPrice: 'Sub €12.99/yr', snapshotDate: SEED_SNAPSHOT_DATE },

  // HK Top Paid
  { appId: 'ios_932747118', country: 'hk', chartType: 'top_paid', rank: 1, rankDelta: 0, price: 23, currency: 'HKD', formattedPrice: 'HK$23', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_1164801111', country: 'hk', chartType: 'top_paid', rank: 2, rankDelta: 1, price: 48, currency: 'HKD', formattedPrice: 'HK$48', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_866450515', country: 'hk', chartType: 'top_paid', rank: 3, rankDelta: 5, price: 33, currency: 'HKD', formattedPrice: 'HK$33', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_904237743', country: 'hk', chartType: 'top_paid', rank: 5, rankDelta: 2, price: 78, currency: 'HKD', formattedPrice: 'HK$78', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_373493387', country: 'hk', chartType: 'top_paid', rank: 7, rankDelta: 999, price: 198, currency: 'HKD', formattedPrice: 'HK$198', snapshotDate: SEED_SNAPSHOT_DATE },

  // HK Top Grossing Tools
  { appId: 'ios_1444383602', country: 'hk', chartType: 'top_grossing_tools', rank: 1, rankDelta: 0, price: 0, currency: 'HKD', formattedPrice: 'Sub HK$78/yr', snapshotDate: SEED_SNAPSHOT_DATE },

  // TW Top Paid
  { appId: 'ios_932747118', country: 'tw', chartType: 'top_paid', rank: 1, rankDelta: 0, price: 100, currency: 'TWD', formattedPrice: 'NT$100', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_866450515', country: 'tw', chartType: 'top_paid', rank: 2, rankDelta: 3, price: 130, currency: 'TWD', formattedPrice: 'NT$130', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_1164801111', country: 'tw', chartType: 'top_paid', rank: 3, rankDelta: 1, price: 190, currency: 'TWD', formattedPrice: 'NT$190', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_373493387', country: 'tw', chartType: 'top_paid', rank: 6, rankDelta: 4, price: 890, currency: 'TWD', formattedPrice: 'NT$890', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_904237743', country: 'tw', chartType: 'top_paid', rank: 8, rankDelta: -2, price: 330, currency: 'TWD', formattedPrice: 'NT$330', snapshotDate: SEED_SNAPSHOT_DATE },

  // TW Top Grossing Tools
  { appId: 'ios_1444383602', country: 'tw', chartType: 'top_grossing_tools', rank: 1, rankDelta: 0, price: 0, currency: 'TWD', formattedPrice: 'Sub NT$320/yr', snapshotDate: SEED_SNAPSHOT_DATE },
  { appId: 'ios_1454778585', country: 'tw', chartType: 'top_grossing_tools', rank: 6, rankDelta: 999, price: 0, currency: 'TWD', formattedPrice: 'IAP NT$320', snapshotDate: SEED_SNAPSHOT_DATE },
];

type SeedTeardownInput = Omit<TeardownRecord, 'status' | 'screenshots' | 'aiModel' | 'aiGeneratedAt'> & {
  status?: TeardownRecord['status'];
  screenshots?: string[];
  aiModel?: string;
  aiGeneratedAt?: string;
};

const RAW_SEED_TEARDOWNS: SeedTeardownInput[] = [
  {
    id: 'td_autosleep',
    appId: 'ios_1164801111',
    slug: 'autosleep-ios-1164801111',
    status: 'published',
    title: 'AutoSleep: Why a $5.99 Zero-Backend Sleep App Still Beats $70/yr Subscriptions',
    tldrSummary:
      'AutoSleep dominates Top Paid charts in 6 countries by converting Apple Watch HealthKit telemetry into an instant daily readiness score—with zero subscription fatigue and zero server bills.',
    targetPersona:
      'Apple Watch owners who resent paying $59–$79/year for Pillow or Sleep Cycle and care about strict on-device health privacy.',
    moatType:
      'Years of HealthKit edge-case heuristics + deeply ingrained word-of-mouth on r/AppleWatch as the canonical one-time purchase recommendation.',
    payReasonTags: ['Zero-Subscription Anchor', '100% On-Device HealthKit', 'Automatic Watch Detection'],
    painPoints: [
      {
        issue: 'Information-overloaded 2016 UI with confusing calibration dials',
        userQuoteSummary:
          'Multiple 1–2 star reviewers say the rings, lights-off timers, and 10+ sensitivity sliders feel like reading an airplane cockpit at 7 AM.',
        indieHijackAngle:
          'Build a calm, single-screen morning readiness brief with Apple Health sleep stages + 3 plain-language recovery takeaways and zero manual calibration.',
      },
      {
        issue: 'No shift-worker or daytime nap native workflow',
        userQuoteSummary:
          'Nurses, pilots, and night-shift engineers complain that sleep sessions crossing noon get split or miscalculated.',
        indieHijackAngle:
          'Launch a dedicated "Shift & Split-Sleep Tracker" using the exact same HealthKit APIs, explicitly marketed on nursing and aviation subreddits.',
      },
      {
        issue: 'Weak HRV + caffeine/alcohol tag correlation',
        userQuoteSummary:
          'Power users export CSVs to Excel because AutoSleep tagging feels buried behind 4 taps.',
        indieHijackAngle:
          'Ship a Lock Screen / Watch complication 1-tap evening journal (caffeine, late meal, workout) paired with automatic 30-day HRV impact charts.',
      },
    ],
    techStack: {
      framework: 'SwiftUI + WatchKit (Native)',
      localStorage: 'SwiftData / SQLite (GRDB.swift) + HealthKit Store',
      keySystemApis: ['HealthKit', 'WidgetKit', 'WatchConnectivity', 'BackgroundTasks'],
      matchedGithubRepos: ['groue/GRDB.swift', 'SFSafeSymbols/SFSafeSymbols', 'sindresorhus/Defaults'],
    },
    viewCount: 4820,
    voteWorthBuilding: 142,
    voteTooCrowded: 28,
    voteBuildingNow: 19,
    publishedAt: '2026-12-06',
    markdownContent: `## 1. Willingness-to-Pay Anatomy: Why Users Happily Pay $5.99 Upfront

Strip away the App Store marketing copy and AutoSleep's real conversion engine is **subscription fatigue**. Search \`r/AppleWatch\` for *"best sleep tracker"* and the top upvoted reply every week is essentially the same sentence: *"Just buy AutoSleep once for $6 and forget about $50/year subscriptions."*

Three psychological anchors drive near-frictionless conversion:

- **One-time purchase as an instant ROI comparison**: Every major competitor (Pillow, Sleep Cycle, Oura, Whoop) asks for $40–$360/year. Paying $5.99 once feels like saving $50 immediately.
- **Zero-effort passive capture**: Users do not want to press a "Going to bed" button every night. AutoSleep reads Watch accelerometer + heart-rate drop patterns automatically and detects sleep even when users forget.
- **On-device privacy trust**: Because HealthKit data never leaves the iPhone, health-conscious professionals in the US, Germany, and Japan treat it as a safe default.

> **5-Star Review Signal (US, verified buyer):** *"Bought this 4 years ago for less than a latte. Works automatically every single night without begging me for a monthly plan."*

## 2. Core Loop & Paywall Architecture

AutoSleep uses a **Hard Upfront Paid Gate ($5.99)** with zero in-app upsells inside the core sleep experience (it cross-promotes sibling apps *HeartWatch* and *AutoWake* via a quiet bundle).

1. **Onboarding (First 90 seconds)**: Requests HealthKit read permissions for \`sleepAnalysis\`, \`heartRate\`, \`heartRateVariabilitySDNN\`, and \`respiratoryRate\`. Immediately backfills the last 14 days of Apple Watch history so the first screen is populated on Day 1—**a critical retention trick**.
2. **Daily Morning Loop**: User wakes up -> checks iOS Widget or Watch Complication -> sees four rings (Sleep Duration, Quality, Deep Sleep, Sleep Bank) -> taps once to inspect Sleep Fuel / Readiness.
3. **Maintenance Cost**: Near zero. No cloud servers, no account system, no auth support tickets. One developer maintains a multi-million-dollar lifetime catalog with 95%+ net margin after Apple's 15% Small Business Program cut.

## 3. Cross-Region Performance & Arbitrage Signals

| Market | Top Paid Rank | Local Price | Positioning Signal |
| :--- | :--- | :--- | :--- |
| US | #1 | $5.99 | Dominant organic Reddit & YouTube word-of-mouth |
| JP | #2 | ¥900 | High Apple Watch penetration; sparse local competitors |
| GB | #1 | £5.99 | Evergreen holiday & January fitness surge |
| DE | #2 | €6.99 | Extreme privacy preference favors local-only apps |
| HK | #2 | HK$48 | High willingness to pay for watch utilities |
| TW | #3 | NT$190 | Strong English-tolerant tech buyer base |

<!-- AUTH_WALL_SPLIT -->

## 4. 1–2 Star Pain-Point Goldmine: Indie Hijack Playbook

Reading 120 recent 1-star and 2-star reviews reveals **three repeatable product failures** that a focused solo developer can exploit without competing head-on with AutoSleep's 10-year feature bloat:

1. **The "Cockpit UI" Backlash**: New Apple Watch buyers consistently complain that AutoSleep looks dated and overwhelming. Opening the app at 6:45 AM displays 9 competing metrics, red/green rings, and "Lights Off Calibration" settings that confuse non-engineers.
   - **Hijack Angle**: Position as *"The calm, modern one-time-purchase sleep brief for Apple Watch."* Show one bold readiness number, native Apple Sleep Stages timeline, and a 2-sentence plain-English insight.
2. **Shift Workers Are Completely Underserved**: Nurses, ER doctors, and remote engineers sleeping from 08:00 to 15:00 get broken "sleep bank" math because AutoSleep anchors around a standard midnight window.
   - **Hijack Angle**: Build a dedicated **Shift-Adaptive Sleep & Recovery Tracker** ($6.99 upfront). Target \`r/nursing\`, \`r/ems\`, and \`r/nightshift\` directly.
3. **High-Friction Habit Tagging**: AutoSleep buries lifestyle tags (caffeine after 2 PM, alcohol, late gym session). Users want automatic cause-and-effect correlations against their overnight HRV and resting heart rate.

## 5. MVP Technical Blueprint & Open-Source Arsenal

You do **not** need custom sleep-stage ML models anymore. Since watchOS 9+, Apple's native HealthKit already writes validated \`HKCategoryValueSleepAnalysis\` stages (\`asleepCore\`, \`asleepDeep\`, \`asleepREM\`, \`awake\`) directly into the on-device Health store!

### Recommended Local Schema (GRDB.swift / SQLite)
\`\`\`sql
CREATE TABLE night_summaries (
  night_key TEXT PRIMARY KEY, -- YYYY-MM-DD (shift-anchored)
  total_sleep_minutes INTEGER NOT NULL,
  deep_minutes INTEGER NOT NULL,
  rem_minutes INTEGER NOT NULL,
  avg_hrv_ms REAL,
  resting_hr REAL,
  readiness_score INTEGER NOT NULL,
  evening_tags_json TEXT DEFAULT '[]'
);
\`\`\`

### 2-Week Solo MVP Sprint Plan
- **Days 1–3**: Build \`HealthKitSleepReader\` querying \`HKCategoryType(.sleepAnalysis)\`, \`heartRateVariabilitySDNN\`, and \`restingHeartRate\`. Auto-backfill 30 days on first launch.
- **Days 4–6**: Implement shift-safe sleep window grouping + deterministic HRV baseline z-score readiness formula (zero server API needed).
- **Days 7–10**: Craft a crisp SwiftUI + Swift Charts morning dashboard, Lock Screen Widget (\`WidgetKit\`), and 1-tap evening tag intents (\`AppIntents\`).
- **Days 11–14**: Add CSV export, StoreKit 2 one-time purchase / lifetime unlock, and App Store screenshots contrasting *"Pay Once ($6.99) vs. $69/yr Subscriptions."*`,
  },
  {
    id: 'td_streaks',
    appId: 'ios_963034692',
    slug: 'streaks-ios-963034692',
    title: 'Streaks: Turning a 12-Task Constraint Into a Decade-Long Paid Habit Machine',
    tldrSummary:
      'Streaks proves that intentional product restraint—capping users at 12 daily habits with deep HealthKit auto-completion—outsells bloated Notion-style trackers at $5.99 upfront.',
    targetPersona:
      'Apple ecosystem users who abandon complex habit apps after 10 days and want tactile widgets + automatic HealthKit checkoffs.',
    moatType:
      'Apple Design Award halo, obsessive haptic polish, and automatic HealthKit goal completion (steps, mindful minutes, workouts).',
    payReasonTags: ['HealthKit Auto-Complete', 'Tactile Widgets', 'No Account Required'],
    painPoints: [
      {
        issue: 'Rigid 24-task hard cap frustrates power users with weekday/weekend routines',
        userQuoteSummary:
          'Long-time buyers leave 2-star reviews asking for context-based folders (Workday vs. Travel vs. Recovery) instead of cramming icons onto two pages.',
        indieHijackAngle:
          'Ship automatic Focus-Mode-aware habit packs (Work / Weekend / Travel) that swap your Home Screen widget automatically via iOS Focus Filters.',
      },
      {
        issue: 'Harsh streak reset anxiety causes users to quit after 1 missed sick day',
        userQuoteSummary:
          'Reviewers repeatedly cite losing a 140-day streak during flu recovery and uninstalling out of frustration.',
        indieHijackAngle:
          'Replace binary fragile streaks with a "Rolling 14-Day Momentum Score" + built-in Sick/Rest Day shield.',
      },
    ],
    techStack: {
      framework: 'SwiftUI + WidgetKit + AppIntents',
      localStorage: 'SwiftData + CloudKit Private DB (Free iCloud Sync)',
      keySystemApis: ['HealthKit', 'WidgetKit', 'AppIntents', 'FocusFilters'],
      matchedGithubRepos: ['groue/GRDB.swift', 'sindresorhus/Defaults', 'SFSafeSymbols/SFSafeSymbols'],
    },
    viewCount: 3610,
    voteWorthBuilding: 118,
    voteTooCrowded: 64,
    voteBuildingNow: 24,
    publishedAt: '2026-12-05',
    markdownContent: `## 1. Willingness-to-Pay Anatomy: Why Users Pay $5.99 for a Simple Checklist

Habit tracking looks brutally crowded on paper—yet Streaks sits in the Top 5 Paid apps in both the US and UK year after year. Users aren't paying for checkboxes; they pay for **zero-friction completion**:

- **Automatic HealthKit completion**: Walk 8,000 steps or finish a 20-minute run and Streaks marks the habit done without you ever opening the app.
- **Tactile interactive iOS Widgets**: Long-press right on the Home Screen with crisp haptic feedback and instant visual ring completion.
- **Zero-account iCloud sync**: No email verification wall, no cloud subscription, instant sync across iPhone, iPad, Watch, and Mac via Apple's free CloudKit private database.

## 2. Core Loop & Paywall Design

Streaks has **no paywall screen**—it converts directly on the App Store product page ($5.99 upfront). Its App Store screenshots do all the selling: high-contrast bold color palettes, giant crisp SF Symbols, and *"Automatically tracks Apple Health"* as Slide 2.

## 3. Cross-Region Performance & Arbitrage Signals

| Market | Top Paid Rank | Local Price | Observation |
| :--- | :--- | :--- | :--- |
| US | #4 | $5.99 | Huge New Year & Q4 spike (+5 ranks today) |
| GB | #2 | £5.99 | Consistently top 5 Health & Fitness paid |
| DE | #8 | €5.99 | Strong privacy appeal; limited German marketing |
| JP / TW | Unranked | ¥900 | Under-localized in East Asia compared to Forest |

<!-- AUTH_WALL_SPLIT -->

## 4. 1–2 Star Pain-Point Goldmine: Indie Hijack Playbook

1. **Fragile Streak Anxiety**: Over 35% of 1–2 star reviews mention losing a multi-month streak due to illness, flights across time zones, or forgetting to tap before midnight—and immediately abandoning the app.
   - **Hijack Angle**: Build a **"Forgiving Consistency Tracker"** featuring automatic Rest/Sick Day shields, timezone-safe midnight grace windows (until 3 AM), and a rolling 30-day completion percentage instead of punishing zero resets.
2. **No Focus-Mode Routines**: Users want different habits visible on workdays vs. travel days. Using Apple's \`SetFocusFilterIntent\`, an indie app can automatically switch the Home Screen widget's habit set when Work or Travel Focus activates.

## 5. MVP Technical Blueprint & Open-Source Arsenal

This is one of the highest ROI **2-week solo MVP** builds on iOS (Difficulty \`2/10\`, \`local_only\` + free CloudKit):

- **Persistence**: \`SwiftData\` with automatic CloudKit private database mirroring (zero server cost).
- **Interactive Widgets**: iOS 17+ \`Button(intent: ToggleHabitIntent(id: habit.id))\` lets users check off habits directly from the Home Screen without launching the app.
- **HealthKit Observer**: Register \`HKObserverQuery\` background delivery for steps, workouts, and mindful minutes so habits auto-complete silently.`,
  },
  {
    id: 'td_things3',
    appId: 'ios_904237743',
    slug: 'things-3-ios-904237743',
    title: 'Things 3: How Cultured Code Earns $79.97 Per Ecosystem User Without Subscriptions',
    tldrSummary:
      'Things 3 charges separate upfront prices for iPhone ($9.99), iPad ($19.99), and Mac ($49.99)—proving developers and designers will pay premium one-time fees for unmatched keyboard & UI craft.',
    targetPersona:
      'Designers, solo founders, and software engineers deep in the Apple ecosystem who despise Todoist subscriptions and Jira-like clutter.',
    moatType:
      'Unrivaled animation physics, instant custom sync engine (Things Cloud), and a cult following among Apple creatives.',
    payReasonTags: ['Craftsmanship Premium', 'Separate Platform Pricing', 'Instant Sync'],
    painPoints: [
      {
        issue: 'Zero Web or Windows/Linux access locks out developers on work laptops',
        userQuoteSummary:
          'Dozens of 2-star reviews say they love Things 3 on iPhone but had to abandon it when their employer issued a Windows or Linux workstation.',
        indieHijackAngle:
          'Build a local-first keyboard-driven task manager with Things-level minimalism that runs natively on iOS + Web/PWA via ElectricSQL or PowerSync.',
      },
      {
        issue: 'No file attachments, calendar time-blocking, or location reminders after 9 years',
        userQuoteSummary:
          'Power users complain that Cultured Code ships almost zero feature velocity while keeping calendar events read-only.',
        indieHijackAngle:
          'Combine Things 3 Today view with two-way drag-and-drop EventKit calendar time-blocking in a single calm screen.',
      },
    ],
    techStack: {
      framework: 'SwiftUI + AppKit / React PWA',
      localStorage: 'GRDB.swift + PowerSync / Local-First SQLite',
      keySystemApis: ['EventKit', 'WidgetKit', 'AppIntents', 'Spotlight'],
      matchedGithubRepos: ['powersync-ja/powersync-swift', 'groue/GRDB.swift', 'pointfreeco/swift-composable-architecture'],
    },
    viewCount: 5390,
    voteWorthBuilding: 167,
    voteTooCrowded: 89,
    voteBuildingNow: 31,
    publishedAt: '2026-12-06',
    markdownContent: `## 1. Willingness-to-Pay Anatomy: Selling Calmness at $79.97 Lifetime ARPU

While SaaS task managers fight over $4/month subscriptions, Cultured Code monetizes each device class separately ($9.99 iOS + $19.99 iPadOS + $49.99 macOS). Users pay willingly because Things 3 sells **cognitive quiet**:

- **Speed as a luxury feature**: Every tap, drag-to-insert Magic Plus button, and Quick Find (\`⌘K\`) executes under 16ms with zero loading spinners.
- **Opinionated GTD hierarchy**: Inbox -> Today -> Upcoming -> Anytime -> Someday eliminates the setup paralysis of Notion.

## 2. Core Loop & Paywall Mechanics

No trial on iOS ($9.99 upfront), paired with a 15-day free Mac trial downloaded from Cultured Code's site. Once a user enters 200 tasks on the Mac trial and sees instant sync, the $9.99 iPhone purchase is automatic.

## 3. Cross-Region Performance & Arbitrage Signals

| Market | Top Paid Rank | Local Price | Market Dynamic |
| :--- | :--- | :--- | :--- |
| US | #3 | $9.99 | Perennial top-5 paid productivity anchor |
| DE | #3 | €9.99 | Home market (Stuttgart); strong designer loyalty |
| JP | #4 | ¥1,500 | High praise for minimalist typography |
| TW | #8 | NT$330 | High developer adoption, price-sensitive students |

<!-- AUTH_WALL_SPLIT -->

## 4. 1–2 Star Pain-Point Goldmine: Indie Hijack Playbook

1. **The Cross-Platform Island**: The #1 recurring complaint in 2025–2026 reviews is the complete absence of a Web client. Developers who use a Mac at home and Linux/Windows at work literally cannot view their Today list.
   - **Hijack Angle**: Ship a **Local-First Cross-Platform Things Alternative** (iOS + Web + Desktop) backed by \`PowerSync\` or \`ElectricSQL\` with sub-20ms offline reads and instant conflict-free sync.
2. **Read-Only Calendar View**: Things 3 displays today's calendar events at the top, but refuses to let you drag a task onto a 2:00 PM slot. Adding native two-way \`EventKit\` time-blocking directly addresses the most upvoted user request of the last 5 years.

## 5. MVP Technical Blueprint & Open-Source Arsenal

- **Core Architecture**: Local SQLite via \`GRDB.swift\` on iOS paired with \`PowerSync\` (free tier handles thousands of indie users) for real-time Web + iOS sync.
- **Two-Way Time Blocking**: Read/write \`EKEventStore\` calendars via \`EventKit\` so dragging a task onto the timeline creates a real calendar block instantly.`,
  },
  {
    id: 'td_shadowrocket',
    appId: 'ios_932747118',
    slug: 'shadowrocket-ios-932747118',
    title: 'Shadowrocket: The $2.99 Rule-Based Network Utility Ruling HK, TW, and US Charts',
    tldrSummary:
      'At $2.99 with zero backend servers, Shadowrocket ranks #1 Paid in Hong Kong & Taiwan and #2 in the US by serving developers and global travelers who need deterministic split-tunneling.',
    targetPersona:
      'Developers, QA engineers, and cross-border remote workers who need programmable HTTP/SOCKS5 traffic inspection and rule-based routing on iOS.',
    moatType:
      'Massive ecosystem of community-maintained rule lists and deep mastery of Apple NEPacketTunnelProvider memory limits (50 MB cap).',
    payReasonTags: ['Zero-Backend Utility', 'Programmable Rules', 'Impulse $2.99 Price'],
    painPoints: [
      {
        issue: 'Intimidating raw config syntax and opaque error logs for non-network engineers',
        userQuoteSummary:
          '2-star reviewers mention broken rule subscriptions failing silently with no human-readable diagnostics.',
        indieHijackAngle:
          'Build a clean developer-focused iOS HTTP/HTTPS Traffic Inspector & Mock Proxy (Charles/Proxyman pocket companion) with visual JSON diffing and rule presets.',
      },
    ],
    techStack: {
      framework: 'Swift + NetworkExtension',
      localStorage: 'SQLite (GRDB.swift) + App Groups',
      keySystemApis: ['NetworkExtension', 'NEPacketTunnelProvider', 'WidgetKit'],
      matchedGithubRepos: ['groue/GRDB.swift', 'pointfreeco/swift-composable-architecture'],
    },
    viewCount: 6120,
    voteWorthBuilding: 94,
    voteTooCrowded: 77,
    voteBuildingNow: 12,
    publishedAt: '2026-12-07',
    markdownContent: `## 1. Willingness-to-Pay Anatomy: High-Frequency Utility at Impulse Pricing

Shadowrocket demonstrates the power of **$2.99 global volume pricing**. Rather than running costly relay bandwidth itself, Shadowrocket sells a pure client-side programmable rule engine—meaning **100% gross software margin** with zero server bandwidth bills.

## 2. Core Loop & Paywall Mechanics

One-time $2.99 purchase on the App Store. Zero subscriptions, zero ads, instant QR code / subscription URL import, and ultra-low battery footprint.

## 3. Cross-Region Performance & Arbitrage Signals

| Market | Top Paid Rank | Local Price | Regional Signal |
| :--- | :--- | :--- | :--- |
| HK | #1 | HK$23 | Undisputed #1 paid utility |
| TW | #1 | NT$100 | Consistently #1 paid utility |
| US | #2 | $2.99 | Massive cross-border & developer demand |
| JP | #6 | ¥480 | Rising rapidly (+NEW in top 10 today) |
| DE / GB | Unranked | €2.99 | Virtually zero European developer awareness |

<!-- AUTH_WALL_SPLIT -->

## 4. 1–2 Star Pain-Point Goldmine: Indie Hijack Playbook

Competing directly on proxy protocol parity is difficult, **but Shadowrocket's debugging UX is notoriously clunky**. Mobile engineers frequently try to use it for API debugging and hit a wall.

- **Hijack Angle**: Build a dedicated **Pocket API & Network Inspector** for iOS developers—focused purely on local TLS inspection, GraphQL/JSON pretty-printing, request replay, and offline mocking during QA testing ($9.99 upfront).

## 5. MVP Technical Blueprint & Open-Source Arsenal

- **Extension Memory Discipline**: iOS enforces a strict 50 MB RAM ceiling on \`NEPacketTunnelProvider\`. Keep the packet ring-buffer in C/Swift structs and flush structured request metadata into an App Group SQLite database via \`GRDB.swift\`.`,
  },
  {
    id: 'td_ankimobile',
    appId: 'ios_373493387',
    slug: 'ankimobile-ios-373493387',
    title: 'AnkiMobile Flashcards: How an Open-Source Ecosystem Commands $24.99 Upfront',
    tldrSummary:
      'AnkiMobile charges $24.99 upfront—4x the typical paid app price—and still hits #1 Paid in Japan and #5 in the US because medical students and language learners lock into FSRS spaced repetition.',
    targetPersona:
      'Medical students (USMLE/MCAT), JLPT Japanese learners, and law/bar exam candidates studying 1–3 hours every day.',
    moatType:
      'Free Desktop/Android flywheel feeding high-intent iOS buyers who fund the entire open-source ecosystem.',
    payReasonTags: ['High-Stakes Exam ROI', '$24.99 Anchor Pricing', 'FSRS Spaced Repetition'],
    painPoints: [
      {
        issue: 'Painful card creation on mobile and 2010-era HTML/CSS deck styling',
        userQuoteSummary:
          '1–2 star reviewers love the algorithm but hate spending hours formatting decks on a laptop before they can study on the train.',
        indieHijackAngle:
          'Build an AI-assisted camera/PDF-to-FSRS flashcard companion that exports/syncs directly with Anki .apkg decks—charging $9.99 upfront or $4.99/mo.',
      },
      {
        issue: 'No built-in speaking/pronunciation feedback for language decks',
        userQuoteSummary:
          'Japanese and English learners in JP/TW reviews wish cards could grade spoken recall hands-free during commutes.',
        indieHijackAngle:
          'Create a hands-free Commute Voice Flashcard Player using Apple Speech / on-device MLX Whisper that drills Anki decks over AirPods.',
      },
    ],
    techStack: {
      framework: 'SwiftUI + On-Device MLX / Speech',
      localStorage: 'SQLite (GRDB.swift) + .apkg Zip Importer',
      keySystemApis: ['Speech', 'AVFoundation', 'VisionKit'],
      matchedGithubRepos: ['groue/GRDB.swift', 'ml-explore/mlx-swift', 'AudioKit/AudioKit'],
    },
    viewCount: 4180,
    voteWorthBuilding: 184,
    voteTooCrowded: 31,
    voteBuildingNow: 27,
    publishedAt: '2026-12-07',
    markdownContent: `## 1. Willingness-to-Pay Anatomy: High-Stakes Exam ROI Justifies $24.99

Most indie developers are terrified to price above $4.99. AnkiMobile proves that when your app directly impacts **career-defining exam scores** (USMLE Step 1, JLPT N1, Bar Exam), $24.99 (¥4,000 in Japan) is a no-brainer bargain compared to $400 prep courses.

## 2. Core Loop & Business Model

Anki's genius funnel: Desktop (macOS/Windows/Linux) and Android are 100% free. Users build thousands of cards on desktop, then buy the $24.99 iOS app so they can review during commutes. That single iOS SKU funds the entire creator's business with zero marketing spend.

## 3. Cross-Region Performance & Arbitrage Signals

| Market | Top Paid Rank | Local Price | Demand Driver |
| :--- | :--- | :--- | :--- |
| JP | #1 | ¥4,000 | Massive English & certification exam culture |
| US | #5 | $24.99 | Pre-med, medical school, and MCAT cohorts |
| DE | #5 | €29.99 | Staatsexamen (medicine & law) adoption |
| TW / HK | #6–7 | NT$890 / HK$198 | Strong university exam & language prep |

<!-- AUTH_WALL_SPLIT -->

## 4. 1–2 Star Pain-Point Goldmine: Indie Hijack Playbook

1. **Zero Hands-Free Commute Mode**: Commuters in Tokyo, London, and NYC cannot tap tiny buttons on crowded trains. An AirPods voice-driven FSRS study app that imports existing \`.apkg\` decks solves a massive daily friction point.
2. **Brutal Mobile Deck Authoring**: Turning lecture slides or textbook photos into clean cloze-deletion flashcards on iPhone takes 10x too long in stock AnkiMobile.

## 5. MVP Technical Blueprint & Open-Source Arsenal

- **FSRS Algorithm**: The open-source FSRS-5 spaced-repetition formula is ~120 lines of pure math—zero cloud needed.
- **Anki Compatibility**: \`.apkg\` files are simply ZIP archives containing a SQLite \`collection.anki21\` database + media folder. Parse them natively in Swift using \`GRDB.swift\`.
- **On-Device Voice / OCR**: Pair Apple \`VisionKit\` (Live Text) with \`ml-explore/mlx-swift\` or Apple \`Speech\` framework for offline commute review.`,
  },
  {
    id: 'td_forest',
    appId: 'ios_866450515',
    slug: 'forest-focus-ios-866450515',
    title: 'Forest: Gamifying Emotional Loss Aversion Into 48,000+ Paid Reviews',
    tldrSummary:
      'Forest monetizes a simple 25-minute Pomodoro timer at $3.99 upfront + cosmetic tree IAPs by making phone distraction feel like killing a virtual sapling.',
    targetPersona:
      'University students and ADHD-prone remote workers who ignore generic timers but respond strongly to visual accountability.',
    moatType:
      'Emotional loss-aversion mechanic + real-tree planting brand partnership + study-with-friends room lock-in.',
    payReasonTags: ['Emotional Loss Aversion', 'Hybrid Upfront + IAP', 'ScreenTime Blocking'],
    painPoints: [
      {
        issue: 'Recent push toward Plus subscription angered long-time upfront buyers',
        userQuoteSummary:
          'Hundreds of 1-star reviews in late 2025–2026 call out new subscription paywalls added on top of a paid app.',
        indieHijackAngle:
          'Launch a strictly "No-Subscription Forever" ScreenTime + Deep Work Sanctuary app ($4.99 upfront) explicitly honoring one-time buyers.',
      },
    ],
    techStack: {
      framework: 'SwiftUI + FamilyControls (Screen Time API)',
      localStorage: 'SwiftData + Local Notifications',
      keySystemApis: ['FamilyControls', 'ManagedSettings', 'ActivityKit (Live Activities)'],
      matchedGithubRepos: ['exyte/PopupView', 'sindresorhus/Defaults'],
    },
    viewCount: 3240,
    voteWorthBuilding: 129,
    voteTooCrowded: 71,
    voteBuildingNow: 22,
    publishedAt: '2026-12-04',
    markdownContent: `## 1. Willingness-to-Pay Anatomy: Behavioral Economics Beat Feature Lists

A Pomodoro timer takes 2 hours to code. Forest earns millions because it reframes a boring countdown into **loss aversion**: leave the app to scroll TikTok and your tree withers permanently inside your daily forest garden.

## 2. Core Loop & Hybrid Monetization

$3.99 upfront purchase + optional coin packs for rare tree species + Live Activities countdown on the Dynamic Island.

## 3. Cross-Region Performance & Arbitrage Signals

| Market | Top Paid Rank | Local Price | Regional Signal |
| :--- | :--- | :--- | :--- |
| TW | #2 | NT$130 | Home market (Seekrtech); massive student word-of-mouth |
| JP | #3 | ¥600 | Huge study-vlog & Juken exam culture |
| HK | #3 | HK$33 | Top student productivity staple |
| US | #6 | $3.99 | Strong ADHD & remote-work audience |

<!-- AUTH_WALL_SPLIT -->

## 4. 1–2 Star Pain-Point Goldmine: Indie Hijack Playbook

1. **The Subscription Revolt**: Forest introduced a recurring subscription tier on top of its paid app price, sparking a wave of 1-star backlash on Reddit and the App Store.
2. **Weak Native App Blocking**: Historically Forest only detected leaving the app rather than enforcing hard iOS \`FamilyControls\` shields on specific distracting apps while allowing Spotify or Notion.
   - **Hijack Angle**: Pair a cozy illustrated focus world with strict selective \`ManagedSettings\` app blocking (block Instagram/X, allow Calendar/Docs) at a pure $4.99 one-time price.

## 5. MVP Technical Blueprint & Open-Source Arsenal

- **True OS-Level Blocking**: Use Apple's \`FamilyControls\` + \`ManagedSettings\` + \`DeviceActivity\` frameworks to shield distracting apps during focus blocks.
- **Dynamic Island Presence**: Render live countdown + growing progress in \`ActivityKit\` so the user feels constant gentle accountability even when the phone is locked.`,
  },
  {
    id: 'td_moneystats',
    appId: 'ios_1059922058',
    slug: 'moneystats-ios-1059922058',
    title: 'MoneyStats: The German Privacy-First Cashflow App Missing From US & Japan',
    tldrSummary:
      'MoneyStats hits #1 Paid in Germany and #4 in the UK with 100% offline cashflow forecasting—revealing a clear cross-region arbitrage gap in the US, Japan, and Taiwan.',
    targetPersona:
      'Privacy-conscious households and freelancers who refuse to hand bank credentials to Plaid-connected SaaS budget apps.',
    moatType:
      'Forward-looking recurring bill projection + strict zero-bank-login offline architecture.',
    payReasonTags: ['No Bank Login Required', '12-Month Cashflow Forecast', 'European Privacy Fit'],
    painPoints: [
      {
        issue: 'Manual transaction entry feels tedious without fast Receipt OCR or Apple Pay Shortcuts',
        userQuoteSummary:
          '2-star reviewers love the privacy but stop logging expenses after 3 weeks because typing each coffee takes 20 seconds.',
        indieHijackAngle:
          'Pair an offline-first cashflow forecaster with Apple Pay Wallet Transaction Automation (\`AppIntents\`) + instant on-device receipt OCR so logging takes 0 seconds.',
      },
    ],
    techStack: {
      framework: 'SwiftUI + Swift Charts + AppIntents',
      localStorage: 'SQLite (GRDB.swift) + Encrypted iCloud Backup',
      keySystemApis: ['AppIntents', 'VisionKit', 'WidgetKit'],
      matchedGithubRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'SFSafeSymbols/SFSafeSymbols'],
    },
    viewCount: 2870,
    voteWorthBuilding: 156,
    voteTooCrowded: 21,
    voteBuildingNow: 15,
    publishedAt: '2026-12-07',
    markdownContent: `## 1. Willingness-to-Pay Anatomy: Anti-Plaid Privacy & Future Cashflow

Most US finance apps (Monarch, Copilot, YNAB) charge $99–$109/year and demand live bank credentials. MoneyStats climbs to **#1 Paid in Germany (€5.99)** and **#4 in the UK (£4.99)** by offering the exact opposite: **zero bank logins, zero servers, and a clean 12-month projected balance graph**.

## 2. Core Loop & Paywall Design

One-time upfront price (€5.99) with optional Pro widget/CSV export unlock. Users enter recurring rent, salary, and subscriptions once, then watch their projected end-of-year cash curve adjust live whenever they add an expense.

## 3. Cross-Region Performance & Arbitrage Signals

| Market | Top Paid Rank | Local Price | Arbitrage Opportunity |
| :--- | :--- | :--- | :--- |
| DE | #1 | €5.99 | Proven massive demand (+4 ranks today) |
| GB | #4 | £4.99 | Rapidly climbing (+7 ranks today) |
| US / JP / TW | Unranked | — | Huge open gap for a localized anti-subscription cashflow app! |

<!-- AUTH_WALL_SPLIT -->

## 4. 1–2 Star Pain-Point Goldmine: Indie Hijack Playbook

1. **Manual Logging Fatigue**: Every offline budget app suffers 30-day drop-off from manual typing.
   - **Hijack Angle**: Leverage iOS 17+ **Apple Wallet / Apple Pay Automation Triggers** inside Apple Shortcuts (\`AppIntents\`). Every time the user taps Apple Pay at a cafe, your app automatically logs merchant + amount locally with zero bank API and zero typing!
2. **Japan & Taiwan Kakeibo Localization Gap**: Japan has a deeply rooted *Kakeibo* (household ledger) culture with high iOS paid conversion, yet almost no modern SwiftUI offline cashflow forecaster with Japanese receipt OCR.

## 5. MVP Technical Blueprint & Open-Source Arsenal

- **Zero-Tap Expense Capture**: Expose an \`AppIntent\` (\`LogApplePayTransactionIntent\`) with a 2-step guided Shortcuts automation setup during onboarding.
- **Deterministic Forecasting Engine**: Store recurring rules (RRULE-like monthly/biweekly intervals) in \`GRDB.swift\` and compute 365-day daily balance projections in <5ms locally for \`Swift Charts\`.`,
  },
  {
    id: 'td_waterllama',
    appId: 'ios_1454778585',
    slug: 'waterllama-ios-1454778585',
    title: 'Waterllama: How a 2-Person Indie Team Out-Grossed Corporate Hydration Apps',
    tldrSummary:
      'Waterllama climbs to #4 Grossing Tools in the US by turning hydration tracking into charming collectible characters, beverage-specific hydration ratios, and a smart lifetime + annual paywall.',
    targetPersona:
      'Everyday iPhone & Apple Watch users who want a delightful, non-clinical daily health micro-habit.',
    moatType:
      'Signature whimsical vector art direction + beverage hydration science (coffee = 80%, tea = 95%, wine = negative offset).',
    payReasonTags: ['Delightful Visual Craft', 'Beverage Hydration Math', 'Watch Complication'],
    painPoints: [
      {
        issue: 'Users want electrolyte (sodium/potassium) and caffeine half-life tracking in the same tap',
        userQuoteSummary:
          'Runners and biohackers in 2-star reviews say they had to install a second app for caffeine cutoff timing and electrolytes.',
        indieHijackAngle:
          'Build a minimalist **Caffeine Half-Life + Electrolyte Hydration Tracker** specifically for athletes & engineers who want sleep-safe caffeine cutoffs.',
      },
    ],
    techStack: {
      framework: 'SwiftUI + RevenueCat + WatchKit',
      localStorage: 'SwiftData + HealthKit',
      keySystemApis: ['HealthKit', 'WidgetKit', 'WatchConnectivity'],
      matchedGithubRepos: ['RevenueCat/purchases-ios', 'exyte/PopupView', 'sindresorhus/Defaults'],
    },
    viewCount: 3910,
    voteWorthBuilding: 112,
    voteTooCrowded: 54,
    voteBuildingNow: 18,
    publishedAt: '2026-12-06',
    markdownContent: `## 1. Willingness-to-Pay Anatomy: Personality Beats Utility

Hydration trackers are a classic "solved" category, yet a tiny independent studio consistently out-grosses VC-backed competitors. Their secret is **emotional delight + nuanced beverage math**: logging an iced latte or matcha actually adjusts your true hydration percentage rather than treating every liquid as plain water.

## 2. Core Loop & Paywall Design

Freemium with a famously effective onboarding paywall (powered by RevenueCat): lets users log plain water for free, then gates 40+ custom beverages (coffee, smoothies, sparkling water), Apple Watch sync, and collectible character packs behind a $9.99 Lifetime or $4.99/year offer.

## 3. Cross-Region Performance & Arbitrage Signals

| Market | Grossing Tools Rank | Pricing | Signal |
| :--- | :--- | :--- | :--- |
| US | #4 | Freemium + $9.99 IAP | Surging (+6 ranks today) |
| GB | #5 | Freemium + £9.99 IAP | High organic App Store featuring |
| TW / JP | #6 / #8 | NEW entry | Strong traction with cute character aesthetic |

<!-- AUTH_WALL_SPLIT -->

## 4. 1–2 Star Pain-Point Goldmine: Indie Hijack Playbook

1. **Caffeine Sleep Cutoff Blindspot**: Coffee drinkers already log every cup in hydration apps—yet almost no tracker connects that exact tap to a real-time **5.7-hour caffeine half-life decay curve** showing how much caffeine remains in your blood at 11:00 PM.
   - **Hijack Angle**: Build a sleek **Caffeine & Hydration Decay Tracker** targeting engineers, runners, and biohackers ($4.99 upfront or $9.99 lifetime).

## 5. MVP Technical Blueprint & Open-Source Arsenal

- **Paywall Optimization**: Integrate \`RevenueCat/purchases-ios\` to A/B test Annual vs. Lifetime pricing anchors in 1 hour.
- **HealthKit Sync**: Write directly to \`HKQuantityType(.dietaryWater)\` and \`HKQuantityType(.dietaryCaffeine)\` so Apple Health stays the canonical source of truth.`,
  },
  {
    id: 'td_goodnotes6',
    appId: 'ios_1444383602',
    slug: 'goodnotes-6-ios-1444383602',
    status: 'draft',
    title: 'Goodnotes 6: Inside the #1 Grossing Productivity Engine & Why One-Time Buyers Rebelled',
    tldrSummary:
      'Goodnotes 6 holds #1 Top Grossing Productivity across 6 regions by dominating university PDF annotation—but its forced Goodnotes 5 -> 6 subscription migration created a massive opening for local-first one-time-purchase note apps.',
    targetPersona:
      'University STEM students, medical residents, and iPad Apple Pencil owners annotating 200-page lecture PDFs daily.',
    moatType:
      'Sub-millisecond Apple Pencil ink engine, deep folder + template marketplace ecosystem, and viral TikTok/YouTube "Study With Me" aesthetics.',
    payReasonTags: ['Exam-Season Lock-In', 'Apple Pencil Ink Feel', 'PDF Lecture Workflow'],
    painPoints: [
      {
        issue: 'Forced subscription upsell and nagging upgrade banners angered Goodnotes 5 buyers',
        userQuoteSummary:
          'Thousands of 1-star reviews criticize paying $9.99/yr for AI math features they never asked for while experiencing worse battery drain on iPad.',
        indieHijackAngle:
          'Ship a blazing-fast, zero-AI-bloat PDF & Pencil Lecture Annotator using native Apple PencilKit ($14.99 one-time) with pure iCloud Drive folder storage (no proprietary lock-in).',
      },
      {
        issue: 'Proprietary sync archive makes backing up raw PDFs to Obsidian or Notion painful',
        userQuoteSummary:
          'Engineering and CS students complain their handwritten notes are trapped inside Goodnotes databases instead of standard markdown + annotated PDF files.',
        indieHijackAngle:
          'Store every notebook as an open folder of standard PDFs + sidecar SVG ink layers synced cleanly to iCloud Drive, Git, or Obsidian vaults.',
      },
    ],
    techStack: {
      framework: 'SwiftUI + PencilKit + PDFKit',
      localStorage: 'iCloud Drive FileProvider + Local SQLite Index (GRDB.swift)',
      keySystemApis: ['PencilKit', 'PDFKit', 'VisionKit', 'CoreSpotlight'],
      matchedGithubRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'SFSafeSymbols/SFSafeSymbols'],
    },
    aiModel: 'gemini-4-hydrogen',
    aiGeneratedAt: '2026-12-08T03:15:00Z',
    viewCount: 0,
    voteWorthBuilding: 0,
    voteTooCrowded: 0,
    voteBuildingNow: 0,
    publishedAt: '2026-12-08',
    markdownContent: `## 1. Willingness-to-Pay Anatomy: Why Students Pay Every Semester

Goodnotes 6 sits at **#1 Top Grossing Productivity** across the US, Japan, Germany, Hong Kong, and Taiwan simultaneously. Students happily convert during the first two weeks of every semester because the app becomes their **entire academic binder**:

- **Zero friction from syllabus PDF to handwritten margin notes**: Drop a 150-slide university PDF into Goodnotes and start highlighting with Apple Pencil in 2 seconds.
- **Social proof loop**: Millions of TikTok and YouTube "iPad Study Setup" videos showcase Goodnotes templates, driving near-zero CAC organic acquisition.
- **High switching cost**: Once a medical or engineering student stores 4 semesters of handwritten diagrams inside Goodnotes, churning mid-degree feels unthinkable.

## 2. Core Loop & Paywall Architecture

Freemium with a **3-notebook hard cap** on the free tier. Users experience the full ink feel during Week 1 of classes, hit the 4th course notebook limit on Monday morning, and immediately face a two-option paywall: **$9.99/year subscription** (cross-platform sync) or **$29.99 one-time Apple-only unlock**.

## 3. Cross-Region Performance & Arbitrage Signals

| Market | Grossing Tools Rank | Pricing | Demand Pattern |
| :--- | :--- | :--- | :--- |
| US | #1 | $9.99/yr or $29.99 | Back-to-school August & January surges |
| JP | #1 | ¥1,350/yr | Massive iPad Air + Pencil university adoption |
| DE | #1 | €10.99/yr | Strong engineering & law lecture annotation |
| HK / TW | #1 / #1 | HK$78 / NT$320 | Highest global iPad-per-student density |

<!-- AUTH_WALL_SPLIT -->

## 4. 1–2 Star Pain-Point Goldmine: Indie Hijack Playbook

Recent 1-star and 2-star reviews expose **two clear strategic wedges** that a focused solo developer can win without rebuilding Goodnotes' entire marketplace:

1. **Battery Drain & AI Bloat Fatigue**: Students on iPad Air complain that Goodnotes 6's background AI handwriting checks heat up the iPad and drain 25% battery per 90-minute lecture.
   - **Hijack Angle**: Market as **"The Lightweight Zero-AI Lecture PDF Annotator"** built purely on native Apple \`PencilKit\` + \`PDFKit\` with 3x lower thermal footprint and a clean $12.99 one-time price.
2. **File Lock-In Frustration**: Technical students using Obsidian, Notion, or Zotero hate exporting PDFs manually after every class.
   - **Hijack Angle**: Use standard local PDFs directly inside \`iCloud Drive\` (Document-based SwiftUI app) so annotated files immediately appear in macOS Finder and Obsidian vaults with zero export step.

## 5. MVP Technical Blueprint & Open-Source Arsenal

You do not need a custom Metal stroke rasterizer for v1—Apple's native \`PKCanvasView\` (\`PencilKit\`) gives you 120Hz ProMotion Apple Pencil latency and pressure curves for free.

### Recommended Local Index Schema (GRDB.swift)
\`\`\`sql
CREATE TABLE annotated_pdfs (
  file_bookmark_hash TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  folder_path TEXT NOT NULL,
  page_count INTEGER NOT NULL,
  ocr_fulltext TEXT DEFAULT '',
  last_opened_at TEXT NOT NULL
);
\`\`\`

### 3-Week Solo MVP Sprint Plan
- **Week 1**: Build a SwiftUI \`DocumentGroup\` wrapper pairing \`PDFView\` (\`PDFKit\`) with overlaid \`PKCanvasView\` layers saved directly as PDF annotations.
- **Week 2**: Index handwritten strokes using Apple's on-device \`VisionKit\` handwriting recognition into an FTS5 SQLite index via \`GRDB.swift\` for instant cross-notebook search.
- **Week 3**: Ship StoreKit 2 one-time unlock ($12.99), split-screen dual-PDF review mode, and launch on \`r/iPad\`, \`r/ObsidianMD\`, and \`r/medicalschool\`.`,
  },
  {
    id: 'td_procreate_pocket',
    appId: 'ios_916366645',
    slug: 'procreate-pocket-ios-916366645',
    status: 'draft',
    title: 'Procreate Pocket: Why a $5.99 Zero-Subscription Studio App Dominates Mobile Creation',
    tldrSummary:
      'Procreate Pocket remains a perennial Top 10 Paid app in the US and Japan by packing desktop-grade Metal painting into a $5.99 one-time purchase—proving creators aggressively reject Adobe-style subscriptions.',
    targetPersona:
      'Illustrators, tattoo artists, indie game spriters, and commuter sketchers who want an instant pocket canvas without an Adobe Creative Cloud plan.',
    moatType:
      'Proprietary Valkyrie Metal graphics engine, massive community brush ecosystem, and iconic anti-subscription brand positioning.',
    payReasonTags: ['Anti-Adobe Positioning', '60fps Metal Engine', 'One-Time $5.99 Price'],
    painPoints: [
      {
        issue: 'No true vector / SVG or pixel-art crisp grid workflow for icon & indie game creators',
        userQuoteSummary:
          'Designers and indie game devs leave 2-star reviews noting blurry scaling when trying to draw crisp app icons, logos, or retro pixel sprites.',
        indieHijackAngle:
          'Build a dedicated **$7.99 One-Time Pocket Pixel & Sprite Studio** (with real-time tilemap preview, animation onion-skinning, and Aseprite .ase export) instead of fighting Procreate in painterly illustration.',
      },
      {
        issue: 'No automatic iCloud sync between iPhone Pocket and iPad canvases',
        userQuoteSummary:
          'Artists repeatedly complain that sketches started on the train in Procreate Pocket must be AirDropped manually to iPad.',
        indieHijackAngle:
          'Make seamless automatic iCloud Drive canvas sync between iPhone, iPad, and macOS the headline App Store screenshot #1.',
      },
    ],
    techStack: {
      framework: 'SwiftUI + MetalKit + CoreImage',
      localStorage: 'iCloud Drive Document Package + Local Undo Stack',
      keySystemApis: ['MetalKit', 'CoreImage', 'PencilKit', 'UniformTypeIdentifiers'],
      matchedGithubRepos: ['SFSafeSymbols/SFSafeSymbols', 'sindresorhus/Defaults'],
    },
    aiModel: 'gemini-4-hydrogen',
    aiGeneratedAt: '2026-12-08T03:20:00Z',
    viewCount: 0,
    voteWorthBuilding: 0,
    voteTooCrowded: 0,
    voteBuildingNow: 0,
    publishedAt: '2026-12-08',
    markdownContent: `## 1. Willingness-to-Pay Anatomy: The Anti-Subscription Rallying Cry

Procreate Pocket commands **#7 Top Paid in the US ($5.99)** and **#8 in Japan (¥900)** with zero paid ads. Its pricing itself is a viral marketing weapon: every time Adobe raises Creative Cloud prices, artists flood social media praising Procreate's one-time purchase pledge.

## 2. Core Loop & Paywall Architecture

Pure **Hard Upfront Paid Gate ($5.99)**. Zero subscriptions, zero brush paywalls, zero login screen. Opening the app drops the artist directly into their gallery in under 400ms.

## 3. Cross-Region Performance & Arbitrage Signals

| Market | Top Paid Rank | Local Price | Signal |
| :--- | :--- | :--- | :--- |
| US | #7 | $5.99 | Evergreen holiday & iPhone upgrade surge |
| JP | #8 | ¥900 | Deep manga, doujin, and character sketch culture |

<!-- AUTH_WALL_SPLIT -->

## 4. 1–2 Star Pain-Point Goldmine: Indie Hijack Playbook

Do **not** try to out-build Procreate's general painterly brush engine as a solo developer (Difficulty \`9/10\`). Instead, hijack the **two adjacent creative workflows Procreate explicitly refuses to serve**:

1. **Pixel Art & Game Sprite Animation**: Pixel artists struggle with anti-aliased brushes and lack animation timelines with sprite-sheet PNG/Aseprite export. A focused **Pocket Pixel & Isometric Studio** is a \`4/10\` solo build with passionate indie-game buyers.
2. **Cross-Device iCloud Continuity**: Artists lose work when resetting phones because Procreate stores canvases strictly locally inside the app sandbox with no automatic iCloud sync.

## 5. MVP Technical Blueprint & Open-Source Arsenal

- **Crisp Nearest-Neighbor Metal Canvas**: For a pixel/sprite studio wedge, a 2D integer-grid \`MTKView\` shader with nearest-neighbor sampling takes under 400 lines of Swift + Metal—delivering locked 120fps zooming with zero memory bloat.
- **Open Export Formats**: Export standard \`.aseprite\`, animated GIF, and JSON sprite atlases directly to iCloud Drive so artists can drop assets straight into Godot, Unity, or SwiftUI.`,
  },
];

export const SEED_TEARDOWNS: TeardownRecord[] = RAW_SEED_TEARDOWNS.map((td) => {
  const storeId = td.appId.replace(/^ios_/, '');
  const media = APP_MEDIA[storeId];
  return {
    ...td,
    status: td.status ?? 'published',
    screenshots: td.screenshots?.length ? td.screenshots : (media?.screenshots ?? []),
    aiModel: td.aiModel ?? 'gemini-4-hydrogen',
    aiGeneratedAt: td.aiGeneratedAt ?? `${td.publishedAt}T08:00:00Z`,
  };
});

export const SEED_GITHUB_TOOLS: GithubTool[] = [
  {
    repoFullName: 'groue/GRDB.swift',
    htmlUrl: 'https://github.com/groue/GRDB.swift',
    description:
      'A toolkit for SQLite databases on iOS/macOS with Swift concurrency, ValueObservation, and zero-overhead local-first queries.',
    stars: 7480,
    recentStarGrowth: 190,
    primaryLanguage: 'Swift',
    categoryTag: 'local-db',
    aiIndieUseCase:
      'Power pure offline-first paid utilities (sleep analytics, budget ledgers, flashcard decks) with instant reactive queries and $0 backend hosting cost.',
    matchedTeardownSlugs: [
      'autosleep-ios-1164801111',
      'moneystats-ios-1059922058',
      'ankimobile-ios-373493387',
      'shadowrocket-ios-932747118',
    ],
    lastSyncedAt: SEED_SNAPSHOT_DATE,
  },
  {
    repoFullName: 'RevenueCat/purchases-ios',
    htmlUrl: 'https://github.com/RevenueCat/purchases-ios',
    description:
      'In-app purchases, subscriptions, paywall A/B testing, and StoreKit 2 receipt validation made effortless for iOS apps.',
    stars: 2890,
    recentStarGrowth: 145,
    primaryLanguage: 'Swift',
    categoryTag: 'paywall-iap',
    aiIndieUseCase:
      'Ship hybrid Lifetime + Annual paywalls like Waterllama and test price anchors across US/JP/DE markets in under an afternoon.',
    matchedTeardownSlugs: ['waterllama-ios-1454778585', 'moneystats-ios-1059922058'],
    lastSyncedAt: SEED_SNAPSHOT_DATE,
  },
  {
    repoFullName: 'powersync-ja/powersync-swift',
    htmlUrl: 'https://github.com/powersync-ja/powersync-swift',
    description:
      'Local-first SQLite sync SDK for Swift/iOS that keeps on-device databases seamlessly synchronized with Postgres & Web clients.',
    stars: 1120,
    recentStarGrowth: 240,
    primaryLanguage: 'Swift',
    categoryTag: 'local-db',
    aiIndieUseCase:
      'Hijack Apple-only paid apps like Things 3 by offering sub-16ms offline iOS speed PLUS real-time Web & Windows sync.',
    matchedTeardownSlugs: ['things-3-ios-904237743'],
    lastSyncedAt: SEED_SNAPSHOT_DATE,
  },
  {
    repoFullName: 'ml-explore/mlx-swift',
    htmlUrl: 'https://github.com/ml-explore/mlx-swift',
    description:
      'Apple Silicon machine learning array framework in Swift for running quantized LLMs and Whisper models 100% on-device.',
    stars: 3420,
    recentStarGrowth: 410,
    primaryLanguage: 'Swift',
    categoryTag: 'on-device-ai',
    aiIndieUseCase:
      'Build zero-API-cost on-device voice flashcard tutors, private journal summarizers, and offline receipt parsers with one-time paid pricing.',
    matchedTeardownSlugs: ['ankimobile-ios-373493387'],
    lastSyncedAt: SEED_SNAPSHOT_DATE,
  },
  {
    repoFullName: 'pointfreeco/swift-composable-architecture',
    htmlUrl: 'https://github.com/pointfreeco/swift-composable-architecture',
    description:
      'A library for building iOS applications in a consistent, testable, and modular way with deterministic state management.',
    stars: 13250,
    recentStarGrowth: 210,
    primaryLanguage: 'Swift',
    categoryTag: 'ui-kit',
    aiIndieUseCase:
      'Keep complex productivity & network utility apps maintainable as a solo developer with fast unit tests on every user flow.',
    matchedTeardownSlugs: ['things-3-ios-904237743', 'shadowrocket-ios-932747118'],
    lastSyncedAt: SEED_SNAPSHOT_DATE,
  },
  {
    repoFullName: 'exyte/PopupView',
    htmlUrl: 'https://github.com/exyte/PopupView',
    description:
      'Crafted SwiftUI toasts, bottom sheets, and micro-interaction popups with spring physics out of the box.',
    stars: 5610,
    recentStarGrowth: 130,
    primaryLanguage: 'Swift',
    categoryTag: 'ui-kit',
    aiIndieUseCase:
      'Replicate the tactile delight and quick-log bottom sheets that drive 5-star reviews in Waterllama and Forest.',
    matchedTeardownSlugs: ['waterllama-ios-1454778585', 'forest-focus-ios-866450515'],
    lastSyncedAt: SEED_SNAPSHOT_DATE,
  },
  {
    repoFullName: 'AudioKit/AudioKit',
    htmlUrl: 'https://github.com/AudioKit/AudioKit',
    description:
      'Powerful audio synthesis, processing, and analysis platform for iOS, macOS, and tvOS.',
    stars: 11040,
    recentStarGrowth: 165,
    primaryLanguage: 'Swift',
    categoryTag: 'audio-video',
    aiIndieUseCase:
      'Ship ambient focus soundscapes, white-noise sleep mixers, or spoken flashcard drills with studio-grade low-latency audio.',
    matchedTeardownSlugs: ['ankimobile-ios-373493387', 'forest-focus-ios-866450515'],
    lastSyncedAt: SEED_SNAPSHOT_DATE,
  },
  {
    repoFullName: 'sindresorhus/Defaults',
    htmlUrl: 'https://github.com/sindresorhus/Defaults',
    description:
      'Swifty and modern type-safe UserDefaults wrapper supporting Codable, SwiftUI @Default property wrapper, and observation.',
    stars: 3180,
    recentStarGrowth: 95,
    primaryLanguage: 'Swift',
    categoryTag: 'local-db',
    aiIndieUseCase:
      'Eliminate boilerplate for widget settings, onboarding flags, and custom user thresholds in lightweight 2-week paid utilities.',
    matchedTeardownSlugs: [
      'autosleep-ios-1164801111',
      'streaks-ios-963034692',
      'waterllama-ios-1454778585',
    ],
    lastSyncedAt: SEED_SNAPSHOT_DATE,
  },
  {
    repoFullName: 'SFSafeSymbols/SFSafeSymbols',
    htmlUrl: 'https://github.com/SFSafeSymbols/SFSafeSymbols',
    description:
      'Compile-time safe access to Apple SF Symbols across iOS, watchOS, and macOS.',
    stars: 3420,
    recentStarGrowth: 88,
    primaryLanguage: 'Swift',
    categoryTag: 'ui-kit',
    aiIndieUseCase:
      'Accelerate clean native icon-driven UIs like Streaks and MoneyStats without hiring an illustrator.',
    matchedTeardownSlugs: [
      'autosleep-ios-1164801111',
      'streaks-ios-963034692',
      'moneystats-ios-1059922058',
    ],
    lastSyncedAt: SEED_SNAPSHOT_DATE,
  },
  {
    repoFullName: 'Electric-SQL/pglite',
    htmlUrl: 'https://github.com/Electric-SQL/pglite',
    description:
      'Lightweight WebAssembly Postgres running directly inside the browser and edge runtimes with reactive live queries.',
    stars: 11850,
    recentStarGrowth: 520,
    primaryLanguage: 'TypeScript',
    categoryTag: 'local-db',
    aiIndieUseCase:
      'Pair with a mobile companion to build local-first cross-platform productivity apps that steal market share from iOS-only incumbents.',
    matchedTeardownSlugs: ['things-3-ios-904237743', 'moneystats-ios-1059922058'],
    lastSyncedAt: SEED_SNAPSHOT_DATE,
  },
];

export const SEED_COMMENTS: TeardownComment[] = [
  {
    id: 'cmt_1',
    teardownId: 'td_autosleep',
    authorName: 'Kenji Takahashi',
    authorHandle: '@kenji_ios',
    body: 'Confirmed on the shift-worker pain point. I built a small HealthKit sleep prototype for night-shift nurses in Tokyo and 42% converted on a ¥800 upfront test.',
    createdAt: '2026-12-07T09:15:00Z',
  },
  {
    id: 'cmt_2',
    teardownId: 'td_moneystats',
    authorName: 'Lukas Weber',
    authorHandle: '@lweber_dev',
    body: 'Apple Pay Shortcuts AppIntent auto-logging is genius. Every offline budget app dies on Week 3 because users forget to type receipts—solving that without Plaid is a real wedge.',
    createdAt: '2026-12-07T14:40:00Z',
  },
  {
    id: 'cmt_3',
    teardownId: 'td_ankimobile',
    authorName: 'Maya Lin',
    authorHandle: '@mayabuilds',
    body: 'Parsing .apkg SQLite files with GRDB.swift took me less than a weekend. AirPods hands-free FSRS review during subway rides is an underrated niche.',
    createdAt: '2026-12-07T19:05:00Z',
  },
];
