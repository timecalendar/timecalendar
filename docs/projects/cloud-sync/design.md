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

| Part | Responsibility | Where |
| --- | --- | --- |
| `client-core` | Rules shared by phone and web, and the sync client itself. No storage and no network ([D09](decisions/D09-shared-rules-and-web-parity.md)) | `client-core/` |
| Phone storage adapter, runner | Remembers edits, applies answers in one transaction, decides when to sync ([D03](decisions/D03-device-memory.md)) | `mobile/src/features/sync/` |
| Phone session | The only code that reads or refreshes a token ([D07](decisions/D07-identity.md)) | `mobile/src/features/account/` |
| Web storage adapter | The same, on IndexedDB or in memory ([D08](decisions/D08-web-session-and-storage.md)) | `web/src/modules/sync/` |
| Web session | Cookie, tokens in Redis, forwarding of account calls | server side of `web/` |
| `account` module | Start, read, delete an account, sign out other devices, clean-up jobs | `server/src/modules/account/` |
| `sync` module | The endpoint, one definition per kind of data, calendar links | `server/src/modules/sync/` |
| `client-configuration` module | Switches and minimum versions ([D11](decisions/D11-restore-pause-versions.md)) | `server/src/modules/client-configuration/` |
| Realm, sender domain, alerts, backups | Written as code | platform repository |

**When a device syncs:** at start, right after joining, at each return to the front, two seconds after an edit, when
the network returns, on pull to refresh, and once when the app is left with something unsent. Every return to the front
checks, except within two seconds of the last answer: the check then waits for the end of these two seconds. An
account with nothing new costs one light read. One request runs at a time. There is no background task:
an edit made offline waits on the phone until the app is opened again.

## Data and contracts

### On the server

| Table | Holds | Notes |
| --- | --- | --- |
| `account` | Own random id, issuer, subject, `epoch`, list of restores, `version`, stored size, creation date, date of last use, date of the warning for an unused account, date it was blocked by support | Unique on issuer and subject. No name, email or school |
| `closed_account` | Id of a deleted account, issuer, subject, date, and the dates when the deletion record was written and the login erased | Not linked to `account`, so that deleting an account really deletes its row. Issuer and subject are erased a day after the deletion is complete, the id and the date after 400 days ([D10](decisions/D10-privacy-deletion-retention.md)) |
| `sync_record` | Account, kind, record id, version, fields as JSON, version and typing time of each field, `deleted_at` | Primary key on account, kind and id. Index on account and version. Also holds the marker of a deleted id, even one the server never knew, and of a calendar id that was merged into another. Erased with the account |
| `account_calendar` | Account, subscription id, `calendar_id`, address key | Foreign keys to both. One live row per account and address key ([D05](decisions/D05-calendars.md)) |
| `sync_accepted` | Account, change id, result without any text, date, and what the change really wrote: `kind`, `record`, and the version of each field | Lets a repeated change return its first result, and says what the change that replaces it had seen. The record is the one written: for a merged calendar, the one that stays. Also holds the ids a change replaced, which wrote nothing. Kept 180 days |
| `client_version_limit` | One row for sync, one for sign-in and one for events that repeat: the lowest version of the phone app allowed | Read with the switches, so a change applies within a minute. No row means no limit. `feature_flag` holds only yes or no |

`version` on `account` is the counter. The address key is a hash of the cleaned address, the school and
the import settings, so no copy of a school address enters an account table.

### The six kinds

| Kind | Record id | Fields, those needed at creation in bold |
| --- | --- | --- |
| `calendar` | Subscription id, made on the device | **`name`**, **`visible`**, `color`. Creating one also needs `link`, the token of the school calendar. It is a proof, checked and never stored in the record. A calendar that the server no longer has, or that stopped, gets a new one with `link` too |
| `subject` | Title key, or its fingerprint when it is long | **`rawTitle`**, `title`, `color`, `emoji`, `note`, `exam`, `hidden` |
| `classMark` | Fingerprint of the class as it was when marked ([D06](decisions/D06-class-identity.md)) | `class` (set once, absent only when the mark is known by an id alone), `hidden`, `exam` |
| `personalEvent` | Existing id | **`title`**, **`color`**, **`time`** (start and end together), `location`, `description`, `exam`, `repeat`, `partOf` |
| `task` | Existing id | **`owner`**, **`text`**, `done`, `position` |
| `dateMark` | Made from the name of the date | **`date`** (set once), **`hidden`** |

Exam marks are not a kind: they are the `exam` field of a subject, of a class or of a personal event.
Subjects and class marks are emptied, never deleted, and so is the mark of a date. A subject with a blank title has no record.
`repeat`, `partOf` and `dateMark` came with format 2. [Repeating events](../repeating-events/design.md) says what they mean.

| Value | Form |
| --- | --- |
| `exam` | `"yes"`, `"no"`, or null for automatic |
| `hidden` | true, false or null. Never null on the mark of a date |
| `visible`, `done` | true or false |
| `color` | `#RRGGBB`. Null on a calendar and a subject only |
| `time` | `{ "startsAt", "endsAt" }`, ISO instants in UTC |
| `class` | The copy of the class: `uid`, `title`, `titleKey`, `start`, `end`, `location`, `calendarId`, `hadTwin` |
| `owner` | `{ "class": … }` with the same copy, `{ "personalEvent": "<id>" }`, or `{ "classId": "<id>" }` for a task from before copies existed, whose class was already gone. That id is cleaned as for the mark of such a class, and has 1 to 512 bytes. It never finds a class. The task is listed without a name, and attaching it replaces the whole `owner` |
| `repeat` | The rule of an event that repeats: `from`, `shift`, `every`, `unit`, `weekdays`, `until`, `zone`, all of them and nothing else, or null |
| `partOf`, `date` | The name of a date: `{ "event": "<id>", "day": "2026-10-15" }`, and nothing else. `partOf` can be null |
| `position` | 1 to 128 characters among `0-9A-Za-z`, compared byte by byte, then by record id |
| `title`, `emoji`, `note` of a subject, `location`, `description` | Text or null |
| Every other text | Never null. Empty is a value |

**In a record, an absent field means "never set" and `null` means "cleared".** The difference decides
what may be filled when joining.

**Limits.** Checked on the device first, enforced by the server, compared by a test.

