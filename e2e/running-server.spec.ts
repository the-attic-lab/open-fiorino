import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type APIRequestContext, expect, type PlaywrightWorkerArgs, test } from '@playwright/test';
import { FakeProvider } from '../apps/api/src/testing/oidc-provider';
import { ownServer } from './own-server';

/** What the administrator of the server sees of it, and how the mark stays with someone who has access. */

const PASSWORD = 'correct-horse';
type Server = Awaited<ReturnType<typeof ownServer>>;
// Each test starts servers of its own; one at a time keeps the shared database under its limit of connections.
test.describe.configure({ mode: 'default' });

const dirs: string[] = [];
const folder = () => {
  const dir = mkdtempSync(join(tmpdir(), 'openfiorino-admin-'));
  dirs.push(dir);
  return dir;
};
test.afterAll(() => {
  for (const d of dirs) {
    chmodSync(d, 0o700);
    rmSync(d, { recursive: true, force: true });
  }
});

/** A person with an account of their own, signed in; the first one of a server runs it. */
const person = async (playwright: PlaywrightWorkerArgs['playwright'], server: Server, name: string) => {
  const r = await playwright.request.newContext({ baseURL: server.baseURL });
  const email = `${name.toLowerCase()}@example.com`;
  const made = await r.post('/api/auth/register', { data: { email, password: PASSWORD, name } });
  expect(made.ok(), await made.text()).toBe(true);
  return { r, email, id: (await made.json()).id as number };
};
type Person = Awaited<ReturnType<typeof person>>;
const json = async (r: APIRequestContext, url: string) => {
  const answer = await r.get(url);
  expect(answer.status(), url).toBe(200);
  return answer.json();
};
const runners = async (server: Server) =>
  (await server.sql<{ email: string }>('SELECT email FROM users WHERE server_admin ORDER BY email')).map(
    (u) => u.email,
  );
/** Moves people into the home of `into`, with a role and a date of the account. */
const into = async (server: Server, home: Person, who: Person, role: string, made = '2020-01-01') =>
  server.sql(
    'UPDATE users SET household_id = (SELECT household_id FROM users WHERE id = $1), role = $3, created_at = $4 WHERE id = $2',
    [home.id, who.id, role, made],
  );

test('the page of the server says a secret is set and never what it is', async ({ playwright }) => {
  const secrets = {
    price: 'eodhd-key-invented-4Kp9Zx',
    key: 'secret-key-invented-0123456789abcdefXYZ',
    oidc: 'provider-secret-invented-7QxLm',
  };
  const provider = new FakeProvider('openfiorino', secrets.oidc);
  await provider.start();
  try {
    const server = await ownServer('admin_secrets', {
      PRICE_SOURCE: 'eodhd',
      PRICE_API_KEY: secrets.price,
      OPENFIORINO_SECRET_KEY: secrets.key,
      SIGN_IN_METHODS: 'password,oidc',
      OIDC_ISSUER: provider.issuer,
      OIDC_CLIENT_ID: provider.clientId,
      OIDC_CLIENT_SECRET: secrets.oidc,
      OIDC_NAME: 'Domowe konto',
    });
    try {
      const { r } = await person(playwright, server, 'Ola');
      const said = await Promise.all(
        ['/api/admin', '/api/admin/system', '/api/admin/leaving'].map(async (u) => (await r.get(u)).text()),
      );
      for (const text of said) for (const s of Object.values(secrets)) expect(text).not.toContain(s);
      expect(JSON.parse(said[1]!)).toMatchObject({
        prices: { source: 'eodhd', keySet: true },
        secretKeySet: true,
        provider: { name: 'Domowe konto', issuer: provider.issuer, secretSet: true },
        copies: { none: 'unset', newest: null, warning: false },
        waiting: 0,
      });
    } finally {
      await server.stop();
    }
  } finally {
    await provider.stop();
  }

  const locked = join(folder(), 'locked');
  mkdirSync(locked, { mode: 0o500 });
  const server = await ownServer('admin_locked', { BACKUP_DIR: locked });
  try {
    const { r } = await person(playwright, server, 'Ola');
    expect((await json(r, '/api/admin/system')).copies).toMatchObject({ none: 'locked', newest: null });
  } finally {
    await server.stop();
  }
});

test('a failed daily copy waits for the administrator until a later one works', async ({ playwright }) => {
  test.skip(
    !/ 18\./.test(spawnSync('pg_dump', ['--version']).stdout?.toString() ?? ''),
    'needs the client of PostgreSQL 18',
  );
  test.setTimeout(90_000);
  const dir = folder();
  const bin = folder();
  writeFileSync(
    join(bin, 'pg_dump'),
    `#!/bin/sh\necho 'pg_dump: error: could not write to output file: No space left on device' >&2\nexit 1\n`,
  );
  chmodSync(join(bin, 'pg_dump'), 0o755);
  const server = await ownServer('admin_copy', { BACKUP_DIR: dir, PATH: `${bin}:${process.env['PATH']}` });
  try {
    const { r } = await person(playwright, server, 'Ola');
    await expect.poll(async () => (await json(r, '/api/admin')).waiting, { timeout: 20_000 }).toBe(1);
    const failed = (await json(r, '/api/admin/system')).copies;
    expect(failed).toMatchObject({ warning: true, newest: null, kept: 14 });
    expect(failed.failed.reason).toContain('No space left on device');
    expect(JSON.stringify(failed)).not.toContain(dir);

    await server.halt();
    await server.resume({ PATH: process.env['PATH']! });
    await expect.poll(async () => (await json(r, '/api/admin')).waiting, { timeout: 20_000 }).toBe(0);
    const copies = (await json(r, '/api/admin/system')).copies;
    expect(copies).toMatchObject({ warning: false, failed: { reason: failed.failed.reason } });
    expect(copies.newest).toMatchObject({ reason: 'daily' });
    expect(readdirSync(dir).filter((f) => f.includes('-daily-'))).toHaveLength(1);
  } finally {
    await server.stop();
  }
});

