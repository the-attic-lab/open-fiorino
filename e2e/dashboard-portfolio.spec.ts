import { expect, type Page, test } from '@playwright/test';
import {
  joinHousehold,
  mbankFile,
  noSidewaysScroll,
  setLevel,
  signUp,
  upload,
  uploadBank,
  xtbFile,
} from './helpers';

/** The card of investments on the dashboard, against the screen of Investments it speaks for. */
const settled = (page: Page) =>
  expect
    .poll(async () => (await (await page.request.get('/api/investments/portfolio')).json()).syncing, {
      timeout: 20_000,
    })
    .toBe(false);

/** A home with a purchase on a bank account and shares bought in 2024 at a broker. */
async function investor(page: Page, symbol = 'AAA.PL') {
  await signUp(page);
  await uploadBank(
    page.request,
    mbankFile([[`${new Date().toISOString().slice(0, 7)}-01`, 'BIEDRONKA', '', -50, 900]]),
  );
  const answer = await upload(
    page.request,
    xtbFile([
      ['Deposit', null, '2024-01-02T08:00:00', 5000, 'Blik'],
      ['Stock purchase', symbol, '2024-01-02T10:00:00', -1000, 'OPEN BUY 10 @ 100.00'],
    ]),
  );
  expect(answer.ok()).toBe(true);
  await settled(page);
  return (await answer.json()).accountId as number;
}

/** `+1 234,56 zł` → 1234.56 */
const amountOf = (text: string) =>
  Number(
    text
      .replace(/−/g, '-')
      .replace(/[^\d,+-]/g, '')
      .replace(',', '.'),
  );
const flat = (text: string) => text.replace(/\s/g, ' ').trim();
const order = (page: Page) =>
  page.locator('.cards ui-card').evaluateAll((cards) => cards.map((c) => c.getAttribute('data-testid')));
/** A day of the coming week, for a payment ahead. */
const soon = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

test('the value, the last session and the whole result are those of Investments @phone', async ({ page }) => {
  await investor(page);
  await page.goto('/dashboard');
  const card = page.getByTestId('portfolio');
  await expect(card.getByTestId('value')).toHaveText(/\d/);
  const value = amountOf((await card.getByTestId('value').textContent())!);
  const session = card.getByTestId('session');
  const sessionAmount = amountOf((await session.locator('strong').textContent())!);
  const sessionNote = flat((await session.locator('.meta').textContent())!);
  const result = card.getByTestId('result');
  const resultAmount = amountOf((await result.locator('strong').textContent())!);
  const resultNote = flat((await result.locator('.meta').textContent())!);
  await expect(card.getByTestId('month')).toBeVisible();
  expect(value).toBeGreaterThan(0);

  await page.goto('/investments');
  const stat = (label: string) => page.locator('ui-stat', { hasText: label });
  await expect(stat('Wartość dziś')).toBeVisible();
  expect(Math.round(amountOf(await stat('Wartość dziś').locator('strong').innerText()))).toBe(value);
  const last = stat('Ostatnia sesja');
  expect(Math.round(amountOf(await last.locator('strong').innerText()))).toBe(sessionAmount);
  expect(flat(await last.locator('.meta').innerText())).toBe(sessionNote);
  const big = page.locator('app-result-chart ui-big-number');
  expect(amountOf(await big.locator('.big').innerText())).toBe(resultAmount);
  expect(flat(await big.locator('ui-pill').innerText())).toBe(resultNote);
  await expect(big.locator('.note')).toContainText(/^z /);
});

test('the card opens Investments by a tap anywhere and by the keyboard @phone', async ({ page }) => {
  await investor(page);
  await page.goto('/dashboard');
  const card = page.getByTestId('portfolio');
  await card.click();
  await expect(page).toHaveURL(/\/investments$/);
  await page.goBack();
  const link = card.getByRole('link', { name: 'Inwestycje' });
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/investments$/);
});

test('a fresh import without quotes shows no invented zero and says while prices load', async ({ page }) => {
  await investor(page, 'BRAK.PL');
  // Prices of other tests may be syncing on the shared server, and the page keeps the first answer.
  await expect(async () => {
    const answer = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/dashboard');
    await page.goto('/dashboard');
    expect((await (await answer).json()).investments.syncing).toBe(false);
  }).toPass();
  const card = page.getByTestId('portfolio');
  await expect(card.getByTestId('value')).not.toHaveText(/^0\szł$/);
  await expect(card.locator('ui-stat')).toHaveCount(0);
  await expect(card).not.toContainText(/(?<![\d\u00a0\u202f])0\szł/);
  await expect(card.getByRole('status')).toHaveCount(0);

  await page.route('**/api/dashboard?**', async (route) => {
    const answer = await route.fetch();
    const d = await answer.json();
    d.investments.syncing = true;
    await route.fulfill({ response: answer, json: d });
  });
  await page.reload();
  await expect(card.getByRole('status')).toHaveText('Pobieram ceny. Liczby uzupełnią się za chwilę.');
  await expect(card.locator('ui-stat')).toHaveCount(0);
});

test('a person who sees only the value of the account gets the value alone', async ({ page, browser }) => {
  const account = await investor(page);
  const { householdId } = await (await page.request.get('/api/auth/me')).json();
  const other = await browser.newPage();
  await signUp(other);
  const id = await joinHousehold(other, householdId, 'importer');
  await setLevel(id, 'broker', account, 'balance');
  const owner = (await (await page.request.get('/api/dashboard')).json()).investments;
  const seen = (await (await other.request.get('/api/dashboard')).json()).investments;
  expect(seen).toMatchObject({ value: owner.value, session: null, result: null, change: null });

  await other.goto('/dashboard');
  const card = other.getByTestId('portfolio');
  await expect(card.getByTestId('value')).toBeVisible();
  await expect(card.locator('ui-stat')).toHaveCount(0);
  await expect(card.locator('ui-spark')).toHaveCount(0);
  await expect(card).not.toContainText(/Wynik|sesja|W tym miesiącu/);
  await other.close();
});

