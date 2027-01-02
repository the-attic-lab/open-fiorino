/**
 * The access every route and MCP tool is meant to have. `access-map.spec.ts` compares it with the app and fails on
 * a route or tool that is missing here; `e2e/access-map.spec.ts` sends each one without login, as a viewer and
 * with ids of another household. Described in `docs/access-tests.md`.
 */

/** How a caller proves who they are: nothing, the session cookie, or an MCP token (Bearer). */
export type Login = 'public' | 'session' | 'token';

/**
 * Which roles pass the route guard. `default`: everyone reads (GET), the administrator changes; `importers`: uploads,
 * downloads and settings of the person, also for the importer; `everyone`: a personal route every role may use;
 * `owner`: only the administrator, also to read; `adults`: not a child; `server`: only an account that runs the server,
 * whatever its role in the home, and never an MCP token.
 */
export type RoleRule = 'default' | 'importers' | 'everyone' | 'owner' | 'adults' | 'server';

/**
 * What the route reaches. `none`: no stored data; `self`: rows of the signed-in person;
 * `household`: rows of the household; `accounts`: accounts, by the level `Access` gives;
 * `app`: shared by the whole server (the catalogue of instruments).
 */
export type Data = 'none' | 'self' | 'household' | 'accounts' | 'app';

/** Tables whose ids appear in paths, queries, bodies and tool arguments. */
export type Table =
  | 'api_tokens'
  | 'bank_accounts'
  | 'bank_connection_accounts'
  | 'bank_connections'
  | 'bank_tx'
  | 'bills'
  | 'broker_accounts'
  | 'broker_ops'
  | 'businesses'
  | 'categories'
  | 'category_rules'
  | 'envelope_moves'
  | 'envelopes'
  | 'imports'
  | 'instruments'
  | 'invites'
  | 'jars'
  | 'leases'
  | 'loan_events'
  | 'loans'
  | 'passkeys'
  | 'pdf_passwords'
  | 'price_alerts'
  | 'provider_accounts'
  | 'reminders'
  | 'sessions'
  | 'things'
  | 'deposits'
  | 'users';

export interface RouteAccess {
  login: Login;
  roles: RoleRule;
  data: Data;
  /** Needs a proof a moment ago that it is the person: always, or only for some uses. */
  confirm?: 'always' | 'sometimes';
  /** Belongs to one way of signing in and is refused when the server has it switched off. */
  way?: 'password' | 'passkey' | 'oidc';
  /** Table of each id in the path; the e2e test puts ids of another household there. */
  ids?: Partial<Record<string, Table>>;
  /** A path value that is not a row id, e.g. a year or a feature name. */
  values?: Record<string, string>;
  /** A valid query and body, so a refusal comes from the access check and not from the schema. */
  query?: string;
  body?: unknown;
}

const at = (data: Data, more: Partial<RouteAccess> = {}): RouteAccess => ({
  login: 'session',
  roles: 'default',
  data,
  ...more,
});
const personal = (more: Partial<RouteAccess> = {}) => at('self', { roles: 'everyone', ...more });
const imports = (data: Data, more: Partial<RouteAccess> = {}) => at(data, { roles: 'importers', ...more });
const open = (): RouteAccess => ({ login: 'public', roles: 'default', data: 'none' });

const YEAR = { year: '2026' };
const MONTH = 'month=2026-12';
const LOAN = { name: 'Dom', amount: 1000, firstDue: '2024-01-15', months: 12, rate: 5, kind: 'equal' };
const FIRM = { name: 'JDG', accountId: null, tax: 'linear', zus: 'full', vat: 'monthly' };
const THING = { kind: 'car', name: 'Auto', boughtOn: '2024-01-15', price: 1000, owner: 'shared' };
const DEPOSIT = {
  bank: 'Bank',
  amount: 1000,
  rate: 5,
  startOn: '2024-01-15',
  months: 12,
  capitalization: 'end',
  owner: 'shared',
};
const DEPOSIT_END = { outcome: 'paid', closedOn: '2025-01-15', received: 1000 };
const LEASE = { name: 'Auto', lessor: 'Leasing', firstDue: '2025-06-15', months: 36, installment: 1000 };

