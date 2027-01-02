# Design

White cards on a cool, near-white page, with thin borders, navy text and dark buttons. Colour is an accent, not a background. All values live in `apps/web/src/styles.css`; screens use the names, and `npm run lint` rejects values typed by hand.

## Type

One family, Geist. Weight 400, and 500 only for titles, buttons and key numbers.

| Name | Size | Used for |
|---|---|---|
| `--type-menu` | 10.5 | names in the bottom menu of a phone only |
| `--type-xs` | 12 | chart axes, the label inside a field |
| `--type-s` | 13 | second line in a table, pills |
| `--type-m` | 14 | tables, buttons, descriptions |
| `--type-base` | 16 | running text, `h3` |
| `--type-l` | 18 | card title, `h2` |
| `--type-xl` | 22 | the number in `ui-stat` |
| `--type-2xl` | 28 | screen title, `h1`, the main number |
| `--type-3xl` | 40 | one large number on a screen |

## Colour

- Background levels are flat: `--card` for content, `--bg` for the page, `--sunk` for switches and pills, `--line` for borders.
- `--tint` (lavender) marks one short card of summary numbers: `<ui-card [tint]="true">`. At most one on a screen, never around a table or a chart.
- The main button is dark (`--action`). There is one on a screen; the others are `secondary` or `link`.
- A pillar has its accent, taken from the neon: blue for saving, indigo for investing, fuchsia for debts. `data-pillar` sets `--accent`, `--accent-2` and `--accent-soft`.
- The tile of an envelope is `ui-envelope`, large on Envelopes, `small` in a card and `tiny` beside a row of "Do zrobienia" or "Stałe opłaty"; a month against an even pace is `ui-pace-chart`, a line beside an amount is `ui-spark`.
- An envelope is white with one light grey flap for all (`--env-flap`), its icon in its colour on a round white seal at the tip of the flap, its name, the amount with "z …" in one line (a long amount moves the words to the next line, never cut) and a thin bar of what is left in its colour. A large tile is about 122 px high, five in a row on a computer, two on a phone; jars on Envelopes are as low and share the columns. Over its amount the border, the amount, the words and the full bar are red. "Bez koperty" and "Wszystkie" are dashed, without a flap. On pointing the flap opens a little, never with less motion.
- Envelopes have eight calm colours, `--env-0` to `--env-7`; 0 is payments, `--jar` is for jars. One envelope has one colour everywhere: its icon and bar, the ring of Budget, Reports, the dashboard, transactions, share cards. Neighbours were checked for people who tell colours apart poorly, so lists and rings keep the order of envelopes, not of amounts.
- Each colour has a dark tone, `--env-N-dark`, the colour mixed 74% with `--text`, for icons on white, on the grey flap or on a pale tint of it (`envelopeDark` in `ui/envelope.ts`); grey uses `--text-2`. Text on a tile is `--text` or `--text-2`; text keeps 4.5:1 and icons 3:1 (`e2e/envelope-look.spec.ts`).
- Green and red mean a gain, a loss or a state, and on lists of bank transactions money coming in and going out. A sign or a word always stands beside them. A transfer between own accounts and a balance stay neutral; in the list of all accounts a transfer has no sign, as it is one row for both sides.
- A category wears the colour and icon of its envelope (`ui-mark`), on every list of bank transactions; without an envelope the icon known by its name, in grey (`--context`); without a category an empty dashed square. The icon keeps 3:1 against its tile, amounts 4.5:1 (`e2e/transfers.spec.ts`).

## Neon and gradients

Only in these places; envelopes, their flaps, bars, rings, dots and marks stay flat:

- `--neon`: the side of the sign-in screen on a computer, with the drawing alone; a phone shows no side. `--neon-band` is the version for low, wide places such as the header.
- `app-header`, the band at the top of every screen (`--neon-header`). White words stay on its left, dark part (`--neon-text`); no buttons or views stand on it, only the icon of the menu's state, the logo and the eye that hides amounts.
- `ui-avatar`: the person's colour with a neon corner.
- The fill under the line of `ui-time-chart` and `ui-pace-chart`.