test('no card without brokerage accounts or with investing off; what changed only with accounts or loans', async ({
  page,
  browser,
}) => {
  await signUp(page);
  await uploadBank(
    page.request,
    mbankFile([[`${new Date().toISOString().slice(0, 7)}-01`, 'BIEDRONKA', '', -50, 900]]),
  );
  await page.goto('/dashboard');
  await expect(page.getByTestId('changes')).toBeVisible();
  await expect(page.getByTestId('changes').getByRole('listitem')).toHaveCount(1);
  await expect(page.getByTestId('portfolio')).toHaveCount(0);

  const broker = await browser.newPage();
  await signUp(broker);
  await upload(
    broker.request,
    xtbFile([['Stock purchase', 'AAA.PL', '2024-01-02T10:00:00', -1000, 'OPEN BUY 10 @ 100']]),
  );
  await settled(broker);
  await broker.goto('/dashboard');
  await expect(broker.getByTestId('portfolio')).toBeVisible();
  await expect(broker.getByTestId('changes')).toHaveCount(0);
  await broker.request.patch('/api/layout/features', { data: { investing: false } });
  await broker.reload();
  await expect(broker.getByTestId('budget')).toBeVisible();
  await expect(broker.getByTestId('portfolio')).toHaveCount(0);
  await broker.close();
});

test('the card stands under the first one on a phone, and across below both columns on a computer', async ({
  page,
}) => {
  await investor(page);
  await page.request.post('/api/bills', {
    data: { name: 'Czynsz', anchor: soon, amount: 780, cycle: 'monthly' },
  });
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard');
  await expect(page.getByTestId('ahead')).toBeVisible();
  expect(await order(page)).toEqual(['budget', 'portfolio', 'todo', 'ahead', 'changes']);
  const [budget, portfolio, todo] = [await box('budget'), await box('portfolio'), await box('todo')];
  expect(portfolio.y).toBeGreaterThan(budget.y + budget.height);
  expect(todo.y).toBeGreaterThan(portfolio.y + portfolio.height);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(async () => (await box('todo')).x).toBeGreaterThan((await box('budget')).x + 100);
  const [b, t, a, p] = [await box('budget'), await box('todo'), await box('ahead'), await box('portfolio')];
  expect(Math.abs(t.y - b.y)).toBeLessThan(2);
  expect(a.x).toBe(t.x);
  expect(p.y).toBeGreaterThan(Math.max(b.y + b.height, a.y + a.height));
  expect(p.x).toBe(b.x);
  expect(p.width).toBeGreaterThan(b.width + t.width);
  await noSidewaysScroll(page);
});

test('the card is hidden and moved in Dostosuj, and stays so after a reload', async ({ page }) => {
  await investor(page);
  await page.goto('/dashboard?customize=1');
  const arrange = page.getByTestId('arrange');
  await arrange.getByRole('checkbox', { name: 'Inwestycje' }).uncheck();
  await expect(page.getByTestId('portfolio')).toHaveCount(0);
  await expect
    .poll(async () => (await (await page.request.get('/api/layout')).json()).dashboard?.hidden)
    .toContain('portfolio');
  await page.reload();
  await expect(page.getByTestId('budget')).toBeVisible();
  await expect(page.getByTestId('portfolio')).toHaveCount(0);

  await arrange.getByRole('checkbox', { name: 'Inwestycje' }).check();
  await arrange.getByRole('button', { name: 'Przesuń wyżej: Inwestycje' }).click();
  await expect(arrange.locator('[aria-live]')).toHaveText('Inwestycje: miejsce 1 z 6.');
  await expect
    .poll(async () => (await (await page.request.get('/api/layout')).json()).dashboard?.order?.[0])
    .toBe('portfolio');
  await page.reload();
  await expect.poll(() => order(page)).toEqual(['portfolio', 'budget', 'todo', 'changes']);
});

test('looks whole at 1280 and 390 px with a loss and an amount of seven digits', async ({ page }) => {
  await investor(page);
  await page.route('**/api/dashboard?**', async (route) => {
    const answer = await route.fetch();
    const d = await answer.json();
    Object.assign(d.investments, {
      value: 1_234_567.89,
      change: -12_345.6,
      session: { date: '2026-12-23', change: -23_456.7, pct: -0.0187 },
      result: { amount: -234_567.8, share: -0.1598 },
    });
    await route.fulfill({ response: answer, json: d });
  });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/dashboard');
    const card = page.getByTestId('portfolio');
    await expect(card.getByTestId('value')).toHaveText(/^1\s234\s568\szł$/);
    await expect(card.getByTestId('result')).toContainText(/−234\s568\szł/);
    await expect(card.getByTestId('result')).toContainText('−16,0%');
    const cut = await card.evaluate((c) => {
      const edge = c.getBoundingClientRect();
      return [...c.querySelectorAll('strong, .meta, .label, ui-spark')]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return e.scrollWidth > e.clientWidth + 1 || r.right > edge.right + 0.5 || r.left < edge.left - 0.5;
        })
        .map((e) => e.textContent);
    });
    expect(cut, `@${width}`).toEqual([]);
    // The value stays smaller than the number of "Do wydania".
    const size = (l: string) =>
      page
        .locator(l)
        .first()
        .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(await size('[data-testid=portfolio] [data-testid=value]')).toBeLessThan(
      await size('[data-testid=budget] .big'),
    );
    await noSidewaysScroll(page);
  }
});
