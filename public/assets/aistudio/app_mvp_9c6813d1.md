# 全球付费 App 逆向拆解与独立开发情报站 —— MVP 全栈系统设计与上线实战蓝图

> **文档版本：** v1.0 (MVP Production Ready)  
> **核心定位：** 专为独立开发者（Indie Hackers / Solo Developers）打造的“全球付费榜逆向工程情报库 + MVP 开源技术复刻蓝图 + 差评截胡机会雷达”。  
> **基础设施：** GitHub + Cloudflare 全家桶（Workers / Astro SSR / D1 / R2 / Workflows / Cron）+ Google Gemini AI（Search Grounding + Structured Outputs）

---

## 第一章：SEO 友好型域名策划与 Cloudflare 托管指南

### 1.1 针对搜索引擎（SEO）与独立开发者心智的命名法则
一个兼顾 Google 自然搜索权重与极客社区传播力的域名，应当遵循以下 4 条黄金准则：
1. **后缀首选 `.com`，次选 `.dev` 或 `.io`：** `.com` 在全球综合搜索点击率（CTR）和用户信任度上依然是天花板；`.dev`（Google 官方运营后缀，强制 HTTPS）对程序员群体有极强亲和力；尽量避开廉价泛滥的新后缀（如 `.xyz`、`.top`），以免影响邮件推送（Resend 发周报）的送达率与搜索引擎初始信任评分。
2. **自然嵌入高商业意图种子词（Seed Keywords）：** 包含 `Paid`（付费）、`App`、`Teardown`（深度拆解）、`Radar`（雷达）、`Blueprint`（技术蓝图）或 `Indie`（独立开发），不仅让用户一眼看懂网站干什么，还能在品牌外链锚文本中天然获得关键词相关性加权。
3. **拒绝连字符（`-`）与生僻拼写：** 保持在 2 个英文单词以内（8~15 个字母），方便在 Hacker News、Reddit、X（Twitter）以及播客中被口头提及和直接输入。
4. **URL 路径承担长尾 SEO 主力：** 域名保持简洁品牌感，把具体的长尾关键词交给内页路由（例如：`yourdomain.com/teardown/autosleep-ios-why-users-pay`）。

### 1.2 精选候选域名矩阵（按方向分类推荐）

建议优先查询以下组合的注册状态（推荐**直接在 Cloudflare Registrar 后台搜索并注册**——按批发成本价收费无溢价，且注册完秒级自动绑定 Cloudflare DNS，连修改 Nameserver 的等待时间都省了）：

#### 方向 A：直击“付费 App 情报与雷达”（SEO 词义最直观，首选推荐）
* **`paidappradar.com`**（付费应用雷达 —— 极度清晰，涵盖榜单监控与异动发现，强烈推荐首选查询）
* **`paidapphunt.com`**（致敬 Product Hunt，寓意“猎寻全球赚钱的付费应用”）
* **`toppaidapps.dev`** / **`paidapps.dev`**（精准命中核心搜索词，`.dev` 后缀天然吸引开发者注册）
* **`paywallradar.com`**（付费墙雷达 —— 极具行业专业感，适合后期拓展订阅转化率拆解）

#### 方向 B：突出“逆向拆解与技术复刻蓝图”（硬核极客感最强，易在 GitHub/HN 出圈）
* **`appteardowns.com`** / **`appteardown.dev`**（`App Teardown` 是海外产品与技术圈最标准的“深度拆解”高搜词汇，SEO 精准度极高）
* **`appblueprints.dev`** / **`paidblueprints.com`**（强调“不仅告诉你谁赚钱，还给你技术实现蓝图”）
* **`reverseapps.com`** / **`unboxapps.com`**（拆箱/逆向全球赚钱 App）

#### 方向 C：面向“独立开发者淘金与套利”（社区归属感最强）
* **`indieappradar.com`**（独立应用雷达 —— 精准锚定你的核心受众）
* **`cloneworthy.com`** / **`worthbuilding.dev`**（一眼直击痛点：“哪些已经被验证赚钱的 App 值得改良重做？”）
* **`chartgold.com`** / **`appmine.dev`**（榜单金矿 —— 短小精悍，品牌记忆度极高）

