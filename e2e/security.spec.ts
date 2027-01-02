import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { FakeImap } from '../apps/api/src/testing/imap-server';
import { writeMail } from '../apps/api/src/testing/mail';
import {
  ADMIN,
  apiToken,
  inYears,
  joinHousehold,
  mbankFile,
  mcp,
  signUp,
  sql,
  upload,
  uploadBank,
  xtbFile,
} from './helpers';
import { onDay } from './on-day';

/** Limits of IKE are checked for 2026 (apps/api/src/tax). */
const inTaxYear = onDay('2026-12-20');

// Login, roles and ids of another household on every route: access-map.spec.ts.

test('the mailbox and PDF passwords of one user stay theirs', async ({ browser }) => {
  const imap = new FakeImap();
  const port = await imap.start();
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const box = {
    host: '127.0.0.1',
    port,
    tls: false,
    username: 'ola@example.com',
    password: 'haslo-aplikacji',
    folder: 'INBOX',
    senders: ['bank.example'],
  };
  expect((await a.request.put('/api/mail/mailbox', { data: box })).status()).toBe(200);
  imap.add(writeMail({ from: 'news@bank.example', subject: 'Newsletter' }));
  expect((await a.request.post('/api/mail/check')).status()).toBe(200);
  const { id } = await (
    await a.request.post('/api/mail/passwords', { data: { name: 'Bank', password: 'pdf-1' } })
  ).json();

  expect((await (await b.request.get('/api/mail')).json()).mailbox).toBeNull();
  expect((await (await b.request.get('/api/mail/messages')).json()).total).toBe(0);
  expect(await (await b.request.get('/api/mail/passwords')).json()).toEqual([]);
  expect((await b.request.patch(`/api/mail/passwords/${id}`, { data: { name: 'Moje' } })).status()).toBe(404);
  expect((await b.request.delete(`/api/mail/passwords/${id}`)).status()).toBe(404);
  expect((await b.request.post('/api/mail/check')).status()).toBe(404);
  const tried = await b.request.post('/api/mail/test', { data: { ...box, password: undefined } });
  expect(tried.status()).toBe(400);
  expect((await (await a.request.get('/api/mail/messages')).json()).total).toBe(1);
  await a.close();
  await b.close();
  await imap.stop();
});

test('the search of one household finds nothing of another', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  await uploadBank(a.request, mbankFile([['2026-12-01', 'Kino Luna', '', -5]]));
  await upload(
    a.request,
    xtbFile([['Stock purchase', 'AAA.PL', '2024-01-02T10:00:00', -100, 'OPEN BUY 1 @ 100']]),
  );
  await a.request.post('/api/envelopes', {
    data: { month: '2026-12', name: 'Kino Luna', amount: 10 },
  });
  await a.request.post('/api/loans', {
    data: { name: 'Kino Luna', amount: 1000, firstDue: '2024-01-15', months: 12, rate: 5, kind: 'equal' },
  });
  await a.request.post('/api/bank/accounts', { data: { name: 'Kino Luna' } });
  const empty = { transactions: [], instruments: [], envelopes: [], loans: [], accounts: [], deposits: [] };
  expect(await (await b.request.get('/api/search?q=kino luna')).json()).toEqual(empty);
  expect(await (await b.request.get('/api/search?q=AAA')).json()).toEqual(empty);
  const own = await (await a.request.get('/api/search?q=kino luna')).json();
  expect([own.transactions.length, own.envelopes.length, own.loans.length, own.accounts.length]).toEqual([
    1, 1, 1, 1,
  ]);
  expect((await a.request.get('/api/search?q=AAA')).ok()).toBe(true);
  expect((await (await a.request.get('/api/search?q=AAA')).json()).instruments).toHaveLength(1);
  expect((await a.request.get('/api/search?q=k')).status()).toBe(400);
  await a.close();
  await b.close();
});

test('one household cannot see or change the people and levels of another', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const me = await (await a.request.get('/api/auth/me')).json();
  const account = (await (await uploadBank(a.request, mbankFile([['2026-12-01', 'Zakupy', '', -5]]))).json())
    .accountId;
  const invite = await (
    await a.request.post('/api/household/invites', { data: { email: 'gosc@example.com', role: 'viewer' } })
  ).json();
  const r = b.request;
  expect((await (await r.get('/api/household')).json()).people).toHaveLength(1);
  expect((await (await r.get('/api/household/visibility')).json()).accounts).toEqual([]);
  expect((await r.get(`/api/household/members/${me.id}/preview`)).status()).toBe(404);
  expect((await r.patch(`/api/household/members/${me.id}`, { data: { role: 'viewer' } })).status()).toBe(404);
  expect((await r.post(`/api/household/members/${me.id}/revoke`)).status()).toBe(404);
  expect((await r.post(`/api/household/members/${me.id}/restore`)).status()).toBe(404);
  expect((await r.delete(`/api/household/invites/${invite.id}`)).status()).toBe(404);
  expect((await r.put('/api/household/whose', { data: { whose: me.id } })).status()).toBe(404);
  const level = { kind: 'bank', id: account, userId: me.id, level: 'hidden' };
  expect((await r.put('/api/household/visibility', { data: level })).status()).toBe(404);
  expect((await (await a.request.get('/api/auth/me')).json()).role).toBe('owner');
  await a.close();
  await b.close();
});

test('the page of the server opens to whoever runs it and tells nothing of the people', async ({
  browser,
  playwright,
  baseURL,
}) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  const { email } = await signUp(a);
  await signUp(b);
  await joinHousehold(b, (await (await a.request.get('/api/auth/me')).json()).householdId, 'viewer');
  const routes = ['/api/admin', '/api/admin/system', '/api/admin/leaving'];
  for (const p of [a, b])
    for (const url of routes) {
      const r = await p.request.get(url);
      expect(r.status(), url).toBe(403);
      expect((await r.json()).code).toBe('common.serverAdminsOnly');
    }
  const admin = await playwright.request.newContext({ baseURL });
  await admin.post('/api/auth/login', { data: ADMIN });
  for (const url of routes) {
    const r = await admin.get(url);
    expect(r.status(), url).toBe(200);
    expect(await r.text()).not.toMatch(new RegExp(`${email}|@example\\.com|"(name|email|household)"`));
  }
  await admin.dispose();
  await a.close();
  await b.close();
});

test('the businesses of one user stay with that user', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const rows: [string, string, string, number][] = [['2026-12-01', 'Faktura 1/12', 'Klient', 5000]];
  const account = (await (await uploadBank(a.request, mbankFile(rows))).json()).accountId;
  const settings = { name: 'Firma Oli', tax: 'linear', zus: 'full', vat: 'monthly' };
  const firm = await (
    await a.request.post('/api/businesses', { data: { ...settings, accountId: account } })
  ).json();
  const lease = await (
    await a.request.post(`/api/businesses/${firm.id}/leases`, {
      data: { name: 'Auto', firstDue: '2026-01-15', months: 36, installment: 1000 },
    })
  ).json();

  expect((await (await b.request.get('/api/businesses')).json()).businesses).toEqual([]);
  expect(await (await b.request.get('/api/businesses/leases')).json()).toEqual([]);
  expect((await b.request.get(`/api/businesses/${firm.id}`)).status()).toBe(404);
  expect((await b.request.put(`/api/businesses/${firm.id}`, { data: settings })).status()).toBe(404);
  expect((await b.request.delete(`/api/businesses/${firm.id}`)).status()).toBe(404);
  const newLease = { name: 'x', firstDue: '2026-01-15', months: 1, installment: 1 };
  expect((await b.request.post(`/api/businesses/${firm.id}/leases`, { data: newLease })).status()).toBe(404);
  expect((await b.request.delete(`/api/businesses/${firm.id}/leases/${lease.id}`)).status()).toBe(404);
  expect(
    (await b.request.post('/api/businesses', { data: { ...settings, accountId: account } })).status(),
  ).toBe(404);

  const mine = await (await a.request.get(`/api/businesses/${firm.id}?day=2026-12-22`)).json();
  expect(mine.business.name).toBe('Firma Oli');
  expect(mine.full.leases).toHaveLength(1);
  expect(await (await a.request.get('/api/businesses/leases')).json()).toMatchObject([
    { id: lease.id, business: 'Firma Oli' },
  ]);
  await a.close();
  await b.close();
});

