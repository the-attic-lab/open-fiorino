# Household and privacy

The `/household` screen. The rule of access to accounts is in [architecture.md](architecture.md#household-and-the-access-rule).

## Invitation

- Only an administrator invites: an e-mail address and a role.
- OpenFiorino sends no mail. It makes a link `/invite/…` to copy and hand over yourself.
- The link works once, for 7 days, and an administrator can withdraw it. It works also when sign-up is closed.
- The invited person gives a first name and a password, or uses a passkey or an account of the provider where they are on, and signs in with the invited address. Someone who already has an account signs in instead and moves, see below. Whoever invites is not told which it is.
- The database holds only a hash of the link.
- The page says who invites, that the common data of the home becomes visible, and which role the person gets. Before joining it shows neither the name of the home nor the whole address, only `e•••@e•••.com`, because anyone who has the link can open it. The narrowest role, looking only, is the one offered first.

### Someone who already has an account

The page behind the link says what goes with the person and what does not, and asks to confirm that it is them. They may refuse. Nothing changes before that (`household/moving.service.ts`).

- Their bank and brokerage accounts, loans, homes and other things, deposits, and businesses go with them, with the whole history, uploads, payments made from those accounts, tax settings and own badges. Someone who lives alone takes the shared accounts too.
- All of it is hidden from everyone in the new home until the person shows it. "New accounts by default" becomes hidden as well, which also covers people who come later and a business without an account.
- A category that only the person used comes along but stays unknown to the others until they see a transaction with it (`categories.user_id`, SQL `category_seen`). Somebody who adds a category of the same name makes it common and learns nothing.
- Envelopes, jars, payments without an account, category rules, the portfolio plan and goal, and badges of the home belong to the old home. They stay with its people, or go away with it when nobody else lives there; the page counts the first four and offers a copy of the data.
- What the person set for a share (its price source, class or name) comes along unless somebody in the new home has the same share.
- The only administrator of a home with other people first gives the role to somebody else.

### Somebody with money of their own

There is no invitation to the app. Everyone installs OpenFiorino for themselves; a household shares one server.

- To let an independent person onto this server anyway, set `SIGNUP=open`, restart, let them make an account at `/sign-in`, then set it back (`first` or `closed`) and restart. They get a home of their own, and neither sees the other's money.
- `openfiorino add-account` does the same without opening sign-up ([administration.md](administration.md)).

## Roles and access

| Role | In the app | May |
|---|---|---|
| `owner` | Administrator | everything: add, change and remove data, also other adults' accounts and loans seen in full; invite and give roles |
| `importer` | Import i eksport | look, upload files, undo own uploads, keep a mailbox, download data; own tax settings; hide own purchases and say who sees own accounts |
| `viewer` | Tylko odczyt | look; downloads nothing |
| `child` | Tylko odczyt with the switch "Konto dziecka" | look at own accounts, envelopes and jars |

- Administrators change roles, and a home may have several. A new role works from the next click on every device.
- An administrator changes only what they see: a hidden account does not exist for them, a balance-only one refuses, and who sees an account is still set by its owner. Purchases hidden from them stay hidden; the window before removing an account that others use says there may be some.
- To change a child's role an administrator types their own password. An adult who was a child sees others' accounts the way their owners set in "New accounts by default"; levels set for the child disappear.
- Someone who only looks (viewer, child) sees no buttons or fields that write and no download links; an importer sees only those of uploads, downloads and their own privacy. They keep personal settings, the layout of the dashboard, "Whose money" and their own MCP tokens (Twoje konto, "Agent AI (MCP)").
- Withdrawing access ends all sessions and MCP tokens of that person at once. Their accounts and data stay in the home, and they cannot sign in until an administrator gives the access back.
- A home always has an administrator with access: the last one cannot lose the role or the access.
- The only administrator who removes their account names who takes over the home, among people with access.

### The administrator of the home and of the server

- The role "Administrator" belongs to one home. Running the server is a separate mark on an account ([administration.md](administration.md#the-page-administracja)): a home administrator invited later does not get it, and the mark gives no right in any home.
- A server administrator with any role in the home keeps that role's rights only: a viewer still only looks.
- Withdrawing access from the only server administrator with access, or making them a child, is refused with the reason; the mark goes first with `openfiorino admin <e-mail>` to someone else.

## Who sees which account

- Only adults see the table. It shows accounts visible to the viewer and everyone's level: full, balance only, hidden.
- Only the owner of an account changes a level; for a shared one, an administrator.
- The owner always sees their account in full and adults see shared ones in full. A child can be shown a balance at most.
- "New accounts by default" is a personal setting. It covers accounts added from now on and adults who join later. It does not concern a child.

## Preview of what someone sees

- For administrators only: which accounts the person sees in full, as a balance or not at all, and their envelopes and jars.
- Accounts the administrator does not see do not appear, so the preview does not tell what the person hid from them.

## Whose money

- A menu above the navigation: the whole home, one person or the shared accounts. It shows with at least two people in the home.
- The choice belongs to this device (session) and covers lists of accounts, transactions, sums, the dashboard and reports. An account opened from a link still follows the usual levels.
- It does not narrow the data export, category rules, removing of payments, PIT-38, the page of one brokerage account or the menu. An MCP agent always sees the whole home.

## Hidden purchases

- An expense, such as a gift from a shared account, can be hidden from chosen people in the transaction panel, under "Who sees it".
- It stays hidden until a chosen day or until revealed by hand. After that day it appears by itself with all details.
- Only the person who hid it changes who sees it. Only an expense can be hidden.
- A person it is hidden from sees one row for an account and a month instead: "Personal spending: <name>", dated the 1st, without shop, description, category, note or tags. The row cannot be opened or changed.
- The card of personal spending on Transactions shows every other person every month, also with zero, so the fact of hiding does not come out when a row appears.
- Sums and balances agree: hidden purchases count in spending and in the balance, but in envelopes and categories only as personal spending, outside any of them. The difference of envelope sums does not tell the amount or the category, also when a purchase is split.
- A hidden purchase reaches nothing the person sees: lists, filters, category proposals, tags, duplicates, reports and CSV, dashboard, bills, saving, data export or an MCP agent. Changing it ends with "no such transaction". A regular payment made from it is hidden with it (`tx_ids`, SQL `origin_hidden_from`); one typed by hand is not. The word of a category rule is known to whoever sees at least one purchase it was made from (SQL `rule_hidden_from`).
- That person's category rule still sorts a hidden purchase on a shared account but does not count it among the changed ones.
- The card "Hidden purchases" on `/household` shows your own hidden purchases and the rule "hide new ones in the category …": from whom and for how many days. The rule works at import, when typed by hand and when a category is set, also in bulk or by a split.
- The rule never hides a purchase from the person who typed, imported or categorized it: they already know it.
- The app does not know who made a purchase on a shared account. Whoever may upload to the account may hide a purchase from its owner too, and the owner cannot undo it.

## Hidden accounts

- A hidden account does not give itself away: an own transfer between it and a visible one is a plain expense or income for that person.
- A statement or a broker file with the number of a hidden account works as with an unknown number; the data does not go to the hidden account.
- The person sees the number of a hidden account in no transaction: the field of the other side is empty, and the number disappears from descriptions and payee names, also written with spaces, dashes or "PL". This covers lists, details, search, proposals, export and MCP. A number the person also has on an account they see stays.
- A category rule or a regular payment made from purchases of a hidden account is hidden too, also after the account is removed.
- An upload without an account, such as an old empty one, is seen, undone and exported only by its author.

## A child

Sees their own accounts, others' at most as a balance, and only envelopes and jars set "for" them.
