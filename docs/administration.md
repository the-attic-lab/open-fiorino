# Administration of the server

Two administrators are not the same:

- The **administrator of a home** (role `owner`) runs the data of one home: invitations, roles, access ([household.md](household.md)).
- The **administrator of the server** runs the installation: the page "Administracja" in the app and the `openfiorino` command. It is a mark on an account, apart from the role in its home, and gives no right in any home.

## The page "Administracja"

- The first account of an empty server gets the mark, however it was made: a password, a passkey, a provider or `openfiorino add-account`. A server that had accounts before the mark came gives it to the oldest account with access that is not a child.
- Others get or lose it only by `openfiorino admin <e-mail> [--remove]`. It never passes to another home by itself, and a child never has it.
- The entry follows "Ustawienia aplikacji" in the menu of the person, on a phone and in the search, only for an administrator of the server, whatever the role in the home. Anyone else who opens `/admin` lands on "Ustawienia aplikacji", and its routes answer 403; an MCP token never reaches them.
- "Ustawienia systemowe" (`/admin/system`) shows what the server runs with: the version and commit, the public address, the ways of signing in, the source of prices, outside data, the check of mailboxes and the copies of the database. A secret shows only as set or not set.
- The newest copy of the database and the last failed one are shown. A daily copy that failed after the newest good one is a warning at the top of the page and a count by the entry in the menu, also after a restart, until a copy works (`server_facts`, row `backup_failed`).
- The page shows nothing of any home: no names, e-mails, counts, amounts or files.
- When the only administrator of the server with access removes their account, the mark goes to the oldest adult with access in the same home; without one the window of removal says so beforehand, and the mark is given again with `openfiorino admin`. The only one with access cannot have the access withdrawn in the home or become a child, and cannot move to another home as a child.
- Giving and taking the mark is in the log like other changes of access (`docker compose logs app | grep Access`).

## The command

The app has a command for whoever runs the server. It needs no mail and no outside service, and it works beside the running app:

```bash
docker compose exec app openfiorino help
docker compose exec app openfiorino accounts
```

From the code: `npm run -s openfiorino -- accounts`, after `npm run build`.

| Command | What it does |
|---|---|
| `openfiorino accounts` | lists accounts: id, e-mail, name, home, role, ways to sign in ("cut off" when all of them are switched off), two-step sign-in, withdrawn access, last use of a session, administrator of the server; `--json` for scripts |
| `openfiorino admin <e-mail> [--remove]` | makes the person an administrator of the server, or with `--remove` no longer one; not a child |
| `openfiorino link <e-mail>` | prints a one-time link with which the person sets a new password, adds a passkey or connects an account of the provider |
| `openfiorino add-account <e-mail> --name <name>` | makes an account with a home of its own, whatever `SIGNUP` says, and prints its first link |
| `openfiorino backup` | writes a copy of the whole database to standard output |
| `openfiorino restore --yes` | replaces everything in the database with a copy from standard input |
| `openfiorino backups` | lists the copies the app made: when, size, version and reason; `--json` for scripts |
| `openfiorino restore <name> --yes` | the same with one of those copies |
| `openfiorino migrate [--without-copy]` | brings the database up to date as the start does; with the option once without the copy before it |
| `openfiorino two-factor off <e-mail>` | turns off two-step sign-in and deletes the backup codes; the password and sessions stay |
| `openfiorino version` | prints the version and the commit the image was made from |
| `openfiorino <command> --help` | says more about one of them |

- Before anything that takes something away the command names the account and asks. `--yes` skips the question; without a terminal, as in a script, it is required.
- The result goes to standard output, the log and errors to standard error. The code at the end is 0 when it worked, 1 when it did not, 2 when the command was typed wrong.
- A change is noted on standard error in the same words as in the log of the server, with the id of the person. `docker compose logs` shows only the server, not what ran through `exec`.
- Commands change data only through the services of the app. Except for `backup` and `restore` they stop at a database of another version and say so.
- No command prints a password, a hash, a key or a code.

