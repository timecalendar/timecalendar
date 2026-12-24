---
kind: design
status: approved
---

# Target technical design

## Current context and constraints

- **Phone.** Expo app, version 4, not yet in the stores: 4.0.0 is its first public version, and it contains this project. SQLite through Drizzle for calendars,
  subjects, personal events and tasks. Hidden classes and exam marks are two blocks of text in MMKV.
  Every write goes through repositories, except the reset, the import from the old Flutter app and a seed
  used in development.
- **Web.** TanStack Start with a Node server. One block of text in `localStorage`. No hidden classes,
  personal events or tasks.
- **Server.** NestJS on Postgres, with BullMQ on Redis. It knows calendars and nothing about people.
  A calendar is anonymous, and its token is its only protection.
- **Installed versions stay for years.** The public Flutter app will keep calling today's
  routes. It does not send its version. The phone app and the website do.
- **Shared infrastructure.** One Keycloak serves all Lyro Lab products. One Postgres cluster holds about
  20 databases. Merging in the platform repository applies the change.
- **Preprod receives server and web changes as soon as they are merged,** before their tests finish.
- The product document asks for no prompt, no real time, no sharing between people, and no new paid
  service.

## Target architecture

```mermaid
flowchart LR
  subgraph phone[Phone]
    A[Screens] --> B[(SQLite: data and queue)]
    B <--> C[Sync client]
  end
  subgraph browser[Browser]
    D[Screens] --> E[(IndexedDB or memory: data and queue)]
    E <--> F[Sync client]
  end
  C -- access token --> G[TimeCalendar API]
  F -- session cookie --> H[Web server]
  H -- access token --> G
  G --> I[(Postgres)]
  H --> J[(Redis: web sessions)]
  G -. deletes users .-> K
  phone -. system browser .-> K[Keycloak realm]
  H -. sign-in .-> K
  K -. optional .-> L[Google, Apple]
```

**Screens never talk to sync.** They read and write the local store, signed in or not. The sync client
moves changes between that store and the server. Removing it leaves the app of today.

| Part                                  | Responsibility                                                                                                                             | Where                                      |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| `client-core`                         | Rules shared by phone and web, and the sync client itself. No storage and no network ([D09](decisions/D09-shared-rules-and-web-parity.md)) | `client-core/`                             |
| Phone storage adapter, runner         | Remembers edits, applies answers in one transaction, decides when to sync ([D03](decisions/D03-device-memory.md))                          | `mobile/src/features/sync/`                |
| Phone session                         | The only code that reads or refreshes a token ([D07](decisions/D07-identity.md))                                                           | `mobile/src/features/account/`             |
| Web storage adapter                   | The same, on IndexedDB or in memory ([D08](decisions/D08-web-session-and-storage.md))                                                      | `web/src/modules/sync/`                    |
| Web session                           | Cookie, tokens in Redis, forwarding of account calls                                                                                       | server side of `web/`                      |
| `account` module                      | Start, read, delete an account, sign out other devices, clean-up jobs                                                                      | `server/src/modules/account/`              |
| `sync` module                         | The endpoint, one definition per kind of data, calendar links                                                                              | `server/src/modules/sync/`                 |
| `client-configuration` module         | Switches and minimum versions ([D11](decisions/D11-restore-pause-versions.md))                                                             | `server/src/modules/client-configuration/` |
| Realm, sender domain, alerts, backups | Written as code                                                                                                                            | platform repository                        |

**When a device syncs:** at start, at each return to the front, two seconds after an edit, when the network
returns, on pull to refresh, and once when the app is left with something unsent. Every return to the front
checks, except within two seconds of the last answer: the check then waits for the end of these two seconds. An
account with nothing new costs one light read. One request runs at a time. There is no background task:
an edit made offline waits on the phone until the app is opened again.

## Data and contracts

### On the server

| Table                  | Holds                                                                                                                                                                                         | Notes                                                                                                                                                                                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `account`              | Own random id, issuer, subject, `epoch`, list of restores, `version`, stored size, creation date, date of last use, date of the warning for an unused account, date it was blocked by support | Unique on issuer and subject. No name, email or school                                                                                                                                                                                                 |
| `closed_account`       | Id of a deleted account, issuer, subject, date, and the dates when the deletion record was written and the login erased                                                                       | Not linked to `account`, so that deleting an account really deletes its row. Issuer and subject are erased a day after the deletion is complete, the id and the date after 400 days ([D10](decisions/D10-privacy-deletion-retention.md))               |
| `sync_record`          | Account, kind, record id, version, fields as JSON, version and typing time of each field, `deleted_at`                                                                                        | Primary key on account, kind and id. Index on account and version. Also holds the marker of a deleted id, even one the server never knew, and of a calendar id that was merged into another. Erased with the account                                   |
| `account_calendar`     | Account, subscription id, `calendar_id`, address key                                                                                                                                          | Foreign keys to both. One live row per account and address key ([D05](decisions/D05-calendars.md))                                                                                                                                                     |
| `sync_accepted`        | Account, change id, result without any text, date, and what the change really wrote: `kind`, `record`, and the version of each field                                                          | Lets a repeated change return its first result, and says what the change that replaces it had seen. The record is the one written: for a merged calendar, the one that stays. Also holds the ids a change replaced, which wrote nothing. Kept 180 days |
| `client_version_limit` | One row for sync and one for sign-in: the lowest version of the phone app allowed                                                                                                             | Read with the switches, so a change applies within a minute. No row means no limit. `feature_flag` holds only yes or no                                                                                                                                |

`version` on `account` is the counter. The address key is a hash of the cleaned address, the school and
the import settings, so no copy of a school address enters an account table.

### The five kinds