export const ROUTES: Record<string, RouteAccess> = {
  'GET /api/health': open(),
  'GET /api/project': at('none'),
  'GET /api/auth/signup': open(),
  'POST /api/auth/register': { ...open(), way: 'password' },
  'GET /api/auth/invite/:token': { ...open(), values: { token: 'x' } },
  'POST /api/auth/join': { ...open(), way: 'password' },
  'GET /api/auth/access/:token': { ...open(), values: { token: 'x' } },
  'POST /api/auth/access': { ...open(), way: 'password' },
  'POST /api/auth/login': { ...open(), way: 'password' },
  'POST /api/auth/logout': open(),
  'GET /api/auth/me': at('self'),
  'PATCH /api/auth/me': personal(),
  'GET /api/auth/confirm': at('self'),
  'POST /api/auth/confirm': personal({ way: 'password' }),
  'POST /api/auth/password': personal({ confirm: 'always', way: 'password' }),
  'DELETE /api/auth/password': personal({ confirm: 'always', way: 'password' }),
  'GET /api/auth/passkeys': at('self', { way: 'passkey' }),
  'POST /api/auth/passkeys/options': personal({ confirm: 'always', way: 'passkey' }),
  'POST /api/auth/passkeys': personal({ confirm: 'always', way: 'passkey' }),
  'PATCH /api/auth/passkeys/:id': personal({ way: 'passkey', ids: { id: 'passkeys' }, body: { name: 'x' } }),
  'DELETE /api/auth/passkeys/:id': personal({ confirm: 'always', way: 'passkey', ids: { id: 'passkeys' } }),
  'POST /api/auth/passkeys/new/options': { ...open(), way: 'passkey' },
  'POST /api/auth/passkeys/new': { ...open(), way: 'passkey' },
  'POST /api/auth/passkeys/sign-in/options': { ...open(), way: 'passkey' },
  'POST /api/auth/passkeys/sign-in': { ...open(), way: 'passkey' },
  'POST /api/auth/passkeys/confirm/options': personal({ way: 'passkey' }),
  'POST /api/auth/passkeys/confirm': personal({ way: 'passkey' }),
  'GET /api/auth/oidc': at('self', { way: 'oidc' }),
  'DELETE /api/auth/oidc/:id': personal({ confirm: 'always', way: 'oidc', ids: { id: 'provider_accounts' } }),
  'POST /api/auth/oidc/sign-in': { ...open(), way: 'oidc' },
  'POST /api/auth/oidc/connect': personal({ confirm: 'always', way: 'oidc' }),
  'POST /api/auth/oidc/confirm': personal({ way: 'oidc' }),
  'GET /api/auth/oidc/return': { ...open(), way: 'oidc' },
  'POST /api/auth/oidc/new/options': { ...open(), way: 'oidc' },
  'GET /api/auth/oidc/new': { ...open(), way: 'oidc' },
  'POST /api/auth/oidc/new': { ...open(), way: 'oidc' },
  'POST /api/auth/oidc/code': { ...open(), way: 'oidc' },
  'POST /api/auth/delete': personal({ confirm: 'always' }),
  'POST /api/auth/email': personal({ confirm: 'always' }),
  'POST /api/auth/two-factor/setup': personal({ confirm: 'always' }),
  'POST /api/auth/two-factor/enable': personal(),
  'POST /api/auth/two-factor/disable': personal({ confirm: 'always' }),
  'GET /api/auth/sessions': at('self'),
  'DELETE /api/auth/sessions/:id': personal({ ids: { id: 'sessions' } }),
  'POST /api/auth/sessions/logout-all': personal(),
  'GET /api/auth/tokens': at('self'),
  'POST /api/auth/tokens': personal({ confirm: 'always' }),
  'DELETE /api/auth/tokens/:id': personal({ ids: { id: 'api_tokens' } }),

  'GET /api/admin': at('app', { roles: 'server' }),
  'GET /api/admin/system': at('app', { roles: 'server' }),
  'GET /api/admin/leaving': at('self', { roles: 'server' }),

  'GET /api/imports': at('accounts'),
  'GET /api/imports/sources': at('none'),
  'POST /api/imports/recognise': imports('none'),
  'POST /api/imports/broker': imports('accounts'),
  'DELETE /api/imports/:id': imports('accounts', { ids: { id: 'imports' } }),

  'GET /api/investments/mix': at('accounts'),
  'GET /api/investments/mix/card': at('accounts'),
  'PUT /api/investments/plan': at('household'),
  'DELETE /api/investments/plan': at('household'),
  'GET /api/investments/goal': at('accounts'),
  'PUT /api/investments/goal': at('household', { body: { amount: 1000, month: '2099-01', monthly: null } }),
  'DELETE /api/investments/goal': at('household'),
  'PUT /api/investments/benchmark': at('household'),
  'GET /api/investments/instruments/:id/prices': at('household', { values: { id: '1' } }),
  'PUT /api/investments/instruments/:id/prices': at('household', {
    values: { id: '1' },
    body: { date: '2026-12-01', price: 10 },
  }),
  'DELETE /api/investments/instruments/:id/prices/:date': at('household', {
    values: { id: '1', date: '2026-12-01' },
  }),
  'PUT /api/investments/instruments/:id/note': at('household', { values: { id: '1' } }),
  'GET /api/investments/instruments/:id/alerts': at('self', { values: { id: '1' } }),
  'POST /api/investments/instruments/:id/alerts': personal({
    values: { id: '1' },
    body: { direction: 'above', price: 1 },
  }),
  'DELETE /api/investments/alerts/:id': personal({ ids: { id: 'price_alerts' } }),
  'GET /api/investments/dividends': at('accounts'),
  'POST /api/investments/dividends/skip': at('accounts', {
    body: { accountId: 1, instrumentId: 1, date: '2026-06-10' },
  }),
  'GET /api/investments/income': at('accounts'),
  'GET /api/investments/income/year': at('accounts'),
  'GET /api/investments/costs': at('accounts'),
  'GET /api/investments/portfolio': at('accounts'),
  'GET /api/investments/sales': at('accounts'),
  'GET /api/investments/series': at('accounts'),
  'GET /api/investments/series/card': at('accounts'),
  'GET /api/investments/series/year-card': at('accounts', { query: 'year=2026' }),
  'GET /api/investments/operations': at('accounts'),
  'GET /api/investments/operations/:id': at('accounts', { ids: { id: 'broker_ops' } }),
  'GET /api/investments/operations/:id/card': at('accounts', { ids: { id: 'broker_ops' } }),
  'GET /api/investments/instruments/:id': at('accounts', { values: { id: '1' } }),
  'POST /api/investments/operations': at('accounts'),
  'DELETE /api/investments/operations/:id': at('accounts', { ids: { id: 'broker_ops' } }),
  'GET /api/investments/brokers': at('none'),
  'GET /api/investments/search': at('app'),
  'POST /api/investments/accounts': at('accounts'),
  'GET /api/investments/accounts/:id/removal': at('accounts', { ids: { id: 'broker_accounts' } }),
  'DELETE /api/investments/accounts/:id': at('accounts', { ids: { id: 'broker_accounts' } }),
  'POST /api/investments/accounts/:id/restore': at('accounts', { ids: { id: 'broker_accounts' } }),
  'PATCH /api/investments/accounts/:id': at('accounts', {
    ids: { id: 'broker_accounts' },
    body: { name: 'Konto' },
  }),
  'PATCH /api/investments/instruments/:id': at('household', { values: { id: '1' } }),

  'POST /api/mcp': { login: 'token', roles: 'everyone', data: 'accounts' },
  'GET /api/mcp': { login: 'token', roles: 'everyone', data: 'none' },
  'DELETE /api/mcp': { login: 'token', roles: 'everyone', data: 'none' },
  'POST /mcp': { login: 'token', roles: 'everyone', data: 'accounts' },
  'GET /mcp': { login: 'token', roles: 'everyone', data: 'none' },
  'DELETE /mcp': { login: 'token', roles: 'everyone', data: 'none' },

  'GET /api/bank/transactions': at('accounts'),
  'GET /api/bank/transactions/totals': at('accounts'),
  'GET /api/bank/months': at('accounts'),
  'GET /api/bank/transactions/proposals': at('accounts'),
  'POST /api/bank/transactions/bulk': at('accounts'),
  'POST /api/bank/transactions/assign': at('accounts'),
  'GET /api/bank/tags': at('accounts'),
  'POST /api/bank/transactions': at('accounts'),
  'PATCH /api/bank/transactions/:id': at('accounts', { ids: { id: 'bank_tx' }, body: { categoryId: null } }),
  'DELETE /api/bank/transactions/:id': at('accounts', { ids: { id: 'bank_tx' } }),
  'GET /api/bank/accounts': at('accounts'),
  'POST /api/bank/accounts': at('accounts'),
  'GET /api/bank/accounts/:id': at('accounts', { ids: { id: 'bank_accounts' } }),
  'GET /api/bank/accounts/:id/removal': at('accounts', { ids: { id: 'bank_accounts' } }),
  'DELETE /api/bank/accounts/:id': at('accounts', { ids: { id: 'bank_accounts' } }),
  'POST /api/bank/accounts/:id/restore': at('accounts', { ids: { id: 'bank_accounts' } }),
  'PATCH /api/bank/accounts/:id': at('accounts', { ids: { id: 'bank_accounts' }, body: { name: 'Konto' } }),
  'GET /api/bank/categories': at('household'),
  'POST /api/bank/categories': at('household'),
  'GET /api/bank/rules': at('household'),
  'DELETE /api/bank/rules/:id': at('household', { ids: { id: 'category_rules' } }),
  'POST /api/bank/preview': imports('accounts'),
  'POST /api/bank/import': imports('accounts'),
  'PUT /api/bank/transactions/:id/privacy': imports('accounts', {
    ids: { id: 'bank_tx' },
    body: { hiddenFrom: [], until: null },
  }),
  'GET /api/bank/hidden': at('self'),
  'GET /api/bank/personal': at('self', { query: MONTH }),
  'GET /api/bank/hide-rule': at('self'),
  'PUT /api/bank/hide-rule': imports('self'),

  'GET /api/envelopes': at('household', { query: MONTH }),
  'GET /api/envelopes/start': at('household', { query: MONTH }),
  'POST /api/envelopes/start': at('household'),
  'POST /api/envelopes': at('household'),
  'PUT /api/envelopes/amounts': at('household'),
  'POST /api/envelopes/moves': at('household'),
  'DELETE /api/envelopes/moves/:id': at('household', { ids: { id: 'envelope_moves' } }),
  'GET /api/envelopes/join': at('household'),
  'POST /api/envelopes/join': at('household', { body: { items: ['start:food'] } }),
  'POST /api/envelopes/join/undo': at('household'),
  'POST /api/envelopes/join/decline': at('household'),
  'PATCH /api/envelopes/categories/:id': at('household', {
    ids: { id: 'categories' },
    body: { name: 'Nowa nazwa' },
  }),
  'GET /api/envelopes/loose': at('accounts', { query: MONTH }),
  'POST /api/envelopes/loose': at('accounts'),
  'POST /api/envelopes/shops/forget': at('accounts', { body: { key: 'sklep' } }),
  'GET /api/envelopes/shops': at('accounts'),
  'GET /api/envelopes/kinds': at('household'),
  'POST /api/envelopes/kinds': at('household', { body: { kind: 'clothes', to: null } }),
  'POST /api/envelopes/kinds/earlier': at('accounts', { body: { kind: 'clothes' } }),
  'POST /api/envelopes/kinds/earlier/undo': at('accounts', {
    body: { kind: 'clothes', items: [{ id: 1, categoryId: null, by: null }] },
  }),
  'GET /api/envelopes/:id/shops': at('accounts', { ids: { id: 'envelopes' } }),
  'POST /api/envelopes/:id/shops': at('household', { ids: { id: 'envelopes' }, body: { word: 'sklep' } }),
  'PATCH /api/envelopes/:id': at('household', { ids: { id: 'envelopes' }, body: { name: 'Koperta' } }),
  'DELETE /api/envelopes/:id': at('household', { ids: { id: 'envelopes' } }),

  'GET /api/loans': at('accounts'),
  'POST /api/loans': at('accounts'),
  'GET /api/loans/preview': at('none', {
    query: 'amount=1000&firstDue=2024-01-15&months=12&rate=5&kind=equal&name=x',
  }),
  'POST /api/loans/history': imports('none'),
  'GET /api/loans/:id/preview': at('accounts', {
    ids: { id: 'loans' },
    query: 'amount=1000&firstDue=2024-01-15&months=12&rate=5&kind=equal&name=x',
  }),
  'GET /api/loans/:id': at('accounts', { ids: { id: 'loans' } }),
  'PUT /api/loans/:id': at('accounts', { ids: { id: 'loans' }, body: LOAN }),
  'DELETE /api/loans/:id': at('accounts', { ids: { id: 'loans' } }),
  'GET /api/loans/:id/removal': at('accounts', { ids: { id: 'loans' } }),
  'POST /api/loans/:id/restore': at('accounts', { ids: { id: 'loans' } }),
  'PUT /api/loans/:id/history': imports('accounts', { ids: { id: 'loans' }, body: { installments: [] } }),
  'POST /api/loans/:id/events': at('accounts', {
    ids: { id: 'loans' },
    body: { type: 'rate', date: '2024-06-01', rate: 6 },
  }),
  'DELETE /api/loans/:id/events/:eventId': at('accounts', { ids: { id: 'loans', eventId: 'loan_events' } }),
  'GET /api/loans/:id/simulate': at('accounts', { ids: { id: 'loans' }, query: 'amount=100' }),
  'GET /api/loans/:id/annex': at('accounts', { ids: { id: 'loans' }, query: 'cost=100&rate=5&months=60' }),
  'GET /api/loans/saving-rates': at('accounts'),
  'GET /api/loans/payoff': at('accounts'),
  'GET /api/loans/choices': at('accounts'),
  'GET /api/loans/payment/:txId': at('accounts', { ids: { txId: 'bank_tx' } }),
  'POST /api/loans/:id/payments': at('accounts', { ids: { id: 'loans' }, body: { txId: 1 } }),
  'DELETE /api/loans/:id/payments/:txId': at('accounts', { ids: { id: 'loans', txId: 'bank_tx' } }),

  'GET /api/things': at('accounts'),
  'POST /api/things': at('accounts'),
  'GET /api/things/nearby-sales': at('none'),
  'POST /api/things/nearby-sales': at('none', { body: { lat: 52.23, lon: 21.01, area: 50, consent: true } }),
  'GET /api/things/:id': at('accounts', { ids: { id: 'things' } }),
  'PUT /api/things/:id': at('accounts', { ids: { id: 'things' }, body: THING }),
  'DELETE /api/things/:id': at('accounts', { ids: { id: 'things' } }),

  'GET /api/deposits': at('accounts'),
  'POST /api/deposits': at('accounts'),
  'GET /api/deposits/outlook': at('none', {
    query: 'amount=1000&rate=5&startOn=2024-01-15&months=12&capitalization=end',
  }),
  'GET /api/deposits/transfers': at('accounts', { query: 'amount=1000&date=2024-01-15&way=out' }),
  'GET /api/deposits/:id': at('accounts', { ids: { id: 'deposits' } }),
  'PUT /api/deposits/:id': at('accounts', { ids: { id: 'deposits' }, body: DEPOSIT }),
  'DELETE /api/deposits/:id': at('accounts', { ids: { id: 'deposits' } }),
  'POST /api/deposits/:id/end': at('accounts', { ids: { id: 'deposits' }, body: DEPOSIT_END }),
  'DELETE /api/deposits/:id/end': at('accounts', { ids: { id: 'deposits' } }),

  'GET /api/reports/:year': at('accounts', { values: YEAR }),
  'GET /api/reports/:year/wealth-card': at('accounts', { values: YEAR }),
  'GET /api/reports/:year/csv': imports('accounts', { values: YEAR, query: 'tab=rok' }),

  'GET /api/savings': at('household'),
  'PUT /api/savings': at('household'),
  'GET /api/savings/split': at('household', { query: MONTH }),
  'PUT /api/savings/categories/:id': at('household', { ids: { id: 'categories' }, body: { kind: 'need' } }),
  'POST /api/savings/pay-first': at('household'),
  'POST /api/savings/week52': at('household'),
  'GET /api/savings/jars': at('household'),
  'POST /api/savings/jars': at('household'),
  'PATCH /api/savings/jars/:id': at('household', { ids: { id: 'jars' }, body: { name: 'Słoik' } }),
  'DELETE /api/savings/jars/:id': at('household', { ids: { id: 'jars' } }),
  'GET /api/savings/jars/:id/card': at('household', { ids: { id: 'jars' } }),
  'POST /api/savings/jars/:id/deposits': at('household', {
    ids: { id: 'jars' },
    body: { amount: 10, date: '2026-12-01' },
  }),

  'GET /api/account/export': imports('self'),
  'GET /api/dashboard': at('accounts'),
  'GET /api/dashboard/lower': at('accounts'),

  'GET /api/tax/years': at('self'),
  'GET /api/tax/pit38/:year': at('self', { values: YEAR }),
  'GET /api/tax/pit38/:year/csv': imports('self', { values: YEAR }),
  'PUT /api/tax/pit38/:year/pit8c': imports('self', { values: YEAR }),
  'PUT /api/tax/losses/:year': imports('self', { values: { year: '2024' } }),
  'DELETE /api/tax/losses/:year': imports('self', { values: { year: '2024' } }),
  'GET /api/tax/relief/:year': at('accounts', { values: YEAR }),
  'PUT /api/tax/relief/:year/settings': imports('household', { values: YEAR }),
  'PUT /api/tax/relief/:year/accounts/:id': at('accounts', {
    values: YEAR,
    ids: { id: 'broker_accounts' },
    body: { amount: 1 },
  }),

  'GET /api/bills': at('household'),
  'GET /api/budget': at('accounts'),
  'POST /api/bills': at('household'),
  'PATCH /api/bills/:id': at('household', { ids: { id: 'bills' }, body: { amount: 10 } }),
  'PUT /api/bills/:id/actual': at('household', {
    ids: { id: 'bills' },
    body: { month: '2026-12', amount: 10 },
  }),
  'DELETE /api/bills/:id': at('household', { ids: { id: 'bills' } }),

  'GET /api/bank-sync': at('self'),
  'PUT /api/bank-sync/key': imports('self'),
  'DELETE /api/bank-sync/key': imports('self'),
  'GET /api/bank-sync/banks': imports('self'),
  'POST /api/bank-sync/start': imports('self'),
  'POST /api/bank-sync/finish': imports('self'),
  'PUT /api/bank-sync/connections/:id/accounts': imports('accounts', {
    ids: { id: 'bank_connections' },
    body: { accounts: [{ id: 1, to: 'skip' }] },
  }),
  'POST /api/bank-sync/connections/:id/fetch': imports('accounts', { ids: { id: 'bank_connections' } }),
  'PATCH /api/bank-sync/connections/:id': imports('self', {
    ids: { id: 'bank_connections' },
    body: { automatic: false },
  }),
  'DELETE /api/bank-sync/connections/:id': imports('self', { ids: { id: 'bank_connections' } }),
  'GET /api/mail': at('self'),
  'POST /api/mail/test': imports('self'),
  'PUT /api/mail/mailbox': imports('self'),
  'DELETE /api/mail/mailbox': imports('self'),
  'POST /api/mail/check': imports('self'),
  'GET /api/mail/messages': at('self'),
  'GET /api/mail/passwords': at('self'),
  'POST /api/mail/passwords': imports('self'),
  'PATCH /api/mail/passwords/:id': imports('self', { ids: { id: 'pdf_passwords' }, body: { label: 'Bank' } }),
  'DELETE /api/mail/passwords/:id': imports('self', { ids: { id: 'pdf_passwords' } }),

  'GET /api/businesses': at('accounts'),
  'POST /api/businesses': at('accounts'),
  'GET /api/businesses/leases': at('accounts'),
  'GET /api/businesses/:id': at('accounts', { ids: { id: 'businesses' } }),
  'PUT /api/businesses/:id': at('accounts', { ids: { id: 'businesses' }, body: FIRM }),
  'DELETE /api/businesses/:id': at('accounts', { ids: { id: 'businesses' } }),
  'POST /api/businesses/:id/leases': at('accounts', { ids: { id: 'businesses' }, body: LEASE }),
  'DELETE /api/businesses/:id/leases/:leaseId': at('accounts', {
    ids: { id: 'businesses', leaseId: 'leases' },
  }),

  'GET /api/layout': at('self'),
  'PATCH /api/layout/features': personal(),
  'POST /api/layout/features/:id/later': personal({ values: { id: 'saving' } }),
  'PUT /api/layout/dashboard': personal(),
  'DELETE /api/layout/dashboard': personal(),

  'GET /api/household': at('household'),
  'POST /api/household/invites': at('household'),
  'DELETE /api/household/invites/:id': at('household', { ids: { id: 'invites' } }),
  'GET /api/household/moving/:token': at('self', { roles: 'adults', values: { token: 'x' } }),
  'POST /api/household/moving/:token': at('self', {
    confirm: 'always',
    roles: 'adults',
    values: { token: 'x' },
  }),
  'DELETE /api/household/moving/:token': at('self', { roles: 'adults', values: { token: 'x' } }),
  'PATCH /api/household/members/:id': at('household', {
    confirm: 'sometimes',
    ids: { id: 'users' },
    body: { role: 'viewer' },
  }),
  'POST /api/household/members/:id/revoke': at('household', { ids: { id: 'users' } }),
  'POST /api/household/members/:id/restore': at('household', { ids: { id: 'users' } }),
  'GET /api/household/members/:id/preview': at('household', { roles: 'owner', ids: { id: 'users' } }),
  'GET /api/household/visibility': at('household', { roles: 'adults' }),
  'PUT /api/household/visibility': imports('household'),
  'PUT /api/household/default': personal(),
  'PUT /api/household/whose': personal(),

  'GET /api/search': at('accounts', { query: 'q=ab' }),

  'GET /api/reminders': at('self'),
  'POST /api/reminders': personal(),
  'DELETE /api/reminders/:id': personal({ ids: { id: 'reminders' } }),
  'POST /api/reminders/reopen': personal(),
  'POST /api/reminders/close': personal(),
  'PUT /api/reminders/kinds': personal(),

  // Own badges and those of the home; what others earned for themselves never comes out.
  'GET /api/badges': at('household'),
  'GET /api/badges/news': at('household'),
  'GET /api/badges/signs': at('household'),
  'POST /api/badges/hide': personal({ body: { sign: 'patience' } }),
  'POST /api/badges/show': personal({ body: {} }),
  'GET /api/badges/prefs': at('self'),
  'PATCH /api/badges/prefs': personal(),
  'POST /api/badges/seen': personal(),
  // What the person shows in their invitations to a home.
  'GET /api/profile': at('self', { roles: 'adults' }),
  'PATCH /api/profile': at('self', { roles: 'adults' }),
  // Without a login only what the person who invites chose to show, behind a long random link.
  'GET /api/public/home-invites/:token': { ...open(), values: { token: 'x' } },
};

