import type { FeatureId, Method } from '../core/features';
import type { IconName } from '../ui';
import { tr } from '../core/i18n';

export interface NavItem {
  path: string;
  label: string;
  icon: IconName;
  /** Query parameters of its address, such as a window of the screen. */
  query?: Record<string, string | null>;
  /** Other words the search finds it by, such as its name from before. */
  also?: string;
  /** Its name in the search, when the label alone says too little outside its group. */
  title?: string;
  /** The pillar or add-on the screen belongs to; without one it is always in the menu. */
  feature?: FeatureId;
  /** A saving method the screen belongs to: in the menu only while the household uses it. */
  method?: Method;
  /** Not for a child. */
  adults?: boolean;
  /** Only for whoever runs the server. */
  server?: boolean;
  /** Views of the screen: entries nested under it in the menu of a computer, a switch in its header on a phone. */
  views?: { path: string; label: string; query?: Record<string, string | null> }[];
  /** Its views show only while the screen offers them, such as the payoff plan with more loans. */
  live?: boolean;
  /** Query parameters kept while moving between its views, and between entries with the same list. */
  keep?: string[];
  /** Screens it is the current entry of while their own entry is hidden, such as all transactions without a budget. */
  holds?: string[];
}

/** Views of the screens, the first at the screen's own address; at most four. */
export const BUDGET_VIEWS = [
  { path: '/budget', label: tr('common.month') },
  { path: '/budget/spending', label: tr('common.spending') },
];
export const LOAN_VIEWS = [
  { path: '/loans', label: tr('common.loans') },
  { path: '/loans/plan', label: tr('shell.payoffPlan') },
];
export const BILL_VIEWS = [
  { path: '/bills', label: tr('bills.next30Days') },
  { path: '/bills/regular', label: tr('common.regularPayments') },
];
export const ASSET_VIEWS = [
  { path: '/investments/assets', label: tr('common.list'), query: { view: null } },
  { path: '/investments/assets', label: tr('investments.map'), query: { view: 'map' } },
  { path: '/investments/assets', label: tr('investments.mix'), query: { view: 'mix' } },
];
export const ADMIN_VIEWS = [{ path: '/admin/system', label: tr('admin.system') }];
export const RESULT_VIEWS = [
  { path: '/investments/results', label: tr('investments.gainAndLoss'), query: { view: null } },
  { path: '/investments/results', label: tr('investments.sold'), query: { view: 'sold' } },
];
/** Accounts picked in Investments show on every screen of theirs. */
const PICKS = ['account', 'wrapper'];
export const INVESTMENTS: Pick<NavItem, 'path' | 'label' | 'icon' | 'views'>[] = [
  { path: '/investments', label: tr('shell.overview'), icon: 'overview' },
  { path: '/investments/assets', label: tr('shell.assets'), icon: 'assets', views: ASSET_VIEWS },
  { path: '/investments/operations', label: tr('shell.operations'), icon: 'operations' },
  { path: '/investments/results', label: tr('shell.results'), icon: 'chart', views: RESULT_VIEWS },
  { path: '/investments/income', label: tr('investments.income'), icon: 'income' },
  { path: '/investments/costs', label: tr('investments.costsWord'), icon: 'costs' },
  { path: '/investments/accounts', label: tr('shell.accountsAndLimits'), icon: 'limits' },
];

/** Accents of the pillars in `styles.css`. */
export type Pillar = 'saving' | 'investing' | 'debts';

export interface NavGroup {
  items: NavItem[];
  /** One of the three pillars: its accent and the feature that switches the whole group. Its icon is none of its entries'. */
  heading?: string;
  icon?: IconName;
  pillar?: Pillar;
  feature?: FeatureId;
}