| Kind            | Record id                                                                               | Fields, those needed at creation in bold                                                                                                                                                                                             |
| --------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `calendar`      | Subscription id, made on the device                                                     | **`name`**, **`visible`**, `color`. Creating one also needs `link`, the token of the school calendar. It is a proof, checked and never stored in the record. A calendar that the server no longer has is added again with `link` too |
| `subject`       | Title key, or its fingerprint when it is long                                           | **`rawTitle`**, `title`, `color`, `emoji`, `note`, `exam`, `hidden`                                                                                                                                                                  |
| `classMark`     | Fingerprint of the class as it was when marked ([D06](decisions/D06-class-identity.md)) | `class` (set once, absent only when the mark is known by an id alone), `hidden`, `exam`                                                                                                                                              |
| `personalEvent` | Existing id                                                                             | **`title`**, **`color`**, **`time`** (start and end together), `location`, `description`, `exam`                                                                                                                                     |
| `task`          | Existing id                                                                             | **`owner`**, **`text`**, `done`, `position`                                                                                                                                                                                          |

Exam marks are not a kind: they are the `exam` field of a subject, of a class or of a personal event.
Subjects and class marks are emptied, never deleted. A subject with a blank title has no record.

| Value                                                            | Form                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `exam`                                                           | `"yes"`, `"no"`, or null for automatic                                                                                                                                                                                                                                                                                                                 |
| `hidden`                                                         | true, false or null                                                                                                                                                                                                                                                                                                                                    |
| `visible`, `done`                                                | true or false                                                                                                                                                                                                                                                                                                                                          |
| `color`                                                          | `#RRGGBB`. Null on a calendar and a subject only                                                                                                                                                                                                                                                                                                       |
| `time`                                                           | `{ "startsAt", "endsAt" }`, ISO instants in UTC                                                                                                                                                                                                                                                                                                        |
| `class`                                                          | The copy of the class: `uid`, `title`, `titleKey`, `start`, `end`, `location`, `calendarId`, `hadTwin`                                                                                                                                                                                                                                                 |
| `owner`                                                          | `{ "class": … }` with the same copy, `{ "personalEvent": "<id>" }`, or `{ "classId": "<id>" }` for a task from before copies existed, whose class was already gone. That id is cleaned as for the mark of such a class, and has 1 to 512 bytes. It never finds a class. The task is listed without a name, and attaching it replaces the whole `owner` |
| `position`                                                       | 1 to 128 characters among `0-9A-Za-z`, compared byte by byte, then by record id                                                                                                                                                                                                                                                                        |
| `title`, `emoji`, `note` of a subject, `location`, `description` | Text or null                                                                                                                                                                                                                                                                                                                                           |
| Every other text                                                 | Never null. Empty is a value                                                                                                                                                                                                                                                                                                                           |

**In a record, an absent field means "never set" and `null` means "cleared".** The difference decides
what may be filled when joining.

**Limits.** Checked on the device first, enforced by the server, compared by a test.

| Limit                                                                           | Value                                                 |
| ------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Calendars per account                                                           | 30                                                    |
| Live records per account                                                        | 10,000, and 50,000 with deletion markers              |
| Stored text per account                                                         | 20 MB, about 40 times a typical student               |
| One record                                                                      | 64 kB (1 kB is 1,024 bytes)                           |
| One request, one answer page                                                    | 1 MB                                                  |
| Requests per account                                                            | 60 a minute                                           |
| Tokens in one request for matching calendars                                    | 100                                                   |
| Ids in `replaces`                                                               | The server reads the last 500. More are never refused |
| Record id                                                                       | 1 to 512 bytes in UTF-8                               |
| What the student types on one line: title, place, calendar name, subject name   | 500 characters. A screen may accept less, never more  |
| Emoji                                                                           | 32 characters                                         |
| Task                                                                            | 2,000 characters                                      |
| Note, description                                                               | 10,000 characters                                     |
| What the school writes: `rawTitle`, and the title and place inside a class copy | 2,000 characters. Real titles reach 1,258             |

Text is cleaned before it is stored: characters Postgres cannot hold are removed, broken emoji halves are
removed, accents take one standard form. Lengths are then counted in Unicode code points. A text is refused when too
long, never cut.

**No subject is left out because of its title.** A key longer than 512 bytes is replaced, as record id, by `sha256:` and
the 64 hexadecimal digits of its SHA-256. The device finds the key again from `rawTitle`. The id of a mark is always a
fingerprint. Only a class whose own id is longer than 512 bytes cannot be marked ([D06](decisions/D06-class-identity.md)).

### Routes