export interface ToolAccess {
  /** Changes data: only for a write token of a role that may write. */
  writes: boolean;
  data: Data;
  ids?: Partial<Record<string, Table>>;
  /** Valid arguments, so a refusal comes from the access check. */
  args?: Record<string, unknown>;
}

const reads = (data: Data, more: Partial<ToolAccess> = {}): ToolAccess => ({ writes: false, data, ...more });
const writes = (data: Data, more: Partial<ToolAccess> = {}): ToolAccess => ({ writes: true, data, ...more });

export const TOOLS: Record<string, ToolAccess> = {
  list_accounts: reads('accounts'),
  get_portfolio: reads('accounts', { ids: { accountId: 'broker_accounts' } }),
  list_transactions: reads('accounts'),
  list_bank_accounts: reads('accounts'),
  search_bank_transactions: reads('accounts'),
  sum_by_month: reads('accounts'),
  get_envelopes: reads('household'),
  list_loans: reads('accounts'),
  list_things: reads('accounts'),
  list_deposits: reads('accounts'),
  get_loan: reads('accounts', { ids: { loanId: 'loans' } }),
  simulate_overpayment: reads('accounts', { ids: { loanId: 'loans' }, args: { amount: 100 } }),
  check_annex: reads('accounts', { ids: { loanId: 'loans' }, args: { cost: 100, rate: 5, months: 60 } }),
  get_yearly_report: reads('accounts'),
  list_categories: reads('household'),
  find_instrument: reads('app'),
  create_account: writes('accounts'),
  add_transactions: writes('accounts', {
    ids: { accountId: 'broker_accounts' },
    args: { transactions: [{ type: 'deposit', date: '2024-01-02', amount: 10 }] },
  }),
  delete_transaction: writes('accounts', { ids: { id: 'broker_ops' } }),
  add_cash_transaction: writes('accounts', {
    ids: { accountId: 'bank_accounts', categoryId: 'categories' },
    args: { date: '2024-01-02', amount: -10, description: 'Sklep' },
  }),
  set_transaction_category: writes('accounts', { ids: { id: 'bank_tx', categoryId: 'categories' } }),
  move_envelope_money: writes('household'),
  add_loan_overpayment: writes('accounts', {
    ids: { loanId: 'loans' },
    args: { date: '2024-06-01', amount: 100, effect: 'lower' },
  }),
  add_loan_rate_change: writes('accounts', {
    ids: { loanId: 'loans' },
    args: { date: '2024-06-01', rate: 6 },
  }),
};

