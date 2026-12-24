# Accounts and sync

The routes a signed-in student uses. `/v1/account` can be read and started, `/v1/sync` and `/v1/account/calendar-matches` are written. The others exist, and each
one answers `503 NOT_OFFERED` until the ticket that writes it. The design is in
[`docs/projects/cloud-sync`](../../../../docs/projects/cloud-sync/design.md).

| Folder                            | Holds                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------- |
| `account/controllers`             | Read and start an account                                                     |
| `account/identity`                | Who sent the request                                                          |
| `account/access`                  | The switch, the minimum version, and the account a request names              |
| `account/deletion`                | Delete an account, end the other sessions, say whether an account was deleted |
| `account/errors`                  | The one shape of an error, and every code                                     |
| `sync/controllers`, `sync/models` | `POST /v1/sync` and its messages                                              |
| `sync/body`                       | The reader of the body of `/v1/sync`: 1 MB, and errors in our shape           |
| `sync/engine`                     | One sync, from the request to the answer. `SyncService.sync` is the entry     |
| `sync/kinds`                      | One model and one set of rules for each kind of data                          |
| `sync/report`                     | The metrics and the log line of a request                                     |
| `sync/cleanup`                    | The daily job, off while `SYNC_CLEANUP_CRON` is absent                        |
| `sync/calendars`                  | The link between an account and the calendars of the server                   |
| `client-configuration`            | What an app may offer: `AccountSwitches`                                      |

## Writing a route

1. Replace `@NotOffered()` on its controller by `@RequiresSync()`. The route then answers `SYNC_PAUSED` when sync is off, and
   `UPDATE_REQUIRED` to a phone that is too old. A route that signs out or deletes has neither: leaving always works.
   `GET /v1/account` has neither as well, because the website reads there which account it deletes.
2. When the body names an `account`, put `@NamedAccountRoute()` in place of `@SignedInRoute()`, and take the account with
   `@NamedAccount() account: Account`. The guard finds it by the token, never by the id of the request, and answers
   `ACCOUNT_DELETED`, `ACCOUNT_NOT_STARTED` or `OTHER_ACCOUNT` before the route runs. It read the account outside your transaction:
   lock the row and read it again before you write.
3. Otherwise keep `@SignedInRoute()`, and take the person with `@SignedInPerson() person: AccountIdentity`.
4. Move the route to `WRITTEN` in `account/account-routes.test.ts`. The file then calls it with the token of another person.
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
- **Added again.** An edit of such an item may carry `link`. It is used only when the calendar is gone and the token finds one. The item then
  gets a new version, or is merged into the one that has the same calendar. In every other case the token is ignored, and never a reason to
  refuse the edit.

## Starting and deleting

Both take `lockLogin()` of `account/login-lock.ts` first in their transaction, before any row. They wait for each other by login, also
when no account exists yet. After the lock, read `account` and `closed_account` again: `closed_account` wins.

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

Without a row, `ACCOUNT_SWITCHES_DEFAULT` decides. `client_version_limit` holds the lowest version of the phone app that may sync (`sync`)
and offer sign-in (`signIn`), like `4.1.0`. When a row is not a version, sync pauses and sign-in is hidden on the phones, and the log
says which one.

The routes obey a change within 5 seconds. An app reads it with `GET /v1/client-configuration`, which it may keep for 60 seconds. With
Flipt, the switches come from there: see [the flags](../feature-flag/README.md).

## Settings

All are in `config/constants.ts`. Empty means absent, and what depends on it stays off.

| Setting                                                                                    | Secret | For                                                                  |
| ------------------------------------------------------------------------------------------ | ------ | -------------------------------------------------------------------- |
| `ACCOUNT_SWITCHES_DEFAULT`                                                                 |        | The switches without a row in `feature_flag`. `true` or absent       |
| `OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_CLIENTS`                                             |        | The check of a token                                                 |
| `KEYCLOAK_ADMIN_URL`, `KEYCLOAK_ADMIN_CLIENT_ID`                                           |        | Erasing a login, ending sessions. The realm is the one of the issuer |
| `KEYCLOAK_ADMIN_CLIENT_SECRET`                                                             | yes    | The same                                                             |
| `APPLE_SIGN_IN_CLIENT_ID`                                                                  |        | Withdrawing the access given at Apple                                |
| `APPLE_SIGN_IN_KEY`                                                                        | yes    | The same                                                             |
| `ACCOUNT_DELETION_HASH_KEY`, `DELETION_RECORD_S3_URL`                                      | yes    | The record of a deletion                                             |
| `ACCOUNT_KEPT_LOGINS`                                                                      |        | The logins no job erases                                             |
| `ACCOUNT_SMTP_URL`                                                                         | yes    | The mail about an unused account                                     |
| `ACCOUNT_SMTP_FROM`                                                                        |        | The same                                                             |
| `ACCOUNT_DELETION_CRON`, `UNUSED_ACCOUNTS_CRON`, `UNUSED_LOGINS_CRON`                      |        | When each job runs                                                   |
| `SYNC_CLEANUP_CRON`                                                                        |        | The daily cleanup of the sync, like `20 3 * * *`. Off when absent    |
| `RETENTION_DELETED_ITEM_TEXTS_DAYS`                                                        |        | Days before it erases the texts of a deleted item. 30 when absent    |
| `RETENTION_ACCEPTED_CHANGES_DAYS`                                                          |        | Days before it forgets an accepted change. 180 when absent           |

The two periods are whole numbers of days, and promises of the privacy policy. Without `SYNC_CLEANUP_CRON` nothing keeps them: set it
before sync is switched on.

The names of the metrics are in `config/observability/account-metrics.ts`.

## Tables

| Table                  | Holds                                                                     |
| ---------------------- | ------------------------------------------------------------------------- |
| `account`              | The person (issuer and subject), the counter, the sizes, the dates        |
| `closed_account`       | A deleted account. No foreign key: the row of `account` is really deleted |
| `sync_record`          | The items of an account, and the markers of deleted ids                   |
| `account_calendar`     | The link between a `calendar` item and the calendar of the server         |
| `sync_accepted`        | The changes already applied, with their result                            |
| `client_version_limit` | The lowest app versions, one row for `sync` and one for `signIn`          |

**A new table that belongs to an account needs a foreign key to `account` with `ON DELETE CASCADE`.** `account/account-tables.test.ts`
reads the schema after every migration, and fails without it. A column that names an account and must outlive it goes in the list of
that test, with the reason.

The id in `/v1/closed-accounts/{id}` never reaches a trace: `config/observability/clean-paths.ts`. Another route with such an id goes
there too.

`bigint` columns come back as numbers from an entity, and as text from a raw query.