| Limit | Value |
| --- | --- |
| Calendars per account | 30 |
| Live records per account | 10,000, and 50,000 with deletion markers |
| Stored text per account | 20 MB, about 40 times a typical student. A full account refuses new records, never a deletion, and takes edits up to 40 MB |
| One record | 64 kB (1 kB is 1,024 bytes) |
| One request, one answer page | 1 MB |
| Requests per account | 60 a minute for sync, and 60 to read the account. 10 to start it, to delete it, to end the other sessions, and to match calendars |
| Tokens in one request for matching calendars | 100 |
| Ids in `replaces` | The server reads the last 500. More are never refused |
| Ids in `tasks` | The server reads the first 500. More are never refused |
| Ids in one request, of changes and in their `replaces` | 5,000. The server applies the first changes, and the others wait for the next request, as when a page is full |
| Record id | 1 to 512 bytes in UTF-8 |
| What the student types on one line: title, place, calendar name, subject name | 500 characters. A screen may accept less, never more |
| Emoji | 32 characters |
| Task | 2,000 characters |
| Note, description | 10,000 characters |
| What the school writes: `rawTitle`, and the title and place inside a class copy | 2,000 characters. Real titles reach 1,258 |

Text is cleaned before it is stored: characters Postgres cannot hold are removed, broken emoji halves are
removed, accents take one standard form. Lengths are then counted in Unicode code points. A text is refused when too
long, never cut.

**No subject is left out because of its title.** A key longer than 512 bytes is replaced, as record id, by `sha256:` and
the 64 hexadecimal digits of its SHA-256. The device finds the key again from `rawTitle`. The id of a mark is always a
fingerprint. Only a class whose own id is longer than 512 bytes cannot be marked ([D06](decisions/D06-class-identity.md)).

### Routes

| Route | Does |
| --- | --- |
| `GET /v1/client-configuration` | Public. Switches, minimum versions |
| `GET /v1/account` | Says who signed in (`person`), and whether an account exists: none, open, or closed. Also answers during a pause and for a blocked account: deleting needs this id |
| `POST /v1/account` | Starts it, for the person named. Called only when the student confirms |
| `POST /v1/account/calendar-matches` | Receives calendar tokens, returns the subscriptions of this account that show the same calendars. Stores nothing |
| `POST /v1/sync` | Sends changes and returns what is new. With no changes and position zero, it is a plain download |
| `POST /v1/account/sign-out-others` | Ends every other session of this student in Keycloak, one by one. Phones and browsers stop at their next token renewal, within 5 minutes |
| `GET /v1/closed-accounts/{id}` | Public. Answers yes or no: was this account deleted? A device asks when its session was refused |
| `DELETE /v1/account` | Deletes ([D10](decisions/D10-privacy-deletion-retention.md)). The confirmation with Apple travels beside the session, and both must name the same person |
| `POST /v1/calendars/sync` | Public. Refreshes the calendars of the tokens it receives, and says for each token whether the server has its calendar. A calendar whose classes were never saved is left out of the calendars. `POST /calendars/sync` answers a bare array, the only answer that installed apps can read, and sends such a calendar without classes |
| `POST /v1/calendars/delete` | Exists today. Answers as before, and leaves the shared calendar in place ([D05](decisions/D05-calendars.md)) |

All are in the OpenAPI document, and both apps call them through the generated clients.

| Route | Request | Answer |
| --- | --- | --- |
| `GET /v1/client-configuration` | Header `TimeCalendar-Client` | `{ "sync": { "enabled", "minimumVersion" }, "signIn": { "offered", "minimumVersion" }, "newAccounts": { "enabled" }, "repeat": { "offered", "minimumVersion" } }`, kept for 60 seconds at most. A minimum version is null without a limit |
| `GET /v1/account` | | `{ "person", "status": "none", "open" or "closed", "account": { "id", "createdAt" } }`. `account` is null unless open |
| `POST /v1/account` | `{ "person" }`. Without it: `400` | The same, `open`. Repeating it gives the same account |
| `POST /v1/account/calendar-matches` | `{ "account", "tokens" }` | `{ "matches": [{ "token", "subscription" }] }`. A calendar the account does not have has no line |
| `POST /v1/account/sign-out-others` | `{ "account" }` | `{ "currentSessionKept": true }` |
| `DELETE /v1/account` | `{ "account", "appleConfirmation" }`: the access token of the second sign-in, or null | `{ "apple": "withdrawn", "failed" or "skipped" }` |
| `GET /v1/closed-accounts/{id}` | | `{ "closed": true or false }`. Also false for an id that never existed |

`person` is the first 32 hexadecimal digits of the SHA-256 of the issuer, a line break and the subject. The sheet shows an
address and keeps the `person` read with it. `POST /v1/account` for another person is `409 OTHER_ACCOUNT`, checked before `410`,
and nothing is read or created. The device also stops joining when one of these two answers names another person. `person` is never
logged. A phone does not keep it after joining. A browser that keeps an account keeps it beside that account and in the
readable cookie, to recognise the student who returns ([D08](decisions/D08-web-session-and-storage.md)). An account just
started may not be empty: another device may have filled it, so the device downloads it and compares as always.

**Every error** is `{ "statusCode": 409, "code": "OTHER_ACCOUNT", "message": "…" }`. The device reads `code` only. An
answer without this shape, or a code it does not know, means "try later".

| Status | `code` | When | The device |
| --- | --- | --- | --- |
| 400 | `INVALID_REQUEST` | A bug of the app | Tries later |
| 401 | `UNAUTHENTICATED` | Token absent or refused | Refreshes once, then waits |
| 404 | `ACCOUNT_NOT_STARTED` | Never confirmed, or the account named exists nowhere: a restore erased it, even when this login has started another account since, or deleted it | Asks nothing, waits. Offers to start again on the account screen |
| 409 | `OTHER_ACCOUNT` | The account named exists and is not the one of the session, for example in an old browser tab | Sends nothing more, empties this tab for good, and erases nothing stored. The tab starts again when the student loads it. While joining: stops, erases nothing, and leaves the session, which is the other person's |
| 409 | `OTHER_PERSON` | Deletion: Apple confirmed for somebody else | Asks again |
| 410 | `ACCOUNT_DELETED` | The account named was the one of this login, and it was deleted. `POST /v1/account` names no account: there, the login is closed | Signs out. A phone keeps the data, a browser removes it. From `POST /v1/account`: joining stops, and nothing is erased |
| 413 | `TOO_LARGE` | The request is above 1 MB | Sends half |
| 426 | `UPDATE_REQUIRED` | Version too old for sync | Stops syncing, says so |
| 429 | `TOO_MANY_REQUESTS` | Too many in a minute | Waits for the time in `Retry-After` |
| 503 | `SYNC_PAUSED` | Sync is off, or support blocked this account. Never from `GET /v1/account`, signing out or deleting | Tries later |
| 503 | `NEW_ACCOUNTS_PAUSED` | Starting an account while new ones are paused | Says that it is unavailable |
| 503 | `NOT_OFFERED` | The route has no code yet. Nothing changes | Tries later |

