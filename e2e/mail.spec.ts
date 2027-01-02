import { expect, type Page, test } from '@playwright/test';
import { FakeImap } from '../apps/api/src/testing/imap-server';
import { writeMail } from '../apps/api/src/testing/mail';
import { bombPdf, writePdf, xtbConfirmation } from '../apps/api/src/testing/pdf';
import { mbankFile, signUp, sql } from './helpers';

const LOGIN = { username: 'ola@example.com', password: 'haslo-aplikacji' };
const PDF_PASSWORD = 'pdf-haslo-123';

function fillInbox(imap: FakeImap) {
  const statement = mbankFile([
    ['2026-12-03', 'Zakupy spożywcze', 'Sklep Przykład', -87.45],
    ['2026-12-05', 'Wynagrodzenie', 'Firma Przykład', 5200],
  ]);
  const csv = { name: 'wyciag-grudzien.csv', type: 'text/csv', data: statement.buffer };
  const pdf = (lines: string[], password?: string, name = 'potwierdzenie.pdf') => ({
    name,
    type: 'application/pdf',
    data: writePdf(lines, password),
  });
  imap.add(
    writeMail({
      from: 'mBank <wyciagi@bank.example>',
      subject: 'Wyciąg za grudzień',
      messageId: '<w1@bank.example>',
      files: [csv],
    }),
  );
  imap.add(
    writeMail({
      from: 'mBank <wyciagi@bank.example>',
      subject: 'Wyciąg za grudzień',
      messageId: '<w1@bank.example>',
      files: [csv],
    }),
  );
  imap.add(
    writeMail({
      from: 'XTB <potwierdzenia@xtb.example>',
      subject: 'Potwierdzenie transakcji z 17.12.2026',
      files: [
        pdf(
          xtbConfirmation({
            order: '9001',
            symbol: 'PKN.PL',
            time: '17.12.2026 10:14:03',
            quantity: '12',
            price: '64,30',
            value: '771,60',
          }),
        ),
      ],
    }),
  );
  imap.add(
    writeMail({
      from: 'XTB <potwierdzenia@xtb.example>',
      subject: 'Potwierdzenie transakcji z 18.12.2026',
      files: [
        pdf(
          xtbConfirmation({
            order: '9002',
            symbol: 'CDR.PL',
            time: '18.12.2026 11:02:00',
            quantity: '3',
            price: '210,00',
            value: '630,00',
          }),
          PDF_PASSWORD,
          'potwierdzenie-hasło.pdf',
        ),
      ],
    }),
  );
  imap.add(
    writeMail({ from: 'XTB <newsletter@xtb.example>', subject: 'Newsletter: kalendarz dywidend 2027' }),
  );
  imap.add(
    writeMail({
      from: 'XTB <potwierdzenia@xtb.example>',
      subject: 'Zestawienie operacji za listopad',
      files: [pdf(['Zestawienie operacji za listopad 2026', 'Strona 1 z 1'], undefined, 'zestawienie.pdf')],
    }),
  );
  imap.add(writeMail({ from: 'obcy@example.org', subject: 'Pilna faktura', files: [csv] }));
}

async function connect(page: Page, port: number, count = 7) {
  const box = page.locator('app-mail-box');
  await box.getByLabel('Serwer IMAP').fill('127.0.0.1');
  await box.getByText('Szyfrowanie TLS').click();
  await expect(box.getByLabel('Port')).toHaveValue('143');
  await box.getByLabel('Port').fill(String(port));
  await box.getByLabel('Login').fill(LOGIN.username);
  await box.getByLabel('Hasło', { exact: true }).fill(LOGIN.password);
  await box.getByLabel('Dozwoleni nadawcy').fill('bank.example\nxtb.example');
  await box.getByRole('button', { name: 'Sprawdź połączenie' }).click();
  await expect(box.getByText(`Połączenie działa. W folderze jest ${count} maili.`)).toBeVisible();
  await box.getByRole('button', { name: 'Zapisz' }).click();
  await expect(box.getByText('Skrzynka zapisana.')).toBeVisible();
}