### 1.3 域名注册与 Cloudflare DNS 挂载标准操作
1. **方式一（最省心）：** 登录 Cloudflare 控制台 -> 左侧菜单 **Domain Registration -> Register Domains**，直接搜索上述心仪域名购买，DNS 自动生效。
2. **方式二（外部注册商如 Namecheap / Porkbun 购买后挂载）：**
   * 在 Cloudflare 控制台点击 **Add a domain**，输入你刚买的域名，选择 **Free Plan（免费版完全够用）**。
   * Cloudflare 会分配给你两个专属 Nameservers（形如 `xxxx.ns.cloudflare.com`）。
   * 回到域名注册商后台，将默认 DNS 服务器替换为这两个 Cloudflare 地址（通常 5~30 分钟全球生效）。
   * 在 Cloudflare **SSL/TLS** 设置中，将加密模式设为 **Full (strict)**，并开启 **Always Use HTTPS**。

---

## 第二章：产品需求规格说明（PRD）与商业闭环

### 2.1 核心解决的痛点
市面上现有的榜单工具（如 Sensor Tower、Data.ai）年费动辄数万美元，服务于大厂买量团队；而个人开发者真正需要的是：**低成本发现全球各地区已经被真金白银验证过的付费需求，看懂用户为什么愿意掏钱、现有产品有哪些被骂惨的缺陷（截胡机会），以及如何用 GitHub 上最新的开源组件在两周内敲出改良版 MVP。**

### 2.2 MVP 功能架构与权限分层（注册转化漏斗）

| 模块分类 | 功能页面 / 模块 | 具体功能描述 | 访问权限控制 |
| :--- | :--- | :--- | :--- |
| **SEO 流量入口** | **全球付费榜雷达**<br>(`/`) | 覆盖 **美(`us`)、日(`jp`)、英(`gb`)、德(`de`)、港(`hk`)、台(`tw`)** 6 大高付费区 iOS Top 100（买断榜 + 核心工具类畅销订阅榜）；展示每日排名升降（`rank_delta`）、跨区套利标签。 | 完全公开（SSR 渲染供搜索引擎抓取） |
| **杀手级筛选器** | **独立开发者过滤器**<br>(`/` 顶部筛选栏) | 支持按 AI 量化评估维度过滤：**① 纯本地无后端 (`local_only`)**；**② 个人复刻难度 (`≤ 4分`)**；**③ 变现模式 (`一次性买断` / `订阅`)**；**④ 今日新晋 / 飙升最快**。 | 基础筛选公开；组合高级筛选需免费注册 |
| **核心内容引擎** | **App 深度逆向拆解长文**<br>(`/teardown/[slug]`) | 单篇 2500~4000 字结构化深度报告：<br>1. **商业快照与跨区定价对比**<br>2. **付费心理锚点解剖**（结合真实 5 星好评与全网舆情）<br>3. **核心功能交互与付费墙（Paywall）设计**<br>4. **1-2 星差评痛点金矿与竞品截胡策略**<br>5. **MVP 技术栈逆向推演 + 推荐 GitHub 开源库清单** | **前 1~3 节公开免费阅读**（保障 SEO 字数与收录质量）；<br>**第 4~5 节（差评截胡 + 技术复刻蓝图）登录解锁** |
| **技术情报交叉** | **GitHub 独立开发军火库**<br>(`/arsenal`) | 每日同步 GitHub 高星增速的移动端/端侧 AI/支付 UI 开源项目，由 AI 提炼“可用它复刻哪类赚钱 App”，并与站内拆解报告双向关联。 | 列表公开；具体一对一复刻指南登录可见 |
| **留存与轻社区** | **需求投票 + 开发者研讨 + 定制内参** | 每篇报告底部内置**“值得改良重做 / 赛道已卷 / 正在做竞品”一键投票器** + **Giscus（GitHub Discussions 驱动）评论区**；支持订阅每周一自动发送的《全球新晋付费黑马深度拆解周报》。 | 浏览公开；投票、评论、订阅周报需登录 |

*(注：MVP 首版 100% 聚焦接口最稳定、付费转化率最高的 **iOS 平台**，跑通上线后在 V1.1 增量合并 Google Play 采集模块，确保首版零反爬阻塞、高质量交付。)*

---

## 第三章：系统总体架构与技术栈选型