| Route                               | Does                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /v1/client-configuration`      | Public. Switches, minimum versions                                                                                                                                                                                                                                                                                                   |
| `GET /v1/account`                   | Says who signed in (`person`), and whether an account exists: none, open, or closed. Also answers during a pause and for a blocked account: deleting needs this id                                                                                                                                                                   |
| `POST /v1/account`                  | Starts it, for the person named. Called only when the student confirms                                                                                                                                                                                                                                                               |
| `POST /v1/account/calendar-matches` | Receives calendar tokens, returns the subscriptions of this account that show the same calendars. Stores nothing                                                                                                                                                                                                                     |
| `POST /v1/sync`                     | Sends changes and returns what is new. With no changes and position zero, it is a plain download                                                                                                                                                                                                                                     |
| `POST /v1/account/sign-out-others`  | Ends every other session of this student in Keycloak, one by one. Phones and browsers stop at their next token renewal, within 5 minutes                                                                                                                                                                                             |
| `GET /v1/closed-accounts/{id}`      | Public. Answers yes or no: was this account deleted? A device asks when its session was refused                                                                                                                                                                                                                                      |
| `DELETE /v1/account`                | Deletes ([D10](decisions/D10-privacy-deletion-retention.md)). The confirmation with Apple travels beside the session, and both must name the same person                                                                                                                                                                             |
| `POST /v1/calendars/sync`           | Public. Refreshes the calendars of the tokens it receives, and says for each token whether the server has its calendar. A calendar whose classes were never saved is left out of the calendars. `POST /calendars/sync` answers a bare array, the only answer that installed apps can read, and sends such a calendar without classes |
| `POST /v1/calendars/delete`         | Exists today. Answers as before, and leaves the shared calendar in place ([D05](decisions/D05-calendars.md))                                                                                                                                                                                                                         |

All are in the OpenAPI document, and both apps call them through the generated clients.

| Route                               | Request                                                                               | Answer                                                                                                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/client-configuration`      | Header `TimeCalendar-Client`                                                          | `{ "sync": { "enabled", "minimumVersion" }, "signIn": { "offered", "minimumVersion" }, "newAccounts": { "enabled" } }`, kept for 60 seconds at most. A minimum version is null without a limit |
| `GET /v1/account`                   |                                                                                       | `{ "person", "status": "none", "open" or "closed", "account": { "id", "createdAt" } }`. `account` is null unless open                                                                          |
| `POST /v1/account`                  | `{ "person" }`. Without it: `400`                                                     | The same, `open`. Repeating it gives the same account                                                                                                                                          |
| `POST /v1/account/calendar-matches` | `{ "account", "tokens" }`                                                             | `{ "matches": [{ "token", "subscription" }] }`. A calendar the account does not have has no line                                                                                               |
| `POST /v1/account/sign-out-others`  | `{ "account" }`                                                                       | `{ "currentSessionKept": true }`                                                                                                                                                               |
| `DELETE /v1/account`                | `{ "account", "appleConfirmation" }`: the access token of the second sign-in, or null | `{ "apple": "withdrawn", "failed" or "skipped" }`                                                                                                                                              |
| `GET /v1/closed-accounts/{id}`      |                                                                                       | `{ "closed": true or false }`. Also false for an id that never existed                                                                                                                         |

`person` is the first 32 hexadecimal digits of the SHA-256 of the issuer, a line break and the subject. The sheet shows an
address and keeps the `person` read with it. `POST /v1/account` for another person is `409 OTHER_ACCOUNT`, checked before `410`,
and nothing is read or created. The device also stops joining when one of these two answers names another person. `person` is never
logged, and never kept on a device after joining. An account just started may not be empty: another device may have filled
it, so the device downloads it and compares as always.

**Every error** is `{ "statusCode": 409, "code": "OTHER_ACCOUNT", "message": "…" }`. The device reads `code` only. An
answer without this shape, or a code it does not know, means "try later".

| Status | `code`                | When                                                                                                | The device                                                                                                                                                                                                 |
| ------ | --------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `INVALID_REQUEST`     | A bug of the app                                                                                    | Tries later                                                                                                                                                                                                |
| 401    | `UNAUTHENTICATED`     | Token absent or refused                                                                             | Refreshes once, then waits                                                                                                                                                                                 |
| 404    | `ACCOUNT_NOT_STARTED` | Never confirmed, or erased by a restore                                                             | Asks nothing, waits. Offers to start again on the account screen                                                                                                                                           |
| 409    | `OTHER_ACCOUNT`       | The session now belongs to somebody else, for example in an old browser tab                         | Sends nothing more, hides what this tab shows, erases nothing stored, and starts again from the present session. While joining: stops, erases nothing, and leaves the session, which is the other person's |
| 409    | `OTHER_PERSON`        | Deletion: Apple confirmed for somebody else                                                         | Asks again                                                                                                                                                                                                 |
| 410    | `ACCOUNT_DELETED`     | Deleted                                                                                             | Signs out. A phone keeps the data, a browser removes it                                                                                                                                                    |
| 413    | `TOO_LARGE`           | The request is above 1 MB                                                                           | Sends half                                                                                                                                                                                                 |
| 426    | `UPDATE_REQUIRED`     | Version too old for sync                                                                            | Stops syncing, says so                                                                                                                                                                                     |
| 429    | `TOO_MANY_REQUESTS`   | Too many in a minute                                                                                | Waits for the time in `Retry-After`                                                                                                                                                                        |
| 503    | `SYNC_PAUSED`         | Sync is off, or support blocked this account. Never from `GET /v1/account`, signing out or deleting | Tries later                                                                                                                                                                                                |
| 503    | `NEW_ACCOUNTS_PAUSED` | Starting an account while new ones are paused                                                       | Says that it is unavailable                                                                                                                                                                                |
| 503    | `NOT_OFFERED`         | The route has no code yet. Nothing changes                                                          | Tries later                                                                                                                                                                                                |

"Tries later" waits longer each time, with a random part.

### One sync

```http
POST /v1/sync
TimeCalendar-Client: TimeCalendar/4.0.0 (ios; build=57; channel=production; sync=1)
```

```json
{
  "account": "0d521f3a-6c1e-4b7a-9f20-3c5d7e9a1b02",
  "epoch": "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
  "position": 4210,
  "sentAt": "2026-10-04T09:12:31Z",
  "format": 1,
  "changes": [
    {
      "id": "cccc0002-0000-4000-8000-000000000002",
      "kind": "personalEvent",
      "record": "eeee0001-0000-4000-8000-000000000001",
      "at": "2026-10-04T08:55:02Z",
      "seen": 4198,
      "replaces": ["cccc0001-0000-4000-8000-000000000001"],
      "set": { "title": "Dentiste, contrôle" }
    },
    {
      "id": "cccc0003-0000-4000-8000-000000000003",
      "kind": "personalEvent",
      "record": "eeee0001-0000-4000-8000-000000000001",
      "at": "2026-10-04T08:55:02Z",
      "seen": 4198,
      "set": { "location": null }
    },
    {
      "id": "cccc0004-0000-4000-8000-000000000004",
      "kind": "task",
      "record": "aaaa0001-0000-4000-8000-000000000001",
      "at": "2026-10-04T08:56:40Z",
      "seen": 4205,
      "delete": true
    }
  ]
}
```