Text on neon is light (`--on-neon`, `--on-neon-2`) and stands on its dark part.

## The header of a screen

Every signed-in screen starts with one `app-header` (`shell/header.ts`), and nothing else has the title.

- The band holds only the icon of the menu's state, the logo alone, and the title with the levels above it. The name of the home is on the household screen and in the menu of a phone, not on the band.
- The one exception is the eye at its right end, on every screen and on a phone too: it hides every amount of the app, so a screen can be shown or captured without them. Dark glass with a white eye while amounts show, white with a crossed eye while they are hidden; its name stays "Ukryj kwoty" and `aria-pressed` says the state.
- The logo stands in the middle of the room between the icon and the right edge of the whole menu (248 px), in every state of the menu. Up and down, the middle of its capital letters (the O and the F) is the middle of the band; the tail of the "p" does not count, or the letters would look too high. No amounts there: they belong to the first card, with their label.
- On a computer the band is 64 px on every screen (`--band`). One gradient runs over the whole window. It stays while the page scrolls, and so does the menu under it. What sticks or gets the focus stops below the band.
- On a computer the title starts at one place in every state of the menu, after the logo (`--corner`). The pillar is not named above it, the menu shows it; a screen deeper than an entry, such as a loan, has the entry above. The open view of an entry with views is named after a slash: "Budżet / Wydatki".
- A long title is cut with an ellipsis and shows in full on pointing.
- On a phone the levels and the title share one line. Under two levels only the nearer one shows; a title that does not fit beside it goes below over the whole width, up to two lines. The band scrolls away with the page.
- What the shell says about a screen, such as an add-on that is off, stands right under the row, so the row never moves when it comes.
- The levels come from the menu by themselves (`shell/path.ts`). The title is not repeated in them.
- A title takes one line on a computer and at most two on a phone.

### Hidden amounts

- Every amount becomes the same mark, `••• zł`, whatever its size; the sign, the colour of a gain or a loss and the currency stay sharp. Axes of charts show the mark, the shapes stay.
- On screen the mark looks like blurred digits: the font `Hidden amount` (`public/fonts`, made by `scripts/hidden-amount-font.py`) draws `•` as two digits blurred in the colour, size and weight of the text, in HTML and SVG alike. Its stand-in digits are never the real amount and never in the page, so copying gives `•••` and a screen reader hears the mark, not digits.
- Safari has no COLRv1, so a second face of the font in COLRv0 (`hidden-amount-colrv0-*.woff2`, from the same script) is its source after `tech(color-COLRv0)`: the same blur cut into 16 nested steps of one grey (`--text-2`), as COLRv0 cannot make the text colour transparent. Its second palette is a light grey (`--on-neon-2`); light text on a dark surface (the primary button, the main button of a header, the band, dark glass) takes it with `font-palette: --amount-on-dark`. A new dark surface with amounts needs the same line. The sign and the currency keep their colour. A browser downloads only the face it can draw; both have the same width, so nothing moves.
- A browser with neither (`tech()` is known to Safari from 17) skips the font and shows `•••`; so do texts the page cannot style: its title, tooltips and the list of a select. Pages opened from a link (`app-outside`) keep plain dots too, so a masked e-mail address is not blurred. A password field keeps the plain font too, since browsers draw its mask with the same dot.
- `money`, `short` and `quantity` of `ui/format.ts` follow the choice, so a screen needs nothing of its own. A public number (a quote, a price of a share, its chart) is `quote` and `shortQuote`; percentages, dates, names, rates of exchange and interest stay as they are.
- A number in a note copied from a file goes through `note`. A sentence of the server marks a person's amount with `ownAmount` (`i18n/texts.ts`) for the web app only; `get`, `errorText` and `shownText` show it or the mark. Legal limits are never marked.
- Kept sentences, such as the notes of an import, stay plain in the database; `markKept` marks their amounts on the way to the web app, also in notes saved before.
- A field of a form keeps its value, as a blur of the same strength (`--amount-blur`) until it gets the focus. Downloads, e-mails and agents always get the amounts.
- The choice is kept in this browser (`core/amounts.ts`), read before the first screen draws, so nothing flashes after a reload.