### 3.1 技术栈全家桶（零服务器月租、极致边缘性能）
* **全栈 SSR 框架：** **Astro 5 (Server Output 模式)** + **Tailwind CSS** + **TypeScript**（部署于 Cloudflare Workers Runtime，具备 0ms 冷启动与极致纯净的 HTML SEO 表现）。
* **关系型数据库：** **Cloudflare D1 (Serverless SQLite)** + **Drizzle ORM**（类型安全、自动管理 SQL 迁移脚本）。
* **对象存储：** **Cloudflare R2**（存储编译好的完整 Markdown 深度拆解长文与封面图，免出站流量费，保持 D1 轻量高速）。
* **后台任务编排：** **Cloudflare Cron Triggers**（每日定时拉取 6 国榜单） + **Cloudflare Workflows**（持久化多步执行器，完美规避 Apple API 限流等待与大模型长文本生成的墙钟超时）。
* **身份认证：** **Better Auth**（通过 Drizzle Adapter 直接把用户和会话表建在 Cloudflare D1 中，原生支持 GitHub OAuth 与 Google OAuth 一键登录，0 第三方月费）。
* **邮件推送：** **Resend HTTP API**（每周一向注册用户推送定制拆解报告）。
* **AI 推理核心：** **Google Gen AI SDK (`@google/genai`)**，充分调用 Gemini 高阶推理模型 + **Google Search Grounding（原生联网搜索）** + **Structured Outputs（严格 JSON Schema 输出）**。

### 3.2 核心数据流转拓扑图

```text
[Cloudflare Cron: 每日 UTC 02:00]
       │
       ▼
[榜单巡检 Worker] ──▶ 拉取 6 国 Apple 双通道公开 JSON 榜单 (买断榜 + 效率/工具/财务畅销榜)
       │             ──▶ 写入 D1 `daily_rankings`，计算昨日升降差值 `rank_delta`
       │             ──▶ 同步 GitHub API 最新高增长开发工具库至 D1 `github_tools`
       │
       ├── 发现"未生成过拆解报告的新上榜 App" (每日增量约 5~15 款)
       ▼
[触发 Cloudflare Workflow: AppTeardownWorkflow]
       ├── Step 1 (限流保护 3.5s/次): 调 iTunes Lookup API 拿完整元数据 + 版本更新日志
       ├── Step 2: 拉取 Apple 公开评论 RSS JSON 流 (提取 30 条 5星长评 + 30 条 1-2星痛点差评)
       ├── Step 3: 从 D1 `github_tools` 匹配与该品类最契合的候选开源仓库
       ├── Step 4 (Gemini Stage 1 - 联网 + JSON Schema): 检索 Reddit/HN 舆情，输出量化评分与结构化痛点存入 D1
       └── Step 5 (Gemini Stage 2 - 深度长文): 生成 3000+ 字硬核 Markdown 存入 R2，标记 `has_teardown = true`
       │
       ▼
[Astro SSR 边缘站点 (绑定你的自定义域名)]
       ├── 未登录访客 & Google 爬虫 ──▶ 毫秒级返回榜单 + 拆解报告前 60% 公开正文 + JSON-LD 结构化 SEO 数据
       └── GitHub/Google 登录用户   ──▶ 从 R2 解锁完整 Markdown（含差评截胡方案 + MVP 开源复刻蓝图）+ 参与投票与周报订阅
```

---

## 第四章：最大化利用 Google AI 额度与能力的核心策略

为了把你的 Google AI 订阅权益与 API 配额用出最高商业价值，拒绝千篇一律的“AI 翻译简介水文”，本系统设计了**三级配额榨干机制**：

### 4.1 构建阶段：使用 Google Antigravity (`agy`) 全自动编码
在本地开发机利用 Google Antigravity 专属的智能体编码额度，直接读取本文档规范，自动完成项目脚手架创建、Drizzle 数据库建表、接口联调与本地沙箱自测。

### 4.2 上线前冷启动：“本地预烘焙（Pre-Baking）”首批 300 篇精品拆解库
* **核心思路：** 6 个国家去重后的头部付费非游戏 App 约有 **250~350 款**。在网站正式对外推广前，直接在本地运行 `pnpm run prebake` 脚本，吃满你的 Google AI 每日高额度配额，把这 300 款常青树付费 App 一次性全部跑完深度拆解并直传线上 Cloudflare D1 与 R2。
* **效果：** 你的网站在上线第一天，就不是空壳，而是拥有 **300+ 篇高质量原创长文、近百万字专业语料** 的成熟开发者情报站，Google Search Console 提交 Sitemap 后即可快速建立整站索引权重。

### 4.3 推理阶段：双阶段提示词工程 + Google Search Grounding 联网增强

#### Stage 1：全网情报搜集与结构化量化评估（调用 `googleSearch` 工具 + `responseSchema`）
不仅喂给 Gemini 应用商店的描述和正反面评论，更强制开启 **Google Search Grounding**，让 Gemini 自动去全网搜索：
* 该 App 或开发者的公开背景（是独立开发者作品还是大厂矩阵？是否有 Indie Hackers / Reddit / X 上的收入访谈？）；
* Reddit 等社区中真实用户推荐它或寻找它替代品（"Alternative to XXX"）的核心原因。

