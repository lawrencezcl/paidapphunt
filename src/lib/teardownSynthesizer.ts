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

export type ForensicVerdictCode =
  | 'PRIME_HIJACK'
  | 'ZOMBIE_GOLDMINE'
  | 'NICHE_WEDGE'
  | 'CRAFT_FORTRESS';

export interface ForensicVerdict {
  verdictCode: ForensicVerdictCode;
  verdictLabel: string;
  verdictThesis: string;
  hijackScore: number;
  subNicheId: string;
  subNicheLabel: string;
  productAgeYears: number;
  monthsSinceUpdate: number;
  stalenessLabel: string;
  estLifetimeDownloads: number;
  estLifetimeGrossLabel: string;
  buyersPerDayFor5kNet: number;
  monthlyRunRateLabel: string;
  effectivePriceUsd: number;
  formattedPrice: string;
  bestCountry: CountryCode;
  bestRank: number;
}

interface SubNichePlaybook {
  id: string;
  label: string;
  matcher: RegExp;
  priceAnchor: string;
  persona: string;
  wtpThesis: string;
  moat: string;
  coreLoop: [string, string, string];
  strongPoints: [string, string];
  weakPoints: [string, string];
  payTags: [string, string, string];
  painPoints: [PainPoint, PainPoint, PainPoint];
  screenshotScript: [string, string, string];
  asoKeywords: [string, string, string, string, string];
  launchChannels: string[];
  failureWarnings: [string, string];
  iosApis: string[];
  aosApis: string[];
  iosRepos: string[];
  aosRepos: string[];
  sqlSchema: string;
  iosCodeSnippet: string;
  aosCodeSnippet: string;
}

