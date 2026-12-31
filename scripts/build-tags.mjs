#!/usr/bin/env node
/**
 * PaidAppHunt v2 — Zero-dependency Controlled Tag & Search Index Builder
 *
 * Reads:
 *   - public/data/global-charts.json
 *   - content/teardowns/*.md (front matter + body, optional)
 *
 * Writes:
 *   - public/data/tags.json           (app + teardown tag taxonomy & inverted maps)
 *   - public/data/search-index.json   (compact app rows + teardown metadata)
 *   - public/data/fulltext-index.json (teardown full text for client-side search)
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CHARTS_PATH = path.join(ROOT, 'public/data/global-charts.json');
const TEARDOWNS_DIR = path.join(ROOT, 'content/teardowns');
const OUT_TAGS = path.join(ROOT, 'public/data/tags.json');
const OUT_SEARCH = path.join(ROOT, 'public/data/search-index.json');
const OUT_FULLTEXT = path.join(ROOT, 'public/data/fulltext-index.json');

const INDEXABLE_MIN_COUNT = 15;
const INDEXABLE_MAX_TAGS = 60;

// 14 canonical Apple genreIds tracked across all 40 countries (matching src/lib/i18n.ts)
const GENRE_TAGS = [
  { id: 'genre-productivity', genreId: '6007', labelZh: '效率工具', labelEn: 'Productivity' },
  { id: 'genre-utilities', genreId: '6002', labelZh: '实用工具', labelEn: 'Utilities' },
  { id: 'genre-photo-video', genreId: '6008', labelZh: '摄影录像', labelEn: 'Photo & Video' },
  { id: 'genre-health-fitness', genreId: '6013', labelZh: '健康健美', labelEn: 'Health & Fitness' },
  { id: 'genre-business', genreId: '6000', labelZh: '商务', labelEn: 'Business' },
  { id: 'genre-finance', genreId: '6015', labelZh: '财务', labelEn: 'Finance' },
  { id: 'genre-music', genreId: '6011', labelZh: '音乐', labelEn: 'Music' },
  { id: 'genre-education', genreId: '6017', labelZh: '教育', labelEn: 'Education' },
  { id: 'genre-games', genreId: '6014', labelZh: '游戏', labelEn: 'Games' },
  { id: 'genre-entertainment', genreId: '6016', labelZh: '娱乐', labelEn: 'Entertainment' },
  { id: 'genre-lifestyle', genreId: '6012', labelZh: '生活', labelEn: 'Lifestyle' },
  { id: 'genre-books', genreId: '6018', labelZh: '图书', labelEn: 'Books' },
  { id: 'genre-social', genreId: '6005', labelZh: '社交', labelEn: 'Social' },
  { id: 'genre-weather', genreId: '6001', labelZh: '天气', labelEn: 'Weather' },
];

const GENRE_TAG_BY_ID = new Map(GENRE_TAGS.map((g) => [g.genreId, g.id]));

const PRICE_TAGS = [
  { id: 'price-free-iap', labelZh: '免费 / 内购', labelEn: 'Free / IAP' },
  { id: 'price-under-3', labelZh: '$3 以下', labelEn: 'Under $3' },
  { id: 'price-3-10', labelZh: '$3–$10', labelEn: '$3–$10' },
  { id: 'price-10-25', labelZh: '$10–$25', labelEn: '$10–$25' },
  { id: 'price-25-plus', labelZh: '$25+', labelEn: '$25+' },
];

const REACH_TAGS = [
  { id: 'reach-global', labelZh: '全球爆款 (20+国)', labelEn: 'Global (20+ markets)' },
  { id: 'reach-multi', labelZh: '跨区热门 (5–19国)', labelEn: 'Multi-market (5–19)' },
  { id: 'reach-regional', labelZh: '区域上榜 (1–4国)', labelEn: 'Regional (1–4)' },
];

const QUALITY_TAGS = [
  { id: 'quality-high', labelZh: '高口碑 (≥4.5★·≥100评)', labelEn: 'Top Rated (4.5★+, 100+)' },
  { id: 'quality-gap', labelZh: '机会差评 (≤3.8★·≥50评)', labelEn: 'Rating Gap (≤3.8★, 50+)' },
  { id: 'quality-unrated', labelZh: '暂无评分', labelEn: 'Unrated' },
  { id: 'quality-pending', labelZh: '待抓取', labelEn: 'Pending Lookup' },
];

/**
 * Article-level (teardown) topic tags — applied ONLY to content/teardowns/*.md
 * (never to app rows). `minArticles` keeps low-signal tags out of tags.json
 * while still allowing a doc to carry the tag id.
 */
const TEARDOWN_TOPIC_TAGS = [
  { id: 'topic-buyout', labelZh: '买断制', labelEn: 'Paid Upfront', minArticles: 2, re: /买断|一次性买断|一次性付费|无内购|无订阅|不订阅|非订阅|one[-\s]?time purchase|pay once/i },
  { id: 'topic-subscription', labelZh: '订阅与内购', labelEn: 'Subscription & IAP', minArticles: 2, re: /订阅制|订阅模式|订阅疲劳|月费|年费|freemium|免费增值|内购|subscription/i },
  { id: 'topic-indie', labelZh: '独立开发者', labelEn: 'Indie Studio', minArticles: 2, re: /独立开发者|独立工作室|一人公司|夫妻档|个人工作室|小团队|solo developer|indie studio/i },
  { id: 'topic-ecosystem', labelZh: '生态与系统集成', labelEn: 'Platform Ecosystem', minArticles: 2, re: /生态|系统集成|系统能力|Apple Watch|watchOS|HealthKit|iCloud|小组件|系统级/i },
  { id: 'topic-localization', labelZh: '全球定价与本地化', labelEn: 'Global Pricing & L10n', minArticles: 2, re: /本地化|多语言|区域定价|全球统一定价|汇率|本地价格|语言/i },
  { id: 'topic-content', labelZh: '内容型产品', labelEn: 'Content Product', minArticles: 2, re: /内容库|内容型|课程|插画|教程|曲库|音色|素材库|离线内容/i },
  { id: 'topic-privacy', labelZh: '离线与隐私', labelEn: 'Offline & Privacy', minArticles: 2, re: /隐私|匿名|加密|离线优先|本地优先|无账号|不追踪/i },
  { id: 'topic-hardware', labelZh: '新硬件与首发窗口', labelEn: 'New Hardware Window', minArticles: 2, re: /折叠屏|iPhone Duo|新硬件|首发窗口|首发红利|新机/i },
  { id: 'topic-growth', labelZh: '获客与冷启动', labelEn: 'Growth & Launch', minArticles: 2, re: /获客|冷启动|口碑|推荐位|买量|自传播|搜索词|SEO|媒体曝光/i },
  { id: 'topic-moat', labelZh: '护城河与迁移成本', labelEn: 'Moat & Lock-in', minArticles: 2, re: /护城河|迁移成本|切换成本|锁定|数据资产|壁垒|粘性/i },
  { id: 'topic-longevity', labelZh: '长青老产品', labelEn: 'Long-lived Product', minArticles: 2, re: /长青|十年|十一年|十二年|十三年|十六年|长期维护|不涨价|停更|一直更新/i },
  { id: 'topic-revenue', labelZh: '收入推演与单位经济', labelEn: 'Unit Economics', minArticles: 2, re: /收入推演|营收|ARPU|客单价|利润|单位经济|付费转化/i },
];