```json
{
  "epoch": "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
  "restart": false,
  "restores": null,
  "results": [
    { "id": "cccc0002-0000-4000-8000-000000000002", "status": "ok", "version": 4212 },
    { "id": "cccc0003-0000-4000-8000-000000000003", "status": "ok", "version": 4213 },
    { "id": "cccc0004-0000-4000-8000-000000000004", "status": "ok", "version": 4214 }
  ],
  "records": [
    {
      "kind": "subject",
      "record": "algèbre linéaire",
      "version": 4211,
      "fields": { "rawTitle": "Algèbre linéaire", "color": "#2F6FED" }
    },
    {
      "kind": "personalEvent",
      "record": "eeee0001-0000-4000-8000-000000000001",
      "version": 4213,
      "fields": {
        "title": "Dentiste, contrôle",
        "color": "#2F6FED",
        "location": null,
        "time": { "startsAt": "2026-10-20T13:00:00Z", "endsAt": "2026-10-20T13:30:00Z" }
      }
    },
    {
      "kind": "task",
      "record": "aaaa0001-0000-4000-8000-000000000001",
      "version": 4214,
      "deleted": true,
      "discarded": {
        "owner": { "personalEvent": "eeee0001-0000-4000-8000-000000000001" },
        "text": "Apporter la carte Vitale",
        "done": false,
        "position": "V"
      }
    }
  ],
  "position": 4214,
  "more": false,
  "count": 2
}
```

`client-core/examples/sync.json` holds these two messages and an example of every case below. A test compares both.

**The request**

- `epoch` is null only with `position` 0, in a download from the start.
- `at` is always there, null for a repair. `replaces` is optional and lists the oldest ids first. An edit never names a
  creation that waits, and names a finished one only after a merge (below).
- A change carries `set` or `"delete": true`. The creation of a calendar carries `link` beside `set`.
- A change of a calendar that the account already has may carry `link` too: this is how a student adds again a calendar that
  the server no longer has. The server uses it only when it no longer has the calendar behind this subscription and the token
  finds one. The new calendar then takes its place, the record gets a new version even when no field wins, and the answer is
  `ok`, with `older` for the fields where the value of the account stays. In every other case the link is ignored and the
  fields are decided as usual. It is never a reason to refuse the change.
- If the account already has the new calendar under another subscription, the answer is `merged`, as for a creation. This
  subscription ends, and its marker names the one that stays, which receives the fields it never had.
- A creation is a `set` with the needed fields, for a record the server does not know. Without them it is refused as
  `incomplete`: the device sends the whole item, and shows nothing.

**The answer** always has the same eight names.

- `restart` is true for another epoch, or a position ahead of the counter. Nothing was applied: `results` and `records` are
  empty, `position` is 0, `restores` is filled.
- `restores` lists `{ "epoch", "position" }`, the epoch that ended and the counter at that moment, the oldest first. It
  comes with `restart` and with the first page of a download from position 0, else it is null.
- `records` holds the page above the position of the device. It also holds, whatever their version, the present state of the
  records of every change that was repeated, `older`, `gone` or `merged`. Each record comes once, whole, the lowest version first.
- `position` is where the next request starts, never behind a record of the answer. `count` is null while `more` is true.
- `results` is empty on a page that is not the last: nothing was applied, and the changes stay in the queue. On the last
  page, `results` stops early when the records that must come with them fill the page. They are always the first
  changes, in order, with `more` true. A change without a result was not applied, and is sent again.
- After each answer with `more`, the position advanced or there is at least one result.
- One deletion can fill more than one page: an event with hundreds of tasks. It is applied whole and has its result. The
  answer gives the first records that fit, by version. `position` is the last of them, `more` is true, and the next pages
  bring the rest.
- A live calendar also has `calendar`, what the server knows about it: `id`, `token`, `name`, `schoolName`, `schoolId`,
  `lastUpdatedAt`, `createdAt`. It is null when the server no longer has it. Never the school address.
- A deleted record has `"deleted": true` in place of `fields`, and may have `discarded`. A calendar that was merged has
  `mergedInto`, the id that stays.

The server, in one transaction:

1. checks the switch, the minimum version, the token, the size;
2. finds the account of the token. Deleted: `410 ACCOUNT_DELETED`. None: `404 ACCOUNT_NOT_STARTED`. Not the
   `account` named in the request: `409 OTHER_ACCOUNT`, and nothing is read or written;
3. compares the epoch, and the position with the counter. If the epoch differs or the position is ahead, applies
   nothing and answers `restart` ([D11](decisions/D11-restore-pause-versions.md)). For a position ahead, it first gives the
   account a new epoch;
4. with nothing to send and nothing new, answers here, without a lock;
5. locks the account row, and repeats steps 2 and 3 on the locked row;
6. when the records above the position of the device do not fit in one page, answers the first page and applies nothing;
7. else applies the changes in order ([D02](decisions/D02-conflict-rules.md)), giving each changed record the next version.
   It skips those already accepted, remembers the new ones, and stops when the page is full;
8. reads the records of the page, while it still holds the lock. The first page of a
   download from position zero also carries the list of restores.
   The last page carries `count`, the number of live records of the account.