随后强制输出以下严格的 JSON 结构落库 D1（支撑前端高级筛选器）：

```json
{
  "monetization_type": "paid_upfront | subscription | freemium_iap",
  "solo_build_difficulty": 4,
  "backend_dependency": "local_only | light_cloud | heavy_backend",
  "target_persona": "对隐私敏感且厌恶订阅制的 iOS 自由职业者与时间管理控",
  "moat_type": "极致原生交互手感 + 多年积累的口碑迁移成本",
  "estimated_mvp_weeks": 3,
  "tldr_summary": "三句话一针见血总结它为什么能靠买断制常年霸榜。",
  "pay_reason_tags": ["纯离线无云端", "买断无订阅焦虑", "Apple Watch深度联动"],
  "top_pain_points": [
    {
      "issue": "缺乏跨平台（无 Windows/Web 协同），多设备同步偶发冲突",
      "user_quote_summary": "多位 2 星用户抱怨换了工作电脑后数据彻底成了孤岛",
      "indie_hijack_angle": "用 Local-first 同步引擎（如 PowerSync / ElectricSQL）切入跨端轻量替代市场"
    }
  ],
  "recommended_tech_stack": {
    "framework": "SwiftUI / Flutter",
    "local_storage": "SwiftData / SQLite (GRDB.swift)",
    "key_system_apis": ["HealthKit", "WidgetKit", "BackgroundTasks"],
    "matched_github_repos": ["groue/GRDB.swift", "RevenueCat/purchases-ios"]
  }
}
```

#### Stage 2：硬核逆向工程长文撰写（存入 Cloudflare R2）
基于 Stage 1 的核实情报与真实评论切片，使用高阶模型撰写结构严密的 Markdown 深度报告。系统 Prompt 严令禁止使用“总而言之”、“在当今数字化时代”等 AI 套话，强制按以下 5 大章节输出，并使用 `<!-- AUTH_WALL_SPLIT -->` 标记精准切分公开预览区与注册解锁区：

```markdown
## 一、 付费意愿解剖：用户到底在为什么买单？（公开区 - SEO 核心）
（剥离官方宣传语，引用真实 5 星评论中的高频场景，剖析它解决了什么高频痛点、节省了多少时间或提供了什么情绪/专业溢价，以及它的定价锚点策略。）

## 二、 核心功能闭环与付费墙（Paywall）卡点拆解（公开区 - SEO 核心）
（拆解其首屏 Onboarding 路径、核心主循环交互、免费与付费的功能切割刀法，以及版本更新日志反映出的开发者维护投入度。）

## 三、 跨区表现与地域套利信号（公开区）
（分析该 App 在美、日、欧、港台排名的差异及本土化缺失机会。）

<!-- AUTH_WALL_SPLIT -->

## 四、 1~2 星差评金矿：独立开发者的“截胡”切入点（注册解锁区）
（直击当前版本最被用户痛骂的 3 个软肋——如强制转订阅引发众怒、UI 老化、缺少某项关键导出功能，直接给出“如果今天做一个竞品抢它 10% 市场，MVP 应该砍掉什么、主攻什么”。）

## 五、 MVP 技术复刻蓝图与开源军火库（注册解锁区）
（以资深架构师视角推演其底层技术实现：端侧数据表怎么建、核心算法/系统权限调用了哪些 API、后端是否可以用零成本方案替代，并逐一列出可直接拿来复用的 GitHub 开源项目链接与两周开发排期建议。）
```

---

## 第五章：数据库完整 Schema 设计（Cloudflare D1 + Drizzle ORM）

文件路径：`src/db/schema.ts`

