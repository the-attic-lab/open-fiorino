import type { Page } from '@playwright/test';
import { inYears, mbankFile, signUp, sql, upload, uploadBank, xtbFile } from './helpers';

export const LONG =
  'Przedsiębiorstwo Handlowo-Usługowe Konstantynopolitańczykowianeczka i Wspólnicy sp. z o.o.';

/** Every view with everyday data. New views belong here: each gets its own tests in `ui-quality` and `roles`. */
export const VIEWS = [
  '/dashboard',
  '/budget',
  '/budget/spending',
  '/accounts',
  '/transactions',
  '/envelopes',
  '/investments',
  '/investments/assets',
  '/investments/assets?view=map',
  '/investments/operations',
  '/investments/results',
  '/investments/income',
  '/investments/costs',
  '/investments/assets?view=mix',
  '/investments/results?view=sold',
  '/investments/accounts',
  '/tax',
  '/loans',
  '/loans/plan',
  '/loans/new',
  '/things',
  '/things/new',
  '/accounts/deposits/new',
  '/import',
  '/import?source=connect',
  '/settings',
  '/settings/account',
  '/help',
  '/start',
  '/reports',
  '/reports?view=flow&range=12m',
  '/bills',
  '/bills/regular',
  '/savings',
  '/savings?method=503020',
  '/savings/50-30-20',
  '/savings/jars',
  '/investments/settings',
  '/loans/settings',
  '/businesses',
  '/dashboard?customize=1',
  '/household',
  '/crest',
  '/badges/invitation',
  '/admin/system',
];

/** Views of one thing; `{loan}` is its id in the seeded household. */
const DETAILS = [
  '/loans/{loan}',
  '/loans/{loan}?view=schedule',
  '/loans/{loan}?view=calculators',
  '/loans/{loan}?view=terms',
  '/loans/{loan}/edit',
  '/household?preview={person}',
  '/settings/account?open=agent',
  '/investments/operations?operation={typed}',
  '/investments/assets/{asset}',
  '/investments/assets/{asset}?operation={bought}',
  '/things/{thing}/edit',
  '/accounts/{account}',
  '/accounts/deposits/{deposit}',
  '/accounts/deposits/{deposit}/edit',
];
export const SCREENS = [...VIEWS, ...DETAILS];

export type Ids = Record<
  'loan' | 'person' | 'typed' | 'asset' | 'bought' | 'thing' | 'account' | 'deposit',
  number
>;
export const viewAt = (view: string, ids: Ids) =>
  view.replace(/\{(\w+)\}/g, (_, name: keyof Ids) => String(ids[name]));

/** The same household for one test; answers the views that need an id. */
export async function seed(page: Page): Promise<string[]> {
  const ids = await seedIds(page);
  return DETAILS.map((view) => viewAt(view, ids));
}