### The row under the band

Views, pickers and actions stand in one row on the page background, under the band. It scrolls away with the page; only the band stays. It stands from the start with the band, so nothing moves when the data come, and a screen with nothing for it has no row.

- On a computer: the views of one thing (a loan) first, then the pickers, and the actions at the right with the main one last. When they do not fit, the actions go to the next row, still at the right.
- On a phone: the views take a row, the pickers the next, then the actions share a row with the main one first.
- `[views]` are two to four pictures of the same thing, each with an address of its own. On a computer the views of an entry of the menu are entries nested under it there, and the row has no switch; the views of one thing, such as a loan, stay a switch in the row. On a phone the switch is always in the row: the open view is white on `--sunk`, and when they do not fit they scroll sideways. A screen that needs a fifth is two screens.
- Pickers of a month, year, account or currency go inside `<app-header>`.
- Every action has its icon and name at every width. `appMain` is the one main action, dark; every other is `appMore`, with a border. No screen has a settings button: each pillar has a settings screen of its own.
- Paper shows neither the views nor the actions.

## Glass

Only controls over something else are glass: the bottom menu of a phone. Never cards or tables, and never glass on glass, so the open place and the open view have a flat fill.

- `uiGlass="light"` over the content, `uiGlass="dark"` on the neon (`ui/glass.ts`, `.glass` in `styles.css`).
- Chromium bends what is under the edges with an SVG displacement map, made once for a size. Other browsers accept the value and draw nothing (WebKit bug 245510), so they get blur, stronger colours and a lit edge.
- The tint keeps names at 4.5:1 also without the blur: dark on the pink end, light over the darkest chart (`e2e/glass.spec.ts`).
- With less transparency set in the system, or without support for blur, it is solid.

## The menu of a computer

All navigation is on the left, under the band (`shell/shell.ts`): the dashboard and reports, the three pillars, then Import; the person at the bottom.

- Three states, switched by the icon at the left of the logo, which never moves and draws the present state: icons with names (248 px), icons only (70 px), hidden. The state is kept in this browser (`shell/side-menu.ts`) and set on the page before the first paint, so nothing jumps.
- Every icon keeps its place in every state. With icons only, the names stay for a screen reader and show in a tip on pointing and on focus; counts stand on the icon.
- The menu is `--menu`, a little darker than the page. A pillar is not indented and has a thin frame (`--menu-edge`), the same open or folded. Its icon is none of its entries': drawn in its `--accent` (at least 3:1 on the menu), as large as theirs and without a fill, folded or not and with icons only.
- Names are `--text` (at least 7:1 on the menu), icons of entries `--text-2`: words are read, icons only help to find them. The open entry stands out by its fill and weight 500, not by a darker colour.
- A pillar's name and its entries share one size (`--type-base`); the pillar keeps weight 500. Views on a tree are one step smaller (`--type-m`).
- An entry inside a frame has the corner of the frame less the gap between them (`--radius` less `--inset`, 4 px), so the two curves run side by side.
- Only the pillar of the open screen is unfolded; outside the pillars the last open one, on the first visit the first one that is on. A folded pillar is one line: a click opens the screen left in it during this visit, at first its first screen.
- The views of the open screen hang under its entry on a tree, without icons (`--tree`); with icons only the tree keeps its lines and has a dot for each view. They show only while their screen is open, and take along what is kept between views: a month, accounts, a year. Loans has them only while it has the payoff plan.
- Exactly one entry is marked as open: the view on a tree, else the entry.
- A folded pillar shows how many reminders wait in it; unfolded, the number stands at its entry; own reminders stand at the dashboard. It counts reminders not done yet, in the accent of the pillar, and falls only when one is done.
- The number is a button of its own ("Pokaż 2 przypomnienia" for a screen reader, 44 px high to a finger): it opens the window "Przypomnienia" (`features/dashboard/reminders-window.ts`) and leaves the pillar folded. With icons only it stands on the corner of the icon, reaching out of the entry so the entry keeps room to be hit. Closing the window gives the focus back to the number, or to its entry once the number is gone.
- The person (`shell/person-menu.ts`) opens upwards: the account, Domownicy, Odznaki, the settings of the app, "Administracja" for an administrator of the server only, and signing out. While something waits for that administrator, such as a failed copy of the database, the entry has a count, and so has the person while the menu is closed. "Co pokazuje zaproszenie" opens from Domownicy, for adults.
- Only the entries scroll. At 1280 x 800 with a mouse Saving and Debts fit; the open entry of Investing is always brought into sight.

