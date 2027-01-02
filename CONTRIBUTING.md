# Contributing

Ideas, bug reports and changes are welcome, in English or Polish.

## Reporting

[Look through the issues](https://github.com/the-attic-lab/open-fiorino/issues?q=is%3Aissue) first, also the closed ones: somebody may have met the same. If so, add there what is different for you. Otherwise [open a new one](https://github.com/the-attic-lab/open-fiorino/issues/new/choose), one problem in each.

- **A bug:** open an issue with what you did, what you saw, what you expected, and the version (`docker compose exec app openfiorino version`, or `git log -1 --format=%h` in the code).
- **An idea:** open an issue before you write code, so nobody works for nothing.
- **A proposed solution, if you have one:** put it in the same issue, best with the code or a link to your branch. A small fix may come as a pull request right away, without an issue. It is not required: a report alone helps too.
- **A security problem:** never in a public issue; see [SECURITY.md](SECURITY.md).
- **A file that does not import:** describe the headers and make up a few rows in the same layout.
- **Never attach a real statement, a screenshot with real amounts, an account number or a log with e-mail addresses.** Issues are public and stay in copies.

## Finding the cause of a bug

You can help without writing code: a bug with a known cause is half mended.

1. Check that it is still there in the [newest version](https://github.com/the-attic-lab/open-fiorino/releases).
2. Find the shortest way to it: which screen, which clicks, which data. Try another browser and a narrow window.
3. Look where it breaks:
   - the server: `docker compose logs --tail 100 app`,
   - the browser: the "Console" and "Network" tabs of its developer tools (F12).
4. Repeat it on invented data, in the app run from the code (`npm run dev`) or on a new account.
5. Write in the issue what you found, also when you did not get to the end.

A wrong amount: give the numbers that go in, the result you expected and how you counted it. [docs/calculations.md](docs/calculations.md) and the documents beside it say how the app counts.

## Solving an issue

1. Pick one. [Good first issues](https://github.com/the-attic-lab/open-fiorino/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22) are small, and with [help wanted](https://github.com/the-attic-lab/open-fiorino/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22) nobody is working on it.
2. Write in it that you take it, and for anything larger than a small fix how you want to do it. Wait for an answer before a large change.
3. For a bug, first write a test that fails because of it, then the fix.
4. Send it as below, with `Fixes #12` in the description of the pull request: the issue closes by itself after merging.
5. Cannot finish? Write so, with what you know already, and somebody else can go on.

## Sending a change

1. Fork the repository and make a branch from `main`.
2. You need Node 24 or newer and Docker:

   ```bash
   npm install
   npx playwright install chromium --only-shell
   npm run dev     # the app with reload: http://localhost:4401
   ```

3. Make one change at a time, with tests, the documents it affects and a line in [the changelog](#the-changelog).
4. `npm run check` must pass. It takes a few minutes; `npm run check:fast` leaves out the browser tests.
5. Open a pull request: what changes for a person, why, and pictures of changed screens with invented data.

GitHub then runs the steps of `npm run check`, the browser tests in three parts, looks for known holes in the libraries and the image, and starts the app from `compose.yml` (`.github/workflows/check.yml`). When a browser test fails there, its trace is in the `test-results` of that part.

Good first changes:

- A bank or broker the app does not read yet: [docs/integrations.md](docs/integrations.md#adding-one).
- A new language: [Texts](#texts).

What you send comes under the licence of the project, [AGPL-3.0](LICENSE). Do not bring in code or libraries whose licence does not allow it.

An AI agent may write the code; you answer for it, so read it before you send it. Agents start from [AGENTS.md](AGENTS.md).

The rest of this document is the rules of the code.

## The changelog

[CHANGELOG.md](CHANGELOG.md) is for people who use the app, not for programmers.

- A change they will notice gets its line under `## Unreleased`, in the same pull request: a new thing, something that works or looks another way, a fix of something that annoyed. Tests, tidying and libraries get none.
- Start with what a person can do now, in bold, in one or two sentences. No names of files or classes. A step to do by hand after an update begins with **To do:**.
- A larger change, such as a new screen or a new way of doing something, gets a recording: a silent WebP loop of 8 to 15 seconds in `docs/changes`, 960 px wide, up to 1.5 MB, of the app in English with invented data. Under the line: `![What is seen](docs/changes/name.webp)`, with a description for those who cannot see it. If you cannot make one, say so in the pull request; it is added before the release.
- `.gitattributes` keeps both lines when two changes add one at the same time.

## Releasing a version

For the maintainer. Choose the kind by [docs/image.md](docs/image.md#what-may-change-between-versions).

1. On `main`, with nothing left to commit:

   ```bash
   npm run release -- minor      # or patch, major, or a number such as 0.2.0
   ```

   It moves "Unreleased" of the changelog under the new number, raises `package.json` and makes one commit, `chore: version 0.2.0`.

2. Send it: `git push`.

GitHub does the rest (`.github/workflows/release.yml`), after every check of that commit has passed: builds the image for amd64 and arm64, publishes it with the number and as `latest`, tags the commit and makes a release with the part of the changelog, `compose.yml` and `env.example`. It takes about half an hour. Look at the [runs](https://github.com/the-attic-lab/open-fiorino/actions) and then at the [releases](https://github.com/the-attic-lab/open-fiorino/releases).

- A check failed: nothing was published. Send the fix; the version goes out with it.
- Publishing failed: "Re-run failed jobs" on the page of the run.
- A mistake in a published version: release the next patch. A number is never used twice.

Actions in the workflows are pinned to a commit, with the version beside it; Dependabot proposes newer ones.

## Commits and language

- Conventional commits, one short line in English: `feat: add envelope transfers`. No body and no trailers.
- Code, comments, addresses, commits and documentation are in English. The app speaks Polish and English, through files with texts (below).
- No personal data, no paths from your own computer and no real statements, also in tests and screenshots. Test data is invented.
- Before a commit: `npm run check`.
- What can be checked by a program is checked by `npm run lint`: oxlint (no `any`, no unused imports), `scripts/check-rules.mjs` (no `$any`, no `::ng-deep` outside `ui`, no rules turned off, no parked tests, no forms without `uiForm`, no `HttpClient` outside `core/api.ts`, design tokens) and `scripts/check-texts.mjs` (texts). A new rule goes there, not only into this file.

## Texts

Everything a person reads is in one file per app and language: `apps/web/src/i18n/pl.json` and `en.json` for the screens and `apps/api/src/i18n/pl.json` and `en.json` for answers of the server. Keys are English: `loans.addLoan`. English texts use the words of the [glossary](docs/glossary.md), on the screens and in the answers of the server.

| Where | How |
|---|---|
| Template | `{{ 'loans.addLoan' \| transloco }}`, with values `{{ 'loans.leftCountOf' \| transloco: { leftCount: 3, total: 12 } }}` ([Transloco](https://jsverse.gitbook.io/transloco)) |
| Code of the web app | `tr('loans.addLoan')`, `tr('loans.endsOn', { end })` from `core/i18n.ts` |
| A number with a word | `plural(n, 'loans.monthCount')`; `pl.json` has `.one`, `.few` and `.many`, `en.json` has `.one` and `.other` |
| Server | `tr(...)` and `plural(...)` from `i18n/texts.ts`; an exception takes `problem('common.noLoan')`, a zod schema `says('common.giveName')` |

- An error of the API has a `message` for the person and a `code`, the key, which stays the same in every language.
- A whole sentence is one key with values, not pieces joined in code: another language has another word order.
- `npm run lint` finds missing keys, unused ones and Polish typed into the code; in every other language also a missing key or form of a number, other `{{values}}`, the name of the app typed in and Polish letters.
- The name of the app is only `{{app}}`; `tr` (both apps) and the `transloco` pipe fill it, from `APP_NAME` on the server and `core/app-name.ts` in the web app.
- A new key goes into both languages. An integration brings `pl.json` and `en.json`.

How the web app picks its language, before anything shows (`startLanguage` in `core/i18n.ts`):

- The saved choice of the signed-in person (`/account`, "Język"), else the first language of the browser's list the app knows, else English. Before signing in the browser decides.
- Texts load once, before the app starts: a new choice, signing in with a choice other than the browser's and signing out load the page again.
- English writes dates and numbers as the browser's English region does (`en-US`), else as in Great Britain; `zł` stays after an amount in both languages.
- A field for a number is `<input uiInput uiNumber>`: it takes what the app shows in that language and both decimal signs, and asks when `1,234` could be read two ways.

How a server text gets its language:

- Each request has one: the person's saved choice (`users.language`: `auto`, `pl` or `en`), else the language the web app sends in `X-Language`, else Polish. The browser's own `Accept-Language` is not used.
- An agent (an API token) and work in the background have no app: the saved choice, else the language the person last used the app in (`users.last_language`), else Polish. Background work runs inside `inLanguage(lang, …)`.
- `tr` reads the language of the work in progress (`AsyncLocalStorage`), also after waits, so parallel requests never mix. Read a text only while a request runs, never while a module loads: a constant takes a key and calls `tr` when used. `i18n/loading.spec.ts` fails otherwise.
- Dates and numbers inside a text use `locale()`, not `'pl-PL'`.
- Texts saved in the database (names of categories, envelopes and accounts, notes on an import) stay in the language they were saved in. Starting names are written in the language of the person who creates them.
- Names from Polish law (IKE, IKZE, PPK, PIT-38, PIT-8C, ZUS) stay Polish in English texts, with a short explanation where they stand alone.
- To add a language to the web app: translate `pl.json` into a file beside it and name it with its locale in `LANGUAGES` in `core/i18n.ts`. Dates and amounts follow that locale in `ui/format.ts`.

## Backend: `apps/api` (NestJS)

Technical things are done once. Only the logic in services differs.

| You need | Use |
|---|---|
| A route | signing in is the default; `@Public()` and `@TokenAuth()` are exceptions |
| Who asks | `@CurrentUser() user`: the person, their household and role |
| Who sees what | `Access.scope(user)`: level of an account, `ids(kind, need)`, `need(...)`; nothing else decides about access |
| Role on a route | reading for everyone, writing for owner and manager by default; otherwise `@Roles(...)` |
| A way of signing in | an entry in `auth/ways.ts`, `@SignInWay('…')` on each route of its own |
| "Confirm it is you" | `@Confirmed()` on the route; `@Confirmed('sometimes')` and `auth.requireConfirmed(session)` where only some requests need it. The web app opens its window by itself after the refusal |
| Role in a service | `@Writes()` on every method that changes household data (`@Writes('owner')`: owner only); it also covers MCP |
| Data of a request | `@ValidBody(Schema)`, `@ValidQuery(Schema)` with a zod schema |
| A list | `ListSpec` + `@ListParams(SPEC)` + `lists.page(SPEC, user, query)`: pages, sorting, `q` and filters come with it |
| Database | `Db`: `query`, `one`, `first` (the row must exist), `tx`; always with `$1` parameters |
| Dates and money | `common/dates.ts` (`today`, `addDays`, `daysBetween`, `monthEnd`), `common/money.ts` (`grosze`, `round2`, `sumMoney`) |
| File upload | `upload` and `fileOf` from `common/upload.ts`, a JSON field through `jsonField` |
| A log line | a plain literal or ``logLine`…` `` from `common/log.ts` |
| A database change | a new file `migrations/YYYYMMDDHHMM_name.sql`; existing ones never change; every foreign key gets an index |
| An outside source | an abstract class + the real version + a fake one (`FAKE_PRICES=1`) |

A list with filters is one description:

```ts
export const OPERATIONS: ListSpec = {
  select: 'o.id, o.time, o.amount',
  from: 'broker_ops o',
  scope: (s) => s.accounts('broker', 'o.account_id'),
  key: 'o.id',
  sort: { time: 'o.time' },
  defaultSort: '-time',
  search: ['o.comment'],
  filters: { type: filter.oneOf('o.type', OP_TYPES), from: filter.dateFrom('o.time') },
};
```

and gives `GET /api/investments/operations?type=buy,sell&from=2024-01-01&q=cdr&sort=-time&page=2`.

- A controller only joins a route with a service.
- Calculations are pure functions without a database or a clock (`engine.ts`), tested on their own.
- `npm run check:fast` runs the unit tests with coverage: engines, parsers and view models need at least 95% of branches (the list is in `scripts/coverage.mjs`). `npm run coverage` is that step alone.
- `npm run coverage:all` adds the browser tests, with every window they open and every server they start. It prints the lines of each file that ran in any test and the ten files with most lines that did not, and fails below a floor for each app (`scripts/coverage-all.mjs`). It takes a few minutes, so it is not a part of `npm run check`. `-- --report` counts again without running.
- `npm run mutate -- apps/api/src/tax/engine.ts` breaks an engine piece by piece and lists the changes no test notices. Each gets a test, unless it does not affect the result.
- A browser check waits up to 15 s (`expect` in `playwright.config.ts`), so a busy machine does not fail it. A test sets more only for slow work it names; less never. Failed tests are not retried: a retry hides real faults.
- The browser tests live on one fixed day (`FIXED_DAY` in `e2e/fixed-day.ts`), from noon UTC on: the tests, every server, the commands they start, the queries they send (`now()`, `current_date`) and every browser window. Hours and minutes go on. `E2E_DAY=2028-02-29 npm run e2e` runs them on another day, `E2E_DAY=any` on a random one of the next four years. GitHub does the second every Monday, apart from merging (`.github/workflows/any-day.yml`); the day it took is in the summary of the run. The built app knows nothing of it: Node loads `e2e/clock.mjs` through `NODE_OPTIONS`, and the browser gets it as a script of each window. `e2e/fixed-day.spec.ts` fails when they disagree.
- A test whose story needs dates of one day, such as a tax year with checked rules, takes `onDay('2026-12-20')` from `e2e/on-day.ts` instead of `test`: it gets a server, a database and windows of its own on that day. The rest counts its dates from `new Date()`, so it holds on any day.
- A test that fails now and then: run it with `--repeat-each=30 --workers=8` while a full run goes on beside it (another `E2E_PORT` and database), then undo the suspected cause and see it fail. Causes found so far:
  - Typing over a field the app is still filling: wait for its value first (`toHaveValue`).
  - A one-time code asked for twice: after the 30 s window moves, the second is a new code. Keep it in a variable.
  - Polling a folder for a file still being written: count only finished files.
  - Focus moved a moment after a redraw: the next key lands on the page. Move it in `afterNextRender`.
  - Reading a state right after a log line written halfway through the work: poll the state itself.
  - A port the system chose, closed and handed over: an outgoing connection takes it first. `freePort()` gives each worker its own ports after `E2E_PORT`, below the range of outgoing connections.
  - Opening a page while the shared server still syncs prices for another test: the page keeps that first answer. Open it again until the answer says the sync is over.
- `ownServer` gives each worker its own database, so a test may run in several workers at once.
- `e2e/upgrade.spec.ts` checks that a database of every earlier version, and an empty one, goes through all migrations.
- Household data (envelopes, categories, rules) is limited by `household_id`. Account data takes its ids from `Access`. Never write an ownership condition of your own. A new route gets a test in `e2e/security.spec.ts` and `e2e/household.spec.ts`.
- An error for a person is a Nest exception with a sentence that says what to do.

## Frontend: `apps/web` (Angular)

```
src/app/ui        library: looks only, knows nothing of data or the API
src/app/core      Api, get/getPage, texts, signing in
src/app/shell     layout and menu (a new screen = an entry in nav.ts and app.routes.ts)
src/app/features  screens (*.page.ts) and their components
src/i18n          texts
```

- Look in `ui` first. When something is missing and will be useful twice, add it there, not on the screen.
- The pieces are listed in `ui/index.ts`; each has a description above its class. Which one to use, and all colours, sizes and corners: [docs/design.md](docs/design.md).
- Writing actions (buttons, fields that save at once, uploads) show only when `auth.canWrite()`. `e2e/roles.spec.ts` checks it.
- Amounts, dates and words are formatted by `ui/format.ts` (`money`, `day`, `longMonth`, `weekday`, `capital`, `plain`); the current day is `today()` from `core/today.ts`. An answer that stays on screen while a new one loads is `latest()` from `core/api.ts`, a delayed search field `debounce()` from `core/debounce.ts`, a change saved at once with a note below the card `attempt()` from `core/submit.ts`.
- Components are standalone, `OnPush`, on signals. Read through `get` and `getPage`, write through `Api`, errors through `errorText`.
- The type of a read must fit the answer of the server: `npm run lint` compares them ([docs/answers.md](docs/answers.md)). A new answer needs no entry anywhere: write the read with its address and type, `get<LoanSummary[]>(() => ({ url: 'loans' }))`, and the check finds it, matches its route and fails when they differ. Mend a difference at its source, never with `as` or `any`.
- A form is always `<form [uiForm]="form" (submitted)="save()">` with `form = new Submit()` and buttons in `<ui-actions>`. Missing fields and server errors show at the field by themselves when its `name` is the same as in the API. Put `required`, `min`, `max` and `step` on the field; a number is `<input uiInput uiNumber>`.
- Saving: `if (!(await this.form.run(() => this.api.post(…)))) return;`. No `busy` or `error` signals of your own.
- The answer to an action ("Zapisane", "Usunięte" with "Cofnij") is a toast through `Toast` of `ui`, never a `ui-notice` line or a `MatSnackBar` of your own; a lasting state, a problem of a field and a result to copy stay on the page ([docs/design.md](docs/design.md#toast-or-ui-notice)).
- Choices of a view (filter, range, tab) live in the address through `urlState` (`core/url-state.ts`). Keys in `push` add a history entry, so "back" returns to the previous view; search text only replaces the current one.
- A table takes its rows from a data source (`core/data-source.ts`), never from reads of its own: `serverSource` for a list read page by page, `localSource` for rows already in the browser. Each list has a file `<name>.source.ts` with the address, the type of a row and the filters; the component only shows it:

  ```ts
  export const messagesSource = () =>
    serverSource((query) => getPage<Message>(() => ({ url: 'mail/messages', query: query() })), {
      order: '-received',
      pageSize: 20,
      filters: { status: '' },
      address: true,
    });
  ```

  Write the read inside it, so `npm run lint` still checks its answer. `address: true` keeps search, filters and order of the main list of a screen in the address; `scope` names the one thing a list is about (an account). How the table uses it: [docs/design.md](docs/design.md#tables-and-marks-of-trades).
- The first load shows `ui-skeleton`; no data shows `ui-empty` with what to do next.
- Failed data shows `app-failure` in place of what it would fill, never a skeleton or a bare line: `@if (x.value(); as v) {…} @else if (x.error()) { <app-failure [of]="x" /> } @else { <ui-skeleton /> }`. Inside a card of its own use `<app-failure small>`. `get` gives no value after an error, so the rest of the screen still draws; data already shown stays when a later read fails (`latest`).
- On a line chart, trades are bars below the line and a second line (the market) appears on demand.
- Filters fit one line: a search field and the "Advanced filters" button.
- No cryptic notes. Details go in full sentences into `ui-details`, closed by default.
- Polish texts avoid gendered forms.
- An event handler must not return `false`: Angular would stop the default action, such as submitting a form.
- Every screen works at 390 px and from the keyboard. Add a new one to `VIEWS` in `e2e/seed.ts`: it gets tests of its own for six widths, long names, cut texts, accessibility and roles.
