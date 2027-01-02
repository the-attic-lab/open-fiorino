import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { headerAction, signUp } from './helpers';
import { browserIn, say } from './languages';

/** One toast in answer to an action: at the top right, over dialogs, gone by itself or when closed. */

const today = new Date().toISOString().slice(0, 10);
/** The newest one: the last may still be on its way out. */
const toast = (page: Page) => page.getByTestId('toast').last();

async function account(page: Page, name: string) {
  const r = await page.request.post('/api/bank/accounts', { data: { name, currency: 'PLN' } });
  expect(r.ok()).toBe(true);
  return (await r.json()).id as number;
}

async function spend(page: Page, accountId: number, description: string, amount = -12) {
  const r = await page.request.post('/api/bank/transactions', {
    data: { accountId, date: today, amount, description },
  });
  expect(r.ok(), await r.text()).toBe(true);
}

/** Answered with a toast, and no longer with a line on the page. */
async function answered(page: Page, text: string | RegExp) {
  await expect(toast(page)).toContainText(text);
  await expect(page.locator('ui-notice').filter({ hasText: text })).toHaveCount(0);
}

async function saveBalance(page: Page, lang: 'pl' | 'en' = 'pl') {
  await page.goto('/accounts');
  await page
    .getByRole('button', { name: say(lang, 'accounts.giveBalance') })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(say(lang, 'accounts.balanceInZloty')).fill('300');
  await dialog.getByRole('button', { name: say(lang, 'transactions.saveBalance') }).click();
  await expect(dialog).toBeHidden();
}

async function removeAccount(page: Page, id: number) {
  await page.goto(`/accounts/${id}`);
  await (await headerAction(page, 'Usuń konto')).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Usuń konto' }).click();
  await expect(page).toHaveURL(/\/accounts$/);
}

test('a success leaves by itself at the top right, under the band', async ({ page }) => {
  await signUp(page);
  await account(page, 'Rachunki');
  await saveBalance(page);
  await answered(page, 'Saldo zapisane.');
  await expect(toast(page)).toHaveClass(/success/);
  await expect(page.locator('.ui-toast [aria-live=polite]')).toHaveText('Saldo zapisane.');
  // Said once: by the toast itself, not again by the shared region of Material.
  await expect(page.locator('.cdk-live-announcer-element')).toHaveText('');
  const box = (await toast(page).boundingBox())!;
  const view = page.viewportSize()!;
  expect(view.width - (box.x + box.width)).toBeLessThan(40);
  expect(box.y).toBeGreaterThanOrEqual(64);
  await expect(toast(page)).toBeHidden({ timeout: 8_000 });
});

test('an error stays until closed', async ({ page }) => {
  await signUp(page);
  await removeAccount(page, await account(page, 'Stare konto'));
  await page.route('**/api/bank/accounts/*/restore', (r) =>
    r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
  );
  await toast(page).getByRole('button', { name: 'Cofnij' }).click();
  await expect(toast(page)).toHaveClass(/error/);
  await expect(page.locator('.ui-toast [aria-live=assertive]')).toHaveCount(1);
  await page.waitForTimeout(6_000);
  await expect(toast(page)).toBeVisible();
  await toast(page).getByRole('button', { name: 'Zamknij' }).click();
  await expect(toast(page)).toBeHidden();
});

test('"Cofnij" in a toast works by mouse and by keyboard', async ({ page }) => {
  await signUp(page);
  const first = await account(page, 'Konto Oli');
  const second = await account(page, 'Konto na wakacje');
  const names = async () =>
    ((await (await page.request.get('/api/bank/accounts')).json()) as { name: string }[]).map((a) => a.name);

  await removeAccount(page, first);
  await answered(page, 'Konto Oli: usunięte.');
  await page.waitForTimeout(5_500);
  await toast(page).getByRole('button', { name: 'Cofnij' }).click();
  await expect(toast(page)).toBeHidden();
  await expect.poll(names).toContain('Konto Oli');
  await expect(page.getByRole('row', { name: /Konto Oli/ })).toBeVisible();

  await removeAccount(page, second);
  const undo = toast(page).getByRole('button', { name: 'Cofnij' });
  await undo.focus();
  await page.keyboard.press('Enter');
  await expect(toast(page)).toBeHidden();
  await expect.poll(names).toContain('Konto na wakacje');
});

test('over a side panel the toast can be clicked, the panel closes and the toast stays @phone', async ({
  page,
}) => {
  await signUp(page);
  const id = await account(page, 'Konto codzienne');
  await spend(page, id, 'Kawa');
  const loan = await page.request.post('/api/loans', {
    data: {
      name: 'Mieszkanie',
      amount: 300000,
      firstDue: '2024-01-15',
      months: 360,
      rate: 7.2,
      kind: 'equal',
    },
  });
  expect(loan.ok(), await loan.text()).toBe(true);

  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Szczegóły: Kawa' }).click();
  const panel = page.getByRole('dialog', { name: 'Transakcja' });
  await panel.getByText('To rata kredytu?').click();
  await panel.getByLabel('Kredyt').selectOption({ label: 'Mieszkanie' });
  await panel.getByRole('button', { name: 'Wskaż jako ratę' }).click();
  await answered(page, 'Zapisane. Transakcja jest ratą kredytu.');
  await expect(panel.getByTestId('toast')).toBeVisible();

  await toast(page).click({ position: { x: 30, y: 10 } });
  await panel.locator('header').getByRole('button', { name: 'Zamknij' }).click();
  await expect(panel).toBeHidden();
  await expect(toast(page)).toBeVisible();
  await toast(page).getByRole('button', { name: 'Zamknij' }).click();
  await expect(toast(page)).toBeHidden();
});

