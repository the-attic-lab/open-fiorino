import { type APIRequestContext, type Browser, expect, test } from '@playwright/test';
import {
  ROUTES,
  type RouteAccess,
  SENT_IDS,
  SHARED,
  type Table,
  TOOLS,
} from '../apps/api/src/testing/access-map';
import { ADMIN, apiToken, joinHousehold, mbankFile, mcp, signUp, sql, xtbFile } from './helpers';
import { call, type Ids, seedHome } from './home';

/** Two homes on one server that know nothing of each other: nothing of one is in any answer to the other. */

const MARK = 'ZNAK';
/** Only Ola's home has it. */
const AMOUNT = 43210.98;
const SECRET = /znak|znk\.wa|43\D?210[.,]98/i;

const path = (route: string, access: RouteAccess, ids: Ids) =>
  route
    .split(' ')[1]
    .replace(/:(\w+)/g, (_, p: string) => String(access.ids?.[p] ? ids[access.ids[p]] : access.values?.[p]));

/** Ola's home, full of marks: also a changed price source and a share nobody else holds. */
async function marked(browser: Browser) {
  const page = await browser.newPage();
  const ids = await seedHome(page, MARK, AMOUNT);
  const r = page.request;
  const { holdings } = await call<{ holdings: { symbol: string; instrumentId: number }[] }>(
    r,
    'GET',
    '/api/investments/portfolio',
  );
  const share = holdings.find((h) => h.symbol === 'CDR.PL')!;
  await call(r, 'PATCH', `/api/investments/instruments/${share.instrumentId}`, { priceSymbol: 'ZNK.WA' });
  await r.post('/api/imports/broker', {
    multipart: {
      file: xtbFile([['Stock purchase', 'ZNAK.QQ', '2024-03-02T10:00:00', -100, 'OPEN BUY 1 @ 100']], '9009'),
      wrapper: 'regular',
    },
  });
  return { page, ids };
}

/** Every answer to a GET, by its address, with `mine` in the paths and also with `theirs` there. */
async function reads(r: APIRequestContext, mine: Ids, theirs?: Ids): Promise<[string, string][]> {
  const urls: string[] = [];
  for (const [route, access] of Object.entries(ROUTES)) {
    if (!route.startsWith('GET ') || access.login !== 'session') continue;
    for (const ids of theirs && access.ids ? [mine, theirs] : [mine])
      urls.push(path(route, access, ids) + (access.query ? `?${access.query}` : ''));
  }
  for (const tab of ['wealth', 'flow', 'categories', 'year'])
    urls.push(`/api/reports/2024/csv?tab=${tab}&day=2024-12-31`);
  urls.push('/api/reports/2024', '/api/search?q=znak', '/api/search?q=CDR', '/api/envelopes?month=2027-01');
  urls.push(
    '/api/bank/transactions?q=znak',
    '/api/investments/operations?q=znak',
    '/api/reminders?day=2026-12-27',
  );
  urls.push('/api/tax/pit38/2024/csv');
  const out: [string, string][] = [];
  for (const url of new Set(urls)) out.push([url, await (await r.get(url)).text()]);
  return out;
}

async function tools(baseURL: string, r: APIRequestContext, ids: Ids): Promise<[string, string][]> {
  const agent = await mcp(baseURL, await apiToken(r, 'read'));
  const out: [string, string][] = [];
  for (const [name, t] of Object.entries(TOOLS).filter(([, x]) => !x.writes && x.data !== 'app')) {
    const own = Object.fromEntries(Object.entries(t.ids ?? {}).map(([arg, table]) => [arg, ids[table!]]));
    out.push([name, JSON.stringify((await agent.call(name, { ...t.args, ...own })).data)]);
  }
  await agent.client.close();
  return out;
}

test('no answer to a stranger holds anything of another home', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  // One stranger had the same shares before Ola, one after her.
  const early = await browser.newPage();
  const first = await seedHome(early);
  const ola = await marked(browser);
  const late = await browser.newPage();
  const second = await seedHome(late);

  // The marks are there: each kind of data reaches some answer to Ola herself.
  const own = [
    ...(await reads(ola.page.request, ola.ids)),
    ...(await tools(baseURL!, ola.page.request, ola.ids)),
  ]
    .map(([, text]) => text)
    .join('\n');
  const kinds =
    'Ola dom rachunek wpłata spółka zakupy sklep konto kategoria notatka znacznik kredyt bank słoik prąd firma auto leasing przypomnienie hasło';
  for (const kind of [...kinds.split(' '), 'bank internetowy', '-makler.xlsx', '-bank.csv'])
    expect.soft(own, kind).toContain(kind.startsWith('-') ? `${MARK}${kind}` : `${MARK} ${kind}`);
  for (const other of ['ZNK.WA', 'ZNAK.QQ', String(AMOUNT)]) expect.soft(own, other).toContain(other);

  for (const [page, ids] of [
    [early, first],
    [late, second],
  ] as const) {
    const answers = [
      ...(await reads(page.request, ids, ola.ids)),
      ...(await tools(baseURL!, page.request, ids)),
      ...(await tools(baseURL!, page.request, ola.ids)),
    ];
    expect(answers.length).toBeGreaterThan(80);
    for (const [url, text] of answers) expect.soft(text, url).not.toMatch(SECRET);
  }
  for (const p of [early, late, ola.page]) await p.close();
});