```typescript
import { sqliteTable, text, integer, real, uniqueIndex, index } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// 1. App 核心资产表
export const apps = sqliteTable('apps', {
  id: text('id').primaryKey(), // 格式: ios_1435157748
  platform: text('platform').notNull().default('ios'), // 'ios' | 'android'
  storeId: text('store_id').notNull(),
  bundleId: text('bundle_id'),
  name: text('name').notNull(),
  developer: text('developer'),
  iconUrl: text('icon_url'),
  storeUrl: text('store_url'),
  primaryGenre: text('primary_genre'),
  averageRating: real('average_rating'),
  ratingCount: integer('rating_count'),
  fileSizeBytes: integer('file_size_bytes'),
  releaseDate: text('release_date'),
  currentVersionReleaseDate: text('current_version_release_date'),

  // AI Stage 1 量化评估字段（支撑独立开发者高级筛选器）
  monetizationType: text('monetization_type'), // 'paid_upfront' | 'subscription' | 'freemium_iap'
  soloBuildDifficulty: integer('solo_build_difficulty'), // 1 - 10 (越小越容易单人复刻)
  backendDependency: text('backend_dependency'), // 'local_only' | 'light_cloud' | 'heavy_backend'
  estimatedMvpWeeks: integer('estimated_mvp_weeks'),
  hasTeardown: integer('has_teardown', { mode: 'boolean' }).notNull().default(false),

  createdAt: text('created_at').default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: text('updated_at').default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [
  index('idx_apps_filter').on(table.hasTeardown, table.backendDependency, table.soloBuildDifficulty),
]);

// 2. 多地区每日排行榜快照表
export const dailyRankings = sqliteTable('daily_rankings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  appId: text('app_id').notNull().references(() => apps.id),
  country: text('country').notNull(), // 'us' | 'jp' | 'gb' | 'de' | 'hk' | 'tw'
  chartType: text('chart_type').notNull(), // 'top_paid' | 'top_grossing_tools'
  rank: integer('rank').notNull(), // 1 - 100
  rankDelta: integer('rank_delta').notNull().default(0), // 正数代表上升，负数下降，999代表新上榜
  price: real('price').default(0),
  currency: text('currency').default('USD'),
  formattedPrice: text('formatted_price'),
  snapshotDate: text('snapshot_date').notNull(), // YYYY-MM-DD
}, (table) => [
  uniqueIndex('uniq_daily_rank').on(table.appId, table.country, table.chartType, table.snapshotDate),
  index('idx_rankings_lookup').on(table.country, table.chartType, table.snapshotDate, table.rank),
]);

// 3. 深度逆向拆解文章元数据表（完整正文存于 Cloudflare R2）
export const teardowns = sqliteTable('teardowns', {
  id: text('id').primaryKey(),
  appId: text('app_id').notNull().unique().references(() => apps.id),
  slug: text('slug').notNull().unique(), // SEO URL: things-3-ios-paid-app-teardown
  title: text('title').notNull(),
  tldrSummary: text('tldr_summary').notNull(),
  targetPersona: text('target_persona'),
  moatType: text('moat_type'),
  payReasonTagsJson: text('pay_reason_tags_json').notNull(), // JSON string array
  painPointsJson: text('pain_points_json').notNull(), // 注册可见的结构化痛点
  techStackJson: text('tech_stack_json').notNull(), // 注册可见的技术栈与关联 GitHub 仓库
  r2MarkdownKey: text('r2_markdown_key').notNull(), // 例如: teardowns/ios_904237743.md
  
  // 社区评价与文章热度排名指标
  viewCount: integer('view_count').notNull().default(0),
  voteWorthBuilding: integer('vote_worth_building').notNull().default(0), // "值得改良复刻"票数
  voteTooCrowded: integer('vote_too_crowded').notNull().default(0),       // "赛道太卷"票数
  voteBuildingNow: integer('vote_building_now').notNull().default(0),     // "正在做竞品"人数
  publishedAt: text('published_at').default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [
  index('idx_teardowns_hot').on(table.voteWorthBuilding, table.viewCount),
]);

// 4. GitHub 独立开发军火库表
export const githubTools = sqliteTable('github_tools', {
  repoFullName: text('repo_full_name').primaryKey(), // e.g., "RevenueCat/purchases-ios"
  htmlUrl: text('html_url').notNull(),
  description: text('description'),
  stars: integer('stars').notNull().default(0),
  recentStarGrowth: integer('recent_star_growth').default(0),
  primaryLanguage: text('primary_language'),
  categoryTag: text('category_tag').notNull(), // 'local-db' | 'paywall-iap' | 'on-device-ai' | 'ui-kit' | 'audio-video'
  aiIndieUseCase: text('ai_indie_use_case'), // AI 提炼：适合用来开发哪类付费 App 功能
  lastSyncedAt: text('last_synced_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 5. 用户每周深度报告订阅偏好表（关联 Better Auth 的 user 表）
export const newsletterSubscriptions = sqliteTable('newsletter_subscriptions', {
  userId: text('user_id').primaryKey(),
  email: text('email').notNull().unique(),
  focusCountriesJson: text('focus_countries_json').default('["us","jp"]'),
  onlyLocalFirstApps: integer('only_local_first_apps', { mode: 'boolean' }).default(false),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').default(sql`(CURRENT_TIMESTAMP)`),
});

// 6. 赛道投票防刷记录表
export const teardownVotes = sqliteTable('teardown_votes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  teardownId: text('teardown_id').notNull().references(() => teardowns.id),
  userId: text('user_id').notNull(),
  voteType: text('vote_type').notNull(), // 'worth_building' | 'too_crowded' | 'building_now'
  createdAt: text('created_at').default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => [
  uniqueIndex('uniq_user_teardown_vote').on(table.teardownId, table.userId),
]);
```
*(注：Better Auth 所需的 `user`、`session`、`account`、`verification` 四张标准认证表会在初始化时由 `@better-auth/cli` 自动合并生成至该 Schema 文件中。)*

