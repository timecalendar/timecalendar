# TimeCalendar server

The NestJS API. Setup, commands and the dev environment are in the
[root README](../README.md) and in [AGENTS.md](../AGENTS.md). This page is about
the local login server, contact messages, deleting a calendar on request, and the apps that are
already installed.

## The local login server

`pnpm worker up` starts a Keycloak for local work, next to Postgres and Redis,
with a mailbox and stand-ins for Google and Apple. Every checkout of the
computer uses the same one.

| Address                                               | What                                                 |
| ----------------------------------------------------- | ---------------------------------------------------- |
| `http://localhost:37293/realms/timecalendar`          | The issuer                                           |
| `http://localhost:37293/realms/timecalendar/account/` | A page to sign in to, before the apps have their own |
| `http://localhost:37293/admin/`                       | Administration, `admin` / `admin`                    |
| `http://localhost:37294`                              | Mailbox: every email the login server sends          |
| `http://localhost:37295`                              | Stand-ins for Google and Apple                       |

Everything about it lives in `server/keycloak/` and in the profile `login` of
`server/docker-compose.worker.yml`. All its passwords and secrets are throwaway
values.

> **Never copy the realm file to a real environment.** Its website client accepts
> any `http://` return address, because each checkout has its own origin. The real
> realms list their exact addresses.

### Sign in as alice

1. Run `pnpm worker up`. It does not wait for Keycloak, which answers about one
   minute later. The first run on a computer also downloads the images.
2. Open `http://localhost:37293/realms/timecalendar/account/` in a private window.
3. Sign in with one of the three methods, and sign out before the next one:
   - **Password**: `alice@example.test`, `timecalendar-local`.
   - **Google**: "Se connecter avec Google", then the button `alice@example.test`.
   - **Apple**: "Se connecter avec Apple", then the button `alice@example.test`.

All three open the same account. `node server/keycloak/check.mjs` does the same
without a browser and checks the other rules of the realm, in under a minute.

| Student              | Password             | State                                            |
| -------------------- | -------------------- | ------------------------------------------------ |
| `alice@example.test` | `timecalendar-local` | Google and Apple linked                          |
| `bob@example.test`   | `timecalendar-local` | Password only: use it to try linking             |
| `carol@example.test` | `timecalendar-local` | Address not confirmed: the email is in the mailbox |

The stand-ins can also play somebody else, with an address and an id of your
choice, and with an address Google or Apple says is not confirmed.

### Tokens for a test

`server/keycloak/tokens.mjs` signs a student in through the real pages and prints
the tokens the apps would receive. For example, the profile of a new student:

```sh
TOKEN=$(node server/keycloak/tokens.mjs --new | jq -r .access_token)
curl -H "Authorization: Bearer $TOKEN" \
  http://localhost:37293/realms/timecalendar/protocol/openid-connect/userinfo
```

| Option                              | Use                                                     |
| ----------------------------------- | ------------------------------------------------------- |
| `--email`, `--password`             | Who signs in. `alice` without it                        |
| `--method password\|google\|apple`  | How. `password` without it                              |
| `--client phone\|web`               | For which app. `phone` without it                       |
| `--new`                             | A new student, with a confirmed address                 |
| `--access-seconds`, `--idle-seconds` | Short sessions, in a new realm with a student of its own |
| `--drop-realm <name>`               | Removes such a realm                                    |
| `--reset-realm`                     | Puts the shared realm back as the file says             |

A test can import the same functions (`createRealm`, `createStudent`, `signIn`,
`refresh`, `dropRealm`). **The shared realm is for everybody**: make your own
student with `--new`, and your own realm for short sessions. Never change the
session lengths of the shared realm. Remove a realm you made with `--drop-realm`:
the script cannot know whether another test still uses it.

### From a phone

The issuer is `localhost` everywhere, so the phone must reach these ports under
the same name.

- **Android emulator or phone**: open the ports of Keycloak and of the stand-ins,
  then use the same addresses as on the computer. Do it again after each restart
  of the device.

  ```sh
  adb reverse tcp:37293 tcp:37293
  adb reverse tcp:37295 tcp:37295
  ```