test('the routes of the chat are gone', async ({ page }) => {
  await signUp(page);
  for (const [method, path] of [
    ['GET', '/api/chat'],
    ['POST', '/api/chat/consent'],
    ['POST', '/api/chat/ask'],
    ['GET', '/api/chat/threads'],
    ['GET', '/api/chat/threads/1'],
    ['DELETE', '/api/chat/threads/1'],
  ]) {
    expect((await page.request.fetch(path, { method, data: {} })).status(), `${method} ${path}`).toBe(404);
  }
});

test('the agent keys of one person stay theirs, also in one household', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  await joinHousehold(b, (await (await a.request.get('/api/auth/me')).json()).householdId, 'viewer');
  const made = await (await a.request.post('/api/auth/tokens', { data: { name: 'Laptop Oli' } })).json();
  expect(await (await b.request.get('/api/auth/tokens')).json()).toEqual([]);
  await b.request.delete(`/api/auth/tokens/${made.id}`);
  expect(await (await a.request.get('/api/auth/tokens')).json()).toMatchObject([{ name: 'Laptop Oli' }]);
  await a.close();
  await b.close();
});

test('regular payments of one user stay with that user', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const rows: [string, string, string, number][] = ['2026-09-12', '2026-10-12', '2026-11-12'].map((d) => [
    d,
    'NETFLIX.COM',
    '',
    -60,
  ]);
  const account = (await (await uploadBank(a.request, mbankFile(rows))).json()).accountId;
  const mine = await (
    await a.request.post('/api/bills', {
      data: { name: 'Netflix', amount: 60, cycle: 'monthly', anchor: '2026-12-12', accountId: account },
    })
  ).json();
  const theirs = await (await b.request.get('/api/bills?day=2026-12-01')).json();
  expect(theirs.bills).toEqual([]);
  expect(theirs.proposals).toEqual([]);
  expect(theirs.events).toEqual([]);
  const steal = { name: 'x', amount: 1, cycle: 'monthly', anchor: '2026-12-12', accountId: account };
  expect((await b.request.post('/api/bills', { data: steal })).status()).toBe(404);
  expect((await b.request.delete(`/api/bills/${mine.id}`)).status()).toBe(404);
  expect((await (await a.request.get('/api/bills?day=2026-12-01')).json()).bills).toHaveLength(1);
  await a.close();
  await b.close();
});

test('the data download of one user holds nothing of another', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  await upload(
    a.request,
    xtbFile([['Stock purchase', 'AAA.PL', '2024-01-02T10:00:00', -100, 'OPEN BUY 1 @ 100']]),
  );
  const mine = await (await a.request.get('/api/account/export')).json();
  const theirs = await (await b.request.get('/api/account/export')).json();
  expect(mine.tables.broker_ops).toHaveLength(1);
  expect(theirs.tables.broker_ops).toEqual([]);
  expect(theirs.tables.imports).toEqual([]);
  expect(theirs.tables.broker_accounts).toEqual([]);
  await a.close();
  await b.close();
});

test('one user cannot see or change what belongs to another', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const mine = await (
    await upload(
      a.request,
      xtbFile([['Stock purchase', 'AAA.PL', '2024-01-02T10:00:00', -100, 'OPEN BUY 1 @ 100']]),
    )
  ).json();
  const op = (await (await a.request.get('/api/investments/operations')).json()).items[0];

  expect((await (await b.request.get('/api/investments/operations')).json()).total).toBe(0);
  expect(
    (await (await b.request.get(`/api/investments/operations?account=${mine.accountId}`)).json()).total,
  ).toBe(0);
  expect(
    (await (await b.request.get(`/api/investments/series?account=${mine.accountId}`)).json()).dates,
  ).toEqual([]);
  expect(
    (await (await b.request.get(`/api/investments/series?account=${mine.accountId}&real=1`)).json()).dates,
  ).toEqual([]);
  expect((await b.request.delete(`/api/imports/${mine.id}`)).status()).toBe(404);
  expect((await b.request.delete(`/api/investments/operations/${op.id}`)).status()).toBe(404);
  expect(
    (await b.request.patch(`/api/investments/accounts/${mine.accountId}`, { data: { name: 'x' } })).status(),
  ).toBe(404);
  expect(
    (
      await b.request.patch(`/api/investments/instruments/${op.instrumentId}`, { data: { priceSymbol: 'X' } })
    ).status(),
  ).toBe(404);
  const add = await b.request.post('/api/investments/operations', {
    data: { accountId: mine.accountId, items: [{ type: 'deposit', date: '2024-01-02', amount: 1 }] },
  });
  expect(add.status()).toBe(404);
  expect(
    (
      await b.request.put(`/api/investments/instruments/${op.instrumentId}/note`, {
        data: { assetClass: 'bond', region: 'us' },
      })
    ).status(),
  ).toBe(404);
  expect((await (await b.request.get(`/api/investments/mix?account=${mine.accountId}`)).json()).total).toBe(
    0,
  );
  expect((await (await b.request.get('/api/investments/mix/card?all=1')).json()).positions).toEqual([]);
  expect((await (await b.request.get('/api/investments/series/card?all=1')).json()).dates).toEqual([]);
  expect(
    (await (await b.request.get('/api/investments/series/year-card?year=2024&all=1')).json()).months,
  ).toEqual([]);
  expect((await b.request.get(`/api/investments/operations/${op.id}/card`)).status()).toBe(404);
  expect(
    (await (await b.request.get(`/api/investments/income?account=${mine.accountId}`)).json()).total,
  ).toBe(0);
  expect(
    (await (await b.request.get(`/api/investments/income/year?account=${mine.accountId}`)).json()).years,
  ).toEqual([]);
  expect(
    (
      await b.request.put('/api/investments/plan', { data: { stock: 0, fund: 0, bond: 0, cash: 100 } })
    ).status(),
  ).toBe(204);
  expect((await (await a.request.get('/api/investments/mix')).json()).plan).toBeNull();
  expect((await (await b.request.get('/api/investments/portfolio?type=regular')).json()).accounts).toEqual(
    [],
  );
  const onto = await b.request.post('/api/imports/broker', {
    multipart: {
      file: {
        name: 'x.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('Data;Rodzaj;Kwota\n2024-01-02;Wpłata;5\n'),
      },
      accountId: String(mine.accountId),
      mapping: JSON.stringify({ headerRows: 1, date: 0, type: 1, amount: 2 }),
    },
  });
  expect(onto.status()).toBe(404);
  expect((await (await a.request.get('/api/investments/operations')).json()).total).toBe(1);
  await a.close();
  await b.close();
});

test('treasury bonds and a broker report of one user stay with that user', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const account = await (
    await a.request.post('/api/investments/accounts', { data: { name: 'Obligacje', broker: 'pko' } })
  ).json();
  const bond = { type: 'buy', date: '2024-05-15', symbol: 'EDO0534', quantity: 3 };
  const mine = await a.request.post('/api/investments/operations', {
    data: { accountId: account.id, items: [bond] },
  });
  expect((await mine.json()).saved).toBe(true);
  const onto = await b.request.post('/api/investments/operations', {
    data: { accountId: account.id, items: [bond] },
  });
  expect(onto.status()).toBe(404);
  expect((await (await b.request.get('/api/investments/portfolio')).json()).holdings).toEqual([]);

  const report = {
    name: 'ibkr.xml',
    mimeType: 'text/xml',
    buffer: readFileSync('samples/ibkr-sample.xml'),
  };
  const theirs = await (await b.request.post('/api/imports/broker', { multipart: { file: report } })).json();
  expect(theirs.rowsNew).toBeGreaterThan(0);
  const own = await (await a.request.post('/api/imports/broker', { multipart: { file: report } })).json();
  expect(own.accountId).not.toBe(theirs.accountId);
  expect(own.rowsNew).toBe(theirs.rowsNew);
  const holdings = (await (await a.request.get('/api/investments/portfolio')).json()).holdings;
  expect(holdings.find((h: { symbol: string }) => h.symbol === 'EDO0534@2024-05-15').quantity).toBe(3);
  await a.close();
  await b.close();
});