/**
 * Feature tags that are meaningful for long-form teardown articles.
 * Generic workflow tags (calendar/coding-dev/finance…) are excluded because
 * article prose frequently contains words like "清单" or "开发者" that would
 * produce false positives. Matched against title + summary only.
 */
const TEARDOWN_FEATURE_TAG_IDS = new Set([
  'offline',
  'password-vault',
  'markdown',
  'notes',
  'scanner-ocr',
  'pdf-docs',
  'proxy-vpn',
  'habit',
  'sleep',
  'health',
  'fitness',
  'camera',
  'photo-edit',
  'video-edit',
  'audio-music',
  'podcast-radio',
  'voice-transcribe',
  'apple-watch',
  'widget',
  'ai',
  'map-nav',
  'weather',
  'astronomy',
  'education',
  'flashcards',
  'language',
  'focus-timer',
  'drawing',
  'ebook-reader',
  'kids',
  'calculator',
  'recipe-food',
  'game-roguelike',
  'game-rpg',
  'game-puzzle',
  'game-sim',
  'game-strategy',
  'game-action',
  'game-classic',
]);

/**
 * Curated, high-precision feature/use-case tags.
 * Every English token is strictly wrapped with \b word boundaries (never bare
 * substrings like "lan", "port", "ping", "dial", "face", "pro", "tracker").
 * Game sub-genre tags are additionally gated to Apple genreId === '6014' (Games).
 */