| `status` of a change | Meaning                                                                                                                                                          | With                                                                                                                                                     |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ok`                 | Applied, or already applied before. Deleting what is already deleted is `ok` too                                                                                 | `version`. `older`, the names of the fields where the value of the account stays. `refused`, the optional fields left out of a creation                  |
| `older`              | Changed later elsewhere, and that value stays                                                                                                                    | `version` of that value. `refused`, if any                                                                                                               |
| `gone`               | The item is deleted. The device offers the text back                                                                                                             | `version` of the deletion                                                                                                                                |
| `merged`             | This calendar is already in the account. When it was created or added again, the fields the account never had were filled from this one. An edit applied nothing | `into`, the id that stays. `older` and `refused`, as with `ok`                                                                                           |
| `refused`            | Nothing was applied                                                                                                                                              | `refused`, a list of `{ "field", "reason" }`. `field` is null for the whole item. A refused creation gives every reason, the one of the whole item first |

| `reason`                                                 | Meaning                                                                                   |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `too_long`, `invalid`                                    | The text, or the form of the value. A device reads a reason it does not know as `invalid` |
| `unknown_field`, `unknown_kind`                          | From an app newer than the server                                                         |
| `not_deletable`                                          | A subject or a class mark                                                                 |
| `incomplete`                                             | A record the server does not know, without the needed fields                              |
| `calendar_not_found`                                     | Creation only. The link is wrong, or the server no longer has the calendar                |
| `too_many_calendars`, `account_full`, `record_too_large` | A limit above                                                                             |

One change carries one field. Only the creation of an item carries several: its valid fields are applied, and the
others are refused by name. When the item exists already, each field is decided alone, and the result is `older` only if
none was applied and no link was used. The fields applied by one change share one version.

A repeated change receives its first result, with `older` and `refused`, and the item as it is now. The ids that a change
replaced are remembered too, as changes that wrote nothing: `older`, or `gone` when a deletion replaced them, never `ok`. A
refused change is not remembered: sent again, it is decided again.

**Deletions**

- `discarded` is the whole item as it was. It accompanies a deletion that threw away a text the deleting device had
  not seen: the `text` of a task, or the `title`, `time`, `location` or `description` of an event
  ([D02](decisions/D02-conflict-rules.md)). An event and its tasks count together: one such text among them, and the event
  and every task deleted with it all carry `discarded`. Every device receives it with the deletion. It disappears with the text of the
  item, after 30 days.
- Deleting an event deletes the tasks the account has for it: the event first, then each task by id, each with its own version.
  The device sends one deletion, the one of the event. Its `replaces` holds the ids waiting on the event and on its tasks.
- A task created on a deleted event is `gone`, and receives a marker.
- The creation of a calendar answered `merged`, the first time or repeated, is finished. It is never sent again. A field
  refused with it moves to the calendar that stays only if that one has no value for it.
- An edit of a merged calendar is `merged` and applies nothing. The device sends it again for `into`, with the same `at` and
  `seen` and a new id computed from the old id and `into`. It copies the value to that calendar in the same transaction,
  because the queue holds names only. This edit lists the finished creation in `replaces`: that creation may have filled the
  field on the calendar that stays, and its value must not beat the edit.
- The deletion of a merged calendar is `ok` and goes no further: a student who removes the second of two equal calendars keeps
  the first one.

The device saves a position only when it has read everything up to it. When an answer has `more` and no result, the
device keeps its items in memory and asks for the next page. It applies them all, with the last position, in one local
transaction. A page that carries results is applied at once. If anything fails, nothing is saved, and the device asks
again from the position it had.

A refused text stays on screen with its reason, and is not sent again until it is edited. The answers other than 200 are
in [Routes](#routes).

### How devices agree

The rules are in [D02](decisions/D02-conflict-rules.md) and [D03](decisions/D03-device-memory.md). Together they
work as follows.

1. **An edit** saves the item and one row in the queue per changed field, in one transaction: change id, field
   name, `at`, and the account counter up to which the device had read everything at that moment (`seen`). A new item
   is one row that names all its fields.
2. **A request** reads the current values of the named fields. It carries what is waiting, and the position.
3. **The server** decides each field alone. It counts as seen what the replaced edits, and the changes before this one in the
   same request, really wrote on this field, even when their answer never reached the device.
4. **The answer** is applied in one transaction, results first. An accepted row then stops protecting its field:
   the downloaded value is stored. A row still waiting, or refused, keeps the student's text on screen. An accepted
   row is dropped when the position has passed its version. The accepted row of a creation keeps only the fields really
   written: those in `older` leave it, and each refused field becomes a refused row of its own, with a new id.
   While a change with a link waits, the device keeps its own calendar behind the subscription, whatever it downloads.
   Once the change is applied, it takes the calendar of the account.
5. **Downloading everything** starts from position zero, beside the current data. When the last page is there, the
   device compares, item by item and field by field:
   - an item the server does not have, and has no deletion marker for, is sent again whole;
   - a field the server never had is sent;
   - after a restore, a field that differs is sent too, if this device had gone further than the backup
     ([D11](decisions/D11-restore-pause-versions.md)).

   These are repairs, changes without `at`: the server keeps anything written since. Everything else is taken from
   the server. **Absence never deletes, on either side.** The calendar of a waiting link is kept here too. A repair never
   carries a link for a subscription that the account has.

**A text thrown away** is offered as one line for an event with all its tasks:

- When a deletion arrives while something waits on the event or on one of its tasks, the device builds the offer in the same
  transaction from its own copy, with the tasks it never sent. An open offer of one task becomes the offer of its
  event. A task that comes on a later page joins the offer. A task deleted for itself is offered alone.
- When the student deletes the event on this device, an open offer of one of its tasks becomes the offer of the event with all
  its tasks, in the transaction of that edit, before the event is removed.
- `deletedHere` says that this device deleted the item, which chooses the sentence. It is read before the row of the deletion is
  dropped from the queue.
- [Restaurer] sends changes with `at` null and `seen` 0, under the ids of D02: it only fills, so an edit made after another
  device restored stays.
- The line closes by itself only when every task of the offer exists in the restored event. A task that arrives after the restore
  is created there. When the student closed the line instead, it joins the closed entry.

**Signing out confirms the list that was shown.** Before erasing, the engine compares the revision of that list with the
present one. When it differs and something is still not in the account, it shows the new list and erases nothing. The erase uses
the revision just read, so an edit made meanwhile starts it again. Putting back the copy set aside erases the queue
too, and follows the same rule.

"Not in the account" is what the queue holds, except in three cases where the account may lack what was sent before, so
every item of the device is listed: a restore erased the account, a restore was seen and its comparison is not done, or
the account was deleted elsewhere. One item too many is better than one too few. A deletion that waits is listed too, unless
there is no account left where its item could come back.

Step 5 is the only repair. It runs after a first sign-in, an update, a return to an older version, another
`epoch`, a position above the account's counter, and a `count` that differs. A difference that is still there
after one comparison is reported in the metrics and is not tried again until something changes.

### Moving existing data on the phone

Migrations only add. Four things move, once, at the first start of the version that needs them. They
need no account. Students of the Flutter app go through them once, inside the update to 4.0.0:

1. Hidden classes and exam marks go from blocks of text to rows. The import remembers the source text
   and applies only differences, so a phone that returns to an older version and comes back loses nothing.
   The old text is never written or deleted.
2. Every task, hidden class and exam mark receives a copy of its class ([D06](decisions/D06-class-identity.md)).
3. Task positions become values that allow an insertion between two tasks without renumbering the others.
4. Each calendar receives a random `subscription_id` and a colour field. The present key stays the id of the server's
   calendar, which notifications use.

On the web, the old block is imported in the same way ([D08](decisions/D08-web-session-and-storage.md)).

### Compatibility

- The server ships first. New routes and columns are unused until a client calls them.
- Requests and answers recorded from the Flutter app, the current phone app and each later version are replayed against
  the server in CI. A removed field or a new required input fails the build.
- A device receives unknown fields, kinds and error codes without failing. It keeps them.
- `POST /v1/sync` has its own validation. The server's global rule refuses unknown fields and would reject
  a newer app.
- After an update that knows a new field or kind, the device downloads the account again, once.

## Security and integrity

- **Every query of the account and sync modules takes the account id from the token,** never from the
  request. A test generated from the list of routes calls each one with another account's data.
- **Token check:** signature, issuer, audience, `typ`, `azp` ([D07](decisions/D07-identity.md)). An address
  not verified cannot get this far, because the realm requires verification.
- **A calendar link needs a valid token.** An id alone gives nothing. Answers carry tokens only to the
  account that holds the link, and never the school address.
- **Personal text appears only in Postgres, in the encrypted backups, and on the student's devices.** A
  test sends marked text through every route, then searches logs, traces, metrics, queues and error
  reports for it.
- **Deletion is enforced by the schema:** the row of `account` is really deleted, and every table with an account
  column is erased by the foreign key. A test lists the tables and fails for a new one without it.
- **A request names its account.** A browser tab or a phone that still holds the data of one person can never write
  it into the account of the next one, nor receive that person's data. Beside the account, the device keeps the
  fingerprint of the login that joined it, only on the device, to say whose data it holds. It is erased with the memory
  of the account.
- **Addresses given for import** are checked before connecting and at each redirect. Private and internal
  addresses are refused, and the size is capped. This flaw exists today and is corrected before any
  account exists.
- **Only a deletion made on a screen is ever sent.** Emptied tables, a reset or a damaged file never delete
  anything in the account ([D03](decisions/D03-device-memory.md)).
- **Web:** cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`, protection against cross-site requests,
  strict content security policy, `Cache-Control: no-store` on account answers.