test('one user cannot see or change the loans of another', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const loan = await (
    await a.request.post('/api/loans', {
      data: { name: 'Dom', amount: 1000, firstDue: '2024-01-15', months: 12, rate: 5, kind: 'equal' },
    })
  ).json();
  const event = await (
    await a.request.post(`/api/loans/${loan.id}/events`, {
      data: { type: 'rate', date: '2024-06-01', rate: 6 },
    })
  ).json();

  expect(await (await b.request.get('/api/loans')).json()).toEqual([]);
  expect((await b.request.get(`/api/loans/${loan.id}`)).status()).toBe(404);
  expect((await b.request.get(`/api/loans/${loan.id}/simulate?amount=100`)).status()).toBe(404);
  expect((await b.request.get(`/api/loans/${loan.id}/annex?cost=1&rate=4&months=12`)).status()).toBe(404);
  expect(
    (
      await b.request.get(
        `/api/loans/${loan.id}/preview?name=x&amount=1&firstDue=2024-01-15&months=2&rate=1&kind=equal`,
      )
    ).status(),
  ).toBe(404);
  expect(
    (
      await b.request.put(`/api/loans/${loan.id}`, {
        data: { name: 'Cudzy', amount: 1, firstDue: '2024-01-15', months: 2, rate: 1, kind: 'equal' },
      })
    ).status(),
  ).toBe(404);
  expect(
    (
      await b.request.post(`/api/loans/${loan.id}/events`, {
        data: { type: 'balance', date: '2024-06-01', amount: 1 },
      })
    ).status(),
  ).toBe(404);
  expect(
    (
      await b.request.post(`/api/loans/${loan.id}/events`, {
        data: { type: 'rate', date: '2024-06-01', rate: 1 },
      })
    ).status(),
  ).toBe(404);
  expect((await b.request.delete(`/api/loans/${loan.id}/events/${event.id}`)).status()).toBe(404);
  expect((await b.request.delete(`/api/loans/${loan.id}`)).status()).toBe(404);
  const statement = await (
    await uploadBank(
      a.request,
      mbankFile([['2024-02-15', 'Rata', '', -85.61]], '11 1140 2004 0000 3002 0000 7101'),
    )
  ).json();
  const tx = (await (await a.request.get(`/api/bank/transactions?account=${statement.accountId}`)).json())
    .items[0];
  const me = await (await a.request.get('/api/auth/me')).json();
  expect((await b.request.get(`/api/loans/payment/${tx.id}`)).status()).toBe(404);
  expect((await b.request.post(`/api/loans/${loan.id}/payments`, { data: { txId: tx.id } })).status()).toBe(
    404,
  );
  expect((await b.request.delete(`/api/loans/${loan.id}/payments/${tx.id}`)).status()).toBe(404);
  const choices = await (await b.request.get('/api/loans/choices')).json();
  expect(choices.people.map((p: { id: number }) => p.id)).not.toContain(me.id);
  expect(choices.accounts).toEqual([]);
  const own = { name: 'Mój', amount: 1000, firstDue: '2024-01-15', months: 12, rate: 5, kind: 'equal' };
  expect(
    (await b.request.post('/api/loans', { data: { ...own, accountId: statement.accountId } })).status(),
  ).toBe(404);
  expect((await b.request.post('/api/loans', { data: { ...own, payer: me.id } })).status()).toBe(400);
  const mine = await (await b.request.post('/api/loans', { data: own })).json();
  expect((await b.request.post(`/api/loans/${mine.id}/payments`, { data: { txId: tx.id } })).status()).toBe(
    404,
  );
  const kept = await (await a.request.get(`/api/loans/${loan.id}`)).json();
  expect(kept.events).toHaveLength(1);
  expect(kept.loan.name).toBe('Dom');
  await a.close();
  await b.close();
});

test('one user cannot see or change the home of another, nor tie own things to their loan', async ({
  browser,
}) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const loan = await (
    await a.request.post('/api/loans', {
      data: { name: 'Dom', amount: 1000, firstDue: '2024-01-15', months: 12, rate: 5, kind: 'equal' },
    })
  ).json();
  const owner = await (await a.request.get('/api/auth/me')).json();
  const home = { kind: 'home', name: 'Mieszkanie', boughtOn: '2024-01-01', price: 500_000, owner: owner.id };
  const thing = await (await a.request.post('/api/things', { data: { ...home, loanId: loan.id } })).json();
  expect((await (await b.request.get('/api/things')).json()).things).toEqual([]);
  expect((await b.request.get(`/api/things/${thing.id}`)).status()).toBe(404);
  expect(
    (await b.request.put(`/api/things/${thing.id}`, { data: { ...home, owner: 'shared' } })).status(),
  ).toBe(404);
  expect((await b.request.delete(`/api/things/${thing.id}`)).status()).toBe(404);
  const mine = { ...home, owner: 'shared' };
  expect((await b.request.post('/api/things', { data: { ...mine, loanId: loan.id } })).status()).toBe(404);
  expect((await b.request.post('/api/things', { data: { ...mine, owner: owner.id } })).status()).toBe(400);
  const year = new Date().getFullYear();
  const report = await (await b.request.get(`/api/reports/${year}`)).json();
  expect(report.net.points.every((p: { things: number }) => p.things === 0)).toBe(true);
  const kept = await (await a.request.get(`/api/things/${thing.id}`)).json();
  expect(kept).toMatchObject({ name: 'Mieszkanie', full: { loanId: loan.id, price: 500_000 } });
  await a.close();
  await b.close();
});

test('one user cannot see, change or end the deposits of another, nor point at their transfers', async ({
  browser,
}) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const account = await (await a.request.post('/api/bank/accounts', { data: { name: 'Konto A' } })).json();
  const moved = await (
    await a.request.post('/api/bank/transactions', {
      data: { accountId: account.id, date: '2024-01-15', amount: -1000, description: 'Na lokatę' },
    })
  ).json();
  const terms = {
    bank: 'Bank A',
    amount: 1000,
    rate: 5,
    startOn: '2024-01-15',
    months: 12,
    capitalization: 'end',
  };
  const deposit = await (
    await a.request.post('/api/deposits', { data: { ...terms, owner: 'shared', startTxId: moved.id } })
  ).json();
  const end = { outcome: 'paid', closedOn: '2025-01-15', received: 1000 };
  expect((await (await b.request.get('/api/deposits')).json()).deposits).toEqual([]);
  expect((await b.request.get(`/api/deposits/${deposit.id}`)).status()).toBe(404);
  const own = { ...terms, owner: 'shared' };
  expect((await b.request.put(`/api/deposits/${deposit.id}`, { data: own })).status()).toBe(404);
  expect((await b.request.post(`/api/deposits/${deposit.id}/end`, { data: end })).status()).toBe(404);
  expect((await b.request.delete(`/api/deposits/${deposit.id}/end`)).status()).toBe(404);
  expect((await b.request.delete(`/api/deposits/${deposit.id}`)).status()).toBe(404);
  // Neither the transfer of another home is proposed nor taken.
  const found = await b.request.get('/api/deposits/transfers?amount=1000&date=2024-01-15&way=out');
  expect(await found.json()).toEqual([]);
  expect((await b.request.post('/api/deposits', { data: { ...own, startTxId: moved.id } })).status()).toBe(
    404,
  );
  const mine = await (await b.request.post('/api/deposits', { data: own })).json();
  expect(
    (await b.request.post(`/api/deposits/${mine.id}/end`, { data: { ...end, endTxId: moved.id } })).status(),
  ).toBe(404);
  const kept = await (await a.request.get(`/api/deposits/${deposit.id}`)).json();
  expect(kept).toMatchObject({ status: 'waiting', full: { amount: 1000, startTx: { id: moved.id } } });
  await a.close();
  await b.close();
});