---

## 第六章：核心采集与 AI 拆解引擎实现规范

### 6.1 Apple 双通道免鉴权采集规范（避坑与防 429 限流）
1. **总付费买断榜 Top 100（6 国循环）：**
   * 接口：`https://rss.marketingtools.apple.com/api/v2/${country}/apps/top-paid/100/apps.json`
2. **工具/效率/财务类高营收订阅畅销榜（精准剔除氪金手游干扰）：**
   * 接口：`https://itunes.apple.com/${country}/rss/topgrossingapplications/limit=50/genre=${genreId}/json`
   * 核心非游戏独立开发高产分类 ID：`6007` (Productivity 效率)、`6002` (Utilities 工具)、`6015` (Finance 财务)、`6013` (Health & Fitness 健康健美)、`6008` (Photo & Video 摄影录像)。
3. **详情元数据与版本记录补全（严格限流）：**
   * 接口：`https://itunes.apple.com/lookup?id=${storeId}&country=${country}`
   * **限流铁律：** Apple Lookup 接口在无代理单 IP 下的安全阈值为 20 次/分钟。在批量预烘焙脚本及 Cloudflare Workflow 中，**每次调用后必须 `sleep(3200)`（间隔 3.2 秒）**，确保 100% 稳定不触发 HTTP 429。
4. **好评与差评双向切片采集：**
   * 接口：`https://itunes.apple.com/${country}/rss/customerreviews/page=${page}/id=${storeId}/sortby=mostrecent/json`（拉取前 3~5 页，按 `im:rating.label` 过滤出字数最多的 5 星评论与 1~2 星差评，若目标地区评论过少则自动 fallback 拉取 `us` 区评论补充语料）。

### 6.2 GitHub 军火库每日同步接口
* 接口：`https://api.github.com/search/repositories?q=topic:${topic}+pushed:>${thirtyDaysAgo}&sort=stars&order=desc&per_page=20`
* 轮询 Topics：`swiftui`, `flutter`, `react-native`, `coreml`, `local-first`, `revenuecat`, `menubar-app`, `offline-first`。
* 携带环境变量 `GITHUB_PUBLIC_READ_TOKEN`（无需任何私有写权限，仅用于将 GitHub Search API 速率提升至 30 次/分钟）。

### 6.3 项目完整目录结构
```text
indie-paid-radar/
├── .github/
│   └── workflows/
│       └── deploy.yml              # Push to main 自动迁移 D1 并发布 Cloudflare
├── drizzle/                        # 自动生成的 D1 SQL 迁移文件目录
├── scripts/
│   └── prebake-top-apps.ts         # 本地冷启动预烘焙脚本（上线前跑满 Google AI 配额灌入首批 300 篇报告）
├── src/
│   ├── db/
│   │   ├── index.ts                # Drizzle D1 实例初始化
│   │   └── schema.ts               # 第五章完整表结构 + Better Auth 表
│   ├── lib/
│   │   ├── apple-collector.ts      # Apple 双通道榜单、Lookup 与评论抓取器
│   │   ├── github-arsenal.ts       # GitHub 开源工具抓取与匹配器
│   │   ├── gemini-teardown.ts      # @google/genai 联网搜索 + 双阶段拆解生成器
│   │   ├── auth.ts                 # Better Auth (GitHub & Google OAuth) 配置
│   │   └── weekly-digest.ts        # Resend 每周黑马报告组装与群发逻辑
│   ├── workflows/
│   │   └── teardown-workflow.ts    # Cloudflare Workflow 异步持久化拆解流水线
│   ├── layouts/
│   │   └── BaseLayout.astro        # 含全套 SEO Meta、Canonical、JSON-LD 结构化数据与深色极客主题
│   ├── components/
│   │   ├── RankingTable.astro      # 多国榜单与独立开发者高级筛选器组件
│   │   ├── PaywallGate.astro       # 文章后半部分"差评截胡+技术栈"一键登录解锁遮罩组件
│   │   ├── OpportunityVoter.astro  # 赛道价值实时投票交互组件
│   │   └── GiscusComments.astro    # 嵌入式开发者讨论区
│   ├── pages/
│   │   ├── index.astro             # 首页：全球付费榜雷达 & 异动飙升榜
│   │   ├── arsenal.astro           # GitHub 独立开发军火库专栏
│   │   ├── teardown/
│   │   │   └── [slug].astro        # 核心拆解文章详情页（D1 读元数据 + R2 读正文 + 权限截断）
│   │   ├── sitemap.xml.ts          # 动态实时生成全站拆解文章 Sitemap 供 Google 抓取
│   │   └── api/
│   │       ├── auth/[...all].ts    # Better Auth 登录回调端点
│   │       ├── vote.ts             # 赛道投票接口
│   │       └── subscribe.ts        # 周报订阅开关接口
│   └── worker-entry.ts             # 自定义 Worker 入口：统一导出 Astro SSR fetch、Cron scheduled 与 Workflow 类
├── astro.config.mjs
├── drizzle.config.ts
├── wrangler.jsonc                  # Cloudflare Workers v4 核心资源绑定配置
└── package.json
```

