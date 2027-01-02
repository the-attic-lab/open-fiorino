import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { ownServer } from './own-server';

/** The page of the administration on a server of its own, where the first account is the only one that runs it. */

type Server = Awaited<ReturnType<typeof ownServer>>;
test.describe.configure({ mode: 'default' });

const dirs: string[] = [];
const folder = () => {
  const dir = mkdtempSync(join(tmpdir(), 'openfiorino-page-'));
  dirs.push(dir);
  return dir;
};
test.afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

/** A browser signed in to `server` as a new person with a home of their own. */
async function person(browser: Browser, server: Server, name: string): Promise<{ page: Page; id: number }> {
  const page = await browser.newPage({ baseURL: server.baseURL });
  const made = await page.request.post('/api/auth/register', {
    data: { email: `${name.toLowerCase()}@example.com`, password: 'correct-horse', name },
  });
  expect(made.ok(), await made.text()).toBe(true);
  return { page, id: (await made.json()).id };
}

const into = (server: Server, home: number, who: number, role: string) =>
  server.sql(
    `UPDATE users SET household_id = (SELECT household_id FROM users WHERE id = $1), role = $3,
       created_at = now() + interval '1 minute' WHERE id = $2`,
    [home, who, role],
  );

const runners = async (server: Server) =>
  (await server.sql<{ name: string }>('SELECT name FROM users WHERE server_admin ORDER BY name')).map(
    (u) => u.name,
  );

test('a failed copy shows the warning and the count until a later one works, also after a restart', async ({
  browser,
}) => {
  test.skip(
    !/ 18\./.test(spawnSync('pg_dump', ['--version']).stdout?.toString() ?? ''),
    'needs the client of PostgreSQL 18',
  );
  test.setTimeout(120_000);
  const bin = folder();
  writeFileSync(
    join(bin, 'pg_dump'),
    `#!/bin/sh\necho 'pg_dump: error: could not write to output file: No space left on device' >&2\nexit 1\n`,
  );
  chmodSync(join(bin, 'pg_dump'), 0o755);
  const server = await ownServer('admin_page', {
    BACKUP_DIR: folder(),
    PATH: `${bin}:${process.env['PATH']}`,
  });
  try {
    const { page } = await person(browser, server, 'Ola');
    const warning = page.getByTestId('copy-failed');
    await expect
      .poll(async () => (await (await page.request.get('/api/admin')).json()).waiting, { timeout: 20_000 })
      .toBe(1);
    await page.goto('/dashboard');
    await expect(page.locator('app-person-menu .me')).toContainText('1');
    await page.locator('app-person-menu .me').click();
    await expect(page.getByTestId('admin-waiting')).toBeVisible();
    await page.getByRole('link', { name: /Administracja/ }).click();
    await expect(warning).toContainText('No space left on device');

    await server.restart();
    await page.reload();
    await expect(warning).toBeVisible();

    await server.halt();
    await server.resume({ PATH: process.env['PATH']! });
    await expect
      .poll(async () => (await (await page.request.get('/api/admin')).json()).waiting, { timeout: 20_000 })
      .toBe(0);
    await page.reload();
    await expect(page.getByTestId('admin-copies')).toContainText('No space left on device');
    await expect(warning).toHaveCount(0);
    await page.goto('/dashboard');
    await page.locator('app-person-menu .me').click();
    await expect(page.getByRole('link', { name: 'Administracja' })).toBeVisible();
    await expect(page.getByTestId('admin-waiting')).toHaveCount(0);
  } finally {
    await server.stop();
  }
});

test('without a place for copies the row says so', async ({ browser }) => {
  const server = await ownServer('admin_none', { BACKUP_DIR: '' });
  try {
    const { page } = await person(browser, server, 'Ola');
    await page.goto('/admin/system');
    await expect(page.getByTestId('admin-copies')).toContainText('BACKUP_DIR');
  } finally {
    await server.stop();
  }
});

test('the window of removal says who runs the server next, and withdrawing the only one is refused', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const server = await ownServer('admin_leave');
  try {
    const ola = await person(browser, server, 'Ola');
    const ewa = await person(browser, server, 'Ewa');
    const jan = await person(browser, server, 'Jan');
    await into(server, ola.id, ewa.id, 'viewer');
    await into(server, ola.id, jan.id, 'owner');

    // Jan runs the home too, but may not take the access of the only one who runs the server.
    await jan.page.goto('/household');
    await jan.page
      .getByRole('listitem')
      .filter({ hasText: 'Ola' })
      .getByRole('button', { name: 'Odbierz dostęp' })
      .click();
    await jan.page.getByRole('dialog').getByRole('button', { name: 'Odbierz dostęp' }).click();
    await expect(jan.page.getByText(/jedyna z dostępem administruje serwerem/)).toBeVisible();
    expect(await runners(server)).toEqual(['Ola']);

    await ola.page.goto('/settings/account');
    await ola.page.getByRole('button', { name: 'Usuń konto', exact: true }).click();
    await expect(ola.page.getByTestId('server-after')).toContainText('przejmie dorosła osoba');
    await ola.page.getByRole('button', { name: 'Usuń konto na zawsze' }).click();
    await expect(ola.page).toHaveURL(/sign-in/);
    expect(await runners(server)).toEqual(['Ewa']);

    // Ewa is left with only a child beside her.
    await server.sql(`UPDATE users SET role = 'child' WHERE id = $1`, [jan.id]);
    await server.sql(`UPDATE users SET role = 'owner' WHERE id = $1`, [ewa.id]);
    await ewa.page.goto('/settings/account');
    await ewa.page.getByRole('button', { name: 'Usuń konto', exact: true }).click();
    const after = ewa.page.getByTestId('server-after');
    await expect(after).toContainText('Nikt nie przejmie');
    await expect(after.locator('code')).toHaveText('openfiorino admin <e-mail>');
    const heir = ewa.page.getByRole('combobox', { name: /Kto przejmie/ });
    await heir.selectOption({ label: 'Jan' });
    await ewa.page.getByRole('button', { name: 'Usuń konto na zawsze' }).click();
    await expect(ewa.page).toHaveURL(/sign-in/);
    expect(await runners(server)).toEqual([]);
  } finally {
    await server.stop();
  }
});