test('one user cannot see or change bank data of another', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const mine = await (
    await uploadBank(a.request, mbankFile([['2026-12-01', 'Sklep Przykład', '', -10]]))
  ).json();
  const tx = (await (await a.request.get('/api/bank/transactions')).json()).items[0];
  const category = (await (await a.request.get('/api/bank/categories')).json())[0];
  await a.request.patch(`/api/bank/transactions/${tx.id}`, {
    data: { categoryId: category.id, rule: 'sklep' },
  });
  const rule = (await (await a.request.get('/api/bank/rules')).json()).find(
    (r: { pattern: string }) => r.pattern === 'sklep',
  );

  expect((await (await b.request.get('/api/bank/transactions')).json()).total).toBe(0);
  expect((await (await b.request.get(`/api/bank/transactions?account=${mine.accountId}`)).json()).total).toBe(
    0,
  );
  expect((await (await b.request.get('/api/bank/accounts')).json()).length).toBe(0);
  expect((await b.request.get(`/api/bank/accounts/${mine.accountId}`)).status()).toBe(404);
  expect(mine.needsBalance).toBe(true);
  const balance = { balance: 100, balanceDate: '2026-12-01' };
  expect((await b.request.patch(`/api/bank/accounts/${mine.accountId}`, { data: balance })).status()).toBe(
    404,
  );
  expect((await (await b.request.get('/api/bank/transactions/totals')).json()).count).toBe(0);
  expect(
    (
      await b.request.patch(`/api/bank/transactions/${tx.id}`, { data: { transfer: { accountId: null } } })
    ).status(),
  ).toBe(404);
  expect((await b.request.delete(`/api/bank/transactions/${tx.id}`)).status()).toBe(404);
  const hide = await b.request.put(`/api/bank/transactions/${tx.id}/privacy`, {
    data: { hiddenFrom: [], until: null },
  });
  expect(hide.status()).toBe(404);
  expect(await (await b.request.get('/api/bank/hidden')).json()).toEqual([]);
  expect((await (await b.request.get('/api/bank/personal?month=2026-12')).json()).people).toEqual([]);
  expect((await b.request.delete(`/api/bank/rules/${rule.id}`)).status()).toBe(404);
  expect((await b.request.delete(`/api/imports/${mine.id}`)).status()).toBe(404);
  expect(
    (await b.request.patch(`/api/bank/accounts/${mine.accountId}`, { data: { name: 'x' } })).status(),
  ).toBe(404);
  const add = (accountId: number | undefined, categoryId?: number) =>
    b.request.post('/api/bank/transactions', {
      data: { accountId, categoryId, date: '2026-12-01', amount: -1, description: 'x' },
    });
  expect((await add(mine.accountId)).status()).toBe(404);
  expect((await add(undefined, category.id)).status()).toBe(404);
  const into = await b.request.post('/api/bank/import', {
    multipart: { file: mbankFile([['2026-12-02', 'X', '', -1]]), accountId: String(mine.accountId) },
  });
  expect(into.status()).toBe(404);
  await a.close();
  await b.close();
});

test('one user cannot tag, split, assign or delete the transactions of another in one go', async ({
  browser,
}) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  await uploadBank(
    a.request,
    mbankFile([
      ['2026-12-02', 'Pracownia Róża', '', -60],
      ['2026-11-02', 'Pracownia Róża', '', -40],
    ]),
  );
  await uploadBank(b.request, mbankFile([['2026-12-03', 'Pracownia Róża', '', -30]]));
  const [aNew, aOld] = (await (await a.request.get('/api/bank/transactions')).json()).items;
  const bTx = (await (await b.request.get('/api/bank/transactions')).json()).items[0];
  const category = async (page: typeof a) =>
    (await (await page.request.get('/api/bank/categories')).json()).find(
      (c: { name: string }) => c.name === 'Zdrowie',
    ).id;
  const aGifts = await category(a);
  const bGifts = await category(b);
  await a.request.patch(`/api/bank/transactions/${aOld.id}`, {
    data: { categoryId: aGifts, note: 'Dla mamy', tags: ['Tajne'] },
  });
  const aBefore = await (await a.request.get('/api/bank/transactions')).json();

  const bulk = (data: object) => b.request.post('/api/bank/transactions/bulk', { data });
  for (const action of [
    { tag: 'x' },
    { categoryId: bGifts },
    { categoryId: null },
    { transfer: { accountId: null } },
    { remove: true },
  ]) {
    expect((await bulk({ ids: [aNew.id], ...action })).status(), JSON.stringify(action)).toBe(404);
    expect((await bulk({ ids: [bTx.id, aOld.id], ...action })).status(), JSON.stringify(action)).toBe(404);
  }
  expect((await bulk({ ids: [bTx.id], categoryId: aGifts })).status()).toBe(404);
  // The account of another home on the other side of a transfer answers as one that does not exist.
  const aAccount = { accountId: aNew.accountId };
  expect((await bulk({ ids: [bTx.id], transfer: aAccount })).status()).toBe(404);
  expect(
    (await b.request.patch(`/api/bank/transactions/${bTx.id}`, { data: { transfer: aAccount } })).status(),
  ).toBe(404);
  const assign = (items: object[]) => b.request.post('/api/bank/transactions/assign', { data: { items } });
  expect((await assign([{ id: aNew.id, categoryId: bGifts }])).status()).toBe(404);
  expect(
    (
      await assign([
        { id: bTx.id, categoryId: bGifts },
        { id: aOld.id, categoryId: null },
      ])
    ).status(),
  ).toBe(404);
  expect((await assign([{ id: bTx.id, categoryId: aGifts }])).status()).toBe(404);
  const patch = (id: number, data: object) => b.request.patch(`/api/bank/transactions/${id}`, { data });
  for (const data of [
    { note: 'x' },
    { tags: ['x'] },
    { notDuplicate: true },
    { split: null },
    {
      split: [
        { categoryId: bGifts, amount: -30 },
        { categoryId: bGifts, amount: -30 },
      ],
    },
  ]) {
    expect((await patch(aNew.id, data)).status(), JSON.stringify(data)).toBe(404);
  }
  const stolen = [
    { categoryId: aGifts, amount: -10 },
    { categoryId: bGifts, amount: -20 },
  ];
  expect((await patch(bTx.id, { split: stolen })).status()).toBe(404);

  const mine = (await (await b.request.get('/api/bank/transactions')).json()).items;
  expect(mine).toHaveLength(1);
  expect(mine[0]).toMatchObject({ categoryId: null, tags: [], note: '', splits: [], transfer: false });
  expect(await (await a.request.get('/api/bank/transactions')).json()).toEqual(aBefore);
  expect(await (await b.request.get('/api/bank/tags')).json()).toEqual([]);
  expect((await (await b.request.get('/api/bank/transactions?tag=Tajne')).json()).total).toBe(0);
  expect((await (await b.request.get('/api/bank/transactions?q=mamy')).json()).total).toBe(0);
  const proposals = await (await b.request.get('/api/bank/transactions/proposals')).json();
  expect(proposals).toMatchObject({ count: 1, amount: -30 });
  expect(proposals.items.map((p: { id: number; categoryId: number | null }) => [p.id, p.categoryId])).toEqual(
    [[bTx.id, null]],
  );
  const theirs = await (await a.request.get('/api/bank/transactions/proposals')).json();
  expect(theirs.items.map((p: { id: number; categoryId: number }) => [p.id, p.categoryId])).toEqual([
    [aNew.id, aGifts],
  ]);
  await a.close();
  await b.close();
});

test('one user cannot see or change the envelopes of another', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  await uploadBank(
    a.request,
    mbankFile([
      ['2026-12-01', 'BIEDRONKA 1', '', -10],
      ['2026-12-02', 'Pracownia Mak', '', -5],
    ]),
  );
  const month = async (page: typeof a, m = '2026-12') =>
    (await page.request.get(`/api/envelopes?month=${m}`)).json();
  const add = (page: typeof a, name: string) =>
    page.request.post('/api/envelopes', { data: { month: '2026-12', name, amount: 100 } });
  const mine = await (await add(a, 'Jedzenie')).json();
  const theirs = await (await add(b, 'Cudze')).json();
  const [food] = (await month(a)).envelopes[0].categories;
  const jar = await (await a.request.post('/api/savings/jars', { data: { name: 'Rower' } })).json();
  const moved = await a.request.post('/api/envelopes/moves', {
    data: { month: '2026-12', from: { envelope: mine.id }, to: { jar: jar.id }, amount: 5 },
  });
  const move = await moved.json();
  await a.request.post(`/api/envelopes/${mine.id}/shops`, { data: { word: 'piekarnia' } });
  const before = await month(a);

  const seen = await month(b);
  expect(seen.envelopes.map((e: { name: string }) => e.name)).toEqual(['Cudze']);
  expect(seen.jars).toEqual([]);
  expect(seen.money.spent).toBe(0);
  const missing = async (answer: ReturnType<typeof a.request.post>, what: string) =>
    expect((await answer).status(), what).toBe(404);
  const r = b.request;
  await missing(r.patch(`/api/envelopes/${mine.id}`, { data: { name: 'x' } }), 'change');
  await missing(r.delete(`/api/envelopes/${mine.id}`), 'remove');
  await missing(r.get(`/api/envelopes/${mine.id}/shops`), 'shops');
  expect(await (await a.request.get('/api/envelopes/shops')).json()).toMatchObject({ [mine.id]: 1 });
  expect(Object.keys(await (await r.get('/api/envelopes/shops')).json())).toEqual([String(theirs.id)]);
  await missing(r.post(`/api/envelopes/${mine.id}/shops`, { data: { word: 'sklep' } }), 'add a shop');
  await missing(r.patch(`/api/envelopes/categories/${food.id}`, { data: { name: 'x' } }), 'rename');
  await missing(r.delete(`/api/envelopes/moves/${move.id}`), 'undo');
  for (const from of [{ envelope: mine.id }, { jar: jar.id }])
    await missing(
      r.post('/api/envelopes/moves', {
        data: { month: '2026-12', from, to: { envelope: theirs.id }, amount: 1 },
      }),
      'move',
    );
  for (const data of [{ envelopes: [{ id: mine.id, amount: 1 }] }, { jars: [{ id: jar.id, amount: 1 }] }])
    await missing(
      r.put('/api/envelopes/amounts', { data: { month: '2026-12', following: true, ...data } }),
      'amounts',
    );
  await missing(
    r.post('/api/envelopes/loose', { data: { month: '2026-12', key: 'pracownia mak', envelopeId: mine.id } }),
    'assign',
  );
  expect(await month(a)).toEqual(before);
  const exported = (await (await r.get('/api/account/export')).json()).tables;
  expect(exported.envelopes.map((e: { name: string }) => e.name)).toEqual(['Cudze']);
  await a.close();
  await b.close();
});