## The menu of a phone

At the bottom stand the dashboard, every pillar that is on, and a round button with the rest (`shell/phone-menu.ts`).

- A pillar opens the screen left in it during this visit. Tapped again, or by its name above the title, it lists its screens, each followed by its other views a little in; the other pillars follow below, so any screen is two taps away.
- Every place has its name under the icon. When a name would be cut, only the open place keeps it.
- Names of screens and of their views in the list are `--text`; a view is a little in and one step smaller.
- The count of reminders stands by the pillar they are about. In the list of a pillar the bell with the number beside a screen opens the window "Przypomnienia"; own reminders are on the dashboard.

## Numbers in tables

- One cell holds one number. A percent, another currency and a share are columns of their own, not a second line.
- One currency at a time. In Investments the switch at the top picks it: original, PLN, USD or EUR.
- The first column may have one line of text under the name, such as a symbol. No amounts there.
- A column that may give way in a narrow table gets `class="extra"`; `extra wide` goes sooner and `extra narrow` last. What `extra narrow` hides is said under the name with `class="sub narrow-only"`. No table scrolls sideways in its card.
- On a phone a row has at most two lines: name and amount, below them quantity and percent.

## Shape

- Corners: `--radius-xs` for pills and bars, `--radius-s` for buttons and fields, `--radius` for cards and dialogs, `--radius-l` for large panels, `--round` for dots and tracks.
- A thin border instead of a shadow. Only dialogs, the bottom menu on a phone and the chart readout have a shadow.
- The space between cards is `--gap`.
- With a finger (`pointer: coarse`) buttons, switches and headings to sort by are 44 px high; with a mouse they stay dense.

### The lines of a card

Everything in a card starts at one line at the left and ends at one line at the right and the bottom: its padding (24 px, 16 on a phone). `e2e/card-lines.spec.ts` measures it on every screen at 1360 and 390 px.

- The title stands at the top line, with controls beside it or not. Controls stand on the middle of its first line (`--h` in `styles.css` is the height of each kind); on a phone the share icon stays beside the title and the other controls take the row below.
- The words of the first and the last column of a table stand at the lines; its cells keep their padding, so the table reaches past the content by as much (`--cell-x`) and a pointed or chosen row has air on both sides.
- The last thing shown ends at the padding: text, a list, a button or a closed "Jak liczymy". A target keeps its height (44 px with a finger) and lays the room around its words over the padding: `ui-details`, `.open` and small buttons in a table always, other targets only as the last thing of a card (`--at-end`, set by `styles.css` on the last element at every depth).
- A list with lines gets `class="rows"`: lines only between rows, none above the first or below the last; `--row-out` says how much room its targets leave around the words.
- A card stretched to the height of its neighbour, a band at its foot and an empty place are the exceptions.

### One large number

A screen whose main point is one amount opens with `ui-big-number` (`ui/big-number.ts`): Investments and one asset, Budget, a loan, "Do wydania" on the dashboard.