- **Support tools** show state and counts, never text. They run as protected workflows that record who ran
  them.

### External services, credentials and console settings

| Item                                                                                                                                                                                                   | Used for                                              | Managed by                                                                                                         | Needs a person           |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------ |
| Keycloak 26.8.4 image with the Apple extension and the login theme                                                                                                                                     | Sign-in                                               | Keycloak and platform repositories                                                                                 | No                       |
| Realms `timecalendarpreprod` and `timecalendarproduction`                                                                                                                                              | Sign-in                                               | Terraform, `app-realm` module extended with session lengths, refresh rules, language, Apple, a public phone client | No                       |
| Host `sso.timecalendar.app`                                                                                                                                                                            | Login address                                         | Terraform and ingress                                                                                              | No                       |
| Google Cloud, one project per environment, one web client each                                                                                                                                         | Google sign-in                                        | Project by Terraform. Client and branding in the console                                                           | Yes                      |
| Google brand verification                                                                                                                                                                              | Our name on Google's page                             | Console                                                                                                            | Yes, 2 to 3 working days |
| Apple App ID capability, two Services IDs, one key                                                                                                                                                     | Apple sign-in and withdrawal                          | Apple console                                                                                                      | Yes                      |
| Apple private relay sender                                                                                                                                                                             | Mail to hidden addresses                              | Apple console                                                                                                      | Yes                      |
| Amazon SES domain `mail.timecalendar.app`, sender `noreply@`                                                                                                                                           | Verification and reset mail                           | Terraform. The SMTP key is made by hand                                                                            | Yes                      |
| Keycloak feature `identity-brokering-api:v2`, `store_token` on the Apple provider, permission of the client `account-deletion` to read it, and its name in the audience of the students' access tokens | Reading the fresh Apple token in order to withdraw it | Image and Terraform                                                                                                | No                       |
| The same Apple key, in the server's secret                                                                                                                                                             | Signing the withdrawal request to Apple               | Sealed by a workflow                                                                                               | No                       |
| Secret of the `account-deletion` client                                                                                                                                                                | Deleting the Keycloak user, ending other sessions     | Sealed by a workflow, seen by nobody                                                                               | No                       |
| Secret of the `app` web client, key that encrypts web sessions                                                                                                                                         | Web sign-in                                           | Sealed by a workflow                                                                                               | No                       |
| Key that hashes accounts in the deletion record                                                                                                                                                        | Deletion proof                                        | Sealed by a workflow                                                                                               | No                       |
| Four buckets at Cloudflare R2: for preprod and for production, one with 30 day expiry and one with 40 day expiry. One key opens one bucket                                                             | Encrypted dumps, deletion records                     | Terraform                                                                                                          | No                       |
| Two `age` key pairs for the dumps                                                                                                                                                                      | Encryption of the backups                             | Public keys in the repository. The production private key stays with the owner, never in GitHub or the cluster     | Yes                      |
| App Store and Play: privacy answers, deletion address, reviewer account                                                                                                                                | Store review                                          | Texts in the repository, entered by hand                                                                           | Yes                      |