test('one user cannot see or change the saving methods of another', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  await uploadBank(a.request, mbankFile([['2026-12-01', 'BIEDRONKA 1', '', -10]]));
  const food = (await (await a.request.get('/api/bank/categories')).json()).find(
    (c: { name: string }) => c.name === 'Jedzenie',
  );
  expect((await a.request.put('/api/savings', { data: { budget: '503020', jars: true } })).ok()).toBe(true);
  const jar = await (
    await a.request.post('/api/savings/jars', {
      data: { name: 'Wakacje', target: 1000, monthly: 100, due: inYears(1), day: '2026-12-22' },
    })
  ).json();

  expect((await (await b.request.get('/api/savings')).json()).methods.budget).toBe('envelopes');
  expect((await (await b.request.get('/api/savings/jars')).json()).items).toEqual([]);
  const split = await (await b.request.get('/api/savings/split?month=2026-12&day=2026-12-22')).json();
  expect(split.categories.map((c: { id: number }) => c.id)).not.toContain(food.id);
  expect(split.wants + split.needs).toBe(0);
  expect(
    (await b.request.put(`/api/savings/categories/${food.id}`, { data: { kind: 'want' } })).status(),
  ).toBe(404);
  expect((await b.request.patch(`/api/savings/jars/${jar.id}`, { data: { name: 'x' } })).status()).toBe(404);
  expect((await b.request.get(`/api/savings/jars/${jar.id}/card`)).status()).toBe(404);
  expect(
    (
      await b.request.post(`/api/savings/jars/${jar.id}/deposits`, {
        data: { amount: 5, date: '2026-12-22' },
      })
    ).status(),
  ).toBe(404);
  expect((await b.request.delete(`/api/savings/jars/${jar.id}`)).status()).toBe(404);
  const mine = await (await a.request.get('/api/savings/jars?day=2026-12-22')).json();
  expect(mine.items.map((j: { name: string; saved: number }) => [j.name, j.saved])).toEqual([
    ['Wakacje', 100],
  ]);
  const exported = (await (await b.request.get('/api/account/export')).json()).tables;
  expect(exported.jars ?? []).toEqual([]);
  await a.close();
  await b.close();
});

test('an agent of one user cannot see or change the budget and loans of another', async ({
  browser,
  baseURL,
}) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const loan = await (
    await a.request.post('/api/loans', {
      data: { name: 'Dom', amount: 1000, firstDue: '2024-01-15', months: 12, rate: 5, kind: 'equal' },
    })
  ).json();
  const tx = await (
    await a.request.post('/api/bank/transactions', {
      data: { date: '2026-12-01', amount: -10, description: 'Kawa' },
    })
  ).json();
  const [category] = await (await a.request.get('/api/bank/categories')).json();
  const envelopes = [];
  for (const name of ['Jedzenie', 'Kino']) {
    const r = await a.request.post('/api/envelopes', {
      data: { month: '2026-12', name, amount: 100 },
    });
    envelopes.push((await r.json()).id);
  }

  const { client, call } = await mcp(baseURL!, await apiToken(b.request));
  for (const [name, args] of [
    ['get_loan', { loanId: loan.id }],
    ['simulate_overpayment', { loanId: loan.id, amount: 100, effect: 'shorter' }],
    ['check_annex', { loanId: loan.id, cost: 1, rate: 4, months: 12 }],
    ['add_loan_overpayment', { loanId: loan.id, date: '2024-06-01', amount: 100, effect: 'shorter' }],
    ['add_loan_rate_change', { loanId: loan.id, date: '2024-06-01', rate: 1, dryRun: false }],
    ['set_transaction_category', { id: tx.id, categoryId: null, dryRun: false }],
    ['add_cash_transaction', { date: '2026-12-01', amount: -1, description: 'x', accountId: tx.accountId }],
    ['add_cash_transaction', { date: '2026-12-01', amount: -1, description: 'x', categoryId: category.id }],
    [
      'move_envelope_money',
      {
        month: '2026-12',
        from: { envelope: envelopes[0] },
        to: { envelope: envelopes[1] },
        amount: 1,
        dryRun: false,
      },
    ],
  ] as const) {
    expect((await call(name, args)).error, name).toBe(true);
  }
  expect((await call('list_loans')).data).toEqual([]);
  expect((await call('search_bank_transactions')).data.total).toBe(0);
  expect((await call('get_envelopes', { month: '2026-12' })).data.envelopes).toEqual([]);
  await client.close();

  expect((await (await a.request.get(`/api/loans/${loan.id}`)).json()).events).toEqual([]);
  const month = await (await a.request.get('/api/envelopes?month=2026-12')).json();
  expect(month.envelopes.map((e: { amount: number }) => e.amount)).toEqual([100, 100]);
  await a.close();
  await b.close();
});

test('at both MCP addresses the agent of one user sees nothing of another', async ({ browser, baseURL }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  await a.request.post('/api/bank/transactions', {
    data: { date: '2026-12-01', amount: -10, description: 'Kawa' },
  });
  const token = await apiToken(b.request);
  for (const path of ['/mcp', '/api/mcp'] as const) {
    const { client, call } = await mcp(baseURL!, token, path);
    expect((await call('search_bank_transactions')).data.total, path).toBe(0);
    expect((await call('list_bank_accounts')).data, path).toEqual([]);
    await client.close();
  }
  await a.close();
  await b.close();
});

test('requests forged by another site are refused', async ({ page }) => {
  await signUp(page);
  const r = await page.request.post('/api/auth/tokens', {
    data: { name: 'x' },
    headers: { Origin: 'https://evil.example' },
  });
  expect(r.status()).toBe(403);
  const otherPort = await page.request.post('/api/auth/tokens', {
    data: { name: 'x' },
    headers: { Origin: 'http://127.0.0.1:1' },
  });
  expect(otherPort.status()).toBe(403);
});

test('answers of the API stay out of the browser cache and HTTPS stays on', async ({ request }) => {
  const r = await request.get('/api/health', { headers: { 'X-Forwarded-Proto': 'https' } });
  expect(r.headers()['cache-control']).toBe('no-store');
  expect(r.headers()['strict-transport-security']).toBe('max-age=31536000');
  expect(r.headers()['permissions-policy']).toContain('camera=()');
  expect((await request.get('/api/health')).headers()['strict-transport-security']).toBeUndefined();
});

test('one user cannot see or sign out the devices of another', async ({ browser }) => {
  const ola = await browser.newPage();
  const ela = await browser.newPage();
  await signUp(ola);
  await signUp(ela);
  const [own] = await (await ola.request.get('/api/auth/sessions')).json();
  const theirs = await (await ela.request.get('/api/auth/sessions')).json();
  expect(theirs.map((s: { id: number }) => s.id)).not.toContain(own.id);
  expect((await ela.request.delete(`/api/auth/sessions/${own.id}`)).status()).toBe(204);
  expect((await ola.request.get('/api/auth/me')).status()).toBe(200);
  await ela.request.post('/api/auth/sessions/logout-all');
  expect((await ola.request.get('/api/auth/me')).status()).toBe(200);
  await ola.close();
  await ela.close();
});