- The label is the heading of the card, quiet (`--type-m`, `--text-2`) and naming what the number is: "Zysk z 6 miesięcy", "Wydane w grudniu", "Dziś do spłaty". Then the number in `--type-3xl`, the change in a `ui-pill`, one line under them.
- One such number on a screen. The other numbers of its card are `--type-l` (`--stat-size`).
- The pill is green or red only for a gain or a loss, or for spending below or above the month before; anything else is neutral, tinted in the accent of the pillar. What cannot be counted has no pill; zero has no sign.
- The pill stands beside the number, or with `corner` in the corner of the card when controls do not take it; on a phone a corner pill goes under the number. Controls of the card (`uiCardActions`) go inside the piece.
- `titled` keeps the label as a card title and the line as text, for a card that is the number alone (the dashboard).
- The number shrinks with its card, so a long amount stays whole at 320 px and with text twice as large.

## Focus and messages

- A new screen takes the focus to its title; a filter, a view or a month leaves it where it is.
- When the item with the focus is removed, `core/focus.ts` moves it to the next item, then the one before, then the title of the card. A list that is not `ul`, `ol` or `tbody` gets `data-list`.
- `ui-notice` says a message through one shared region (`ui/announcer.ts`), so it needs no role. Errors interrupt.
- A message has four kinds, each with its own background, a thin border of a darker tone and its own icon: information (blue, "i"), success (green, a tick), warning (amber, a triangle), error (red, a cross). Words say the kind too, never the colour alone.
- Their colours are the tokens `--message-<kind>`, `--message-<kind>-line` and `--message-<kind>-icon`, meant for toasts too. Text stays `--text`; text, links and the button keep 4.5:1 and icons 3:1 on a card and on the page (`e2e/notice-look.spec.ts`). No screen sets colours of a message of its own (`npm run lint`).
- Screens hold with text twice as large. A button with a long name gets `class="wraps"`.

## Toast or `ui-notice`

- A toast answers an action the person just did: "Saldo zapisane.", a failed restore, "Usunięte" with "Cofnij". It opens only through `Toast` of `ui` (`toast.show(kind, text, { label, onAction })`, or `success()` and `error()`).
- `ui-notice` stays on the page for what lasts: a state of the screen, a feature that is off, a warning about data. A problem of a field stays at the field, and a result to read or copy (a token, codes, a summary of an import) stays on the page.
- A toast stands at the top right under the band, across the top on a phone. A new one replaces the last. Success and information leave after 5 s; an error or one with an action stays until closed.
- It has the colours and icons of `ui-notice`. It is `MatSnackBar` of Angular Material, which takes our tokens through its CSS variables in `styles.css`; there is no Material theme and no Sass.
- What floats goes into the open `dialog` (`ui/overlays.ts`), as a modal dialog covers and silences the rest; it goes back to the page, still open, when the dialog closes. The air around a toast lets clicks through, and a sheet of a phone keeps its header below it.
- The toast itself is the live region: polite, an error at once. With less motion it comes without a move.

## Words around a title and a field

- A title has no sentence under it. "Stan na …" shows only when the data are older than today (`asOf` of `app-header`).
- The lead of a card is a number or a state, never the heading in other words.
- A hint stands under a field only where a person would otherwise type a wrong value, or as a warning about privacy, tax or something that cannot be undone. An example goes into the empty field (`example` of `ui-field`).
- What a person needs once goes behind "Jak to zrobić?", how something is counted behind "Jak liczymy".

## Waiting for data

- A screen appears once, whole, with its first data (`core/settled.ts`). Until then its header stands and one placeholder is below it; a quick answer shows none. After 4 seconds the screen shows what it has.
- The menu is drawn from the last one of this person in this browser, then corrected (`core/remembered.ts`). It is forgotten at signing out.
- `ui-skeleton` inside a card is for later answers only: something opened, picked or added. A result that is counted again stays until the new one comes (`latest`).
- `e2e/steady.spec.ts` slows the answers down and measures that nothing moves on any view.

## Which piece

