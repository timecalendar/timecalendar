# Accounts and sync

The routes a signed-in student uses. An account can be read, started and deleted, and its other sessions ended. `POST /v1/sync` and
`POST /v1/account/calendar-matches` are written too. The design is in
[`docs/projects/cloud-sync`](../../../../docs/projects/cloud-sync/design.md).

| Folder                            | Holds                                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `account/controllers`             | Read and start an account                                                                                          |
| `account/identity`                | Who sent the request                                                                                               |
| `account/access`                  | The switch, the minimum version, and the account a request names                                                   |
| `account/deletion`                | Delete an account, end the other sessions, say whether an account was deleted                                      |
| `account/deletion/outside`        | The login server, Apple, the storage of the records, the mail server                                               |
| `account/deletion/jobs`           | What finishes the deletions, and the two cleanings                                                                 |
| `account/errors`                  | The one shape of an error, and every code                                                                          |
| `sync/controllers`, `sync/models` | `POST /v1/sync` and its messages                                                                                   |
| `body`                            | The reader of the bodies: 1 MB for sync, 100 kB for the account, and errors in our shape. No cache keeps an answer |
| `sync/engine`                     | One sync, from the request to the answer. `SyncService.sync` is the entry                                          |
| `sync/kinds`                      | One model and one set of rules for each kind of data                                                               |
| `sync/report`                     | The metrics and the log line of a request                                                                          |
| `sync/cleanup`                    | The daily job, off while `SYNC_CLEANUP_CRON` is absent                                                             |
| `sync/calendars`                  | The link between an account and the calendars of the server                                                        |
| `client-configuration`            | What an app may offer: `AccountSwitches`, and `RepeatSwitches` for the events that repeat                          |
| `support`                         | The commands of support: see [Support](#support)                                                                   |

## Writing a route

1. Put `@RequiresSync()` on its controller. The route then answers `SYNC_PAUSED` when sync is off, and
   `UPDATE_REQUIRED` to a phone that is too old. A route that signs out or deletes has neither: leaving always works.
   `GET /v1/account` has neither as well, because the website reads there which account it deletes.
2. When the body names an `account`, put `@NamedAccountRoute(LIMIT)` in place of `@SignedInRoute()`, and take the account with
   `@NamedAccount() account: Account`. It checks the token, then counts the request for this person, then looks for the account,
   so a refused request counts too and one above the limit reads no account. The guard finds it by the token, never by the id of
   the request. When it is not the open account named, the answer is about the one named, before the route runs:
   `ACCOUNT_DELETED` only if it was the account of this login and was deleted, `OTHER_ACCOUNT` if it exists otherwise, open or
   deleted, and `ACCOUNT_NOT_STARTED` if it exists nowhere, also when this login is closed. A browser erases its data on
   `ACCOUNT_DELETED`, so never answer it for another account. The guard read the account outside your transaction: lock the row
   and read it again before you write.
3. Otherwise keep `@SignedInRoute()`, with `@RateLimit(LIMIT)` on the line above it, and take the person with
   `@SignedInPerson() person: AccountIdentity`.
4. Add the route to `WRITTEN` in `account/account-routes.test.ts`. The file then calls it with the token of another person.
5. Throw errors with `AccountException` only. `@ApiAccountErrors()` lists them in the OpenAPI document.
6. An object that can be null in a message uses `nullableRef()`. `nullable` beside a reference refuses null in OpenAPI 3.0.

A module with a signed-in route imports `AccountIdentityModule`.

## Adding a kind of data

Write its `KindRules` in `sync/kinds` and add them to `SYNC_RULES`. A kind that is not there is refused as `unknown_kind`, and the
device keeps the change. What the kind does beside its fields goes in `open`, never in `sync/engine`.

A text of a student never leaves the database except in the answer. An error of Postgres often repeats a whole row, so an error of
a sync goes through `withoutContent`. `sync/report/sync-telemetry.test.ts` proves it.

## Calendars

An item of the kind `calendar` is a subscription: the name, the visibility and the colour this student gave. The calendar itself is a
row of `calendar` that other people may have too. `account_calendar` links the two, and nothing in `sync` changes or deletes that row.

- **A link is only made by a token.** The change that creates the item carries it as `link`. A wrong token and a calendar that was
  deleted both answer `calendar_not_found`. The token is stored nowhere, and a school address is read only to compute its key.
- **The same calendar** is the same cleaned address, school and import settings: `addressKeyOf`. The key holds the id of the account, so
  accounts cannot be compared. The unique index `UQ_account_calendar_live_address` is the last guard; the lock of the account comes first.
- **A live link keeps its calendar.** The job for unused calendars leaves every calendar with a live row in `account_calendar`. When an item
  is removed, its link gets a `deletedAt`, and the daily cleanup of the sync deletes the row 30 days later with the texts of the item. An
  ended link keeps nothing: when nobody used the calendar for a year, the job deletes it and the row. If support then brings the item back,
  it is shown with `calendar: null`, and the student adds the calendar again.
- **Locks.** A new link takes `FOR KEY SHARE` on the calendar before it reads it. Code that deletes a calendar locks the row, then looks for
  a link in a second query: under `READ COMMITTED`, one query does not see a link committed while it ran.
- When support deletes a calendar, its links go with it. The item stays, and is shown with `calendar: null`. A row of
  `calendar` with a `deletedAt` counts as gone too, by the rule of `not_found` in `POST /v1/calendars/sync`.
- **Added again.** An edit of an item may carry `link`. It is used only when the token finds a calendar, and the one of the item is gone, or
  stopped (`isLongSeries`: its link failed for days) while the new one did not. The item then gets a new version, or is merged into the one
  that has the same calendar. In every other case the token is ignored, and never a reason to refuse the edit.

## Starting and deleting

Both take `lockLogin()` of `account/login-lock.ts` first in their transaction, before any row. They wait for each other by login, also
when no account exists yet. After the lock, read `account` and `closed_account` again: `closed_account` wins.
`POST /v1/account` names a person, not an account: a closed login hears `ACCOUNT_DELETED` there.

`DELETE /v1/account` works in this order. Everything that can refuse comes first, so one of our codes always means that nothing was
deleted. Only `ACCOUNT_DELETED` says that it already was.

1. The token, the account, and the second sign-in with Apple (`appleConfirmation`): the same person, or `OTHER_PERSON`.
2. The access given at Apple, for 5 seconds. A failure changes only the answer: `apple: "failed"`.
3. One transaction removes the row of `account`, everything in it by its foreign keys, and writes `closed_account`.
4. The deletion record goes to the deletions bucket, for 5 seconds. The answer then leaves, whatever happened.
5. The job `account_deletion` writes the records that are missing and erases the logins, until nothing is left. It also forgets the
   person a day after the login was erased, and the row after 400 days.

`account_deletion_pending_age_seconds` is the age of the oldest deletion with something left. A part without its settings waits, and
shows there. The person is forgotten a day after their login is gone even so, and their record is then written without the hash.

`AccountDeletionModule` exports `AccountDeletionService`:

- `finish(id)` tries again what is left of one deletion, and says what is done. It is safe to repeat.
- `deleteNow({ id, issuer, subject })` deletes without a request of the student, and without Apple, whose token only they can give.

### Unused accounts and logins

Two jobs, off without their cron. Both work at any rhythm, and what is due waits for the next run. A daily one is right for both: a
monthly one can be two months late. Each counts first, writes the count in the log, and treats a limited number.

- `unused_accounts` writes one email after 23 months without use. It deletes after 24 months **and** 30 days after the email left. An
  email that fails starts nothing. It reads `account.lastUsedAt`: a route that uses an account must move it. While `account-sync` is off
  nobody can show that they still come: the job deletes nobody, and forgets the 30 days that started, so they start again with a new email.
- **When nobody can be written to**, the same 30 days start without an email. This is clear in three cases only: Keycloak itself says that it
  does not know the login, the login has no address, or the mail server refuses the recipient for good. Any other failure is one of ours.
  These accounts get their date at the end of the run, all or none, with a warning in the log. None, and the run fails, when there are more
  than 10 (the run stops there), when the run stopped after 10 failures in a row, or when the login of the account used last or of the one
  created last cannot be read. These accounts and the kept logins are left out of the two. When a login has no address, one of the two must
  have one. A wrong or restored login server looks like this.
  [What to do then](../../../README.md#when-the-job-of-the-unused-accounts-fails). None either when sync was paused during the run.
- **A mailbox that the mail server reports as full or disabled** is about that person alone, and can end. It starts nothing: the run reports
  it and tries again at the next one. It does not count in the 10 failures in a row. When the account is unused for 24 months and the
  mailbox is still full or disabled, it counts as closed, and the 30 days start.
- `unused_logins` erases the logins older than 30 days that never started an account. It looks again under `lockLogin()` before each
  one. It stops at any error, when the login server lists nobody, and when the database has no account at all. It leaves a row of
  `closed_account` with a random id for a day, so that a recent token cannot start an account whose login is gone.

While its cron is empty, a job that erases does nothing, even one that already waited in Redis: `runWhileScheduled()`. It is the same for
the cleanup of the sync and for the retention of the data.

Never set `UNUSED_LOGINS_CRON` on a server whose database is not the only one of its login server.

## Support

`npm run support -- COMMAND` in the server's folder, in its image and with its settings. On your machine, run `npm run build` first.
`--help` lists the commands and their options.

| Command            | What it does                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `look-up`          | The state of an account, from the address, the support code or the id: counts, dates, never a text         |
| `block`            | Pauses the sync of one account. Reading the account, signing out and deleting still work                   |
| `unblock`          | Ends that pause                                                                                            |
| `delete`           | Deletes an account for a person who cannot do it in the app. Without Apple, whose token only they can give |
| `finish-deletion`  | Tries again what is left of a deletion                                                                     |
| `finish-deletions` | During a restore: counts the deletions without their record or whose login is left, and finishes them      |
| `safeguards`       | For a restore: the blocked accounts, the switches and the lowest versions. Changes nothing                 |
| `deleted-items`    | What was deleted in the last 30 days: a reference, the kind, the date, and the place in a series           |
| `bring-back`       | Brings items back, named by their references. Every device receives them as a normal change                |
| `copy-data`        | Writes everything we hold about an account in a new JSON file, for the person                              |
| `new-epoch`        | After a restore: a new epoch for every account. See [the restore](../../../README.md)                      |
| `forget-warnings`  | Forgets when the last 30 days of unused accounts started, so that they start again. Stop both jobs first   |
| `unused-logins`    | Counts the logins without an account, and those the job `unused_logins` would erase now. Erases none       |

- **A command that changes something** first says what it would do and changes nothing. It does it with `--confirm` and the id of the
  account. `new-epoch` gives a sentence to type back, good for a day: the same sentence again never does an account twice, even
  after a later one. A reference of `deleted-items` names one deletion: it is worth nothing once the item is back, or deleted again.
- **An address goes on standard input only**, never in the arguments, which every process of the machine can read:
  `npm run support -- look-up`, then type it. It is compared in memory, so it is not in the access log of the login server either.
- **No command prints a text of a student, nor an address**, errors included. Only the messages of our own errors are shown.
  `support/support-output.test.ts` runs every command with marked texts, and fails when a command has no case there.
- **The support code** is the first eight characters of the id. No screen shows it: the address finds the account. Two
  accounts can share a code. `look-up` then shows each of them and asks
  for the address.
- **`copy-data`** is the one command whose file holds what the student wrote. It never replaces a file, only the owner of the file may read
  it, and it prints the path and counts. It writes nothing when the login server does not answer: the copy would not be complete.
  `COPIED_TABLES` names each table and column of an account, with the reason for each one left out. A new column fails its test.

**An event that repeats** is one event for support, in several items: the series, its later parts, its changed dates and the marks of its
removed dates. `look-up` counts the series, and the changed and removed dates that the account keeps, also those after the end of a
series. `deleted-items` says the place of each item: "repeats from 2026-11-24", or "the date 2026-11-03", with a short name that is the
same for the whole series. The day is the one that the student saw: the first day of a series or of its later part, and the day where a
changed date was last. `bring-back` of a series lists the other deleted items of that series with their days, and the operator names those
that the person wants, each with its `--item`. The marks are never deleted, so a removed date stays removed. Everything keeps its id. A
changed date whose series is gone comes back as an event of its own.

**What cannot come back:** an item deleted more than 30 days ago, a text that was replaced or emptied, a calendar that was merged into
another, a task whose event the server never had, a deleted account. An event comes with the tasks that were deleted in the same request,
right after it. Other tasks are named one by one. A calendar that was added again since is refused. One that the server no longer has
comes back with `calendar: null`, and the student adds it again.

## Tokens

`KeycloakTokenVerifier` accepts an access token of `OIDC_ISSUER` that is for `OIDC_AUDIENCE` and was given to one of `OIDC_CLIENTS`. It
refuses an ID token, the token of a service and the token of another client. When one of the three settings is absent, nobody is
accepted.

When the login server does not answer, a signed-in route answers `503` without a `code`, so a device keeps its session and tries later.
The keys are kept for 10 minutes. The routes without an account never ask it anything.

A test uses `TestAccountTokens` of `test-utils/account`, which signs tokens with a key of its own and makes the test application accept
them, and `setAccountSwitches()` of the same folder, because every switch is off in a test.

## Switches

| Row of `feature_flag`   | Off means                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| `account-sync`          | Every route of accounts and sync pauses, except reading the account, signing out and deleting |
| `account-creation`      | Existing accounts work, and nobody can start one                                              |
| `account-sign-in-phone` | A phone that is signed out does not show the account                                          |
| `account-sign-in-web`   | The same on the website                                                                       |

The two switches of events that repeat (`repeat-phone`, `repeat-web`) are not about an account: see [the flags](../feature-flag/README.md).

Without a row, `ACCOUNT_SWITCHES_DEFAULT` decides. `client_version_limit` holds the lowest version of the phone app that may sync (`sync`)
and offer sign-in (`signIn`), like `4.1.0`. When a row is not a version, sync pauses and sign-in is hidden on the phones, and the log
says which one.

The routes obey a change within 5 seconds. An app reads it with `GET /v1/client-configuration`, which it may keep for 60 seconds. With
Flipt, the switches come from there: see [the flags](../feature-flag/README.md).

## Settings

All are in `config/constants.ts`. Empty means absent, and what depends on it stays off. The server says once at start which part of a
deletion is off, and never a value. A part that cannot be read is off too.

| Setting                                 | Secret | Format                                                                           | Without it                                                                             |
| --------------------------------------- | ------ | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `ACCOUNT_SWITCHES_DEFAULT`              |        | `true`                                                                           | A switch without a row in `feature_flag` is off                                        |
| `OIDC_ISSUER`                           |        | `https://HOST/realms/REALM`, without a slash at the end                          | Nobody is accepted, and no login is erased                                             |
| `OIDC_AUDIENCE`                         |        | One word                                                                         | Nobody is accepted                                                                     |
| `OIDC_CLIENTS`                          |        | Client ids, separated by commas                                                  | Nobody is accepted                                                                     |
| `KEYCLOAK_ADMIN_URL`                    |        | `https://HOST`, without a realm                                                  | Logins stay, `sign-out-others` answers `NOT_OFFERED`, both cleanings and Apple are off |
| `KEYCLOAK_ADMIN_CLIENT_ID`              |        | A client id                                                                      | The same                                                                               |
| `KEYCLOAK_ADMIN_CLIENT_SECRET`          | yes    | Text                                                                             | The same                                                                               |
| `APPLE_SIGN_IN_CLIENT_ID`               |        | The Services ID, like `app.example.signin`                                       | Apple is not told: `apple: "failed"`                                                   |
| `APPLE_SIGN_IN_KEY`                     | yes    | `TEAM_ID:KEY_ID:KEY`, `KEY` being the base64 lines of the .p8 file joined in one | The same                                                                               |
| `ACCOUNT_DELETION_HASH_KEY`             | yes    | Any long random text. Never change it: older records would name nobody           | No record is written, and the metric grows                                             |
| `DELETION_RECORD_S3_URL`                | yes    | `https://KEY_ID:SECRET@HOST/BUCKET/PREFIX?region=REGION`                         | The same                                                                               |
| `ACCOUNT_KEPT_LOGINS`                   |        | Ids at the login server (UUID), separated by commas. Never an address            | Nobody is left out. One wrong id stops both cleanings                                  |
| `ACCOUNT_SMTP_URL`                      | yes    | `smtps://USER:PASSWORD@HOST:465` or `smtp://USER:PASSWORD@HOST:587`              | No email, so no unused account is deleted                                              |
| `ACCOUNT_SMTP_FROM`                     |        | `NAME <ADDRESS>`, a sender registered with Apple                                 | The same                                                                               |
| `ACCOUNT_DELETION_CRON`                 |        | A cron line, like `*/5 * * * *`                                                  | No deletion finishes by itself                                                         |
| `UNUSED_ACCOUNTS_CRON`                  |        | A cron line, like `0 9 * * *`                                                    | No email, and no unused account is deleted                                             |
| `UNUSED_LOGINS_CRON`                    |        | A cron line, like `0 4 * * *`                                                    | No unused login is erased                                                              |
| `SYNC_CLEANUP_CRON`                     |        | A cron line, like `20 3 * * *`                                                   | The daily cleanup of the sync does not run                                             |
| `RETENTION_DELETED_ITEM_TEXTS_DAYS`     |        | A whole number of days                                                           | 30: the texts of a deleted item are erased after that                                  |
| `RETENTION_ACCEPTED_CHANGES_DAYS`       |        | A whole number of days                                                           | 180: an accepted change is forgotten after that                                        |
| `RETENTION_UNUSED_ACCOUNT_MONTHS`       |        | A whole number of months                                                         | 24: an unused account is deleted after that                                            |
| `RETENTION_UNUSED_ACCOUNT_WARNING_DAYS` |        | A whole number of days                                                           | 30: the email leaves that long before                                                  |
| `RETENTION_CLOSED_ACCOUNT_DAYS`         |        | A whole number of days                                                           | 400: the id of a deleted account is forgotten after that                               |
| `RETENTION_CLOSED_ACCOUNT_LOGIN_DAYS`   |        | A whole number of days                                                           | 1: the login of a deleted account is forgotten after that                              |
| `RETENTION_UNUSED_LOGINS_DAYS`          |        | A whole number of days                                                           | 30: a login that never started an account is erased after that                         |

In the two addresses with a secret, write a special character of a part as in any address: `/` is `%2F`, `@` is `%40`. `PREFIX` can be
empty, and `region` is `auto` when it is not given. The records are `PREFIX/deletions/ACCOUNT_ID.json`. The storage must erase
them after 40 days by itself: the server never does.

`DELETION_RECORD_S3_URL` names the **deletions** bucket of the environment and the key of that bucket, never the bucket or the key of
the backups. The key writes for the server, and lists and reads for the replay after a restore.

The periods are promises of the privacy policy: leave them absent. Without its cron, nothing keeps a period. Set
`SYNC_CLEANUP_CRON` before sync is switched on.

The names of the metrics are in `config/observability/account-metrics.ts`.

## Tables

| Table                  | Holds                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| `account`              | The person (issuer and subject), the counter, the sizes, the dates                                      |
| `closed_account`       | A deleted account, or for a day an erased login. No foreign key: the row of `account` is really deleted |
| `sync_record`          | The items of an account, and the markers of deleted ids                                                 |
| `account_calendar`     | The link between a `calendar` item and the calendar of the server                                       |
| `sync_accepted`        | The changes already applied, with their result                                                          |
| `client_version_limit` | The lowest app versions, one row for `sync`, one for `signIn` and one for `repeat`                      |

**A new table that belongs to an account needs a foreign key to `account` with `ON DELETE CASCADE`.** `account/account-tables.test.ts`
reads the schema after every migration, and fails without it. A column that names an account and must outlive it goes in the list of
that test, with the reason.

The id in `/v1/closed-accounts/{id}` never reaches a trace: `config/observability/clean-paths.ts`. Another route with such an id goes
there too.

`bigint` columns come back as numbers from an entity, and as text from a raw query.
