import {
  AUTH_WALL_MARKER,
  COUNTRY_META,
  computeArbitrageSignal,
  estimateMonthlyRevenueRange,
  formatCompactNumber,
  formatFileSize,
  slugifyAppName,
} from './radar';
import type {
  AppRecord,
  CountryCode,
  DailyRanking,
  PainPoint,
  TeardownRecord,
  TechStackBlueprint,
} from '../types/radar';

interface GenreBlueprint {
  persona: string;
  wtpReason: string;
  moat: string;
  payTags: string[];
  coreLoop: string[];
  painPoints: [PainPoint, PainPoint, PainPoint];
  iosApis: string[];
  aosApis: string[];
  iosRepos: string[];
  aosRepos: string[];
  tableName: string;
  extraColumns: string;
}

const GENRE_PROFILES: Record<string, GenreBlueprint> = {
  productivity: {
    persona:
      'Power users, solo operators, and knowledge workers willing to pay upfront for fast capture, zero-lag local state, and distraction-free execution.',
    wtpReason:
      'Users gladly pay once to escape bloated subscription SaaS suites when a native app opens in <200ms and works reliably offline.',
    moat: 'Keyboard/gesture muscle memory, home-screen widget habit formation, and historical task/note archive lock-in.',
    payTags: ['Zero-Lag Local UX', 'Widget Habit Loop', 'Subscription Fatigue Escape'],
    coreLoop: [
      'Instant capture from Home Screen widget, shortcut, or share sheet without waiting for network auth.',
      'Structured daily triage view with predictable local persistence and undoable batch actions.',
      'Weekly progress/history review that reinforces retention and word-of-mouth referrals.',
    ],
    painPoints: [
      {
        issue: 'Friction syncing across devices or exporting plain-text/Markdown backups',
        userQuoteSummary:
          'Power users complain in 1–2★ reviews when local data feels trapped or breaks during phone upgrades.',
        indieHijackAngle:
          'Lead with instant 1-tap JSON/Markdown/CSV export and optional encrypted CloudKit / Google Drive folder sync.',
      },
      {
        issue: 'Legacy UI density and multi-tap capture flows',
        userQuoteSummary:
          'New buyers frequently note that adding a recurring item or filtering tags takes too many nested dialogs.',
        indieHijackAngle:
          'Ship a natural-language quick-add bar ("Every Tue 9am") plus interactive Lock Screen / Home widgets.',
      },
      {
        issue: 'Confusing upsell gates or outdated dark-mode / Dynamic Type polish',
        userQuoteSummary:
          'Negative reviewers call out broken widget refresh states and inconsistent visual hierarchy on newer OS releases.',
        indieHijackAngle:
          'Make day-one OS widget polish, keyboard shortcuts, and a single transparent Pro unlock your primary store screenshots.',
      },
    ],
    iosApis: ['SwiftData', 'WidgetKit', 'AppIntents', 'CloudKit'],
    aosApis: ['Room', 'Glance AppWidgets', 'WorkManager', 'Play Billing 7'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'pointfreeco/swift-composable-architecture'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    tableName: 'focus_items',
    extraColumns: '  priority INTEGER NOT NULL DEFAULT 2,\n  due_at INTEGER,\n  completed_at INTEGER,',
  },
  health: {
    persona:
      'Health-conscious professionals, wearables owners, and quantified-self users seeking private on-device biometric and habit insights.',
    wtpReason:
      'Health data is deeply personal; buyers prefer paying upfront for a privacy-first local analyzer instead of handing biometric logs to a $70/yr cloud subscription.',
    moat: 'Longitudinal multi-month personal health trends and daily morning check-in rituals.',
    payTags: ['Privacy-First Biometrics', 'No-Subscription Alternative', 'Daily Morning Ritual'],
    coreLoop: [
      'Passive ingestion of OS health sensors or 1-tap manual logging of daily metrics.',
      'Immediate visual readiness/streak score rendered on Home/Lock Screen widgets.',
      '7-day and 30-day rolling baseline comparison highlighting personal anomalies.',
    ],
    painPoints: [
      {
        issue: 'Overwhelming dashboard charts with unclear actionable takeaways',
        userQuoteSummary:
          '1–2★ reviewers repeatedly say the interface feels like an engineering spreadsheet rather than a calm morning briefing.',
        indieHijackAngle:
          'Replace 12 cluttered dials with a single clear readiness card plus a 1-sentence daily recommendation.',
      },
      {
        issue: 'Edge-case failures for shift workers, split schedules, or custom goals',
        userQuoteSummary:
          'Users working non-standard hours report inaccurate streak breaks and rigid midnight cutoffs.',
        indieHijackAngle:
          'Support custom day-boundary cutoffs (e.g., 4:00 AM rollover) and flexible rest-day pauses out of the box.',
      },
      {
        issue: 'Manual sync lag between wearable/sensor permissions and widget state',
        userQuoteSummary:
          'Low ratings spike whenever widgets show stale numbers until the user manually opens the app.',
        indieHijackAngle:
          'Use background observer queries with clear permission-health diagnostics inside onboarding.',
      },
    ],
    iosApis: ['HealthKit', 'WidgetKit', 'BackgroundTasks', 'Charts'],
    aosApis: ['Health Connect', 'WorkManager', 'Glance AppWidgets', 'Room'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'exyte/PopupView'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    tableName: 'biometric_logs',
    extraColumns: '  metric_value REAL NOT NULL,\n  baseline_delta REAL DEFAULT 0,\n  logged_day TEXT NOT NULL,',
  },
  finance: {
    persona:
      'Budget-disciplined individuals, freelancers, and expats who refuse to link live bank credentials to cloud aggregators.',
    wtpReason:
      'Buyers immediately recognize ROI: if a $4.99–$9.99 offline ledger helps catch one forgotten recurring charge, the app pays for itself in week one.',
    moat: 'Multi-year transaction history, custom category taxonomies, and recurring bill schedules.',
    payTags: ['Zero Bank-Login Privacy', 'Clear ROI Payback', 'Offline Multi-Currency'],
    coreLoop: [
      '3-second manual or receipt-assisted expense entry with smart category defaults.',
      'Real-time remaining monthly safe-to-spend budget gauge.',
      'End-of-month cashflow breakdown and recurring subscription audit.',
    ],
    painPoints: [
      {
        issue: 'Clunky multi-currency conversion and travel expense tagging',
        userQuoteSummary:
          'International users leave 1–2★ reviews when historical exchange rates overwrite past trip entries.',
        indieHijackAngle:
          'Freeze the exact FX rate per transaction at entry time and show home-currency totals alongside local spend.',
      },
      {
        issue: 'CSV/Excel import-export friction and locked reporting charts',
        userQuoteSummary:
          'Users switching from spreadsheets complain when custom date ranges or clean CSV exports fail.',
        indieHijackAngle:
          'Ship rock-solid CSV import mapping and 1-tap monthly PDF/CSV tax reports.',
      },
      {
        issue: 'Too many taps to log a routine coffee or transit purchase',
        userQuoteSummary:
          'Negative reviewers mention abandoning the app after week two because entry takes 6+ taps.',
        indieHijackAngle:
          'Build a 2-tap numeric keypad launch screen with pinned favorite templates and voice/shortcut logging.',
      },
    ],
    iosApis: ['SwiftData', 'WidgetKit', 'AppIntents', 'LocalAuthentication'],
    aosApis: ['Room', 'BiometricPrompt', 'WorkManager', 'Play Billing 7'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'stephencelis/SQLite.swift'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    tableName: 'ledger_entries',
    extraColumns: '  amount_minor INTEGER NOT NULL,\n  currency_code TEXT NOT NULL,\n  category_id TEXT NOT NULL,',
  },
  photo: {
    persona:
      'Mobile photographers, content creators, and designers who demand deterministic manual controls and lossless local rendering.',
    wtpReason:
      'Creators pay happily for tactile pro controls, watermark-free full-resolution export, and zero cloud upload waiting.',
    moat: 'Custom preset libraries, repeatable visual look, and fast gesture-driven editing workflows.',
    payTags: ['Pro Manual Control', 'Watermark-Free Export', 'On-Device GPU Speed'],
    coreLoop: [
      'Immediate camera/media import with zero-latency live GPU preview.',
      'Non-destructive parameter stack (curves, presets, masks, or trim points).',
      'Full-resolution lossless export directly back to system media library.',
    ],
    painPoints: [
      {
        issue: 'Export compression artifacts, EXIF metadata loss, or crash on large RAW/4K files',
        userQuoteSummary:
          '1–2★ reviews overwhelmingly cite silent crashes or stripped GPS/EXIF data during batch exports.',
        indieHijackAngle:
          'Preserve 100% original EXIF/color-profile metadata and stream large renders tile-by-tile to avoid OOM crashes.',
      },
      {
        issue: 'Hidden paywalls blocking basic export presets after already paying upfront',
        userQuoteSummary:
          'Buyers revolt when a paid upfront app adds aggressive subscription popups for core filters.',
        indieHijackAngle:
          'Guarantee full export quality in the upfront price and monetize optional pro LUT/template packs cleanly.',
      },
      {
        issue: 'Unintuitive gesture menus with no before/after split comparison',
        userQuoteSummary:
          'Users struggle to undo individual layers or preview subtle color shifts accurately.',
        indieHijackAngle:
          'Add press-and-hold split comparison plus a clean non-destructive history slider.',
      },
    ],
    iosApis: ['AVFoundation', 'CoreImage', 'Metal', 'PhotosUI'],
    aosApis: ['CameraX', 'Media3', 'RenderEffect / OpenGL ES', 'MediaStore'],
    iosRepos: ['BradLarson/GPUImage2', 'SDWebImage/SDWebImage', 'RevenueCat/purchases-ios'],
    aosRepos: ['coil-kt/coil', 'RevenueCat/purchases-android', 'androidx/room'],
    tableName: 'media_presets',
    extraColumns: '  filter_recipe_json TEXT NOT NULL,\n  export_format TEXT NOT NULL,\n  usage_count INTEGER NOT NULL DEFAULT 0,',
  },
  education: {
    persona:
      'Exam candidates, language learners, musicians, and self-directed students investing in measurable skill retention.',
    wtpReason:
      'Education buyers anchor price against textbooks and tutoring ($30–$100+), making a $4.99–$24.99 specialized study tool an effortless purchase.',
    moat: 'Accumulated personal study decks, spaced-repetition intervals, and curated reference content.',
    payTags: ['High ROI Learning', 'Offline Study Mode', 'Spaced-Repetition Lock-In'],
    coreLoop: [
      'Structured 5-minute daily study/drill session accessible completely offline (commutes/flights).',
      'Adaptive scheduling (FSRS/SM-2) or instant audio/visual feedback loop.',
      'Mastery heatmap and exam-readiness countdown driving daily return visits.',
    ],
    painPoints: [
      {
        issue: 'Dated 2015-era interface and intimidating initial setup',
        userQuoteSummary:
          'First-time buyers complain in 1–2★ reviews that configuring decks or importing study sets feels overly technical.',
        indieHijackAngle:
          'Ship curated starter packs for top exams/languages plus 1-tap CSV/PDF-to-flashcard import.',
      },
      {
        issue: 'Missing audio pronunciation, dark mode readability, or haptic study feedback',
        userQuoteSummary:
          'Commuter learners call out eye strain and lack of hands-free audio review mode.',
        indieHijackAngle:
          'Build an OLED dark study theme with built-in on-device TTS audio drills.',
      },
      {
        issue: 'Sync conflicts across phone, tablet, and desktop study sessions',
        userQuoteSummary:
          'Students get frustrated when review progress reverts after studying offline.',
        indieHijackAngle:
          'Use append-only review event logs so offline study sessions merge conflict-free every time.',
      },
    ],
    iosApis: ['SwiftData', 'AVSpeechSynthesizer', 'WidgetKit', 'CloudKit'],
    aosApis: ['Room', 'TextToSpeech', 'WorkManager', 'Jetpack Compose'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'gonzalezreal/swift-markdown-ui'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    tableName: 'study_cards',
    extraColumns: '  stability_days REAL NOT NULL DEFAULT 1.0,\n  next_review_at INTEGER NOT NULL,\n  lapses INTEGER NOT NULL DEFAULT 0,',
  },
  utilities: {
    persona:
      'Technical users, travelers, engineers, and everyday owners who want a single sharp utility that solves one irritating OS gap permanently.',
    wtpReason:
      'Utilities convert on urgency: when a user needs a specific converter, scanner, network diagnostic, or system tool right now, an ad-free paid app wins immediately.',
    moat: 'Saved profiles/configurations, OS extension hooks, and word-of-mouth recommendations on Reddit and tech forums.',
    payTags: ['Solves Sharp OS Gap', 'Ad-Free Reliability', 'High-Intent Search'],
    coreLoop: [
      'Launch straight into the primary tool screen with zero onboarding account wall.',
      'Execute the core utility action (scan, measure, route, diagnose, or convert) in under 3 seconds.',
      'Save preset configurations or export clean output via native share sheet.',
    ],
    painPoints: [
      {
        issue: 'Broken behavior after major OS updates or missing background reliability',
        userQuoteSummary:
          'Recent 1–2★ reviews frequently report crashes or permission errors after annual OS releases.',
        indieHijackAngle:
          'Target modern OS APIs natively from day one and include an automated self-check status screen.',
      },
      {
        issue: 'Dense jargon-heavy settings screens that confuse non-expert buyers',
        userQuoteSummary:
          'Users say the app works once configured, but defaults are cryptic with no guided presets.',
        indieHijackAngle:
          'Offer 3 plain-English 1-tap presets ("Default", "Power", "Battery Saver") while tucking advanced toggles cleanly underneath.',
      },
      {
        issue: 'No bulk operations, history search, or automation shortcut support',
        userQuoteSummary:
          'Power users ask for repeatable profiles and OS Shortcuts / Intent automation.',
        indieHijackAngle:
          'Expose every core action to OS Shortcuts / Intents so tech influencers feature your app in workflow roundups.',
      },
    ],
    iosApis: ['AppIntents', 'WidgetKit', 'NetworkExtension / CoreLocation', 'SwiftData'],
    aosApis: ['Jetpack Compose', 'WorkManager', 'Room', 'Quick Settings TileService'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'krzyzanowskim/CryptoSwift'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'coil-kt/coil'],
    tableName: 'utility_profiles',
    extraColumns: '  config_payload TEXT NOT NULL,\n  is_pinned INTEGER NOT NULL DEFAULT 0,\n  last_used_at INTEGER,',
  },
};

function selectGenreBlueprint(genre: string): GenreBlueprint {
  const g = genre.toLowerCase();
  if (g.includes('health') || g.includes('fitness') || g.includes('medical') || g.includes('sport')) {
    return GENRE_PROFILES.health;
  }
  if (g.includes('finance') || g.includes('business')) {
    return GENRE_PROFILES.finance;
  }
  if (
    g.includes('photo') ||
    g.includes('video') ||
    g.includes('graphics') ||
    g.includes('art') ||
    g.includes('music') ||
    g.includes('audio')
  ) {
    return GENRE_PROFILES.photo;
  }
  if (g.includes('education') || g.includes('book') || g.includes('reference')) {
    return GENRE_PROFILES.education;
  }
  if (g.includes('productivity') || g.includes('lifestyle')) {
    return GENRE_PROFILES.productivity;
  }
  return GENRE_PROFILES.utilities;
}

function deterministicScore(seed: string, min: number, max: number): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return min + (Math.abs(h) % (max - min + 1));
}

export function synthesizeDetailedTeardown(
  app: AppRecord,
  rankings: DailyRanking[],
): TeardownRecord {
  const profile = selectGenreBlueprint(app.primaryGenre);
  const isAndroid = app.platform === 'android';
  const platformLabel = isAndroid ? 'Android (Google Play)' : 'iOS (App Store)';
  const storeShort = isAndroid ? 'Google Play' : 'App Store';

  const usRanking =
    rankings.find((r) => r.country === 'us') ??
    rankings[0] ?? {
      appId: app.id,
      country: 'us' as CountryCode,
      chartType: 'top_paid' as const,
      rank: 25,
      rankDelta: 0,
      price: 4.99,
      currency: 'USD',
      formattedPrice: '$4.99',
      snapshotDate: '2026-12-08',
    };

  const rev = estimateMonthlyRevenueRange({
    rank: usRanking.rank,
    price: usRanking.price,
    currency: usRanking.currency,
    monetizationType: app.monetizationType,
    ratingCount: app.ratingCount,
    country: usRanking.country,
  });

  const crossRegionRanks: Partial<Record<CountryCode, number>> = {};
  for (const r of rankings) {
    crossRegionRanks[r.country] = r.rank;
  }
  const arbitrage = computeArbitrageSignal(crossRegionRanks);

  const monetizationHuman =
    app.monetizationType === 'paid_upfront'
      ? `Paid Upfront (${usRanking.formattedPrice})`
      : app.monetizationType === 'subscription'
        ? `Subscription (${usRanking.formattedPrice} entry)`
        : `Freemium IAP (${usRanking.formattedPrice} entry)`;

  const backendHuman =
    app.backendDependency === 'local_only'
      ? 'Local-Only ($0 recurring server cost)'
      : app.backendDependency === 'light_cloud'
        ? 'Light Cloud (sync / lightweight API)'
        : 'Heavy Backend (dedicated server infrastructure)';

  const slug = app.teardownSlug || slugifyAppName(app.name, app.storeId, app.platform);
  const framework = isAndroid ? 'Kotlin + Jetpack Compose' : 'Swift + SwiftUI';
  const localStorage = isAndroid
    ? 'Room / SQLDelight (On-Device SQLite)'
    : 'SwiftData / GRDB.swift (On-Device SQLite)';
  const keySystemApis = isAndroid ? profile.aosApis : profile.iosApis;
  const matchedGithubRepos = isAndroid ? profile.aosRepos : profile.iosRepos;

  const techStack: TechStackBlueprint = {
    framework,
    localStorage,
    keySystemApis,
    matchedGithubRepos,
  };

  const priceMatrixMarkdown =
    rankings.length > 0
      ? rankings
          .map(
            (r) =>
              `| ${COUNTRY_META[r.country].code} (${COUNTRY_META[r.country].nameEn}) | #${r.rank} | ${r.formattedPrice} | ${r.currency} |`,
          )
          .join('\n')
      : `| US (United States) | #${usRanking.rank} | ${usRanking.formattedPrice} | ${usRanking.currency} |`;

  const descriptionLine = app.descriptionSnippet
    ? `> **Official ${storeShort} Positioning**: ${app.descriptionSnippet}`
    : `> **Official ${storeShort} Positioning**: Focused ${app.primaryGenre} utility built by ${app.developer} for ${platformLabel} users.`;

  const markdownContent = `## 1. Willingness-to-Pay & Commercial Economics

**${app.name}** by **${app.developer}** is a charting **${platformLabel}** product in **${app.primaryGenre}**, currently priced at **${usRanking.formattedPrice}** (**${monetizationHuman}**). Across **${formatCompactNumber(app.ratingCount)} verified user ratings** averaging **${app.averageRating.toFixed(1)}★**, the app demonstrates sustained commercial demand with a modeled monthly net revenue range of **${rev.label}** (after platform fees).

${descriptionLine}

- **Why users pay**: ${profile.wtpReason}
- **Footprint & Maturity**: Binary size sits at **${formatFileSize(app.fileSizeBytes)}** (last updated **${app.currentVersionReleaseDate || '2026-11'}**), signaling a disciplined native scope that solo developers can reverse-engineer without a 20-person team.
- **Defensible Moat**: ${profile.moat}

## 2. Product Core Loop & Architecture Teardown

From an indie builder perspective, **${app.name}** runs on a **${backendHuman}** architecture with an estimated solo build difficulty of **${app.soloBuildDifficulty}/10** (**~${app.estimatedMvpWeeks} weeks** to ship a focused rival MVP).

1. **Acquisition & First-Run Hook**: ${profile.coreLoop[0]}
2. **Core Value Delivery**: ${profile.coreLoop[1]}
3. **Retention & Expansion Loop**: ${profile.coreLoop[2]}

Because the product operates on **${platformLabel}**, a challenger can win immediately by pairing **${framework}** with native **${keySystemApis.slice(0, 3).join(', ')}** integration—eliminating cross-platform lag and matching the exact system feel users expect when paying upfront.

## 3. Cross-Region Pricing & Localization Arbitrage

| Market | Chart Rank | Local Price | Currency |
| :--- | :--- | ---: | :--- |
${priceMatrixMarkdown}

${
  arbitrage
    ? `**Arbitrage Signal Detected**: ${arbitrage}. Translating App Store metadata, screenshots, and local currency paywall copy into uncontested high-ARPU markets (especially JP, DE, HK, and TW) creates an immediate low-CAC acquisition wedge.`
    : `**Global Demand Validation**: Broad multi-country presence across high-ARPU storefronts confirms non-regional willingness to pay—making a sharper, single-focus vertical spin-off viable worldwide.`
}

${AUTH_WALL_MARKER}

## 4. 1–2 Star Pain-Point Hijack Playbook

Instead of cloning every legacy settings screen inside **${app.name}**, target the recurring friction points that drive 1–2 star reviews in **${app.primaryGenre}** paid apps:

1. **${profile.painPoints[0].issue}**
   - *Observed failure pattern*: ${profile.painPoints[0].userQuoteSummary}
   - *Indie hijack execution*: ${profile.painPoints[0].indieHijackAngle}
2. **${profile.painPoints[1].issue}**
   - *Observed failure pattern*: ${profile.painPoints[1].userQuoteSummary}
   - *Indie hijack execution*: ${profile.painPoints[1].indieHijackAngle}
3. **${profile.painPoints[2].issue}**
   - *Observed failure pattern*: ${profile.painPoints[2].userQuoteSummary}
   - *Indie hijack execution*: ${profile.painPoints[2].indieHijackAngle}

### Suggested Indie Positioning & Pricing Wedge
- **MVP Scope (${app.estimatedMvpWeeks} Weeks)**: Ship the single highest-frequency workflow in **${app.name}** with cleaner onboarding and 2026-grade widgets.
- **Pricing Anchor**: Test a transparent **${usRanking.price >= 5 ? `$${Math.max(2.99, usRanking.price - 1).toFixed(2)}` : '$4.99'}** one-time unlock (or optional lifetime pro IAP) to convert subscription-fatigued search traffic on ${storeShort}.

## 5. Solo-Builder MVP Blueprint (${framework})

- **Primary Stack**: ${framework}
- **Local Persistence**: ${localStorage}
- **Core Platform APIs**: ${keySystemApis.join(' · ')}
- **Recommended Open-Source Arsenal**: ${matchedGithubRepos.join(', ')}

\`\`\`sql
-- Starter on-device SQLite schema for a ${app.name} rival (${platformLabel})
CREATE TABLE ${profile.tableName} (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
${profile.extraColumns}
  notes TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX idx_${profile.tableName}_updated ON ${profile.tableName}(updated_at DESC);
\`\`\`

### 2-Week Launch Checklist
- **Days 1–4**: Implement local SQLite schema + core single-screen workflow with zero account login required.
- **Days 5–9**: Add OS Home/Lock widgets, dark-mode polish, and 1-tap data export (addressing top 1–2★ complaints).
- **Days 10–14**: Wire **${isAndroid ? 'Google Play Billing Library 7' : 'StoreKit 2'}** upfront/pro unlock, localize store screenshots for US/JP/DE, and ship v1.0.`;

  const baseVotes = deterministicScore(app.id, 14, 118);
  const views = deterministicScore(`${app.id}_v`, 420, 4800);

  return {
    id: `td_${app.id}`,
    appId: app.id,
    slug,
    status: 'published',
    title: `${app.name} (${isAndroid ? 'Android' : 'iOS'}): Reverse-Engineering ${usRanking.formattedPrice} Monetization & Indie Hijack Playbook`,
    tldrSummary: `${app.name} (${app.primaryGenre}, ${app.averageRating.toFixed(1)}★ / ${formatCompactNumber(app.ratingCount)} ratings) generates an estimated ${rev.label} on ${storeShort} with a ${app.soloBuildDifficulty}/10 solo build profile (~${app.estimatedMvpWeeks}w MVP).`,
    targetPersona: profile.persona,
    moatType: profile.moat,
    payReasonTags: [isAndroid ? 'Android Paid' : 'iOS Paid', ...profile.payTags.slice(0, 2)],
    screenshots: app.screenshots,
    painPoints: profile.painPoints,
    techStack,
    markdownContent,
    aiModel: 'paidapphunt-teardown-engine-v2',
    aiGeneratedAt: '2026-12-08T08:00:00Z',
    viewCount: views,
    voteWorthBuilding: baseVotes,
    voteTooCrowded: Math.max(2, Math.round(baseVotes * 0.22)),
    voteBuildingNow: Math.max(1, Math.round(baseVotes * 0.14)),
    publishedAt: '2026-12-08',
  };
}