test('removing the account gives the mark to the oldest adult with access in the home', async ({
  playwright,
}) => {
  const server = await ownServer('admin_heir');
  try {
    const [ola, kuba, iga, ewa, jan] = [
      await person(playwright, server, 'Ola'),
      await person(playwright, server, 'Kuba'),
      await person(playwright, server, 'Iga'),
      await person(playwright, server, 'Ewa'),
      await person(playwright, server, 'Jan'),
    ];
    expect(await runners(server)).toEqual([ola.email]);
    // The child and the one whose access was withdrawn are older, but cannot take it.
    await into(server, ola, kuba, 'child', '2019-01-01');
    await into(server, ola, iga, 'owner', '2019-06-01');
    await server.sql('UPDATE users SET disabled_at = now() WHERE id = $1', [iga.id]);
    await into(server, ola, ewa, 'viewer', '2021-01-01');
    await into(server, ola, jan, 'owner', '2022-01-01');
    expect(await json(ola.r, '/api/admin/leaving')).toEqual({ after: 'home' });

    expect((await ola.r.post('/api/auth/delete', { data: {} })).status()).toBe(204);
    expect(await runners(server)).toEqual([ewa.email]);
    expect((await ewa.r.get('/api/admin')).status()).toBe(200);
    expect((await jan.r.get('/api/admin')).status()).toBe(403);
    expect(server.lines.join('\n')).toMatch(
      new RegExp(`person ${ewa.id}: administration of the server given \\(by person ${ola.id}\\)`),
    );
  } finally {
    await server.stop();
  }
});

test('with only a child left nobody runs the server, and the page says it before', async ({ playwright }) => {
  const server = await ownServer('admin_nobody');
  try {
    const ola = await person(playwright, server, 'Ola');
    const kuba = await person(playwright, server, 'Kuba');
    const jan = await person(playwright, server, 'Jan');
    await into(server, ola, kuba, 'child');
    const after = async () => (await json(ola.r, '/api/admin/leaving')).after;
    expect(await after()).toBe('nobody');
    expect((await server.openfiorino('admin', jan.email)).code).toBe(0);
    expect(await after()).toBe('others');
    expect((await server.openfiorino('admin', jan.email, '--remove', '--yes')).code).toBe(0);
    expect(await after()).toBe('nobody');

    const gone = await ola.r.post('/api/auth/delete', { data: { successor: kuba.id } });
    expect(gone.status(), await gone.text()).toBe(204);
    expect(await runners(server)).toEqual([]);
  } finally {
    await server.stop();
  }
});

test('the only administrator of the server keeps access, stays an adult and moves in only as an adult', async ({
  playwright,
}) => {
  const server = await ownServer('admin_keeps');
  try {
    const ola = await person(playwright, server, 'Ola');
    const jan = await person(playwright, server, 'Jan');
    const ewa = await person(playwright, server, 'Ewa');
    await into(server, ola, jan, 'owner');

    const revoke = await jan.r.post(`/api/household/members/${ola.id}/revoke`);
    expect(revoke.status()).toBe(409);
    expect((await revoke.json()).code).toBe('household.lastServerAdmin');
    const child = await jan.r.patch(`/api/household/members/${ola.id}`, { data: { role: 'child' } });
    expect(child.status()).toBe(409);
    expect((await child.json()).code).toBe('household.lastServerAdminChild');

    const { token } = await (
      await ewa.r.post('/api/household/invites', { data: { email: ola.email, role: 'child' } })
    ).json();
    const moved = await ola.r.post(`/api/household/moving/${token}`);
    expect(moved.status()).toBe(409);
    expect((await moved.json()).code).toBe('household.serverAdminNotChild');
    expect((await json(ola.r, '/api/auth/me')).role).toBe('owner');
    expect(await runners(server)).toEqual([ola.email]);

    // With another administrator, the first may become a child, and loses the mark.
    expect((await server.openfiorino('admin', jan.email)).code).toBe(0);
    expect(
      (await jan.r.patch(`/api/household/members/${ola.id}`, { data: { role: 'child' } })).status(),
    ).toBe(204);
    expect(await runners(server)).toEqual([jan.email]);
    expect((await ola.r.get('/api/admin')).status()).toBe(403);
  } finally {
    await server.stop();
  }
});
