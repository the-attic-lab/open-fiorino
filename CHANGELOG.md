# Changelog

What changes for people who use OpenFiorino, the newest first. Versions follow [major.minor.patch](docs/image.md#what-may-change-between-versions).

## Unreleased

### Home and safety

- **Messages on a page are easier to tell apart:** information, success, warning and error each have a clearer colour, a thin border and their own icon, so a warning no longer looks like a tip.
- **"Saved" shows where you look:** after saving in transactions, accounts, deposits, payments and piggy banks a short message appears at the top right, also over an open panel, and leaves by itself. "Undo" after removing an account is in it too; errors stay until you close them.
### Import

- **The list of mails keeps its search and order** after a reload or in a copied link, as it already kept the status filter.
### For whoever runs it

- **See what your server runs with on the page "Administration"**, in the menu of the person: the version, the address, the ways of signing in, prices, outside data, mail and the copies of the database, with a warning while the last copy failed. Only the first account of the server has it, apart from its role in the home; give it to someone else with `openfiorino admin <e-mail>`. On a server from before, the oldest adult account with access gets it.

## 0.3.0 (2026-12-30)

### Saving

- **Save without a budget:** pick "No budget" in the settings of Saving and see only your accounts and how much is on them together, without envelopes and categories. Payments become an add-on you can tick. Nothing is deleted: picking envelopes or 50/30/20 again brings everything back, with new transactions already in their categories.
- **Loan installments stay on the dashboard without a budget:** the card "Ahead" shows the coming installments while Payments are off, each opening its loan.
- **A new home starts with its accounts only:** a budget in envelopes is one box under Saving at the start, or later in the settings of Saving. Homes from before keep the way of budgeting they had.

### For whoever runs it

- **Open the app on your phone outside home** at a private HTTPS address: one line in `.env` starts Tailscale beside the app, for your own devices only ([more](docs/tailscale.md)). **To do:** if you want it in an installation from before 0.3.0, download the new `compose.yml` first, because `docker compose pull` does not bring it. In the folder of the app, with your `.env` left as it is: `curl -fsSLO https://github.com/the-attic-lab/open-fiorino/releases/latest/download/compose.yml`.
- **Connect an AI agent at the shorter address** of the app followed by `/mcp`. Agents already connected at `/api/mcp` keep working; nothing has to be changed in them.

### Home and safety

- **Hidden amounts look blurred** instead of `•••`, all of one width, in every browser. Under the blur are stand-in digits, so nobody reads the real ones from a screenshot.

## 0.2.0 (2026-12-29)

### Saving

- **Connecting a bank comes first on Import,** marked as recommended, once the server is ready for it.
- **Import speaks English** to the end: names of banks, how to get each file and what is wrong with one follow your language.
- **Fixed costs say where their amount comes from** before any regular payment is confirmed, and their window leads to adding them.
- **Notes of each file stand in the list of uploads,** and hide their sums with the other amounts, also for files uploaded earlier.

### Home and safety

- **Hide every amount with the eye on the band,** to show a screen or a chart to others: amounts become `••• zł`, while percentages, dates and quotes stay. The choice stays on this device.

### For whoever runs it

- **The project has moved to [the-attic-lab](https://github.com/the-attic-lab/open-fiorino),** and its image with it. **To do:** if you installed from `compose.yml` of 0.1.0, download the [new one](https://github.com/the-attic-lab/open-fiorino/releases/latest/download/compose.yml) in its place and keep your `.env`.

## 0.1.0 (2026-12-29)

The first version. It speaks Polish and English and knows Polish banks, brokers and taxes.

### Saving

- **Envelopes** ready from your own spending: upload a statement, accept the amounts and see what is left in each. Money moves between them by dragging, and shops go to their envelope by themselves. Beside them jars for goals, 50/30/20, "pay yourself first" and the 52-week challenge.

  ![A statement becomes envelopes, and one of them opens to show its purchases](docs/changes/envelopes.webp)

- **Accounts and transactions:** all accounts on one screen, statements of nine banks, MT940 or any CSV, categories with "always so" rules, transfers between your own accounts told apart from spending.

  ![All accounts on one screen, then one of them with its balance over time and its transactions](docs/changes/accounts.webp)

- **Transactions straight from a bank** with your own Enable Banking key, with a click or once a day. Nothing is asked before you add the key and agree at the bank. Not tried with a real bank yet.
- **Term deposits** with interest, tax and a reminder of the end.
- **Payments:** regular ones found in statements, a calendar of 30 days, a forecast of the balance and a warning when a price goes up.

### Investing

- **Profit and loss day by day,** with every purchase and sale on the chart, in percent and money, also after inflation and beside the market.

  ![A broker's file becomes the gain day by day, then dividends by month](docs/changes/investments.webp)

- **Files of XTB, Bossa and Interactive Brokers,** or any CSV. IKE, IKZE, OKI and PPK accounts, and Polish treasury bonds valued from the public tables.
- **Dividends, the mix against your own plan, goals and price alerts.**
- **PIT-38** with purchases by FIFO, NBP rates and losses of past years, and the limits of IKE and IKZE.

### Debts and net wealth

- **Loans:** schedule, overpayments, changing rates, an annex, a payoff plan for all of them, and whether to overpay or save.

  ![What is left of a loan, then the interest saved by overpaying 800 zł a month](docs/changes/loan.webp)

- **Homes, cars and other things** count in net wealth, with prices of flats sold nearby from the public register when that is switched on.

### Home and safety

- **A household** with roles, invitations by a link, hidden accounts and purchases.
- **Signing in** with a password, a passkey or your own OpenID Connect provider, with two-step sign-in and a list of devices.
- **Copies of the database** every day and before each update, brought back with one command.
- **An AI agent of your own** through MCP, with a token that only reads or also writes.
- **Reports** of the year, a dashboard with things to do, a crest for good habits, and pictures or short films to share, in percentages unless you switch amounts on.
- **Shared pictures and films** end with the address of the site, open-fiorino.github.io, so people who see them can find the app.

### For whoever runs it

- **Installed and updated from a ready image** in a few steps, on ordinary computers and 64-bit ARM: [how](README.md#installation).
- One container and PostgreSQL 18, about 100 MB of memory together, on a computer or a NAS.
- Amounts and transactions stay on your server unless you turn on a feature that passes them on: [what leaves the server](SECURITY.md#what-leaves-the-server).