- **iPhone simulator**: nothing to do, it shares the network of the Mac.

### The pages of TimeCalendar

The shared login server shows the plain pages of Keycloak. The pages and emails
of TimeCalendar come from [keycloak-theme](../keycloak-theme/README.md). To see
them, start a login server of your own:

```sh
pnpm --filter @timecalendar/keycloak-theme run login-server
```

The shared one does without them for two reasons: the theme takes minutes to
build, and its pages are drawn by the browser, so `check.mjs` and `tokens.mjs`,
which read them without one, cannot sign in there.

### Settings of each environment

None of these is secret. Nothing reads them at start, and an environment without
them works as before.

| Setting                    | Local                                        | Preprod                                                   | Production                                                   |
| -------------------------- | -------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------ |
| `OIDC_ISSUER`              | `http://localhost:37293/realms/timecalendar` | `https://sso.timecalendar.app/realms/timecalendarpreprod` | `https://sso.timecalendar.app/realms/timecalendarproduction` |
| `OIDC_AUDIENCE`            | `app`                                        | `app`                                                     | `app`                                                        |
| `OIDC_CLIENTS`             | `app,timecalendar-mobile`                    | `app,timecalendar-mobile`                                 | `app,timecalendar-mobile`                                    |
| `KEYCLOAK_ADMIN_URL`       | `http://localhost:37293`                     | `https://sso.timecalendar.app`                            | `https://sso.timecalendar.app`                               |
| `KEYCLOAK_ADMIN_CLIENT_ID` | `account-deletion`                           | `account-deletion`                                        | `account-deletion`                                           |
| `OIDC_CLIENT_ID`           | `app`                                        | `app`                                                     | `app`                                                        |