test('the screens answer a save with a toast', async ({ page }) => {
  await signUp(page);
  const id = await account(page, 'Rachunki');
  await spend(page, id, 'Kawa');

  await saveBalance(page);
  await answered(page, 'Saldo zapisane.');

  await page.goto('/transactions');
  await page.getByRole('button', { name: 'Szczegóły: Kawa' }).click();
  const panel = page.getByRole('dialog', { name: 'Transakcja' });
  await panel.getByRole('button', { name: say('pl', 'transactions.remove'), exact: true }).click();
  await panel.getByRole('button', { name: 'Usuń na pewno' }).click();
  await answered(page, say('pl', 'transactions.removed'));

  await page.goto('/bills');
  await page.getByRole('button', { name: 'Dodaj stałą płatność' }).first().click();
  const bill = page.getByRole('dialog');
  await bill.getByLabel('Nazwa').fill('Czynsz');
  await bill.getByRole('textbox', { name: 'Kwota' }).fill('820');
  await bill.getByLabel('Następna płatność').fill(today);
  await bill.getByRole('button', { name: 'Dodaj' }).click();
  await answered(page, 'Czynsz jest na liście stałych płatności.');

  await page.goto('/savings?method=jars');
  await page.getByTestId('preview').getByRole('button', { name: 'Włącz dodatek' }).click();
  await page.goto('/savings/jars');
  await page.locator('ui-empty').getByRole('button', { name: 'Dodaj skarbonkę' }).click();
  const jar = page.getByRole('dialog', { name: 'Nowa skarbonka' });
  await jar.getByLabel('Na co').fill('Rower');
  await jar.getByLabel('Cel').fill('2400');
  await jar.getByRole('button', { name: 'Dodaj skarbonkę' }).click();
  await answered(page, 'Skarbonka Rower dodana.');

  const deposit = await page.request.post('/api/deposits', {
    data: {
      bank: 'Bank Przykładowy',
      amount: 1000,
      rate: 5,
      startOn: '2024-01-15',
      months: 12,
      capitalization: 'end',
      owner: 'shared',
    },
  });
  expect(deposit.ok(), await deposit.text()).toBe(true);
  const { id: d } = await deposit.json();
  const end = await page.request.post(`/api/deposits/${d}/end`, {
    data: { outcome: 'paid', closedOn: '2025-01-15', received: 1050 },
  });
  expect(end.ok(), await end.text()).toBe(true);
  await page.goto(`/accounts/deposits/${d}`);
  await page.getByTestId('reopen').click();
  await answered(page, 'Lokata znów jest otwarta.');
});

/** Copies of a real toast in every kind, so axe reads each of them on its colours. */
async function everyKind(page: Page): Promise<Locator> {
  await expect(toast(page)).toBeVisible();
  await toast(page).evaluate((real) => {
    const box = document.createElement('div');
    box.dataset['kinds'] = '';
    box.style.cssText =
      'position: fixed; inset: 200px 16px auto auto; display: grid; gap: 12px; z-index: 2000';
    for (const kind of ['success', 'info', 'warning', 'error']) {
      const copy = real.cloneNode(true) as HTMLElement;
      copy.className = kind;
      copy.removeAttribute('data-testid');
      box.append(copy);
    }
    real.closest('.cdk-overlay-container')!.append(box);
  });
  return page.locator('[data-kinds]');
}

for (const lang of ['pl', 'en'] as const) {
  test(`axe finds nothing in a toast of any kind, ${lang}`, async ({ browser, baseURL }) => {
    const context = await browserIn(browser, baseURL!, [lang === 'pl' ? 'pl-PL' : 'en-US']);
    const page = await context.newPage();
    await signUp(page);
    await account(page, 'Rachunki');
    await saveBalance(page, lang);
    await expect(toast(page)).toContainText(say(lang, 'transactions.balanceSaved'));
    await expect(toast(page).getByRole('button', { name: say(lang, 'ui.close') })).toBeVisible();
    const kinds = await everyKind(page);
    const backgrounds = await kinds
      .locator('ui-toast')
      .evaluateAll((all) => all.map((t) => getComputedStyle(t).backgroundColor));
    expect(new Set(backgrounds).size).toBe(4);
    const { violations } = await new AxeBuilder({ page }).include('.cdk-overlay-container').analyze();
    expect(violations).toEqual([]);
    await context.close();
  });
}

test('with less motion the toast comes without a move', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, locale: 'pl-PL', reducedMotion: 'reduce' });
  const page = await context.newPage();
  await signUp(page);
  await account(page, 'Rachunki');
  await saveBalance(page);
  await expect(toast(page)).toBeVisible();
  await expect(page.locator('.mat-snack-bar-container-animations-enabled')).toHaveCount(0);
  await context.close();
});
