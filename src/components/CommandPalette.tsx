import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Compass,
  Globe,
  Loader2,
  Mail,
  Moon,
  Search,
  Settings,
  Sparkles,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type QuickSearchResult } from '../lib/api';
import type { Locale } from '../lib/i18n';
import { AppIcon } from './AppIcon';

interface CommandPaletteProps {
  open: boolean;
  locale: Locale;
  darkMode: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
  onToggleDarkMode: () => void;
  onToggleLocale: () => void;
  onOpenAnalyze: () => void;
}

interface CommandItem {
  id: string;
  section: 'apps' | 'routes' | 'actions';
  label: string;
  sublabel?: string;
  badge?: string;
  app?: QuickSearchResult;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  locale,
  darkMode,
  onClose,
  onNavigate,
  onToggleDarkMode,
  onToggleLocale,
  onOpenAnalyze,
}: CommandPaletteProps) {
  const isZh = locale === 'zh';
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<QuickSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .searchCatalog(query, 8)
        .then((res) => {
          if (!active) return;
          setResults(res.results);
          setActiveIndex(0);
        })
        .catch(() => {
          if (active) setResults([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, query ? 120 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();

    const appItems: CommandItem[] = results.map((app) => ({
      id: `app-${app.appId}`,
      section: 'apps',
      label: app.name,
      sublabel: `${app.platform.toUpperCase()} · ${app.developer} · ${app.primaryGenre}`,
      badge: `${app.formattedPrice} · D${app.soloBuildDifficulty}`,
      app,
      onSelect: () => {
        onClose();
        onNavigate(`/teardown/${app.slug}`);
      },
    }));

    const allRouteItems: CommandItem[] = [
      {
        id: 'route-insights',
        section: 'routes',
        label: isZh ? '市场情报大屏 (/insights)' : 'Market Intelligence Big Screen (/insights)',
        sublabel: isZh ? '1,000 款应用四象限矩阵与营收大屏' : 'Opportunity quadrant, revenue & arbitrage dashboard',
        onSelect: () => {
          onClose();
          onNavigate('/insights');
        },
      },
      {
        id: 'route-radar',
        section: 'routes',
        label: isZh ? '全球付费榜单雷达 (/)' : 'Global Paid App Radar (/)',
        sublabel: isZh ? '6 国高 ARPU 榜单与跨区套利矩阵' : '6-country storefronts & cross-country matrix',
        onSelect: () => {
          onClose();
          onNavigate('/');
        },
      },
      {
        id: 'route-teardowns',
        section: 'routes',
        label: isZh ? '1,000 篇深度拆解库 (/teardowns)' : '1,000-App Teardown Library (/teardowns)',
        sublabel: isZh ? '500 iOS + 500 Android 全量拆解目录' : 'Browse & filter all 500 iOS + 500 Android teardowns',
        onSelect: () => {
          onClose();
          onNavigate('/teardowns');
        },
      },
      {
        id: 'route-arsenal',
        section: 'routes',
        label: isZh ? 'GitHub 开源军火库 (/arsenal)' : 'GitHub Indie Arsenal (/arsenal)',
        sublabel: isZh ? '端侧数据库、支付与原生组件库' : 'High-velocity open-source SDKs mapped to teardowns',
        onSelect: () => {
          onClose();
          onNavigate('/arsenal');
        },
      },
      {
        id: 'route-digest',
        section: 'routes',
        label: isZh ? '每周黑马内参 (/digest)' : 'Monday Paid-App Digest (/digest)',
        sublabel: isZh ? '订阅每周新晋高利润付费黑马' : 'Subscribe to weekly paid-app intelligence drops',
        onSelect: () => {
          onClose();
          onNavigate('/digest');
        },
      },
      {
        id: 'route-admin',
        section: 'routes',
        label: isZh ? '企业级运营后台 (/admin)' : 'Enterprise Admin Operations (/admin)',
        sublabel: isZh ? '内容工坊、1,000 应用目录、社区风控与站点配置' : 'Editorial studio, 1,000-app catalog, community & settings',
        onSelect: () => {
          onClose();
          onNavigate('/admin');
        },
      },
    ];
    const routeItems = allRouteItems.filter(
      (r) => !q || r.label.toLowerCase().includes(q) || (r.sublabel?.toLowerCase().includes(q) ?? false),
    );

    const allActionItems: CommandItem[] = [
      {
        id: 'act-analyze',
        section: 'actions',
        label: isZh ? 'AI 实时拆解任意 App Store ID' : 'Run Live AI Teardown for Custom App ID',
        sublabel: isZh ? '输入 Apple Store ID 生成 6 节拆解报告' : 'Analyze any iOS App Store ID on demand',
        onSelect: () => {
          onClose();
          onOpenAnalyze();
        },
      },
      {
        id: 'act-theme',
        section: 'actions',
        label: darkMode
          ? isZh
            ? '切换浅色主题'
            : 'Switch to Light Theme'
          : isZh
            ? '切换深色暗黑主题'
            : 'Switch to Dark Theme',
        onSelect: () => {
          onToggleDarkMode();
          onClose();
        },
      },
      {
        id: 'act-locale',
        section: 'actions',
        label: isZh ? 'Switch Language to English' : '切换界面语言为中文',
        onSelect: () => {
          onToggleLocale();
          onClose();
        },
      },
    ];
    const actionItems = allActionItems.filter((a) => !q || a.label.toLowerCase().includes(q));

    return [...appItems, ...routeItems, ...actionItems];
  }, [results, query, isZh, darkMode, onClose, onNavigate, onOpenAnalyze, onToggleDarkMode, onToggleLocale]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        items[activeIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex, onClose]);

  if (!open) return null;

  const renderIcon = (item: CommandItem) => {
    if (item.app) {
      return (
        <AppIcon
          iconUrl={item.app.iconUrl}
          name={item.app.name}
          accent={item.app.iconAccent}
          size="sm"
        />
      );
    }
    if (item.id === 'route-insights') return <BarChart3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />;
    if (item.id === 'route-radar') return <Compass className="h-4 w-4 text-slate-500" />;
    if (item.id === 'route-teardowns') return <BookOpen className="h-4 w-4 text-slate-500" />;
    if (item.id === 'route-arsenal') return <Wrench className="h-4 w-4 text-slate-500" />;
    if (item.id === 'route-digest') return <Mail className="h-4 w-4 text-slate-500" />;
    if (item.id === 'route-admin') return <Settings className="h-4 w-4 text-slate-500" />;
    if (item.id === 'act-analyze') return <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />;
    if (item.id === 'act-theme') return darkMode ? <Sun className="h-4 w-4 text-amber-500" /> : <Moon className="h-4 w-4 text-slate-500" />;
    return <Globe className="h-4 w-4 text-slate-500" />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 px-4 pt-[10vh] backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Global Command Palette"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
          {loading ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600" />
          ) : (
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isZh
                ? '搜索 1,000 款 iOS/Android 付费应用、开发者、赛道或跳转页面...'
                : 'Search 1,000 iOS & Android paid apps, developers, categories, or jump to views...'
            }
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results List */}
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {isZh ? '未找到匹配的应用或命令' : 'No matching apps or commands found.'}
            </div>
          ) : (
            items.map((item, idx) => {
              const showSectionHeader =
                idx === 0 || items[idx - 1].section !== item.section;
              const sectionLabel =
                item.section === 'apps'
                  ? isZh
                    ? '付费应用拆解（1,000 款全库）'
                    : 'Paid App Teardowns (1,000-App Catalog)'
                  : item.section === 'routes'
                    ? isZh
                      ? '导航与情报视图'
                      : 'Views & Dashboards'
                    : isZh
                      ? '快捷操作'
                      : 'Quick Actions';
              const isSelected = idx === activeIndex;
              return (
                <div key={item.id}>
                  {showSectionHeader && (
                    <div className="px-3 pb-1 pt-2.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                      {sectionLabel}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition ${
                      isSelected
                        ? 'bg-slate-100 text-slate-950 dark:bg-slate-800 dark:text-white'
                        : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100/80 dark:bg-slate-800">
                        {renderIcon(item)}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{item.label}</div>
                        {item.sublabel && (
                          <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {item.sublabel}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.badge && (
                        <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {item.badge}
                        </span>
                      )}
                      <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span>↑↓ {isZh ? '选择' : 'Navigate'}</span>
            <span>↵ {isZh ? '打开' : 'Open'}</span>
            <span>ESC {isZh ? '关闭' : 'Close'}</span>
          </div>
          <span className="font-mono">PaidAppHunt Command · ⌘K</span>
        </div>
      </div>
    </div>
  );
}
