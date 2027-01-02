import { readdirSync, readFileSync } from 'node:fs';
import { type Browser, expect, test } from '@playwright/test';
import type pg from 'pg';
import { FakeProvider } from '../apps/api/src/testing/oidc-provider';
import { ownServer } from './own-server';
import { answer, device } from './passkey';

/** The first account of an empty server runs it, whichever way it is made; no later account does. */

const PASSWORD = 'correct-horse';
type Server = Awaited<ReturnType<typeof ownServer>>;

const marks = async (server: Server) =>
  Object.fromEntries(
    (await server.sql<{ email: string; server_admin: boolean }>('SELECT email, server_admin FROM users')).map(
      (u) => [u.email, u.server_admin],
    ),
  );
const visitor = async (browser: Browser, server: Server) => {
  const page = await (
    await browser.newContext({ baseURL: server.baseURL.replace('127.0.0.1', 'localhost') })
  ).newPage();
  await page.goto('/sign-in');
  return page;
};
const register = (server: Server, email: string) =>
  fetch(`${server.baseURL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, name: 'Jan' }),
  });

test('the first account runs the server when made by a password, and of two at once only one', async ({
  playwright,
}) => {
  const server = await ownServer('first_password', { SIGNUP: 'open' });
  try {
    const r = await playwright.request.newContext({ baseURL: server.baseURL });
    await r.post('/api/auth/register', {
      data: { email: 'ola@example.com', password: PASSWORD, name: 'Ola' },
    });
    expect(await (await r.get('/api/auth/me')).json()).toMatchObject({ serverAdmin: true });
    expect((await register(server, 'jan@example.com')).status).toBe(201);
    expect(await marks(server)).toEqual({ 'ola@example.com': true, 'jan@example.com': false });
    await r.dispose();
  } finally {
    await server.stop();
  }

  const again = await ownServer('first_together', { SIGNUP: 'open' });
  try {
    const made = await Promise.all(
      ['ola', 'jan', 'ewa', 'iga'].map((n) => register(again, `${n}@example.com`)),
    );
    expect(made.map((m) => m.status)).toEqual([201, 201, 201, 201]);
    expect(Object.values(await marks(again)).filter(Boolean)).toHaveLength(1);
  } finally {
    await again.stop();
  }
});

test('the first account runs the server when made by a passkey', async ({ browser }) => {
  const server = await ownServer('first_passkey', { SIGN_IN_METHODS: 'password,passkey' });
  try {
    const page = await visitor(browser, server);
    await device(page);
    const door = { kind: 'register', email: 'ola@example.com', name: 'Ola' };
    const made = await page.request.post('/api/auth/passkeys/new', {
      data: { door, answer: await answer(page, 'auth/passkeys/new', 'create', { door }) },
    });
    expect(made.status(), await made.text()).toBe(201);
    expect(await (await page.request.get('/api/auth/me')).json()).toMatchObject({ serverAdmin: true });
    expect((await register(server, 'jan@example.com')).status).toBe(201);
    expect(await marks(server)).toEqual({ 'ola@example.com': true, 'jan@example.com': false });
  } finally {
    await server.stop();
  }
});

test('the first account runs the server when made through a provider', async ({ browser }) => {
  const provider = new FakeProvider();
  await provider.start();
  const server = await ownServer('first_oidc', {
    SIGN_IN_METHODS: 'password,oidc',
    OIDC_ISSUER: provider.issuer,
    OIDC_CLIENT_ID: provider.clientId,
    OIDC_CLIENT_SECRET: provider.clientSecret,
    OIDC_NAME: 'Domowe konto',
  }).catch(async (e) => {
    await provider.stop();
    throw e;
  });
  try {
    const page = await visitor(browser, server);
    provider.person = { sub: 'ola', email: 'ola@example.com', name: 'Ola' };
    const trip = await page.request.post('/api/auth/oidc/new/options', {
      data: { door: { kind: 'register' } },
    });
    await page.goto((await trip.json()).url);
    await expect(page).toHaveURL(/\/sign-in\?step=new$/);
    const made = await page.request.post('/api/auth/oidc/new', {
      data: { name: 'Ola', email: 'ola@example.com' },
    });
    expect(made.ok(), await made.text()).toBe(true);
    expect(await (await page.request.get('/api/auth/me')).json()).toMatchObject({ serverAdmin: true });
    expect((await register(server, 'jan@example.com')).status).toBe(201);
    expect(await marks(server)).toEqual({ 'ola@example.com': true, 'jan@example.com': false });
  } finally {
    await server.stop();
    await provider.stop();
  }
});

test('the first account runs the server when made by the command', async () => {
  const server = await ownServer('first_command', { SIGNUP: 'closed' });
  try {
    for (const name of ['Ola', 'Jan'])
      expect(
        (await server.openfiorino('add-account', `${name.toLowerCase()}@example.com`, '--name', name)).code,
      ).toBe(0);
    expect(await marks(server)).toEqual({ 'ola@example.com': true, 'jan@example.com': false });
  } finally {
    await server.stop();
  }
});

const MIGRATIONS = 'apps/api/migrations';
const ALL = readdirSync(MIGRATIONS)
  .filter((f) => f.endsWith('.sql'))
  .sort();
const OLD = ALL.slice(0, ALL.indexOf('202701021300_server_admin.sql'));

/** A database as the version before left it, with `people` in one home: [e-mail, role, withdrawn, made]. */
const before =
  (people: [string, string, boolean, string][]) =>
  async (db: pg.Client): Promise<void> => {
    await db.query('CREATE TABLE migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())');
    for (const f of OLD) {
      await db.query(readFileSync(`${MIGRATIONS}/${f}`, 'utf8'));
      await db.query('INSERT INTO migrations (name) VALUES ($1)', [f]);
    }
    if (!people.length) return;
    const [{ id }] = (await db.query(`INSERT INTO households (name) VALUES ('Dom') RETURNING id`)).rows;
    for (const [email, role, withdrawn, made] of people)
      await db.query(
        `INSERT INTO users (email, name, household_id, role, disabled_at, created_at)
         VALUES ($1, 'Osoba', $2, $3, CASE WHEN $4 THEN now() END, $5)`,
        [email, id, role, withdrawn, made],
      );
  };

test('an update marks the oldest adult with access, and an empty database nobody', async () => {
  const server = await ownServer(
    'first_update',
    {},
    before([
      ['jan@example.com', 'owner', false, '2026-03-01'],
      ['kuba@example.com', 'child', false, '2025-01-01'],
      ['ewa@example.com', 'owner', true, '2025-06-01'],
      ['ola@example.com', 'viewer', false, '2026-02-01'],
    ]),
  );
  try {
    expect(await marks(server)).toEqual({
      'jan@example.com': false,
      'kuba@example.com': false,
      'ewa@example.com': false,
      'ola@example.com': true,
    });
    // Whoever comes later does not run it too.
    expect((await register(server, 'iga@example.com')).status).toBe(201);
    expect((await marks(server))['iga@example.com']).toBe(false);
    // A child cannot have the mark.
    await expect(
      server.sql(`UPDATE users SET server_admin = true WHERE email = 'kuba@example.com'`),
    ).rejects.toThrow(/users_server_admin_adult/);
  } finally {
    await server.stop();
  }

  const empty = await ownServer('first_update_empty', {}, before([]));
  try {
    expect(await empty.sql('SELECT 1 FROM migrations')).toHaveLength(ALL.length);
    expect(await marks(empty)).toEqual({});
    expect((await register(empty, 'ola@example.com')).status).toBe(201);
    expect(await marks(empty)).toEqual({ 'ola@example.com': true });
  } finally {
    await empty.stop();
  }
});