test('guessing a password gets blocked', async ({ request }) => {
  const headers = { 'X-Forwarded-For': '203.0.113.1' };
  const email = `block-${Date.now()}@example.com`;
  await request.post('/api/auth/register', { data: { email, password: 'correct-horse', name: 'T' } });
  for (let i = 0; i < 5; i++)
    await request.post('/api/auth/login', { data: { email, password: 'wrong' }, headers });
  const r = await request.post('/api/auth/login', { data: { email, password: 'correct-horse' }, headers });
  expect(r.status()).toBe(401);
  expect((await r.json()).message).toContain('Za dużo');
});

test('guesses sent all at once are blocked too', async ({ request }) => {
  const headers = { 'X-Forwarded-For': '203.0.113.2' };
  const email = `burst-${Date.now()}@example.com`;
  await request.post('/api/auth/register', { data: { email, password: 'correct-horse', name: 'T' } });
  const answers = await Promise.all(
    Array.from({ length: 20 }, () =>
      request.post('/api/auth/login', { data: { email, password: 'wrong' }, headers }),
    ),
  );
  const messages = await Promise.all(answers.map(async (r) => (await r.json()).message as string));
  expect(messages.filter((m) => m.includes('Za dużo')).length).toBeGreaterThanOrEqual(15);
});

test('list parameters are checked', async ({ page }) => {
  await signUp(page);
  for (const q of [
    'sort=password',
    'page=0',
    'pageSize=9999',
    'type=nonsense',
    'unknown=1',
    "from=2024-01-01'--",
  ]) {
    expect((await page.request.get(`/api/investments/operations?${q}`)).status(), q).toBe(400);
  }
  for (const q of ['kind=nonsense', 'min=abc', 'uncategorized=1', 'sort=description', 'noEnvelope=1']) {
    expect((await page.request.get(`/api/bank/transactions?${q}`)).status(), q).toBe(400);
  }
  for (const q of ['', 'month=2026-13', 'month=2026-1', "month=2026-12'--"]) {
    expect((await page.request.get(`/api/envelopes?${q}`)).status(), q).toBe(400);
  }
});

test('the dashboard of one user shows nothing of another', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  await uploadBank(a.request, mbankFile([['2026-12-01', 'Sklep Przykład', '', -10]]));
  await upload(
    a.request,
    xtbFile([['Stock purchase', 'AAA.PL', '2024-01-02T10:00:00', -100, 'OPEN BUY 1 @ 100']]),
  );
  await a.request.post('/api/loans', {
    data: { name: 'Dom', amount: 1000, firstDue: '2024-01-15', months: 12, rate: 5, kind: 'equal' },
  });
  await a.request.post('/api/envelopes', {
    data: { month: '2026-12', name: 'Jedzenie', amount: 100 },
  });

  const mine = await (await a.request.get('/api/dashboard?day=2026-12-22')).json();
  expect(mine.recent).toHaveLength(1);
  const theirs = await (await b.request.get('/api/dashboard?day=2026-12-22')).json();
  expect(theirs).toMatchObject({
    investments: null,
    loans: null,
    accounts: { count: 0, balance: 0 },
    recent: [],
    budget: { envelopes: [], spent: 0, amount: 0, pool: 0 },
    todo: { uncategorized: 0, noEnvelope: 0, noPrices: [] },
  });
  expect((await b.request.get('/api/dashboard?day=jutro')).status()).toBe(400);
  expect(await (await b.request.get('/api/dashboard/lower?day=2027-01-10')).json()).toEqual({ lower: null });
  expect((await b.request.get('/api/dashboard/lower?day=jutro')).status()).toBe(400);
  await a.close();
  await b.close();
});

test('the yearly report of one user shows nothing of another', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  await uploadBank(a.request, mbankFile([['2026-03-01', 'Sklep Przykład', '', -10]]));
  await upload(
    a.request,
    xtbFile([['Stock purchase', 'AAA.PL', '2024-01-02T10:00:00', -100, 'OPEN BUY 1 @ 100']]),
  );
  await a.request.post('/api/loans', {
    data: { name: 'Dom', amount: 1000, firstDue: '2024-01-15', months: 12, rate: 5, kind: 'equal' },
  });

  const mine = await (await a.request.get('/api/reports/2026?day=2026-12-22')).json();
  expect(mine.flow.total.expenses).toBe(10);
  expect(mine.loans.years.length).toBeGreaterThan(0);
  const theirs = await (await b.request.get('/api/reports/2026?day=2026-12-22')).json();
  expect(theirs).toMatchObject({
    years: [2026],
    dataStart: null,
    flow: { total: { income: 0, expenses: 0 } },
    categories: { rows: [] },
    loans: { years: [], loans: [] },
    net: { change: 0, gains: 0 },
  });
  expect(
    await (await b.request.get('/api/reports/2026/wealth-card?all=1&amounts=1&day=2026-12-22')).json(),
  ).toMatchObject({ more: false, kind: null, months: [], loans: false, amounts: null });
  const csv = await (await b.request.get('/api/reports/2026/csv?tab=wplywy&day=2026-12-22')).text();
  expect(csv).not.toContain('10,00');
  expect((await b.request.get('/api/reports/2026?day=jutro')).status()).toBe(400);
  await a.close();
  await b.close();
});

test('one user cannot see or change the tax data of another', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  await upload(
    a.request,
    xtbFile([
      ['Stock purchase', 'AAA.PL', '2026-01-05T10:00:00', -100, 'OPEN BUY 1 @ 100'],
      ['Stock sale', 'AAA.PL', '2026-02-02T10:00:00', 150, 'CLOSE BUY 1 @ 150'],
    ]),
  );
  await a.request.put('/api/tax/losses/2024', { data: { amount: 500, deducted: 0 } });
  await a.request.put('/api/tax/pit38/2026/pit8c', { data: { revenue: 150, cost: 100 } });

  const theirs = await (await b.request.get('/api/tax/pit38/2026')).json();
  expect(theirs.sales).toEqual([]);
  expect(theirs.manualLosses).toEqual([]);
  expect(theirs.pit8c).toBeNull();
  expect((await (await b.request.get('/api/tax/years')).json()).map((y: { year: number }) => y.year)).toEqual(
    [new Date().getUTCFullYear()],
  );
  expect((await b.request.delete('/api/tax/losses/2024')).status()).toBe(404);
  const mine = await (await a.request.get('/api/tax/pit38/2026')).json();
  expect(mine.manualLosses).toHaveLength(1);
  expect(mine.pit8c.revenue).toBe(150);
  await a.close();
  await b.close();
});

const WRITES: [method: 'post' | 'put' | 'patch' | 'delete', url: string][] = [
  ['post', 'bank/accounts'],
  ['patch', 'bank/accounts/1'],
  ['post', 'bank/transactions'],
  ['patch', 'bank/transactions/1'],
  ['delete', 'bank/transactions/1'],
  ['post', 'bank/transactions/bulk'],
  ['post', 'bank/transactions/assign'],
  ['post', 'bank/categories'],
  ['delete', 'bank/rules/1'],
  ['post', 'bank/preview'],
  ['post', 'bank/import'],
  ['post', 'imports/broker'],
  ['delete', 'imports/1'],
  ['post', 'investments/accounts'],
  ['patch', 'investments/accounts/1'],
  ['post', 'investments/operations'],
  ['delete', 'investments/operations/1'],
  ['patch', 'investments/instruments/1'],
  ['put', 'investments/instruments/1/note'],
  ['put', 'investments/plan'],
  ['delete', 'investments/plan'],
  ['put', 'investments/benchmark'],
  ['post', 'loans'],
  ['put', 'loans/1'],
  ['delete', 'loans/1'],
  ['post', 'loans/1/events'],
  ['delete', 'loans/1/events/1'],
  ['post', 'envelopes'],
  ['post', 'envelopes/start'],
  ['put', 'envelopes/amounts'],
  ['post', 'envelopes/moves'],
  ['delete', 'envelopes/moves/1'],
  ['post', 'envelopes/join'],
  ['post', 'envelopes/join/undo'],
  ['post', 'envelopes/join/decline'],
  ['patch', 'envelopes/categories/1'],
  ['post', 'envelopes/loose'],
  ['post', 'envelopes/shops/forget'],
  ['post', 'envelopes/1/shops'],
  ['patch', 'envelopes/1'],
  ['delete', 'envelopes/1'],
  ['post', 'mail/test'],
  ['put', 'mail/mailbox'],
  ['delete', 'mail/mailbox'],
  ['post', 'mail/check'],
  ['post', 'mail/passwords'],
  ['patch', 'mail/passwords/1'],
  ['delete', 'mail/passwords/1'],
  ['put', 'savings'],
  ['put', 'savings/categories/1'],
  ['post', 'savings/pay-first'],
  ['post', 'savings/week52'],
  ['post', 'savings/jars'],
  ['patch', 'savings/jars/1'],
  ['delete', 'savings/jars/1'],
  ['post', 'savings/jars/1/deposits'],
];