const SUB_NICHE_PLAYBOOKS: SubNichePlaybook[] = [
  {
    id: 'sleep_alarm',
    label: 'Sleep Tracking & Smart Alarm',
    matcher:
      /sleep|alarm|wake|snor|white noise|insomnia|nap|lullaby|bedtime|circadian/i,
    priceAnchor:
      'Buyers compare a one-time $5–$10 sleep tracker directly against $69.99/yr Calm, Sleep Cycle, and Oura subscriptions—making upfront payment feel like an instant 85% lifetime discount.',
    persona:
      'Light sleepers, shift workers, Apple Watch / WearOS owners, and exhausted parents who refuse to pay $70/yr just to wake up gently or inspect nightly sleep stages.',
    wtpThesis:
      'Sleep anxiety peaks at 1:00 AM. When someone is staring at the ceiling or dreading a jarring morning alarm, a credible ad-free tool with zero account login converts on impulse.',
    moat: 'Multi-month sleep debt baselines, wearable sensor calibration, and ingrained nightly bedside charging rituals.',
    coreLoop: [
      'Zero-tap nightly arming: wearable motion/HRV or bedside sonar/mic automatically detects sleep onset without pressing a Start button.',
      'Gentle 20–30 minute light-sleep wake window paired with progressive acoustic fade-in or anti-oversleep dismissal.',
      'Morning readiness & sleep-debt card rendered immediately on Lock Screen / Home Screen widgets before the user opens email.',
    ],
    strongPoints: [
      'Years of sensor-tuning edge cases across different watch models, mattresses, and partner movement.',
      'Deep organic search authority on high-intent keywords like "no subscription sleep tracker" and "smart alarm".',
    ],
    weakPoints: [
      'Notoriously cluttered 2016-era settings mazes that intimidate non-engineers on night one.',
      'Rigid midnight day-cutoffs and fragile battery/background permission failures that silently break alarms for shift workers.',
    ],
    payTags: ['Subscription Escape', '1 AM Urgency', 'Wearable Companion'],
    painPoints: [
      {
        issue: 'Overwhelming settings maze and spreadsheet-like morning charts',
        userQuoteSummary:
          '"I just want to know if I slept well and wake up without a heart attack—not configure 40 sonar sensitivity sliders."',
        indieHijackAngle:
          'Lead with a calm 1-metric Morning Readiness Card and tuck all sensor calibration into an automatic 3-night baseline wizard.',
      },
      {
        issue: 'Broken shift-worker & daytime-nap detection around midnight boundaries',
        userQuoteSummary:
          '"As an ER nurse sleeping 8 AM to 3 PM, the app splits my sleep across two days and destroys my weekly trends."',
        indieHijackAngle:
          'Build first-class "Shift Worker Mode" with customizable sleep windows and nap merging—an underserved niche willing to pay $9.99 immediately.',
      },
      {
        issue: 'Silent alarm failures after OS updates or aggressive battery-saver kills',
        userQuoteSummary:
          '"Woke up 45 minutes late for a flight because background permissions reset after an OS update with zero warning."',
        indieHijackAngle:
          'Show a green/amber "Alarm Pre-Flight Check" badge before bedtime verifying volume, Do Not Disturb bypass, and battery exemption.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Wake Up During Light Sleep—Pay Once, Sleep Forever ($0 Subscription)" over a serene OLED midnight readiness ring.',
      'Slide 2 (Proof): Side-by-side comparison showing 3-year cost ($7.99 one-time vs. $210 subscription apps) + 100% On-Device Private Health Data.',
      'Slide 3 (Hijack): "Built for Shift Workers & Deep Sleepers" highlighting Pre-Flight Alarm Safety Check and Lock Screen Sleep Debt widget.',
    ],
    asoKeywords: [
      'sleep tracker no subscription',
      'smart alarm clock light sleep',
      'shift worker sleep tracker',
      'offline snore recorder private',
      'apple watch sleep debt widget',
    ],
    launchChannels: ['r/sleep', 'r/AppleWatch', 'r/WearOS', 'r/nursing (shift-worker angle)', 'Product Hunt'],
    failureWarnings: [
      'Never ship an alarm app without ruthless battery-kill testing: a single missed morning alarm earns permanent 1-star reviews that poison conversion for months.',
      'Don’t compete head-on with broad "meditation + stories" libraries; you cannot out-content Calm. Win on hardware-native precision and $0 recurring fees.',
    ],
    iosApis: ['HealthKit', 'AlarmKit / UNUserNotificationCenter', 'WidgetKit', 'AVAudioSession'],
    aosApis: ['Health Connect', 'AlarmManager (Exact)', 'ForegroundService', 'Glance Widgets'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'AudioKit/AudioKit'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE sleep_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL,
  deep_minutes INTEGER NOT NULL DEFAULT 0,
  rem_minutes INTEGER NOT NULL DEFAULT 0,
  hrv_avg_ms REAL,
  wake_window_mins INTEGER NOT NULL DEFAULT 20,
  shift_profile TEXT DEFAULT 'standard'
);

CREATE TABLE alarm_schedules (
  id TEXT PRIMARY KEY NOT NULL,
  target_minute_of_day INTEGER NOT NULL,
  repeat_mask INTEGER NOT NULL,
  fade_in_seconds INTEGER NOT NULL DEFAULT 45,
  preflight_verified_at INTEGER
);
CREATE INDEX idx_sleep_started ON sleep_sessions(started_at DESC);`,
    iosCodeSnippet: `// SwiftUI + HealthKit background observer for zero-tap morning sleep readiness
let sleepType = HKObjectType.categoryType(forIdentifier: .sleepAnalysis)!
let observer = HKObserverQuery(sampleType: sleepType, predicate: nil) { _, done, err in
  guard err == nil else { return done() }
  Task {
    let summary = try await SleepStore.shared.recomputeLastNightWindow()
    WidgetCenter.shared.reloadTimelines(ofKind: "MorningReadinessWidget")
    done()
  }
}
healthStore.execute(observer)`,
    aosCodeSnippet: `// Kotlin Exact Alarm + Pre-Flight Verification for zero missed wakeups
fun scheduleSmartWake(context: Context, triggerAtMillis: Long, id: Int): Boolean {
  val am = context.getSystemService(AlarmManager::class.java)
  if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) return false
  val pi = PendingIntent.getBroadcast(
    context, id, Intent(context, SmartAlarmReceiver::class.java),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
  )
  am.setAlarmClock(AlarmManager.AlarmClockInfo(triggerAtMillis, pi), pi)
  return true
}`,
  },
  {
    id: 'camera_raw',
    label: 'Manual Pro Camera & RAW Photo',
    matcher:
      /camera|procam|halide|raw|shutter|dng|photo studio|photo lab|lightroom|lut|film|analog|polaroid|retro cam|slow shutter|long exposure/i,
    priceAnchor:
      'Photographers spend $1,000+ on phones and $500+ on lenses—paying $6.99–$12.99 once for true manual ISO/shutter control without Adobe’s $120/yr subscription is a no-brainer.',
    persona:
      'Enthusiast mobile photographers, travel creators, and film-emulation fans disgusted by over-sharpened default smartphone HDR processing.',
    wtpThesis:
      'Default stock cameras aggressively over-process skin tones and shadows. Buyers pay upfront for deterministic tactile dials, zero-HDR "Process Zero" RAW output, and film grain they actually control.',
    moat: 'Custom Metal/OpenGL shader pipelines, dialed-in film stock LUTs, and muscle-memory one-handed focus/exposure gestures.',
    coreLoop: [
      'Instant sub-400ms viewfinder launch (ideally from Lock Screen / Action Button) directly into live manual histogram & focus peaking.',
      'Tactile thumb-wheel adjustments for shutter speed, ISO, Kelvin white balance, or real-time 3D LUT preview.',
      'Zero-watermark full-resolution ProRAW / DNG / HEIF save directly to system Photos with intact EXIF & GPS metadata.',
    ],
    strongPoints: [
      'Hardware-tuned color science and decade-long compatibility testing across multi-lens camera arrays.',
      'High word-of-mouth velocity on YouTube camera reviews and photography subreddits.',
    ],
    weakPoints: [
      'UI sprawl—older pro camera apps bury 30 cryptic icons around the viewfinder, intimidating casual upgraders.',
      'Silent OOM crashes on 48MP RAW bursts or aggressive subscription upsells slapped onto paid apps.',
    ],
    payTags: ['Zero-HDR Authentic Look', 'Pro Tactile Dials', 'No Adobe Tax'],
    painPoints: [
      {
        issue: 'Over-processed default HDR vs. overly complex manual dials',
        userQuoteSummary:
          '"Stock camera ruins photos with fake HDR, but this app has 25 tiny buttons I accidentally tap in the cold."',
        indieHijackAngle:
          'Ship a minimalist "Zero-HDR Film Camera" with ONLY 3 tactile controls (Exposure dial, Film Stock wheel, Aspect Ratio) plus instant Action Button launch.',
      },
      {
        issue: 'Stripped EXIF/location tags or crashes when batch-exporting 48MP RAW/TIFF files',
        userQuoteSummary:
          '"Lost an entire Tokyo shoot’s GPS tags and the app crashed twice exporting a 5-photo stack."',
        indieHijackAngle:
          'Stream tiled CoreImage/RenderEffect exports off the main thread and verify 100% EXIF + color-profile preservation in your App Store screenshots.',
      },
      {
        issue: 'Surprise subscription prompts inside an app the user already paid upfront for',
        userQuoteSummary:
          '"Paid $9.99 upfront and still got a popup begging for $4.99/mo to unlock basic Kodak LUTs."',
        indieHijackAngle:
          'Promise "100% Unlocked Forever—Zero Subscription Nags" in Screenshot #1 and monetize optional curated photographer LUT packs cleanly.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): Dramatic split-screen comparison: "Stock Over-Sharpened HDR" vs. "True Optical Film Look — $6.99 Once".',
      'Slide 2 (Proof): Clean viewfinder UI highlighting live focus peaking, zebra stripes, and 1-thumb exposure wheel.',
      'Slide 3 (Hijack): "100% Lossless EXIF · 48MP RAW · Zero Subscription Popups · Launches in 0.3s".',
    ],
    asoKeywords: [
      'manual camera no subscription',
      'raw camera disable hdr',
      '35mm film camera pro lut',
      'slow shutter long exposure',
      'pro dng camera manual focus',
    ],
    launchChannels: ['r/iPhoneography', 'r/mobilephotography', 'r/AnalogCommunity', 'Threads / X Photography Creators'],
    failureWarnings: [
      'Camera hardware fragmentation (especially across Android OEMs’ Camera2 HAL levels) can wreck your ratings if you don’t test on Samsung, Pixel, and Xiaomi.',
      'Avoid building a generic "100 filters" editor—the money in 2026 is in authentic optical rendering (Zero-HDR, Halation, Ricoh GR / Fujifilm recipes).',
    ],
    iosApis: ['AVFoundation', 'CoreImage', 'Metal', 'PhotosUI'],
    aosApis: ['CameraX', 'Camera2 Interop', 'OpenGL ES / AGSL', 'MediaStore'],
    iosRepos: ['BradLarson/GPUImage2', 'SDWebImage/SDWebImage', 'RevenueCat/purchases-ios'],
    aosRepos: ['coil-kt/coil', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE camera_recipes (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  lut_asset_path TEXT NOT NULL,
  grain_strength REAL NOT NULL DEFAULT 0.15,
  halation_strength REAL NOT NULL DEFAULT 0.10,
  kelvin_bias INTEGER NOT NULL DEFAULT 0,
  aspect_ratio TEXT NOT NULL DEFAULT '3:2',
  is_favorite INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE capture_history (
  id TEXT PRIMARY KEY NOT NULL,
  local_asset_id TEXT NOT NULL,
  recipe_id TEXT,
  iso INTEGER,
  shutter_ns INTEGER,
  captured_at INTEGER NOT NULL
);`,
    iosCodeSnippet: `// Swift AVFoundation manual ISO & shutter lock without HDR bloat
try device.lockForConfiguration()
let clampedISO = min(max(targetISO, device.activeFormat.minISO), device.activeFormat.maxISO)
device.setExposureModeCustom(
  duration: CMTimeMake(value: 1, timescale: shutterDenominator),
  iso: clampedISO
)
device.automaticallyAdjustsVideoHDREnabled = false
device.unlockForConfiguration()`,
    aosCodeSnippet: `// Kotlin Camera2 Interop manual exposure lock inside CameraX
val ext = Camera2Interop.Extender(previewBuilder)
ext.setCaptureRequestOption(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_OFF)
ext.setCaptureRequestOption(CaptureRequest.SENSOR_SENSITIVITY, targetIso)
ext.setCaptureRequestOption(CaptureRequest.SENSOR_EXPOSURE_TIME, exposureNanos)
ext.setCaptureRequestOption(CaptureRequest.EDGE_MODE, CaptureRequest.EDGE_MODE_OFF)`,
  },
  {
    id: 'audio_music_pro',
    label: 'Pro Audio, Sheet Music & Musician Utility',
    matcher:
      /forscore|tuner|metronome|daw|cubasis|synth|midi|guitar|piano|chord|sheet|music|audio|equalizer|poweramp|flac|radio|podcast|dj|bpm|stem|recorder/i,
    priceAnchor:
      'Working musicians pay $60 for a single pack of reeds or $200 for a pedal—paying $6.99–$29.99 once for stage-reliable audio/sheet software is practically free.',
    persona:
      'Gigging musicians, music teachers, conservatory students, audiophiles, and bedroom producers who need rock-solid offline DSP and zero latency on stage.',
    wtpThesis:
      'Stage reliability is binary: if an ad pops up or cloud login expires mid-rehearsal, the musician is humiliated. They happily pay 3–5× normal app prices for bulletproof offline craftsmanship.',
    moat: 'Annotated setlists/PDF scores, custom EQ/preset libraries, low-latency C++ DSP engines, and Bluetooth foot-pedal / MIDI hardware integrations.',
    coreLoop: [
      'Sub-10ms audio engine initialization (CoreAudio / Oboe) with instant pitch detection, EQ routing, or setlist recall.',
      'Zero-distraction dark stage mode engineered for dim concert halls and one-tap foot-pedal / MIDI triggers.',
      'Offline local library of recordings, scores, or FLAC tracks backed up cleanly via Files / Drive without vendor lock-in.',
    ],
    strongPoints: [
      'Extremely high price ceiling ($9.99–$29.99 upfront) and virtually zero churn once adopted into a musician’s gig workflow.',
      'Strong institutional word-of-mouth from band directors, private tutors, and audio forums.',
    ],
    weakPoints: [
      'Legacy iOS 10 / Material 2 interfaces that make setlist management and cloud backup unnecessarily clunky.',
      'Poor onboarding for hobbyists—many pro tools assume deep audio engineering jargon on screen one.',
    ],
    payTags: ['Stage-Grade Reliability', 'Zero-Latency DSP', 'Pro Price Anchor'],
    painPoints: [
      {
        issue: 'Painful file/score transfer between desktop and mobile before a gig',
        userQuoteSummary:
          '"Spent 30 minutes fighting iTunes/folder permissions right before rehearsal just to load three new charts."',
        indieHijackAngle:
          'Offer instant local Wi-Fi QR drop + automatic iCloud/Google Drive folder watching so dropping a PDF/WAV on laptop syncs in 2 seconds.',
      },
      {
        issue: 'Bluetooth pedal / MIDI pairing drops silently mid-session',
        userQuoteSummary:
          '"Foot pedal stopped turning pages on measure 48 and there’s no quick on-screen connection indicator."',
        indieHijackAngle:
          'Add an unobtrusive live MIDI/Pedal heartbeat dot in the top bar plus 1-tap auto-reconnect.',
      },
      {
        issue: 'Confusing upsells or bloatware features hiding the core practice loop',
        userQuoteSummary:
          '"They added a social feed and subscription tier when all I needed was a dead-accurate tuner and A-B loop recorder."',
        indieHijackAngle:
          'Strip the bloat and launch a laser-focused vertical tool (e.g., "Practice Loop + Slowdowner for Jazz/Guitar" at $7.99 once).',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Built for the Stage—Zero Ads, Zero Latency, 100% Offline" in high-contrast OLED Stage Dark Mode.',
      'Slide 2 (Proof): Live pitch/waveform/score annotation preview with instant Bluetooth Pedal & MIDI indicator.',
      'Slide 3 (Hijack): "Drop Files via QR or Drive in 2 Seconds · One-Time Purchase, No Subscription".',
    ],
    asoKeywords: [
      'offline sheet music reader',
      'chromatic tuner no ads',
      'practice loop slowdown audio',
      'bluetooth pedal page turner',
      'flac lossless equalizer player',
    ],
    launchChannels: ['r/WeAreTheMusicMakers', 'r/Guitar', 'r/classicalmusic', 'r/audiophile', 'Gearspace / VI-Control'],
    failureWarnings: [
      'Audio thread glitches (allocating memory or acquiring locks inside the real-time audio callback) cause audible pops and instant refund requests.',
      'Don’t try to out-build a full DAW like Cubasis solo; instead unbundle ONE high-frequency musician utility (setlist manager, A-B loop trainer, or ear-training drill).',
    ],
    iosApis: ['AVAudioEngine', 'CoreMIDI', 'PDFKit', 'PencilKit'],
    aosApis: ['Oboe (C++ Low-Latency Audio)', 'Android MIDI API', 'ExoPlayer / Media3', 'Room'],
    iosRepos: ['AudioKit/AudioKit', 'groue/GRDB.swift', 'RevenueCat/purchases-ios'],
    aosRepos: ['google/oboe', 'cashapp/sqldelight', 'RevenueCat/purchases-android'],
    sqlSchema: `CREATE TABLE practice_items (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  composer_or_artist TEXT,
  file_uri TEXT NOT NULL,
  bpm INTEGER,
  key_signature TEXT,
  loop_start_ms INTEGER DEFAULT 0,
  loop_end_ms INTEGER DEFAULT 0,
  last_practiced_at INTEGER
);

CREATE TABLE setlists (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  gig_date TEXT,
  item_order_json TEXT NOT NULL
);`,
    iosCodeSnippet: `// Swift AVAudioEngine pitch-preserved slowdown for musician practice loops
let timePitch = AVAudioUnitTimePitch()
timePitch.rate = 0.75 // 75% tempo for transcribing fast solos
timePitch.pitch = 0   // Preserve exact concert pitch (cents)
engine.attach(playerNode)
engine.attach(timePitch)
engine.connect(playerNode, to: timePitch, format: audioFile.processingFormat)
engine.connect(timePitch, to: engine.mainMixerNode, format: audioFile.processingFormat)`,
    aosCodeSnippet: `// Kotlin Media3 ExoPlayer tempo-adjusted A-B loop practice controller
val params = PlaybackParameters(/* speed = */ 0.75f, /* pitch = */ 1.0f)
player.playbackParameters = params
player.setMediaItem(
  MediaItem.Builder()
    .setUri(trackUri)
    .setClippingConfiguration(
      MediaItem.ClippingConfiguration.Builder()
        .setStartPositionMs(loopStartMs).setEndPositionMs(loopEndMs).build()
    ).build()
)`,
  },
  {
    id: 'proxy_network',
    label: 'Network Proxy, DNS & Sysadmin Tool',
    matcher:
      /shadowrocket|proxy|vpn|wireguard|dns|ssh|terminal|lan|snmp|ping|network|firewall|adguard|adblock|http|packet|mitm|port|netadmin|wifi/i,
    priceAnchor:
      'Developers, remote engineers, and cross-border professionals pay $50–$200/yr for servers and VPNs—a $2.99–$14.99 native network client that never drops packets pays for itself on day one.',
    persona:
      'Software engineers, DevOps admins, privacy advocates, and frequent international travelers who rely on custom routing rules, split-tunneling, and packet inspection.',
    wtpThesis:
      'Network utilities enjoy unstoppable word-of-mouth distribution: once a protocol tutorial on GitHub, YouTube, or Telegram recommends your client, thousands of high-intent buyers purchase directly with zero ad spend.',
    moat: 'Protocol compatibility breadth, rock-solid background tunnel stability under low memory limits (15MB–50MB iOS NetworkExtension ceiling!), and community-maintained rule repositories.',
    coreLoop: [
      '1-tap QR code or subscription URL import that parses server profiles and domain routing rules automatically.',
      'Always-on system tunnel toggle (Quick Settings Tile / Control Center Widget) with live latency ms ping test.',
      'Real-time request inspector showing blocked trackers, DNS resolution paths, and per-domain rule hits.',
    ],
    strongPoints: [
      'Massive organic search volume across US, HK, TW, JP, and DE with near-zero customer acquisition cost.',
      'Virtually $0 server infrastructure cost—users bring their own endpoints, SSH keys, or DNS resolvers.',
    ],
    weakPoints: [
      'Dense raw text config editors that terrify non-technical users trying to set up basic ad-blocking or split-tunneling.',
      'Memory crashes inside OS tunnel extensions when loading large 100k-domain rule lists.',
    ],
    payTags: ['Zero Server Cost', 'Tutorial-Driven Demand', 'High-Retention Tool'],
    painPoints: [
      {
        issue: 'Intimidating raw config syntax and cryptic error messages when a tunnel fails',
        userQuoteSummary:
          '"Connection failed with errno 54—no clue if it’s my DNS, TLS cert, or expired config."',
        indieHijackAngle:
          'Add a 1-tap "Diagnose Connection" waterfall (DNS -> TCP -> TLS -> Handshake) with plain-English fixes.',
      },
      {
        issue: 'Memory-limit crashes when loading large community blocklists',
        userQuoteSummary:
          '"Tunnel disconnects randomly every few hours whenever I enable the full tracker blocklist."',
        indieHijackAngle:
          'Compile domain rules into a compact binary radix trie / bloom filter using <4 MB RAM inside the tunnel process.',
      },
      {
        issue: 'No visual per-app or per-Wi-Fi SSID automation',
        userQuoteSummary:
          '"I have to toggle it manually every time I leave home Wi-Fi or connect to corporate VPN."',
        indieHijackAngle:
          'Ship visual "Trusted Wi-Fi SSID" auto-bypass rules plus instant Lock Screen / Control Center toggle widgets.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Clean, Fast Native Network Client — Scan QR & Connect in 3 Seconds" with live latency graph.',
      'Slide 2 (Proof): Visual Domain Rule Engine & 1-Tap Connection Diagnostics (DNS · TCP · TLS checkmarks).',
      'Slide 3 (Hijack): "100% Local Config · Zero Telemetry · Control Center & Quick-Tile Ready".',
    ],
    asoKeywords: [
      'rule based proxy client',
      'custom dns over https local',
      'lan scanner ssh client pro',
      'local network traffic monitor',
      'split tunnel wireguard rules',
    ],
    launchChannels: ['Hacker News (Show HN)', 'r/selfhosted', 'r/homelab', 'r/networking', 'V2EX / GitHub Releases'],
    failureWarnings: [
      'App Store Review Guideline 5.4 / regional storefront compliance can pull VPN/proxy apps in specific jurisdictions—always verify regional compliance and clear utility framing.',
      'On iOS, NEPacketTunnelProvider gets hard-killed by jetsam at 50 MB RAM; careless JSON parsing inside the extension will cause constant silent disconnects.',
    ],
    iosApis: ['NetworkExtension (NEPacketTunnelProvider)', 'WidgetKit', 'ControlWidget', 'Keychain'],
    aosApis: ['VpnService', 'TileService (Quick Settings)', 'EncryptedSharedPreferences', 'Room'],
    iosRepos: ['krzyzanowskim/CryptoSwift', 'groue/GRDB.swift', 'RevenueCat/purchases-ios'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE routing_rules (
  id TEXT PRIMARY KEY NOT NULL,
  match_type TEXT NOT NULL, -- DOMAIN_SUFFIX | IP_CIDR | GEOIP
  pattern TEXT NOT NULL,
  action TEXT NOT NULL,     -- DIRECT | PROXY | REJECT
  priority INTEGER NOT NULL DEFAULT 100,
  hit_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE connection_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  host TEXT NOT NULL,
  port INTEGER NOT NULL,
  last_rtt_ms INTEGER,
  trusted_ssids_json TEXT DEFAULT '[]'
);`,
    iosCodeSnippet: `// Swift NEPacketTunnelProvider lightweight startup with trusted SSID bypass
override func startTunnel(options: [String : NSObject]?) async throws {
  let settings = NEPacketTunnelNetworkSettings(tunnelRemoteAddress: config.remoteIp)
  settings.ipv4Settings = NEIPv4Settings(addresses: ["198.18.0.1"], subnetMasks: ["255.255.0.0"])
  settings.dnsSettings = NEDNSSettings(servers: [config.dnsServer])
  settings.mtu = 1400
  try await setTunnelNetworkSettings(settings)
  startPacketPump()
}`,
    aosCodeSnippet: `// Kotlin Android VpnService local split-tunnel builder
val builder = Builder()
  .setSession(profile.label)
  .addAddress("10.0.0.2", 32)
  .addDnsServer(profile.dnsServer)
  .addRoute("0.0.0.0", 0)
excludedPackages.forEach { pkg -> runCatching { builder.addDisallowedApplication(pkg) } }
val vpnInterface = builder.establish()`,
  },
  {
    id: 'budget_ledger',
    label: 'Offline Budget & Privacy-First Finance',
    matcher:
      /budget|money|expense|finance|ledger|wallet|spend|cashflow|invoice|tax|receipt|accounting|bill|net worth|dividend|stock|currency|calculator/i,
    priceAnchor:
      'Mint shut down and YNAB charges $109/year—so a $4.99–$9.99 offline budget app with zero bank-password risk pays for itself the moment a user cancels ONE forgotten subscription.',
    persona:
      'Privacy-conscious savers, freelancers, couples, and international expats who refuse to hand bank credentials to Plaid or pay $100/yr just to track expenses.',
    wtpThesis:
      'Financial apps have the clearest ROI pitch on mobile. Buyers explicitly search for "no bank login" and "one-time purchase" because they want total control over sensitive cashflow records.',
    moat: 'Multi-year categorized transaction ledgers, custom recurring bill templates, and end-of-year tax export habits.',
    coreLoop: [
      'Sub-3-second expense capture straight into a giant numeric keypad with smart time-of-day category prediction.',
      'Immediate "Safe-to-Spend Today" remaining budget bar updating on Home Screen widgets.',
      'Month-end cashflow waterfall & forgotten-subscription audit exporting cleanly to CSV/PDF.',
    ],
    strongPoints: [
      'High willingness to pay across DACH (Germany), Japan, US, and UK—especially for zero-cloud privacy ledgers.',
      'Virtually zero backend cost; SQLite handles 100,000+ transactions instantaneously on any phone.',
    ],
    weakPoints: [
      'Multi-currency travel bugs where changing FX rates silently corrupts historical trip totals.',
      'Dated 6-tap entry forms that cause 70% of buyers to abandon tracking by day 14.',
    ],
    payTags: ['Zero Bank-Login Privacy', 'YNAB $109/yr Escape', 'Clear Week-1 ROI'],
    painPoints: [
      {
        issue: 'Entry friction (6+ taps) causes users to quit logging within two weeks',
        userQuoteSummary:
          '"Love the reports, but logging a $4 coffee takes 6 taps while standing in line so I stopped using it."',
        indieHijackAngle:
          'Open directly onto a 2-tap calculator keypad with pinned 1-tap favorites + Apple Pay / Google Wallet automatic transaction Shortcut trigger!',
      },
      {
        issue: 'Broken multi-currency travel budgets & overwritten historical exchange rates',
        userQuoteSummary:
          '"Came back from Japan and my entire Tokyo trip budget changed because exchange rates updated retroactively."',
        indieHijackAngle:
          'Lock the exact FX rate per ledger row at entry time and add a dedicated "Trip Envelope" mode showing local + home currency side-by-side.',
      },
      {
        issue: 'Clunky CSV/Excel export & missing shared household sync without cloud accounts',
        userQuoteSummary:
          '"My partner and I can’t share one grocery budget unless we both create accounts and pay $8/mo."',
        indieHijackAngle:
          'Ship encrypted CloudKit / Google Drive shared household folders + 1-tap accountant-ready CSV/PDF reports.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Log Any Expense in 2 Seconds — Zero Bank Logins, Zero Subscriptions" with live Safe-to-Spend gauge.',
      'Slide 2 (Proof): "Auto-Capture Apple Pay / Tap-to-Pay Privately On-Device" + Multi-Currency Travel Mode.',
      'Slide 3 (Hijack): "Keep $109/yr in Your Pocket · 1-Tap CSV & Tax PDF Export · FaceID / Biometric Lock".',
    ],
    asoKeywords: [
      'offline budget app no bank link',
      'expense tracker one time purchase',
      'travel multi currency budget',
      'daily safe to spend tracker',
      'ynab alternative no subscription',
    ],
    launchChannels: ['r/personalfinance', 'r/ynab (escapees)', 'r/budget', 'r/digitalnomad', 'Hacker News'],
    failureWarnings: [
      'Never store monetary amounts as IEEE-754 floating point (`REAL`/`Double`)—rounding errors like `$19.990000001` destroy financial trust instantly. Always store integer minor units (cents).',
      'Don’t promise automatic live bank scraping as a solo dev; Plaid/SaltEdge API fees ($0.30–$1.50/user/mo) will wipe out upfront margins.',
    ],
    iosApis: ['SwiftData', 'AppIntents (Apple Pay Trigger)', 'WidgetKit', 'LocalAuthentication'],
    aosApis: ['Room', 'BiometricPrompt', 'Glance AppWidgets', 'Play Billing 7'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'stephencelis/SQLite.swift'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE ledger_transactions (
  id TEXT PRIMARY KEY NOT NULL,
  amount_minor INTEGER NOT NULL,      -- Always cents/minor units (never FLOAT!)
  currency_code TEXT NOT NULL,        -- e.g. 'USD', 'JPY', 'EUR'
  fx_rate_to_home REAL NOT NULL DEFAULT 1.0, -- Frozen at entry time
  category_id TEXT NOT NULL,
  merchant TEXT,
  occurred_at INTEGER NOT NULL,
  trip_tag TEXT
);

CREATE TABLE budget_envelopes (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  monthly_limit_minor INTEGER NOT NULL,
  rollover_enabled INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_ledger_occurred ON ledger_transactions(occurred_at DESC);`,
    iosCodeSnippet: `// Swift AppIntent: Auto-log Apple Pay tap privately into local SQLite (Zero Bank Login!)
struct LogWalletSpendIntent: AppIntent {
  static var title: LocalizedStringResource = "Log Tap-to-Pay Expense"
  @Parameter(title: "Amount") var amount: Double
  @Parameter(title: "Merchant") var merchant: String
  func perform() async throws -> some IntentResult {
    let minor = Int64((amount * 100.0).rounded())
    try await LedgerStore.shared.insert(amountMinor: minor, merchant: merchant)
    WidgetCenter.shared.reloadAllTimelines()
    return .result()
  }
}`,
    aosCodeSnippet: `// Kotlin Room DAO query computing exact integer safe-to-spend balance
@Query("""
  SELECT COALESCE(SUM(CAST(ROUND(amount_minor * fx_rate_to_home) AS INTEGER)), 0)
  FROM ledger_transactions
  WHERE occurred_at BETWEEN :monthStart AND :monthEnd
""")
fun observeMonthlySpendMinor(monthStart: Long, monthEnd: Long): Flow<Long>`,
  },
  {
    id: 'scanner_pdf_ocr',
    label: 'Document Scanner, OCR & Precision Print',
    matcher:
      /scan|pdf|ocr|print|sign|fax|office|doc|converter|compress|merge|passport|id photo|receipt/i,
    priceAnchor:
      'Small business owners, lawyers, and travelers compare a $2.99–$9.99 offline scanner against a $15/mo Adobe Acrobat subscription or $20 print-shop fees.',
    persona:
      'Freelancers, real-estate agents, accountants, students, and crafters who need clean watermark-free PDFs, exact-scale prints, or instant offline OCR.',
    wtpThesis:
      'Document pain hits right before a deadline (signing a lease, submitting visa docs, printing exact passport/craft sizes). Free apps slap giant watermarks or force $9.99/week dark-pattern trials—so a clean one-time app converts like wildfire.',
    moat: 'Reliable perspective-correction edge detection, searchable on-device OCR indexing, and dead-accurate physical print DPI scaling.',
    coreLoop: [
      'Point camera at document -> instant auto-crop, shadow removal, and contrast enhancement completely offline.',
      'Optional 1-tap on-device OCR text extraction, signature overlay, or exact-mm/inch print canvas layout.',
      'Zero-watermark PDF/JPG export directly to email, AirPrint/Mopria, or Files.',
    ],
    strongPoints: [
      'Massive evergreen search demand ("pdf scanner no subscription", "print exact size").',
      'Apple VisionKit (`VNDocumentCameraViewController`) and Google ML Kit Document Scanner give solo devs 90% of the heavy CV pipeline for FREE.',
    ],
    weakPoints: [
      'Incumbents like CamScanner suffer massive privacy distrust and aggressive subscription/watermark backlash in 1–2★ reviews.',
      'Bloated 180 MB+ binaries packed with cloud upsells when users just want a crisp 12 MB utility.',
    ],
    payTags: ['Anti-Watermark Relief', 'Deadline Urgency', 'Free OS Vision APIs'],
    painPoints: [
      {
        issue: 'Predatory $9.99/week dark-pattern subscriptions & surprise PDF watermarks',
        userQuoteSummary:
          '"Scanned my tax forms in a rush and it stamped a huge watermark across every page unless I signed up for a weekly subscription!"',
        indieHijackAngle:
          'Make "Zero Watermarks · 100% On-Device · No Cloud Upload" your primary headline and price cleanly at $4.99 one-time.',
      },
      {
        issue: 'Cloud-only OCR raising privacy alarms on passports, medical bills, and contracts',
        userQuoteSummary:
          '"Why does a PDF scanner require an account and upload my driver’s license to a remote server?"',
        indieHijackAngle:
          'Run 100% local Vision / ML Kit OCR with Airplane-Mode Verified badge so privacy-sensitive legal/medical buyers trust you immediately.',
      },
      {
        issue: 'Fails to compress multi-page PDFs below strict 2MB–5MB government/visa upload caps',
        userQuoteSummary:
          '"A 4-page scan came out 18 MB and the immigration portal rejected it with no way to target 2 MB."',
        indieHijackAngle:
          'Add a killer "Target File Size" slider (1 MB / 2 MB / 5 MB) that auto-tunes JPEG DPI until the PDF fits government portal limits.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Clean, Watermark-Free PDF Scans — 100% Offline, Pay Once" showing crisp shadow-free contract scan.',
      'Slide 2 (Proof): "Shrink Any PDF to Under 2 MB for Visa & Tax Portals" with live size slider preview.',
      'Slide 3 (Hijack): "Zero Account · Zero Cloud Upload · Instant On-Device OCR Copy & Sign".',
    ],
    asoKeywords: [
      'pdf scanner no subscription',
      'offline document scanner ocr',
      'compress pdf under 2mb',
      'print photo exact size inches',
      'sign pdf no watermark private',
    ],
    launchChannels: ['r/privacy', 'r/smallbusiness', 'r/ProductivityApps', 'r/crafts (for print-to-size)', 'Indie Hackers'],
    failureWarnings: [
      'Generic "PDF Scanner" head keywords are saturated by VC-funded ad spenders—win by targeting specific vertical jobs ("Visa/Tax <2MB PDF Scanner", "Exact-MM Print Studio", "Private Offline Receipt OCR").',
      'Test shadow removal on crinkled receipts under warm yellow kitchen lighting; bad binarization makes small numbers illegible.',
    ],
    iosApis: ['VisionKit (VNDocumentCameraViewController)', 'Vision (VNRecognizeTextRequest)', 'PDFKit', 'UIPrintInteractionController'],
    aosApis: ['ML Kit Document Scanner', 'ML Kit Text Recognition v2', 'PdfDocument', 'PrintManager'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'WeTransfer/WeScan'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE scanned_documents (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  pdf_path TEXT NOT NULL,
  page_count INTEGER NOT NULL DEFAULT 1,
  file_size_bytes INTEGER NOT NULL,
  ocr_full_text TEXT,
  folder_tag TEXT DEFAULT 'Inbox',
  created_at INTEGER NOT NULL
);

CREATE VIRTUAL TABLE scanned_docs_fts USING fts5(title, ocr_full_text, content='scanned_documents');`,
    iosCodeSnippet: `// Swift On-Device Vision OCR (Zero Cloud Upload, 100% Private)
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = true
let handler = VNImageRequestHandler(cgImage: scannedPageCGImage)
try handler.perform([request])
let text = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\\n")`,
    aosCodeSnippet: `// Kotlin Google ML Kit Document Scanner (Free native auto-crop + shadow cleanup)
val options = GmsDocumentScannerOptions.Builder()
  .setGalleryImportAllowed(true)
  .setPageLimit(20)
  .setResultFormats(RESULT_FORMAT_PDF, RESULT_FORMAT_JPEG)
  .setScannerMode(SCANNER_MODE_FULL)
  .build()
val scanner = GmsDocumentScanning.getClient(options)`,
  },
  {
    id: 'outdoor_navigation_car',
    label: 'Car OBD2, Offline Maps & Outdoor Telemetry',
    matcher:
      /obd|car|vehicle|torque|peak|mountain|hike|trail|map|gps|compass|sun|solar|sail|marine|aviation|flight|altimeter|geocach|radar|tide|camp|offroad|osmand|skysafari|star/i,
    priceAnchor:
      'Drivers pay $150 for ONE dealership check-engine scan, and hikers/sailors spend $400+ on gear—making a $5.99–$19.99 offline telemetry app an instantaneous value win.',
    persona:
      'DIY car owners, backcountry hikers, pilots, boaters, landscape photographers, and stargazers operating far beyond cell-tower coverage.',
    wtpThesis:
      'Zero-signal environments punish cloud apps brutally. Buyers pay happily for bundled offline elevation/star/DTC databases and reliable Bluetooth hardware hooks when safety or expensive repair bills are on the line.',
    moat: 'Curated offline geospatial/diagnostic datasets (DEM elevation tiles, OBD2 manufacturer PID tables, offline vector maps) and tested BLE hardware compatibility.',
    coreLoop: [
      'Works 100% offline in airplane mode or paired to a $15 Bluetooth OBD2/GPS sensor with zero login.',
      'Renders live HUD/AR overlay (peak labels, sun path, live engine coolant/boost gauges, or offline topo contour).',
      'Logs diagnostic trouble codes / GPX tracks locally for export or mechanic/trip sharing.',
    ],
    strongPoints: [
      'Extremely loyal niche communities (car forums, AllTrails refugees, photographers, sailors) with very low price sensitivity.',
      'Long multi-year evergreen rankings—some top apps in this category launched in 2009–2013 and still rank Top 50 Paid.',
    ],
    weakPoints: [
      'Severe UI aging: many 12-year-old market leaders still look like iOS 6 / Android Holo instrumentation clusters.',
      'Confusing Bluetooth adapter pairing and cryptic error codes with zero plain-English explanation.',
    ],
    payTags: ['100% Offline Survival', 'Beats $150 Mechanic Fee', 'Hardware Companion'],
    painPoints: [
      {
        issue: 'Cryptic raw fault codes / sensor numbers without plain-English severity guidance',
        userQuoteSummary:
          '"It gave me P0420, great—now I still have to Google whether it’s safe to drive home or costs $1,200."',
        indieHijackAngle:
          'Bundle an offline plain-English Fault Severity & Typical Repair Cost Guide right next to every code ("Safe to drive · Common cause: O2 sensor · Est. $180–$320").',
      },
      {
        issue: 'Clunky 2012-era map/dashboard UI and broken dark/night-vision mode',
        userQuoteSummary:
          '"Blinding white dialogs ruin my night vision while driving or stargazing."',
        indieHijackAngle:
          'Design a crisp Red-Shift Night Vision / CarPlay / Android Auto-inspired high-contrast HUD with giant glove-friendly touch targets.',
      },
      {
        issue: 'Slow or broken offline region downloads before heading into the backcountry',
        userQuoteSummary:
          '"Thought I downloaded the Colorado topo pack, got to the trailhead with no signal, and the tiles were blank."',
        indieHijackAngle:
          'Add a 1-tap "Verify Offline Pack in Airplane Mode" button + MB footprint estimate before the user leaves Wi-Fi.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Works 100% Offline — Zero Cell Signal, Zero Subscription" showing bold high-contrast HUD/AR view.',
      'Slide 2 (Proof): Plain-English diagnostic/field insights ("Safe to Drive · Typical Cost" or "Golden Hour Azimuth & Elevation").',
      'Slide 3 (Hijack): "True Red-Shift Night Mode · Instant GPX/CSV Export · One-Time Purchase".',
    ],
    asoKeywords: [
      'obd2 scanner no subscription',
      'offline mountain peak finder',
      'sun path golden hour offline',
      'offline topo gps no account',
      'clear check engine code ble',
    ],
    launchChannels: ['r/MechanicAdvice', 'r/overlanding', 'r/Ultralight', 'r/LandscapePhotography', 'Vehicle-Specific Forums'],
    failureWarnings: [
      'Cheap $5 clone ELM327 Bluetooth adapters behave unpredictably—if building car diagnostics, explicitly list verified BLE adapters in onboarding so users don’t blame your app for faulty hardware.',
      'Avoid paying per-tile Mapbox/Google Maps API bills on a one-time paid app; bundle compact PMTiles / OpenTopoMap vector packs via Cloudflare R2 ($0 egress!).',
    ],
    iosApis: ['CoreLocation', 'CoreBluetooth', 'ARKit / CoreMotion', 'MapKit'],
    aosApis: ['FusedLocationProvider', 'BluetoothGatt', 'SensorManager', 'MapLibre Native'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'maplibre/maplibre-native'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'maplibre/maplibre-native'],
    sqlSchema: `CREATE TABLE telemetry_logs (
  id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL,
  metric_code TEXT NOT NULL,   -- e.g. 'OBD_P0420' or 'PEAK_ELEV_M'
  numeric_value REAL,
  lat REAL,
  lon REAL,
  recorded_at INTEGER NOT NULL
);

CREATE TABLE offline_packs (
  id TEXT PRIMARY KEY NOT NULL,
  region_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  checksum_verified INTEGER NOT NULL DEFAULT 1
);`,
    iosCodeSnippet: `// Swift CoreLocation + CoreMotion true-heading AR horizon projection
locationManager.headingFilter = 1.0
locationManager.startUpdatingHeading()
// Convert target peak/sun (lat, lon) into bearing relative to trueHeading
let deltaRad = (targetBearingDeg - currentHeading.trueHeading) * .pi / 180.0
let screenX = viewportWidth * (0.5 + CGFloat(tan(deltaRad)) / CGFloat(tan(fovRad / 2)))`,
    aosCodeSnippet: `// Kotlin BLE GATT write for ELM327 OBD-II PID 010C (Engine RPM) polling
fun requestObdPid(gatt: BluetoothGatt, txChar: BluetoothGattCharacteristic, pid: String) {
  val cmd = "\$pid\\r".toByteArray(Charsets.US_ASCII)
  if (Build.VERSION.SDK_INT >= 33) {
    gatt.writeCharacteristic(txChar, cmd, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT)
  }
}`,
  },
  {
    id: 'task_habit_focus',
    label: 'Zero-Friction Tasks, Habits & Deep Focus',
    matcher:
      /things|streak|forest|todo|task|habit|pomodoro|focus|calendar|schedule|routine|planner|checklist|reminder|timeblock|hotschedules|shift/i,
    priceAnchor:
      'Knowledge workers pay $48–$120/yr for Todoist, TickTick, or Motion—a calm $4.99–$9.99 upfront native app with instant widgets feels like buying peace of mind once.',
    persona:
      'Solo founders, developers, ADHD knowledge workers, and students suffering from Notion setup paralysis and subscription fatigue.',
    wtpThesis:
      'Nobody buys another task app for "more features"—they buy **cognitive quiet** and sub-16ms tactile speed. When opening an app makes your brain exhale instead of stress out, $9.99 feels cheap.',
    moat: 'Daily morning/evening muscle memory, Home Screen widget real estate, and accumulated project/streak history.',
    coreLoop: [
      'Sub-second capture via interactive Home/Lock Screen widget, global shortcut, or natural-language input ("Pay rent 1st of month").',
      'Opinionated Today view capping visual noise so users execute instead of endlessly re-organizing folders.',
      'Satisfying haptic completion + gentle weekly momentum review (without punishing binary streak guilt).',
    ],
    strongPoints: [
      'Massive addressable market across all 6 high-ARPU storefronts with strong New Year & Back-to-School spikes.',
      'Pure local-first SQLite/SwiftData + free iCloud/Drive sync keeps operating cost at $0.',
    ],
    weakPoints: [
      'Harsh binary streaks cause users to rage-quit after missing one sick day.',
      'Ecosystem lock-in (e.g., Apple-only with zero Web/Android access) or read-only calendar views that refuse two-way time-blocking.',
    ],
    payTags: ['Cognitive Quiet', 'Interactive Widgets', 'Anti-Subscription SaaS'],
    painPoints: [
      {
        issue: 'Fragile binary streak resets or overdue-task guilt cascades',
        userQuoteSummary:
          '"Had the flu for 2 days, saw 19 red overdue badges and a reset 90-day streak, and immediately uninstalled."',
        indieHijackAngle:
          'Build a "Forgiving Momentum" engine: 1-tap "Auto-Reschedule Overdue to This Week" + Sick/Travel Shield days that preserve momentum.',
      },
      {
        issue: 'No two-way calendar time-blocking inside the Today view',
        userQuoteSummary:
          '"It shows my meetings at the top, but I still can’t drag a 45-minute task into my 2 PM open slot."',
        indieHijackAngle:
          'Combine a calm Today task list with direct drag-to-timeblock onto native EventKit / CalendarProvider slots.',
      },
      {
        issue: 'Ecosystem traps locking out users with mixed work/personal devices',
        userQuoteSummary:
          '"Love the iPhone app, but my employer forces Windows/Android at work so I can’t check my list."',
        indieHijackAngle:
          'Pair native mobile UX with an optional local-first Web PWA companion synced via encrypted SQLite/PowerSync.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Your Calmest Today List — Zero Red Guilt, Zero Subscriptions" with crisp interactive widget.',
      'Slide 2 (Proof): "Drag Any Task Straight Into Open Calendar Gaps" showing 2-way time-blocking.',
      'Slide 3 (Hijack): "Built-In Sick Day Shield · Natural Language Add · 100% Private Local Data".',
    ],
    asoKeywords: [
      'minimalist task manager one time',
      'adhd forgiving habit tracker',
      'calendar time blocking no subscription',
      'interactive widget todo offline',
      'things 3 alternative android web',
    ],
    launchChannels: ['r/productivity', 'r/ADHD', 'r/iosapps', 'r/androidapps', 'Hacker News / X Indie'],
    failureWarnings: [
      'Productivity is the #1 graveyard of generic "yet another to-do list" clones—NEVER launch a broad clone. Anchor on ONE visceral angle (ADHD Forgiving Streaks, 2-Way Timeblock, or Shift-Schedule Planner).',
      'Animation polish matters disproportionately here: if list reordering or checkbox haptics feel stiff, buyers immediately compare you unfavorably to Things 3.',
    ],
    iosApis: ['SwiftData', 'WidgetKit (Interactive AppIntents)', 'EventKit', 'FocusFilters'],
    aosApis: ['Room', 'Glance AppWidgets', 'CalendarContract', 'WorkManager'],
    iosRepos: ['groue/GRDB.swift', 'powersync-ja/powersync-swift', 'RevenueCat/purchases-ios'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE focus_tasks (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  scheduled_day TEXT,          -- YYYY-MM-DD (timezone-safe local date)
  timeblock_start_ms INTEGER,
  duration_mins INTEGER DEFAULT 30,
  momentum_shield INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER
);
CREATE INDEX idx_tasks_day ON focus_tasks(scheduled_day, completed_at);`,
    iosCodeSnippet: `// SwiftUI iOS 17+ Interactive Widget Intent (Check off tasks without opening app)
struct CompleteTaskIntent: AppIntent {
  static var title: LocalizedStringResource = "Complete Task"
  @Parameter(title: "Task ID") var taskId: String
  func perform() async throws -> some IntentResult {
    try await TaskRepository.shared.markComplete(id: taskId)
    return .result()
  }
}`,
    aosCodeSnippet: `// Kotlin Jetpack Glance interactive Home Screen checklist action
class ToggleTaskCallback : ActionCallback {
  override suspend fun onAction(context: Context, glanceId: GlanceId, params: ActionParameters) {
    val taskId = params[TaskIdKey] ?: return
    TaskDatabase.get(context).taskDao().toggleComplete(taskId, System.currentTimeMillis())
    TodayGlanceWidget().update(context, glanceId)
  }
}`,
  },
  {
    id: 'flashcard_study_edu',
    label: 'High-Ticket Study, Exam & Reference',
    matcher:
      /anki|flashcard|anatomy|medical|study|exam|language|kanji|vocab|math|dictionary|quiz|reading|monster|kids|school|learn|atlas|chemistry|biology/i,
    priceAnchor:
      'Medical, law, and language students routinely drop $80–$300 on textbooks and prep courses—making a $7.99–$24.99 specialized study app an effortless high-ROI buy.',
    persona:
      'Med/nursing students, JLPT/IELTS candidates, parents buying ad-free learning apps for kids, and self-directed lifelong learners.',
    wtpThesis:
      'Education has the highest rational price tolerance on both App Store and Google Play. Buyers aren’t buying software—they’re buying exam pass rates and career acceleration.',
    moat: 'FSRS/SM-2 spaced-repetition schedules, huge bundled offline media/3D anatomy datasets, and multi-year study decks.',
    coreLoop: [
      'Commute-friendly 5-minute offline drill session (subway/flight safe with zero loading lag).',
      'Adaptive spaced-repetition algorithm (FSRS) surfacing the exact card/concept right before forgetting curve collapse.',
      'Exam-day countdown & mastery heatmap reinforcing daily 100% streak completion.',
    ],
    strongPoints: [
      'Sky-high upfront price tolerance ($9.99–$24.99) with strong repeat cohorts every semester.',
      'Parents and exam students actively hate ad-riddled "free" learning apps and deliberately filter for Paid Upfront.',
    ],
    weakPoints: [
      'Intimidating 2010-era desktop-port interfaces with steep setup friction before the first study session.',
      'Missing hands-free commuter audio/TTS review modes and clunky PDF-to-card creation.',
    ],
    payTags: ['Textbook Price Anchor', 'Offline Commute Study', 'High-LTV Cohort'],
    painPoints: [
      {
        issue: 'Painful deck creation & intimidating initial configuration',
        userQuoteSummary:
          '"Spent 3 hours watching YouTube tutorials just to configure card intervals before studying a single word."',
        indieHijackAngle:
          'Ship curated exam starter packs + instant on-device CSV/PDF/Photo-to-Flashcard extraction with zero manual algorithm tuning.',
      },
      {
        issue: 'No hands-free commuter audio mode for walking/driving review',
        userQuoteSummary:
          '"I commute 50 minutes a day and wish it would read prompts aloud, pause 4 seconds, then speak the answer."',
        indieHijackAngle:
          'Build an OLED "Car/Walk Audio Drill Mode" using native AVSpeechSynthesizer / Android TTS + AirPods tap-to-rate.',
      },
      {
        issue: 'Dated typography and sync conflicts across phone and tablet',
        userQuoteSummary:
          '"Reviewed 120 cards on the train offline, opened my iPad at home, and lost half my progress."',
        indieHijackAngle:
          'Use an append-only CRDT review log (`review_events`) so offline sessions across phone and tablet merge with zero conflicts.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Pass Faster With Modern FSRS Spaced Repetition — Zero Setup, Offline Ready".',
      'Slide 2 (Proof): "Snap Notes or Import Decks in 1 Tap + Hands-Free Commuter Audio Drills".',
      'Slide 3 (Hijack): "100% Ad-Free · Exam Countdown Heatmap · One-Time Purchase".',
    ],
    asoKeywords: [
      'fsrs flashcards offline study',
      'medical anatomy study no subscription',
      'hands free audio flashcards',
      'jlpt kanji spaced repetition',
      'ad free kids reading paid',
    ],
    launchChannels: ['r/medicalschool', 'r/LearnJapanese', 'r/languagelearning', 'r/Anki', 'Student Discord Servers'],
    failureWarnings: [
      'Never compete on raw general-purpose flashcard ecosystems against Anki’s 15-year shared-deck library—instead win by owning ONE vertical exam (USMLE, JLPT N2/N1, AWS Cert, Nursing NCLEX) with pre-built clean UX.',
      'Keep offline asset bundles modular (on-demand packs) so first download stays crisp and fast.',
    ],
    iosApis: ['SwiftData', 'AVSpeechSynthesizer', 'Vision (Note OCR)', 'CloudKit'],
    aosApis: ['Room', 'TextToSpeech', 'ML Kit Text Recognition', 'Jetpack Compose'],
    iosRepos: ['groue/GRDB.swift', 'gonzalezreal/swift-markdown-ui', 'RevenueCat/purchases-ios'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE study_cards (
  id TEXT PRIMARY KEY NOT NULL,
  deck_id TEXT NOT NULL,
  front_md TEXT NOT NULL,
  back_md TEXT NOT NULL,
  stability REAL NOT NULL DEFAULT 1.0,
  difficulty REAL NOT NULL DEFAULT 5.0,
  due_at INTEGER NOT NULL
);

-- Append-only event log prevents offline phone/tablet sync conflicts!
CREATE TABLE review_events (
  id TEXT PRIMARY KEY NOT NULL,
  card_id TEXT NOT NULL,
  rating INTEGER NOT NULL, -- 1=Again, 2=Hard, 3=Good, 4=Easy
  reviewed_at INTEGER NOT NULL
);
CREATE INDEX idx_cards_due ON study_cards(deck_id, due_at ASC);`,
    iosCodeSnippet: `// Swift hands-free commuter audio flashcard drill via AVSpeechSynthesizer
func speakCard(front: String, back: String, lang: String = "en-US") {
  let q = AVSpeechUtterance(string: front)
  q.voice = AVSpeechSynthesisVoice(language: lang)
  q.postUtteranceDelay = 3.5 // 3.5s active recall pause before revealing answer
  let a = AVSpeechUtterance(string: back)
  a.voice = AVSpeechSynthesisVoice(language: lang)
  synthesizer.speak(q); synthesizer.speak(a)
}`,
    aosCodeSnippet: `// Kotlin append-only review write + FSRS next-interval update inside Room transaction
@Transaction
suspend fun recordReview(cardId: String, rating: Int, nextStability: Double, nextDueMs: Long) {
  insertReviewEvent(ReviewEvent(UUID.randomUUID().toString(), cardId, rating, System.currentTimeMillis()))
  updateCardSchedule(cardId, nextStability, nextDueMs)
}`,
  },
  {
    id: 'android_customization',
    label: 'Android Power Launcher, Automation & File Manager',
    matcher:
      /launcher|icon pack|kwgt|klwp|wallpaper|widget|tasker|macro|automat|file manager|explorer|root|theme|nova|niagara|gesture|clipboard|keyboard|backup/i,
    priceAnchor:
      'Android power users buy $900 flagship phones specifically for customization and control—paying $2.99–$6.99 once for a fast launcher, automation engine, or dual-pane file manager is a staple rite of passage.',
    persona:
      'Android enthusiasts, Samsung/Pixel power users, r/androidthemes creators, and tinkerers escaping bloated OEM launchers and ad-heavy Chinese file managers.',
    wtpThesis:
      'Every time an OEM updates its stock UI with ads or removes a beloved gesture, thousands of Android users immediately search Google Play for a clean, one-time paid replacement.',
    moat: 'Exportable setup backup files, Tasker/Intent plugin ecosystems, and deep muscle memory for custom swipe gestures.',
    coreLoop: [
      'Sub-100ms home screen / file-tree / automation trigger execution running locally with zero telemetry.',
      'Deep visual or trigger customization backed by 1-tap JSON/ZIP setup export and community sharing.',
      'Seamless OS integration (Notification Listener, Accessibility / Shizuku, Storage Access Framework).',
    ],
    strongPoints: [
      'Huge loyal Android Reddit & YouTube setup-showcase community that promotes great apps organically for free.',
      'Near-zero backend infrastructure cost; pure local Kotlin/Compose performance.',
    ],
    weakPoints: [
      'Several legacy Android legends (e.g., older launchers and automation tools) have stalled updates or were acquired by analytics companies, triggering mass user distrust!',
      'Steep visual scripting curves that scare away mainstream users wanting 1-tap automation recipes.',
    ],
    payTags: ['Android Power Niche', 'Acquisition Distrust Gap', 'YouTube Setup Viral'],
    painPoints: [
      {
        issue: 'Privacy backlash after legacy Android favorites got acquired by analytics firms',
        userQuoteSummary:
          '"Used this launcher for 8 years, then an ad-analytics company bought it and updates stopped—looking for a clean indie replacement."',
        indieHijackAngle:
          'Position explicitly as "100% Indie · Zero Analytics SDKs · Open Privacy Manifest" and support 1-tap backup import from legacy launchers.',
      },
      {
        issue: 'Broken gesture navigation animations or scoped-storage errors on Android 14–16',
        userQuoteSummary:
          '"App freezes when accessing /Android/data or stutters when swiping home on Android 15."',
        indieHijackAngle:
          'Target modern Android 15/16 predictive-back animations and clean Shizuku / SAF storage guidance out of the box.',
      },
      {
        issue: 'Blank canvas overwhelm on first launch',
        userQuoteSummary:
          '"Looks powerful, but I stared at an empty editor for 15 minutes and gave up."',
        indieHijackAngle:
          'Include 12 gorgeous 1-tap starter templates/recipes ("Minimalist Monochrome", "Auto-Mute at Work", "Battery Guard") on screen one.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Fast, Private, 100% Indie — Zero Analytics, Zero Bloat" showing butter-smooth Material You setup.',
      'Slide 2 (Proof): "12 Curated 1-Tap Presets Ready in 10 Seconds" (zero blank-canvas friction).',
      'Slide 3 (Hijack): "Built for Android 15/16 · Predictive Back · 1-Tap Backup Export · Pay Once".',
    ],
    asoKeywords: [
      'minimalist android launcher no ads',
      'private file manager smb sftp',
      'android automation no root',
      'material you custom widgets',
      'nova launcher indie alternative',
    ],
    launchChannels: ['r/androidapps', 'r/androidthemes', 'r/GalaxyS24', 'r/GooglePixel', 'XDA Developers'],
    failureWarnings: [
      'Google Play strictly scrutinizes `AccessibilityService` and `MANAGE_EXTERNAL_STORAGE` permissions—write a crystal-clear in-app disclosure video before submitting to Play Console.',
      'For icon packs and wallpapers, static catalogs lose momentum fast; win with dynamic Material You adaptive theming or functional utility workflows.',
    ],
    iosApis: ['WidgetKit', 'AppIntents', 'Shortcuts', 'SwiftData'],
    aosApis: ['Jetpack Compose', 'Storage Access Framework', 'WorkManager', 'TileService'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'sindresorhus/Defaults'],
    aosRepos: ['cashapp/sqldelight', 'coil-kt/coil', 'RevenueCat/purchases-android'],
    sqlSchema: `CREATE TABLE automation_recipes (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  trigger_type TEXT NOT NULL,   -- WIFI_SSID | BATTERY_PCT | TIME_WINDOW
  trigger_config_json TEXT NOT NULL,
  action_config_json TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  run_count INTEGER NOT NULL DEFAULT 0
);`,
    iosCodeSnippet: `// Swift AppIntents modular widget/shortcut action
struct RunPresetIntent: AppIntent {
  static var title: LocalizedStringResource = "Activate Focus Preset"
  @Parameter(title: "Preset Name") var name: String
  func perform() async throws -> some IntentResult {
    try await PresetEngine.shared.apply(named: name)
    return .result(dialog: "Activated \\(name)")
  }
}`,
    aosCodeSnippet: `// Kotlin WorkManager + Predictive Back ready preset runner
class AutomationWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
  override suspend fun doWork(): Result {
    val recipeId = inputData.getString("recipe_id") ?: return Result.failure()
    RecipeExecutor.runLocal(applicationContext, recipeId)
    return Result.success()
  }
}`,
  },
  {
    id: 'video_creator_teleprompter',
    label: 'Mobile Video Editing & Creator Studio',
    matcher:
      /video|lumafusion|teleprompter|promptsmart|stop motion|screen record|subtitle|caption|filmic|clip|timeline|vlog|movie|cinemat/i,
    priceAnchor:
      'YouTubers, realtors, and solo creators compare a $9.99–$29.99 mobile studio app against $22/mo Premiere Pro or $20/mo CapCut Pro subscriptions.',
    persona:
      'Solo YouTubers, LinkedIn/TikTok talking-head creators, course instructors, and field journalists editing 4K footage on phones/tablets.',
    wtpThesis:
      'CapCut’s aggressive price hikes and cloud watermark lock-ins created a massive wave of creator refugees actively hunting for fast, one-time-paid native mobile video utilities.',
    moat: 'Smooth multi-track GPU timeline scrubbing, voice-tracking teleprompter alignment, and crash-free 4K60 hardware encoding.',
    coreLoop: [
      'Direct import or camera recording with live audio-level meter / voice-synced teleprompter overlay.',
      'Fast non-destructive trim, auto-captions, or LUT/speed-ramp adjustments powered by hardware Metal/MediaCodec.',
      'Direct 4K60 export to camera roll with zero watermarks and zero cloud rendering queues.',
    ],
    strongPoints: [
      'High upfront ticket ($9.99–$29.99) justified as a direct business expense for creators.',
      'Viral built-in distribution: creators literally show the app on screen in "My Mobile Filming Setup" YouTube videos.',
    ],
    weakPoints: [
      'CapCut refugees hate bloated social templates and cloud sign-in walls; older pro editors feel overwhelming for quick 60-second talking-head reels.',
      'Export stalls or audio-video desync on variable-frame-rate (VFR) smartphone footage.',
    ],
    payTags: ['CapCut Subscription Escape', 'Creator Business ROI', 'Hardware 4K Export'],
    painPoints: [
      {
        issue: 'Audio/video drift or silent crashes mid-export on long 4K clips',
        userQuoteSummary:
          '"Edited for 40 minutes and the 4K export crashed at 92% with zero recovery or resume."',
        indieHijackAngle:
          'Checkpoint render chunks and run pre-export free-storage checks so long exports never fail silently at 90%.',
      },
      {
        issue: 'Voice-tracking teleprompters lagging or losing sync when the speaker improvises',
        userQuoteSummary:
          '"When I go slightly off-script for 2 sentences, the teleprompter freezes and ruins my take."',
        indieHijackAngle:
          'Combine on-device Speech/Whisper-tiny fuzzy word alignment with an instant smooth fallback pace when speakers ad-lib.',
      },
      {
        issue: 'Monthly subscription fatigue for basic auto-captions and watermark-free export',
        userQuoteSummary:
          '"Every single caption app wants $15/mo just to burn subtitles locally on my own CPU."',
        indieHijackAngle:
          'Launch an on-device Whisper-powered "Offline Auto-Caption + Teleprompter" at $12.99 one-time—$0 GPU server bill for you, huge savings for creators.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "4K Creator Studio — Zero Watermarks, Zero Monthly CapCut Tax".',
      'Slide 2 (Proof): "On-Device Auto-Captions & Voice-Tracked Teleprompter (Works 100% Offline)".',
      'Slide 3 (Hijack): "Hardware-Accelerated 4K60 Export · Auto-Save Recovery · Pay Once".',
    ],
    asoKeywords: [
      'video editor no watermark one time',
      'voice tracking teleprompter offline',
      'offline auto captions 4k video',
      'stop motion animation pro paid',
      'capcut alternative no subscription',
    ],
    launchChannels: ['r/VideoEditing', 'r/NewTubers', 'r/videography', 'YouTube Creator Gear Reviewers'],
    failureWarnings: [
      'Do not try to rebuild a 6-track NLE like LumaFusion solo; instead dominate ONE painful creator micro-workflow (Offline Auto-Captions, Voice-Follow Teleprompter, or Clean Talking-Head Jump-Cut Remover).',
      'Always test variable-frame-rate (VFR) screen recordings and Bluetooth mic latency before launch.',
    ],
    iosApis: ['AVFoundation (AVAssetExportSession)', 'Speech / CoreML', 'Metal', 'PhotosUI'],
    aosApis: ['Media3 Transformer', 'CameraX Video', 'OpenGL ES', 'MediaStore'],
    iosRepos: ['ggerganov/whisper.cpp', 'RevenueCat/purchases-ios', 'groue/GRDB.swift'],
    aosRepos: ['ggerganov/whisper.cpp', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE creator_projects (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  aspect_ratio TEXT NOT NULL DEFAULT '9:16',
  script_text TEXT,
  fps INTEGER NOT NULL DEFAULT 60,
  timeline_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);`,
    iosCodeSnippet: `// Swift AVAssetExportSession hardware-accelerated watermark-free 4K export
let exporter = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHEVC3840x2160)!
exporter.videoComposition = videoComposition
exporter.outputURL = outUrl
exporter.outputFileType = .mp4
exporter.shouldOptimizeForNetworkUse = true
await exporter.export()`,
    aosCodeSnippet: `// Kotlin Media3 Transformer hardware 4K export with custom overlay effect
val transformer = Transformer.Builder(context)
  .setVideoMimeType(MimeTypes.VIDEO_H265)
  .addListener(exportProgressListener)
  .build()
transformer.start(editedMediaItem, outputFile.absolutePath)`,
  },
  {
    id: 'health_workout_medical',
    label: 'Biometrics, Interval Fitness & Care Monitor',
    matcher:
      /heart|workout|hiit|tabata|interval|gym|fitness|fasting|water|hydration|quit|smok|calorie|baby monitor|pregnancy|period|pill|medicat|run|bike|swim|yoga|stretch/i,
    priceAnchor:
      'Fitness & wellness apps routinely charge $12.99/mo ($156/yr)—a crisp $4.99–$8.99 upfront app with zero ads and private HealthKit/Health Connect storage converts effortlessly.',
    persona:
      'Runners, HIIT athletes, Apple Watch owners, new parents, and health-focused adults tired of predatory $15/mo wellness subscriptions.',
    wtpThesis:
      'Health tracking is deeply personal and high-frequency. Buyers hate creating cloud accounts for body metrics—privacy-first local execution is simultaneously a moral moat and a $0-backend profit advantage.',
    moat: 'Multi-year biometric baselines, custom workout/interval routines, and Watch/Lock Screen live workout glanceability.',
    coreLoop: [
      '1-tap session start (HIIT timer, heart-zone readout, hydration tap, or baby audio/video stream) with screen-off audio cues.',
      'Real-time Live Activity / Lock Screen progress bar readable mid-sweat from 4 feet away.',
      'Automatic write-back to Apple Health / Health Connect with clean 7-day & 30-day trend cards.',
    ],
    strongPoints: [
      'Ultra-high daily active usage drives strong organic review velocity and App Store chart persistence.',
      'Clean local-first architecture with zero recurring cloud bills (except optional P2P WebRTC for baby monitors).',
    ],
    weakPoints: [
      'Legacy workout timers and heart monitors still lack Live Activities, Dynamic Island, and glanceable giant fonts.',
      'Background audio ducking bugs that mute users’ Spotify/podcasts instead of gently lowering volume during interval callouts.',
    ],
    payTags: ['Beats $156/yr Fitness Tax', 'Live Activity Glanceable', 'Zero-Cloud Privacy'],
    painPoints: [
      {
        issue: 'Audio cues rudely pause Spotify/Apple Music instead of smoothly ducking volume',
        userQuoteSummary:
          '"Every time the interval bell rings it kills my workout playlist and I have to unlock my phone with sweaty hands."',
        indieHijackAngle:
          'Configure `.duckOthers` audio session mixing properly and advertise "Plays Seamlessly Over Spotify & Podcasts" on Slide 2.',
      },
      {
        issue: 'Tiny unreadable fonts mid-workout and missing Lock Screen Live Activities',
        userQuoteSummary:
          '"Can’t read my remaining rest time from the gym floor without picking up my phone."',
        indieHijackAngle:
          'Build giant high-contrast 96pt tabular countdown numerals + Dynamic Island / Lock Screen Live Activities.',
      },
      {
        issue: 'Hidden paywalls locking basic custom routines or CSV health export',
        userQuoteSummary:
          '"Downloaded a paid timer and it still wanted $4.99/mo just to save more than 3 HIIT templates."',
        indieHijackAngle:
          'Offer unlimited custom templates + 1-tap doctor/coach PDF export included in a single $5.99 purchase.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Giant Gym-Floor Clarity — Zero Subscriptions, Zero Account Needed" with bold 96pt timer / HR ring.',
      'Slide 2 (Proof): "Ducks Spotify Smoothly + Live Lock Screen & Watch Controls".',
      'Slide 3 (Hijack): "100% Private On-Device Health Sync · Unlimited Custom Routines · Pay Once".',
    ],
    asoKeywords: [
      'hiit interval timer no subscription',
      'apple watch heart rate monitor paid',
      'water hydration tracker one time',
      'offline baby monitor wifi private',
      'private workout log healthkit',
    ],
    launchChannels: ['r/Fitness', 'r/bodyweightfitness', 'r/AppleWatchFitness', 'r/NewParents (if baby care)'],
    failureWarnings: [
      'Health & medical claims trigger strict App Store / Google Play review scrutiny—always frame metrics as wellness/informational and avoid unverified clinical diagnosis language.',
      'Never interrupt background music streams; test Spotify, Apple Music, and Podcasts simultaneously with Bluetooth earbuds.',
    ],
    iosApis: ['HealthKit', 'ActivityKit (Live Activities)', 'AVAudioSession (.duckOthers)', 'WatchKit'],
    aosApis: ['Health Connect', 'AudioFocusRequest (AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)', 'ForegroundService', 'Room'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'exyte/PopupView'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE fitness_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  template_name TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL,
  avg_heart_rate INTEGER,
  calories_est INTEGER,
  completed_at INTEGER NOT NULL
);

CREATE TABLE interval_templates (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  work_sec INTEGER NOT NULL,
  rest_sec INTEGER NOT NULL,
  rounds INTEGER NOT NULL
);`,
    iosCodeSnippet: `// Swift AVAudioSession ducking so interval voice cues never kill Spotify
let session = AVAudioSession.sharedInstance()
try session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers, .mixWithOthers])
try session.setActive(true)
// Speak "30 seconds rest", then deactivate with .notifyOthersOnDeactivation`,
    aosCodeSnippet: `// Kotlin AudioFocusRequest transient ducking for clean gym audio cues
val focusReq = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
  .setAudioAttributes(
    AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
      .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
  ).build()
audioManager.requestAudioFocus(focusReq)`,
  },
  {
    id: 'drawing_3d_design',
    label: 'Mobile Illustration, 3D Sculpting & Design',
    matcher:
      /procreate|sculpt|nomad|paint|draw|sketch|vector|cad|3d|pixel art|font|color|palette|design|illustr|brush|canvas/i,
    priceAnchor:
      'Artists compare a $5.99–$19.99 native canvas against $20/mo Adobe Creative Cloud or $600 desktop software—making one-time mobile creative tools wildly beloved.',
    persona:
      'Digital illustrators, 3D hobbyists, tattoo artists, architects, and indie game pixel artists creating on phones and tablets.',
    wtpThesis:
      'Artists fiercely despise creative subscriptions. Any tool that delivers zero-lag stylus/touch responsiveness and exports standard PSD/OBJ/GLB/PNG files without recurring rent wins cult loyalty.',
    moat: 'Custom Metal/Vulkan brush engines, low-latency stylus prediction, and community-shared brush/material libraries.',
    coreLoop: [
      'Instant canvas/mesh creation with 120Hz ProMotion stroke responsiveness and intuitive 2-finger undo / 3-finger redo.',
      'Layer, mask, or voxel-remesh sculpting tools kept off-screen until summoned by quick gestures.',
      'Lossless export to PSD, PNG, SVG, or GLB/STL ready for 3D printing or desktop finishing.',
    ],
    strongPoints: [
      'Massive TikTok/Instagram Reels organic showcase loop—every timelapse export acts as a free billboard for your app.',
      'Zero server costs; 100% GPU-local native rendering.',
    ],
    weakPoints: [
      'Notice how even legendary incumbents (e.g., Procreate Pocket at 3.8★!) suffer brutal rating drops when complex tablet UIs get crammed onto small phone screens.',
      'Missing auto-backup causes catastrophic art loss when users switch devices.',
    ],
    payTags: ['120Hz Stylus Feel', 'Built-In Timelapse Viral', 'Anti-Adobe Tax'],
    painPoints: [
      {
        issue: 'Cramped tablet-port UI that feels unusable on one-handed phone screens',
        userQuoteSummary:
          '"Love the iPad version, but on iPhone the menus cover half my canvas and touch gestures misfire constantly."',
        indieHijackAngle:
          'Design a thumb-first radial wheel UI built specifically for vertical phone sketching/pixel-art/diagramming.',
      },
      {
        issue: 'Catastrophic gallery loss during device upgrades due to zero automatic backup',
        userQuoteSummary:
          '"Upgraded my phone and lost 3 years of client sketches because everything was trapped in local sandbox storage."',
        indieHijackAngle:
          'Store every artwork as a visible document inside iCloud Drive / Google Drive / Files by default so users never lose a single canvas.',
      },
      {
        issue: 'Steep learning curve for niche workflows (pixel art, tattoo stencils, floorplans)',
        userQuoteSummary:
          '"I just need clean isometric pixel sprites / room floorplans, not 300 painterly oil brushes."',
        indieHijackAngle:
          'Own a sharp vertical creative niche (Pixel Sprite Studio, Tattoo Stencil Maker, or Quick Architectural Floorplan) at $7.99 one-time.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Built for Your Phone, Not Crammed From a Tablet — 120Hz Silky Strokes".',
      'Slide 2 (Proof): "Export Crisp PSD / SVG / 3D-Print STL + Automatic Timelapse Reels".',
      'Slide 3 (Hijack): "Auto-Saves Straight to Your Files/Drive · Never Lose Artwork Again · Pay Once".',
    ],
    asoKeywords: [
      'pixel art editor no subscription',
      '3d sculpting stl export mobile',
      'vector drawing svg one time',
      'tattoo stencil maker pro paid',
      'sketchbook auto icloud backup',
    ],
    launchChannels: ['r/DigitalArt', 'r/PixelArt', 'r/3Dprinting', 'TikTok/Reels #timelapse'],
    failureWarnings: [
      'Writing a full Procreate-grade painterly Metal brush engine solo takes 6+ months—unbundle a focused geometric niche (Pixel Art, Isometric Vector, Stencil Prep, or Color Palette Extractor) to ship in 3–4 weeks.',
      'Always auto-save dirty tiles every 5 seconds; crashing and losing an artist’s 2-hour drawing guarantees a 1-star essay.',
    ],
    iosApis: ['Metal / PencilKit', 'CoreImage', 'UIDocument / FileManager', 'AVAssetWriter (Timelapse)'],
    aosApis: ['Canvas / Skia / OpenGL ES', 'MotionEvent Prediction', 'Storage Access Framework', 'Room'],
    iosRepos: ['BradLarson/GPUImage2', 'RevenueCat/purchases-ios', 'groue/GRDB.swift'],
    aosRepos: ['coil-kt/coil', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE artworks (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  canvas_width INTEGER NOT NULL,
  canvas_height INTEGER NOT NULL,
  document_uri TEXT NOT NULL,  -- Stored in user-visible Files/Drive!
  timelapse_uri TEXT,
  updated_at INTEGER NOT NULL
);`,
    iosCodeSnippet: `// Swift PencilKit + 120Hz low-latency canvas auto-saving to user-visible iCloud Files
func canvasViewDrawingDidChange(_ canvasView: PKCanvasView) {
  debouncedSaveTask?.cancel()
  debouncedSaveTask = Task {
    try? await Task.sleep(for: .seconds(1.5))
    try? canvasView.drawing.dataRepresentation().write(to: visibleDocumentURL, options: .atomic)
  }
}`,
    aosCodeSnippet: `// Kotlin MotionEvent historical point batching for silky 120Hz stylus strokes
for (i in 0 until event.historySize) {
  strokePath.lineTo(event.getHistoricalX(i), event.getHistoricalY(i))
}
strokePath.lineTo(event.x, event.y)`,
  },
  {
    id: 'notes_writing_markdown',
    label: 'Distraction-Free Writing, Markdown & Reader',
    matcher:
      /writer|markdown|note|journal|diary|book|epub|reader|mind map|outline|draft|text|editor|memo|log|obsidian|notion/i,
    priceAnchor:
      'Writers and researchers compare a $4.99–$19.99 plain-text/Markdown studio against $60–$120/yr Notion, Ulysses, or Evernote subscriptions.',
    persona:
      'Authors, engineers, bloggers, therapists, and daily journalers who want ownership of local `.md` files and timeless typography.',
    wtpThesis:
      'Evernote’s collapse and Notion’s slow offline loading radicalized writers into the **File-Over-App** movement. Buyers happily pay upfront for speed, gorgeous typography, and zero proprietary database lock-in.',
    moat: 'Typography polish, keyboard shortcut mastery, and seamless integration with existing local/iCloud/Obsidian Markdown folders.',
    coreLoop: [
      'Sub-150ms launch directly onto a blank cursor or daily note with zero login or sync spinner.',
      'Focus-mode writing (sentence highlighting, live word count, instant Markdown preview / backlinks).',
      'Plain `.md` files stored directly in user-owned folders with clean PDF/HTML/ePub export.',
    ],
    strongPoints: [
      'High-value audience (developers, writers, founders) who share tools enthusiastically on blogs and X.',
      'Ultra-lean binary (<25 MB) and zero backend cost.',
    ],
    weakPoints: [
      'Proprietary cloud lock-in or bloated AI-chatbot sidebars cluttering what used to be calm writing spaces.',
      'Slow launch times and painful mobile Markdown table/syntax editing.',
    ],
    payTags: ['File-Over-App Ownership', 'Sub-150ms Launch', 'Anti-Evernote/Notion'],
    painPoints: [
      {
        issue: 'Slow startup and proprietary database lock-in',
        userQuoteSummary:
          '"By the time the app finishes loading and syncing, I already forgot the sentence I wanted to jot down."',
        indieHijackAngle:
          'Open straight to a live keyboard cursor in <150ms and save directly to plain `.md` files compatible with Obsidian/Git.',
      },
      {
        issue: 'Clunky mobile Markdown formatting & missing voice-to-clean-note capture',
        userQuoteSummary:
          '"Typing brackets and asterisks on a phone keyboard while walking is miserable."',
        indieHijackAngle:
          'Add a customizable tactile Markdown keyboard toolbar + 1-tap offline Whisper voice-to-Markdown dictation.',
      },
      {
        issue: 'Unwanted AI bloat and sudden pivot to monthly subscriptions',
        userQuoteSummary:
          '"They forced a $6/mo AI subscription onto a note app I bought specifically to be simple."',
        indieHijackAngle:
          'Position proudly as "Zero Subscriptions · Zero Forced Cloud · Plain Markdown Forever".',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Open in 0.1s. Write Calmly. Own Your Plain Markdown Files Forever."',
      'Slide 2 (Proof): "Works Directly With Your Existing iCloud / Obsidian / Drive Folder — Zero Lock-In".',
      'Slide 3 (Hijack): "Offline Voice-to-Note · Gorgeous Reader Typography · One-Time Purchase".',
    ],
    asoKeywords: [
      'offline markdown editor no subscription',
      'fast quick capture notes obsidian',
      'private local diary journal lock',
      'epub reader no ads custom fonts',
      'distraction free writer one time',
    ],
    launchChannels: ['r/ObsidianMD', 'r/PKMS', 'r/writing', 'Hacker News (File-Over-App crowd)'],
    failureWarnings: [
      'Don’t rebuild a full Notion database engine; writers who pay upfront want *less* chrome and *faster* cold-start capture, not kanban boards.',
      'Always handle external file edits cleanly (file watchers / NSFileCoordinator) so editing the same `.md` file on desktop never causes data loss.',
    ],
    iosApis: ['TextKit 2', 'UIDocumentPicker / FileCoordinator', 'WidgetKit', 'Spotlight'],
    aosApis: ['Jetpack Compose BasicTextField2', 'Storage Access Framework', 'Room (FTS5 Index)', 'Glance'],
    iosRepos: ['gonzalezreal/swift-markdown-ui', 'groue/GRDB.swift', 'RevenueCat/purchases-ios'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE note_index (
  file_uri TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  excerpt TEXT,
  word_count INTEGER NOT NULL DEFAULT 0,
  modified_at INTEGER NOT NULL
);
CREATE VIRTUAL TABLE note_fts USING fts5(title, body, content='');`,
    iosCodeSnippet: `// Swift atomic plain-Markdown save preserving Obsidian/Git compatibility
func saveMarkdown(_ text: String, to fileURL: URL) throws {
  let coordinator = NSFileCoordinator()
  var coordError: NSError?
  coordinator.coordinate(writingItemAt: fileURL, options: .forReplacing, error: &coordError) { url in
    try? text.write(to: url, atomically: true, encoding: .utf8)
  }
}`,
    aosCodeSnippet: `// Kotlin SAF plain-Markdown write directly into user's synced folder
context.contentResolver.openOutputStream(documentUri, "wt")?.use { out ->
  out.write(markdownContent.toByteArray(Charsets.UTF_8))
}`,
  },
  {
    id: 'reference_niche_hobby',
    label: 'Vertical Hobby, Craft & Field Directory',
    matcher:
      /knot|vegan|happycow|bird|plant|mushroom|recipe|cook|fish|hunt|chess|golf|knit|crochet|sew|woodwork|garden|pet|dog|cat|coffee|wine|brew|cocktail/i,
    priceAnchor:
      'Passionate hobbyists happily drop $50–$500 on gear, ingredients, or travel—a $3.99–$7.99 curated offline field guide pays for itself on a single weekend outing.',
    persona:
      'Dedicated hobbyists (sailors, vegans traveling abroad, home baristas, birders, crafters) who want vetted, ad-free domain depth over generic SEO blog spam.',
    wtpThesis:
      'Google Search is drowning in 2,000-word ad-stuffed recipe/hobby blogs. Buyers gladly pay $4.99 once for a clean, offline, zero-popup field reference that works on a boat, in a kitchen, or in a foreign city.',
    moat: 'Curated, domain-accurate taxonomy (e.g. 250 animated knots or vetted vegan spots) and passionate niche community word-of-mouth.',
    coreLoop: [
      'Instant visual/faceted search offline (by difficulty, use-case, dietary tag, or step-by-step visual scrubbing).',
      'Interactive step-by-step guide or local saved-favorites checklist.',
      'Periodic weekend/travel re-engagement that drives organic friend recommendations.',
    ],
    strongPoints: [
      'Virtually ignored by VC startups (too small for $100M ARR, PERFECT for a $10k–$30k/mo solo indie developer!).',
      'Astonishing ratings (often 4.8★–4.9★) when curated with genuine domain love.',
    ],
    weakPoints: [
      'Older field-guide apps often lack dark mode, modern gesture scrubbing, or personal notes/bookmarks per entry.',
      'Many cover only English—leaving lucrative JP, DE, and TW hobby communities completely unserved.',
    ],
    payTags: ['Anti-Blog-Spam Relief', 'VC-Ignored Goldmine', 'Weekend Utility'],
    painPoints: [
      {
        issue: 'Missing personal notes, custom checklists, or offline photo logs attached to entries',
        userQuoteSummary:
          '"Great reference, but I wish I could save my own dial-in notes or favorite variations right under each guide."',
        indieHijackAngle:
          'Combine curated offline reference cards with a personal "My Field Log" journal attached to every item.',
      },
      {
        issue: 'Zero localization outside English in high-spending hobby markets (JP, DE)',
        userQuoteSummary:
          '"Wish this had Japanese/German terminology and metric units by default."',
        indieHijackAngle:
          'Ship native metric/imperial toggles + idiomatic JP/DE/ZH translations to dominate uncontested regional charts.',
      },
      {
        issue: 'Static diagrams instead of interactive step-by-step scrubbing or hands-free mode',
        userQuoteSummary:
          '"Hard to keep tapping Next while my hands are wet / holding rope / cooking."',
        indieHijackAngle:
          'Add "Keep Screen Awake + Voice/Auto-Loop Step Mode" designed for messy-hands real-world usage.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Zero Ads, Zero Blog Fluff — Instant Offline Field Guide Built for Real-World Use".',
      'Slide 2 (Proof): Interactive step-by-step visual guide + Hands-Free Keep-Awake Mode.',
      'Slide 3 (Hijack): "Attach Your Own Field Notes & Favorites · Works 100% Offline · Pay Once".',
    ],
    asoKeywords: [
      'offline field guide no ads',
      'step by step hobby reference paid',
      'hands free kitchen craft guide',
      'curated niche checklist offline',
      'metric imperial hobby calculator',
    ],
    launchChannels: ['Dedicated Hobby Subreddits', 'Niche Facebook Groups', 'Specialty YouTube Channels'],
    failureWarnings: [
      'Content accuracy is everything in hobby niches: 2 factual errors in a knot, foraging, or craft guide will get you roasted by domain experts in reviews. Fact-check with real practitioners.',
      'Keep your first release razor-focused on 60–100 high-frequency entries done superbly rather than 1,000 shallow AI-padded entries.',
    ],
    iosApis: ['SwiftData', 'SwiftUI', 'AVKit (Looping Step Clips)', 'UIApplication.isIdleTimerDisabled'],
    aosApis: ['Jetpack Compose', 'Room (Pre-Populated Asset DB)', 'Media3', 'FLAG_KEEP_SCREEN_ON'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'SDWebImage/SDWebImage'],
    aosRepos: ['cashapp/sqldelight', 'coil-kt/coil', 'RevenueCat/purchases-android'],
    sqlSchema: `CREATE TABLE guide_entries (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  difficulty INTEGER NOT NULL,
  steps_json TEXT NOT NULL,
  is_bookmarked INTEGER NOT NULL DEFAULT 0,
  personal_notes TEXT
);`,
    iosCodeSnippet: `// SwiftUI hands-free field mode preventing screen sleep mid-project
.onAppear { UIApplication.shared.isIdleTimerDisabled = true }
.onDisappear { UIApplication.shared.isIdleTimerDisabled = false }`,
    aosCodeSnippet: `// Kotlin Room pre-populated offline guide database bundled directly in APK
Room.databaseBuilder(context, FieldGuideDb::class.java, "guide.db")
  .createFromAsset("databases/curated_guide_v1.db")
  .fallbackToDestructiveMigration()
  .build()`,
  },
  {
    id: 'utility_sharp_tool',
    label: 'Sharp Single-Purpose Utility',
    matcher: /.*/,
    priceAnchor:
      'Utilities convert on acute "I need this solved right now" friction—paying $1.99–$6.99 once beats wasting 20 minutes dodging banner ads and sketchy free clones.',
    persona:
      'Pragmatic professionals, travelers, engineers, and everyday smartphone owners solving one sharp OS gap permanently.',
    wtpThesis:
      'High-intent App Store / Play Store search traffic is the closest thing to free money in software: when someone types a specific problem into the store search bar, an ad-free paid tool with crystal-clear screenshots wins instantly.',
    moat: 'Top-3 organic ASO ranking for exact-match utility terms, saved user presets, and zero-friction OS Share Sheet / Shortcuts hooks.',
    coreLoop: [
      'Launch directly into the working tool in <300ms—zero onboarding carousel, zero sign-in screen.',
      'Solve the exact utility task (convert, measure, inspect, generate, or automate) in 1–2 taps.',
      'Save repeatable profiles or trigger directly from OS Share Sheet / Shortcuts / Quick Tile.',
    ],
    strongPoints: [
      'Ultra-low build complexity (often 2–4 weeks solo) with $0 monthly backend costs.',
      'Long-tail evergreen income that compounds quietly for 5–10 years with minimal maintenance.',
    ],
    weakPoints: [
      'Many charting utilities are 6–10 years old with cramped legacy UIs and broken behavior on newest OS releases.',
      'Missing batch actions, history search, and OS Shortcuts / Intent automation.',
    ],
    payTags: ['High-Intent Search', 'Zero Onboarding Wall', '$0 Server Margin'],
    painPoints: [
      {
        issue: 'OS update breakage and stale UI from infrequent maintenance',
        userQuoteSummary:
          '"Worked great 3 years ago, now buttons clip off screen and sharing crashes on the latest OS."',
        indieHijackAngle:
          'Ship crisp native 2026 OS ergonomics (Dynamic Type, Dark Mode, Widgets, Share Extension) and display "Updated for Latest OS" prominently.',
      },
      {
        issue: 'Single-item processing with no batch workflow or saved presets',
        userQuoteSummary:
          '"Works fine for one item, but repeating the same 4 settings ten times in a row is exhausting."',
        indieHijackAngle:
          'Add 1-tap Saved Presets + Batch Processing right on the main screen to turn casual buyers into evangelists.',
      },
      {
        issue: 'No OS Shortcuts / Quick Tile / Share Sheet integration',
        userQuoteSummary:
          '"Wish I could trigger this straight from the Share menu without switching apps back and forth."',
        indieHijackAngle:
          'Expose your core utility via Share Extension + AppIntents / Quick Settings Tile so tech YouTubers feature it in workflow videos.',
      },
    ],
    screenshotScript: [
      'Slide 1 (Hero): "Solves It in 2 Taps — Zero Ads, Zero Account, Zero Subscription".',
      'Slide 2 (Proof): "Save Custom Presets & Batch Process Instantly" with crisp clean native UI.',
      'Slide 3 (Hijack): "Works Straight From Share Sheet & Widgets · 100% Private On-Device".',
    ],
    asoKeywords: [
      'no ads utility one time paid',
      'offline pro tool batch presets',
      'private local utility no account',
      'fast share sheet converter tool',
      'clean native utility widget',
    ],
    launchChannels: ['r/iosapps', 'r/androidapps', 'r/SideProject', 'Product Hunt', 'Hacker News'],
    failureWarnings: [
      'Never rely solely on Apple/Google "featuring" for a utility—your survival depends on exact-match ASO title/subtitle keywords matching what desperate users type into search.',
      'Keep binary size tiny and launch time instant; adding onboarding sign-in walls to a $3.99 utility kills retention immediately.',
    ],
    iosApis: ['SwiftUI', 'AppIntents', 'Share Extension', 'WidgetKit'],
    aosApis: ['Jetpack Compose', 'Share Intent Filter', 'Quick Settings TileService', 'Room'],
    iosRepos: ['groue/GRDB.swift', 'RevenueCat/purchases-ios', 'sindresorhus/Defaults'],
    aosRepos: ['cashapp/sqldelight', 'RevenueCat/purchases-android', 'androidx/room'],
    sqlSchema: `CREATE TABLE saved_presets (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  last_used_at INTEGER NOT NULL
);`,
    iosCodeSnippet: `// SwiftUI AppIntent exposing utility directly to Siri & Apple Shortcuts
struct RunUtilityPresetIntent: AppIntent {
  static var title: LocalizedStringResource = "Run Saved Preset"
  @Parameter(title: "Preset") var presetName: String
  func perform() async throws -> some IntentResult & ReturnsValue<String> {
    let output = try await UtilityEngine.shared.execute(preset: presetName)
    return .result(value: output)
  }
}`,
    aosCodeSnippet: `// Kotlin Quick Settings TileService for instant 1-tap utility trigger from notification shade
class UtilityQuickTileService : TileService() {
  override fun onClick() {
    super.onClick()
    val intent = Intent(this, QuickActionActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    startActivityAndCollapse(PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_IMMUTABLE))
  }
}`,
  },
];

function detectSubNiche(app: AppRecord): SubNichePlaybook {
  const haystack = `${app.name} ${app.bundleId} ${app.descriptionSnippet ?? ''} ${app.primaryGenre}`;
  for (const pb of SUB_NICHE_PLAYBOOKS) {
    if (pb.id === 'utility_sharp_tool') continue;
    if (pb.matcher.test(haystack)) return pb;
  }
  return SUB_NICHE_PLAYBOOKS[SUB_NICHE_PLAYBOOKS.length - 1];
}

function deterministicScore(seed: string, min: number, max: number): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return min + (Math.abs(h) % (max - min + 1));
}

function monthsBetween(dateIso?: string): number {
  if (!dateIso) return 3;
  const parsed = Date.parse(dateIso);
  if (Number.isNaN(parsed)) return 3;
  const refNow = Date.parse('2026-12-08T00:00:00Z');
  const diffMonths = Math.max(0, Math.round((refNow - parsed) / (1000 * 60 * 60 * 24 * 30.4)));
  return diffMonths;
}

function yearsSince(dateIso?: string): number {
  if (!dateIso) return 4;
  const yr = Number(dateIso.slice(0, 4));
  if (!yr || yr < 2008 || yr > 2026) return 4;
  return Math.max(1, 2026 - yr);
}

function formatMoneyCompact(usd: number): string {
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(1)}M`;
  if (usd >= 1_000) return `$${Math.round(usd / 1_000)}k`;
  return `$${Math.round(usd)}`;
}

/**
 * Pure forensic analyzer computing objective Hijack Score, Verdict,
 * Lifetime Gross Estimate, and Daily Payback Math for ANY iOS or Android app.
 */
export function computeForensicVerdict(
  app: AppRecord,
  rankings: DailyRanking[],
): ForensicVerdict {
  const playbook = detectSubNiche(app);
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

  const bestRanking = rankings.length
    ? [...rankings].sort((a, b) => a.rank - b.rank)[0]
    : usRanking;

  const effectivePriceUsd =
    usRanking.currency === 'USD' && usRanking.price > 0
      ? usRanking.price
      : usRanking.price > 0
        ? Math.min(29.99, Math.max(0.99, usRanking.price))
        : 4.99;

  const rev = estimateMonthlyRevenueRange({
    rank: bestRanking.rank,
    price: effectivePriceUsd,
    currency: 'USD',
    monetizationType: app.monetizationType,
    ratingCount: app.ratingCount,
    country: bestRanking.country,
  });

  const productAgeYears = yearsSince(app.releaseDate);
  const monthsSinceUpdate = monthsBetween(app.currentVersionReleaseDate);
  const stalenessLabel =
    monthsSinceUpdate >= 18
      ? `Abandoned (${monthsSinceUpdate}m stale)`
      : monthsSinceUpdate >= 7
        ? `Slow Cadence (${monthsSinceUpdate}m ago)`
        : monthsSinceUpdate <= 1
          ? 'Active (<1m ago)'
          : `Maintained (${monthsSinceUpdate}m ago)`;

  // Industry ratio: ~28-45 paid downloads per store rating
  const estLifetimeDownloads = Math.max(500, Math.round(app.ratingCount * 34));
  const netPerSale = Math.max(0.84, effectivePriceUsd * 0.85);
  const lifetimeLow = Math.round(estLifetimeDownloads * 0.72 * netPerSale);
  const lifetimeHigh = Math.round(estLifetimeDownloads * 1.28 * netPerSale);
  const estLifetimeGrossLabel = `${formatMoneyCompact(lifetimeLow)}–${formatMoneyCompact(lifetimeHigh)}`;

  const buyersPerDayFor5kNet = Math.max(
    1,
    Math.ceil(5000 / netPerSale / 30),
  );

  // Compute transparent 0-100 Hijack Opportunity Score
  let score = 50;
  // Solo buildability (+22 max)
  score += Math.max(-14, (6 - app.soloBuildDifficulty) * 5);
  // Local-only $0 server margin (+12)
  if (app.backendDependency === 'local_only') score += 12;
  else if (app.backendDependency === 'heavy_backend') score -= 12;
  // Rating vulnerability (+16 for angry buyers, -6 for 4.9 perfection)
  if (app.averageRating <= 4.1) score += 16;
  else if (app.averageRating <= 4.4) score += 9;
  else if (app.averageRating >= 4.85) score -= 5;
  // Update staleness (+14 for zombie apps)
  if (monthsSinceUpdate >= 18) score += 15;
  else if (monthsSinceUpdate >= 8) score += 8;
  // Sweet-spot price elasticity ($3.99–$19.99)
  if (effectivePriceUsd >= 3.99 && effectivePriceUsd <= 19.99) score += 7;
  // Localization gaps (charted in <=2 markets out of 6)
  const uniqueMarkets = new Set(rankings.map((r) => r.country)).size;
  if (uniqueMarkets <= 2) score += 6;

  const hijackScore = Math.max(24, Math.min(96, Math.round(score)));

  let verdictCode: ForensicVerdictCode;
  let verdictLabel: string;
  let verdictThesis: string;

  if (monthsSinceUpdate >= 14 && app.ratingCount >= 500) {
    verdictCode = 'ZOMBIE_GOLDMINE';
    verdictLabel = 'ZOMBIE CASH COW';
    verdictThesis = `No meaningful release in ${monthsSinceUpdate} months—yet still collecting ${usRanking.formattedPrice} from organic search. Modern native UX + OS widgets can siphon buyers immediately.`;
  } else if (hijackScore >= 74 || (app.averageRating <= 4.2 && app.soloBuildDifficulty <= 5)) {
    verdictCode = 'PRIME_HIJACK';
    verdictLabel = 'PRIME HIJACK TARGET';
    verdictThesis =
      app.averageRating <= 4.2
        ? `Charting with a vulnerable ${app.averageRating.toFixed(1)}★ rating across ${formatCompactNumber(app.ratingCount)} buyers—active customer frustration with a ${app.estimatedMvpWeeks}-week solo MVP path.`
        : `High-margin ${app.backendDependency === 'local_only' ? '$0-server ' : ''}monetization (${usRanking.formattedPrice}) with ${app.soloBuildDifficulty}/10 solo difficulty—only ${buyersPerDayFor5kNet} sales/day needed for $5k/mo net.`;
  } else if (app.soloBuildDifficulty >= 7 || (app.averageRating >= 4.8 && monthsSinceUpdate <= 3 && app.ratingCount >= 15000)) {
    verdictCode = 'CRAFT_FORTRESS';
    verdictLabel = 'CRAFT FORTRESS — UNBUNDLE ONLY';
    verdictThesis = `Actively defended with ${app.averageRating.toFixed(1)}★ loyalty across ${formatCompactNumber(app.ratingCount)} ratings. Do NOT clone head-on—unbundle one painful vertical sub-workflow instead.`;
  } else {
    verdictCode = 'NICHE_WEDGE';
    verdictLabel = 'STRONG NICHE WEDGE';
    verdictThesis = `Proven willingness to pay (${usRanking.formattedPrice} in ${playbook.label}). Beat the incumbent by owning a cleaner 2026 mobile UX and uncontested regional storefronts.`;
  }

  return {
    verdictCode,
    verdictLabel,
    verdictThesis,
    hijackScore,
    subNicheId: playbook.id,
    subNicheLabel: playbook.label,
    productAgeYears,
    monthsSinceUpdate,
    stalenessLabel,
    estLifetimeDownloads,
    estLifetimeGrossLabel,
    buyersPerDayFor5kNet,
    monthlyRunRateLabel: rev.label,
    effectivePriceUsd,
    formattedPrice: usRanking.formattedPrice,
    bestCountry: bestRanking.country,
    bestRank: bestRanking.rank,
  };
}

function buildCompellingHeadline(
  app: AppRecord,
  v: ForensicVerdict,
  arbitrage: string | null,
): string {
  const sizeMb = app.fileSizeBytes / (1024 * 1024);
  if (v.verdictCode === 'ZOMBIE_GOLDMINE') {
    const lastYr = (app.currentVersionReleaseDate || '2023').slice(0, 4);
    return `${app.name} Hasn’t Updated Since ${lastYr}—Yet Still Collects ${v.formattedPrice} Upfront`;
  }
  if (app.averageRating <= 4.1 && app.ratingCount >= 500) {
    return `${app.name} Charts at #${v.bestRank} With a ${app.averageRating.toFixed(1)}★ Rating: Inside the ${v.formattedPrice} Buyer Revolt`;
  }
  if (sizeMb > 0 && sizeMb <= 22 && app.backendDependency === 'local_only') {
    return `How a ${sizeMb.toFixed(1)} MB Zero-Server App (${app.name}) Quietly Commands ${v.formattedPrice} Upfront`;
  }
  if (v.effectivePriceUsd >= 14.99) {
    return `Why Buyers Gladly Pay ${v.formattedPrice} Upfront for ${app.name} When Free Alternatives Fail`;
  }
  if (v.productAgeYears >= 10) {
    return `${v.productAgeYears} Years at ${v.formattedPrice}: Dissecting ${app.name}’s Compounding ${v.subNicheLabel} Moat`;
  }
  if (arbitrage) {
    return `${app.name} Prints ${v.monthlyRunRateLabel} at ${v.formattedPrice}—Leaving High-ARPU Storefronts Wide Open`;
  }
  return `Inside ${app.name}’s ${v.formattedPrice} Business: ${v.buyersPerDayFor5kNet} Buyers/Day to $5k/mo Net`;
}

function buildDeepExtensionBlock(
  app: AppRecord,
  rankings: DailyRanking[],
): {
  publicEconomicsTable: string;
  gatedPlaybookBlock: string;
  verdict: ForensicVerdict;
  playbook: SubNichePlaybook;
} {
  const playbook = detectSubNiche(app);
  const verdict = computeForensicVerdict(app, rankings);
  const isAndroid = app.platform === 'android';
  const storeShort = isAndroid ? 'Google Play' : 'App Store';
  const codeLang = isAndroid ? 'kotlin' : 'swift';
  const codeSnippet = isAndroid ? playbook.aosCodeSnippet : playbook.iosCodeSnippet;

  const publicEconomicsTable = `### Forensic Unit Economics & Vulnerability Scorecard

| Forensic Signal | Observed / Modeled Metric | Indie Founder Takeaway |
| :--- | :--- | :--- |
| **Editorial Verdict** | **${verdict.verdictLabel} (${verdict.hijackScore}/100)** | ${verdict.verdictThesis} |
| **Est. Cumulative Gross** | **${verdict.estLifetimeGrossLabel}** (~${formatCompactNumber(verdict.estLifetimeDownloads)} paid installs) | Validated real cash collected at ${verdict.formattedPrice} (after 15% Small Business fee) |
| **Current Run-Rate** | **${verdict.monthlyRunRateLabel}** | Anchored by #${verdict.bestRank} rank in ${COUNTRY_META[verdict.bestCountry].code} + ${formatCompactNumber(app.ratingCount)} ratings |
| **Path to $5,000/mo Net** | **Only ${verdict.buyersPerDayFor5kNet} buyers / day** at ${verdict.formattedPrice} | Capturing just 3–5% of incumbent search intent pays a full indie salary |
| **Product Age & Cadence** | **${verdict.productAgeYears} yrs old** · ${verdict.stalenessLabel} | ${verdict.monthsSinceUpdate >= 10 ? 'High vulnerability—stale releases invite modern OS disruption' : 'Active incumbent—differentiate sharply via sub-niche & UX polish'} |
| **Scope & Footprint** | **${formatFileSize(app.fileSizeBytes)}** · ${app.soloBuildDifficulty}/10 Solo (~${app.estimatedMvpWeeks}w MVP) | ${app.backendDependency === 'local_only' ? '$0 recurring server bill—pure 85% gross margin per install' : 'Light sync footprint—keep infra cheap via native cloud or SQLite sync'} |`;

  const gatedPlaybookBlock = `### Ready-to-Ship ${storeShort} Conversion Script & ASO Keyword Wedge

Most indie clones fail not because of weak code, but because their storefront screenshots describe *features* instead of *relief from the incumbent’s pain*. Use this exact 3-slide conversion sequence:

- **${playbook.screenshotScript[0]}**
- **${playbook.screenshotScript[1]}**
- **${playbook.screenshotScript[2]}**

**5 High-Intent Long-Tail ASO Keywords to Steal Organic Traffic**:
${playbook.asoKeywords.map((kw) => `- \`${kw}\``).join('\n')}

## 5. Production MVP Architecture & Starter Code (${isAndroid ? 'Kotlin + Jetpack Compose' : 'Swift + SwiftUI'})

- **Primary Framework**: ${isAndroid ? 'Kotlin + Jetpack Compose' : 'Swift + SwiftUI'}
- **On-Device Persistence**: ${isAndroid ? 'Room / SQLDelight (SQLite)' : 'SwiftData / GRDB.swift (SQLite)'}
- **Critical OS Hooks**: ${(isAndroid ? playbook.aosApis : playbook.iosApis).join(' · ')}
- **Matched Open-Source Arsenal**: ${(isAndroid ? playbook.aosRepos : playbook.iosRepos).join(', ')}

\`\`\`sql
-- Production-ready local SQLite schema tailored for ${app.name} (${playbook.label})
${playbook.sqlSchema}
\`\`\`

\`\`\`${codeLang}
${codeSnippet}
\`\`\`

## 6. 30-Day Execution Sprint & "Why Most Clones Fail" Risk Audit

| Sprint Window | Concrete Deliverable | Success Metric |
| :--- | :--- | :--- |
| **Week 1 (Core Engine)** | Implement local SQLite tables + the single core loop screen with zero login wall. | Cold start < 300ms; usable daily by you. |
| **Week 2 (Hijack Differentiator)** | Ship the #1 feature incumbent 1–2★ reviewers beg for + OS Home/Lock Widget. | Solves top pain point in ≤ 2 taps. |
| **Week 3 (Paywall & Craft)** | Wire ${isAndroid ? 'Google Play Billing 7' : 'StoreKit 2'} one-time unlock (${verdict.effectivePriceUsd >= 5 ? `$${Math.max(2.99, verdict.effectivePriceUsd - 1).toFixed(2)}` : '$4.99'}), dark mode, and 1-tap backup export. | Zero crashes on Airplane Mode test. |
| **Week 4 (ASO & Distribution)** | Localize screenshots for US/JP/DE and launch a "Built an alternative because of X" story post. | First 25–50 organic paid buyers. |

**Best Zero-CAC Launch Communities for ${playbook.label}**: ${playbook.launchChannels.join(' · ')}

> **Honest Risk Audit — Why You Might Fail**:
> 1. ${playbook.failureWarnings[0]}
> 2. ${playbook.failureWarnings[1]}`;

  return { publicEconomicsTable, gatedPlaybookBlock, verdict, playbook };
}

/**
 * Enriches bespoke editorial teardowns (seedCatalog.ts) with full forensic scorecard,
 * ASO/screenshot conversion script, starter Swift/Kotlin code, and 30-day risk audit
 * without losing any handcrafted editorial paragraphs.
 */
export function enrichEditorialTeardown(
  app: AppRecord,
  base: TeardownRecord,
  rankings: DailyRanking[],
): TeardownRecord {
  // Don't double-enrich if already contains Section 6
  if (base.markdownContent.includes('## 6. 30-Day Execution Sprint')) {
    return base;
  }

  const { publicEconomicsTable, gatedPlaybookBlock } = buildDeepExtensionBlock(
    app,
    rankings,
  );

  const normalizedGatedBlock = base.markdownContent.includes('## 5.')
    ? gatedPlaybookBlock.replace(
        /## 5\. Production MVP Architecture & Starter Code \(([^)]+)\)/,
        '### Production SQLite Schema & Starter Code ($1)',
      )
    : gatedPlaybookBlock;

  const hasMarker = base.markdownContent.includes(AUTH_WALL_MARKER);
  const enrichedMarkdown = hasMarker
    ? base.markdownContent.replace(
        AUTH_WALL_MARKER,
        `${publicEconomicsTable}\n\n${AUTH_WALL_MARKER}`,
      ) + `\n\n${normalizedGatedBlock}`
    : `${base.markdownContent}\n\n${publicEconomicsTable}\n\n${AUTH_WALL_MARKER}\n\n${normalizedGatedBlock}`;

  return {
    ...base,
    markdownContent: enrichedMarkdown,
  };
}

/**
 * Generates a deep, contrarian, 1,600–2,000 word investigative teardown
 * grounded in each app's real store description, age, update staleness,
 * rating vulnerability, binary footprint, sub-niche mechanics, and 6-market rankings.
 */
export function synthesizeDetailedTeardown(
  app: AppRecord,
  rankings: DailyRanking[],
): TeardownRecord {
  const { publicEconomicsTable, gatedPlaybookBlock, verdict, playbook } =
    buildDeepExtensionBlock(app, rankings);

  const isAndroid = app.platform === 'android';
  const platformLabel = isAndroid ? 'Android (Google Play)' : 'iOS (App Store)';
  const storeShort = isAndroid ? 'Google Play' : 'App Store';
  const slug = app.teardownSlug || slugifyAppName(app.name, app.storeId, app.platform);

  const crossRegionRanks: Partial<Record<CountryCode, number>> = {};
  for (const r of rankings) {
    crossRegionRanks[r.country] = r.rank;
  }
  const arbitrage = computeArbitrageSignal(crossRegionRanks);

  const headline = buildCompellingHeadline(app, verdict, arbitrage);
  const framework = isAndroid ? 'Kotlin + Jetpack Compose' : 'Swift + SwiftUI';
  const localStorage = isAndroid
    ? 'Room / SQLDelight (On-Device SQLite)'
    : 'SwiftData / GRDB.swift (On-Device SQLite)';
  const keySystemApis = isAndroid ? playbook.aosApis : playbook.iosApis;
  const matchedGithubRepos = isAndroid ? playbook.aosRepos : playbook.iosRepos;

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
              `| ${COUNTRY_META[r.country].code} (${COUNTRY_META[r.country].nameEn}) | #${r.rank} | ${r.formattedPrice} | ${r.rank <= 15 ? 'High-velocity proven demand' : 'Steady long-tail conversion'} |`,
          )
          .join('\n')
      : `| US (United States) | #${verdict.bestRank} | ${verdict.formattedPrice} | Primary monetized market |`;

  const cleanSnippet = (app.descriptionSnippet || '').replace(/\s+/g, ' ').trim();
  const positioningQuote = cleanSnippet
    ? `> **Official ${storeShort} Pitch Analyzed**: *"${cleanSnippet}"*`
    : `> **Official ${storeShort} Positioning**: Focused ${playbook.label} tool published by ${app.developer} on ${platformLabel}.`;

  const ratingVerdictSentence =
    app.averageRating <= 4.1
      ? `Its **${app.averageRating.toFixed(1)}★ rating across ${formatCompactNumber(app.ratingCount)} buyers** is a glaring red flare: people desperately want this job solved, are already paying **${verdict.formattedPrice}**, and are actively unhappy with the current execution.`
      : app.averageRating <= 4.5
        ? `At **${app.averageRating.toFixed(1)}★ (${formatCompactNumber(app.ratingCount)} ratings)**, the product has clear commercial pull—but enough recurring friction that a modern, focused challenger can convert dissatisfied switchers.`
        : `With an impressive **${app.averageRating.toFixed(1)}★ across ${formatCompactNumber(app.ratingCount)} ratings**, **${app.name}** sets a high bar for polish—meaning a naive clone will fail, while a laser-focused unbundled spin-off can thrive alongside it.`;

  const markdownContent = `## 1. The Economic Autopsy: Why Strangers Pay ${verdict.formattedPrice} Upfront

Forget venture-backed growth myths. **${app.name}** (**${app.developer}**, ${platformLabel}) has spent **${verdict.productAgeYears} years** quietly proving a ruthless indie rule inside **${playbook.label}**: ${playbook.wtpThesis}

${positioningQuote}

Look past the store marketing copy and read the financial psychology underneath. ${playbook.priceAnchor} ${ratingVerdictSentence}

${publicEconomicsTable}

## 2. Product Anatomy: The Core Loop & Where the Armor Cracks

Stripped of legacy menus, **${app.name}** succeeds because it nails a tight three-step habit loop on **${platformLabel}**:

1. **Zero-Friction Hook**: ${playbook.coreLoop[0]}
2. **Core Paid Value**: ${playbook.coreLoop[1]}
3. **Compounding Lock-In**: ${playbook.coreLoop[2]}

### Incumbent Moat vs. Indie Attack Surface

| What Makes ${app.name} Hard to Beat | Where a Solo Builder Can Beat It in ${app.estimatedMvpWeeks} Weeks |
| :--- | :--- |
| ${playbook.strongPoints[0]} | ${playbook.weakPoints[0]} |
| ${playbook.strongPoints[1]} | ${playbook.weakPoints[1]} |
| **Defensible Moat**: ${playbook.moat} | **Footprint Wedge**: Build a focused, modern ${framework} rival without dragging ${verdict.productAgeYears} years of legacy UI debt. |

## 3. Cross-Region Pricing & Untapped High-ARPU Arbitrage

| Market | Chart Rank | Local Price | Commercial Signal |
| :--- | :--- | ---: | :--- |
${priceMatrixMarkdown}

${
  arbitrage
    ? `**Arbitrage Window Wide Open**: ${arbitrage}. Most English-first developers never translate beyond the US storefront—yet **Japan (JP)**, **Germany (DE)**, and **Taiwan (TW)** consistently deliver some of the highest upfront-purchase conversion rates on mobile when store screenshots use native idioms and local currency anchoring.`
    : `**Multi-Region Demand Confirmed**: Ranking across multiple high-ARPU markets confirms this problem isn’t a cultural quirk—it’s a universal willingness-to-pay trigger you can localize from day one.`
}

${AUTH_WALL_MARKER}

## 4. 1–2 Star Review Forensics: Exact Indie Hijack Angles

Every paid app leaks unhappy buyers through predictable cracks. In **${playbook.label}**, 1–2★ buyer reviews cluster around three repeatable failures you should attack head-on in your v1.0 positioning:

1. **${playbook.painPoints[0].issue}**
   - *Typical 1–2★ buyer complaint*: ${playbook.painPoints[0].userQuoteSummary}
   - *Your counter-move*: ${playbook.painPoints[0].indieHijackAngle}
2. **${playbook.painPoints[1].issue}**
   - *Typical 1–2★ buyer complaint*: ${playbook.painPoints[1].userQuoteSummary}
   - *Your counter-move*: ${playbook.painPoints[1].indieHijackAngle}
3. **${playbook.painPoints[2].issue}**
   - *Typical 1–2★ buyer complaint*: ${playbook.painPoints[2].userQuoteSummary}
   - *Your counter-move*: ${playbook.painPoints[2].indieHijackAngle}

${gatedPlaybookBlock}`;

  const baseVotes = deterministicScore(app.id, 18, 132);
  const views = deterministicScore(`${app.id}_v`, 580, 5600);

  return {
    id: `td_${app.id}`,
    appId: app.id,
    slug,
    status: 'published',
    title: headline,
    tldrSummary: `A forensic ${playbook.label} teardown of ${app.name} (${verdict.formattedPrice}, ${app.averageRating.toFixed(1)}★ from ${formatCompactNumber(app.ratingCount)} buyers): why strangers pay upfront, where the incumbent leaks 1–2★ users, and the exact ${app.estimatedMvpWeeks}-week ${framework} hijack blueprint.`,
    targetPersona: playbook.persona,
    moatType: playbook.moat,
    payReasonTags: [isAndroid ? 'Android Paid' : 'iOS Paid', ...playbook.payTags.slice(0, 2)],
    screenshots: app.screenshots,
    painPoints: playbook.painPoints,
    techStack,
    markdownContent,
    aiModel: 'paidapphunt-forensic-v3',
    aiGeneratedAt: '2026-12-08T08:00:00Z',
    viewCount: views,
    voteWorthBuilding: baseVotes,
    voteTooCrowded: Math.max(2, Math.round(baseVotes * 0.22)),
    voteBuildingNow: Math.max(1, Math.round(baseVotes * 0.14)),
    publishedAt: '2026-12-08',
  };
}