Locally, `pnpm worker up` starts a Keycloak from an exported realm with a seeded student and a stand-in for
Google and Apple. Agents need no real credential.

## Failure handling and observability

| Failure                               | Effect                                                                           | Recovery                                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| No network, our API down, sync paused | Edits wait on the device                                                         | By itself                                                                                        |
| Answer lost after the server accepted | The change is sent again                                                         | Recognised by its id                                                                             |
| App killed while applying an answer   | Nothing was applied                                                              | The page is asked again                                                                          |
| Keycloak down                         | No new sign-in. Signed-in devices work, and sync stops at the next token renewal | By itself. Nobody is signed out                                                                  |
| Redis lost                            | Web students sign in again                                                       | No data lost                                                                                     |
| Database restored                     | Every device downloads and compares, field by field                              | [D11](decisions/D11-restore-pause-versions.md)                                                   |
| Keycloak restored to an earlier day   | Some students may have an account with no login                                  | Their devices keep the data. No job ever deletes an account because its Keycloak user is missing |
| Account deletion interrupted          | Content is already gone. Keycloak user remains                                   | The job repeats, and an alert fires after an hour                                                |
| One bad record                        | Refused alone                                                                    | Support sees the count and the reason, never the text                                            |

**Metrics,** with no label that identifies a person: sync requests by outcome, platform and version group;
duration; changes by kind and result; full downloads by reason; accounts; age of the oldest unfinished
deletion; age of the last good dump; calendars deleted by the 365-day job.

**Logs:** one line per sync with request id, outcome, counts per kind, client version, duration, and a hashed
account reference.

**Alerts,** in the TimeCalendar folder:

| #   | Alert                              | Starts at                                               | Level  |
| --- | ---------------------------------- | ------------------------------------------------------- | ------ |
| 1   | Login page unreachable             | 5 minutes                                               | page   |
| 2   | Sync failing                       | Above 5% of errors for 15 minutes, 20 requests at least | ticket |
| 3   | Sync down                          | Above 50% for 10 minutes, 20 requests at least          | page   |
| 4   | Account deletion stuck             | Oldest above 1 hour                                     | ticket |
| 5   | Backup too old                     | Above 26 hours                                          | ticket |
| 6   | Records refused, or full downloads | Above a small floor for 30 minutes                      | ticket |

A pause on purpose is its own outcome and triggers no alert.

**The student sees** on the account screen the date of the last sync, the number of items with an edit waiting, the last
error, and a support code: the first 8 hexadecimal digits of the account id in capitals, written `0D52-1F3A`.

## Rollout and rollback

| Mechanism                                                                         | Purpose                                                                                 |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Three switches in `feature_flag` ([D11](decisions/D11-restore-pause-versions.md)) | Pause sync, hide sign-in, stop new accounts. Within a minute, without a release         |
| Minimum version for sync                                                          | Stops one bad app version without touching the others                                   |
| First version that may offer sign-in, in the public configuration                 | A version the stores reviewed without accounts never shows sign-in                      |
| Check of the queue in CI                                                          | No public build or update of the phone app exists while one write path avoids the queue |
| TestFlight and Play test groups                                                   | Only testers have the version with accounts, so no list of people is needed             |
| Staged release in both stores                                                     | Limits the first public days                                                            |

**Order imposed by compatibility:**

1. The server's tables and routes, switched off. The phone's tables and data moves, and the website's store.
2. The queue on the phone, with every write path through it, before any public build of 4.0.0.
3. Accounts and sync on preprod, for the phone and the website, once the code of sign-in and of the server is reviewed.
4. The setup of production, still switched off, then 4.0.0 in the stores, then sign-in offered on phones, then on the web. The web can
   be corrected in minutes, the phone cannot, so the phone's format is settled by tests before it ships.

**Rollback:**

- _Server:_ the previous image runs on the new tables, because migrations only add.
- _Phone, by update:_ every public version contains the same queue, from 4.0.0 on. The older code keeps remembering edits and sends them. A test in CI refuses an update that removes it.
- _Phone, by store:_ impossible. The switches and the minimum version do that job.
- _Whole feature:_ removal is announced. The server refuses new changes and keeps answering downloads for
  60 days, so that each device can hold a full copy. Signing out and deleting still work. Then the tables
  and the realm are removed. Phones keep everything they hold.

## Verification strategy

**The simulator is the main proof.** Several devices and a server run thousands of random scripts: edits on
two sides, lost answers, kills, restores of the server and of a phone, copied phones, app updates and
returns to an older version. After each script, all devices must hold the same data and no edit may have
disappeared without a listed reason. It runs the shipped client code. On a pull request the server is an
in-memory model. Every night it is the real server on Postgres.

