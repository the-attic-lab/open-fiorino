# Running from an image

The app is one image and one PostgreSQL 18 database. The image holds everything it needs, so the machine that runs it needs neither the code nor Node.

How to install and update it, step by step: [README.md](../README.md#installation). Here is the rest.

## Where it is

| What | Where |
|---|---|
| the newest version | `ghcr.io/the-attic-lab/openfiorino:latest` |
| a chosen version | `ghcr.io/the-attic-lab/openfiorino:0.2.0` |
| all versions | the [registry of the repository](https://github.com/the-attic-lab/open-fiorino/pkgs/container/openfiorino) |
| `compose.yml` and `env.example` of each version | its [release](https://github.com/the-attic-lab/open-fiorino/releases) |

It is made for amd64 and arm64, and downloading needs no account. The standard labels tell the version and the commit, and so does the app:

```bash
docker compose exec app openfiorino version
```

`compose.yml` of a release takes `latest`, or the version written in `.env` as `OPENFIORINO_VERSION`.

To move the image to a machine without internet: `docker save ghcr.io/the-attic-lab/openfiorino:0.2.0 | ssh server docker load`.

## Settings

All of them are variables of the environment. [.env.example](../.env.example) describes those people change: who may sign up and how they sign in, the provider, the mailbox, outside rates. A line there may be left out or empty for its default, apart from `SIGN_IN_METHODS`, which may not be empty. `OPENFIORINO_BIND`, `OPENFIORINO_PORT` and `POSTGRES_PASSWORD` there belong to `compose.yml`, not to the app.

| Only for the image | Meaning |
|---|---|
| `DATABASE_URL` | the database: `postgres://<user>:<password>@<host>:<port>/<name>`; characters such as `@` or `/` in the password have to be percent-encoded |
| `PORT`, `HOST` | where the app listens inside the container: 4400 on every address |
| `OPENFIORINO_SECRET_KEY_FILE` | a file with the key instead of `OPENFIORINO_SECRET_KEY`, for Docker secrets |
| `PRICE_API_KEY_FILE` | the same for `PRICE_API_KEY` |
| `NODE_OPTIONS` | memory of Node; the image gives it 256 MB |
| `BACKUP_DIR` | the folder of the daily copies: `/backups` in the image, for a volume; empty or not writable means no copies |
| `NODE_EXTRA_CA_CERTS` | certificates of an authority at home, for a provider of sign-in |
| `OPENFIORINO_COMMIT` | set in the image for `openfiorino version`; leave it |

A setting that cannot work stops the start with one sentence in `docker compose logs app`.

## Port, health and commands

- The container listens on 4400 with plain HTTP. HTTPS belongs to a proxy in front of it; then set `TRUST_PROXY` ([SECURITY.md](../SECURITY.md)).
- `GET /api/health` answers `{"ok":true}` when the app and the database work, and says nothing about the version. The image checks it by itself every 30 seconds.
- Nothing is written in the container but the copies of the database in `/backups`, so its file system may be read-only. Give `/backups` a volume of its own; without it the app makes no copies and says so once ([administration.md](administration.md#copies-made-by-the-app)).
- The commands of the administrator run beside the app: `docker compose exec app openfiorino help` ([administration.md](administration.md)).

## Updating

Download the new `compose.yml`, then `docker compose pull && docker compose up -d` ([README](../README.md#update)). With the old `compose.yml` the app still updates, but settings added since then do not reach it. What happens then:

1. Before migrations change the database the app copies it into `/backups`; when that copy fails it does not start and changes nothing. `docker compose logs app` names the copy and the migrations.
2. The app brings the database up to date before it starts to listen. A migration that fails leaves the database as it was before that migration, and the app does not start.

A `compose.yml` of your own without the volume `backups` gets no copy: make one by hand first, `docker compose exec -T app openfiorino backup > before.dump`.

An installation from before the name OpenFiorino moves differently: [administration.md](administration.md#moving-from-bilans).

## Going back

Migrations go only forward: an older app refuses a newer database and changes nothing in it. So the database goes back with the app, to the copy made before the update. **What was typed in after the update is lost.**

1. Find the copy, the newest one with the reason `before update`. When the update made none, it did not change the database: leave out `restore` in step 3.

   ```bash
   docker compose exec app openfiorino backups
   ```

2. Put the earlier version in `.env`:

   ```bash
   OPENFIORINO_VERSION=0.2.0
   ```

3. Bring the copy in and start:

   ```bash
   docker compose stop app
   docker compose pull app
   docker compose run --rm app openfiorino restore <name> --yes
   docker compose up -d
   ```

To follow the newest version again, remove the line from `.env`.

## From the code to the image

Both ways use the same names, so the data stay where they are:

1. In the folder with the code: `docker compose down`, without `-v`.
2. In a new folder: `compose.yml` of the [release](https://github.com/the-attic-lab/open-fiorino/releases) and the `.env` from the folder with the code, if there was one. A new password would not fit the database.
3. `docker compose up -d`. The image must not be older than the code was.

## Making it

```bash
npm run image      # openfiorino:<version of package.json>
```

It refuses when something is not committed and when the version is already made from another commit, so a version always means the same code. How a version is published: [CONTRIBUTING.md](../CONTRIBUTING.md#releasing-a-version).

## What may change between versions

The version is `major.minor.patch`. While it begins with 0, a new middle number may change any of this.

| Number | What it may bring |
|---|---|
| patch | corrections; nothing to do |
| minor | new screens, settings with defaults, migrations |
| major | a setting removed or with another meaning, another version of PostgreSQL, another port; what to do is in the changelog, in lines that begin with **To do:** |

Kept within a major version: names of settings, the port, the address of health, the commands and their codes at the end, and that a copy made by an earlier version can be restored.
