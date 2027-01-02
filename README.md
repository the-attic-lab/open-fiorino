<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/logo-dark.svg">
    <img src="docs/readme/logo-light.svg" alt="OpenFiorino" width="420">
  </picture>
</p>

<p align="center">
  <b>Your household's money in one place, on your own computer.</b><br>
  Bank accounts, budget, investments and loans, for homes in Poland. In Polish and English.
</p>

<p align="center">
  <a href="#installation">Install</a> ·
  <a href="CHANGELOG.md">What is new</a> ·
  <a href="docs">Documentation</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

![A broker's file becomes the gain day by day, then dividends by month](docs/changes/investments.webp)

You upload a statement from your bank or a file from your broker. OpenFiorino sorts it out and answers the questions a household really has: how much is left this month, are my investments up or down, and when will the loan end.

- **Yours.** It runs at home, on any computer with Docker. No account with us, no telemetry, no ads. The code is open.
- **Made for Poland.** Nine banks, XTB, Bossa, treasury bonds, IKE, IKZE, PPK and PIT-38.
- **Safe to try.** It only reads and counts: it cannot move your money.

## What it does

### Shows what is left this month

![A statement becomes envelopes, and one of them opens to show its purchases](docs/changes/envelopes.webp)

- Envelopes made ready from your own spending; you only correct the amounts.
- Shops find their category by themselves, and you fix a wrong one once.
- Regular payments are found in your statements, with a calendar and a forecast of the balance.

### Shows whether your investments make money

- The gain for every day since your first purchase, not only for today, also after inflation and beside the market.
- Dividends, fees, taxes and exchange rates are counted in.
- Limits of IKE and IKZE, and the numbers for PIT-38.

### Keeps all accounts together

![All accounts on one screen, then one of them with its balance over time and its transactions](docs/changes/accounts.webp)

- Statements of nine banks, or any CSV; uploading one again doubles nothing.
- A transfer between your own accounts is not counted as spending.
- Everyone at home has an account of their own and shows the others only what they want.

### Tells when the loan ends, and whether to overpay

![What is left of a loan, then the interest saved by overpaying 800 zł a month](docs/changes/loan.webp)

- The whole schedule, with overpayments, changes of the rate and an annex.
- "Overpay or save?" compares the interest saved with deposits and bonds after tax.
- A home, a car and what you owe make up your net wealth.

## Try it

With [Docker](https://docs.docker.com/get-started/get-docker/) on your computer, in an empty folder:

```bash
curl -fsSLO https://github.com/the-attic-lab/open-fiorino/releases/latest/download/compose.yml
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > .env
docker compose up -d
```

Open <http://localhost:4400>. No file at hand? Upload [this one, with invented trades](https://github.com/the-attic-lab/open-fiorino/raw/main/integrations/xtb/examples/cash.xlsx). The same step by step, also for other devices in your home network: [Installation](#installation).

## Everything it can do

<details>
<summary><b>Investing</b></summary>

- Broker history: XTB (XLSX, CSV, MHTML), Bossa (CSV) and Interactive Brokers (Flex Query), the last two still being tried on real files, and any CSV with columns you point to. The broker is recognized by itself and uploading a file again duplicates nothing.
- Accounts at any broker: regular, IKE, IKZE, OKI and PPK. A PPK may have only its value on a day.
- Polish treasury bonds of every kind sold to people (OTS, ROR, DOR, TOS, COI, EDO, ROS, ROD): give the series, the number and the day of purchase, and the value, interest and redemption follow the Ministry of Finance tables every day.
- Past share prices come from a source you choose (Yahoo Finance, or EODHD with your own key), and you can type a price in for any day. A new server starts without a source; see [docs/prices.md](docs/prices.md). NBP exchange rates are fetched by themselves. Splits are taken into account.
- The result in money and percent, for the whole portfolio, an account or one company, also after inflation. One switch shows everything in the quote currency, PLN, USD or EUR.
- Comparison with the market (the same purchases put in a world fund), the mix of the portfolio against your own plan, currencies and regions, dividends by month with the tax. The mix can be shared as a picture or as text, in percentages only; how the portfolio went (with the market if you like), one purchase and one year month by month as a picture, in percentages unless amounts are switched on each time.
- Retirement accounts: IKE and IKZE limits since 2020 with sources, a planned deposit with a preview, the IKZE tax relief, PPK deposits by payer, OKI from 2027 and the tax dates of the year.
- PIT-38 for a chosen year: sales with their purchases (FIFO) and NBP rates, losses of past years, foreign dividends, comparison with PIT-8C, CSV and print.

</details>

<details>
<summary><b>Budget and saving</b></summary>

- Dashboard: how much is left to spend this month and at what pace, things to do, payments ahead, and what changed on accounts, in investments and in loans.
- Accounts: all bank accounts with their balances and the month on one screen; each account with its balance over time and the balance after every transaction.
- Bank statements (CSV from nine banks, MT940 or any CSV): transactions with categories, "always so" rules and transfers between your own accounts recognized.
- Transactions straight from a bank every day, read-only, with your own key of Enable Banking. Off until you add it; needs `OPENFIORINO_SECRET_KEY` and an address with HTTPS ([docs/bank-sync.md](docs/bank-sync.md)). Not tried with a real bank yet.
- Statements from a mailbox: OpenFiorino reads one folder over IMAP, read-only, and imports CSV, MT940 and XLSX attachments and trade confirmations in PDF (the XTB layout for now), also with a password from the vault. Needs `OPENFIORINO_SECRET_KEY`.
- Budget of the month: the pace of spending, categories against the usual, payees, and where money came from and went.
- Envelopes: income divided among coloured envelopes, regular payments and jars, moving money by dragging, amounts proposed from a 3-month average, and shops that go to their envelope by themselves.
- Saving: accounts and their sum first; envelopes or 50/30/20 as a budget when wanted (a new home starts without one), plus jars for goals (the way to a goal can be shared as a picture), "pay yourself first" and the 52-week challenge, with a preview on your own data before turning one on.
- Bills and payments: regular payments found in statements or added by hand, a 30-day calendar, a balance forecast, warnings about higher prices.
- Sole traders (JDG): how much can safely be paid out, the reserve for taxes and ZUS on the scale, linear tax and lump sum, due dates and leases. The business account stays outside the household budget.

</details>

<details>
<summary><b>Loans and reports</b></summary>

- Loans: balance, installment, schedule by year, overpayments, rate changes, periodically fixed and variable rates with a forecast, grace period, the bank's balance, overpayment fee, calculators for an overpayment and an annex, and a payoff plan for all loans. Who repays, the account and day of the installment, and from the statement whether this month's one went through.
- Yearly reports: where the growth of savings and investments came from, income and spending by month, categories against the year before, loan interest by year; CSV and print. The change of net wealth in the year can be shared as a picture, in percentages unless amounts are switched on.

</details>

<details>
<summary><b>Household and the rest</b></summary>

- Household: invitations by a link valid for 7 days, roles, access withdrawn at once on every device, who sees which account, a preview of what another person sees, hidden purchases.
- Two-step sign-in, a list of devices, download of all your data as JSON, removal of the account.
- MCP server: your own AI agent answers questions about your data, and with a writing token adds transactions (also from screenshots), changes categories and envelopes, and records overpayments and rate changes.
- Reminders with a date of your own, and about deposit limits, tax returns, payments, installments, envelopes and old statements; help with search.
- Search across the whole app (Ctrl+K or ⌘K).
- A crest of five rules of a good investor and moments worth remembering, for habits, not for wealth; an invitation to a home shows only what you switch on.

</details>

What it does not do: it orders no payments, buys nothing and advises nothing. It is not connected with any bank or broker, Enable Banking, Yahoo, EODHD, GPW or NBP. The people, accounts and purchases in the pictures are invented.

## Installation

The app runs in Docker, on any computer and system that has it.

### What you need

- [Docker](https://docs.docker.com/get-started/get-docker/) with Compose 2.
- A 64-bit processor: amd64 (Intel, AMD) or arm64.
- Memory and disk that are free, not all the computer has:

| | Memory | Disk |
|---|---|---|
| At least | 1 GB | 1.5 GB |
| Recommended | 2 GB | 3 GB |
| Building [from the code](#from-the-code) | 2 GB | 3 GB |

With its database the app usually takes 110 to 180 MB of memory. It needs more for a moment while it reads files: 590 MB with three large ones at once. An update takes about 390 MB more disk, until you remove the old image.

### Step by step

1. Make a folder for it:

   ```bash
   mkdir openfiorino && cd openfiorino
   ```

2. Download the Compose file of the newest version:

   ```bash
   curl -fsSLO https://github.com/the-attic-lab/open-fiorino/releases/latest/download/compose.yml
   ```

3. Give the database a password of its own. Do it once, before the first start:

   ```bash
   echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > .env
   ```

4. Start it. Docker downloads the app and the database:

   ```bash
   docker compose up -d
   ```

5. Open <http://localhost:4400> and create an account. It becomes the administrator of your home and of the server, and closes sign-up, so nobody else can join without you. "Administracja" in the menu of the person shows what the server runs with; an administrator of a home you invite later does not see it.
6. Name your home, pick what to start with and upload the first file. Every step can be skipped.

You invite your household with a link from the Household screen. Just looking? Upload [a file with invented trades](https://github.com/the-attic-lab/open-fiorino/raw/main/integrations/xtb/examples/cash.xlsx) on the Import screen.

Without a terminal: make a project (stack) in the app you manage Docker with, paste the [Compose file](https://github.com/the-attic-lab/open-fiorino/releases/latest/download/compose.yml) and add `POSTGRES_PASSWORD` to its variables.

An AI agent can install it for you: ask it to follow [AGENTS.md](https://github.com/the-attic-lab/open-fiorino/blob/main/AGENTS.md).

### Other devices at home

By default the app answers only on this computer. To open it to your home network:

1. Add two lines to `.env`:

   ```bash
   OPENFIORINO_BIND=0.0.0.0
   PUBLIC_URL=http://<address of the server>:4400
   ```

2. `docker compose up -d`, then open `http://<address of the server>:4400` on another device.

Every setting is described in [.env.example](.env.example): add to `.env` only the lines you want to change.

Do not expose the app straight to the internet. For access from outside use a VPN or a proxy with HTTPS; see [SECURITY.md](SECURITY.md).

From outside home without a proxy: put `COMPOSE_PROFILES=tailscale` in `.env` and the app gets a private HTTPS address of [Tailscale](https://tailscale.com) for your own devices only. Sign-in, the address and the settings in the Tailscale console: [docs/tailscale.md](docs/tailscale.md).

### When something does not work

| What you see | What to do |
|---|---|
| The page does not open | `docker compose ps` should say `healthy` for both services; `docker compose logs app` says why not |
| `no matching manifest` | the computer is neither amd64 nor 64-bit ARM; there is no image for it |
| `port is already allocated` | set another `OPENFIORINO_PORT` in `.env` and start again |
| `auth_failed` in the log, the app keeps restarting | `POSTGRES_PASSWORD` was changed after the first start. Put the old one back, or give the database the new one: `docker compose exec db psql -U openfiorino -c "ALTER USER openfiorino PASSWORD 'new'"`, then `docker compose restart app` |
| It works here, not on another device | `OPENFIORINO_BIND` is still `127.0.0.1`, or a firewall blocks the port |
| Somebody cannot sign in | `docker compose exec app openfiorino link <e-mail>` prints a one-time link ([docs/administration.md](docs/administration.md)) |

Something else? [Report a bug](https://github.com/the-attic-lab/open-fiorino/issues/new/choose), without real statements and amounts. How to look for its cause: [CONTRIBUTING.md](CONTRIBUTING.md#finding-the-cause-of-a-bug).

To remove the app: `docker compose down` in its folder. With `-v` it also deletes all your data.

### Update

1. See in [CHANGELOG.md](CHANGELOG.md) what is new. A line that begins with **To do:** needs a step from you.
2. In the folder of the app:

   ```bash
   curl -fsSLO https://github.com/the-attic-lab/open-fiorino/releases/latest/download/compose.yml
   docker compose pull && docker compose up -d
   ```

   The first line brings the Compose file of the new version, which may have new settings. Yours stay in `.env`. If you changed `compose.yml` itself, move your changes over.

3. Check it: `docker compose exec app openfiorino version`. The app copies the database before it changes it, so the first start may take a little longer.

To stay at one version, put it in `.env`: `OPENFIORINO_VERSION=0.2.0`. How to go back to an earlier one: [docs/image.md](docs/image.md#going-back).

### Backup

```bash
docker compose exec -T app openfiorino backup > openfiorino.dump   # a copy of everything to keep elsewhere
```

The app copies its database every day and before an update, into the volume `backups`, and keeps the last 14 daily copies (`BACKUPS_KEPT`). They lie on the same disk, so they do not help when it dies: copy them elsewhere too ([docs/administration.md](docs/administration.md#copies-made-by-the-app)).

An installation from before the name OpenFiorino moves by a copy and a restore: [docs/administration.md](docs/administration.md#moving-from-bilans).

To restore a copy: `docker compose stop app`, then `docker compose run --rm -T app openfiorino restore --yes < openfiorino.dump` (or `restore <name> --yes` with a name from `openfiorino backups`) and `docker compose start app`. How to make copies every night and what is not in them: [docs/administration.md](docs/administration.md#backup-and-restore).

The `openfiorino` command lists accounts and helps people who cannot sign in, for example without the phone and the backup codes: [docs/administration.md](docs/administration.md).

### From the code

You also need git, and [memory and disk](#what-you-need) for building the app on your computer:

```bash
git clone https://github.com/the-attic-lab/open-fiorino.git openfiorino
cd openfiorino
docker compose up -d                        # the first start takes from half a minute to several minutes
git pull && docker compose up -d --build    # update
```

A build that ends with `Killed` or code 137 had too little memory. Everything else is as above. To change to the image without losing anything: [docs/image.md](docs/image.md#from-the-code-to-the-image).

## Working on the code

You need Node 24 or newer and Docker.

```bash
npm install
npm run dev     # database, API and the app with reload: http://localhost:4401
npm run check   # style, tests, build and browser tests
```

Before the first `npm run check` get the browser for tests: `npx playwright install chromium --only-shell`. How to send a change: [CONTRIBUTING.md](CONTRIBUTING.md).

| Document | About |
|---|---|
| [CHANGELOG.md](CHANGELOG.md) | what is new, with recordings |
| [AGENTS.md](AGENTS.md) | instructions for AI agents: installing the app and working on the code |
| [CONTRIBUTING.md](CONTRIBUTING.md) | how to report and send a change, code rules, shared pieces, how to add a screen, a list or a language |
| [docs/architecture.md](docs/architecture.md) | what the app is made of |
| [docs/design.md](docs/design.md) | type, colours, shapes and which piece to use |
| [docs/calculations.md](docs/calculations.md) | valuation day by day, FIFO, splits, currencies |
| [docs/returns.md](docs/returns.md) | rates of return: formulas and sources |
| [docs/budget.md](docs/budget.md) | the month of the household |
| [docs/loans.md](docs/loans.md) | schedule, overpayments, variable rates, grace period, annex, payoff plan |
| [docs/brokers.md](docs/brokers.md) | brokers, account types, import adapters and how to add one |
| [docs/bonds.md](docs/bonds.md) | treasury bonds: valuation, rates, early redemption |
| [docs/xtb-format.md](docs/xtb-format.md) | layouts of XTB files |
| [docs/bank-statements.md](docs/bank-statements.md) | statements, duplicates, rules, own transfers |
| [docs/dashboard.md](docs/dashboard.md) | where the numbers of the dashboard come from |
| [docs/reminders.md](docs/reminders.md) | kinds of reminders, their days and pillars |
| [docs/envelopes.md](docs/envelopes.md) | amounts, money to distribute, moving money, shops, the first start |
| [docs/saving-methods.md](docs/saving-methods.md) | 50/30/20, jars, pay yourself first, 52 weeks |
| [docs/reports.md](docs/reports.md) | yearly reports |
| [docs/things.md](docs/things.md) | a home, a car and other things in net wealth |
| [docs/deposits.md](docs/deposits.md) | term deposits: interest after tax, transfers, the end |
| [docs/bills.md](docs/bills.md) | regular payments: finding, calendar, matching |
| [docs/businesses.md](docs/businesses.md) | sole traders: safe payout, reserve, leases |
| [docs/retirement-accounts.md](docs/retirement-accounts.md) | IKE, IKZE, PPK and OKI |
| [docs/taxes.md](docs/taxes.md) | PIT-38 |
| [docs/household.md](docs/household.md) | invitations, roles, who sees what, hidden purchases |
| [docs/administration.md](docs/administration.md) | the administrator of the server: the page "Administracja" and the `openfiorino` command (accounts, access given back, backup and restore) |
| [docs/tailscale.md](docs/tailscale.md) | the app at a private HTTPS address of Tailscale, also outside home |
| [docs/sign-in.md](docs/sign-in.md) | two-step sign-in and devices |
| [docs/search.md](docs/search.md) | search across the app |
| [docs/mcp.md](docs/mcp.md) | connecting your own AI agent: tokens, scopes, tools |
| [docs/bank-sync.md](docs/bank-sync.md) | transactions straight from a bank with one's own Enable Banking key |
| [docs/mail-import.md](docs/mail-import.md) | statements from a mailbox, password vault |
| [docs/access-tests.md](docs/access-tests.md) | how access is tested, route by route |
| [docs/answers.md](docs/answers.md) | how the types of the web app are checked against the answers of the server |
| [docs/decisions.md](docs/decisions.md) | decisions and what they rest on |

## Licence

[AGPL-3.0](LICENSE): use it, change it and share it for free. Whoever gives a changed version to others, also only as a service over a network, has to offer them its code under the same licence.
