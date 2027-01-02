# Decisions

Choices that could have gone another way, and where to change them. Rules described in the other documents are not repeated here.

## Confirmed

- The administrator chooses the source of share prices: none on a new server, Yahoo Finance, or EODHD with an own key, because the terms of Yahoo do not allow collecting its data automatically. There is no silent second source: what the chosen one does not know uses a typed price, then the last trade. Stooq blocks automatic download. Bonds listed on Catalyst come from the charts of the GPW site. See [prices.md](prices.md).
- The basic version covers investments, bank transactions, envelopes, the dashboard and loans.
- The server answers each person in Polish or English: the saved choice, else the language the web app sends, else Polish. The browser's `Accept-Language` is not used, so one screen never mixes languages while the web app speaks only Polish. English uses `en-GB` formats. Texts saved in the database are never translated. See [CONTRIBUTING.md](../CONTRIBUTING.md#texts).
- The name is OpenFiorino: one word, never "Fiorino" alone, as a money app and a van have that name. Polish texts do not decline it ("w OpenFiorino"). The logo and the colours stay. Technical names follow it: `openfiorino` for the command, image, Compose project, database and its user, `OPENFIORINO_*` for settings. There are no aliases for the working name; an installation moves by a copy ([administration.md](administration.md#moving-from-bilans)).
- The licence is AGPL-3.0: whoever offers a changed version to others has to show its code. The name of it in files is `AGPL-3.0-only`.

## Investments

| Decision | Where |
|---|---|
| Investments show PLN by default; the switch is remembered on the device, not on the account | `features/investments/store.ts` |
| The last session is the change since the previous quote of each share; shares bought on that day count from their cost | `investments/engine.ts`, `lastSession` |
| A name with ETF, UCITS or "fund" is a fund when the source gives no class; the rest are shares | `investments/mix.ts`, `classOf` |
| The plan of the portfolio, the market fund, and classes, regions, names and price sources of shares are shared by the home, and never leave it | `portfolio_plans`, `instrument_notes` |
| Withheld tax belongs to a dividend of the same company on the same day | `DIVIDENDS` in `mix.service.ts` |
| A portfolio with accounts known by value is shown only in PLN; the mix and the yearly average leave such accounts out | `investments.service.ts`, `mix.ts` |
| The value of an account holds until the next one; days between are not interpolated | `investments/engine.ts` |
| A file no adapter knows is read by the chosen columns, in PLN | `imports/adapters/mapped.ts` |
| A broker file without an account number goes to a stand-in account of whoever uploads it | `imports.service.ts` |

## Bank and envelopes

| Decision | Where |
|---|---|
| "Always so" does not change a category chosen by hand for one transaction | `bank/bank.service.ts` |
| A statement with the number of someone else's visible account is refused, instead of making a second account; the number of a hidden one is treated as unknown, so two people may have an account with the same number | `bank.service.ts` |
| The key of Enable Banking belongs to a person, as the restricted mode is for one's own accounts; a key for the whole server was rejected | `bank-sync/bank-sync.service.ts` |
| A payment from a file and from the bank is one when the account, the day and the amount agree, each row used once; the text is not compared, as it always differs | `bank/match.ts` |
| Banks are asked once a day and not more often, as many allow only four fetches a day without the person; after failures the gaps grow to a day | `bank-sync/engine.ts` (`planNext`) |
| Disconnecting one bank keeps the key for the others; removing the key disconnects them all | `bank-sync/bank-sync.service.ts` |
| Only personal accounts are asked for, not those a bank keeps apart for companies | `bank-sync/enable-banking.ts` |
| The rule that hides new purchases does not work back | `bank/privacy.service.ts`, `hideByRule` |
| A hidden purchase that is split is hidden as a whole | `seen_tx_parts` |
| A category proposal is the most frequent category of transactions with the same words, then with the same first word | `bank/engine.ts` |
| "Undo" of moved money: a later change of one of its sides blocks it | `envelopes/envelopes.service.ts`, `undoMove` |
| An envelope is one category; several shops, not several categories, make it wide | `envelopes/envelopes.service.ts` |
| An envelope is white with a coloured flap, not a whole coloured envelope with a window or an open one with a sheet; its eight colours are livelier, brown became plum, and the places stay, so no data change | `ui/envelope.ts`, `styles.css`, [design.md](design.md#colour) |
| Envelopes are a third lower, five in a row on a computer; the flap is one light grey for all and only the icon and the bar keep a colour, from eight calmer, deeper ones in the same places; no gradients | `ui/envelope.ts`, `styles.css`, [design.md](design.md#colour) |
| The settings of Saving show the amount of an envelope set for the current month; changing it there changes it from this month on, as on Envelopes | `features/envelopes/envelope-settings.ts` |
| Ticking an add-on on the settings opens its window first, so its preview and whom it suits are read before it is on; unticking switches it off at once with undo | `features/savings/settings.page.ts` |
| Categories of 50/30/20 are set as needs or wants only on the settings of Saving; the screen of 50/30/20 shows the choice and links there | `features/savings/category-kinds.ts` |
| Investing and Debts have settings screens like Saving, and no screen has a settings button; an add-on of one pillar (taxes, businesses) is switched on that pillar's settings, "Ustawienia aplikacji" keeps the rest | `features/investments/settings.page.ts`, `features/loans/settings.page.ts` |
| The settings of Investing show a value to everyone who sees it, and a window only to those who may change it; the tax rate is the person's own, so those who upload files set theirs | `features/settings/setting-row.ts` |
| A Pekao card payment has no description, so the shop names it; payments saved before get the same in a migration, which needs the `pgcrypto` extension of Postgres for their fingerprints | `integrations/pekao/account.ts`, migration `pekao_card_shop` |
| One field "Kategoria lub konto" takes a category or an own account; an account makes the row a transfer, a category ends it on both sides | `bank/transfers.ts` (`chooseTransfer`, `endTransfers`) |
| Both sides of a transfer point at each other (`transfer_tx_id`); the list of all accounts shows only the outgoing one while that one is listed with the same search and filters, a list of one account shows its own side | `common/list.ts` (`twin`), `bank/bank.service.ts` |
| A side chosen by hand pairs with the row of the other account with the opposite amount at most 3 days away, the closest day first; one that comes later in a statement takes the same choice | `bank/engine.ts` (`partnerOf`, `pairTransfers`) |
| Transfers marked by hand before the field existed have no account and show as "Konto spoza aplikacji" | migration `transfer_pairs` |
| The list names a transaction by the shop or sender, else its title; the whole description of the bank is in "Dane z banku" | `features/transactions/transactions.page.ts` |
| A term deposit counts days of a year of 365 also in a leap year, and rounds interest and tax up to a grosz by the Tax Ordinance; a bank that counts otherwise differs by grosze, and the amount received is typed | `deposits/engine.ts` |
| A transfer pointed at by a deposit becomes an own transfer to an account outside the app, so a person who does not see the deposit learns nothing of it | `deposits/deposits.service.ts`, `link` |
| A deposit seen as a balance counts on "Konta" and the dashboard, but not in Reports, as bank accounts | `deposits/deposits.service.ts`, `reports/reports.service.ts` |

## Loans

| Decision | Where |
|---|---|
| Interest by month (balance × rate ÷ 12), not by days | `loans/engine.ts` |
| An overpayment is recorded after it is paid; the calculator counts a future one | `loans.service.ts` |
| A variable loan without recorded changes counts past installments at the assumed index too | `loans.service.ts` |
| A loan seen as "balance only" shows the balance and the nearest installment, without terms, schedule, changes and calculators; the payoff plan leaves it out and says so | `loans.service.ts` |
| A home follows the Eurostat index of prices of existing dwellings, a flat line was rejected; other things move in a straight line between values; typed values are the truth | `things/engine.ts` |
| A home, a car and other things count in net wealth only, never in savings, FIRE, the cushion or "to spend" | `reports/engine.ts` (`netWorth`) |
| The value of a home typed on a loan became a home joined to it, valued the same on the day of the migration; the loan has no such field any more | `migrations/202612272100_things.sql` |
| Prices of flats nearby are a hint with a range from the public register of prices, never saved by themselves; flats only, second-hand, sold whole, 25% smaller to 25% larger, from two years | `things/sales.ts` |
| The register gets a square of 1 km (2 km below ten sales) around the point rounded to a full kilometre, after a consent in the form; the place is pasted as coordinates or taken from the browser, as a map would need a library and another outside service | `things/sales.ts` (`squareAround`), `features/things/nearby-sales.ts` |

## Taxes and businesses

| Decision | Where |
|---|---|
| An account in PLN settles a sale in PLN, so amounts from the account are taken without an NBP rate | `tax/engine.ts` |
| More than half of a loss deducted so far means the one-time deduction up to 5 million zł was used | `tax/engine.ts` |
| Dividends from France are not counted, because the treaty rate was not confirmed | `tax/rules.ts` |
| Revenue from a Polish broker goes to the PIT-8C row (items 20 and 21) | `tax/rules.ts` |
| Shared brokerage accounts are outside PIT-38: how the home splits their result is unknown | `tax/tax.service.ts` |
| OKI shows today's value against the threshold, without tax on the average value | `tax/relief.service.ts` |
| Dates of businesses are on Businesses, not among the bills of the home | `bills/bills.service.ts` |

## Household and accounts

| Decision | Where |
|---|---|
| An adult without a level set sees someone else's account in full, a child not at all | `common/access.ts` |
| A child and a viewer change nothing, their own accounts included | `common/access.ts` |
| Only an administrator invites, changes roles and withdraws access | `household.controller.ts` |
| An importer changes nothing by hand, also on own accounts, but keeps own privacy and tax settings | `common/access.ts` |
| Someone with an account moves by an invitation with what is theirs, hidden from the new home; what is only of the old home does not come | `household/moving.service.ts` |
| Changing a role to a child needs no password; changing a child's role does | `household.service.ts` |
| Pillars and the dashboard layout belong to a person, not the home | `layout/` |
| New data of a pillar that is off means more rows than when it was turned off or put aside | `layout/engine.ts` |
| Changing the password signs out other devices and ends MCP tokens, unless the person unticks it | `auth.service.ts` |
| A forgotten password comes back through a one-time link from the command line; the app sends no mail | `auth/access-links.ts` |
| The TOTP key is not encrypted, so that two-step sign-in works without `OPENFIORINO_SECRET_KEY` | `auth.service.ts` |
| The JSON export is a copy to look at; reading it back is not planned | `account/` |
| No invitations to the app and no public profile: everyone installs OpenFiorino for themselves, `SIGNUP=open` lets an independent person in for that time | `auth/auth.service.ts` |
| The administrator of the server is a mark on an account, not a role: homes on one server may be strangers, and a home administrator invited later must not run the server | `users.server_admin`, `common/access.ts` |
| The first account of an empty server gets the mark, whichever way it was made; an older server gives it to its oldest adult with access, not to every home administrator | migration `202701021300_server_admin.sql` |
| Others get or lose the mark only by `openfiorino admin`: a screen for it would have to list strangers | `cli/accounts.ts` |
| The mark passes by itself only within the home, to its oldest adult with access, when the only one removes their account | `household/engine.ts` |
| "Administracja" is a page of its own, not a part of "Ustawienia aplikacji"; a subpage not built yet does not show | `features/admin` |

## AI agent, mail and the rest

| Decision | Where |
|---|---|
| 2026-12-27: no chat inside the app. It was removed with its code, API, settings and tables, as unused code that sends data outside is a risk; rejected: keeping it as an add-on that is off. `CHAT_*` left in `.env` is ignored | `apps/api/migrations` |
| 2026-12-27: connecting an own agent is a row "Agent AI (MCP)" of Twoje konto with a window (`/settings/account?open=agent`), for every role and only for own tokens. It opens without the proof that it is you, which comes with a new token; rejected: a screen of its own | `features/settings/account.page.ts` |
| 2026-12-27: "own MCP" means an own agent connected to the MCP server of the app; rejected: the app calling MCP servers of others | `mcp/` |
| 2027-01-02: tables read through one `DataSource` on signals and `get`/`getPage`, with two makers, `serverSource` and `localSource`; rejected: `DataSource` of Angular CDK, which only hands over rows and knows no order, pages, filters or errors. The page stays out of the address, search, filters and order of the main list go in | `core/data-source.ts` |
| 2027-01-02: a message that answers an action is a toast of `MatSnackBar` (Angular Material) opened only through `Toast`, in our colours through CSS variables; rejected: a toast of our own, and a theme in Sass. It goes into the open dialog | `ui/toast.ts`, `ui/overlays.ts` |
| A dry run over MCP does the change in a database transaction and rolls it back | `db.service.ts` |
| 2026-12-29: one eye on the band hides every amount, kept in the browser and not in the account, as a phone shown to others and a computer at home differ. An amount becomes `••• zł` for every size; rejected: a blur of the real text, which can be guessed and shows the length. Quotes, rates, interest and legal limits stay, as they say nothing about the person; a number of shares hides, as with a public price it gives the amount | `core/amounts.ts`, `ui/format.ts`, [design.md](design.md#hidden-amounts) |
| 2026-12-29: a hidden amount looks like blurred digits drawn by a colour font in place of `•••`, so it keeps the colour, size and weight of the text in HTML, SVG and buttons alike, the text stays `•••` for copying, titles and screen readers, and scrolling costs no filter; rejected: an element around each of hundreds of amounts, and the Highlight API, which cannot take the colour of the text nor reach SVG in every browser | `styles.css`, `scripts/hidden-amount-font.py`, [design.md](design.md#hidden-amounts) |
| 2026-12-30: Safari, without COLRv1, gets a second face of the blur font in COLRv0, chosen by `tech()` in `@font-face`: the COLRv1 blur traced into nested steps of grey, as COLRv0 has no transparent text colour: a dark grey, and a light one that dark surfaces pick with `font-palette`; rejected: an element around each of about 750 amounts, and a palette for every text colour | `styles.css`, `scripts/hidden-amount-font.py`, [design.md](design.md#hidden-amounts) |
| 2026-12-29: the browser tests live on one fixed day from noon UTC, moved in each Node program by a script loaded through `NODE_OPTIONS`, in the queries it sends and in each browser window, so the built app has no switch for it; rejected: a setting of the app, and a clock of the operating system, which needs root. A random day once a week keeps faults of dates in sight | `e2e/fixed-day.ts`, `e2e/clock.mjs` |
| An empty list of senders refuses everything; a domain covers its subdomains | `mail/engine.ts` |
| The app copies its database every day (14 kept) and before migrations change a database with data (3 kept), in a volume of its own and unencrypted, like the database beside it. A failed copy before migrations stops the start; a failed daily one is tried again an hour later | `backups/copies.ts`, `backups/update.ts` |
| A daily copy is due when the newest daily one is a day old, so a server switched off at night makes it at the start; copies before updates do not count | `backups/copies.ts` (`due`) |
| The running app holds a shared advisory lock in the database on a connection of its own and takes it again after the connection drops; a restore takes it alone or refuses, beside the look at open connections, which also stops an app from before the lock. A lock in the database works between containers and goes away after a crash, unlike a file | `db/running.ts`, `cli/backup.ts` (`lockOut`) |
| A mailbox is checked only when its owner's role may import and they have access | `mail/mail.service.ts` |
| Trades from a PDF give way to the same trades from a broker file | `imports.service.ts` |
| "Zapłacone" and "Zrobione" on the dashboard end a reminder without adding a transaction; nothing is put off | `reminders/reminders.service.ts` |
| A reminder without an end of its own ends otherwise: a price alert when "Więcej" opens it, an old statement 30 days after it first showed | `features/dashboard/todo-card.ts`, `reminders/engine.ts` |
| The number in the menu counts reminders not done yet, not those not opened; it opens a window of its own instead of the screen | `shell/shell.ts`, `features/dashboard/reminders-window.ts` |
| A picture to share is drawn in the browser, never on the server; the window offers the share sheet of the device and downloads the PNG without one | `ui/share-dialog.ts` |
| A card can also be a silent H.264 MP4 film (1080 px wide, 30 frames a second, 5.4 s) whose first and last frame are the picture, as apps take the first frame for the thumbnail. It is encoded in the browser with WebCodecs and put into MP4 by Mediabunny (MPL-2.0), loaded only when a film is made; no GIF, which weighs three times more. Without HTTPS or an H.264 encoder only the picture is offered | `ui/share-film.ts` |
| The film is ready before "Udostępnij" can be pressed, as the share sheet needs a fresh tap; a changed setting stops it and starts the right one. Until a kind is chosen the mix starts with the picture, the other cards with the film; with reduced motion the picture comes first and the preview stands still | `ui/share-dialog.ts` |
| Kind, shape and background are folded under "Wygląd" and the last choice is remembered on the device for every card; numbers stay in sight, as they are about privacy. "Udostępnij" sticks to the bottom of the window | `ui/share-dialog.ts` |
| Sharing never opens over another window: the panel of an operation closes while its purchase is shared and comes back after | `features/investments/operation-panel.ts` |
| The mix to share has shares only: the API sends no amounts and no names of accounts or people | `investments/mix.service.ts` (`card`) |
| A card covers own accounts; the shared ones and those of others seen in full come with a switch, hidden ones never. Without own holdings it covers the shared accounts | `investments/mix.service.ts` (`card`) |
| The mix card names currencies only when the currency of every position is known: at most two, the rest summed as "other", so the line is never cut | `features/investments/share-mix-model.ts` |
| Without quotes of the market fund for the period the portfolio card offers no comparison and says nothing about it | `features/investments/share-results.ts` |
| The portfolio card shows the time-weighted return, so a deposit is no gain and it compares with the market; it is counted on the server (`share.ts` repeats `returns.ts` of the web app) so the answer in percent holds no amounts | `investments/share.service.ts` |
| A card shows percentages each time its window opens; amounts are switched on for one share and never remembered | `ui/share-dialog.ts` |
| The portfolio card covers the range picked on the chart, without a stretch picked from the list of periods | `features/investments/result-chart.ts` (`shareSince`) |
| The purchase card compares prices: the price paid with the price now, or with the price of the last sale once all of it is sold; its chart stays in percent also with amounts | `investments/positions.service.ts` (`purchaseCard`) |
| The year card shows the time-weighted return of the year from the close of the year before and of each month from the close of the month before; with amounts the change of the result, as on the results page. The best month is the best by what the card shows | `investments/share.ts` (`yearOf`) |
| A year in progress or begun midway keeps the twelve places of the months and draws only those it has; the note says from which month and, while the year runs, to which day | `features/investments/share-cards-model.ts` (`yearView`) |
| The goal card shows a share cut down to whole percent, so an unreached goal never reads 100%; the month at this pace and the dotted line come from the status of the jar and are left out without a steady pace | `features/savings/share-goal-model.ts` |
| The name of the jar on the goal card can be changed in the window; it is never saved and comes back with each opening | `features/savings/share-goal.ts` |
| In a film the bars of the year rise one after another from January and the number counts up to the year; the way to a goal is drawn along its months with the number following it, and the dotted rest of the way comes with the finished card | `ui/share-bars.ts`, `ui/share-goal.ts` |
| The net wealth card shows a percent only when net wealth at the start is above zero and at least 10% of savings and investments (`SENSIBLE_SHARE`); otherwise the part of the loans gone since the start, and without a loan no card at all | `reports/share.ts` |
| The net wealth card counts from the first day with every balance known, like the chart in Reports; a year begun midway says from which day | `features/reports/share-wealth-model.ts` |
| Badges became a crest of five rules and moments; the level is the number of rules ever met plus one, and a rule met once counts for good. Awards of badges that went stay in the table | `badges/catalogue.ts`, `badges/rules.ts` |
| A child and a home without investing see moments only, without the crest and streaks | `badges/badges.service.ts` (`rulesShown`) |
| Views and actions of a screen stand in a row under the band, every action with its name; on a phone the band scrolls away with the page, as nothing on it needs to stay | `shell/header.ts` |
| All navigation of a computer is in the left menu, with three states kept in the browser: icons with names, icons only, hidden. Only the pillar of the open screen is unfolded, so it fits a laptop; views of an entry are nested under it, and the person stands at the bottom | `shell/shell.ts`, `shell/side-menu.ts` |
| A sign hidden with "x" is hidden for one person only and comes back only when its rule stops being met; met again, it shows again with its "x" | `badges/badges.service.ts` (`signs`) |
| The sign of the account for the future stands in the card of the own IKE, or the IKZE without an IKE, so only with taxes on | `features/tax/relief-section.ts` |
| The types the web app gives answers are compared with what the server returns by the TypeScript compiler, without a generated client or a library; the server wins unless its type is only too loose, and every read is found by itself, so none can be left out | `scripts/check-answers.mjs`, [answers.md](answers.md) |
| Saving without a budget is a third budget method of the home (`none`), not a pillar or an add-on: one choice with undo. Envelopes, categories and rules stay and new transactions still get categories, so a return finds the budget whole; payments are then an add-on, off until ticked, and the list of all transactions opens from "Konta" | `savings/engine.ts` (`paysBills`), `core/features.ts` (`budgeting`, `bills`), `shell/nav.ts` (`holds`) |
| A new home starts without a budget: a home without a saved choice counts as none, and a migration wrote envelopes down for every home from before, so an update changes nobody's view. The start offers envelopes as one box under Saving, only to the one person of a home without a budget | `savings/savings.service.ts` (`DEFAULTS`), `features/start/start.page.ts` |
| Saving opens with "Konta"; an account is a screen of its own, and its transactions reuse the list of Transactions (`TransactionList`) with the account fixed | `features/accounts`, `features/transactions/transaction-list.ts` |
| The balance of a day and "Saldo po" start from today's balance and go back over the rows the person sees, so a purchase hidden from them moves to the first day of its month with the rest of them and no step of the chart gives it away | `bank/balance.ts`, `bank/bank.service.ts` (`account`, `balancesAfter`) |
| Income and spending of an account are in zloty, as in Transactions, also on the screen of an account in another currency; own transfers stay in its currency | `bank/bank.service.ts` (`accounts`) |
| A missing balance is asked for after the upload, not before, and may wait; the person gives the balance of any day and the start is counted, and the typed day is what is saved, so an older file moves the start and keeps today | `features/import/bank-import.ts`, `features/accounts/account-dialogs.ts` (`BalanceForm`) |

## Languages

| Decision | Where |
|---|---|
| English is British, short and plain, in sentence case, with one word for one thing | [glossary.md](glossary.md) |
| English texts name the app only as `{{app}}`, filled from one constant, so a new name changes one line | `core/app-name.ts` |
| Names from Polish law and products stay Polish (IKE, PIT-38, ZUS), with a short explanation where one is needed | [glossary.md](glossary.md#names-that-stay) |
| Words of a bank's site and file stay Polish in English import texts, in quotes, because that is what the person sees there | `integrations/kit/texts.ts` |
| Numbers and dates follow the language of the texts: `1 234,50 zł` in Polish, `1,234.50 zł` in English; English writes days in words as the browser's English region does, else as in Great Britain | `ui/format.ts`, `core/i18n.ts` (`localeOf`) |
| The app speaks the saved choice of the person, else the first language of the browser's list it knows, else English, as English is the likeliest second language of such a reader. Before signing in the browser decides; there is no switch on the sign-in screen | `core/i18n.ts` (`pickLanguage`) |
| The choice is saved with the account, so it goes to every device; a change loads the page again, because texts load once, before the app starts | `features/settings/profile-card.ts` |
| A number field takes both decimal signs and the app's own grouping; one sign before exactly three digits that is not the decimal sign of the language (`1,234` in English, `1.234` in Polish) is refused with both readings, never saved as a guess | `ui/number-input.ts` |
| The server answers in Polish and takes the Polish texts of integrations until it can answer in English | `imports/sources.ts` |
| Wherever the circle stood beside the typed name, the wordmark stands instead: the circle is its O and its line writes the rest, so the O is never shown twice. Letters are paths drawn by code with the pen of the app, one shape for every language, as the name is never translated | `ui/logo.ts`, `ui/drawing/wordmark.ts`, [design.md](design.md#drawings) |
| The circle alone stays for the icons of the tab, phone and manifest, where the name cannot be read, and wherever the whole wordmark does not fit; a name is never cut | `apps/web/public`, `ui/logo.ts` |