/** The usual inbox and 20 newsletters, a day apart, so the list has two pages. */
async function fullInbox(page: Page) {
  const imap = new FakeImap(LOGIN.username, LOGIN.password);
  const port = await imap.start();
  fillInbox(imap);
  for (let i = 1; i <= 20; i++)
    imap.add(
      writeMail({
        from: 'XTB <newsletter@xtb.example>',
        subject: `Biuletyn ${String(i).padStart(2, '0')}`,
        date: new Date(Date.now() - i * 86_400_000),
      }),
    );
  await signUp(page);
  await page.goto('/import?source=mail');
  await connect(page, port, 27);
  const list = page.locator('app-mail-messages');
  await list.getByRole('button', { name: 'Sprawdź teraz' }).click();
  await expect(list.getByText('Nowe maile: 27.')).toBeVisible();
  return { imap, list, rows: list.locator('tbody tr') };
}

const row = (page: Page, subject: string) => page.locator('app-mail-messages tr', { hasText: subject });

test('mail from the bank and the broker lands in OpenFiorino @phone', async ({ page }) => {
  const imap = new FakeImap(LOGIN.username, LOGIN.password);
  const port = await imap.start();
  fillInbox(imap);
  await signUp(page);
  await page.goto('/import?source=mail');
  await connect(page, port);

  const list = page.locator('app-mail-messages');
  await list.getByRole('button', { name: 'Sprawdź teraz' }).click();
  await expect(list.getByText('Nowe maile: 7.')).toBeVisible();
  await expect(row(page, 'Wyciąg za grudzień').filter({ hasText: 'Dopisano' })).toHaveCount(1);
  await expect(row(page, 'Wyciąg za grudzień').filter({ hasText: 'Już było' })).toHaveCount(1);
  await expect(row(page, '17.12.2026')).toContainText('Dopisano');
  await expect(row(page, '18.12.2026')).toContainText('Czeka na hasło');
  await expect(row(page, 'Newsletter')).toContainText('Pominięty');
  await expect(row(page, 'Zestawienie operacji')).toContainText('Nie rozpoznano');
  await expect(row(page, 'Pilna faktura')).toContainText('Odrzucony');

  const vault = page.locator('app-pdf-vault');
  await vault.getByLabel('Nazwa').fill('XTB');
  await vault.getByLabel('Nadawca').fill('xtb.example');
  await vault.getByLabel('Hasło do PDF').fill(PDF_PASSWORD);
  await vault.getByRole('button', { name: 'Dodaj hasło' }).click();
  await expect(vault.getByText('Hasło zapisane w sejfie.')).toBeVisible();
  await expect(vault.getByLabel('Hasło do PDF')).toHaveValue('');

  await list.getByRole('button', { name: 'Sprawdź teraz' }).click();
  await expect(row(page, '18.12.2026')).toContainText('Dopisano');

  const ops = await (await page.request.get('/api/investments/operations')).json();
  expect(ops.items.map((o: { quantity: number }) => o.quantity).sort()).toEqual([12, 3]);
  const fromMail = await (await page.request.get('/api/investments/operations?source=mail')).json();
  expect(fromMail.total).toBe(2);
  await page.goto('/investments/operations');
  await page.locator('app-operations-table .open').first().click();
  await expect(page.getByRole('dialog').getByText('Z maila', { exact: true })).toBeVisible();
  const tx = await (await page.request.get('/api/bank/transactions')).json();
  expect(tx.total).toBe(2);
  expect(imap.commands.every((c) => /^(EXAMINE|UID SEARCH|UID FETCH|LOGOUT)/i.test(c))).toBe(true);
  expect(imap.commands.filter((c) => /UID FETCH \d+ \(UID BODY/.test(c)).length).toBeGreaterThan(0);
  expect(imap.commands.some((c) => /FETCH.*BODY\[\]/.test(c))).toBe(false);
  await imap.stop();
});

test('a password in the vault is changed without showing the old one, and removed after a second click @phone', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/import?source=mail');
  const vault = page.locator('app-pdf-vault');
  await vault.getByLabel('Nazwa').fill('XTB');
  await vault.getByLabel('Hasło do PDF').fill(PDF_PASSWORD);
  await vault.getByRole('button', { name: 'Dodaj hasło' }).click();
  const saved = vault.getByRole('row', { name: /XTB/ });
  await expect(saved).toContainText('każdy');
  const [{ id }] = await (await page.request.get('/api/mail/passwords')).json();
  const secret = async () =>
    (await sql('SELECT password_secret FROM pdf_passwords WHERE id = $1', [id]))[0]['password_secret'];
  const before = await secret();

  await saved.getByRole('button', { name: 'Zmień hasło XTB' }).click();
  const dialog = page.getByRole('dialog', { name: 'Zmień hasło XTB' });
  await expect(dialog.getByLabel('Nowe hasło do PDF')).toHaveValue('');
  await dialog.getByLabel('Nazwa').fill('XTB potwierdzenia');
  await dialog.getByLabel('Nadawca').fill('xtb.example');
  await dialog.getByRole('button', { name: 'Zapisz' }).click();
  await expect(dialog).toBeHidden();
  await expect(vault.getByRole('row', { name: /XTB potwierdzenia/ })).toContainText('xtb.example');
  expect(await secret()).toBe(before);

  await vault.getByRole('button', { name: 'Zmień hasło XTB potwierdzenia' }).click();
  await page.getByLabel('Nowe hasło do PDF').fill('inne-haslo-456');
  await page.getByRole('dialog').getByRole('button', { name: 'Zapisz' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await secret()).not.toBe(before);

  await vault.getByRole('button', { name: 'Usuń hasło XTB potwierdzenia' }).click();
  await vault.getByRole('button', { name: 'Usuń hasło XTB potwierdzenia' }).click();
  await expect(vault.getByRole('row')).toHaveCount(0);
  expect(await (await page.request.get('/api/mail/passwords')).json()).toEqual([]);
});

test('a PDF that unpacks past the limit is refused and the next mail still lands', async ({ page }) => {
  const imap = new FakeImap(LOGIN.username, LOGIN.password);
  const port = await imap.start();
  const from = 'XTB <potwierdzenia@xtb.example>';
  const bomb = { name: 'bomba.pdf', type: 'application/pdf', data: bombPdf(1024 * 1024 * 1024) };
  imap.add(writeMail({ from, subject: 'Potwierdzenie z bombą', files: [bomb] }));
  const confirmation = xtbConfirmation({
    order: '9101',
    symbol: 'PKO.PL',
    time: '19.12.2026 09:30:00',
    quantity: '5',
    price: '58,10',
    value: '290,50',
  });
  imap.add(
    writeMail({
      from,
      subject: 'Potwierdzenie transakcji z 19.12.2026',
      files: [{ name: 'potwierdzenie.pdf', type: 'application/pdf', data: writePdf(confirmation) }],
    }),
  );
  await signUp(page);
  const box = { host: '127.0.0.1', port, tls: false, ...LOGIN, folder: 'INBOX', senders: ['xtb.example'] };
  expect((await page.request.put('/api/mail/mailbox', { data: box })).status()).toBe(200);
  expect((await page.request.post('/api/mail/check')).status()).toBe(200);

  await page.goto('/import?source=mail');
  await expect(row(page, 'bombą')).toContainText('Błąd');
  await expect(row(page, 'bombą')).toContainText('bomba.pdf: PDF zajmuje przy czytaniu ponad 256 MB pamięci');
  await expect(row(page, '19.12.2026')).toContainText('Dopisano');
  const ops = await (await page.request.get('/api/investments/operations?source=mail')).json();
  expect(ops.total).toBe(1);
  await imap.stop();
});

test('secrets never come back from the server', async ({ page }) => {
  const imap = new FakeImap(LOGIN.username, LOGIN.password);
  const port = await imap.start();
  await signUp(page);
  const box = { host: '127.0.0.1', port, tls: false, ...LOGIN, folder: 'INBOX', senders: ['xtb.example'] };
  expect((await page.request.put('/api/mail/mailbox', { data: box })).status()).toBe(200);
  const added = await page.request.post('/api/mail/passwords', {
    data: { name: 'XTB', sender: 'xtb.example', password: PDF_PASSWORD },
  });
  expect(added.status()).toBe(201);
  const { id } = await added.json();
  expect(
    (
      await page.request.patch(`/api/mail/passwords/${id}`, { data: { password: `${PDF_PASSWORD}-2` } })
    ).status(),
  ).toBe(204);
  imap.add(writeMail({ from: 'a@xtb.example', subject: 'Bez załącznika' }));
  expect((await page.request.post('/api/mail/check')).status()).toBe(200);

  const bodies = await Promise.all(
    ['mail', 'mail/messages', 'mail/passwords', 'account/export'].map(async (u) =>
      (await page.request.get(`/api/${u}`)).text(),
    ),
  );
  for (const body of bodies) {
    expect(body).not.toContain(LOGIN.password);
    expect(body).not.toContain(PDF_PASSWORD);
    expect(body).not.toContain('v1:');
    expect(body).not.toContain('_secret');
  }
  const [stored] = await sql<{ secret: string }>(
    `SELECT m.password_secret AS secret FROM mailboxes m JOIN users u ON u.id = m.user_id
     WHERE m.port = $1`,
    [port],
  );
  expect(stored.secret.startsWith('v1:')).toBe(true);
  expect(stored.secret).not.toContain(LOGIN.password);
  await imap.stop();
});

test('the mailbox form cannot reach the server network unless the administrator allows it', async ({
  page,
}) => {
  await signUp(page);
  const box = { port: 143, tls: false, ...LOGIN, folder: 'INBOX', senders: ['xtb.example'] };
  for (const host of ['10.0.0.1', '192.168.1.1', '169.254.169.254', '[::1]', '172.16.5.5']) {
    for (const url of ['mail/test', 'mail/mailbox']) {
      const r = await page.request[url === 'mail/test' ? 'post' : 'put'](`/api/${url}`, {
        data: { ...box, host },
      });
      expect(r.status(), `${url} ${host}`).toBe(400);
      expect((await r.json()).message, host).toMatch(/sieci wewnętrznej/);
    }
  }
  expect((await (await page.request.get('/api/mail')).json()).mailbox).toBeNull();

  await page.goto('/import?source=mail');
  const form = page.locator('app-mail-box');
  await form.getByLabel('Serwer IMAP').fill('10.0.0.1');
  await form.getByLabel('Login').fill(LOGIN.username);
  await form.getByLabel('Hasło', { exact: true }).fill(LOGIN.password);
  await form.getByLabel('Dozwoleni nadawcy').fill('xtb.example');
  await form.getByRole('button', { name: 'Sprawdź połączenie' }).click();
  await expect(form.getByText(/sieci wewnętrznej/).first()).toBeVisible();
});

test('the list of mails searches, filters, sorts and turns pages, and a reload keeps the choices', async ({
  page,
}) => {
  const { imap, list, rows } = await fullInbox(page);
  await expect(rows).toHaveCount(20);
  await list.getByRole('button', { name: 'Następna strona' }).click();
  await expect(rows).toHaveCount(7);

  await list.getByRole('button', { name: /^Filtry/ }).click();
  await list.getByLabel('Status').selectOption({ label: 'Pominięty' });
  await expect(rows).toHaveCount(20);
  await expect(rows.filter({ hasNotText: 'Pominięty' })).toHaveCount(0);
  await list.getByRole('searchbox', { name: 'Szukaj maili' }).fill('Biuletyn 1');
  await expect(rows).toHaveCount(11);
  await expect(rows.first()).toContainText('Biuletyn 01');
  await list.getByRole('columnheader', { name: 'Wysłany' }).getByRole('button').click();
  await expect(page).toHaveURL(/sort=received/);
  await expect(rows.first()).toContainText('Biuletyn 19');
  await expect(page).toHaveURL(/status=skipped/);

  await page.reload();
  await expect(rows.first()).toContainText('Biuletyn 19');
  await expect(rows).toHaveCount(11);
  await expect(list.getByRole('searchbox', { name: 'Szukaj maili' })).toHaveValue('Biuletyn 1');
  await expect(list.getByRole('button', { name: 'Filtry (1)' })).toBeVisible();
  await expect(list.getByRole('columnheader', { name: 'Wysłany' })).toHaveAttribute('aria-sort', 'ascending');
  await imap.stop();
});

test('"Sprawdź teraz" keeps the rows that did not change and does not scroll the page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  const { imap, list, rows } = await fullInbox(page);
  await expect(rows).toHaveCount(20);
  const check = list.getByRole('button', { name: 'Sprawdź teraz' });
  await check.evaluate((b) => scrollTo(0, b.getBoundingClientRect().top + scrollY - 100));
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(0);
  const shown = await Promise.all([0, 5, 19].map((i) => rows.nth(i).elementHandle()));
  await check.click();
  await expect(list.getByText('Nie ma nowych maili.')).toBeVisible();
  await expect(check).toBeEnabled();
  for (const r of shown) expect(await r!.evaluate((e) => e.isConnected)).toBe(true);
  expect(await page.evaluate(() => scrollY)).toBe(before);
  await imap.stop();
});