- **Server**: the first five, in `src/config/constants.ts`. The other settings of accounts, with their format, are in
  [the README of accounts](src/modules/account/README.md#settings).
- **Website**: `OIDC_ISSUER` and `OIDC_CLIENT_ID`, in `web/src/lib/oidc-env.ts`.
  A sign-in needs four more settings, in [web/README.md](../web/README.md#runtime-configuration).
- **Phone**: the issuer follows the backend environment, and the client is
  `timecalendar-mobile`, in `mobile/src/config/oidc.ts`. For local work only,
  `EXPO_PUBLIC_OIDC_ISSUER` names another local realm, read when the app is
  bundled.

Locally, `worker.config.mjs` sets them. The deployment sets the values of preprod
and production, which are not there yet.

The ID token of the phone and of the website says in `identity_provider` how the
student signed in: `google`, `apple`, or no such claim for a password. The student
can choose Google or Apple on the page for an email address, so only this claim is
sure.

Two clients have a secret. The local values, for the settings that will hold them:

| Client             | Used by                              | Setting                        | Local value                            |
| ------------------ | ------------------------------------ | ------------------------------ | -------------------------------------- |
| `app`              | Website                              | `OIDC_CLIENT_SECRET`           | `timecalendar-local-web-secret`      |
| `account-deletion` | Server, to delete an account         | `KEYCLOAK_ADMIN_CLIENT_SECRET` | `timecalendar-local-deletion-secret` |

### Without it

The API, the website and the phone app never contact the login server at start.
To leave it out, for example offline or on a computer short of memory (it uses
up to 900 MB), run `TIMECALENDAR_LOGIN=off pnpm worker up`.

Only `pnpm worker up` starts the shared one. Never start or stop it with
`docker compose`: every checkout uses it, and a container started from your
checkout breaks when that folder goes away. For a login server to stop and
change as you like, start your own.

### Change it, or have your own

Keycloak reads `keycloak/realm/timecalendar.json` once, when its container is new.
After a merge that changes the file, `--reset-realm` applies it: every checkout
loses the students and sessions made since.

On a branch, use a login server of your own, on other ports and in a project of
its own:

```sh
export TIMECALENDAR_KEYCLOAK_PORT=38293 TIMECALENDAR_MAILBOX_PORT=38294 \
  TIMECALENDAR_STAND_INS_PORT=38295
docker compose -p my-login -f server/docker-compose.worker.yml up --detach keycloak
node server/keycloak/check.mjs
docker compose -p my-login --profile login down --volumes
```

`check.mjs`, `tokens.mjs` and `pnpm worker up` read the same three variables.

## The calendar link of a contact message

When a student reports an import that fails, the app sends the link of the calendar. That link can open their timetable,
so it stays in our database: the feedback tool only receives the name of the site and a "Link reference". Support reads
the link there, for 90 days:

```sql
SELECT "url", "createdAt" FROM "calendar_failure" WHERE "id" = '<link reference>';
```

A message without a reference had no link, or the link could not be saved: ask the person for it.

Some students scan the code that opens their account (Hyperplanning, Moodle, a one-time password) in place of the link.
The server refuses these codes and never keeps them. The message then says "login code, not kept" in place of the site:
tell the person to look for the link of the calendar, and never ask for the code.

## Calendars that stopped

A calendar is refreshed only when a student opens the app, so an old date alone means nothing. Each refresh writes one
row in `calendar_refresh`: the last success, or when the series of failures began and on how many days a refresh failed.
`POST /v1/calendars/sync` then adds an optional `problem` to a calendar:

| `state` | When | What helps |
| --- | --- | --- |
| `link_dead` | It failed for 5 days, on 3 different days, with an answer of the school, and 3 other links of the same host worked in the last 5 days | A new link |
| `school_silent` | It failed for 5 days, on 3 different days, and no other link of the same host worked in the last 5 days | Waiting. A new link too after 30 days (`needsNewLink`) |

Between the two there is no `problem`: only the date of the last refresh is known. The numbers and the reasons are in
`src/modules/calendar/helpers/refresh-problem.ts`. `isEmpty` says that the link still opens without any class, which can
also be the end of the classes.

`calendar_sync_fetch_outcome_total` has the `host` of each site. This finds a site that worked and stopped for 12 hours,
often because the school cancelled its links:

```promql
sum by (host) (increase(calendar_sync_fetch_outcome_total{action="update", host!="other", classification!~"success|cancelled"}[12h]))
  / sum by (host) (increase(calendar_sync_fetch_outcome_total{action="update", host!="other", classification!="cancelled"}[12h])) > 0.8
and sum by (host) (increase(calendar_sync_fetch_outcome_total{action="update", host!="other", classification="success"}[7d] offset 12h))
  / sum by (host) (increase(calendar_sync_fetch_outcome_total{action="update", host!="other", classification!="cancelled"}[7d] offset 12h)) >= 0.6
and sum by (host) (increase(calendar_sync_fetch_outcome_total{action="update", host!="other", classification!="cancelled"}[12h])) >= 30
```

## Phones that refresh in the background

An app that can refresh without the student says so with `refreshesInBackground: true` on its subscription. With
`BACKGROUND_REFRESH_ENABLED=true` the server then starts that phone in two ways:

- the alerts about the timetable also have `content-available`;
- one message a day, spread between 4:00 and 5:00 UTC, shows nothing and has the action `calendar_refresh`. A
  subscription with notifications off gets none. A message that could not leave before 5:00 is dropped: to miss a day
  is accepted, to send it twice is not.

The value of the subscription and the setting are read right before each message leaves.

The phone answers with `background: true` on its refresh request. It gets what is stored: no school is asked,
`lastAccessedAt` does not move, and the student is not counted as active.

The setting is off by default. In a deployment it is `timecalendar.backgroundRefreshEnabled` of the chart, read when the
server starts: change the value, then restart the server pods, without a new image. Once it is off, the messages that
still wait are not sent, and the alerts leave without `content-available`.

`push_notifications_sent_total` and the `calendar_sync_batch_*` measures have a `background` label.

## Why an import failed

`POST /calendars` answers a link that gives no calendar with the same status and fields as always, and with
`importFailure`: a stable `reason`, the `software` of the school and the page that gives the right link. The website and
the phone app choose their explanation from it. The rules are in `src/modules/import-failure/`: `link-mistake.ts` reads
the pasted text before the school is asked, and `school-sites.ts` holds what we know of each school. A text refused there
is never opened, so a rule must refuse no link that works.

The pasted link is opened as it is. When it fails for good, `correct-link.ts` reads the link the student meant (a missing
"https", spaces of a photo, the lost end of a token) and the server opens that one. It is saved only when it returns
classes. No rule guesses a letter of a token: another token can be the timetable of somebody else.
`calendar_link_corrected_total{rule, outcome}` counts them. A slow school is asked up to 3 times in 13 seconds, less than
what installed apps wait for.

Two metrics tell if students recover, without any link or identifier:

```promql
sum by (reason) (increase(calendar_import_recovered_total[7d]))
/ on (reason) sum by (reason) (label_replace(
  increase(calendar_import_total{outcome!="success", after_failure="false"}[7d]), "reason", "$1", "outcome", "(.*)"))
```

## Delete a calendar on request

Nothing the server exposes over HTTP deletes a calendar. Several devices can hold the same one, so removing it in an
app only takes it off that device. A calendar that nobody opens is deleted after 365 days. Before that, support deletes
one with a command, when the person asks for it in writing.

1. The person must hold the calendar. What shows it is the id or the token of the calendar, taken from a message they
   sent. The contact form of the apps adds the ids of all their calendars, so ask which one they mean when there are
   several. Never look an id or a token up in our database or logs for them: that would delete somebody else's calendar
   on a name, a school or an email address.
2. Open a terminal in a running server container, in the server's folder, and start the command:

   ```sh
   npm run calendar:delete
   ```

   On your machine, run `npm run build` first. The command uses the database of `DATABASE_URL`.

3. Paste the whole id or token when the command asks for it, one calendar at a time. Do not put it on the command line,
   where the shell would keep it.
4. The command refuses a calendar that an account still holds. For the others, read the day the calendar was last
   opened: it is the only sign of another device. When it is later than the person's own last use, ask them before you
   go on.
5. Type `delete` to confirm. Any other answer deletes nothing.

The classes, the subject colours, the change log and the notification links of the calendar go with it, and nothing can
bring them back. A device that still holds the calendar no longer receives its changes.

What you paste does not show on the screen, and the command never prints the token, the id, the name or the school
address of the calendar. Do not copy the token into a ticket or a message.

### A calendar of an account

The list of an account's calendars goes with the account, so the request must come first.

1. Get the confirmation from the account's address, as for a deletion ("Who is asking" in the runbook of support). A
   code of the account finds it and proves nothing.
2. Tell the person that every phone or tablet that keeps these calendars will receive no more changes, and that they can
   add the link again.
3. Run `copy-data` for the account and open the file as the runbook says. Note the ids with
   `jq -r '.calendars[].calendarId' copy.json`. Read the names only when the person wants some of the calendars deleted.
   Then delete the file.
4. Tell the person to delete the account now, or do it with `delete`. To keep the account, they remove the calendar in
   the app instead.
5. Run `calendar:delete` once for each id, then delete your note. When it refuses, the copy stays: tell the person that
   somebody still uses it, and nothing more.

When the account is already gone, ask the person to write from the contact form of an app that still has the calendar.
Without one, our copy goes a year after its last use.

Never search by link, name, school, address or date. A whole class adds the same link, and each student has a calendar
of their own.

## When the job of the unused accounts fails

**First, stop two jobs.** Note the values of `UNUSED_ACCOUNTS_CRON` and `UNUSED_LOGINS_CRON`, empty both, and start the server again. With a
wrong login server, the second job erases the logins of real students, and nothing can bring them back. Only an error about full or disabled
mailboxes, and nothing else, needs neither this nor anything below.

Some accounts are unused for 23 months and nobody can be written to: their login is gone, it has no address, or the address is refused for
good. Their last 30 days start without an email. The job starts none and fails when something looks wrong with the login server, because a
wrong one, or an old copy of the right one, does not know these people either. No account is lost while it fails or while it is stopped.

The error says "the 30 days of … accounts that nobody can be written to did not start", then why:

- **"more than 10 in one run"**: the job stopped there, and wrote to nobody after that. The login server does not know these logins or their
  addresses, or the mail server refuses the addresses. [Check the login server](#check-the-login-server) first. If it is right, check the
  mail server: one that is set up wrongly can refuse every address as unknown.
- **"the login of the account used last cannot be read"**, the same for **"created last"**, **"the login server gives no address"**, or **"no
  other account can show that the login server is right"**: [check the login server](#check-the-login-server). An old copy often knows the
  account used last, and not the one created last.
- **"the run stopped early"**: 10 accounts failed in a row, at the login server or at the mail server. The error starts with the reason of
  the last one. Repair that first.

The error can also say "… emails were not sent: The mail server failed", then the error code (such as EENVELOPE), the command
and the numbers of the last reply:

- **"RCPT TO" with a number such as 550 or 553, at each run, while other emails leave**: the mail server refuses one address, and we cannot
  read why. The account gets no date and stays longer than 24 months, until a person acts. The oldest accounts come first, so 10 of them
  stop the job for everybody after them. Do not wait for the tenth. Look up the reply in the documentation of the mail service. When it is
  about the address, add it to `REFUSED_FOR_GOOD`, with a test and a review. When it is about us, repair that.

"… mailboxes are full or disabled" needs nothing from you, but the run counts as failed each time. The job tries them at each run until the
account is unused for 24 months, and then counts them as closed.

When both servers are right and more than 10 accounts are really in this case, for example after a long pause, raise `MAX_UNREACHABLE` in
`src/modules/account/deletion/deletion.constants.ts`, with a review. It is no setting on purpose. When only the login of the account used
or created last is gone, the job works again as soon as somebody else opens the app, or starts an account.

At the end, [start the two jobs again](#start-the-two-jobs-again).

### Dates that started by mistake

When dates start without an email, the job writes a warning in the log: "The last 30 days of … accounts started without an email". Did they
start with a wrong login server, or a wrong mail server? The accounts are deleted 30 days after that warning at the earliest. In this order:

1. Stop two jobs. Note the values of `UNUSED_ACCOUNTS_CRON` and `UNUSED_LOGINS_CRON`, empty both, and start the server again. With a wrong
   login server, the second job erases the logins of real students, and nothing can bring them back.
2. Repair the login server or the mail server, and [check the login server](#check-the-login-server).
3. Forget the dates, in a running server container, in the server's folder. The first command changes nothing and gives a sentence to type
   back. Run it again at the end: it must count 0.

   ```sh
   npm run support -- forget-warnings
   npm run support -- forget-warnings --confirm "THE SENTENCE"
   ```

4. [Start the two jobs again](#start-the-two-jobs-again). The 30 days start again at the next run.

It forgets the date of every unused account: who already had the email receives it a second time. Students notice nothing else: sync goes on.

### Check the login server

Until this is done, `UNUSED_ACCOUNTS_CRON` and `UNUSED_LOGINS_CRON` stay empty.

`KEYCLOAK_ADMIN_URL` and `OIDC_ISSUER` must name the login server that the students use, and its database must not be an older copy. Its
client must be allowed to read the email address of a login. `DATABASE_URL` must name the database of the same students. Then count, in a
running server container, in the server's folder. This erases nothing:

```sh
npm run support -- unused-logins
```

"Logins" minus "Logins without an account" is about how many logins belong to an account. When this is lower than "Accounts", accounts miss
their login: a few can be true, many mean a wrong server or an old copy. "Logins" alone says nothing. For one account,
`npm run support -- look-up` says whether its login is there.

### Start the two jobs again

1. Was the login server or the mail server wrong? An earlier run may have started dates with it, and the first job deletes those accounts when
   their 30 days are over. Forget the dates first: step 3 of [Dates that started by mistake](#dates-that-started-by-mistake).
2. Run `npm run support -- unused-logins` once more, in a running server container, in the server's folder. "Which the job would erase now"
   is the number of logins that the second job erases, 100 at each run. When you cannot explain it, `UNUSED_LOGINS_CRON` stays empty.
3. Give the two settings the values you noted, and start the server again. One that was empty before stays empty: after a restore of the
   database, `UNUSED_LOGINS_CRON` waits for step 7 [below](#after-restoring-the-database).

## After restoring the database

A restored copy brings back the accounts that were deleted after it was made, and it is older than the phones. Repair both **before** the
server opens, in this order. Remove `UNUSED_LOGINS_CRON` first: step 7 says why. A job that already waits in Redis then does nothing
either.

Each deletion left a small record in the deletions bucket, for 40 days. It is not the bucket of the backups, and it has its own key.

A student can delete their account until the last server stops. Its record may then be missing, and its login still there. When the server is
stopped and the old database still answers, `DATABASE_URL` is still the old one. First count the records, as in steps 2 and 3 below: the old
database must miss 0 deletions, else this is not its bucket. Then finish what waits, and note what the copy will have forgotten:

```sh
npm run support -- finish-deletions --confirm finish
npm run support -- safeguards
```

The first one writes the records, then erases the logins, and must end with 0 and 0. A login left behind could start an account again, and
nothing in the copy would name it. When only the login server is down, the records are written all the same, and it lists the accounts whose
login is left. The second one shows the blocked accounts, the switches and the lowest versions allowed. Run it again on the copy before the
server opens, and put back what differs.

When the old database is lost, so are the deletions that had no record yet: write that down.

1. Keep the server stopped, and open a terminal in its image, with the settings of the server (`DATABASE_URL`,
   `ACCOUNT_DELETION_HASH_KEY`, `DELETION_RECORD_S3_URL`, `OIDC_ISSUER` and the three `KEYCLOAK_ADMIN_…`).
2. Count. This changes nothing:

   ```sh
   npm run accounts:replay-deletions
   ```

3. Read what it says before you change anything:
   - `Database`, `Last refresh of a calendar in it` and `Last sync change accepted in it`: is this the copy you chose? The last refresh is a few
     minutes before the copy was made. Compare it with the date of the copy: the copy of another day can pass every check below, and what
     students wrote in between is then lost.
   - `Deletion records`: 0 can mean the wrong bucket, and not only that nobody deleted their account.
   - `Deletions that the database misses`: each deletion once. It must be the number of deletions since the copy was made. Stop when it is
     not, higher or lower, until you know why.
   - `Accounts to be deleted again`, and `Found by their person only` among them: these have another id than their record, so an older account
     of the same student. They are not more deletions.
   - `Records without a person`: such a record was written long after its deletion, and cannot find an older account of the same student. That
     account would stay open, so explain each one before you go on.

   A record made with another `ACCOUNT_DELETION_HASH_KEY` cannot find an older account either, and no count shows it. Use the key that the
   server had when the records were written.
4. Delete them:

   ```sh
   npm run accounts:replay-deletions -- --apply
   ```

5. Run the first command again. It must count 0 deletions that the database misses and 0 accounts.
6. Give every account a new epoch, so that each device notices the restore and sends what the copy misses. The first command changes
   nothing and gives a sentence to type back:

   ```sh
   npm run support -- new-epoch
   npm run support -- new-epoch --confirm "THE SENTENCE"
   ```

   It first forgets the emails sent about unused accounts, which a student may have answered since the copy was made. The epochs are then
   one SQL statement: all accounts or none, about 3 seconds for 100,000 accounts. After a stop, type the same sentence again.

7. Count the logins without an account:

   ```sh
   npm run support -- unused-logins
   ```

   An account started after the copy was made is missing in it, but its login is still there. The job of unused logins would erase it before
   the student comes back, 30 days after the login was created. So read "Logins without an account", which counts the recent ones too, and
   not the line below it, which counts only those the job would erase now. The command fails when the login server lists nobody or the
   database has no account: a 0 proves nothing then.

   Leave `UNUSED_LOGINS_CRON` out when the server opens, and count again each month. Put it back when "Logins without an account" is 0, or
   at least 90 days after the restore, when the line below it did not fall in the last 30 days. The summer does not count.

8. Start the server.

A student who says that a calendar disappeared can add it again. Support can also bring back the one that was removed, for 30 days, with
`deleted-items` and `bring-back`. The name of a copy that had gone into it is not kept.

The replay can be run again at any time. An account that the same person started after a deletion is kept. A record that cannot be read stops
it before any change. When the server starts, its job erases the logins that a restored login server would have brought back.

A login whose account is not in the copy can stay after the replay. The job of unused logins erases it once it is back.

The commands print counts. `finish-deletions` and `safeguards` also print ids of accounts, and no command prints a login.

## The sync on the real server

The simulator of `client-core/` plays its scripts on this server too, with Postgres and signed tokens. Redis has no
part in it: the queue and the rate limits are replaced. The scripts use the local stack like the other tests, in a
test database that they make beside the one of `DATABASE_URL`.

```sh
SIMULATE="--minutes 2" pnpm simulate                  # random scripts, about one in a second
SIMULATE="--cases" pnpm simulate                      # those written by hand
SIMULATE="--case 'contract 5'" pnpm simulate          # one of them, step by step
pnpm simulate:bugs                                    # bugs planted in the server: each one must be found
```

`nightly-sync-simulation.yml` runs it every night. The planted bugs, the scripts written by hand and the first 500 seeds
must be green. An hour of new seeds searches for alarms, and reports each one in an issue without failing the run.

The load of the sync, on three built servers and a database that the command makes and removes:

```sh
pnpm perf:sync-load --seconds 300 --accounts 2200     # about eight minutes: a shorter one has too few imports
pnpm perf:sync-load --output report.json              # 18,000 accounts and ten minutes, on a calm computer
```

It fails when a limit of `design.md` is not met, and the report lists them all. Never run it against a shared server.

- **Before it measures,** it makes Postgres write everything to the disk and waits until the disk is calm. It stops
  after three minutes when something else keeps writing.
- **The return over 5 seconds** is played five times. The limits count for all its requests together and for each
  return alone, and `each` shows the five.
- **`--memory 768`** holds each server to 768 MiB without swap, as in production. It needs Linux with systemd, and says
  so when it cannot. A server that stops is a limit that is not met.
- **The machine:** the report gives the kind of processor, how long the processors waited for the disk, their idle
  time, how long they worked for the servers, the limit of its heap, its memory before the first return
  and the most that it held. Where the system does not say it, the report says "not known". Linux does.
- **`--return-without-imports`** tells what the imports cost the devices that come back. That run always fails: nobody
  measured these imports, so their limits are not met.

## Metrics

The server sends its metrics every minute to the shared collector, when `OTEL_ENABLED` is on. Make a metric with
`src/config/observability/meter.ts`, never with OpenTelemetry directly.

| Question | Metric | Labels |
| --- | --- | --- |
| Do the requests work, and how fast? | `traces_spanmetrics_calls_total`, `traces_spanmetrics_duration_milliseconds` | `http_route`, `http_status_code` |
| Which school does not answer? | `calendar_sync_fetch_outcome_total` | `host`, `classification`, `disposition`, `action` |
| Are the calendars saved? | `calendar_sync_total` | `school`, `domain`, `status`, `error_type`, `action` |
| Do the jobs run? | `queue_jobs_completed_total`, `queue_jobs_failed_total`, `queue_job_duration_seconds` | `queue`, `job` |
| Does work wait? | `queue_jobs` | `queue`, `state` |
| Do alerts wait too long? | `notification_outbox_oldest_age_seconds` | `frequency` |
| Do the push messages leave? | `push_notifications_sent_total` | `result`, `type`, `background` |

Rules for a label:

- Its values come from a list in the code. Never an id, a token, an address, a message or the raw path of a request.
- `host` is the one exception. A student can paste any address, also the one of a server at home. So a host that is not in
  `KNOWN_ADE_HOSTS` has its own name only after 3 different links of it worked, and one process keeps 300 at most. The
  others are `other`.
- A counter has 1,500 label sets at most in one process. The new ones are then counted together, under
  `otel_metric_overflow="true"`. For the other kinds, OpenTelemetry does the same at 2,000.

How to read them:

- The collector adds the counters of all pods. It forgets a series after 5 minutes of silence and starts again at 0, so
  our counters are sent every minute, also when nothing happened. A histogram is not: do not count events with one.
- The pods share one series for a value that goes up and down (`queue_jobs`, connections, memory): the last pod wins.
  Read it with `max_over_time(...[5m])`.
- A job counts once, in the pod that ran it. A job that fails and is tried again counts once too, at its last try.

## Installed versions

An installed app cannot be corrected. `src/installed-versions/` holds, for each
version, the requests that the app's own code sent and the answers it got. The
test `installed-versions.test.ts` sends the requests again to the server of each
commit, and reads the answers like the app does. A field that the app needs fails
when it is gone, null or of another type, and the failure names it. A new field
is fine. An app keeps notes, hidden classes and exam marks under the id, the title
and the start of a class: the test also fails when a class of the recording is not
in the answer any more under the same three values.

| Version         | App                  | Its code       |
| --------------- | -------------------- | -------------- |
| `flutter-3.1.0` | The old app          | `app/`         |
| `phone-4.0.0`   | The current phone app, not released yet | `mobile/` |

Each folder has:

- `recordings/`: one file for each request, with its headers and body. The lists
  of an answer are cut to 3 items. What the network of a real phone adds
  (`accept-encoding`, `accept-language`, and `user-agent` for the phone app) is
  not there.
- `reads.ts`: the routes, and the fields that the app reads in each answer.

The data is invented and lives in `world.ts`. Never record production or preprod.

### The test fails

Keep the old form of the answer, next to the new one if there is one. Remove a
version from the test only when nobody uses it any more, which the owner decides.

A wanted change of the API that no installed app can see may still fail the
comparison of the documents: see [the released API](../openapi/released/README.md).

### Add the recordings of a new version

Do it before each release of the phone app, on the commit you release. The
recorder refuses a version that already has recordings, because they are the proof
of what a released app got. When that version is not released yet, record it again
with `RECORD_AGAIN=1`.

1. Start the recorder, with the test database (`docker compose up -d postgres redis`,
   then as for the other tests of the server). The name is `phone-` and the
   version in `mobile/app.config.ts`:

   ```sh
   cd server
   INSTALLED_VERSION=phone-4.1.0 npm run record:installed-version
   ```

2. When it says `Ready to record`, let the code of the app send its requests, in
   another terminal:

   ```sh
   cd mobile
   pnpm run record:installed-version
   ```

   This is `mobile/tools/record-installed-version/record.ts`. **When the app uses
   a new route, or sends a request in a new way, add it there first.** To find the
   routes, look for the functions of `src/api/generated` that the app imports.
   The app ends the recorder when it is done.

3. Copy `reads.ts` of the version before to the new folder. Change its name, and
   its fields when the app reads others: follow the answer in the code of the app.
   `identity` is a field under which the app keeps something of its own, and
   `refuses` is what the app does with a body before it reads a field. `maybe` is
   a field that may be null or absent. `neverFilled` is one that the
   invented data never fills. Prefer to fill it in `world.ts`.
4. Add the version to the list in `installed-versions.test.ts`, and run it:

   ```sh
   npx jest --runInBand src/installed-versions/installed-versions.test.ts
   ```

   It fails when a route has no recording, or when no recording shows a field.
5. Read the new files before you commit them: no real name, address, key or token.

The Flutter app gets no new version. To record it again, start the recorder with
`INSTALLED_VERSION=flutter-3.1.0` and `RECORD_AGAIN=1`, then, from the root of the repository:

```sh
docker run --rm --network host --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/repo \
  -w /repo/server/src/installed-versions/flutter-3.1.0/driver \
  dart:3.11 sh -c 'dart pub get && dart run bin/record.dart'
```

What we read from the files of schools has its own test and its own rules:
[school files](src/modules/fetch/school-files/README.md).