test('the administrator of the server sees nothing of another home, and opens none of its data', async ({
  browser,
  playwright,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const ola = await marked(browser);
  const { email } = await call<{ email: string }>(ola.page.request, 'GET', '/api/auth/me');
  // The first account of the server runs it, in a home of its own.
  const admin = await playwright.request.newContext({ baseURL });
  expect((await admin.post('/api/auth/login', { data: ADMIN })).ok()).toBe(true);
  expect((await call<{ serverAdmin: boolean }>(admin, 'GET', '/api/auth/me')).serverAdmin).toBe(true);
  for (const url of ['/api/admin', '/api/admin/system', '/api/admin/leaving']) {
    const text = await call<unknown>(admin, 'GET', url).then((a) => JSON.stringify(a));
    expect.soft(text, url).not.toMatch(SECRET);
    expect.soft(text, url).not.toContain(email);
  }
  for (const [route, access] of Object.entries(ROUTES)) {
    if (!route.startsWith('GET ') || access.login !== 'session' || !access.ids) continue;
    const r = await admin.get(path(route, access, ola.ids) + (access.query ? `?${access.query}` : ''));
    expect.soft([403, 404], `${route}: ${r.status()}`).toContain(r.status());
  }
  for (const [url, text] of await reads(admin, ola.ids)) expect.soft(text, url).not.toMatch(SECRET);
  await admin.dispose();
  await ola.page.close();
});

test('a person who moves in with their data shows nothing of it to the new home', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const jan = await browser.newPage();
  const ids = await seedHome(jan);
  const { householdId } = await call<{ householdId: number }>(jan.request, 'GET', '/api/auth/me');
  const viewer = await browser.newPage();
  await signUp(viewer);
  await joinHousehold(viewer, householdId, 'viewer');
  const ola = await marked(browser);
  // The name of a person is known in their home; nothing else is.
  await call(ola.page.request, 'PATCH', '/api/auth/me', { name: 'Nowa' });
  const me = await call<{ id: number; email: string }>(ola.page.request, 'GET', '/api/auth/me');
  const { token } = await call<{ token: string }>(jan.request, 'POST', '/api/household/invites', {
    email: me.email,
    role: 'owner',
  });
  await call(ola.page.request, 'POST', `/api/household/moving/${token}`);

  // One who comes later sees no more than those who were there.
  const late = await browser.newPage();
  await signUp(late);
  await joinHousehold(late, householdId, 'viewer');
  await sql('SELECT give_default_levels(id) FROM users WHERE household_id = $1 AND id <> $2', [
    householdId,
    me.id,
  ]);
  for (const page of [jan, viewer, late]) {
    const answers = [
      ...(await reads(page.request, ids, ola.ids)),
      ...(await tools(baseURL!, page.request, ids)),
      ...(await tools(baseURL!, page.request, ola.ids)),
    ];
    for (const [url, text] of answers) expect.soft(text, url).not.toMatch(SECRET);
  }

  // She still has it all, but what was only of the old home.
  const own = (await reads(ola.page.request, ola.ids)).map(([, text]) => text).join('\n');
  for (const kind of 'rachunek wpłata zakupy sklep konto kategoria notatka kredyt firma auto'.split(' '))
    expect.soft(own, kind).toContain(`${MARK} ${kind}`);
  for (const kind of ['dom', 'słoik']) expect.soft(own, kind).not.toContain(`${MARK} ${kind}`);
  for (const p of [jan, viewer, late, ola.page]) await p.close();
});

type Json = Record<string, unknown>;

/** Sets the value at a place such as `items[].id`; a missing list gets one row with a small amount. */
function put(body: unknown, place: string, value: number): unknown {
  const copy = structuredClone(body) as Json;
  let at: Json = copy;
  const steps = place.split('.');
  for (const [i, step] of steps.entries()) {
    const key = step.replace('[]', '');
    const last = i === steps.length - 1;
    if (last) at[key] = step.endsWith('[]') ? [value] : value;
    else if (!step.endsWith('[]')) at = at[key] = {};
    else {
      at[key] ??= [{ amount: -10 }, { amount: -10 }];
      const rows = at[key] as Json[];
      for (const row of rows.slice(1)) row[steps[i + 1].replace('[]', '')] ??= value;
      at = rows[0];
    }
  }
  return copy;
}