"Tries later" waits longer each time, with a random part.

### One sync

```http
POST /v1/sync
TimeCalendar-Client: TimeCalendar/4.0.0 (ios; build=57; channel=production; sync=1)
```

```json
{
  "account": "0d521f3a-6c1e-4b7a-9f20-3c5d7e9a1b02", "epoch": "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
  "position": 4210, "sentAt": "2026-10-04T09:12:31Z", "format": 1,
  "changes": [
    { "id": "cccc0002-0000-4000-8000-000000000002", "kind": "personalEvent",
      "record": "eeee0001-0000-4000-8000-000000000001", "at": "2026-10-04T08:55:02Z", "seen": 4198,
      "replaces": ["cccc0001-0000-4000-8000-000000000001"], "set": { "title": "Dentiste, contrôle" } },
    { "id": "cccc0003-0000-4000-8000-000000000003", "kind": "personalEvent",
      "record": "eeee0001-0000-4000-8000-000000000001", "at": "2026-10-04T08:55:02Z", "seen": 4198,
      "set": { "location": null } },
    { "id": "cccc0004-0000-4000-8000-000000000004", "kind": "task",
      "record": "aaaa0001-0000-4000-8000-000000000001", "at": "2026-10-04T08:56:40Z", "seen": 4205, "delete": true }
  ]
}
```

```json
{
  "epoch": "6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f", "restart": false, "restores": null,
  "results": [
    { "id": "cccc0002-0000-4000-8000-000000000002", "status": "ok", "version": 4212 },
    { "id": "cccc0003-0000-4000-8000-000000000003", "status": "ok", "version": 4213 },
    { "id": "cccc0004-0000-4000-8000-000000000004", "status": "ok", "version": 4214 }
  ],
  "records": [
    { "kind": "subject", "record": "algèbre linéaire", "version": 4211,
      "fields": { "rawTitle": "Algèbre linéaire", "color": "#2F6FED" } },
    { "kind": "personalEvent", "record": "eeee0001-0000-4000-8000-000000000001", "version": 4213,
      "fields": { "title": "Dentiste, contrôle", "color": "#2F6FED", "location": null,
        "time": { "startsAt": "2026-10-20T13:00:00Z", "endsAt": "2026-10-20T13:30:00Z" } } },
    { "kind": "task", "record": "aaaa0001-0000-4000-8000-000000000001", "version": 4214, "deleted": true,
      "discarded": { "owner": { "personalEvent": "eeee0001-0000-4000-8000-000000000001" },
        "text": "Apporter la carte Vitale", "done": false, "position": "V" },
      "discardedVersions": { "owner": 4100, "text": 4207, "done": 4100, "position": 4100 } }
  ],
  "position": 4214, "more": false, "count": 2
}
```

`client-core/examples/sync.json` holds these two messages and an example of every case below. A test compares both.

**The request**

- `epoch` is null only with `position` 0, in a download from the start.
- `at` is always there, null for a repair. `replaces` is optional and lists the oldest ids first. An edit never names a
  creation that waits, and names a finished one only after a merge (below).
- A change carries `set` or `"delete": true`. The creation of a calendar carries `link` beside `set`.
  The deletion of a task carries `"withEvent": true` when the student deleted its event and not the task itself (see
  Deletions). The server ignores it on any other change.
  The deletion of an event carries `tasks`, the ids of the tasks that the device showed on it, also when there are none.
  The server reads the first 500. A task of the event that is not in the list counts as not seen. Without the list, only
  `seen` decides. The list is never a reason to refuse the change, and the server ignores it on any other change.
- A change of a calendar that the account already has may carry `link` too: this is how a student adds again a calendar that
  the server no longer has, or gives a new link to one that stopped. The server uses it only when it no longer has the
  calendar behind this subscription, or when that calendar stopped (its refresh failed for 5 days, on 3 different days, with
  no success since) and the new one did not, and the token finds one. The new calendar then takes its place, the record gets a new version even when no field wins, and the answer is
  `ok`, with `older` for the fields where the value of the account stays. In every other case the link is ignored and the
  fields are decided as usual. It is never a reason to refuse the change.
- If the account already has the new calendar under another subscription, the answer is `merged`, as for a creation. This
  subscription ends, and its marker names the one that stays, which receives the fields it never had.
- A creation is a `set` with the needed fields, for a record the server does not know. Without them it is refused as
  `incomplete`: the device sends the whole item, and shows nothing.
- The changes that wait on a new item go right after its creation, in the same request, so that the account takes both
  together unless the message is full.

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
  Its `name` is the shared one, empty for a calendar imported in an account. Every screen shows the name of the
  subscription, Activity included.
- A deleted record has `"deleted": true` in place of `fields`, and may have `discarded`. A calendar that was merged has
  `mergedInto`, the id that stays.

The server, in one transaction:

1. checks the switch, the minimum version, the token, the size;
2. finds the account of the token. When it is not the open `account` named in the request, the answer is about the one
   named: `410 ACCOUNT_DELETED` only if it was the account of this login and was deleted, `409 OTHER_ACCOUNT` if it exists
   otherwise, open or deleted, and `404 ACCOUNT_NOT_STARTED` if it exists nowhere, even when this login has deleted another
   account. Nothing is read or written;
3. compares the epoch, and the position with the counter. If the epoch differs or the position is ahead, applies
   nothing and answers `restart` ([D11](decisions/D11-restore-pause-versions.md)). For a position ahead, it first gives the
   account a new epoch;
4. with nothing to send and nothing new, answers here, without a lock;
5. locks the account row, and repeats steps 2 and 3 on the locked row;
6. when the records above the position of the device do not fit in one page, answers the first page and applies nothing;
7. else applies the changes in order ([D02](decisions/D02-conflict-rules.md)), giving each changed record the next version.
   It skips those already accepted, remembers the new ones, and stops when the page is full or at 5,000 ids;
8. reads the records of the page, while it still holds the lock. The first page of a
   download from position zero also carries the list of restores.
   The last page carries `count`, the number of live records of the account.

| `status` of a change | Meaning | With |
| --- | --- | --- |
| `ok` | Applied, or already applied before. Deleting what is already deleted is `ok` too | `version`. `older`, the names of the fields where the value of the account stays. `refused`, the optional fields left out of a creation |
| `older` | Changed later elsewhere, and that value stays. Also the deletion of a task with `withEvent`, when another device moved the task later: nothing is deleted | `version` of that value. `refused`, if any |
| `gone` | The item is deleted. The device offers the text back. When the account still has the item, `gone` speaks only of the change that it names: that change leaves, its text is offered unless the item still shows it, and the item with its other waiting changes stays | `version` of the deletion |
| `merged` | This calendar is already in the account. When it was created or added again, the fields the account never had were filled from this one. An edit applied nothing | `into`, the id that stays. `older` and `refused`, as with `ok` |
| `refused` | Nothing was applied | `refused`, a list of `{ "field", "reason" }`. `field` is null for the whole item. A refused creation gives every reason, the one of the whole item first |