---

## 第七章：从零开发到正式上线 Cloudflare 完整实操步骤

按照以下 **7 个标准化步骤** 在你的 Mac 本地依次执行，即可安全、高质、零返工地完成开发与全球上线：

### 第一步：安全清理与最小权限密钥准备（耗时 5 分钟）
1. **吊销历史明文密钥：** 确保之前在任何聊天记录中粘贴过的旧 GitHub Token 和 Cloudflare Global Key 已全部在后台吊销作废。
2. **创建 Cloudflare 专用部署 Token：**
   * 登录 Cloudflare -> 右上角头像 **Profile -> API Tokens -> Create Token**。
   * 选择 **Edit Cloudflare Workers** 模板，在 Permissions 中额外添加：
     * `Account` - `D1` - `Edit`
     * `Account` - `Workers R2 Storage` - `Edit`
   * 生成并保存 `CLOUDFLARE_API_TOKEN`，同时在 Cloudflare 首页右侧边栏复制你的 `CLOUDFLARE_ACCOUNT_ID`。
3. **准备 Google AI API Key：** 前往 Google AI Studio 创建并复制 `GEMINI_API_KEY`。
4. **创建 GitHub OAuth App（用于网站用户一键登录）：**
   * 前往 GitHub `Settings -> Developer settings -> OAuth Apps -> New OAuth App`。
   * Homepage URL 填 `https://你的新域名.com`。
   * Authorization callback URL 填 `https://你的新域名.com/api/auth/callback/github`。
   * 保存获取 `GITHUB_CLIENT_ID` 和 `GITHUB_CLIENT_SECRET`。

### 第二步：本地 CLI 授权与云端 D1 / R2 资源创建（耗时 3 分钟）
打开 Mac 终端，完成本机 CLI 认证并一键开通 Cloudflare 数据库与存储桶：

```bash
# 1. 登录 GitHub CLI 与 Cloudflare Wrangler（密钥安全保存在系统钥匙串）
gh auth login
npx wrangler@latest login

# 2. 创建项目目录
mkdir indie-paid-radar && cd indie-paid-radar

# 3. 在 Cloudflare 云端创建 D1 数据库（记下终端返回的 database_id）
npx wrangler d1 create paid_app_radar_db

# 4. 在 Cloudflare 云端创建 R2 存储桶（用于存放完整 Markdown 拆解报告）
npx wrangler r2 bucket create paid-app-teardowns
```

### 第三步：用 Google Antigravity 一键构建全栈代码
将本 Markdown 文档放入 `indie-paid-radar/` 根目录（命名为 `BLUEPRINT.md`），启动本地 Google Antigravity（或你顺手的 AI Coding CLI），输入以下构建指令：

> **给本地 AI 代理的启动指令：**  
> “请完整阅读当前目录下的 `BLUEPRINT.md`，严格按照第三、四、五、六章的技术架构、目录结构、Drizzle D1 Schema、Apple 双通道防限流采集器以及开启了 Google Search Grounding 的 `@google/genai` 双阶段拆解逻辑，初始化整个 Astro + Cloudflare Workers 全栈项目。将刚才创建的 D1 `database_id` 填入 `wrangler.jsonc`，生成初始 SQL 迁移文件，并在本地启动 `wrangler dev` 验证所有路由与数据库读写正常。”

### 第四步：执行数据库迁移（本地 + 远端 Cloudflare D1）
代码生成并校验通过后，将表结构推送到 Cloudflare 云端 D1：