/** Overview, the three pillars, then what serves all of them. */
export const NAV: NavGroup[] = [
  {
    items: [
      { path: '/dashboard', label: tr('shell.dashboard'), icon: 'dashboard' },
      { path: '/reports', label: tr('shell.reports'), icon: 'reports', feature: 'reports', keep: ['year'] },
    ],
  },
  {
    heading: tr('shell.saving'),
    icon: 'safe',
    pillar: 'saving',
    feature: 'saving',
    items: [
      {
        path: '/accounts',
        label: tr('common.accounts'),
        icon: 'bank',
        feature: 'saving',
        holds: ['/transactions'],
      },
      {
        path: '/budget',
        label: tr('common.budget'),
        icon: 'budget',
        feature: 'saving',
        method: 'budget',
        views: BUDGET_VIEWS,
        keep: ['month'],
      },
      {
        path: '/envelopes',
        label: tr('common.envelopes'),
        icon: 'envelope',
        feature: 'saving',
        method: 'envelopes',
      },
      { path: '/savings/50-30-20', label: '50/30/20', icon: 'split', feature: 'saving', method: '503020' },
      {
        path: '/transactions',
        label: tr('common.transactions'),
        icon: 'transactions',
        feature: 'saving',
        method: 'budget',
      },
      {
        path: '/bills',
        label: tr('bills.heading'),
        icon: 'payments',
        feature: 'saving',
        method: 'bills',
        views: BILL_VIEWS,
      },
      { path: '/savings/jars', label: tr('common.jars'), icon: 'jar', feature: 'saving', method: 'jars' },
      {
        path: '/savings',
        label: tr('common.settings'),
        title: tr('savings.settings'),
        also: tr('shell.alsoSavingSettings'),
        icon: 'gear',
        feature: 'saving',
      },
    ],
  },
  {
    heading: tr('shell.investing'),
    icon: 'results',
    pillar: 'investing',
    feature: 'investing',
    items: [
      ...INVESTMENTS.map((i) => ({
        ...i,
        feature: 'investing' as const,
        keep: PICKS,
      })),
      { path: '/tax', label: tr('shell.taxes'), icon: 'taxes', feature: 'tax' },
      {
        path: '/investments/settings',
        label: tr('common.settings'),
        title: tr('investments.settings'),
        also: tr('shell.alsoInvestingSettings'),
        icon: 'gear',
        feature: 'investing',
      },
    ],
  },
  {
    heading: tr('shell.debts'),
    icon: 'loans',
    pillar: 'debts',
    feature: 'loans',
    items: [
      {
        path: '/loans',
        label: tr('common.loans'),
        icon: 'home',
        feature: 'loans',
        views: LOAN_VIEWS,
        live: true,
      },
      { path: '/things', label: tr('shell.things'), icon: 'key', feature: 'loans' },
      { path: '/businesses', label: tr('shell.businesses'), icon: 'briefcase', feature: 'business' },
      {
        path: '/loans/settings',
        label: tr('common.settings'),
        title: tr('loans.settings'),
        also: tr('shell.alsoDebtSettings'),
        icon: 'gear',
        feature: 'loans',
      },
    ],
  },
  { items: [{ path: '/import', label: tr('shell.import'), icon: 'import' }] },
];

/** The person's own account; its entry is the first in the menu of the person. */
export const ACCOUNT: NavItem = {
  path: '/settings/account',
  label: tr('settings.yourAccount'),
  icon: 'person',
};

/** The crest of the person; the search knows it also by the name of the entry, "Badges". */
export const CREST: NavItem = {
  path: '/crest',
  label: tr('badges.myCrest'),
  icon: 'badge',
  also: tr('badges.title'),
  method: 'badges',
};

export const HOUSEHOLD: NavItem = { path: '/household', label: tr('shell.household'), icon: 'users' };
export const APP_SETTINGS: NavItem = { path: '/settings', label: tr('shell.appSettings'), icon: 'gear' };
/** The page of whoever runs the server; the search finds it also by its views. */
export const ADMIN: NavItem = {
  path: '/admin',
  label: tr('admin.heading'),
  icon: 'lock',
  also: tr('admin.also'),
  server: true,
  views: ADMIN_VIEWS,
};

/** Behind the person at the bottom of the menu: the account, the household, the crest, the settings of the app and the administration. */
export const PERSON: NavItem[] = [
  ACCOUNT,
  HOUSEHOLD,
  { ...CREST, label: tr('badges.title') },
  APP_SETTINGS,
  ADMIN,
];

/** Screens set up rarely: outside the menu, opened from another screen, and found by the search. */
export const ASIDE: NavItem[] = [
  { path: '/help', label: tr('settings.help'), icon: 'help' },
  { path: '/badges/invitation', label: tr('badges.inInvitations'), icon: 'share', adults: true },
  {
    path: '/settings/account',
    query: { open: 'agent' },
    label: tr('settings.agent'),
    also: tr('shell.alsoAgent'),
    icon: 'key',
  },
];

export const at = (url: string, path: string) => {
  const here = url.split(/[?#]/)[0] ?? '';
  return here === path || here.startsWith(`${path}/`);
};

/** The entry of the screen at `url`: the longest address that leads to it. */
export function currentOf(url: string, items: NavItem[]): string | null {
  return (
    items
      .map((i) => i.path)
      .filter((p) => at(url, p))
      .sort((a, b) => b.length - a.length)[0] ??
    items.find((i) => i.holds?.some((p) => at(url, p)))?.path ??
    null
  );
}

export const groupOf = (url: string) => NAV.find((g) => g.items.some((i) => at(url, i.path)));

/** The accent of the screen at `url`. */
export const pillarOf = (url: string) => groupOf(url)?.pillar ?? null;

/** The features the screen at `url` needs, the pillar first: `/businesses` needs debts and businesses. */
export function featuresOf(url: string): FeatureId[] {
  const group = groupOf(url);
  const own = group?.items.find((i) => at(url, i.path))?.feature;
  return [...new Set([group?.feature, own])].filter((f) => f !== undefined);
}