| `reason` | Meaning |
| --- | --- |
| `too_long`, `invalid` | The text, or the form of the value. A device reads a reason it does not know as `invalid` |
| `unknown_field`, `unknown_kind` | From an app newer than the server |
| `not_deletable` | A subject or a class mark |
| `incomplete` | A record the server does not know, without the needed fields |
| `calendar_not_found` | Creation only. The link is wrong, or the server no longer has the calendar |
| `too_many_calendars`, `account_full`, `record_too_large` | A limit above |

One change carries one field. Only the creation of an item carries several: its valid fields are applied, and the
others are refused by name. When the item exists already, each field is decided alone, and the result is `older` only if
none was applied and no link was used. The fields applied by one change share one version.

A repeated change receives its first result, with `older` and `refused`, and the item as it is now. The ids that a change
replaced are remembered too, as changes that wrote nothing: `older`, or `gone` when a deletion replaced them or when the
change that replaced them was itself answered `gone`, never `ok`. A refused change is not remembered: sent again, it is
decided again.

**Deletions**

- `discarded` is the whole item as it was. It accompanies a deletion that threw away a text the deleting device had
  not seen: the `text` of a task, or the `title`, `time`, `location`, `description` or `repeat` of an event
  ([D02](decisions/D02-conflict-rules.md)). An event and its tasks count together: one such text among them, a task
  moved to the event since the device last looked, or a task that is not in `tasks`, and the event and every task deleted
  with it all carry `discarded`. A
  move does not count when the task is deleted by its own id. Every device receives it with the deletion. It disappears
  with the text of the item, after 30 days.
- `discardedVersions` comes with `discarded`: for each field, the version it was written with. A field written by the change
  that deletes the item, as in a move to a deleted event, has the version of the marker.
- Deleting an event deletes the tasks the account has for it: the event first, then each task by id, each with its own version.
  The device sends one deletion, the one of the event. Its `replaces` holds the ids waiting on the event and on its tasks.
  Its `tasks` names the tasks that the device showed on the event, also when there are none. A device may have read that a
  task is there and not show it: its own change of that task hides it, or its tables were emptied.
  A task that moved to this event is still on another one for the account until the account takes that move. Before that, the
  device deletes it by its own id too, with its own `seen`, also when the creation of the task waits: that creation may have
  arrived, and only its answer be lost. For a task that the account never had, this leaves a marker.
  This deletion carries `withEvent`, and its `at` is the time of that move. When the account has an `owner` that this
  device had not seen, and that was typed after that move, the task is not deleted. The answer is `older`, with the task
  as it is, and the task stays there on every device. In every other case it is a deletion like any other. A task that the
  student deletes itself never carries `withEvent`.
  The queue keeps only the latest move of a task, which can be behind the deletion of the event that the task left. So in a
  request, the waiting move of a task to a class, or to an event without a waiting deletion, goes before the first deletion of
  an event: otherwise the account would delete the task with the event it left. Nothing else changes place: the deletions keep
  their order, a move stays behind the creation of its task when that waits, and a move to an event whose deletion waits stays
  where it is. This last case needs a second tab or an old undo: when the account still has the task on another event deleted
  in the same request, the task is deleted with that event. Its screen did not show the task, so `tasks` does not name
  it, and the task is offered back on every device.
- A task created on a deleted event is `gone`, and receives a marker. A task moved to a deleted event is `gone` too, when
  the `owner` of the change wins. Its marker carries `discarded`: the whole task, with the fields of the change that win.
  When `owner` loses, the change is an edit like any other.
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