## One-time links

- A link works once and for an hour; a new one for the same person ends the earlier. Send it the way you trust: whoever opens it first may set the password, add a passkey or connect an account of the provider. Opening the page does not use it, so a preview in a messenger does no harm.
- The page shows only a masked e-mail. With two-step sign-in on it also asks for a code; without the phone and the backup codes turn it off first.
- The page lists the passkeys of the account and lets the person mark the lost ones; the link removes none by itself.
- Setting the password, adding a passkey or connecting the provider signs the person in and ends all their other sessions and MCP tokens.
- An account without access in its home gets no link: the administrator of the home gives access back on the Household screen.
- An added account has no way to sign in until its link is used. To let someone into an existing home, invite them from Household instead.
- Passkeys belong to the host in `PUBLIC_URL` too; before changing it read [sign-in.md](sign-in.md#passkeys).
- Links begin with `PUBLIC_URL`, the address people open the app at, such as `https://openfiorino.example.com`. Without it they lead to `http://localhost`, which works only on the server itself. Invitations take the address from the browser and do not need it.

## Copies made by the app

The app copies its database by itself, into the volume `backups` (`/backups` in the container):

- Every day: when the newest daily copy is a day old, also right after a start, so a server switched off at night makes it in the morning. The last 14 stay; `BACKUPS_KEPT` in `.env` changes the number, and 0 makes none.
- Before an update: when migrations are about to change a database with data. The last 3 of these stay, apart from the daily ones. A new, empty database gets none.
- A copy gets its name only when complete, and old ones go only after that. A cut one is removed at the next start.
- A daily copy that fails is in the log, and tried again an hour later; the app keeps working.
- A copy before an update that fails stops the start, and the database stays as it was. The log says why. Make room on the disk, or update once without the copy: `docker compose run --rm app openfiorino migrate --without-copy`, then `docker compose up -d`.
- Without a place it can write to, as in a `compose.yml` without the volume, the app makes no copies and says so once in the log.

```bash
docker compose exec app openfiorino backups                       # what there is
docker compose stop app
docker compose run --rm app openfiorino restore <name> --yes      # one of them back, all or nothing
docker compose start app
```

The copies lie on the same disk as the database, so they do not help when that disk dies. Copy them elsewhere now and then, for example:

```bash
docker compose cp app:/backups ./copies     # every copy into the folder copies
```

The files are readable only by the user of the app in the container. They hold the same as `openfiorino backup` below and are not encrypted. A copy before an update holds the data as the earlier version left it; its version is that of the app which made it.

## Backup and restore

```bash
docker compose exec -T app openfiorino backup > openfiorino.dump                       # while the app runs
docker compose stop app
docker compose run --rm -T app openfiorino restore --yes < openfiorino.dump
docker compose start app
```

Keep `-T`: an older Docker may otherwise make a terminal and spoil the file. The app already makes a copy every day ([above](#copies-made-by-the-app)); one on another disk every night, kept for 30 days, in cron:

```cron
0 3 * * * cd /srv/openfiorino/copies && docker compose exec -T app openfiorino backup > new.part && mv new.part $(date +\%F).dump && find . -name '*.dump' -mtime +30 -delete
```

The copy gets its name only when it is complete, and old ones go only after that, so a failure never costs a good copy. Docker Compose looks for `compose.yml` in the folders above too.

- The copy holds everything: data of all homes, hashes of passwords, keys of two-step sign-in. It is not encrypted, so keep it like the server itself.
- `OPENFIORINO_SECRET_KEY` is not in it. Keep the key apart: with a lost key saved passwords of mailboxes and PDF files, and keys of Enable Banking, have to be given again.
- Restoring is all or nothing. A wrong, cut or empty file, or a copy from a newer app, changes nothing. An older copy is brought up to date when the app starts. Restore only copies you made: a copy is a program for the database.
- Afterwards everyone signs in again, and one-time links end, as old ones would come back to life. MCP tokens of the copy work again, also those revoked since; look at them in Twoje konto, "Agent AI (MCP)".
- An app older than its database does not start and says so. Update it, or restore a copy made before the update.
- Without `--yes` the command only says how many accounts and homes would be replaced.
- A restore refuses, changes nothing and ends with code 1 while the app runs, however long it has been idle, while another restore runs, or while anything else is connected to the database. The running app holds a lock in the database for that, and takes it again after the database restarts; a stopped or crashed app holds nothing, so a restore works at once.
- An app started during a restore waits 10 seconds, then does not start and says so. Start it again when the restore has ended.
- An older copy made as text by `pg_dump` (`backup.sql`) goes into an empty database: `docker compose exec -T db psql -U openfiorino openfiorino < backup.sql`.

## Moving from Bilans

Bilans was the working name of OpenFiorino. The technical names changed with it, and the old ones are not understood: the command `openfiorino`, the Compose project, the image, the database and its user, and settings that start with `OPENFIORINO_`. An installation moves by a copy and a restore. The new Compose project starts with an empty volume, and the old volume stays untouched as a second copy.

1. With the old version still running, make a copy. It must end with "The copy is complete.":
   ```bash
   docker compose exec -T app bilans backup > bilans.dump
   ```
2. Stop the old app. Do not delete its volume (no `down -v`):
   ```bash
   docker compose stop
   ```
3. Get the new version (`git pull`) and rename the settings in `.env`. `BILANS_BIND`, `BILANS_PORT`, `BILANS_SECRET_KEY` and `BILANS_SECRET_KEY_FILE` become `OPENFIORINO_…`; the rest stays as it was. Keep the same secret key, or saved passwords of mailboxes and PDF files have to be typed again:
   ```bash
   sed -i 's/^BILANS_/OPENFIORINO_/' .env
   ```
4. Start the new version. It makes an empty database `openfiorino` with the user `openfiorino`:
   ```bash
   docker compose up -d --build
   ```
5. Restore the copy into it:
   ```bash
   docker compose stop app
   docker compose run --rm -T app openfiorino restore --yes < bilans.dump
   docker compose start app
   ```
6. Check: `docker compose exec app openfiorino accounts` lists the same accounts and homes, `/api/health` answers `{"ok":true}`, and someone signs in.
7. Change `bilans backup` to `openfiorino backup` in the nightly copy in cron.

What people notice:

- Everyone signs in once more: the cookie of the session has a new name.
- Small choices the browser remembered start afresh: the folded groups of the menu, the last screens on a phone, the currency of Investments.
- Passkeys, two-step codes and access keys of agents keep working. New access keys start with `openfiorino_`.
- A calendar file downloaded again is a new event for the calendar; delete the earlier one there.

Going back, while the old volume is there. What was entered after step 2 is not in it:

```bash
docker compose down                         # the new project; its volume stays too
git checkout <the commit you had before>
sed -i 's/^OPENFIORINO_/BILANS_/' .env
docker compose up -d                        # the old project finds its volume as step 2 left it
```

When the new version has worked for a while, the old containers and volume may go: `docker compose -p bilans down && docker volume rm bilans_db`. With an own Compose file from [image.md](image.md) the steps are the same; rename the image, the project, the database and its user in that file too.

## In the code

Commands are in `apps/api/src/cli`. A new one is a `Command` (its name, values, options, help and `run`) added to the list in `main.ts`. `CliModule` holds only the database and accounts, so nothing fetches prices or reads mail while a command runs. What it does to an account belongs to `auth/administration.ts`, which no route uses. The page is `apps/api/src/admin` (routes with `@ServerAdmins()` from `common/access.ts`) and `apps/web/src/app/features/admin`.
