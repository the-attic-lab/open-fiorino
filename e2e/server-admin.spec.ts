import { expect, type Page, test } from '@playwright/test';
import { joinHousehold, signUp, sql } from './helpers';

const phone = (page: Page) => page.viewportSize()!.width < 960;
const bar = (page: Page) => page.getByRole('navigation', { name: 'Nawigacja', exact: true });
const person = (page: Page) => page.getByRole('button', { name: /konto i ustawienia$/ });
const popup = (page: Page) => page.locator('app-person-menu [popover]');

/** A fresh account with the mark of whoever runs the server; the page loads after it. */
async function serverAdmin(page: Page) {
  const { email } = await signUp(page);
  await sql('UPDATE users SET server_admin = true WHERE email = $1', [email]);
}

/** The entries behind the person on a computer, or behind "Więcej" on a phone. */
async function openMenu(page: Page) {
  if (phone(page)) {
    await bar(page).getByRole('button', { name: 'Więcej' }).click();
    return page.getByRole('dialog');
  }
  await person(page).click();
  return popup(page);
}

async function search(page: Page, text: string) {
  await page.locator('app-shell main').waitFor();
  if (phone(page)) {
    await bar(page).getByRole('button', { name: 'Więcej' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Szukaj', exact: true }).click();
  } else await page.keyboard.press('Control+k');
  const box = page.getByRole('combobox', { name: /Ekran, transakcja/ });
  await box.fill(text);
  return page.getByRole('option', { name: /Administracja/ });
}

const systemPage = async (page: Page) => {
  await expect(page).toHaveURL(/\/admin\/system$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Administracja' })).toBeVisible();
  await expect(page.getByTestId('admin-app')).toContainText(/Wersja\s*\d+\.\d+\.\d+/);
};

test('whoever runs the server opens the administration from the menu and from the search @phone', async ({
  page,
}) => {
  await serverAdmin(page);
  await page.goto('/dashboard');
  const menu = await openMenu(page);
  const entry = menu.getByRole('link', { name: 'Administracja' });
  // Right after the settings of the app, and nothing waits on a server with no failed copy.
  await expect(menu.getByRole('link').filter({ hasText: /Ustawienia aplikacji|Administracja/ })).toHaveText([
    /Ustawienia aplikacji/,
    /Administracja/,
  ]);
  await expect(menu.getByTestId('admin-waiting')).toHaveCount(0);
  await entry.click();
  await systemPage(page);
  await expect(page.getByTestId('admin-sign-in')).toContainText('Zakładanie kont');
  await expect(page.getByTestId('admin-copies')).toContainText('Ostatnia nieudana kopia');
  await expect(page.getByTestId('copy-failed')).toHaveCount(0);
  // Read only: rows open no window.
  await expect(page.locator('app-setting-row button')).toHaveCount(0);

  await page.goto('/admin');
  await systemPage(page);

  await page.goto('/dashboard');
  const found = await search(page, 'ustawienia systemowe');
  await expect(found).toBeVisible();
  await page.keyboard.press('Enter');
  await systemPage(page);
});

test('a household admin without the mark finds no administration and lands on the settings of the app', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/dashboard');
  const menu = await openMenu(page);
  await expect(menu.getByRole('link', { name: 'Ustawienia aplikacji' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Administracja' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(await search(page, 'administracja')).toHaveCount(0);

  for (const address of ['/admin', '/admin/system']) {
    await page.goto(address);
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Ustawienia aplikacji' })).toBeVisible();
  }
  for (const address of ['admin', 'admin/system', 'admin/leaving'])
    expect((await page.request.get(`/api/${address}`)).status()).toBe(403);
});

test('a server admin who only looks in the home uses the page and still changes nothing there', async ({
  browser,
  page,
}) => {
  await signUp(page);
  const { householdId } = await (await page.request.get('/api/auth/me')).json();
  const viewer = await browser.newPage();
  await signUp(viewer);
  const id = await joinHousehold(viewer, householdId, 'viewer');
  await sql('UPDATE users SET server_admin = true WHERE id = $1', [id]);

  await viewer.goto('/admin/system');
  await systemPage(viewer);
  await viewer.goto('/loans');
  await expect(viewer.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(viewer.getByRole('button', { name: 'Dodaj kredyt' })).toHaveCount(0);
  await expect(viewer.getByRole('link', { name: 'Dodaj kredyt' })).toHaveCount(0);
  const write = await viewer.request.post('/api/loans', {
    data: { name: 'Dom', amount: 1000, firstDue: '2024-01-15', months: 12, rate: 5, kind: 'equal' },
  });
  expect(write.status()).toBe(403);
  await viewer.close();
});
