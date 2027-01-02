# Architecture

```
browser ── Angular (static files) ─────────┐
AI agent ── MCP over HTTP ─────────────────┤
mailbox ◄── IMAP, read-only ───────────────┤
banks ◄── Enable Banking, read-only ───────┤
                                           ▼
                                  NestJS ── Postgres
                                     │
        Yahoo Finance or EODHD, when on, and GPW (prices), NBP (rates), Eurostat (inflation, dwelling prices), ECB and the Ministry of Finance (saving rates; bond tables, when on)
```

One Node process serves the API, the MCP server and the files of the app. Migrations run at start. Files from outside are read in short-lived child processes (`reading/`), so a bad one cannot stop the server.

| API module | Role |
|---|---|
| `badges` | the crest of five rules, moments and streaks: the catalogue, the conditions, what was earned, and what an invitation shows ([badges.md](badges.md)) |
| `auth` | accounts, sessions and the list of devices, two-step sign-in (`totp.ts`), MCP tokens, the guard of all routes; change of password and address, removal of an account |
| `account` | download of the data a person sees in full, as JSON |
| `admin` | the page of the administrator of the server: what it runs with and its copies of the database, for an account with the mark only ([administration.md](administration.md#the-page-administracja)) |
| `common` | checking of data (`zod.ts`), shared lists (`list.ts`), the access rule (`access.ts`), safe log lines (`log.ts`) |
| `i18n` | texts the server sends to people (`pl.json`, `en.json`, `texts.ts`), in the language of each request: the saved choice, else the one the web app sends (`X-Language`), else Polish; agents and background work use the language last used instead of the one sent ([CONTRIBUTING.md](../CONTRIBUTING.md#texts)) |
| `imports` | reading of sheets (`sheets.ts`), files of brokers through `integrations/` ([integrations.md](integrations.md)), preview, saving without duplicates |
| `reading` | uploaded files and PDF files from mail, each in a child process with limits of time and memory (`child.ts`); the tasks are in `files.ts`, services call `readSent`, which passes the language of the request to the child |
| `prices` | prices, splits and rates fetched in the background every few hours; the inflation index once a day |
| `investments` | the valuation engine (`engine.ts`), portfolio, operations, trades by hand; mix, plan, dividends and market (`mix.ts`, `mix.service.ts`); a close look at one operation or share with the result of each purchase (`positions.service.ts`); treasury bonds (`bonds.ts`, `bond-rates.ts`) |
| `loans` | schedule (`engine.ts`), overpayments, variable rates, grace period, bank balance, calculators, payoff plan (`payoff.ts`) |
| `bank` | statements (`parsers/`), categories, rules and own transfers (`engine.ts`) |
| `bank-sync` | transactions straight from banks with a person's own key of Enable Banking, behind `BankSource` ([bank-sync.md](bank-sync.md)) |
| `envelopes` | amounts of months, money to distribute, moving money, shops of an envelope, joining categories, the first start (`engine.ts`) |
| `budget` | the month of the household: pace, categories against the usual, payees, flows (`engine.ts`) |
| `savings` | 50/30/20, jars, pay yourself first, 52 weeks (`engine.ts`) |
| `bills` | regular payments: finding in transactions, dates, matching, warnings (`engine.ts`) |
| `business` | sole traders: reserve for taxes and ZUS, safe payout, due dates, leases (`engine.ts`; rates with year and source in `rules.ts`) |
| `dashboard` | one request gathers numbers from envelopes, investments, loans and the bank (`engine.ts`) |
| `tax` | PIT-38: FIFO at NBP rates, losses, dividends, form fields (`engine.ts`, `rules.ts`); retirement accounts (`relief.ts`, `relief-rules.ts`) |
| `reports` | yearly reports: wealth, income and spending, categories, loans (`engine.ts`) |
| `deposits` | term deposits: interest after tax day by day, their transfers and their end (`engine.ts`; the tax and its sources in `rules.ts`) ([deposits.md](deposits.md)) |
| `things` | a home, a car and other things: their value on a day, a home by the Eurostat index of dwelling prices (`engine.ts`) |
| `mcp` | tools for an agent, on the same services as the app (`read-tools.ts`) |
| `mail` | the IMAP mailbox, read-only, the password vault for PDF files, the guard of internal addresses |
| `layout` | pillars, add-ons and a person's dashboard layout; offers to turn a pillar on when data arrives (`engine.ts`) |
| `household` | invitations, roles, withdrawn access, the table of visibility, preview and "Whose money" (`engine.ts`) |
| `reminders` | a person's reminders: own and from data; ended and brought back, kinds turned off ([reminders.md](reminders.md)) |
| `search` | transactions, shares, envelopes and loans the person sees ([search.md](search.md)) |

The web app is Angular with signals and no zone: `ui` (looks), `core` (API, texts, signing in), `shell` (layout) and `features` (screens). Its texts come through Transloco from `src/i18n/pl.json`, loaded before the rest of the app. Addresses are English; `core/old-address.ts` leads the first, Polish ones to the same screens.

## Speed with many homes

A screen must not get slower with other homes on the server.

- `seen_tx` and the functions built on it start from the accounts of one home. What is the same for every row (accounts, hidden purchases and numbers) is an array found once, never a function called per row. Rows a person sees changed come from `changed_tx`, apart, so that ordinary questions stay short to plan.
- Amounts in zloty go through `inPln` (`common/access.ts`), which asks for a rate only for other currencies.
- One instrument of a home is `instrument_of`; `instruments_of` reads all instruments of the server.
- Every foreign key has an index (`e2e/fast-sums.spec.ts` checks it), and work for the whole server, such as fetching prices, reads the first row of an index per account.
- JIT of Postgres is off for the app: compiling took longer than running.

## After a file is uploaded

1. The file becomes operations in `broker_ops`. The key `(account, operation id, kind)` refuses repetitions.
2. Prices since the first trade and exchange rates are fetched in the background.
3. The chart is counted again from operations, prices and rates. Nothing is saved ahead, so a correction of data corrects the whole history at once. For 11 years it takes tens of milliseconds.

## Household and the access rule

Data belongs to a household (`households`). A person belongs to one household and has a role in it.

| Role | Sees | Changes |
|---|---|---|
| `owner` (administrator) | as an adult | accounts seen in full, household data, people and roles |
| `importer` | as an adult | uploads to own and shared accounts, own privacy and tax settings; downloads |
| `viewer` | as an adult | nothing |
| `child` | own accounts; others' and shared ones at most as a balance, hidden by default | nothing |

- Envelopes, categories and rules belong to the household (`household_id`). Everyone in it sees them.
- A bank account, a brokerage account, a loan, a thing and a deposit have an owner (`user_id`) or are shared (`user_id` empty).
- The owner sees their own account in full. Adults see a shared account in full.
- Someone else's account: the level in `account_access` for this person; without an entry an adult sees everything, a child nothing.
- Levels: `full`; `balance` (balance or value; of a loan also the next installment; without transactions, operations, the terms, schedule and changes of a loan); `hidden` (for this person the account does not exist: not in lists, sums or the export, and a question about it ends with 404).
- An administrator changes every account they see in full; one seen as a balance answers 403. An importer uploads to own and shared accounts. Who sees an account is set by its owner, of a shared one by an administrator (needs `write`, `upload` and `share` of `Scope`).
- Sums counted from transactions take only accounts seen in full. Balances and savings also count `balance` accounts.
- A business is seen like its account (`Scope` with the kind `business`), without one like an account of its owner. Business accounts are outside the household budget: envelopes, reports, bills, 50/30/20 and savings take `Scope.home()`.
- PIT-38 is personal: it counts only brokerage accounts the person alone owns (`Scope.own`). Everyone records their own past losses and PIT-8C amounts.
- Category rules are shared, so a new rule sorts transactions of all accounts of the home. The number of changed ones in the answer covers only accounts seen in full.

In code:

- `common/access.ts` is the only place with this rule. `Access.scope(person)` reads the accounts of the home with their levels once, and `Scope` answers: `level`, `ids(kind, 'balance' | 'full' | 'write')`, `own(kind)`, `need(...)` and `needRow(...)`.
- `ListSpec.scope` describes a list with `household`, `accounts` and `member`; `Lists` builds the condition.
- Accounts, loans, businesses, jars, and transactions, operations, uploads and shares on them carry `canChange` from `Scope.allows(..., 'write')`. A screen shows a button only with `canChange`, not by the role alone, so no visible button ends in 403 (`e2e/roles.spec.ts`).
- The guard of routes checks the role: GET is for everyone, changes are for `owner`. Uploads and downloads have `@Roles(...IMPORTERS)`, personal routes `@Roles(...EVERYONE)`.
- Services check it too: every method that changes household data has `@Writes()` or, for uploads and own settings, `@Imports()`, so a route and an MCP tool get the same 403. Only an administrator gets writing tools in MCP, whatever the token.
- Only adults get the table of who sees which account (`ADULTS`, `requireAdult`).
- The administrator of the server (`users.server_admin`) is a mark, not a role: routes with `@ServerAdmins()` need it and a session, and it gives nothing in a home.
- An MCP token acts as its owner. A read-only token acts as a `viewer` (a child stays a child, `lookOnly`), so no service lets it write.
- Someone whose access was withdrawn (`users.disabled_at`) cannot sign in, and their sessions and tokens are gone.
- "Whose money" (`sessions.whose`) narrows `Scope.ids`, `home` and `own` to one person's accounts or the shared ones; a single account (`level`, `need`) works as before. Changes, and whatever must cover everything (export, rules, PIT-38, menu counters), take `Scope.whole`.
- Database triggers save the default level of new accounts (`users.default_level`) when an account or a person is added and when a child becomes an adult.
- A hidden account does not give itself away indirectly: an own transfer paired with it counts as a plain expense (`seen_tx`; SQL `seen_accounts` mirrors `levelOf`), and its number in a file is answered like an unknown one. Its number disappears from transactions in `seen_tx` (SQL `hidden_numbers`); text read from `bank_tx` past `seen_tx` goes through `withoutNumbers`, and the export through `txJson`.

## A user's account

- Changing the password needs the current one and ends all other sessions. MCP tokens stay; revoke them separately in Twoje konto, "Agent AI (MCP)".
- Removing the account needs the password. Own accounts and loans go with it (`ON DELETE CASCADE` from `users`). Shared accounts, envelopes, categories and rules stay for the rest. When the only owner with access leaves, they name a successor among people with access (`onLeave` in `household/engine.ts`). The last person takes the whole home. Shared prices and rates stay.
- The export follows foreign keys with `ON DELETE CASCADE` from the person, the household, and the accounts and loans seen in full, so a new table gets into the file by itself. A row goes in when all its parents do. It leaves out sessions, backup codes, invitations, envelopes and jars a child does not see, and the columns `*_hash`, `*_secret`, `user_id` and `household_id`. The id of an account or loan hidden from the person is empty in every table.
- Five wrong passwords in a row block checking for a minute, as with signing in.
- Two-step sign-in, backup codes, devices and the change of address: [sign-in.md](sign-in.md).
- A form that adds something sends an `Idempotency-Key`; routes marked `@Once()` (`apps/api/src/common/once.ts`) add it once and repeat the first answer for a day. New routes that add something get the mark, unless they answer with a secret.
- A page opened before a new version is out finds its next screens gone: `core/new-version.ts` opens the address again from the server.
- Loans and accounts are removed with everything that hangs on them and kept for a day in `removed_things`, so the person who removed one can bring it back (`common/removal.ts`). It follows the foreign keys: rows that cascade go along, rows that only pointed at it get their link back.
