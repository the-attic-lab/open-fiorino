import { type Browser, type BrowserContext, test as base } from '@playwright/test';
import { type Role, sql, testServer } from './helpers';
import { type Ids, seedIds, viewAt } from './seed';

type State = Awaited<ReturnType<BrowserContext['storageState']>>;
interface Home {
  state: State;
  ids: Ids;
}
interface Seeded {
  /** The language the household starts in and its first person chooses; `test.use` sets it for a file. */
  homeLanguage: 'pl' | 'en';
  /** The household with everyday data, made once for each worker. Tests that use it only look. */
  home: Home;
  /** Signed-in people of that household who may do less; everything is switched on for them. */
  guests: Record<'viewer' | 'importer', State>;
}

const EVERYTHING = {
  saving: true,
  investing: true,
  loans: true,
  reports: true,
  tax: true,
  business: true,
};

async function guest(browser: Browser, baseURL: string, home: Home, role: Role): Promise<State> {
  const owner = await browser.newContext({ baseURL, storageState: home.state });
  const invite = await (
    await owner.request.post('/api/household/invites', {
      data: { email: `${crypto.randomUUID()}@example.com`, role },
    })
  ).json();
  const context = await browser.newContext({ baseURL });
  await context.request.post('/api/auth/join', {
    data: { token: invite.token, name: role, password: 'correct-horse' },
  });
  // Running the server gives no right in the home: they find nothing that writes on its page either.
  await sql('UPDATE users SET server_admin = true WHERE id = $1', [
    (await (await context.request.get('/api/auth/me')).json()).id,
  ]);
  await context.request.patch('/api/layout/features', { data: EVERYTHING });
  const state = await context.storageState();
  await owner.close();
  await context.close();
  return state;
}

/** Tests that start signed in to the household with everyday data; `open` takes an address from `SCREENS`. */
export const test = base.extend<{ open: (view: string) => Promise<void> }, Seeded>({
  homeLanguage: ['pl', { scope: 'worker', option: true }],
  home: [
    async ({ browser, homeLanguage }, use, worker) => {
      const context = await browser.newContext({
        baseURL: testServer.url ?? worker.project.use.baseURL,
        extraHTTPHeaders: { 'X-Language': homeLanguage },
      });
      const ids = await seedIds(await context.newPage());
      if (homeLanguage !== 'pl')
        await context.request.patch('/api/auth/me', { data: { language: homeLanguage } });
      await use({ state: await context.storageState(), ids });
      await context.close();
    },
    { scope: 'worker' },
  ],
  guests: [
    async ({ browser, home }, use, worker) => {
      const url = testServer.url ?? worker.project.use.baseURL!;
      await use({
        viewer: await guest(browser, url, home, 'viewer'),
        importer: await guest(browser, url, home, 'importer'),
      });
    },
    { scope: 'worker' },
  ],
  storageState: async ({ home }, use) => use(home.state),
  open: async ({ page, home }, use) =>
    use(async (view) => {
      await page.goto(viewAt(view, home.ids));
      await page.waitForLoadState('networkidle');
      // Under load the network can go quiet before the app has drawn its first screen.
      const main = page.locator('main').first();
      // A blip of the machine's network (ERR_NETWORK_CHANGED) can drop a script of the app; one reload fetches it again.
      await main.waitFor({ timeout: 15_000 }).catch(async () => {
        await page.reload();
        await main.waitFor();
      });
    }),
});