test('a viewer and a child of a household can change nothing in it', async ({ browser }) => {
  const owner = await browser.newPage();
  await signUp(owner);
  const { householdId } = await (await owner.request.get('/api/auth/me')).json();
  for (const role of ['viewer', 'child'] as const) {
    const page = await browser.newPage();
    await signUp(page);
    await joinHousehold(page, householdId, role);
    for (const [method, url] of WRITES) {
      expect((await page.request[method](`/api/${url}`, { data: {} })).status(), `${role} ${url}`).toBe(403);
    }
    expect((await page.request.get('/api/bank/accounts')).status()).toBe(200);
    expect((await page.request.post('/api/auth/tokens', { data: { name: 'Agent' } })).status()).toBe(201);
    await page.close();
  }
  await owner.close();
});

test('pillars and the dashboard layout are personal, also inside one household', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const home = (await (await a.request.get('/api/auth/me')).json()).householdId;
  await joinHousehold(b, home, 'viewer');
  const chosen = await a.request.patch('/api/layout/features', {
    data: { saving: false, investing: true, loans: false },
  });
  expect(chosen.status()).toBe(200);
  const order = { order: ['loans', 'todo'], hidden: ['todo'] };
  expect((await a.request.put('/api/layout/dashboard', { data: order })).status()).toBe(200);

  const theirs = await (await b.request.get('/api/layout')).json();
  expect(theirs.dashboard).toBeNull();
  expect(theirs.features.saving.on).toBe(true);
  expect((await b.request.patch('/api/layout/features', { data: { reports: true } })).status()).toBe(200);
  const mine = await (await a.request.get('/api/layout')).json();
  expect(mine.dashboard).toEqual(order);
  expect(mine.features.saving.on).toBe(false);
  expect(mine.features.reports.on).toBe(false);

  const wrong = await a.request.put('/api/layout/dashboard', { data: { order: ['<b>'], hidden: [] } });
  expect(wrong.status()).toBe(400);
  expect((await a.request.post('/api/layout/features/nope/later')).status()).toBe(404);
  await a.close();
  await b.close();
});

inTaxYear('IKE deposits and limit settings of one household stay out of another', async ({ browser }) => {
  const a = await browser.newPage();
  const b = await browser.newPage();
  await signUp(a);
  await signUp(b);
  await a.request.post('/api/investments/operations', {
    data: {
      newAccount: { name: 'IKE Oli', broker: 'other', wrapper: 'ike' },
      items: [{ type: 'deposit', date: '2026-01-10', amount: 1000 }],
    },
  });
  const ike = (await (await a.request.get('/api/investments/portfolio')).json()).accounts[0].id;
  await a.request.put('/api/tax/relief/2026/settings', { data: { form: 'scale', rate: 32, business: true } });

  const theirs = await (await b.request.get('/api/tax/relief/2026')).json();
  expect(theirs.people).toHaveLength(1);
  expect(theirs.people[0].ike.accounts).toEqual([]);
  expect(theirs.people[0].settings).toMatchObject({ rate: 12, business: false, saved: false });
  expect(
    (await b.request.put(`/api/tax/relief/2026/accounts/${ike}`, { data: { amount: 5 } })).status(),
  ).toBe(404);
  const mine = await (await a.request.get('/api/tax/relief/2026')).json();
  expect(mine.people[0].ike.accounts[0].stated).toBeNull();

  // Nor do they show on the settings of Investing of the other household.
  await a.request.put('/api/investments/goal', {
    data: { amount: 50000, month: inYears(4), monthly: 500, yearly: 0 },
  });
  await b.request.patch('/api/layout/features', { data: { investing: true, tax: true } });
  await b.clock.setFixedTime(new Date('2026-12-20T10:00:00'));
  await b.goto('/investments/settings');
  await expect(b.getByRole('button', { name: /^Podatek i firma/ })).toContainText('Nie ustawiono');
  await expect(b.getByRole('button', { name: /^Cel inwestycyjny/ })).toContainText('Nie ustawiono');
  await expect(b.getByTestId('account-settings')).not.toContainText('IKE Oli');
  await a.close();
  await b.close();
});

test('reminders are personal, also inside one household', async ({ browser }) => {
  const [a, b, c] = await Promise.all([browser.newPage(), browser.newPage(), browser.newPage()]);
  await Promise.all([signUp(a), signUp(b), signUp(c)]);
  const home = (await (await a.request.get('/api/auth/me')).json()).householdId;
  await joinHousehold(b, home, 'viewer');
  const made = await a.request.post('/api/reminders', {
    data: { title: 'Prezent dla Oli', day: '2026-12-20' },
  });
  expect(made.status()).toBe(201);
  const { id } = await made.json();
  expect((await a.request.put('/api/reminders/kinds', { data: { off: ['pit'] } })).status()).toBe(200);
  // What was opened from the menu is no longer kept.
  expect((await a.request.post('/api/reminders/seen', { data: { keys: ['ike:2026'] } })).status()).toBe(404);

  for (const other of [b, c]) {
    const theirs = await (await other.request.get('/api/reminders?day=2026-12-22')).json();
    expect(theirs).toMatchObject({ due: [], own: [], off: [] });
    expect((await other.request.delete(`/api/reminders/${id}`)).status()).toBe(404);
    expect((await other.request.post('/api/reminders/close', { data: { key: `own:${id}` } })).status()).toBe(
      404,
    );
  }
  // Ended, it can be brought back only by its own person; another one, at home or not, gets nothing.
  expect((await a.request.post('/api/reminders/close', { data: { key: `own:${id}` } })).status()).toBe(204);
  expect((await a.request.post('/api/reminders/close', { data: { key: 'ike:2026' } })).status()).toBe(204);
  for (const other of [b, c]) {
    expect((await other.request.post('/api/reminders/reopen', { data: { key: `own:${id}` } })).status()).toBe(
      404,
    );
    expect((await other.request.post('/api/reminders/reopen', { data: { key: 'ike:2026' } })).status()).toBe(
      204,
    );
  }
  const ended = await sql<{ done: boolean }>('SELECT done FROM reminders WHERE id = $1', [id]);
  expect(ended).toEqual([{ done: true }]);
  const marks = await sql<{ closed: boolean }>(
    `SELECT closed FROM reminder_marks WHERE key = 'ike:2026' AND user_id = $1`,
    [(await (await a.request.get('/api/auth/me')).json()).id],
  );
  expect(marks).toEqual([{ closed: true }]);
  expect((await a.request.post('/api/reminders/reopen', { data: { key: `own:${id}` } })).status()).toBe(204);
  // Putting off is gone.
  const snooze = { key: `own:${id}`, day: '2026-12-22' };
  expect((await a.request.post('/api/reminders/snooze', { data: snooze })).status()).toBe(404);
  // A viewer may not change the household, but keeps reminders of their own.
  expect(
    (await b.request.post('/api/reminders', { data: { title: 'Moje', day: '2026-12-22' } })).status(),
  ).toBe(201);
  const mine = await (await a.request.get('/api/reminders?day=2026-12-22')).json();
  expect(mine.due.map((r: { text: string }) => r.text)).toEqual(['Prezent dla Oli']);
  expect(mine.off).toEqual(['pit']);

  const wrong = [
    { title: '', day: '2026-12-22' },
    { title: 'x', day: 'jutro' },
    { title: 'x'.repeat(121), day: '2026-12-22' },
    { title: 'x', day: '2026-12-22', source: '<b>' },
  ];
  for (const data of wrong) expect((await a.request.post('/api/reminders', { data })).status()).toBe(400);
  expect((await a.request.post('/api/reminders/close', { data: { key: 'DROP TABLE' } })).status()).toBe(400);
  expect((await a.request.put('/api/reminders/kinds', { data: { off: ['mail'] } })).status()).toBe(400);
  expect((await a.request.get('/api/reminders?day=jutro')).status()).toBe(400);
  await Promise.all([a.close(), b.close(), c.close()]);
});