| Need | Piece |
|---|---|
| Views of one screen, each with an address | `[views]` of `app-header` |
| Switching what a card shows, or a year and a currency | `ui-segmented` |
| The one number a screen opens with | `ui-big-number` at the top of its card: see below |
| A few numbers side by side | `ui-stats` with `ui-stat` |
| Name and value, one under another | `<dl uiFacts>` |
| A list whose rows open something | `<ui-table class="compact clickable">` with `class="open"` in the first cell |
| A row of a list or a card that opens as a whole | `class="whole"` with `class="open"` on its link or button; other buttons inside keep their own action. Removing is in the details, not in the row |
| Transactions of a day | `<tr class="day">` over them, only while the list is in the order of days |
| Details of one thing from a list | `ui-dialog` with `[side]="true"` |
| A value over time | `ui-time-chart` |
| Months, years | `ui-bar-chart` |
| Shares and changes of many positions at once | `ui-treemap` |
| Where money came from and went | `ui-sankey` |
| An explanation | `ui-details` at the bottom of a card |
| A category before its name, in the colour and with the icon of its envelope | `ui-mark` |
| What a person needs to know once: where to get a file, how to connect a mailbox | `ui-how-to`: a button "Jak to zrobić?" that opens a window with a picture and steps; the screen keeps only what is needed every time |
| An amount, a percent or a count in a form | `<input uiInput uiNumber>` in `ui-field`: it takes `1 234,50 zł`, `1,234.50` and both decimal signs, and gives the model null until the number is clear; outside a `uiForm` bind `[error]` of the field to `question()` (`#f="uiNumber"`) |
| A day or a month in a form or a filter | `<input uiInput type="date">` or `"month"` in `ui-field`: it shows the date as the rest of the app and opens our calendar, never the one of the browser |
| The month a screen shows | `ui-month-picker` |
| Everything a pillar lets set | a settings screen, the last entry of the pillar ("Ustawienia"): cards of rows, each shows its present value and opens a window to change it; a switch is a box, one of a few a radio. Rows are `app-setting-row`, an add-on of the pillar `app-addon-check`, reminders `app-reminder-options`, all in `features/settings`. Saving (`/savings`), Investing (`/investments/settings`) and Debts (`/loans/settings`) |
| What concerns the whole app | "Ustawienia aplikacji" (`/settings`): pillars, add-ons of no pillar, own reminders, the account and help |
| What belongs to one person | a row of Twoje konto (`/settings/account`), the same cards of rows; each window has an address, `?open=<row>`, e.g. `?open=agent` for "Agent AI (MCP)" |
| A picture of a card for social media | `ui-share-button` in `uiCardActions` opens `ui-share-dialog`; the card is drawn by `drawCard` (`ui/share-card.ts`) with one frame for every card: title and lead in one line, a big number, a note, the chart in a panel, two facts, and at the bottom right edge the circle and the address of the site, `open-fiorino.github.io` without `https://` (`SITE_ADDRESS`; white on neon, the circle in its colours on light). With an empty `SITE_ADDRESS` the wordmark would stand there instead. A line chart inside the panel is `drawLines` (`ui/share-line.ts`), the months of a year `drawBars` (`ui/share-bars.ts`, with levels at the right when given an `axis`), the way to a goal `drawGoal` (`ui/share-goal.ts`); a card with amounts offers them with `offerAmounts`; content of the window (e.g. a field for the picture only) stands above the options |

## Tables and marks of trades