/** The value at a place such as `items[].id`. */
const get = (body: unknown, place: string): unknown =>
  place.split('.').reduce<unknown>((at, step) => {
    const value = (at as Json | undefined)?.[step.replace('[]', '')];
    return step.endsWith('[]') ? (value as unknown[] | undefined)?.[0] : value;
  }, body);

const FILES = {
  bank: () => mbankFile([['2024-02-03', 'Próba', 'Sklep', -1]]),
  broker: () => xtbFile([['Deposit', null, '2024-01-09T08:00:00', 1, 'Próba']], ''),
};

test('no query or body takes the id of another home', async ({ browser }) => {
  test.setTimeout(120_000);
  const ola = await marked(browser);
  const [jan, kuba] = await Promise.all([browser.newPage(), browser.newPage()]);
  const ids = await seedHome(jan);
  const me = await call<{ householdId: number }>(jan.request, 'GET', '/api/auth/me');
  await signUp(kuba);
  const mate = await joinHousehold(kuba, me.householdId, 'viewer');
  const theirs = async () => {
    const { exportedAt: _, ...rest } = await call<Json>(ola.page.request, 'GET', '/api/account/export');
    return JSON.stringify(rest);
  };
  const before = await theirs();
  const { id: second } = await call<{ id: number }>(jan.request, 'POST', '/api/envelopes', {
    month: '2026-12',
    name: 'Druga',
  });
  const other: Partial<Record<Table, number>> = { users: mate, envelopes: second };

  const send = (route: string, body: unknown, file?: 'bank' | 'broker') => {
    const [method] = route.split(' ');
    const url = path(route, ROUTES[route], ids);
    if (!file) return jan.request.fetch(url, { method, data: body });
    const form = Object.fromEntries(Object.entries(body as Json).map(([k, v]) => [k, String(v)]));
    return jan.request.fetch(url, { method, multipart: { ...form, file: FILES[file]() } });
  };

  for (const [route, sent] of Object.entries(SENT_IDS)) {
    if (sent.testedIn) continue;
    if (route.startsWith('GET ')) {
      for (const [field, table] of Object.entries(sent.fields)) {
        const query = `${ROUTES[route].query ?? ''}&${field}=${ola.ids[table]}`;
        const text = await (await jan.request.get(`${path(route, ROUTES[route], ids)}?${query}`)).text();
        expect.soft(text, `${route} ${field}`).not.toMatch(SECRET);
      }
      continue;
    }
    const request = async () => {
      // Assigning needs a purchase without an envelope.
      if (route === 'POST /api/envelopes/loose')
        await call(jan.request, 'POST', '/api/bank/transactions', {
          date: '2026-12-07',
          amount: -5,
          description: 'Sklep',
        });
      let body = sent.body!((t: Table) => ids[t]);
      for (const [field, table] of Object.entries(sent.fields))
        if (get(body, field) === 0) body = put(body, field, other[table]!);
      return body;
    };
    if (route !== 'POST /api/auth/delete') {
      const fine = await send(route, await request(), sent.file);
      expect.soft(fine.ok(), `${route} with own ids: ${await fine.text()}`).toBe(true);
    }
    for (const [field, table] of Object.entries(sent.fields)) {
      // A share both homes hold has one id for the whole server.
      if (ola.ids[table] === ids[table]) continue;
      const foreign = await send(route, put(await request(), field, ola.ids[table]), sent.file);
      const text = await foreign.text();
      expect
        .soft([400, 403, 404], `${route} ${field}: ${foreign.status()} ${text}`)
        .toContain(foreign.status());
      expect.soft(text, `${route} ${field}`).not.toMatch(SECRET);
    }
  }
  expect(await theirs()).toBe(before);
  for (const p of [ola.page, jan, kuba]) await p.close();
});

test('only the listed tables and columns are shared by the whole server', async () => {
  const rows = await sql<{ name: string; columns: string[] }>(`
    WITH RECURSIVE links AS (
      SELECT conrelid AS child, confrelid AS parent FROM pg_constraint WHERE contype = 'f'
    ), owned AS (
      SELECT 'households'::regclass::oid AS t UNION SELECT 'users'::regclass::oid
      UNION SELECT l.child FROM links l JOIN owned o ON o.t = l.parent
    )
    SELECT c.relname AS name, array_agg(a.attname::text ORDER BY a.attnum) AS columns
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND c.oid NOT IN (SELECT t FROM owned)
    GROUP BY 1 ORDER BY 1`);
  expect(
    Object.fromEntries(rows.map((r) => [r.name, r.columns.sort()])),
    'what a person says may not go to a shared table; add it to SHARED only after checking that',
  ).toEqual(Object.fromEntries(Object.entries(SHARED).map(([t, c]) => [t, c.toSorted()])));
});