/** A household with everyday data on every screen. */
export async function seedIds(page: Page): Promise<Ids> {
  const { email } = await signUp(page);
  // Whoever runs the server sees its page too; the first account of the test server is not this one.
  await sql('UPDATE users SET server_admin = true WHERE email = $1', [email]);
  await page.request.patch('/api/auth/me', {
    data: { name: 'Konstancja Maria', household: LONG.slice(0, 60) },
  });
  const month = new Date().toISOString().slice(0, 7);
  await uploadBank(
    page.request,
    mbankFile([
      [`${month}-01`, 'BIEDRONKA 1234', '', -1312.4],
      [`${month}-01`, 'NETFLIX', '', -49],
      [`${month}-01`, LONG, LONG, -123456.78],
      [`${month}-01`, 'Wynagrodzenie', 'Firma Przykład', 219200],
    ]),
  );
  await upload(
    page.request,
    xtbFile([
      ['Deposit', null, '2020-01-02T08:00:00', 500000, 'Blik'],
      ['Stock purchase', 'AAA.PL', '2020-01-02T10:00:00', -100000, 'OPEN BUY 1000 @ 100.00'],
      ['Stock purchase', 'BRAK.PL', '2021-06-01T10:00:00', -100000, 'OPEN BUY 1234.5678 @ 81.00'],
      ['Stock sell', 'AAA.PL', '2022-06-01T10:00:00', 65000, 'CLOSE BUY 500 @ 130.00'],
    ]),
  );
  await upload(
    page.request,
    xtbFile([['Stock purchase', 'AAA.PL', '2023-01-02T10:00:00', -1000, 'OPEN BUY 10 @ 100.00']], '2000002'),
  );
  await page.request.post('/api/investments/operations', {
    data: {
      newAccount: { name: LONG.slice(0, 60), broker: 'other', wrapper: 'ike' },
      items: [{ type: 'deposit', date: `${month}-01`, amount: 123456.78 }],
    },
  });
  const netflix = (await (await page.request.get('/api/bank/transactions?q=netflix')).json()).items[0];
  for (const rule of ['netflix', LONG.slice(0, 60)])
    await page.request.patch(`/api/bank/transactions/${netflix.id}`, {
      data: { categoryId: netflix.categoryId, rule },
    });
  for (const name of [LONG.slice(0, 40), 'Hobby'])
    await page.request.post('/api/envelopes', { data: { month, name, amount: 100 } });
  const hobby = (await (await page.request.get(`/api/envelopes?month=${month}`)).json()).envelopes.find(
    (e: { name: string }) => e.name === 'Hobby',
  );
  for (const word of ['modele', LONG.slice(0, 60)])
    await page.request.post(`/api/envelopes/${hobby.id}/shops`, { data: { word } });
  // Work the crest and the moments out first, so there is something to show others.
  await page.request.get('/api/badges');
  await page.request.patch('/api/profile', {
    data: { nickname: LONG.slice(0, 40), crest: true, badges: true, homeBadges: true },
  });
  await page.request.post('/api/reminders', { data: { title: LONG, day: `${month}-01` } });
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  for (const [kind, amount] of [
    ['payment', 123456.78],
    ['income', 219200],
  ] as const) {
    await page.request.post('/api/bills', {
      data: { name: LONG.slice(0, 60), kind, amount, cycle: 'quarterly', anchor: tomorrow },
    });
  }
  const payAccount = await (
    await page.request.post('/api/bank/accounts', { data: { name: `Raty ${LONG}`.slice(0, 60) } })
  ).json();
  const me = await (await page.request.get('/api/auth/me')).json();
  const payDay = Math.min(new Date().getUTCDate(), 28);
  const loan = await page.request.post('/api/loans', {
    data: {
      payer: me.id,
      accountId: payAccount.id,
      dueDay: payDay,
      name: 'Kredyt hipoteczny na mieszkanie',
      bank: 'Bank Przykład',
      amount: 1_380_000,
      firstDue: '2022-10-15',
      months: 360,
      rate: 7.05,
      kind: 'equal',
      rateType: 'periodic',
      fixedUntil: '2027-09-30',
      indexName: 'WIBOR 6M',
      indexRate: 3.97,
      margin: 2.1,
      grace: 6,
      feePercent: 1,
      feeUntil: '2027-09-30',
    },
  });
  const home = await (
    await page.request.post('/api/things', {
      data: {
        kind: 'home',
        name: LONG.slice(0, 60),
        boughtOn: '2022-09-30',
        price: 1_725_000,
        owner: 'shared',
        loanId: (await loan.json()).id,
        soldOn: null,
        values: [{ date: '2025-06-30', value: 1_999_999.99 }],
      },
    })
  ).json();
  await page.request.post('/api/things', {
    data: {
      kind: 'car',
      name: `Samochód ${LONG}`.slice(0, 60),
      boughtOn: '2023-04-12',
      price: 123_456.78,
      owner: me.id,
      loanId: null,
      soldOn: null,
      values: [{ date: '2025-04-12', value: 98_765.43 }],
    },
  });
  const deposit = await (
    await page.request.post('/api/deposits', {
      data: {
        bank: LONG.slice(0, 60),
        owner: me.id,
        amount: 23_456.78,
        rate: 5.35,
        startOn: `${Number(month.slice(0, 4)) - 1}${month.slice(4)}-15`,
        months: 24,
        capitalization: 'quarterly',
      },
    })
  ).json();
  const { installment } = await (await page.request.get(`/api/loans/${(await loan.json()).id}`)).json();
  await page.request.post('/api/bank/transactions', {
    data: {
      accountId: payAccount.id,
      date: installment.due,
      amount: -installment.payment,
      description: LONG,
    },
  });
  await page.request.post(`/api/loans/${(await loan.json()).id}/events`, {
    data: { type: 'overpayment', date: '2024-03-20', amount: 123_456.78, effect: 'shorter' },
  });
  const methods = await page.request.put('/api/savings', {
    data: { jars: true, payFirst: true, payFirstDay: 1, week52: true, week52Start: `${month}-01` },
  });
  if (!methods.ok()) throw new Error(await methods.text());
  await page.request.post('/api/savings/jars', {
    data: {
      name: LONG.slice(0, 40),
      target: 1_234_567.89,
      monthly: 25_000,
      due: inYears(4, '12'),
      initial: 1000,
    },
  });
  const firm = await (
    await page.request.post('/api/bank/accounts', { data: { name: LONG.slice(0, 60) } })
  ).json();
  await page.request.patch(`/api/bank/accounts/${firm.id}`, {
    data: { balance: 1_234_567.89, balanceDate: new Date().toISOString().slice(0, 10) },
  });
  for (const back of [1, 2, 3]) {
    const d = new Date();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - back);
    await page.request.post('/api/bank/transactions', {
      data: { accountId: firm.id, date: d.toISOString().slice(0, 10), amount: -4321.5, description: LONG },
    });
  }
  const business = await page.request.post('/api/businesses', {
    data: {
      name: LONG.slice(0, 60),
      accountId: firm.id,
      tax: 'lump',
      lumpRate: 8.5,
      zus: 'full',
      vat: 'monthly',
    },
  });
  await page.request.post(`/api/businesses/${(await business.json()).id}/leases`, {
    data: {
      name: LONG.slice(0, 60),
      lessor: LONG.slice(0, 60),
      firstDue: `${Number(month.slice(0, 4)) - 1}${month.slice(4)}-15`,
      months: 36,
      installment: 123456.78,
      buyout: 12345.67,
    },
  });
  await page.request.post('/api/auth/tokens', { data: { name: LONG.slice(0, 60), scope: 'read' } });
  const invited = await page.request.post('/api/household/invites', {
    data: { email: `${Date.now()}@example.com`, role: 'child' },
  });
  const invite = await invited.json();
  const guest = await page
    .context()
    .browser()!
    .newContext({ baseURL: new URL(invited.url()).origin });
  const kid = await (
    await guest.request.post('/api/auth/join', {
      data: { token: invite.token, name: 'Bartłomiej-Konstanty Wielkopolski', password: 'correct-horse' },
    })
  ).json();
  await guest.close();
  await page.request.post('/api/household/invites', {
    data: { email: `czeka-${Date.now()}@example.com`, role: 'viewer' },
  });
  const loanId = (await loan.json()).id;
  const [typed] = (await (await page.request.get('/api/investments/operations?source=manual')).json()).items;
  const [bought] = (await (await page.request.get('/api/investments/operations?type=buy')).json()).items;
  return {
    loan: loanId,
    person: kid.id,
    typed: typed.id,
    asset: bought.instrumentId,
    bought: bought.id,
    thing: home.id,
    account: firm.id,
    deposit: deposit.id,
  };
}