- **The simulator is itself tested:** the 54 known bugs of the research are planted one by one, and each must be
  found. Random scripts alone missed 25 of them.
- The 79 hand-written scripts of the research are therefore permanent tests, including the copied phones.
- A failing random script is added as a permanent test with its fix.

| Level                               | What it proves                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Shared rules                        | One table of examples run by phone and web tests                                                                                      |
| Server on real Postgres             | Two devices at the same moment, a sync during a deletion, one account against another, everything switched off                        |
| Phone data layer on real SQLite     | Same transaction for an edit and its place in the queue. Every write to a synced table seen by test triggers has its row in the queue |
| Data moves                          | Old databases and text blocks, damaged ones included, moved twice, and after a return to an older version                             |
| Web in Chromium, Firefox and WebKit | Two tabs, an old tab, private window, sign-in against a local Keycloak                                                                |
| Devices                             | Sign-in and sign-out journeys. One script with two phones and a browser on the same account                                           |
| Load                                | 60 requests a second for 10 minutes, then 1,000 devices returning at once: 95% under 500 ms, import no slower                         |

**Rehearsed before anybody outside the team signs in:** restore of the database, restore with devices ahead,
a forgotten restore command, account deletion, deletion with Keycloak failing, a sign-in outage, sync
paused, load, and the return of the server to its previous version.

**An agent cannot prove** Apple's sheet and hidden addresses, the keychain after a reinstall or a move to a
new iPhone, an update from the live Flutter app, or real inboxes. Two sessions on real phones by the owner
cover them.

## Decision index

- D01: A small sync protocol of our own ([D01](decisions/D01-own-protocol.md))
- D02: The change made last wins, field by field, and a deletion wins over a change ([D02](decisions/D02-conflict-rules.md))
- D03: An edit and its place in the queue are saved together, by name ([D03](decisions/D03-device-memory.md))
- D04: Joining asks one question ([D04](decisions/D04-joining-and-leaving.md))
- D05: Subscriptions and shared calendars ([D05](decisions/D05-calendars.md))
- D06: Finding a class again ([D06](decisions/D06-class-identity.md))
- D07: Sign-in ([D07](decisions/D07-identity.md))
- D08: Web session and storage ([D08](decisions/D08-web-session-and-storage.md))
- D09: Shared rules and web parity ([D09](decisions/D09-shared-rules-and-web-parity.md))
- D10: Privacy, deletion and retention ([D10](decisions/D10-privacy-deletion-retention.md))
- D11: Restore, pause and versions ([D11](decisions/D11-restore-pause-versions.md))
- D12: Where the account appears ([D12](decisions/D12-where-the-account-appears.md))

Every known situation and our position on it: [edge-cases.md](edge-cases.md). Every state and text:
[screens.md](screens.md).

## Open risks

| Risk                                                                                                                                                                                                                                                                          | What reduces it                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google and Apple were tested with stand-ins only                                                                                                                                                                                                                              | The screens are built against stand-ins with the same settings, and nothing opens before the proof on preprod with real credentials. Email and password alone is an acceptable opening |
| The Apple extension could block a Keycloak upgrade for every product                                                                                                                                                                                                          | It is used unmodified. If it falls behind, Apple sign-in is switched off, not the upgrade: the provider is first removed from the realms by Terraform, then the file from the image    |
| A rare script where devices disagree                                                                                                                                                                                                                                          | Nightly runs. Two consecutive weeks without a new failure before opening                                                                                                               |
| The shared Postgres cluster runs an old version                                                                                                                                                                                                                               | The owner plans its move to the latest version as a project of its own. For our backups, the version is one value to change                                                            |
| Calendars whose classes have random ids                                                                                                                                                                                                                                       | Counted on a sample of production calendars on 2026-12-23: well below the limit of [D06](decisions/D06-class-identity.md)                                                              |
| The queue and the winning rule never ran on a real phone, and four details have no prototype: one request that both sends and downloads, the discarded text sent to every device, the repair field by field after one or several restores, and the memory of merged calendars | They are written first in their tickets, and no version is public before the random scripts pass on the real server                                                                    |
| An app without the queue on a phone that syncs would lose edits silently                                                                                                                                                                                                      | 4.0.0, the first public version, contains the queue, and CI refuses a public build or update while one write path avoids it                                                            |
| Parts built at the same time read a rule in two ways                                                                                                                                                                                                                          | One contract with example messages that both sides run, then a ticket that joins them and passes the random scripts                                                                    |
| Nightly device tests have failed since mid-November                                                                                                                                                                                                                           | Repaired in [Before version 4](../v4-launch/README.md). E01 is not finished until five nights pass                                                                                     |

## Approval

- Design, with `screens.md` and `edge-cases.md`: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence body sha256 of the three files `13509bcf3cca`
- Design, amendment of `edge-cases.md` (cases 26 and 28): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-gate-roadmap-r1, round 1), 2026-12-23, verdict `approve_with_edits`, edits applied;
  mandate: "auto until the roadmap is approved"; evidence body sha256 of the three files `520f2b5c967f`
- Design, amendment (built and opened before 4.0.0, dates of an account, table of minimum versions): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- Design, amendment (what reading the Apple token needs, and the check of the second token): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-ops-1-advisor-D07-audience-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  all edits applied; mandate: "auto until the end"; evidence local commit `6598d4b5` and #743 at `dd0f24df`
- Design, amendment (the messages and rules of the sync contract, after its review): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-contract-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence #741 at `0920a76a`
- Design, amendment (a calendar that the server no longer has is added again with a link): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-calendar-link-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `61ee4093` and #789
- Design, amendment (a position is saved only when everything up to it was read): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-simulator-findings-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `5a97ef2c` in #780