const FEATURE_TAGS = [
  {
    id: 'offline',
    labelZh: '离线隐私',
    labelEn: 'Offline & Privacy',
    re: /\b(?:offline|no[\s-]?subscription|privacy|encrypted|e2ee|end[\s-]to[\s-]end|zero[\s-]knowledge|on[\s-]?device)\b|离线|隐私|加密/i,
  },
  {
    id: 'local-first',
    labelZh: '本地优先',
    labelEn: 'Local-First',
    re: /\b(?:local[\s-]?first|self[\s-]?hosted|no[\s-]?cloud|zero[\s-]?data|no[\s-]?account)\b|本地优先|本地存储/i,
  },
  {
    id: 'password-vault',
    labelZh: '密码验证',
    labelEn: 'Password & 2FA',
    re: /\b(?:passwords?|passkey|passkeys|2fa|totp|otp|authenticator|keychain|vault|onepassword|bitwarden|keepass)\b|密码本|密码管理|双重验证/i,
  },
  {
    id: 'markdown',
    labelZh: 'Markdown写作',
    labelEn: 'Markdown & Writing',
    re: /\b(?:markdown|latex|obsidian|ulysses|typora|ia\s*writer|plain\s*text|text\s*editor|scrivener|novelist|typewriter|drafts)\b|写作|码字/i,
    excludeRe: /\btype-?writer\b/i,
  },
  {
    id: 'notes',
    labelZh: '笔记手账',
    labelEn: 'Notes & Journal',
    re: /\b(?:notes?|notebooks?|outliner|journal|journaling|diary|diaries|memo|memos|notepad|scrapbook|pkm|second[\s-]?brain|whiteboard|typedraw)\b|笔记|日记|手账|备忘录|大纲/i,
    excludeGenres: new Set(['6011']),
  },
  {
    id: 'scanner-ocr',
    labelZh: '扫描 OCR',
    labelEn: 'Scanner & OCR',
    re: /\b(?:ocr|camscanner|turboscan|jotnot|doc\s*scan|document\s*scan|pdf\s*scan|receipt\s*scan|scan\s+to\s+pdf|barcode|qr\s*code|qr\s*scanner|business\s*card\s*scan)\b|\b(?:scanner)\b|扫描仪|文档扫描|文字识别|二维码/i,
    excludeRe: /\b(?:network|net|ip|lan|port|wifi|wi-?fi|ble|bluetooth|radio|police|frequency|obd|diagnostic|virus|malware|security|metal|ghost|radar|subnet)\b/i,
  },
  {
    id: 'pdf-docs',
    labelZh: 'PDF 文档',
    labelEn: 'PDF & Docs',
    re: /\b(?:pdf|pdfs|docx?|spreadsheet|excel|pages|keynote|presentations?|documents?|epub|annotations?|sign\s*pdf|signature)\b|文档|表格|批注|签名/i,
  },
  {
    id: 'proxy-vpn',
    labelZh: '代理规则',
    labelEn: 'Proxy & VPN',
    re: /\b(?:vpn|proxy|proxies|shadowrocket|shadowsocks|v2ray|vmess|vless|trojan|quantumult|stash|loon|sing[\s-]?box|hysteria|wireguard|openvpn|tailscale|socks[45]|socks\s*proxy|adblock|ad[\s-]?block|adblocker|adguard|firewall|dnscloak|dns\s*proxy|tor\s*browser)\b|\bsurge\s+(?:\d|proxy|mac|ios|enterprise)\b|^surge$|\bclash\b(?!\s+(?:of|royale|mini|quest|heroes|zombies|stars|cards))|代理|小火箭|广告拦截|翻墙/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'calendar',
    labelZh: '日历待办',
    labelEn: 'Calendar & Tasks',
    re: /\b(?:calendar|calendars|agenda|scheduler|schedule|planner|planners|reminders?|todo|to[\s-]?do|tasks?|gtd|checklist|checklists|kanban|time[\s-]?block|things\s*3|busycal|fantastical|calengoo|ical)\b|日历|日程|待办|清单|计划表/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'habit',
    labelZh: '习惯打卡',
    labelEn: 'Habits & Streaks',
    re: /\b(?:habits?|streaks?|routines?|sobriety|sober|quit\s+\w+|mood\s*track\w*|mindful|mindfulness|meditation|meditate|breathwork|gratitude|affirmations?)\b|习惯|打卡|冥想|戒烟|戒酒|情绪记录/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'sleep',
    labelZh: '睡眠助眠',
    labelEn: 'Sleep & White Noise',
    re: /\b(?:sleep|autosleep|snore|alarm\s*clock|alarms?|wake\s*up|circadian|insomnia|lullaby|white\s*noise|brown\s*noise|rain\s*sounds?|ambient\s*sounds?|sleep\s*cycle)\b|睡眠|助眠|闹钟|白噪音|呼噜/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'health',
    labelZh: '健康监测',
    labelEn: 'Health & Wellness',
    re: /\b(?:health|healthfit|heart\s*rate|heartwatch|hrv|ecg|ekg|blood\s*pressure|glucose|blood\s*sugar|diabetes|migraine|symptom|symptoms|medication|medications|pill\s*reminder|fasting|calorie|calories|macros?|nutrition|diet|hydration|water\s*track\w*|period|menstrual|ovulation|pregnancy|fertility|dental|posture|vo2|sleep\s*apnea|tinnitus|breathing)\b|健康|心率|血压|血糖|断食|卡路里|饮水|经期|孕期|体重|用药/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'fitness',
    labelZh: '健身运动',
    labelEn: 'Fitness & Workout',
    re: /\b(?:fitness|workouts?|gym|running|marathon|cycling|bikepacking|swim|swimming|yoga|pilates|stretching|hiit|tabata|calisthenics|strength\s*train\w*|weightlifting|crossfit|kettlebell|dumbbell|golf|tennis|ski|skiing|snowboard|climb|climbing|bouldering|rowing|triathlon|strava|cadence|step\s*counter|pedometer)\b|健身|运动|锻炼|跑步|骑行|游泳|瑜伽|徒步|力量训练/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'finance',
    labelZh: '记账理财',
    labelEn: 'Finance & Budget',
    re: /\b(?:budget|budgets|budgeting|expense|expenses|finance|financial|accounting|invoice|invoices|ledger|bookkeep\w*|spending|money\s*manag\w*|personal\s*finance|tax|taxes|payroll|crypto|bitcoin|stocks?|investing|investment|portfolio|dividend|mortgage|loan|loans|bankroll|receipts?|currency\s*convert\w*|compound\s*interest)\b|记账|预算|账本|财务|发票|理财|股票|房贷|汇率|税/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'camera',
    labelZh: '专业相机',
    labelEn: 'Pro Camera',
    re: /\b(?:camera|cameras|dslr|halide|procam|raw\s*photo|manual\s*cam\w*|film\s*cam\w*|analog\s*cam\w*|polaroid|slow\s*shutter|timelapse|time[\s-]?lapse|long\s*exposure|webcam|astro\s*cam\w*|ndi\s*cam\w*|cinema\s*cam\w*|dazz\s*cam)\b|相机|胶片|摄影|拍照/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'photo-edit',
    labelZh: '修图滤镜',
    labelEn: 'Photo Editing',
    re: /\b(?:photo\s*edit\w*|photo\s*scan\w*|photo\s*frame\w*|photo\s*wall\w*|photo\s*lab|photo\s*studio|photo\s*fx|lightroom|retouch|filters?|presets?|collage|wallpapers?|watermark|exif|metadata|resiz\w*|heic|upscal\w*|background\s*remov\w*|eraser|portrait\s*edit\w*|selfie|darkroom|pixelmator|snapseed|vsco|frame\s*maker)\b|修图|滤镜|壁纸|拼图|相册|抠图|水印|照片编辑/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'video-edit',
    labelZh: '视频剪辑',
    labelEn: 'Video Editing',
    re: /\b(?:video|videos|lut|luts|teleprompter|subtitles?|captions?|gif\s*maker|screen\s*record\w*|chromakey|green\s*screen|stop\s*motion|video\s*edit\w*|movie\s*edit\w*|lumafusion|videoleap|video\s*player|vlc|infuse|oplayer|nplayer|iptv|streaming)\b|视频|剪辑|提词器|字幕|录屏|视频播放器/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'audio-music',
    labelZh: '音频合成',
    labelEn: 'Audio & Music Tools',
    re: /\b(?:synth|synthesizer|midi|daw|auv3|drum\s*machine|guitar|piano|chords?|tuner|metronome|bpm|equalizer|eq\b|hifi|hi[\s-]?fi|flac|vinyl|turntable|mixer|looper|sampler|reverb|delay\s*fx|karaoke|soundboard|decibel|spl\s*meter|sound\s*meter|audio\s*edit\w*|music\s*player|mp3|beatmaker|ukulele|violin|cello|saxophone|trumpet|scales?|ear\s*train\w*)\b|合成器|节拍器|调音器|吉他|钢琴|均衡器|无损音乐|分贝仪/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'podcast-radio',
    labelZh: '播客电台',
    labelEn: 'Podcast & Radio',
    re: /\b(?:podcast|podcasts|podcatcher|audiobook|audiobooks|radio|fm\s*radio|police\s*scanner|shortwave|ham\s*radio|sdr|broadcast|tunein|overcast|pocket\s*casts)\b|播客|电台|有声书|收音机/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'voice-transcribe',
    labelZh: '语音转写',
    labelEn: 'Voice & Transcription',
    re: /\b(?:whisper|transcrib\w*|transcription|speech[\s-]to[\s-]text|voice[\s-]to[\s-]text|dictation|voice\s*memo\w*|voice\s*record\w*|audio\s*record\w*|call\s*record\w*|irecorder|just\s*press\s*record)\b|录音|转写|语音转文字|听写/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'apple-watch',
    labelZh: 'Apple Watch',
    labelEn: 'Apple Watch',
    re: /\b(?:apple\s*watch|iwatch|watchos|watch\s*face\w*|watchface\w*|smart\s*watch|complications?|healthkit|garmin|whoop|fitbit|wearable)\b|苹果手表|表盘|手表版/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'widget',
    labelZh: '小组件快捷',
    labelEn: 'Widgets & Shortcuts',
    re: /\b(?:widgets?|live\s*activit\w*|dynamic\s*island|shortcuts?|automation|home\s*screen|lock\s*screen|standby|icon\s*pack|control\s*center|launcher)\b|小组件|灵动岛|快捷指令|自动化|锁屏/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'ai',
    labelZh: 'AI 智能',
    labelEn: 'AI & Local ML',
    re: /\b(?:ai|gpt|chatgpt|llm|openai|claude|gemini|deepseek|copilot|core\s*ml|local\s*ai|whisper|stable\s*diffusion|voice\s*ai|chatbot|neural)\b|大模型|智能体|人工智能/i,
    excludeRe: /\b(?:ai\s+waifu|j'ai|c'ai|n'ai|ai\s+chan)\b/i,
  },
  {
    id: 'map-nav',
    labelZh: '地图导航',
    labelEn: 'Maps & Outdoor Nav',
    re: /\b(?:maps?|gps|gpx|kml|navigation|nav\b|trails?|hiking|hike|compass|altimeter|topographic|topo|marine|nautical|aviation|flight\s*plan\w*|foreflight|pilot|tides?|boating|sailing|fishing|hunting|camping|geocach\w*|coordinates|speedometer|altimetry|off[\s-]?road|road\s*trip|waypoints?)\b|地图|导航|轨迹|徒步|指南针|海拔|潮汐|航空|航海|钓鱼|露营/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'weather',
    labelZh: '天气气象',
    labelEn: 'Weather & Radar',
    re: /\b(?:weather|forecast|forecasts|rain\s*radar|storm|hurricane|typhoon|uv\s*index|aqi|pollen|surf\s*report|wind\s*finder|barometer|meteo\w*|radar\s*pro|myradar|carrot\s*weather|dark\s*sky|temperature|climate)\b|天气|气象|预报|雷达|风速|台风|气压/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'astronomy',
    labelZh: '天文星图',
    labelEn: 'Astronomy & Sky',
    re: /\b(?:astronomy|stellarium|sky\s*guide|star\s*walk|star\s*map|night\s*sky|constellation\w*|telescope|planetarium|planets?|ephemeris|moon\s*phase|lunar|solar|eclipse|astrophotography|satellites?|iss\s*tracker)\b|天文|星图|星空|星座|望远镜|月相/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'education',
    labelZh: '学科备考',
    labelEn: 'Study & Exam Prep',
    re: /\b(?:math|algebra|calculus|geometry|physics|chemistry|biology|anatomy|medical|nursing|exam|exams|test\s*prep|quiz|sat\b|act\b|mcat|usmle|gmat|gre\b|nclex|cpa\b|faa\b|prepware|driving\s*test|theory\s*test|study|tutor|homework|chemistry|periodic\s*table|music\s*theory|geography|typing\s*tutor)\b|数学|物理|化学|解剖|医学|考试|题库|驾考|备考|教辅/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'flashcards',
    labelZh: '闪卡记忆',
    labelEn: 'Flashcards & SRS',
    re: /\b(?:anki|ankimobile|flashcards?|flash\s*cards?|spaced\s*repetition|fsrs|leitner|memoriz\w*|study\s*cards?)\b|闪卡|记忆卡片|间隔重复|背诵/i,
  },
  {
    id: 'language',
    labelZh: '语言词典',
    labelEn: 'Language & Dictionary',
    re: /\b(?:dictionary|dictionaries|thesaurus|translate|translator|translation|vocab|vocabulary|kanji|hanzi|pinyin|grammar|conjugation|japanese|korean|chinese|spanish|french|german|italian|english|ielts|toefl|jlpt|hsk|phonics|pronunciation|ipa\s*chart|bilingual|idioms?|alphabet)\b|词典|辞典|翻译|单词|日语|韩语|英语|德语|法语|西班牙语|背单词|汉字|拼音/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'coding-dev',
    labelZh: '开发网络工具',
    labelEn: 'Dev & Net Tools',
    re: /\b(?:coding|compiler|python|pythonista|swift|javascript|html|css|sql|sqlite|json|xml|regex|terminal|shell|ssh|sftp|telnet|git|github|working\s*copy|ide\b|ftp|http|api\s*client|postman|tcp|udp|hex\s*edit\w*|modbus|serial|ble\b|wi[\s-]?fi\s*(?:scan\w*|analyz\w*|audit\w*|tool\w*|detect\w*|blocker)|lan\b|subnet|cidr|ip\s*calc\w*|ip\s*scan\w*|port\s*scan\w*|whois|ssl|ping\b|traceroute|dns\b|network\s*scan\w*|nettool\w*|smb|developer|dev\s*tools?)\b|编程|代码|终端|数据库|开发者|抓包|局域网|子网/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'focus-timer',
    labelZh: '专注计时',
    labelEn: 'Focus & Timer',
    re: /\b(?:timer|timers|pomodoro|focus|stopwatch|countdown|interval\s*timer|flip\s*clock|desk\s*clock|world\s*clock|atomic\s*clock|lcd\s*clock|hourglass|deep\s*work|forest)\b|番茄|专注|计时器|倒计时|秒表|翻页时钟|时钟/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'drawing',
    labelZh: '绘画设计',
    labelEn: 'Drawing & Design',
    re: /\b(?:draw|drawing|sketch|sketchbook|paint|painting|brush|brushes|canvas|vector|svg|cad\b|sculpt\w*|pixel\s*art|sprite|calligraphy|lettering|typography|fonts?|color\s*palette|palette|procreate|pencil|stylus|handwrit\w*|diagram|mind\s*map\w*|flowchart|floor\s*plan|blueprint|architecture|graphic\s*design|illustrator|vectornator|nomad\s*sculpt)\b|绘画|画板|素描|笔刷|矢量|字体|配色|思维导图|手写|像素画|平面设计/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'ebook-reader',
    labelZh: '阅读电子书',
    labelEn: 'Reading & eBooks',
    re: /\b(?:ebook|ebooks|e[\s-]?book|epub|pdf\s*reader|reader|rss\b|read[\s-]?later|manga|comic|comics|novel|novels|bible|quran|torah|kobo|kindle|audiobook|bookshelf|library|storybook|stories|fairy\s*tale\w*)\b|阅读器|电子书|漫画|小说|圣经|古兰经|书架|绘本/i,
    excludeGenres: new Set(['6014']),
    excludeRe: /\b(?:barcode|qr|card|aura|palm|tarot|meter|obd|rfid|nfc|screen|news\s*reader)\b/i,
  },
  {
    id: 'kids',
    labelZh: '儿童启蒙',
    labelEn: 'Kids & Preschool',
    re: /\b(?:kids?|children|toddler|toddlers|baby|babies|preschool|kindergarten|abc\b|abcs|123\b|phonics|coloring|bedtime\s*stor\w*|toca|sago|peppa|bluey|montessori|spelling|times\s*tables?|parental)\b|儿童|宝宝|幼儿|启蒙|早教|识字|亲子|学龄前/i,
  },
  {
    id: 'calculator',
    labelZh: '专业计算',
    labelEn: 'Calculators & Units',
    re: /\b(?:calculator|calculators|calc\b|unit\s*convert\w*|converter|scientific\s*calc\w*|rpn\b|graphing\s*calc\w*|engineering\s*calc\w*|construction\s*calc\w*|financial\s*calc\w*|tip\s*calc\w*|ohm|electric\s*calc\w*|math\s*solver|wolframalpha)\b|计算器|单位换算|工程计算|科学计算/i,
    excludeGenres: new Set(['6014']),
  },
  {
    id: 'recipe-food',
    labelZh: '食谱饮食',
    labelEn: 'Food & Recipes',
    re: /\b(?:recipes?|cooking|cook\b|cookbook|meal\s*plan\w*|grocery|shopping\s*list|baking|sourdough|coffee|espresso|cocktail\w*|wine\s*cellar|beer|brew|brewing|bbq|grill|ferment\w*|paprika)\b|食谱|菜谱|烹饪|烘焙|咖啡|鸡尾酒|买菜清单/i,
    excludeGenres: new Set(['6014']),
  },
  // Game sub-genres — strictly gated to Apple Games category (genreId === '6014')
  {
    id: 'game-roguelike',
    labelZh: '肉鸽卡牌',
    labelEn: 'Roguelike & Deckbuilder',
    genresOnly: new Set(['6014']),
    re: /\b(?:roguelike|roguelite|deckbuilder|deck[\s-]?build\w*|balatro|slay\s*the\s*spire|vampire\s*survivors|dead\s*cells|brotato|dungeon|auto[\s-]?chess|one\s*deck|into\s*the\s*breach)\b|肉鸽|地牢|卡牌构筑/i,
  },
  {
    id: 'game-rpg',
    labelZh: '角色冒险',
    labelEn: 'RPG & Adventure',
    genresOnly: new Set(['6014']),
    re: /\b(?:rpg|jrpg|arpg|mmorpg|dragon\s*quest|final\s*fantasy|chrono|baldur|stardew|terraria|skyrim|knight|fantasy|quest|adventure|legend|saga|witcher|diablo|adventure\s*game)\b|角色扮演|冒险/i,
  },
  {
    id: 'game-puzzle',
    labelZh: '解谜益智',
    labelEn: 'Puzzle & Board',
    genresOnly: new Set(['6014']),
    re: /\b(?:puzzle|puzzles|sudoku|crossword|wordle|nonogram|picross|mahjong|solitaire|jigsaw|escape|monument\s*valley|tetris|match[\s-]?3|riddle|mystery|detective|logic|maze|minesweeper|2048|rubik|room\s*\d|hidden\s*object)\b|解谜|数独|填字|麻将|纸牌|密室|消除|推箱子/i,
  },
  {
    id: 'game-sim',
    labelZh: '模拟经营',
    labelEn: 'Sim & Tycoon',
    genresOnly: new Set(['6014']),
    re: /\b(?:sim|simulator|simulation|tycoon|farming|farm|city\s*build\w*|town|island|airport|train|truck|bus\s*sim\w*|flight|fishing|cooking|restaurant|hotel|hospital|theme\s*park|zoo|sandbox|minecraft|colony|manager|kairosoft|pocket\s*city|roller\s*coaster)\b|模拟|经营|建造|农场|火车|卡车|沙盒|开罗/i,
  },
  {
    id: 'game-strategy',
    labelZh: '策略战棋',
    labelEn: 'Strategy & Tactics',
    genresOnly: new Set(['6014']),
    re: /\b(?:strategy|tactics|tactical|tower\s*defense|td\b|rts\b|4x\b|civilization|turn[\s-]?based|wargame|chess|shogi|checkers|backgammon|board\s*game|card\s*game|poker|blackjack|catan|risk\b|empire|kingdom|total\s*war|xcom|plague\s*inc|bloons|btd\d|warfare|polytopia|bad\s*north|reigns)\b|策略|战棋|塔防|回合|象棋|围棋|桌游|帝国|王国/i,
  },
  {
    id: 'game-action',
    labelZh: '动作射击',
    labelEn: 'Action & Arcade',
    genresOnly: new Set(['6014']),
    re: /\b(?:action|shooter|fps\b|tps\b|arcade|platformer|metroidvania|racing|race|drift|rally|moto|bmx|skate|fighting|hack\s*and\s*slash|stealth|horror|zombie|survival|grand\s*theft|gta\b|sonic|geometry\s*dash|fnaf|five\s*nights|poppy|bendy|hollow|celeste|cuphead|limbo|inside)\b|动作|射击|赛车|跑酷|平台|格斗|恐怖|生存|街机/i,
  },
  {
    id: 'game-classic',
    labelZh: '经典复古',
    labelEn: 'Classic & Retro',
    genresOnly: new Set(['6014']),
    re: /\b(?:classic|retro|pixel|8[\s-]?bit|16[\s-]?bit|emulator|dosbox|scummvm|pinball|pac[\s-]?man|doom|quake|remaster\w*|definitive|anniversary|nostalgia|arcade\s*classic|neo\s*geo|sega\s*genesis|megadrive)\b|怀旧|经典|复古|模拟器|弹球/i,
  },
];

function parseFrontMatter(mdText) {
  const m = mdText.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const data = {};
  for (const rawLine of m[1].split(/\r?\n/)) {
    const idx = rawLine.indexOf(':');
    if (idx <= 0) continue;
    const key = rawLine.slice(0, idx).trim();
    let val = rawLine.slice(idx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
    }
    data[key] = val;
  }
  return data;
}

/**
 * Markdown → plain text for full-text indexing & snippet extraction.
 * Strips front matter, table rules, links/images syntax, emphasis markers,
 * list markers and HTML tags while preserving paragraph/section boundaries.
 */
function markdownToPlain(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  const headings = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    // Table alignment/divider rows (| --- | :---: |)
    if (/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(line)) continue;
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      const text = cleanInlineMarkdown(h[2]);
      if (text) {
        headings.push(text);
        out.push(text);
      }
      continue;
    }
    if (/^([-*_])(\s*\1){2,}$/.test(line)) continue; // horizontal rule
    let text = line
      .replace(/^>\s*/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/^\d+[.)、]\s+/, '');
    // Table row cells → spaces
    if (text.includes('|')) {
      text = text
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean)
        .join(' ');
    }
    text = cleanInlineMarkdown(text);
    if (text) out.push(text);
  }
  return { text: out.join('\n'), headings };
}

