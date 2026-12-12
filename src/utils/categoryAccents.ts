import type { CategoryAccent } from '../types';

export interface AccentStyle {
  name: CategoryAccent;
  label: string;
  badgeBg: string;
  badgeText: string;
  pillText: string;
  barColor: string;
  dotColor: string;
  hex: string;
}

export const CATEGORY_ACCENTS: Record<CategoryAccent, AccentStyle> = {
  emerald: {
    name: 'emerald',
    label: 'Emerald',
    badgeBg: 'bg-emerald-500/12 border border-emerald-500/20',
    badgeText: 'text-emerald-600 dark:text-emerald-400',
    pillText: 'text-emerald-600 dark:text-emerald-400',
    barColor: 'bg-emerald-500',
    dotColor: 'bg-emerald-500',
    hex: '#10b981',
  },
  amber: {
    name: 'amber',
    label: 'Amber',
    badgeBg: 'bg-amber-500/12 border border-amber-500/20',
    badgeText: 'text-amber-600 dark:text-amber-400',
    pillText: 'text-amber-600 dark:text-amber-400',
    barColor: 'bg-amber-500',
    dotColor: 'bg-amber-500',
    hex: '#f59e0b',
  },
  violet: {
    name: 'violet',
    label: 'Violet',
    badgeBg: 'bg-violet-500/12 border border-violet-500/20',
    badgeText: 'text-violet-600 dark:text-violet-400',
    pillText: 'text-violet-600 dark:text-violet-400',
    barColor: 'bg-violet-500',
    dotColor: 'bg-violet-500',
    hex: '#8b5cf6',
  },
  cyan: {
    name: 'cyan',
    label: 'Cyan',
    badgeBg: 'bg-cyan-500/12 border border-cyan-500/20',
    badgeText: 'text-cyan-600 dark:text-cyan-400',
    pillText: 'text-cyan-600 dark:text-cyan-400',
    barColor: 'bg-cyan-500',
    dotColor: 'bg-cyan-500',
    hex: '#06b6d4',
  },
  rose: {
    name: 'rose',
    label: 'Rose',
    badgeBg: 'bg-rose-500/12 border border-rose-500/20',
    badgeText: 'text-rose-600 dark:text-rose-400',
    pillText: 'text-rose-600 dark:text-rose-400',
    barColor: 'bg-rose-500',
    dotColor: 'bg-rose-500',
    hex: '#f43f5e',
  },
  zinc: {
    name: 'zinc',
    label: 'Graphite',
    badgeBg: 'bg-zinc-500/12 border border-zinc-500/20',
    badgeText: 'text-zinc-700 dark:text-zinc-300',
    pillText: 'text-zinc-600 dark:text-zinc-300',
    barColor: 'bg-zinc-500 dark:bg-zinc-300',
    dotColor: 'bg-zinc-500',
    hex: '#a1a1aa',
  },
};

export const CATEGORY_ACCENT_OPTIONS: AccentStyle[] = [
  CATEGORY_ACCENTS.amber,
  CATEGORY_ACCENTS.emerald,
  CATEGORY_ACCENTS.cyan,
  CATEGORY_ACCENTS.violet,
  CATEGORY_ACCENTS.rose,
  CATEGORY_ACCENTS.zinc,
];

const DEFAULT_BY_ID: Record<string, CategoryAccent> = {
  'cat-java-dsa': 'amber',
  'cat-python-backend': 'emerald',
  'cat-dbms-sql': 'cyan',
  'cat-ai-ml': 'violet',
  'cat-web-dev': 'rose',
  'cat-cs-fundamentals': 'zinc',
};

const ACCENT_CYCLE: CategoryAccent[] = ['emerald', 'amber', 'violet', 'cyan', 'rose', 'zinc'];

export function getCategoryAccent(accent?: CategoryAccent, categoryId?: string, order = 0): AccentStyle {
  if (accent && CATEGORY_ACCENTS[accent]) {
    return CATEGORY_ACCENTS[accent];
  }
  if (categoryId && DEFAULT_BY_ID[categoryId]) {
    return CATEGORY_ACCENTS[DEFAULT_BY_ID[categoryId]];
  }
  const fallback = ACCENT_CYCLE[Math.abs(order) % ACCENT_CYCLE.length];
  return CATEGORY_ACCENTS[fallback];
}
