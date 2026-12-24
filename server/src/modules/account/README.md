# Accounts and sync

The routes a signed-in student uses. They all exist, and each one answers `503 NOT_OFFERED` until the ticket that writes it.
`POST /v1/sync` is written, and still answers so until its switch exists. The design is in [`docs/projects/cloud-sync`](../../../../docs/projects/cloud-sync/design.md).

| Folder                            | Holds                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------- |
| `account/controllers`             | Read and start an account                                                     |
| `account/identity`                | Who sent the request                                                          |
| `account/deletion`                | Delete an account, end the other sessions, say whether an account was deleted |
| `account/errors`                  | The one shape of an error, and every code                                     |
| `sync/controllers`, `sync/models` | `POST /v1/sync` and its messages                                              |
| `sync/body`                       | The reader of the body of `/v1/sync`: 1 MB, and errors in our shape           |
| `sync/engine`                     | One sync, from the request to the answer. `SyncService.sync` is the entry     |
| `sync/kinds`                      | One model and one set of rules for each kind of data                          |
| `sync/report`                     | The metrics and the log line of a request                                     |
| `sync/cleanup`                    | The daily job, off while `SYNC_CLEANUP_CRON` is absent                        |
| `sync/calendars`                  | The link between an account and the calendars of the server                   |
| `client-configuration`            | What an app may offer                                                         |

## Writing a route

1. Remove `@NotOffered()` from its controller, and move its routes in `account/account-routes.test.ts`.
2. `@SignedInRoute()` is already there. Take the person with `@SignedInPerson() person: AccountIdentity`.
3. Find the account by `person.issuer` and `person.subject`, never by the id the request names. When the two differ, throw
   `new AccountException("OTHER_ACCOUNT")` before reading anything. `POST /v1/account` names the `person` instead, because there is
   no account yet.
4. Throw errors with `AccountException` only. `@ApiAccountErrors()` lists them in the OpenAPI document.

5. An object that can be null in a message uses `nullableRef()`. `nullable` beside a reference refuses null in OpenAPI 3.0.

A module with a signed-in route imports `AccountIdentityModule`.

## Adding a kind of data

Write its `KindRules` in `sync/kinds` and add them to `SYNC_RULES`. A kind that is not there is refused as `unknown_kind`, and the
device keeps the change. What the kind does beside its fields goes in `open`, never in `sync/engine`.

A text of a student never leaves the database except in the answer. An error of Postgres often repeats a whole row, so an error of
a sync goes through `withoutContent`. `sync/report/sync-telemetry.test.ts` proves it.

## Tokens

`AccountTokenVerifier` checks a token. Until its ticket, the server uses `RefuseEveryToken`: nobody is accepted, anywhere. A test uses
`TestAccountTokens` of `test-utils/account`, which signs tokens with a key of its own and makes the test application accept them.

## Settings

All are in `config/constants.ts`. Empty means absent, and what depends on it stays off.

| Setting                                                                                    | Secret | For                                                                  |
| ------------------------------------------------------------------------------------------ | ------ | -------------------------------------------------------------------- |
| `ACCOUNT_SWITCHES_DEFAULT`                                                                 |        | The switches without a row in `feature_flag`                         |
| `OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_CLIENTS`                                             |        | The check of a token                                                 |
| `KEYCLOAK_ADMIN_URL`, `KEYCLOAK_ADMIN_CLIENT_ID`                                           |        | Erasing a login, ending sessions. The realm is the one of the issuer |
| `KEYCLOAK_ADMIN_CLIENT_SECRET`                                                             | yes    | The same                                                             |
| `APPLE_SIGN_IN_CLIENT_ID`                                                                  |        | Withdrawing the access given at Apple                                |
| `APPLE_SIGN_IN_KEY`                                                                        | yes    | The same                                                             |
| `ACCOUNT_DELETION_HASH_KEY`, `DELETION_RECORD_S3_URL`                                      | yes    | The record of a deletion                                             |
| `ACCOUNT_KEPT_LOGINS`                                                                      |        | The logins no job erases                                             |
| `ACCOUNT_SMTP_URL`                                                                         | yes    | The mail about an unused account                                     |
| `ACCOUNT_SMTP_FROM`                                                                        |        | The same                                                             |
| `ACCOUNT_DELETION_CRON`, `UNUSED_ACCOUNTS_CRON`, `UNUSED_LOGINS_CRON`, `SYNC_CLEANUP_CRON` |        | When each job runs                                                   |

`RETENTION_DELETED_ITEM_TEXTS_DAYS` (30) and `RETENTION_ACCEPTED_CHANGES_DAYS` (180) are promises of the privacy policy, and the
job of `SYNC_CLEANUP_CRON` keeps them.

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