function cleanInlineMarkdown(s) {
  return String(s || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1$2')
    .replace(/<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[^>]*)?>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadTeardowns() {
  if (!fs.existsSync(TEARDOWNS_DIR)) return [];
  const files = fs.readdirSync(TEARDOWNS_DIR).filter((f) => f.endsWith('.md')).sort();
  const list = [];
  for (const file of files) {
    const slug = file.replace(/\.md$/, '');
    const raw = fs.readFileSync(path.join(TEARDOWNS_DIR, file), 'utf8');
    const fm = parseFrontMatter(raw);
    if (!fm.title && !fm.app_id) continue;
    const rawBody = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
    const { text: plainBody, headings } = markdownToPlain(rawBody);
    const title = String(fm.title || slug);
    const appName = String(fm.app_name || '');
    const dev = String(fm.developer || '');
    const summary = String(fm.summary || '');
    const genreId = String(fm.genre || '');
    const wordCount =
      Number(fm.word_count) || String(rawBody).replace(/\s+/g, '').length;

    // --- Automatic tagging -------------------------------------------------
    // 1) Feature tags: matched against high-signal fields only (title, summary,
    //    headings) to keep precision on long bodies.
    // 2) Topic tags: matched across title + summary + headings + full body.
    // 3) Optional front-matter override: `tags: id1, id2` (known ids only).
    const signal = `${title}\n${summary}`;
    const fullSignal = signal;
    const tags = [];
    const genreTagId = GENRE_TAG_BY_ID.get(genreId);
    if (genreTagId) tags.push(genreTagId);
    for (const ft of FEATURE_TAGS) {
      if (!TEARDOWN_FEATURE_TAG_IDS.has(ft.id)) continue;
      if (ft.genresOnly && !ft.genresOnly.has(genreId)) continue;
      if (ft.excludeGenres && ft.excludeGenres.has(genreId)) continue;
      if (ft.excludeRe && ft.excludeRe.test(signal)) continue;
      if (ft.re.test(signal)) tags.push(ft.id);
    }
    for (const tt of TEARDOWN_TOPIC_TAGS) {
      if (tt.re.test(fullSignal)) tags.push(tt.id);
    }
    // Manual front-matter tags (comma separated) — append only known ids not already present
    const knownIds = new Set([
      ...FEATURE_TAGS.map((t) => t.id),
      ...TEARDOWN_TOPIC_TAGS.map((t) => t.id),
    ]);
    if (fm.tags) {
      for (const rawTag of String(fm.tags).split(/[,，]/)) {
        const id = rawTag.trim().toLowerCase();
        if (id && knownIds.has(id) && !tags.includes(id)) tags.push(id);
      }
    }
    const filteredTags = [...new Set(tags)].filter((id) => {
      // Drop topic tags that never reached the editorial threshold? No — per-doc
      // retention is fine; the registry below decides which topic tags are exposed.
      return id;
    });

    list.push({
      slug,
      title,
      appId: String(fm.app_id || ''),
      appName,
      dev,
      genreId,
      date: String(fm.date || ''),
      summary,
      wordCount,
      tags: filteredTags,
      headings,
      body: plainBody,
    });
  }
  list.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
  return list;
}

function loadDailyReports() {
  const dir = path.join(ROOT, 'content/daily');
  if (!fs.existsSync(dir)) return [];
  const list = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort().reverse()) {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    const fm = parseFrontMatter(raw);
    const rawBody = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
    const { text: plainBody, headings } = markdownToPlain(rawBody);
    const date = String(fm.date || file.replace(/\.md$/, ''));
    const wordCount = Number(fm.word_count) || String(rawBody).replace(/\s+/g, '').length;
    list.push({
      slug: `daily-${date}`,
      url: `/daily/${date}/`,
      title: String(fm.title || `${date} 全球付费 App 榜单日报`),
      appId: '',
      appName: String(fm.app_name || '全球付费 App 榜单日报'),
      dev: 'PaidAppHunt 数据组',
      genreId: '',
      date,
      summary: String(fm.summary || ''),
      wordCount,
      tags: [],
      headings,
      body: plainBody,
    });
  }
  return list;
}

function priceTagFor(usPrice) {
  const p = Number(usPrice);
  if (!Number.isFinite(p) || p <= 0) return 'price-free-iap';
  if (p < 3) return 'price-under-3';
  if (p < 10) return 'price-3-10';
  if (p < 25) return 'price-10-25';
  return 'price-25-plus';
}

function reachTagFor(countryCount) {
  if (countryCount >= 20) return 'reach-global';
  if (countryCount >= 5) return 'reach-multi';
  return 'reach-regional';
}

function qualityTagFor(app) {
  if (!app.hasLookup) return 'quality-pending';
  const rc = Number(app.ratingCount || 0);
  if (rc === 0) return 'quality-unrated';
  const r = typeof app.rating === 'number' ? app.rating : null;
  if (r !== null && r >= 4.5 && rc >= 100) return 'quality-high';
  if (r !== null && r <= 3.8 && rc >= 50) return 'quality-gap';
  return null;
}

function gzipSize(str) {
  return zlib.gzipSync(Buffer.from(str, 'utf8')).length;
}

function formatBytes(n) {
  return `${(n / 1024).toFixed(1)} KB (${n.toLocaleString()} B)`;
}

function main() {
  if (!fs.existsSync(CHARTS_PATH)) {
    throw new Error(`Missing input: ${CHARTS_PATH}`);
  }
  const data = JSON.parse(fs.readFileSync(CHARTS_PATH, 'utf8'));
  const appsMap = data.apps || {};
  const marketsObj = data.markets || {};
  const generatedAt = String(data.fetchedAt || data.fetchedDate || new Date().toISOString());

  // Compute per-app countryCount & bestRank across all markets/charts
  const countrySets = new Map();
  const bestPaidRank = new Map();
  const bestAnyRank = new Map();
  const marketsList = [];

  for (const [key, m] of Object.entries(marketsObj)) {
    marketsList.push({
      key,
      code: String(m.code || key.toUpperCase()),
      zh: String(m.zh || ''),
      en: String(m.en || ''),
      region: String(m.region || ''),
    });
    for (const [chartKey, rows] of Object.entries(m.charts || {})) {
      const isPaid = chartKey.startsWith('paid:');
      for (const row of rows) {
        const id = String(row.id);
        let cs = countrySets.get(id);
        if (!cs) { cs = new Set(); countrySets.set(id, cs); }
        cs.add(key);
        const r = Number(row.r ?? row.rank);
        if (Number.isFinite(r) && r > 0) {
          if (!bestAnyRank.has(id) || r < bestAnyRank.get(id)) bestAnyRank.set(id, r);
          if (isPaid && (!bestPaidRank.has(id) || r < bestPaidRank.get(id))) bestPaidRank.set(id, r);
        }
      }
    }
  }

  // Canonical tag metadata registry
  const tagDefs = [
    ...GENRE_TAGS.map((t) => ({ id: t.id, labelZh: t.labelZh, labelEn: t.labelEn, group: 'genre' })),
    ...PRICE_TAGS.map((t) => ({ id: t.id, labelZh: t.labelZh, labelEn: t.labelEn, group: 'price' })),
    ...REACH_TAGS.map((t) => ({ id: t.id, labelZh: t.labelZh, labelEn: t.labelEn, group: 'reach' })),
    ...QUALITY_TAGS.map((t) => ({ id: t.id, labelZh: t.labelZh, labelEn: t.labelEn, group: 'quality' })),
    ...FEATURE_TAGS.map((t) => ({ id: t.id, labelZh: t.labelZh, labelEn: t.labelEn, group: 'feature' })),
  ];

  // Assert zero duplicate tag IDs
  const seenTagIds = new Set();
  for (const t of tagDefs) {
    if (seenTagIds.has(t.id)) throw new Error(`Duplicate tag id: ${t.id}`);
    seenTagIds.add(t.id);
  }

  const invertedMap = new Map(tagDefs.map((t) => [t.id, []]));
  const appRows = [];

  for (const [id, app] of Object.entries(appsMap)) {
    const genreId = String(app.genreId || '');
    const usPrice = Number.isFinite(Number(app.usPrice)) ? Number(app.usPrice) : 0;
    const hasLookup = Boolean(app.hasLookup);
    const ratingCount = hasLookup ? Number(app.ratingCount || 0) : 0;
    const ratingOrNull =
      hasLookup && ratingCount > 0 && typeof app.rating === 'number' && app.rating > 0
        ? Number(app.rating.toFixed(1))
        : null;
    const countryCount = countrySets.get(id)?.size || 0;
    const bestRank = bestPaidRank.get(id) ?? bestAnyRank.get(id) ?? null;

    const tags = [];
    const genreTag = GENRE_TAG_BY_ID.get(genreId);
    if (genreTag) tags.push(genreTag);
    tags.push(priceTagFor(usPrice));
    tags.push(reachTagFor(countryCount));
    const qTag = qualityTagFor(app);
    if (qTag) tags.push(qTag);

    const hay = `${app.name || ''} ${app.description || ''}`;
    for (const ft of FEATURE_TAGS) {
      if (ft.genresOnly && !ft.genresOnly.has(genreId)) continue;
      if (ft.excludeGenres && ft.excludeGenres.has(genreId)) continue;
      if (ft.excludeRe && ft.excludeRe.test(hay)) continue;
      if (ft.re.test(hay)) tags.push(ft.id);
    }

    appRows.push({
      id,
      name: String(app.name || '').trim(),
      dev: String(app.developer || '').trim(),
      genreId,
      usPrice: Number(usPrice.toFixed(2)),
      ratingOrNull,
      ratingCount,
      hasLookupNum: hasLookup ? 1 : 0,
      countryCount,
      bestRank,
      tags,
    });
  }

  // Sort deterministically: highest global signal first
  appRows.sort((a, b) =>
    b.countryCount - a.countryCount ||
    (a.bestRank ?? 9999) - (b.bestRank ?? 9999) ||
    b.ratingCount - a.ratingCount ||
    a.id.localeCompare(b.id),
  );

  const appTags = {};
  for (const row of appRows) {
    appTags[row.id] = row.tags;
    for (const tid of row.tags) {
      invertedMap.get(tid).push(row.id);
    }
  }

  // Compute indexable flags: count >= 15 && group !== 'quality', capped at <= 60 top curated tags
  const countById = new Map(tagDefs.map((t) => [t.id, invertedMap.get(t.id).length]));
  const eligibleIds = tagDefs
    .filter((t) => t.group !== 'quality' && countById.get(t.id) >= INDEXABLE_MIN_COUNT)
    .sort((a, b) => countById.get(b.id) - countById.get(a.id) || a.id.localeCompare(b.id))
    .slice(0, INDEXABLE_MAX_TAGS)
    .map((t) => t.id);
  const indexableSet = new Set(eligibleIds);

  // --- Teardown (article) auto-tagging & full-text index ------------------
  const teardownDocs = loadTeardowns();
  const dailyDocs = loadDailyReports();
  const fulltextDocs = [...teardownDocs, ...dailyDocs];
  const teardownTags = {};
  const teardownInverted = new Map(tagDefs.map((t) => [t.id, []]));
  for (const tt of TEARDOWN_TOPIC_TAGS) teardownInverted.set(tt.id, []);
  for (const doc of teardownDocs) {
    teardownTags[doc.slug] = doc.tags;
    for (const tid of doc.tags) {
      if (!teardownInverted.has(tid)) teardownInverted.set(tid, []);
      teardownInverted.get(tid).push(doc.slug);
    }
  }
  const articleCountById = new Map();
  for (const [tid, slugs] of teardownInverted.entries()) articleCountById.set(tid, slugs.length);

  // Topic tag registry: only expose topic tags used by >= minArticles articles
  const topicTagsOut = TEARDOWN_TOPIC_TAGS.filter(
    (t) => (articleCountById.get(t.id) || 0) >= t.minArticles,
  ).map((t) => ({
    id: t.id,
    labelZh: t.labelZh,
    labelEn: t.labelEn,
    group: 'topic',
    count: 0,
    articleCount: articleCountById.get(t.id) || 0,
    indexable: false,
  }));

  const tagsOut = tagDefs.map((t) => ({
    id: t.id,
    labelZh: t.labelZh,
    labelEn: t.labelEn,
    group: t.group,
    count: countById.get(t.id),
    articleCount: articleCountById.get(t.id) || 0,
    indexable: indexableSet.has(t.id),
  }));
  tagsOut.push(...topicTagsOut);

  const inverted = {};
  for (const t of tagDefs) {
    inverted[t.id] = invertedMap.get(t.id);
  }
  for (const t of TEARDOWN_TOPIC_TAGS) {
    if (!inverted[t.id]) inverted[t.id] = invertedMap.get(t.id) || [];
  }
  const teardownInvertedOut = {};
  for (const [tid, slugs] of teardownInverted.entries()) {
    teardownInvertedOut[tid] = slugs;
  }

  const tagsPayload = {
    generatedAt,
    totalApps: appRows.length,
    totalTeardowns: teardownDocs.length,
    tags: tagsOut,
    appTags,
    inverted,
    teardownTags,
    teardownInverted: teardownInvertedOut,
  };

  const teardownsLite = teardownDocs.map((doc) => ({
    slug: doc.slug,
    title: doc.title,
    appId: doc.appId,
    appName: doc.appName,
    dev: doc.dev,
    genreId: doc.genreId,
    date: doc.date,
    summary: doc.summary,
    wordCount: doc.wordCount,
    tags: doc.tags,
  }));
  const searchPayload = {
    generatedAt,
    apps: appRows.map((r) => [
      r.id,
      r.name,
      r.dev,
      r.genreId,
      r.usPrice,
      r.ratingOrNull,
      r.ratingCount,
      r.hasLookupNum,
      r.countryCount,
      r.bestRank,
      r.tags,
    ]),
    markets: marketsList,
    teardowns: teardownsLite,
  };

  const fulltextPayload = {
    generatedAt,
    totalDocs: fulltextDocs.length,
    docs: fulltextDocs.map((doc) => ({
      slug: doc.slug,
      ...(doc.url ? { url: doc.url } : {}),
      title: doc.title,
      appId: doc.appId,
      appName: doc.appName,
      developer: doc.dev,
      genreId: doc.genreId,
      date: doc.date,
      summary: doc.summary,
      wordCount: doc.wordCount,
      tags: doc.tags,
      headings: doc.headings,
      body: doc.body,
    })),
  };

  const tagsJson = JSON.stringify(tagsPayload);
  const searchJson = JSON.stringify(searchPayload);
  const fulltextJson = JSON.stringify(fulltextPayload);

  fs.mkdirSync(path.dirname(OUT_TAGS), { recursive: true });
  fs.writeFileSync(OUT_TAGS, tagsJson);
  fs.writeFileSync(OUT_SEARCH, searchJson);
  fs.writeFileSync(OUT_FULLTEXT, fulltextJson);

  const groupCounts = {};
  for (const t of tagsOut) groupCounts[t.group] = (groupCounts[t.group] || 0) + 1;

  console.log(`Built controlled taxonomy: ${tagsOut.length} tags (${JSON.stringify(groupCounts)}), indexable=${indexableSet.size}/${INDEXABLE_MAX_TAGS}, topicTags=${topicTagsOut.length}`);
  console.log(`Apps indexed: ${appRows.length}, markets: ${marketsList.length}, teardowns: ${teardownDocs.length}`);
  console.log(`tags.json:           raw ${formatBytes(Buffer.byteLength(tagsJson, 'utf8'))} · gzip ${formatBytes(gzipSize(tagsJson))}`);
  console.log(`search-index.json:   raw ${formatBytes(Buffer.byteLength(searchJson, 'utf8'))} · gzip ${formatBytes(gzipSize(searchJson))}`);
  console.log(`Full-text docs: ${fulltextDocs.length} (teardowns ${teardownDocs.length} + daily reports ${dailyDocs.length})`);
  console.log(`fulltext-index.json: raw ${formatBytes(Buffer.byteLength(fulltextJson, 'utf8'))} · gzip ${formatBytes(gzipSize(fulltextJson))}`);
  console.log('\nTeardown topic tag counts:');
  console.log(
    '  ' +
      TEARDOWN_TOPIC_TAGS.map(
        (t) =>
          `${t.id}=${articleCountById.get(t.id) || 0}${(articleCountById.get(t.id) || 0) >= t.minArticles ? '*' : ''}`,
      ).join(', '),
  );
  console.log('\nTag counts (sorted by group):');
  for (const g of ['genre', 'price', 'reach', 'quality', 'feature']) {
    const items = tagsOut.filter((t) => t.group === g).map((t) => `${t.id}=${t.count}${t.indexable ? '*' : ''}`);
    console.log(`  [${g}] ${items.join(', ')}`);
  }
}

main();
