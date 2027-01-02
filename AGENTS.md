# Instructions for AI agents

OpenFiorino is a self-hosted app for household finances: Angular in the browser, NestJS on the server, Postgres. One household installs one copy at home. The screens are in Polish and English (the browser picks, a choice in the account wins); code and documents are in English.

Find your task:

- A person wants to **use** the app: [Installing](#installing-the-app-for-a-person).
- You **change the code**: [Working on the code](#working-on-the-code).
- You read or add someone's **financial data** in a running app: connect over MCP, [docs/mcp.md](docs/mcp.md).

## Installing the app for a person

Steps and a table of problems: [README.md](README.md#installation). In short, in an empty folder:

```bash
docker compose version              # must be 2 or newer
curl -fsSLO https://github.com/the-attic-lab/open-fiorino/releases/latest/download/compose.yml
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)" > .env     # once, before the first start
docker compose up -d
curl -s http://localhost:4400/api/health   # {"ok":true} when it is ready
```

Then the person opens <http://localhost:4400> and creates the first account.

- Look first whether the app is already there: `docker volume ls | grep openfiorino`. If it is, update it instead; a new password would not fit its database.
- Ask before you start: only this computer, or the whole home network? The second needs `.env` with `OPENFIORINO_BIND=0.0.0.0` and `PUBLIC_URL`.
- Never change `POSTGRES_PASSWORD` after the first start: the database keeps the first one.
- Let the person type their own password in the browser. Do not create the account for them and do not ask for the password.
- Never open the port to the internet. For access from outside use a VPN or a proxy with HTTPS ([SECURITY.md](SECURITY.md#what-depends-on-you)).
- Never run `docker compose down -v`, `docker volume rm` or `openfiorino restore` unless the person asked for it and knows it deletes data.
- The app copies its database every day and before an update into the volume `backups` (`openfiorino backups` lists them). Keep a copy on another disk too: `docker compose exec -T app openfiorino backup > openfiorino.dump`. Update: read the lines **To do:** in [CHANGELOG.md](CHANGELOG.md), download the new `compose.yml`, then `docker compose pull && docker compose up -d`. Going back: [docs/image.md](docs/image.md#going-back).
- Problems: `docker compose ps`, then `docker compose logs app --tail 50`.
- Optional features (mailbox, connections with banks, bond tables, WIBOR, the register of property prices) are off. Each is one setting in [.env.example](.env.example); say what leaves the server before you turn one on ([SECURITY.md](SECURITY.md#what-leaves-the-server)).

## Working on the code

Read [CONTRIBUTING.md](CONTRIBUTING.md) first; its rules bind you too. Then [docs/architecture.md](docs/architecture.md) and the document of the area you change, from the table in [README.md](README.md#working-on-the-code).

| Command | What it does |
|---|---|
| `npm install` | libraries; needs Node 24 or newer |
| `npm run dev` | database, API and the app with reload at <http://localhost:4401> |
| `npm run lint` | style, own rules, texts |
| `npm test` | unit tests |
| `npm run check:fast` | lint, unit tests with coverage, build |
| `npm run check` | the same and browser tests; must pass before a commit |
| `npx playwright test e2e/loans.spec.ts` | one browser test, after `npm run build` and `npm run db` |

| Where | What |
|---|---|
| `apps/api/src/<area>` | server; calculations in `engine.ts`, access to data in `common/access.ts` |
| `apps/api/migrations` | database changes, one file each |
| `apps/web/src/app/ui` | shared pieces of the screens |
| `apps/web/src/app/features` | screens |
| `apps/*/src/i18n/pl.json` | every text a person reads |
| `integrations/<bank or broker>` | readers of files, with invented examples |
| `e2e` | browser tests |

Mistakes agents make here most often:

- A new component, helper or list where a shared one exists. Look in `ui`, `core` and `common` first.
- An ownership condition written by hand. Only `Access` decides who sees and changes what, and a new route needs an entry in the access map ([docs/access-tests.md](docs/access-tests.md)).
- Polish typed into the code instead of a key in `pl.json`.
- A changed migration. Add a new file; existing ones never change.
- A tax rate, limit or date from memory. Take it from an official source and keep the link beside it.
- A check turned off (`oxlint-disable`, `@ts-ignore`, `.only`). Fix the cause.
- A new library without need. The app must stay light enough for a small home server.
- Real names, statements, account numbers or paths from your computer in code, tests, pictures or commits. Invent them: `ola@example.com`.
- A change people notice without a line in [CHANGELOG.md](CHANGELOG.md), or a line about code instead of what they can do now ([CONTRIBUTING.md](CONTRIBUTING.md#the-changelog)).
- A new outside service that is on by default, or missing from [SECURITY.md](SECURITY.md#what-leaves-the-server).

Commits: conventional, one short line in English, no body and no trailers.
