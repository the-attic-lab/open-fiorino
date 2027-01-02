# Access: the map and the review

What the app promises is in [SECURITY.md](../SECURITY.md). This is how it is checked.

## The access map

`apps/api/src/testing/access-map.ts` describes every API route and every MCP tool:

| Field | Meaning |
|---|---|
| `login` | `public` (no sign-in), `session` (cookie), `token` (MCP token) |
| `roles` | `default` (everyone reads, the administrator changes), `importers` (uploads, downloads, own privacy and tax settings), `everyone` (personal matters), `owner`, `adults`, `server` (only the administrator of the server, whatever the role in the home; `@ServerAdmins()`) |
| `data` | `none`, `self` (the person's), `household`, `accounts` (by the level from `Access`), `app` (shared by the server) |
| `confirm` | the route asks to confirm it is the person: `always` or `sometimes` |
| `ids` | the table of every id in the path or in the arguments of a tool |
| `query`, `body`, `args` | a correct request, so that a refusal comes from access and not from the schema |

- `access-map.spec.ts` reads routes from the decorators of controllers and tools from the MCP server. It fails when a route or a tool is missing from the map, when the map describes something that is not there, or when the decorators say something else.
- `e2e/access-map.spec.ts` calls every route: without signing in (401), with an MCP token instead of a cookie and the other way round (401), as a role without the right (403), and with ids of another home (403 or 404, and the other row stays). A route of `server` refuses every role without the mark, also the administrator of a home, and the MCP token of an administrator of the server. MCP tools get foreign ids and give no foreign data back.
- `SENT_IDS` in the map names the table of every id in a query or body. `access-map.spec.ts` finds those ids in the schemas and fails when one is missing.
- A new route, tool or id needs an entry in the map. Without it `npm test` fails.

`e2e/strangers.spec.ts` puts two homes on one server and checks three things:

1. **Nothing leaks in answers.** One home has a mark in every text a person can write. No GET route, CSV, download or reading MCP tool gives a mark to a stranger, who asks with own ids and with ids of that home. The same test checks that the marks reach the home itself.
2. **No foreign id is taken.** Every request with ids works with own ones and is refused when one of them comes from the other home, whose data stay the same.
3. **Shared tables are listed.** `SHARED` in the map holds the tables and columns that belong to no home. A new one fails the test until it is added there: nothing a person says may go to a shared table.

## Review of the whole app (December 2026)

### Checked, no change needed

- Sign-in: scrypt with a salt, comparison in constant time, the same message and time for an unknown address.
- Session, MCP and invitation tokens and backup codes: random, only hashes in the database. A TOTP code works once, also with two requests at the same time.
- Signing out, closing a session and withdrawing access delete the rows at once.
- An `HttpOnly`, `SameSite=Strict` cookie, `Secure` under HTTPS. No CORS.
- Every route of the map: sign-in, role and foreign ids as described.
- SQL only with parameters. Search through `ILIKE` with escaping.
- CSV export: cells that start with `= + - @`, a tab or a carriage return get an apostrophe (`common/csv.ts`).
- Names of uploaded files are cut and never become a path on the disk or a header.
- XML: default limits of the parser (nesting, entities).
- Mail: 25 MB for a message, 10 MB for an attachment, MIME depth 8.
- The guard of mailbox addresses: private, loopback, link-local, CGNAT, multicast, IPv6 with IPv4 inside, NAT64, numeric forms of IPv4, DNS asked again before every connection.
- Prices, rates and inflation go only to fixed addresses.
- Logs and errors: no passwords, tokens, keys or amounts; a 500 says only "Internal server error".
- Production dependencies: `npm audit --omit=dev` finds nothing. Development tools: 2 low, not in the image.

### Corrected

- One address can no longer lock another person out of signing in (`auth.service.ts`, three limits); a header counts only from a proxy named in `TRUST_PROXY`.
- An MCP token and two-step sign-in need a confirmation given in the last 5 minutes in the same session; sessions end after 14 days without use; of many first sign-ups at once one gets through.
- The limit of attempts counts an attempt before checking it, so 20 at once do not get around the block. A flood of attempts on other addresses does not lift it (`auth/attempts.ts`).
- A write from another port of the same server is refused: another service on the same machine is another site.
- API answers have `Cache-Control: no-store`, under HTTPS `Strict-Transport-Security`, and `Permissions-Policy`.
- The guard of mailbox addresses also refuses IPv4-compatible IPv6, SIIT, 6to4, Teredo and local NAT64.
- Outgoing requests do not follow redirects; a currency code for NBP must be three letters.
- A separate process reads PDF files from mail, killed after 15 s or above 256 MB of memory. Before, a small crafted file could take gigabytes.
- An XLSX sheet: up to 20 MB unpacked, 50 sheets, 200,000 rows, 256 columns.
- Mail headers, labels of statement columns, IBKR symbols and messages and XTB confirmations are read in linear time.
- Values from files reach the log through `logLine`, without control characters.
- The Docker image has no `npm` or `corepack` and has current Alpine packages. Trivy (HIGH, CRITICAL): 26 before, 0 after.

### Risks left on purpose

- Many client addresses together can use up the 100 wrong passwords an hour of one e-mail and so stop that person from signing in for a while. Without this limit they could guess freely.
- With `SIGNUP=open` sign-up tells that an address has an account; so does an invitation to a home, to whoever has its link and tries to make a new account.
- The memory limit of PDF reading is checked in `/proc` (Linux, also in Docker); elsewhere only the time limit and the V8 heap limit work.
- The Docker image was scanned once, by hand. The base `node:26-alpine` is refreshed at every build.