- A table shows a data source (`core/data-source.ts`, see [CONTRIBUTING.md](../CONTRIBUTING.md#frontend-appsweb-angular)) and nothing else: `source.rows()` in the body (`track` by id), `[uiSort]="source.sort"` on the headings, `ui-filter-bar` with `[(text)]="source.text"`, `[active]="source.active()"` and `(cleared)="source.clear()"`, `ui-pagination` with `[(page)]="source.page"`, `app-failure [of]="source"`, `ui-skeleton` while `source.total()` is undefined, and `ui-empty` for `source.blank()` (nothing saved yet) apart from nothing found.
- The source keeps what is shown: a reload after a change (`source.reload()`) leaves the page, order, filters and rows on screen and redraws only changed rows; a new filter, search, order or scope starts from the first page; when the shown page is gone after a removal the last one comes, without an empty table between; another scope starts empty. `filterKey()` changes with a filter, search or scope only, so a table knows when to untick rows.
- Every table of equal rows sorts by its headings: `Sort` and `th[uiSort]` in `ui/sort.ts`. Lists read page by page send the order to the server, so the whole list is sorted. Tables with a fixed order (form fields, a plan, a preview of a file) do not sort.
- Purchases are indigo and stand on the line, sales are amber and hang from it (`--buy`, `--sell`); green and red mean only gain and loss. The shape says the same as the colour.
- A table whose amounts add up ends with a row "Razem" (`tfoot`): sums of the whole filtered list, also of pages not shown, in one currency. Prices, percentages and shares of different securities are not added.
- The readout of every chart is one card (`ui/chart/readout.ts`): the day, its main number, then value and cost in two columns, and at most three trades of that very day. On a phone it stands under the chart.

## Drawings

Every icon, picture and badge is drawn by hand, by the code in `ui/drawing`: lines on a sheet of 200 x 200, the same every time. No icon library, no emoji, no copied pictures.

- `ui-logo`: the wordmark. The circle drawn by one hand (`drawing/logo.ts`) is the O, and its line writes "penFiorino" on (`drawing/wordmark.ts`). Paths made by code, no font, the same shape in every language; screen readers hear "OpenFiorino" once.
  - Size by `height`: 40 px on the band, 48 px on sign-in and the first run, 44 px on a share card. Small letters take 3/8 of the height; the rest is for tall letters and the tail of the "p". Up to 100 px the line is thicker, above it thinner.
  - Inks: `dark` letters (`#061b31`) on light backgrounds, `white` letters on the dark band, the circle in its colours in both; `mono` is all white, for neon (share cards).
  - Where the whole name does not fit, the circle stands alone (a container query), never a cut name.
  - The first one after the page loads writes itself in 1.2 s with CSS alone, the circle in the first 0.45 s, then the letters; it moves nothing. Later ones and people who want less motion get it finished.
  - The circle alone stays for the icons in `public/` (tab, phone, manifest; the same drawing, never moving) and beside the site address on a share card.
- `ui-icon`: lines in the colour of the text. New ones go to `icons.ts`.
  - Things to do and their good news use only these icons, the one of the screen each is about: 28 px, in the accent of the pillar, without a tile or frame, the same weight as a tick (`ui-tick`, 32 px) that replaces one ([dashboard.md](dashboard.md#things-to-do-todo-cardts)). Badges keep their drawings on "Mój herb".
- `ui-envelope`, `ui-jar`: tiles of Envelopes with a level of what is left (an envelope with a coloured flap); `ui-ring`: shares of a sum with the chosen slice; `ui-stepper`: an amount with − and +.
- `ui-scene`: a picture of an empty place, an answer or a first step, in one colour with hatching. They are in `scenes.ts` and load in a file of their own.
- `ui-picture`: the only drawings with a gradient besides the flap and bar of `ui-envelope`, for badges, the crest, streaks and signing in. On neon they are white. A new badge is drawn line by line in 1.7 s, never for a person who asks for less motion.
- Hatching stays clear of the lines inside it (`clearOf` in `pen.ts`).
- Banks and brokers have their letters, not logos.

## Empty places

- `ui-empty` has a picture, a short title, one sentence at most and an action. `<ui-empty>` is for a whole screen, in its accent; `<ui-empty small>` is for one card among others. Both take the accent of the pillar of the screen or of the card, navy outside the pillars.
- A screen whose data did not come shows `app-failure` (`core/failure.ts`): no connection, no access, no such thing or a fault, each with its picture, and "Spróbuj ponownie" where asking again may help. `<app-failure small>` is for one card among others. An unknown address leads to a screen that says so.
- The month picker opens a year of months under its name; months without data are pale but may be picked.