/** Gives an id of the caller's own row in a table. */
export type OwnId = (table: Table) => number;

export interface SentIds {
  /** The test of its own that sends foreign ids, for a route that needs more than a request. */
  testedIn?: string;
  /** The table of every id in the query or body, by its place in it: `items[].categoryId`. */
  fields: Record<string, Table>;
  /**
   * A request that works with the caller's own ids; the e2e test then changes one id at a time to a foreign one.
   * Zero stands for another own row: a second person of the home or a second envelope.
   */
  body?: (own: OwnId) => unknown;
  /** The body goes as a form with a file of a bank or a broker. */
  file?: 'bank' | 'broker';
}

const VIEW = { account: 'broker_accounts', instrument: 'instruments' } as const;
const MONEY = { account: 'broker_accounts' } as const;
const TERMS = { payer: 'users', accountId: 'bank_accounts' } as const;
const loan = (own: OwnId) => ({
  ...LOAN,
  payer: own('users'),
  accountId: own('bank_accounts'),
});
/** A name not taken yet, so a refusal comes from the id and not from the name. */
const fresh = () => `Próba ${Math.random().toString(36).slice(2)}`;
const inMonth = { month: '2026-12' };

/**
 * Ids that travel outside the path. `access-map.spec.ts` finds them in the schemas (a whole number above zero without
 * an upper limit) and fails when one is missing here.
 */