```bash
# 根据 Drizzle Schema 生成 SQL 迁移脚本
pnpm drizzle-kit generate

# 先在本地沙箱验证迁移
npx wrangler d1 migrations apply paid_app_radar_db --local

# 正式应用到 Cloudflare 线上生产环境 D1 数据库
npx wrangler d1 migrations apply paid_app_radar_db --remote
```

### 第五步：运行“冷启动预烘焙”灌入首批高质量拆解文章（吃满 Google AI 配额）
在项目根目录创建本地环境变量 `.dev.vars`（确保已被 `.gitignore` 忽略，绝不提交到 Git）：

```ini
GEMINI_API_KEY="你的_Google_AI_Key"
BETTER_AUTH_SECRET="随机生成的32位高强度字符串"
BETTER_AUTH_URL="http://localhost:4321"
GITHUB_CLIENT_ID="你的_OAuth_Client_ID"
GITHUB_CLIENT_SECRET="你的_OAuth_Client_Secret"
```

执行预烘焙脚本，先跑通 5 款头部 App 检验文章硬核程度，满意后全量跑完 6 国榜单前 50 名核心付费工具：

```bash
# 先试跑 5 篇检查拆解文章的颗粒度与 GitHub 库匹配质量
pnpm tsx scripts/prebake-top-apps.ts --limit=5 --remote

# 确认文章质量惊艳后，放开跑满首批 200~300 篇核心付费 App 拆解并同步至远端 D1 & R2
pnpm tsx scripts/prebake-top-apps.ts --countries=us,jp,gb,de,hk,tw --limit=300 --remote
```

### 第六步：注入线上生产环境 Secrets 并配置 GitHub 自动发布
将敏感配置加密写入 Cloudflare 线上环境，并推送到 GitHub 触发自动化上线：

```bash
# 1. 将线上运行所需的加密环境变量写入 Cloudflare Workers
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put RESEND_API_KEY

# 2. 创建私有 GitHub 仓库并推送代码
git init
git add .
git commit -m "feat: initial MVP of Indie Paid App Teardown Radar"
gh repo create indie-paid-radar --private --source=. --remote=origin --push

# 3. 将 Cloudflare 部署凭证写入 GitHub Actions Secrets（开启 push 自动上线）
gh secret set CLOUDFLARE_API_TOKEN
gh secret set CLOUDFLARE_ACCOUNT_ID
```

### 第七步：绑定你的 SEO 自定义域名与提交 Google 收录
1. 进入 Cloudflare 控制台 -> **Workers & Pages -> 点击 `indie-paid-radar`**。
2. 切换到 **Settings -> Domains & Routes -> Add -> Custom Domain**。
3. 输入你注册好的新域名（如 `paidappradar.com` 和 `www.paidappradar.com`），点击 **Add Domain**。Cloudflare 会自动签发边缘 SSL 证书并配置好路由解析，30 秒内即可通过 HTTPS 全球秒开！
4. 打开 **Google Search Console**，选择通过 Cloudflare DNS 一键自动验证域名所有权，提交 `https://你的域名.com/sitemap.xml`，让 Google 立即开始抓取并索引你预烘焙好的数百篇付费 App 深度拆解长文。

---

## 第八章：后期 Phase 2 平滑演进路线图（按需扩容）

当网站自然 SEO 流量起飞、注册开发者突破数千人后，无需推翻现有 Cloudflare 架构，按以下顺序渐进升级：
1. **V1.1（上线第 2~3 周）：接入 Google Play 多国付费与畅销榜。** 复用同一套 D1 表结构（`platform = 'android'`）与 Gemini 拆解工作流。
2. **V1.2（商业化变现开启）：接入 Stripe / Lemon Squeezy 开通 Pro 会员（如 $12/月 或 $79/年）。**
   * Pro 专属特权：① 每日跨区异动套利实时邮件提醒（例如某款工具刚在美区冲进前 30 但日区/德区尚无同类竞品）；② 按需提交任意 App Store 链接优先触发深度逆向拆解；③ 导出全量痛点差评 CSV 数据包。
3. **V2.0（引入轻量独立 VPS 做安装包级真实 SDK 逆向）：**
   * 部署一台 $5/月的海外 Docker 服务器专门负责 APK 静态解包与 Manifest/依赖库扫描，将真实扫描出的底层 SDK 清单（确切验证它是用 Flutter 还是原生、用了哪家统计与支付 SDK、调用了什么本地模型）通过 Webhook 回传给 Cloudflare D1，再由 Gemini 结合真实包体特征生成行业内无可匹敌的硬核逆向工程报告。