A refused text stays on screen with its reason, and is not sent again until it is edited. One case differs: a refused
creation of an item that the account has by now, because another device gave it. The creation is over, whatever refused
it: a lost calendar, a full account, an item too large. The device drops its refusal as soon as the account sends that
item, and sends once, each with its own time, the values that were refused only because of it. One that is refused again,
alone, stays refused like any other. A restore of the server can also bring back a calendar refused as
`calendar_not_found`. The device does not send it again by itself. It stays there, listed as not in the account, until
the student changes its name, its colour or its visibility: this sends it with everything that was refused because of
it. When the account has the item and the device has no link for it, a whole
comparison ends every waiting creation of that calendar. Its values become edits with their own times. The answers
other than 200 are in [Routes](#routes).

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
- A task whose move to a deleted event is not accepted yet does not go with this event, because the account still has it
  elsewhere. It stays with its rows until the account answers: `gone`, and it is offered, or `older`, and it is where the
  account has it. After a restore, or in another account, the event may be unknown. The account then takes the task, which
  stays under "Tâches sans cours" (edge case 124). Until then it is under "Tâches sans cours". A task that the same page
  brings on another event stays too. A new task that was moved waits in the same way while its creation has no answer,
  because the account may have it on its first event. If that creation is refused later, the task stays on the screen with
  the reason. A task whose creation is already refused when the deletion arrives, also in the same answer, goes with the
  event at once. So does a task created on the deleted event and never moved. But a task that the same page brings on another
  event always stays, whatever waits here. Downloading everything does not wait, because it says whether the account has the
  task.
- When the student deletes the event on this device, an open offer of one of its tasks becomes the offer of the event with all
  its tasks, in the transaction of that edit, before the event is removed.
- `deletedHere` says that this device deleted the item, which chooses the sentence. It is read before the row of the deletion is
  dropped from the queue.
- [Restaurer] sends changes with `at` null and `seen` 0, under the ids of D02: it only fills, so an edit made after another
  device restored stays.
- So a text that is brought back may lose too: another device brought back another text of the item first. With an account,
  [Restaurer] therefore keeps the line and marks it `restored`, once all its texts are on the screen. Such a line is `closed`
  too, and is in no list and no count: its item is what waits, and counts once. When a text comes back beside another
  one, its line takes the id that the text came back from, so a later version of the app still finds it.
- When the account keeps another text, the one that lost gets a line of its own, open, with 30 new days, also when the student
  had closed the first line. A deletion always leaves before what the student did after it. So a text that is brought back
  while the deletion of its item still waits is thrown away by that deletion, and is offered again as it was last typed, in
  an open line. The rest of the line goes once this device has read what the account keeps for each of its items. An answer
  alone is not enough, because the text that stays may come on a later page.
- It also gets that line when its item is deleted before this device knows that the text lost: this device deletes the event
  that another one moved the task to, or another device deletes the item while the answer is lost. Such a deletion only brings
  the text that the account kept. The answer names the fields that the account did not take, also when both texts were the
  same. So the student may see one line too many, for a text that they deleted on another device, or, as the hour of an event
  counts as a text, with a title that they rewrote.
- Until the event is gone, the screen shows the item as it was. What the account has of it only says that a text was replaced,
  never that a text is on the screen: a line does not close for it.
- A text that the student rewrote or deleted after [Restaurer] is not offered again, unless a later deletion opens its line, as
  below. Another text of the same item that they did not touch still is. A refusal changes nothing: the text is on the screen,
  marked as refused.
- When a part cannot come back, because another device already wrote it, the line is closed and stays listed. Without an
  account nobody answers, and [Restaurer] ends the line at once.
- A deletion that adds to a `restored` line, or moves it, makes it an ordinary line again, open and with 30 new days, because
  the student did not close it. It stays closed only when it moves onto a line that the student closed. The engine does not look
  at the item then, so the student may see one line too many, for a text that is back on the screen or that they deleted since.
- A line that waits for the account is touched only for its own item, never for the work of another line. It is not merged,
  replaced or dropped for another one, and it says nothing about what the student could read. When the same text needs a line
  meanwhile (it is thrown away, it loses, it was typed here again, or its open line makes room for a newer text), it gets one
  more line, with an id made from the id of the first. The student may see one line too many. Another device, where no line
  waits, gives it the usual id: when both bring it back, the student has it twice.
- A text that loses while an open line says it already has 30 new days in that line, because it was on the screen until now.
  When the item of that line is back with another text, the line closes by itself, so the text gets one more line, open.
- A line never loses its text to a newer one, with one exception (D02, loss 10). An item that is offered may live again, then be
  deleted once more with another text. The newer text takes the line, and the earlier one moves to a line of its own, open or
  closed as it was, with the date of its first offer. Its id is made from its texts, so it is the same on every device that holds
  the same texts. A text that a restore took, and that this device still shows or sends back, gets such a line too. When an
  earlier text is thrown away once more, it takes the line of the item again, open and with 30 new days, and the other one moves
  aside. A line of that text that waits for the account stays.
- When a text typed here waits and the deletion brings another text for the same field, the device compares
  `discardedVersions` with the `seen` of its row. Not above: only the text typed here is offered. Above, or without a
  version: both are. The text of the account takes the line of the item, with the tasks of the event. The one typed here
  goes beside it, with an id made from its texts, or is one more task in the line of its event. A field that is not a
  text stays in the line of the item. Downloading everything follows the same rule. A text that was cleared here
  counts as typed: it replaces the one that this device had received, and no other, and never opens a line.
- The deletion carries the whole item, so a line holds the values of one text only: a note that this device was giving back is
  in the line of its own text, never under another title. When one text is the other one and something more, one line shows both.
  Two values that look the same to a student (an accent, an instant, an empty text and none) are one text, with one id.
- The tasks of the event stay in the line of the event. An earlier text of a task is one more task there, also when the line of
  a task joins it. A line that receives a text it never offered opens again, and starts its 30 days again. A deletion that threw
  no text away changes no line. Only a task that comes on a later page joins it all the same: nothing says then what the page
  before held.
- After a restore, a task may be in the line of its event and be deleted alone with the same text. It then also has a line of
  its own: the student sees it twice, and loses nothing.
- When two devices bring the same event back, and one of them does not have the last version of a task yet, the task may be
  there twice in the event: once as each device brought it back. Nothing is lost, and the student deletes one of them.
- The line closes by itself only when every task of the offer exists in the restored event. A task that arrives after the restore
  is created there, but only offered while the student's deletion of it under that id still waits here. When the line is
  closed, the task joins it, and a text that was never offered opens it.
- An event or a task that was brought back already may be thrown away again with another text, which nobody has read. The line
  would close at once, so this text has a line of its own, open. [Restaurer] puts a task in its own event, or in the one that
  is back when its own is gone.
- A task that joins an event that is back keeps its line until this device has read what the account keeps. Another device may
  have sent another text of it first, and that one stays: the text that lost then has a line of its own. A refusal does not
  end the line: the refused text is sent again later, whole or one field at a time, and may lose then. So the line stays its
  30 days, or until the student closes it, and the text is shown twice meanwhile: on the screen, marked as refused, and in the
  line. After these 30 days an open line ends, and nothing more is owed (D02, loss 15). A `restored` line is in no list, so it
  stays as long as its text is refused: when that text loses, the line starts its 30 days then. When the student presses
  [Restaurer] while this same text is being sent already, the line becomes `restored`. A line that the student closed stays
  closed, whatever the account answers, also when the line moves to another event, unless they press [Restaurer] on it.
- The student may also bring back the same text from another line, or only a part of a line may come back. When that text leaves
  the screen before the account has it, it can stay in the closed line. Nothing announces it again: it is under "Textes
  supprimés" until the 30 days of that line end. When these 30 days end before the account has answered, and only a part of the
  line had come back, that text is gone.
- Offers follow the data of the device, not the account. When the account ends on a phone or tablet, the engine erases the
  queue and the download, and leaves the offers, open and closed. `start` ends them 30 days after `offeredAt`, with or
  without an account. Only an open or a `restored` line whose own text is waiting to be sent, or a `restored` one whose text
  was refused, stays longer: when this text loses, the line starts its 30 days then. One exception (D02, loss 15): a line
  that a deletion made an ordinary one again after [Restaurer] does not know the copy that waits. It ends after its 30 days,
  and does not start them again when the text of that copy loses. A closed line does not wait, and neither does an open line
  whose text was changed since. A `restored` line does wait until the account has answered about its items. A device that
  signed out and kept its data still holds the queue, and sends it when the student comes back: its line waits too.
  [Restaurer] and [Fermer] work without an account: the item is created on the device, nothing is queued, and it enters the
  next account like any other item.
- At a join, the offers stay only when the stored person is the one who joins. Otherwise the transaction of the join
  drops them, whatever the answer. The engine decides this before it calls the comparison, which receives
  only the offers that stay. An offer opens no sheet and changes no count.

**Signing out confirms the list that was shown.** Before erasing, the engine compares the revision of that list with the
present one. When it differs and something is still not in the account, it shows the new list and erases nothing. The erase
uses the revision just read, so an edit made meanwhile starts it again. Putting back the copy set aside erases the queue and
the offers too, and follows the same rule. `JoiningSheet.replaces` is the copy that [Ne pas ajouter] would replace. It is
null when there is none, or when the device holds nothing. `JoiningSheet.notKept` lists the values typed
here that differ from the account when an older copy is already there. It is empty when a copy will hold them. It is never
stored. When it changes under the sheet, the engine asks again. When only an emptied item is left under a sheet that named
no copy, a refusal adds nothing and the older copy stays.
`signedOut` and `accountDeleted` say whether a copy is there.

"Not in the account" is what the queue holds, and every text thrown away that the device still offers. A closed line counts
too, but not a `restored` one: the engine closes some by itself, and the entry can still be restored. An offer is one item, and an item in two lists
counts once. "Keep" erases no offer, so its warning leaves them out. In three cases the account may lack what was sent
before, so every item of the device is listed too: a restore erased the account, a restore was seen and its comparison is
not done, or the account was deleted elsewhere. One item too many is better than one too few. A deletion that waits is
listed too, unless there is no account left where its item could come back.

Step 5 is the only repair. It runs after a first sign-in, an update that raises the sync format, another
`epoch`, a position above the account's counter, and a `count` that differs. A difference that is still there
after one comparison is reported in the metrics and is not tried again until something changes.

### Moving existing data on the phone

Migrations only add. Four things move, once, at the first start of the version that needs them. They
need no account. Students of the Flutter app go through them once, inside the update to 4.0.0:

1. Hidden classes and exam marks go from blocks of text to rows. The import remembers the source text
   and applies only differences, so a phone that returns to an older version with the
   same data ([Rollout and rollback](#rollout-and-rollback)) and comes back loses nothing.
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
- A field keeps its meaning for ever: its type, its parts, its words, whether it can be emptied, and whether a creation
  needs it. A new shape, part or word is a new optional field, or a new kind. The version that adds it goes on writing
  the old field with a value that an older version can show, and its design says what counts when an older version
  changes the old field alone. The way an id is computed never changes either.
- A device that brings back a deleted item in the same account gives the new one everything it had received, also what
  it does not know. So a new field must stay right on a copy of its item under another id.
- A new field or kind that names another item by its id says what happens when an older version gave that item
  another id: after an undo, a text brought back, or a joining. The older version cannot change the name. Each
  new format also adds the version before it, with its frozen lists, to the simulator (`apps.ts`).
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

| Item | Used for | Managed by | Needs a person |
| --- | --- | --- | --- |
| Keycloak 26.8.4 image with the Apple extension and the login theme | Sign-in | Keycloak and platform repositories | No |
| Realms `timecalendarpreprod` and `timecalendarproduction` | Sign-in | Terraform, `app-realm` module extended with session lengths, refresh rules, language, Apple, a public phone client | No |
| Host `sso.timecalendar.app` | Login address | Terraform and ingress | No |
| Google Cloud, one project per environment, one web client each | Google sign-in | Project by Terraform. Client and branding in the console | Yes |
| Google brand verification | Our name on Google's page | Console | Yes, 2 to 3 working days |
| Apple App ID capability, two Services IDs, one key | Apple sign-in and withdrawal | Apple console | Yes |
| Apple private relay sender | Mail to hidden addresses | Apple console | Yes |
| Amazon SES domain `mail.timecalendar.app`, sender `noreply@` | Verification and reset mail | Terraform. The SMTP key is made by hand | Yes |
| Keycloak feature `identity-brokering-api:v2`, `store_token` on the Apple provider, permission of the client `account-deletion` to read it, and its name in the audience of the students' access tokens | Reading the fresh Apple token in order to withdraw it | Image and Terraform | No |
| The same Apple key, in the server's secret | Signing the withdrawal request to Apple | Sealed by a workflow | No |
| Secret of the `account-deletion` client | Deleting the Keycloak user, ending other sessions | Sealed by a workflow, seen by nobody | No |
| Secret of the `app` web client, key that encrypts web sessions | Web sign-in | Sealed by a workflow | No |
| Key that hashes accounts in the deletion record | Deletion proof | Sealed by a workflow | No |
| Four buckets at Cloudflare R2: for preprod and for production, one with 30 day expiry and one with 40 day expiry. One key opens one bucket | Encrypted dumps, deletion records | Terraform | No |
| Two `age` key pairs for the dumps | Encryption of the backups | Public keys in the repository. The production private key stays with the owner, never in GitHub or the cluster | Yes |
| App Store and Play: privacy answers, deletion address, reviewer account | Store review | Texts in the repository, entered by hand | Yes |

Locally, `pnpm worker up` starts a Keycloak from an exported realm with a seeded student and a stand-in for
Google and Apple. Agents need no real credential.

## Failure handling and observability

| Failure | Effect | Recovery |
| --- | --- | --- |
| No network, our API down, sync paused | Edits wait on the device | By itself |
| Answer lost after the server accepted | The change is sent again | Recognised by its id |
| App killed while applying an answer | Nothing was applied | The page is asked again |
| Keycloak down | No new sign-in. Signed-in devices work, and sync stops at the next token renewal | By itself. Nobody is signed out |
| Redis lost | Web students sign in again | No data lost |
| Database restored | Every device downloads and compares, field by field | [D11](decisions/D11-restore-pause-versions.md) |
| Keycloak restored to an earlier day | Some students may have an account with no login | Their devices keep the data. Such an account ends after 24 months without use, like any other. No job deletes it sooner because its Keycloak user is missing |
| Account deletion interrupted | Content is already gone. Keycloak user remains | The job repeats, and an alert fires after an hour |
| One bad record | Refused alone | Support sees the count and the reason, never the text |

**Metrics,** with no label that identifies a person: sync requests by outcome, platform and version group;
duration; changes by kind and result; full downloads by reason; accounts; age of the oldest unfinished
deletion; age of the last good dump; calendars deleted by the 365-day job.

**Logs:** one line per sync with request id, outcome, counts per kind, client version, duration, and a hashed
account reference.

**Alerts,** in the TimeCalendar folder:

| # | Alert | Starts at | Level |
| --- | --- | --- | --- |
| 1 | Login page unreachable | 5 minutes | page |
| 2 | Sync failing | Above 5% of errors for 15 minutes, 20 requests at least | ticket |
| 3 | Sync down | Above 50% for 10 minutes, 20 requests at least | page |
| 4 | Account deletion stuck | Oldest above 1 hour | ticket |
| 5 | Backup too old | Above 26 hours | ticket |
| 6 | Records refused, or full downloads | Above a small floor for 30 minutes. One device ahead of the server is enough | ticket |
| 7 | Sync slow | 95% of syncs above 2 seconds for 15 minutes, 20 requests at least | ticket |

A pause on purpose is its own outcome and triggers no alert.

**The student sees** on the account screen the date of the last sync, the number of items with an edit waiting, and the last
error. No code: a student who asks for help gives their address. The look-up tool also takes the first 8 hexadecimal
digits of the account id, written `0D52-1F3A`, for whoever runs the service.

## Rollout and rollback

| Mechanism | Purpose |
| --- | --- |
| Three switches in `feature_flag` ([D11](decisions/D11-restore-pause-versions.md)) | Pause sync, hide sign-in, stop new accounts. Within a minute, without a release |
| Minimum version for sync | Stops one bad app version without touching the others |
| First version that may offer sign-in, in the public configuration | A version the stores reviewed without accounts never shows sign-in |
| Check of the queue in CI | No public build or update of the phone app exists while one write path avoids the queue |
| TestFlight and Play test groups | Only testers have the version with accounts, so no list of people is needed |
| Staged release in both stores | Limits the first public days |

**Order imposed by compatibility:**

1. The server's tables and routes, switched off. The phone's tables and data moves, and the website's store.
2. The queue on the phone, with every write path through it, before any public build of 4.0.0.
3. Accounts and sync on preprod, for the phone and the website, once the code of sign-in and of the server is reviewed.
4. The setup of production, still switched off, then 4.0.0 in the stores, then sign-in offered on phones, then on the web. The web can
   be corrected in minutes, the phone cannot, so the phone's format is settled by tests before it ships.

**Rollback:**

- *Server:* the previous image runs on the new tables, because migrations only add.
- *Phone, by update:* a version that adds a migration or raises the sync format goes out through the stores, with a runtime version of
  its own: both numbers are part of it. So no update, no rollback and no restored phone runs older code on newer data, and the
  repair is always a new update forward ([D11](decisions/D11-restore-pause-versions.md)). Between versions with the same data, the
  older code keeps remembering edits and sends them: every public version contains the same queue, from 4.0.0 on, and a test
  in CI refuses an update that removes it.
- *Phone, by store:* impossible. The switches and the minimum version do that job.
- *Whole feature:* removal is announced. The server refuses new changes and keeps answering downloads for
  60 days, so that each device can hold a full copy. Signing out and deleting still work. Then the tables
  and the realm are removed. Phones keep everything they hold.

## Verification strategy

**The simulator is the main proof.** Several devices and a server run thousands of random scripts: edits on
two sides, lost answers, kills, restores of the server and of a phone, copied phones, app updates and
returns to an older version. It also plays a return to an older sync format, which the runtime version prevents
on a phone. After each script, all devices must hold the same data and no edit may have
disappeared without a listed reason. It runs the shipped client code. On a pull request the server is an
in-memory model. Every night it is the real server on Postgres.

- **The simulator is itself tested:** the 54 known bugs of the research are planted one by one, and each must be
  found. Random scripts alone missed 25 of them.
- The 79 hand-written scripts of the research are therefore permanent tests, including the copied phones.
- A failing random script is added as a permanent test with its fix.

| Level | What it proves |
| --- | --- |
| Shared rules | One table of examples run by phone and web tests |
| Server on real Postgres | Two devices at the same moment, a sync during a deletion, one account against another, everything switched off |
| Phone data layer on real SQLite | Same transaction for an edit and its place in the queue. Every write to a synced table seen by test triggers has its row in the queue |
| Data moves | Old databases and text blocks, damaged ones included, moved twice, and after a return to an older version with the same data |
| Web in Chromium, Firefox and WebKit | Two tabs, an old tab, private window, sign-in against a local Keycloak |
| Devices | Sign-in and sign-out journeys. One script with two phones and a browser on the same account |
| Load | Three servers. 60 requests a second for 10 minutes: 95% of syncs and of imports under 500 ms, and the median import at most 100 ms above the one measured alone. Then 1,000 devices over 5 seconds, the shortest spread of the waits after a failure, played five times: 95% of syncs, imports and timetable refreshes under 500 ms, the five together. Then 1,000 devices in the same instant: each one answered within 10 seconds. No error in any part |

**Rehearsed before anybody outside the team signs in:** restore of the database, restore with devices ahead,
a forgotten restore command, account deletion, deletion with Keycloak failing, a sign-in outage, sync
paused, load, and the return of the server to its previous version.

**Where the load limits count.** The 10 seconds and "no error" count on every machine, because the phone gives up after 15. All the runs of 2026-12-25 met them. The other limits are our margin. A miss counts only on a calm machine: at least 4 whole cores (8 processors when each core counts as two), less than 1% of the time spent waiting for the disk, and at least 20% of idle processor during the return. A success also counts with fewer cores or less idle processor, because that is harder. The disk must be calm, and each of the five returns must meet the limits alone, so that one lucky return is not enough. Postgres is held to 2 processors and 4 GB, and each server to its memory in production. A success with more memory than that does not count, because it is easier.

**What the runs of 2026-12-25 say.** On 2 cores with a full processor, the return missed its limits 39 times in 40. On 2 cores with some processor left and a calm disk, it met them 23 times in 23. On 4 whole cores with a calm disk and 10 to 14% of idle processor, each of the five returns met them, and the slowest 95% was 265 ms. So the server needs no change for the processor. These servers were not held to their memory in production, so the last one was played again with each server held to 768 MiB, without swap. No server stopped, there was no error, and each of the five returns met the limits: the slowest 95% was 274 ms, and the longest answer in the same instant took 4.2 seconds. A server held 589 MiB at most. So production keeps its memory limit. The team and the volunteers have fewer devices than the test, and no answer took more than 6 seconds. Opening to everyone waits for the reading of production. The import has a limit in milliseconds, not in percent: an import of 64 ms could only get 16 ms slower at 25%, which nobody notices, and people start to notice about 100 ms.

**What the load does not cover.** When its copy of a timetable is older than 30 minutes, the server reads the calendar of the school again during the refresh. The script never plays this. Its 20 imports stand for it: about 70,000 classes in 5 seconds. The reading of production at its busiest hour says how many are really read.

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

| Risk | What reduces it |
| --- | --- |
| Google and Apple were tested with stand-ins only | The screens are built against stand-ins with the same settings, and nothing opens before the proof on preprod with real credentials. Email and password alone is an acceptable opening |
| The Apple extension could block a Keycloak upgrade for every product | It is used unmodified. If it falls behind, Apple sign-in is switched off, not the upgrade: the provider is first removed from the realms by Terraform, then the file from the image |
| A rare script where devices disagree | Nightly runs, and the release run before the volunteers ([roadmap](roadmap.md#after-delivery)) |
| The shared Postgres cluster runs an old version | The owner plans its move to the latest version as a project of its own. For our backups, the version is one value to change |
| Calendars whose classes have random ids | Counted on a sample of production calendars on 2026-12-23: well below the limit of [D06](decisions/D06-class-identity.md) |
| The queue and the winning rule never ran on a real phone, and four details have no prototype: one request that both sends and downloads, the discarded text sent to every device, the repair field by field after one or several restores, and the memory of merged calendars | They are written first in their tickets, and no version is public before the random scripts pass on the real server |
| An app without the queue on a phone that syncs would lose edits silently | 4.0.0, the first public version, contains the queue, and CI refuses a public build or update while one write path avoids it |
| Parts built at the same time read a rule in two ways | One contract with example messages that both sides run, then a ticket that joins them and passes the random scripts |
| Nightly device tests have failed since mid-November | Repaired in [Before version 4](../v4-launch/README.md). E01 is not finished until the phone journeys of the night passed twice in full, and once more in full on `main` after the last repair |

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
- Design, amendment (a new link replaces a calendar that stopped): approved by advisor
  (Claude Opus 5.6 xhigh, task `268e9ec1-c5d5-48d2-93a4-1db554b8c762`, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the PR"; evidence #866
- Design, amendment (a position is saved only when everything up to it was read): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-simulator-findings-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `5a97ef2c` in #780
- Design, amendment (an account named in a request that exists nowhere is not started, never somebody else's): approved by
  advisor (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-leaving-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, edits applied; mandate: "auto until the end"; evidence #811 at `ed21783a`
- Design, amendment (a copy set aside stays when a device joins, and only [Ne pas ajouter] replaces it): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-phone-1-advisor-R4-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `main` at `20e5b615`
- Design, amendment (what "at once" means in the load target, and a limit of its own for the same instant): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-load-target-r1, round 1), 2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"
- Design, amendment (the offers follow the data of the device): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-offers-leaving-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `8f9244446`
- Design, amendment (a field never changes, an undo gives back what is unknown): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-learned-fields-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, edits applied; mandate: "auto until the end"; evidence `main` at `3accc13a3`, #875 at `9216bb361`
- Design, amendment (deleted is said only of the account named, never of another one): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-deleted-answer-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, required edits applied; mandate: "auto until the end"; evidence `main` at `69b9f6be2`
- Design, amendment (a new field or kind that names another item by its id): approved by advisor (Claude Opus 5.6 xhigh,
  task repeat-gate-oldApp-r1, round 1), 2026-12-25, verdict `approve_with_edits`, required edits applied; mandate: "hey
  can we go further and auto until the end this project"; evidence #906 at `d7b8e1381`
- Design, amendment (the sheet shows the values that no copy will hold): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-kept-differences-r1, round 1), 2026-12-25, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end"; evidence `ff2cf6b9f`
- Design, amendment (an event to which a task was moved since counts as a text not seen): approved by advisor (Claude Opus
  5.6 xhigh, task repeat-gate-queue-order, round 2), 2026-12-25, verdict `approve_with_edits`, required edits applied;
  mandate: "hey can we go further and auto until the end this project"; evidence #964 at `018d09e0b`, `main` at `72bff579f`
- Design, amendment (the load limits: a calm disk, five returns judged together, an import at most 100 ms slower
  than alone, where the limits count, and a seventh alert): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-server-1-advisor-load-missed-r1, round 2), 2026-12-25, verdict `revise` for the import limit, with
  the replacement text given, applied; mandate: "auto until the end"; evidence #934 at `2967deeff`
- Design, amendment (a success also counts with less idle processor, each return meets the limits alone, and the servers are
  held to their memory in production; also in the roadmap and T54): approved by advisor (Claude Opus 5.6 xhigh, task
  cloud-sync-server-1-advisor-load-r4, round 4), 2026-12-25, verdict `approve_with_edits`, required edits applied; mandate:
  "auto until the end"; evidence #972 at `37657b882`
- Design, amendment (what a calm machine is, what the runs on 2 cores say, and what the load does not cover): approved by
  advisor (Claude Opus 5.6 xhigh, task cloud-sync-server-1-advisor-load-missed-r2, round 3), 2026-12-25, verdict `revise`
  for the texts, with the replacement given, applied; mandate: "auto until the end"; evidence #934 at `2967deeff`
- Design, amendment (a task moved to an event already deleted is deleted too, and offered back): approved by advisor (Claude
  Opus 5.6 xhigh, task repeat-gate-move-to-deleted, round 1), 2026-12-25, verdict `approve option 1`, all texts applied;
  mandate: "hey can we go further and auto until the end this project"; evidence `main` at `3a2d69963`
- Design, amendment (a deletion brings a text that this device never received, and another one typed here waits: both
  are offered): approved by advisor (Claude Opus 5.6 xhigh, task advisor-two-texts, round 1), 2026-12-26, verdict
  `approve_with_edits`; mandate: "auto until the end"; evidence `main` at `3a2d69963`, #979 at
  `2216f071f`
- Design, amendment (a task whose move to a deleted event is not accepted yet waits for the answer of the account): approved
  by advisor (Claude Opus 5.6 xhigh, task advisor-two-texts, round 1), 2026-12-26, verdict `approve_with_edits`, edits
  applied; mandate: "auto until the end"; evidence `main` at `3a2d69963`, #979 at `2216f071f`
- Design, amendment (a new task that was moved waits for the answer too, and the page says where a task is): approved by advisor
  (Claude Opus 5.6 xhigh, task advisor-two-texts, round 2), 2026-12-26, verdict `approve_with_edits`; mandate: "auto until the
  end"; evidence `main` at `a794fb52b`, #980 at `96d1f2dc8`
- Design, amendment (a task whose event the account no longer knows, edge case 124): approved by advisor (Claude Opus 5.6
  xhigh, task advisor-eventless-task, round 1), 2026-12-26, verdict `approve_with_edits`; mandate: "auto until the end";
  evidence `main` at `3e38d7cb7`, #980 at `1b70d60f1`
- Design, amendment (a task that goes only because its event does, `withEvent`): approved by advisor (Claude Opus 5.6
  xhigh, task cloud-sync-server-1-advisor-moved-task, round 1), 2026-12-26, verdict `approve_with_edits`, required edits
  applied; mandate: "auto until the end"; evidence `main` at `9f1be8882`
- Design, amendment (the deletion of an event names its tasks, `tasks`): approved by advisor (Claude Opus 5.6 xhigh, task
  93f77451-b3dc-4964-acdb-7c01836b1caf, round 1), 2026-12-26, verdict `revise`, option C chosen; mandate: "auto until the
  end"