export const SENT_IDS: Record<string, SentIds> = {
  'POST /api/auth/access': { fields: { 'remove[]': 'passkeys' }, testedIn: 'e2e/first-passkey.spec.ts' },
  'POST /api/auth/passkeys/new/options': {
    fields: { 'door.remove[]': 'passkeys' },
    testedIn: 'e2e/first-passkey.spec.ts',
  },
  'POST /api/auth/oidc/new/options': {
    fields: { 'door.remove[]': 'passkeys' },
    testedIn: 'e2e/first-provider.spec.ts',
  },
  'POST /api/auth/passkeys/new': {
    fields: { 'door.remove[]': 'passkeys' },
    testedIn: 'e2e/first-passkey.spec.ts',
  },
  'POST /api/auth/delete': {
    fields: { successor: 'users' },
    body: () => ({ successor: 0 }),
  },
  'POST /api/imports/broker': {
    fields: { accountId: 'broker_accounts' },
    file: 'broker',
    body: (own) => ({ accountId: own('broker_accounts') }),
  },
  'GET /api/investments/mix': { fields: VIEW },
  'GET /api/investments/dividends': { fields: VIEW },
  'POST /api/investments/dividends/skip': {
    fields: { accountId: 'broker_accounts', instrumentId: 'instruments' },
    body: (own) => ({
      accountId: own('broker_accounts'),
      instrumentId: own('instruments'),
      date: '2026-06-10',
    }),
  },
  'GET /api/investments/income': { fields: MONEY },
  'GET /api/investments/income/year': { fields: MONEY },
  'GET /api/investments/costs': { fields: MONEY },
  'GET /api/investments/sales': { fields: VIEW },
  'GET /api/investments/portfolio': { fields: VIEW },
  'GET /api/investments/series': { fields: VIEW },
  'GET /api/investments/operations': { fields: VIEW },
  'GET /api/investments/instruments/:id': { fields: VIEW },
  'POST /api/investments/operations': {
    fields: { accountId: 'broker_accounts' },
    body: (own) => ({
      accountId: own('broker_accounts'),
      items: [{ type: 'deposit', date: '2024-01-04', amount: 1 }],
    }),
  },
  'GET /api/bank/transactions': { fields: { account: 'bank_accounts', category: 'categories' } },
  'GET /api/bank/transactions/totals': { fields: { account: 'bank_accounts', category: 'categories' } },
  'POST /api/bank/transactions/bulk': {
    fields: { 'ids[]': 'bank_tx', categoryId: 'categories', 'transfer.accountId': 'bank_accounts' },
    body: (own) => ({ ids: [own('bank_tx')], categoryId: own('categories') }),
  },
  'POST /api/bank/transactions/assign': {
    fields: { 'items[].id': 'bank_tx', 'items[].categoryId': 'categories' },
    body: (own) => ({ items: [{ id: own('bank_tx'), categoryId: own('categories') }] }),
  },
  'POST /api/bank/transactions': {
    fields: { accountId: 'bank_accounts', categoryId: 'categories' },
    body: (own) => ({
      accountId: own('bank_accounts'),
      categoryId: own('categories'),
      date: '2024-02-02',
      amount: -1,
      description: 'Próba',
    }),
  },
  'PATCH /api/bank/transactions/:id': {
    fields: {
      categoryId: 'categories',
      'split[].categoryId': 'categories',
      'transfer.accountId': 'bank_accounts',
    },
    body: (own) => ({ categoryId: own('categories') }),
  },
  'POST /api/bank/preview': {
    fields: { accountId: 'bank_accounts' },
    file: 'bank',
    body: (own) => ({ accountId: own('bank_accounts') }),
  },
  'POST /api/bank/import': {
    fields: { accountId: 'bank_accounts' },
    file: 'bank',
    body: (own) => ({ accountId: own('bank_accounts') }),
  },
  'PUT /api/bank-sync/connections/:id/accounts': {
    fields: { 'accounts[].id': 'bank_connection_accounts', 'accounts[].to': 'bank_accounts' },
    body: (own) => ({
      accounts: [{ id: own('bank_connection_accounts'), to: own('bank_accounts') }],
    }),
  },
  'PUT /api/bank/transactions/:id/privacy': {
    fields: { 'hiddenFrom[]': 'users' },
    body: () => ({ hiddenFrom: [0], until: null }),
  },
  'PUT /api/bank/hide-rule': {
    fields: { categoryId: 'categories', 'hiddenFrom[]': 'users' },
    body: (own) => ({ on: true, categoryId: own('categories'), hiddenFrom: [0] }),
  },
  'POST /api/envelopes': {
    fields: { userId: 'users' },
    body: (own) => ({ ...inMonth, name: fresh(), amount: 1, userId: own('users') }),
  },
  'POST /api/envelopes/kinds': {
    fields: { to: 'envelopes' },
    body: (own) => ({ kind: 'clothes', to: own('envelopes') }),
  },
  'POST /api/envelopes/kinds/earlier/undo': {
    fields: { 'items[].id': 'bank_tx', 'items[].categoryId': 'categories' },
    body: (own) => ({
      kind: 'clothes',
      items: [{ id: own('bank_tx'), categoryId: own('categories'), by: 'company' }],
    }),
  },
  'POST /api/envelopes/start': {
    fields: { 'jars[].id': 'jars' },
    body: (own) => ({ month: '2027-03', items: [], jars: [{ id: own('jars'), amount: 1 }] }),
  },
  'PUT /api/envelopes/amounts': {
    fields: { 'envelopes[].id': 'envelopes', 'jars[].id': 'jars' },
    body: (own) => ({
      ...inMonth,
      following: true,
      envelopes: [{ id: own('envelopes'), amount: 5 }],
      jars: [{ id: own('jars'), amount: 5 }],
    }),
  },
  'POST /api/envelopes/moves': {
    fields: {
      'from.envelope': 'envelopes',
      'from.jar': 'jars',
      'to.envelope': 'envelopes',
      'to.jar': 'jars',
    },
    body: (own) => ({
      ...inMonth,
      from: { envelope: own('envelopes') },
      to: { jar: own('jars') },
      amount: 1,
    }),
  },
  'POST /api/envelopes/loose': {
    fields: { envelopeId: 'envelopes' },
    body: (own) => ({ ...inMonth, key: 'sklep', envelopeId: own('envelopes') }),
  },
  'PATCH /api/envelopes/:id': {
    fields: { userId: 'users' },
    body: (own) => ({ userId: own('users') }),
  },
  'POST /api/loans': { fields: TERMS, body: loan },
  'GET /api/loans/preview': { fields: TERMS },
  'GET /api/loans/:id/preview': { fields: TERMS },
  'PUT /api/loans/:id': { fields: TERMS, body: loan },
  'POST /api/loans/:id/payments': {
    fields: { txId: 'bank_tx' },
    body: (own) => ({ txId: own('bank_tx') }),
  },
  'POST /api/savings/jars': {
    fields: { userId: 'users' },
    body: (own) => ({ name: fresh(), target: 10, monthly: 1, due: '2030-12', userId: own('users') }),
  },
  'PATCH /api/savings/jars/:id': { fields: { userId: 'users' }, body: (own) => ({ userId: own('users') }) },
  'POST /api/bills': {
    fields: { accountId: 'bank_accounts', categoryId: 'categories', 'txIds[]': 'bank_tx' },
    body: (own) => ({
      name: fresh(),
      amount: 1,
      cycle: 'monthly',
      anchor: '2027-01-10',
      accountId: own('bank_accounts'),
      categoryId: own('categories'),
      txIds: [own('bank_tx')],
    }),
  },
  'POST /api/things': {
    fields: { owner: 'users', loanId: 'loans' },
    body: (own) => ({ ...THING, owner: own('users'), loanId: own('loans') }),
  },
  'PUT /api/things/:id': {
    fields: { owner: 'users', loanId: 'loans' },
    body: (own) => ({ ...THING, owner: own('users'), loanId: own('loans') }),
  },
  'POST /api/deposits': {
    fields: { owner: 'users', startTxId: 'bank_tx' },
    body: (own) => ({ ...DEPOSIT, owner: own('users'), startTxId: own('bank_tx') }),
  },
  'PUT /api/deposits/:id': {
    fields: { owner: 'users', startTxId: 'bank_tx' },
    body: (own) => ({ ...DEPOSIT, owner: own('users'), startTxId: null }),
  },
  'POST /api/deposits/:id/end': {
    fields: { endTxId: 'bank_tx' },
    body: () => ({ ...DEPOSIT_END, endTxId: null }),
  },
  'POST /api/businesses': {
    fields: { accountId: 'bank_accounts' },
    body: (own) => ({ ...FIRM, accountId: own('bank_accounts') }),
  },
  'PUT /api/businesses/:id': {
    fields: { accountId: 'bank_accounts' },
    body: () => ({ ...FIRM, accountId: null }),
  },
  'PUT /api/household/visibility': {
    fields: { id: 'bank_accounts', userId: 'users' },
    body: (own) => ({ kind: 'bank', id: own('bank_accounts'), userId: 0, level: 'balance' }),
  },
  'PUT /api/household/whose': { fields: { whose: 'users' }, body: (own) => ({ whose: own('users') }) },
};

/**
 * Tables that belong to no home, with their columns: everyone on the server shares them, so nothing said by a person
 * may go there. A new table or column fails `e2e/strangers.spec.ts` until it is written here.
 */
export const SHARED: Record<string, string[]> = {
  fx_rates: ['currency', 'date', 'rate'],
  instruments: [
    'id',
    'symbol',
    'name',
    'currency',
    'source_symbol',
    'symbol_of',
    'price_source',
    'events_at',
    'price_status',
    'prices_from',
    'synced_at',
    'kind',
    'isin',
    'percent',
  ],
  server_facts: ['name', 'value'],
  isin_symbols: ['isin', 'symbol', 'checked_at'],
  bond_rates: ['period', 'rate', 'read_at', 'series'],
  shared_rates: ['kind', 'since', 'rate'],
  migrations: ['name', 'applied_at'],
  price_index: ['month', 'value'],
  house_prices: ['quarter', 'value'],
  prices: ['instrument_id', 'date', 'close'],
  splits: ['instrument_id', 'date', 'ratio'],
  dividends: ['instrument_id', 'date', 'amount'],
};