test('an owner cannot hand the household to a person of another household', async ({ browser }) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()]);
  await signUp(a);
  await signUp(b);
  const stranger = (await (await b.request.get('/api/auth/me')).json()).id;
  const invite = await (
    await a.request.post('/api/household/invites', {
      data: { email: `${Date.now()}@example.com`, role: 'child' },
    })
  ).json();
  const kid = await browser.newPage();
  await kid.request.post('/api/auth/join', {
    data: { token: invite.token, name: 'Kuba', password: 'correct-horse' },
  });
  const r = await a.request.post('/api/auth/delete', {
    data: { successor: stranger },
  });
  expect(r.status()).toBe(400);
  expect((await (await b.request.get('/api/auth/me')).json()).role).toBe('owner');
  const kidId = (await (await kid.request.get('/api/auth/me')).json()).id;
  const promote = { role: 'viewer' };
  expect((await b.request.patch(`/api/household/members/${kidId}`, { data: promote })).status()).toBe(404);
  expect((await kid.request.get('/api/household/visibility')).status()).toBe(403);
  await Promise.all([a.close(), b.close(), kid.close()]);
});

test('a file too large to read is refused at every door, and the server lives', async ({ page }) => {
  await signUp(page);
  const files = {
    csv: `${';'.repeat(9)}\n`.repeat(60_000),
    rows: 'a;b\n'.repeat(100_001),
    html: `<html><table>${'<tr><td>1'.repeat(130_000)}`,
    mt940: `:20:A\n${':61:2612011201D1,00NTRF\n'.repeat(100_001)}`,
  };
  for (const [kind, text] of Object.entries(files)) {
    for (const url of [
      'imports/recognise',
      'imports/broker',
      'bank/preview',
      'bank/import',
      'loans/history',
    ]) {
      const file = { name: `${kind}.csv`, mimeType: 'text/csv', buffer: Buffer.from(text) };
      const r = await page.request.post(`/api/${url}`, { multipart: { file } });
      expect(r.status(), `${kind} ${url}`).toBe(400);
      expect((await r.json()).message).toContain('Pobierz krótszy okres');
    }
  }
  expect((await page.request.get('/api/health')).ok()).toBe(true);
});

test('the server answers at once while a file as large as allowed is being read', async ({ page }) => {
  await signUp(page);
  const row = '2026-01-01;Zakup numer 1;Sklep;-1,00\n';
  const file = { name: 'duzy.csv', mimeType: 'text/csv', buffer: Buffer.from(row.repeat(99_000)) };
  let reading = true;
  const started = Date.now();
  const read = page.request
    .post('/api/imports/recognise', { multipart: { file } })
    .finally(() => (reading = false));
  const waits: number[] = [];
  while (reading) {
    const asked = Date.now();
    expect((await page.request.get('/api/health')).ok()).toBe(true);
    waits.push(Date.now() - asked);
    await new Promise((r) => setTimeout(r, 20));
  }
  const whole = Date.now() - started;
  expect((await read).ok()).toBe(true);
  expect(waits.length).toBeGreaterThan(3);
  // A server that reads by itself keeps one question waiting for nearly the whole reading, on any machine.
  expect(Math.max(...waits)).toBeLessThan(whole / 2);
});

test('the files of the app come compressed, with the long cache; answers of the API do not', async ({
  playwright,
  baseURL,
}) => {
  const as = async (path: string, accept: string) => {
    // A client that shows the headers as they came.
    const r = await fetch(`${baseURL}${path}`, { headers: { 'accept-encoding': accept } });
    const plain = await r.text();
    return { status: r.status, headers: r.headers, length: Number(r.headers.get('content-length')), plain };
  };
  const page = await as('/', 'identity');
  const script = /src="(main-[\w-]+\.js)"/.exec(page.plain)![1];
  const [none, gzip, br] = await Promise.all(
    ['identity', 'gzip', 'br, gzip'].map((a) => as(`/${script}`, a)),
  );
  expect(none!.headers.get('content-encoding')).toBeNull();
  expect(gzip!.headers.get('content-encoding')).toBe('gzip');
  expect(br!.headers.get('content-encoding')).toBe('br');
  expect(br!.length).toBeLessThan(gzip!.length);
  expect(gzip!.length).toBeLessThan(none!.length / 2);
  for (const r of [none!, gzip!, br!]) {
    expect(r.plain).toBe(none!.plain);
    expect(r.headers.get('content-type')).toContain('javascript');
    expect(r.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(r.headers.get('vary')).toContain('Accept-Encoding');
  }
  const opened = await as('/loans', 'br');
  expect(opened.headers.get('content-type')).toContain('text/html');
  expect(opened.plain).toBe(page.plain);

  expect((await as('/main-AAAAAAAA.js', 'br')).status).toBe(404);
  const api = await playwright.request.newContext({ baseURL });
  const answer = await api.get('/api/auth/signup', { headers: { 'accept-encoding': 'br, gzip' } });
  expect(answer.headers()['content-encoding']).toBeUndefined();
  await api.dispose();
});

test('the crest of one person shows nothing of another, in another home or in the same one', async ({
  browser,
}) => {
  const [ola, jan, obcy] = await Promise.all([browser.newPage(), browser.newPage(), browser.newPage()]);
  await Promise.all([signUp(ola), signUp(jan), signUp(obcy)]);
  const { householdId } = await (await ola.request.get('/api/auth/me')).json();
  await joinHousehold(jan, householdId, 'owner');
  await upload(
    ola.request,
    xtbFile([
      ['Deposit', null, '2020-01-02T08:00:00', 5000, 'Blik'],
      ['Stock purchase', 'AAA.PL', '2020-01-02T10:00:00', -1000, 'OPEN BUY 10 @ 100.00'],
    ]),
  );
  const hers = await (await ola.request.get('/api/badges')).json();
  expect(hers.level).toBe(2);
  for (const other of [jan, obcy]) {
    const page = await other.request.get('/api/badges');
    const theirs = await page.json();
    expect(theirs.level).toBe(1);
    expect(JSON.stringify(theirs)).not.toMatch(/2023-01-02|firstPurchase|investingYears/);
    expect(await (await other.request.get('/api/badges/news')).text()).not.toMatch(/patience|firstPurchase/);
    await other.goto('/crest');
    await expect(other.getByText('Na starcie')).toBeVisible();
    await expect(other.getByText('Pierwsza inwestycja')).toHaveCount(0);
  }

  // Signs hidden with "x" belong to one person: nobody else sees or changes them.
  const hiddenOf = async (page: typeof ola) => {
    const signs = await (await page.request.get('/api/badges/signs')).json();
    return [...signs.rules, ...signs.streaks]
      .filter((x: { hidden: boolean }) => x.hidden)
      .map((x: { id: string }) => x.id);
  };
  expect((await ola.request.post('/api/badges/hide', { data: { sign: 'patience' } })).status()).toBe(204);
  expect((await ola.request.post('/api/badges/hide', { data: { sign: 'firstPurchase' } })).status()).toBe(
    400,
  );
  for (const other of [jan, obcy]) {
    expect(await (await other.request.get('/api/badges/signs')).text()).not.toMatch(/2023-01-02/);
    expect(await hiddenOf(other)).toEqual([]);
    expect((await other.request.post('/api/badges/show', { data: {} })).status()).toBe(204);
    expect((await other.request.post('/api/badges/hide', { data: { sign: 'orchard' } })).status()).toBe(204);
  }
  expect(await hiddenOf(ola)).toEqual(['patience']);
  await Promise.all([ola.close(), jan.close(), obcy.close()]);
});

test('prices of flats nearby answer only people who save, with no single sale and nothing kept', async ({
  browser,
}) => {
  const [owner, viewer, stranger] = await Promise.all([1, 2, 3].map(() => browser.newPage()));
  await Promise.all([owner, viewer, stranger].map((p) => signUp(p)));
  const { householdId } = await (await owner.request.get('/api/auth/me')).json();
  await joinHousehold(viewer, householdId, 'viewer');
  const question = { lat: 52.2297, lon: 21.0122, area: 55, consent: true };

  expect((await viewer.request.post('/api/things/nearby-sales', { data: question })).status()).toBe(403);
  const mine = await (await owner.request.post('/api/things/nearby-sales', { data: question })).json();
  expect(Object.keys(mine).toSorted()).toEqual(['answeredOn', 'count', 'hint', 'km']);
  expect(Object.keys(mine.hint).toSorted()).toEqual([
    'count',
    'high',
    'indexQuarter',
    'low',
    'median',
    'newest',
  ]);
  const theirs = await (await stranger.request.post('/api/things/nearby-sales', { data: question })).json();
  expect(theirs).toEqual(mine);
  expect((await (await owner.request.get('/api/things')).json()).things).toEqual([]);
  await Promise.all([owner, viewer, stranger].map((p) => p.close()));
});
