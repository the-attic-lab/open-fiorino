import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { ROUTES, type RouteAccess, type Table, TOOLS } from '../apps/api/src/testing/access-map';
import { ADMIN, apiToken, joinHousehold, mcp, signUp, sql } from './helpers';
import { seedHome } from './home';

/** Every route and MCP tool of `access-map.ts`, sent the way an attacker would. */

const ROUTE_LIST = Object.entries(ROUTES).map(([key, access]) => {
  const [method, path] = key.split(' ');
  return { key, method, path, access };
});

function url(path: string, r: RouteAccess, ids: Partial<Record<Table, number>> = {}): string {
  const filled = path.replace(/:(\w+)/g, (_, p: string) => {
    const table = r.ids?.[p];
    return String((table && ids[table]) ?? r.values?.[p] ?? 1);
  });
  return r.query ? `${filled}?${r.query}` : filled;
}

const send = (request: APIRequestContext, method: string, path: string, body: unknown = {}) =>
  request.fetch(path, { method, ...(method === 'GET' ? {} : { data: body }) });

test('no route but the public ones opens without a login', async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext({ baseURL });
  for (const r of ROUTE_LIST.filter((x) => x.access.login !== 'public')) {
    expect((await send(request, r.method, url(r.path, r.access))).status(), r.key).toBe(401);
  }
  await request.dispose();
});

test('the session cookie does not open MCP and a token does not open the screens', async ({
  page,
  playwright,
  baseURL,
}) => {
  await signUp(page);
  const token = await apiToken(page.request);
  for (const r of ROUTE_LIST.filter((x) => x.access.login === 'token')) {
    expect((await send(page.request, r.method, url(r.path, r.access))).status(), r.key).toBe(401);
  }
  const agent = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { Authorization: `Bearer ${token}` },
  });
  for (const r of ROUTE_LIST.filter((x) => x.access.login === 'session')) {
    expect((await send(agent, r.method, url(r.path, r.access))).status(), r.key).toBe(401);
  }
  await agent.dispose();
});

test('the routes of the server open only to its administrator, and never to an MCP token', async ({
  playwright,
  baseURL,
}) => {
  const admin = await playwright.request.newContext({ baseURL });
  const signedIn = await admin.post('/api/auth/login', { data: ADMIN });
  expect(signedIn.ok(), await signedIn.text()).toBe(true);
  const agent = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { Authorization: `Bearer ${await apiToken(admin)}` },
  });
  const routes = ROUTE_LIST.filter((x) => x.access.roles === 'server');
  expect(routes.length).toBeGreaterThan(0);
  for (const r of routes) {
    expect((await send(admin, r.method, url(r.path, r.access))).status(), r.key).toBe(200);
    expect((await send(agent, r.method, url(r.path, r.access))).status(), r.key).toBe(401);
  }
  await admin.dispose();
  await agent.dispose();
});

async function member(page: Page, householdId: number, role: 'importer' | 'viewer' | 'child') {
  await signUp(page);
  await joinHousehold(page, householdId, role);
}

test('the route guard keeps each role to what the map allows', async ({ browser }) => {
  const [owner, importer, viewer, child] = await Promise.all([1, 2, 3, 4].map(() => browser.newPage()));
  await signUp(owner);
  const { householdId } = await (await owner.request.get('/api/auth/me')).json();
  await member(importer, householdId, 'importer');
  await member(viewer, householdId, 'viewer');
  await member(child, householdId, 'child');

  for (const r of ROUTE_LIST.filter((x) => x.access.login === 'session')) {
    const path = url(r.path, r.access);
    const refused: Page[] = [];
    if (r.access.roles === 'default' && r.method !== 'GET') refused.push(importer, viewer, child);
    if (r.access.roles === 'importers') refused.push(viewer, child);
    if (r.access.roles === 'owner') refused.push(importer, viewer, child);
    if (r.access.roles === 'adults') refused.push(child);
    // The owner of a home does not run the server: the first account of the server (ADMIN) does.
    if (r.access.roles === 'server') refused.push(owner, importer, viewer, child);
    for (const p of refused) expect((await send(p.request, r.method, path)).status(), r.key).toBe(403);
  }
});

test('no route takes the ids of another household', async ({ browser }) => {
  test.setTimeout(90_000);
  const [ola, jan] = await Promise.all([browser.newPage(), browser.newPage()]);
  const ids = await seedHome(ola, 'ZNAK');
  // Jan signs up after the seed, so every id taken above belongs to someone else.
  await signUp(jan);
  for (const r of ROUTE_LIST.filter((x) => x.access.ids)) {
    const res = await send(jan.request, r.method, url(r.path, r.access, ids), r.access.body ?? {});
    // Deleting what is not yours may answer like deleting nothing, as long as the row stays (checked below).
    const allowed = r.method === 'DELETE' ? [204, 403, 404] : [403, 404];
    expect.soft(allowed, `${r.key}: ${res.status()} ${await res.text()}`).toContain(res.status());
  }
  for (const [table, id] of Object.entries(ids)) {
    expect.soft(await sql(`SELECT 1 FROM ${table} WHERE id = $1`, [id]), `${table} ${id}`).toHaveLength(1);
  }
  expect((await ola.request.get(`/api/loans/${ids.loans}`)).ok()).toBe(true);
});

test('no MCP tool takes the ids of another household', async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  const [ola, jan] = await Promise.all([browser.newPage(), browser.newPage()]);
  const ids = await seedHome(ola, 'ZNAK');
  await signUp(jan);
  const agent = await mcp(baseURL!, await apiToken(jan.request));
  for (const [name, t] of Object.entries(TOOLS).filter(([, x]) => x.ids)) {
    const foreign = Object.fromEntries(Object.entries(t.ids!).map(([arg, table]) => [arg, ids[table!]]));
    const r = await agent.call(name, { ...t.args, ...foreign, dryRun: true });
    const text = JSON.stringify(r.data);
    if (t.writes) expect.soft(r.error, `${name}: ${text}`).toBe(true);
    // A tool that reads may answer with an empty list instead of an error, but never with what Ola has.
    expect.soft(text, name).not.toMatch(/ZNAK/);
  }
  await agent.client.close();
});
