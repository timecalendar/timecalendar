# C02. The textbook design

Stance: every part of this design should be recognisable to an engineer who has shipped mobile sync before. Nothing is clever unless a test showed that the plain version loses data. Code is cited at `02f4ed27`. Reports are cited by name and section.

**How to read the evidence.** OBSERVED means I or a named report ran or read it. INFER means reasoning. "My model" is an in-memory simulator I wrote for this design (section 5.9). X01 is a separate prototype on real SQLite and real Postgres. The two were written apart. They agree on almost every rule, and 5.10 lists where they differ.

## 1. The design in 15 lines

1. The local database is the app. Screens never wait for the network. Sync copies rows in the background.
2. A change and its queue entry are written in the same local transaction. The queue holds **names** ("note of subject X changed"), never values.
3. When it is time to send, the values are read once and **frozen** into a batch with a random id. Every retry sends the same bytes.
4. One endpoint, `POST /v1/sync`: a batch goes up, results and changed records come down, in one round trip.
5. The server keeps one counter per account. Each changed record gets the next number, under a lock on the account row. The client's cursor is that number.
6. Conflicts: per field, the last change to **reach the server** wins, silently. Start and end move together. No device clock takes part.
7. Delete wins over a later edit. Deletion markers live as long as the account. Deleted content is blanked after 30 days.
8. The server remembers each batch id for 90 days and answers a repeat with the first result **plus the current records**.
9. "Download everything" is the one repair for every odd case. It never deletes a local record because it is absent, and never uploads everything.
10. A server **epoch** plus a **restore point** make phones heal a restored database.
11. One flag, `soft`, covers first merges and restored phone backups: "write this only if nobody wrote it since I last looked".
12. Session lost, or signed out with "keep": edits continue to be recorded, and return through one full download.
13. Phone and web run the same TypeScript core (`client-core/`) on two storage adapters. Web on an untrusted computer uses the same core in memory.
14. Server: one generic `sync_record` table, one link table that protects school calendars, validation per kind in a registry, before any SQL.
15. Before accounts: event snapshots, rows instead of blobs, one title rule, id trimming, limits, delayed calendar delete, web parity. All of it is useful with no account.

### 1.1 Where each part comes from

URLs were read on 2026-12-23, by me (marked *) or by R01, R02 and X03. Products without a link come from those reports or from general knowledge.

| Part | Same thing in | Where we deviate, and why |
| --- | --- | --- |
| Local database first | [WatermelonDB](https://watermelondb.dev/docs/Sync/Frontend), Core Data with CloudKit | No deviation |
| Queue written with the change | WatermelonDB `_status` and `_changed` columns, PowerSync `powersync_crud` ([raw tables](https://docs.powersync.com/client-sdks/advanced/raw-tables.md)*) | A separate table, not columns. An edit made while a batch is in flight needs its own entry, or the answer erases it (5.9, "ackByName") |
| Names in the queue, values at send time | WatermelonDB `_changed` (column names). CloudKit's `CKSyncEngine` queues record ids and builds the record when it sends ([Apple's sample, `SyncedDatabase.swift:128-150`](https://github.com/apple/sample-cloudkit-sync-engine)*) | We then freeze the result (next line) |
| Frozen batch with a random id | [Todoist](https://developer.todoist.com/api/v1/) command `uuid`, Stripe idempotency keys, [Replicache](https://doc.replicache.dev/reference/server-push) mutation ids | One id per batch, not per command. Random, not a counter: a counter breaks when a phone backup is restored on two phones (R10 K13) |
| Ids made by the client, final | Replicache, Linear | Todoist and [Evernote](https://dev.evernote.com/media/pdf/edam-sync.pdf) let the server replace ids. We only do that for a duplicate school calendar |
| One counter per account, under a lock | Evernote USN, [Replicache per-space version](https://doc.replicache.dev/strategies/per-space-version)* | We name the lock (`FOR UPDATE`). Replicache's page leaves it to the reader |
| Opaque server cursor | [JMAP](https://www.rfc-editor.org/rfc/rfc8620) `state`, CloudKit change token, Todoist `sync_token` | **Ours is a readable integer**, like Evernote's USN. The client needs three comparisons (5.5), and three hidden booleans would be harder to debug than one number |
| Deletion markers | Evernote expunged list, JMAP `destroyed`, WebDAV sync (RFC 6578) | Kept for the account's life, so "your cursor is too old" does not exist |
| Field-level merge, arrival order | [Figma](https://www.figma.com/blog/how-figmas-multiplayer-technology-works/), Todoist ("last one wins"), JMAP property patches | No deviation |
| Results and records in one answer | Todoist, Evernote (returns the updated object) | The answer to a repeated batch also carries the current records. X01's planted bug X-15 shows why |
| Conditional write (`soft`) | HTTP `If-Match`, JMAP `ifInState`, CloudKit `ifServerRecordUnchanged` | Per record inside a batch, and a miss falls back to "fill only fields never set" instead of an error. **This is the least standard part** (section 11) |
| Full download as repair | Evernote `fullSyncBefore`, JMAP `cannotCalculateChanges`, [Google Calendar](https://developers.google.com/workspace/calendar/api/guides/sync) 410 | Google says wipe the client. We never do: unsent and lost-by-restore data would go |
| Server epoch | IMAP `UIDVALIDITY` (RFC 9051) | We add the restore point. I found no product that publishes one |
| First merge: union, account preferred | Chrome Sync, Things ("merge or keep one") | Local copy kept 30 days, so the merge can be undone |
| Capture by database triggers | PowerSync raw tables*, SQLiteData | No deviation. Phone only (5.7) |
| Fractional order | Figma | Plain string comparison, ties by id |
| Memory-only on an untrusted browser | [Firestore](https://firebase.google.com/docs/firestore/manage-data/enable-offline)*: web persistence is off by default, "ask the user if they're on a trusted device" | No deviation |
| Random schedules against a small oracle | Dropbox's sync testing | No deviation |

## 2. The student's experience, moment by moment

| Moment | What happens |
| --- | --- |
| Never signs in | Nothing changes. One row in Settings, "Compte et synchronisation", value "Désactivé". No other mention in the app |
| Hides a class, one year later the room changes | The class stays hidden, because the mark stores what the class was, not only its id |
| A class with a checklist leaves the timetable | The checklist stays visible under "Tâches sans cours", with "Rattacher à un autre cours" |
| Opens Settings, taps the row | One screen says what is copied and to where. One button, "Se connecter" |
| Taps it | The system browser sheet opens on `sso.timecalendar.app` with Google, Apple and email |
| Account is empty, phone has data | No question. "Vos données sont enregistrées dans votre compte." The timetable never blinks |
| Phone is empty, account has data | No question. Calendars load first, then the rest, then "2 calendriers et 14 événements récupérés" |
| Both have data | One question, with real content on both sides (see 3.5): [Tout réunir] [Garder seulement les données du compte] [Annuler] |
| Edits on the phone, opens the laptop | The edit is there after at most one refresh. The phone sends 2 seconds after the last change and once when leaving the app |
| Two weeks without network | No message. Everything works. The row says "En attente" |
| Same note edited on both devices offline | The device that reconnects last wins. Nothing is said. An edit to another field of the same event is kept |
| Deletes a task by mistake | "Annuler" for 5 seconds, as today. After that, support can bring it back for 30 days |
| Deletes a calendar while signed in | "Il disparaîtra de tous vos appareils connectés à ce compte." No other holder of the calendar is touched |
| Writes 25,000 characters in a note | The note stays on this phone, marked "Trop long pour être synchronisé". Everything else syncs |
| Session refused after a year | The row says "Reconnexion requise". The app works. Edits wait and leave after sign-in |
| Signs out on the phone | [Se déconnecter et tout garder] [Se déconnecter et retirer du téléphone] [Annuler]. With unsent edits, "retirer" shows their number |
| Comes back later | Same account: no question, edits made meanwhile are sent. Another account: "Ces données viennent d'un autre compte" [Les ajouter] [Les retirer] [Annuler] |
| Signs in on a library computer | "Rester connecté sur cet ordinateur" is off. Nothing is written to the disk. Closing the browser ends it |
| Restores a backup on a new phone | All data is there. The row says "Reconnexion requise". After sign-in, the account's newer values win and really unsent edits leave |
| Deletes the account | Two steps in the app or on `timecalendar.app/account-deletion`. The phone asks keep or remove. Other devices keep their copy and stop syncing |
| We break something | "En pause" in the same row. The app works, nothing is lost |

Before accounts, the existing word "Synchroniser" becomes "Actualiser" (R07 section 6), so the student does not meet two meanings of one word.

## 3. Answers to the twelve open points

### 3.1 Conflict unit and winner

- **Answer.** Per field. Server arrival order. No tie is possible, because the account lock orders everything. No device time is sent or stored for merging. Silent.
- **Reason.** X01 ran all the variants on real databases. "Row wins" loses an edit in a script of two steps, and a phone whose clock is one minute late loses its newer edit. R01 section 3.2 measured 96% stale overwrites when whole records are sent. Todoist and Figma use arrival order.
- **Strongest counter.** A phone that was offline for a month overwrites a note the student improved yesterday on the laptop. A corrected clock would get this right. I accept it: the student edited both, the old value is not visible as "wrong", and every clock rule fails on phones whose clock is wrong or changed, which happens in the same offline month.

### 3.2 Delete against edit, undo, retention

- **Answer.** Delete wins, whatever arrives later. "Annuler" writes a new record with a new id (an event is re-created with its tasks). Support can revive the **same** id for 30 days. The marker stays for the account's life. The content is blanked after 30 days, and at once when the account is deleted.
- **Reason.** R02's model shows revival leaves half-filled records. A marker is about 100 bytes, and keeping it removes the whole "away too long" case. X01's R06-11 shows that undo under the old id loses the task. 30 days is the only practical repair for one student, because the shared cluster cannot restore one account (R08 section 6).
- **Strongest counter.** The student deletes an event on the phone and later adds an important note to it on an offline tablet: the note disappears. CloudKit and Firestore would keep one or the other by time. Accepted, with the 30-day copy as the net.

### 3.3 Web when signed in, and the shared computer

- **Answer.** Same core, same queue. **Where it is stored depends on trust.** "Rester connecté sur cet ordinateur" on: IndexedDB (`tc-account-<id>`). Off, the default: in memory, sent at once, with the browser's "leave page?" warning while something is unsent. Web sign-out always sends, then removes the account's data. It never asks.
- **I side with X03 against R10 J13.** R10's first argument, the silent quota fallback, is about today's `localStorage` store, which goes away anyway for guests. Its second, Safari's 7-day deletion, is real but only matters for an edit that stays unsent for 7 days on a trusted computer, and the page shows "Enregistré dans ce navigateur, pas encore envoyé" during that time. The web needs a local write path for guests in any case, so "online only" means writing a second path (X03 section 2.4: 350 to 580 lines against 230 to 370). R10 is right about untrusted computers, and the memory mode is my answer to it.
- **Strongest counter.** A queue on the web is one more place where a change can wait and be lost. With online-only, "saved" always means saved.

### 3.4 Personal events and checklist order

- **Answer.** `time` = `{startsAt, endsAt}` is one field. Title, colour, location and description are each their own. A task is `content`, `isChecked`, `owner`, `position`. `position` is a fractional string, compared as plain text, ties by id. A drag writes one row.
- **Reason.** Start and end apart gives events that end before they start (X01, planted bug R06-8). Integer order makes one drag touch every row (R06-6).
- **Strongest counter.** Title and time can come from two edits and give an event nobody wrote ("Dentist" at the football hour). Rare, visible, and the alternative (whole record) loses edits far more often.

### 3.5 First sign-in when both sides have data

- **Answer.** The device downloads everything into a staging table first. It asks only when **both** sides hold content **and** this device was not last used with this account, on any device, phone or web. The question names what it found:

> **Votre compte contient déjà des données**
> Dans le compte : « L2 Droit », 14 événements, 23 tâches.
> Sur ce téléphone : « L3 Info », 3 événements.
> [Tout réunir] [Garder seulement les données du compte] [Annuler]

| Answer | Effect |
| --- | --- |
| Tout réunir | Union. Where a field was **ever set** in the account, also to empty, the account's value stays. The device fills the rest. Same feed: one calendar, kept by the server (4.6). Personal event with the same title, start and end: kept once |
| Garder seulement… | This device's records are replaced by the account's |
| Annuler | Nothing changed anywhere. The session is revoked |

- **Undo of a mistake.** Before either answer, the device saves its own records in `sync_before_join` (about 50 KB) and, for a union, the list of what it added. For 30 days the account screen offers "Annuler cette connexion": it deletes from the account what this device added and nobody edited since (ordinary deletes), sends them, signs out, and puts the saved copy back.
- **Reason.** The only case where a union hurts is a shared tablet, and names are the only thing that lets a student see it (R10 section 3.1). The person already chose to sign in, so the question is no promotion.
- **Strongest counter.** Most students with both sides are the same person with an old phone, and for them the question is noise. "Never ask" (R01, R09) is one screen less. I keep it because a wrong union on a family tablet is the hardest mistake to repair by hand.

### 3.6 Server storage

- **Answer.** One generic table, `sync_record(account_id, kind, key, version, fields jsonb, …)`. Validation lives in a **registry of kinds** in the API, runs per field, in memory, before any SQL. Only `calendar` has a second table, because it needs foreign keys.
- **Reason.** The protocol needs one counter, one page query, one delete, one erasure. R04 measured 511 bytes per record and a push of 200 in 13.6 ms. X01: 330 to 550 pushes per second in one process, and 235 kB of rows for a full student (865 records). A new kind is about 40 lines and no migration.
- **Strongest counter.** The database cannot check content, and support reads JSON. A table per kind would be safer against our own bugs. The registry is tested against the same limits file as the clients, and nothing on the server reads content today.

### 3.7 Calendars

- **Answer.** **Nobody hard-deletes a shared calendar row.** A student removes a *subscription*.

| Who | What "remove" does |
| --- | --- |
| Signed-in student | Subscription marker + link row deleted. Gone from all devices of the account. The shared row stays |
| Signed-out holder, old or new app | `POST /v1/calendars/delete` records a request. The nightly job deletes the row after 30 days, only if nobody used it since and no account is linked |
| Other holders of the same token | Nothing. Any refresh in those 30 days keeps the row |
| 365-day purge | Skips every row with an account link. `ON DELETE RESTRICT` is the last guard |
| Account deleted | Links go. The row then follows the ordinary 365-day rule |

Name, colour and "visible" belong to the subscription, so they follow the account. A signed-in rename no longer calls `PATCH /v1/calendars/:token`, which renames for every holder (`calendar-v1.controller.ts:60-83`).

- **Reason.** V01 confirms that the hard delete and the purge (#706) are not in production. If the delayed version ships first, no released app can ever destroy a calendar another person uses. That window closes with the next promotion.
- **Strongest counter.** A student who taps "delete" expects deletion now, and the policy says so today. The text must become "sous 30 jours".

### 3.8 Session end

- **Answer.** 365 days without use, no maximum age. Then "Reconnexion requise" in the Settings row, and only there for the first 7 days. After 7 days with unsent changes, a small dot on the Settings icon (**needs the owner's yes**). Edits and deletes continue to be recorded and leave after sign-in. No dialog, no banner.
- **Reason.** X04 3.1: the realm value governs, so it must be right before the first user. A student opens the app each September.
- **Strongest counter.** S01 C5: a student who believes for months that the copy exists, then loses the phone, was failed by our silence. The dot is my compromise. It is shown only to someone who chose an account, so it promotes nothing.

R10 K10 prefers 400 days. If the owner agrees, take 400: X04 shows the number costs nothing, and it cannot be raised for sessions that exist.

### 3.9 Event identity

- **Answer.** X02's snapshot, stored in every mark and every task: feed uid (trimmed), raw title, title key, start, end, location, `hadTwin`. A resolver finds the class again in five steps, most exact first, and never guesses between two candidates. What it cannot place is an **orphan**: hidden = nothing hidden, exam = listed until its date, checklist = shown under "Tâches sans cours".
- **Deviation from X02:** the record key of a mark is `startsAt|uid`, without the calendar id. X02 proposes `kind + calendarId + uid`. The calendar id changes when duplicates merge (3.7), and then every mark would need a new key. The start is in the key because some feeds reuse uids. The key is only a name: the resolver uses the fields. If two marks resolve to one class, hiding is true if any says so, and un-hiding clears them all.
- **Strongest counter.** The snapshot copies school titles and places into the account, where an id alone would hold nothing personal. X02's replay shows why ids alone are not enough: some feeds change them.

### 3.10 Client architecture

- **Answer.** A shared package `client-core/` with no React, React Native or DOM import: state machine, freeze, settle, full merge, limits, kinds, resolver, title rules. Two adapters: expo-sqlite, Dexie (plus a memory one, used by tests and by untrusted browsers). Capture: **SQLite triggers on the phone**, one write function on the web. Details in section 5.
- **Strongest counter.** One person maintains this. A package used by two apps adds a Docker path, an OTA path filter and a "breaks the other one" risk (X03 section 3.6). Two copies of a merge rule are worse.

### 3.11 What ships when

| When | What |
| --- | --- |
| Before accounts, for everyone | Refresh on return to the app; calendar status; snapshots, resolver, orphans; hidden events and exam choices as rows; one title rule; ids trimmed; length limits in forms; fractional order; delayed calendar delete; "Actualiser"; version header; web store, hidden events, personal events, checklists |
| First signed-in release | All five kinds, phone and web, three sign-in methods, both sign-out answers, undo of the first merge, deletion, "Se déconnecter partout" |
| Later | Export button, "recently deleted" screen, activity position, device list, server alerts that respect hidden classes |
| Refused | Real time, end-to-end encryption, sharing, server-side reminders, conflict dialogs, sync of the timetable itself, of theme, language and notification choices, sync in the background task |

The five kinds go out together because "everything I changed follows me" is the owner's word. They are **built** one at a time (section 8).

- **Strongest counter.** R09 would release calendars and marks first and learn. A partial first release is safer. It also makes the first public sentence about the feature untrue.

### 3.12 Off switch, old clients, restore, deletion

- **Answer.** R08's four switches in the `feature_flag` table, each with its own answer the first client already understands (4.8). Old clients: additive changes only, unknown kinds and fields are ignored, 426 for a version we must stop. Restore: new epoch plus restore point, phones heal the account. Deletion: our rows first, in one transaction with a fence, then Keycloak by a job.
- **Strongest counter to R04's deletion order (which I use against R05 and R08):** the student sees "deleted" while the login still exists for minutes. A Keycloak outage must not block a legal right, and the job retries until it is done.

### 3.13 The six points of R10, and those of X05 and X04

| Point | Answer |
| --- | --- |
| **1.1 Full merge** | Three field states exist **on the server**: key absent (never set), `null` (cleared), value. The restore point is `base`. **A confirmed revision per record is not needed**: a page and its cursor are applied in one transaction, so every clean local record equals the server's at the cursor. One number confirms them all. See 5.4 and 5.5; the three situations of R10's table are interleavings 8, 9 and 10 |
| **K2 Calendar identity** | The record key is a random subscription id, in a new column `sync_key`. `user_calendars.id` stays the server's calendar id, so `commitSync` does not change. On a merge, that id, cached events and activity rows change in one transaction, then the push subscription is renewed (4.6, interleaving 7) |
| **K5 Legacy ids** | A key is any trimmed text of 1 to 640 bytes (512 plus a date). No pattern check, no UUID type |
| **K3 Not in production** | Used: the delayed delete goes out before #706 (3.7, section 8 step 0) |
| **3.2 Text and sizes** | The client removes NUL and lone surrogates when it freezes. The server checks each field before SQL. A field too long is refused alone, stays on the phone and is marked. Batches stop at 256 kB; 413 halves |
| **K13 Counters** | No device id and no device counter exist in the protocol. Batch ids and record ids are random |
| **X05: names only + frozen batch + confirmed revision** | Section 5.3 |
| **X05: is the rollback reason for triggers valid?** | Not if we cut the runtime at the sync release. I still choose triggers, for another reason. Section 5.7 |
| **X04: session and deletion facts** | Sections 7.2, 7.4 and 4.7 |
| **X01 against this design** | Section 5.10 |

## 4. Server

### 4.1 Tables

```sql
CREATE TABLE sync_account (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issuer       text NOT NULL,
  subject      text NOT NULL,
  epoch        uuid   NOT NULL DEFAULT gen_random_uuid(),
  version      bigint NOT NULL DEFAULT 0,     -- the counter; also the newest cursor
  forgotten    bigint NOT NULL DEFAULT -1,    -- highest version among purged batches
  restores     jsonb  NOT NULL DEFAULT '[]',  -- [{"epoch": <epoch left>, "base": <version then>}]
  live_records integer NOT NULL DEFAULT 0,
  blocked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_on date NOT NULL DEFAULT current_date,
  UNIQUE (issuer, subject)
);

CREATE TABLE sync_record (
  account_id  uuid NOT NULL REFERENCES sync_account (id) ON DELETE CASCADE,
  kind        text NOT NULL,
  key         text NOT NULL,
  version     bigint NOT NULL,
  fields      jsonb NOT NULL DEFAULT '{}',    -- key absent: never set. null: cleared
  deleted_at  timestamptz,                    -- not null: deletion marker
  merged_into text,                           -- calendar only: the surviving key
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, kind, key),
  CHECK (octet_length(key) BETWEEN 1 AND 640),
  CHECK (merged_into IS NULL OR deleted_at IS NOT NULL)
);
CREATE UNIQUE INDEX sync_record_version_key ON sync_record (account_id, version);
CREATE INDEX sync_record_blank_idx ON sync_record (deleted_at)
  WHERE deleted_at IS NOT NULL AND fields <> '{}';

CREATE TABLE sync_batch (                      -- memory of accepted batches, 90 days
  account_id uuid NOT NULL REFERENCES sync_account (id) ON DELETE CASCADE,
  id         uuid NOT NULL,
  version    bigint NOT NULL,                  -- account version after the batch
  results    jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, id)
);
CREATE INDEX sync_batch_created_idx ON sync_batch (created_at);

CREATE TABLE sync_calendar_link (              -- protects shared calendar rows
  account_id  uuid NOT NULL REFERENCES sync_account (id) ON DELETE CASCADE,
  key         text NOT NULL,                   -- the subscription's record key
  calendar_id uuid NOT NULL REFERENCES calendar (id) ON DELETE RESTRICT,
  source_key  bytea NOT NULL,                  -- sha256(normalised url, custom data)
  PRIMARY KEY (account_id, key),
  UNIQUE (account_id, source_key)
);
CREATE INDEX sync_calendar_link_calendar_idx ON sync_calendar_link (calendar_id);

CREATE TABLE account_deletion (                -- fence, and to-do list for Keycloak
  issuer              text NOT NULL,
  subject             text NOT NULL,
  requested_at        timestamptz NOT NULL DEFAULT now(),
  identity_deleted_at timestamptz,
  attempts            integer NOT NULL DEFAULT 0,
  PRIMARY KEY (issuer, subject)
);

ALTER TABLE calendar ADD COLUMN "deleteRequestedAt" timestamptz;
```

No email, no name, no feed address and no calendar token in these tables (R10 J16 and J20). The token a device needs comes from `calendar`, joined through the link when a record is read.

### 4.2 Kinds

| Kind | Key | Fields (**bold**: needed to create) | Server hook |
| --- | --- | --- | --- |
| `calendar` | random | **name** (100), color, visible, position; `token` on create only, never stored | Resolve token, link, merge duplicates, unlink |
| `event_mark` | `startsAt\|uid` | **event** (snapshot), hidden, exam (`forced`, `dismissed`) | None |
| `subject` | title key | **rawTitle** (512), customTitle, customColor, emoji, note (20,000), hidden, exam | None |
| `personal_event` | random or legacy | **title** (500), **time**, color, location (500), description (20,000) | Deleting it deletes its tasks |
| `checklist_item` | random or legacy | **content** (2,000), **owner**, isChecked, position | Refused as gone when its personal event is deleted |

`owner` is `{"type":"class", …snapshot}` or `{"type":"personal","key":"…"}`. `event_mark` and `subject` are never deleted, only cleared, so no marker can block a class for ever (R10 J8). Limits: 64 kB per record, 5,000 live records, 30 calendars. The limits live in one file in `client-core`, and a server test compares them with the OpenAPI document (X03 section 3.4: the server cannot import the package).

```ts
// server/src/modules/sync/kinds/personal-event.ts
export const personalEvent: Kind = {
  required: ["title", "time"],
  fields: {
    title: text({ max: 500 }),         // empty is allowed: old imports have such rows
    time: timeRange(),                 // both ISO UTC, end not before start
    color: nullable(hexColor()),
    location: nullable(text({ max: 500 })),
    description: nullable(text({ max: 20_000 })),
  },
  onDelete: ({ key, work }) => work.deleteWhere("checklist_item",
    (f) => f.owner?.type === "personal" && f.owner.key === key),
}
```

`text()` refuses a NUL character and lone surrogates (`isWellFormed()`), because Postgres rejects them inside JSON and one bad field would fail the whole transaction at every retry (R10 Y1).

### 4.3 The endpoint

`POST /v1/sync`, `Authorization: Bearer …`, version header of R11 section 5.2. Body limit 1 MB **on this route only** (the default is 100 kB). `set` is declared as a plain object in the DTO, because the global pipe rejects unknown fields (`configure-main-app.ts:23-30`) and the registry does the real check.

**Request**

```json
{
  "epoch": "6f1c0b1e-58a5-4c0e-9d43-0a4e6a2f7c11",
  "cursor": 41,
  "retry": false,
  "batch": {
    "id": "b7a5e0c2-6a53-4a3e-8a55-2f6f0d0f9a10",
    "seen": 41,
    "changes": [
      { "kind": "personal_event", "key": "0c7d…", "set": {
          "title": "Dentiste",
          "time": { "startsAt": "2027-01-12T09:00:00.000Z", "endsAt": "2027-01-12T09:30:00.000Z" } } },
      { "kind": "subject", "key": "algèbre", "set": { "note": null, "customTitle": "(301 characters)" } },
      { "kind": "checklist_item", "key": "77aa…", "delete": true },
      { "kind": "subject", "key": "chimie", "soft": true, "set": { "customColor": "#2E7D32" } }
    ]
  }
}
```

`batch` is the frozen part. `epoch`, `cursor` and `retry` may differ between two sends of the same batch. `retry` is true when these bytes may have been sent before.

**Answer, 200**

```json
{
  "epoch": "6f1c0b1e-58a5-4c0e-9d43-0a4e6a2f7c11",
  "reset": false,
  "base": null,
  "results": [
    { "status": "ok" },
    { "status": "ok", "refused": { "customTitle": "too_long" } },
    { "status": "ok" },
    { "status": "ok" }
  ],
  "records": [
    { "kind": "calendar", "key": "k-91…", "version": 42,
      "fields": { "name": "L2 Droit", "visible": true },
      "server": { "calendarId": "3b0c…", "token": "…", "schoolName": "Université de Nantes" } },
    { "kind": "personal_event", "key": "0c7d…", "version": 43, "fields": { "title": "Dentiste", "time": { "…": "…" } } },
    { "kind": "subject", "key": "algèbre", "version": 44, "fields": { "rawTitle": "ALGÈBRE", "note": null } },
    { "kind": "checklist_item", "key": "77aa…", "version": 45, "deleted": true },
    { "kind": "subject", "key": "chimie", "version": 38, "fields": { "rawTitle": "Chimie", "customColor": "#AA0000" } }
  ],
  "cursor": 45,
  "more": false
}
```

Record 42 came from another device. `chimie` did not move (38 is below the cursor): another device had set the colour, so the soft change was skipped, and the record is returned because the batch named it.

| Result | Meaning for the client |
| --- | --- |
| `ok` | Settled. `refused` lists fields that stay local, with a reason |
| `refused` + `code` | Nothing of this change was applied: `unknown_kind`, `bad_key`, `missing_required`, `too_large`, `quota`, `calendar_not_found`. On `missing_required` for an edit (not a creation), the server lost the record: set `needs_full` instead of marking it |
| `gone` | The record is deleted, or belongs to a deleted event. Its marker is in `records` |
| `merged` + `into` | This calendar is the same feed as `into` |

**Other shapes**

```json
// More than one page behind: nothing applied, download first, keep the batch.
{ "epoch": "6f1c…", "reset": false, "base": null, "results": null, "records": ["… 200 …"], "cursor": 241, "more": true }

// The database was restored, or the cursor is impossible.
{ "epoch": "c2d9…", "reset": true, "base": 80, "results": null, "records": [], "cursor": 0, "more": true }
```

### 4.4 The push transaction

Requests without a batch run in `REPEATABLE READ READ ONLY`, with no lock (`last_used_on` is updated apart, at most once a day). Requests with a batch run in `READ COMMITTED`, as follows. Everything is in one transaction.

**Step 0, before the transaction.** Verify the token (7.3). Check the shape and size of the envelope. Validate every field of every change with the registry, in memory. Take one of the 60 requests per minute of this account.

**Step 1. Lock the account.**

```sql
SELECT id, epoch, version, forgotten, restores, live_records, blocked_at
  FROM sync_account WHERE issuer = $1 AND subject = $2 FOR UPDATE;
```

No row: read `account_deletion`. Found: 410 `ACCOUNT_DELETED`. Not found: 404 `SYNC_NOT_STARTED`. **This route never creates the account.** `blocked_at` is set: 403 `ACCOUNT_BLOCKED`.

**Step 2. Same history?** If `epoch` is sent and differs, or `cursor > version`: look the batch id up, and answer `reset` with its stored results or null. Apply nothing. `base` is:

- the smallest `base` in `restores`, from the entry whose `epoch` is the client's to the newest one. A phone that slept through two restores gets the older point;
- `0` when the client's epoch is unknown, or when the epoch is the same but the cursor is ahead (somebody forgot the runbook: raise an alert).

**Step 3. Close enough?**

```sql
SELECT … FROM sync_record WHERE account_id = $1 AND version > $cursor ORDER BY version LIMIT 201;
```

201 rows, or more than 512 kB: answer the first page, `more: true`, `results: null`. The batch is not applied. The next request comes with the same batch.

**Step 4. Seen before?**

```sql
SELECT results FROM sync_batch WHERE account_id = $1 AND id = $batch;
```

Found: go to step 7 with these results. Not found, `retry` is true and `batch.seen <= forgotten`: we may have applied and then forgotten it. **Treat every change of this batch as soft.**

**Step 5. Load, apply in memory.** Load all named records, the tasks of deleted personal events and the targets of merged calendars. For each change, in order:

```
rec   = current record, following merged_into   // a change to a merged key goes to the survivor
start = version of rec when this transaction began (0 if it did not exist)
soft  = change.soft or the whole batch is soft

rec is merged and change is delete      -> ok, ignored
rec is deleted: change is delete        -> ok
rec is deleted: change is set           -> gone
DELETE  soft and start > batch.seen     -> ok, skipped
DELETE                                  -> write the marker (also for an unknown key), run onDelete
SET     owner event is deleted          -> gone
SET     rec missing, required missing   -> refused whole
SET     rec missing, over a quota       -> refused whole ("quota")
SET     soft and start > batch.seen     -> keep only fields rec has never had
SET                                     -> write the fields that differ; note refused ones
```

`start` is the version **before** the batch, so a soft change and a hard change of the same record in one batch do not trip over each other. A change that alters nothing takes no number. Each changed record takes one: `version + 1`, `version + 2`, in order of first change.

**Step 6. Write.**

```sql
INSERT INTO sync_record (account_id, kind, key, version, fields, deleted_at, merged_into)
SELECT $1, r.kind, r.key, r.version, r.fields, r.deleted_at, r.merged_into
  FROM jsonb_to_recordset($2) AS r (kind text, key text, version bigint, fields jsonb,
                                    deleted_at timestamptz, merged_into text)
ON CONFLICT (account_id, kind, key) DO UPDATE SET
  version = EXCLUDED.version, fields = EXCLUDED.fields, deleted_at = EXCLUDED.deleted_at,
  merged_into = EXCLUDED.merged_into, updated_at = now();

INSERT INTO sync_batch (account_id, id, version, results) VALUES ($1, $batch, $newVersion, $results);
UPDATE sync_account SET version = $newVersion, live_records = $n, last_used_on = current_date WHERE id = $1;
```

The record statement and the calendar link inserts run inside a savepoint. An error of class 22 or 23 that is caused by data (it should not happen after step 0) rolls back to the savepoint, and the changes are written one record at a time. The bad one is `refused` with code `bad_data` and an alert (a foreign key error on a link is `calendar_not_found`: the purge was faster). Any other error rolls everything back: 503, the client retries the same bytes.

**Step 7. Read and commit.** Records with `version > cursor`, plus every record the batch named (following merges), whatever its version. Then `COMMIT`. `cursor` is the account's version.

**Locks.** A push locks the account row, then may take a share lock on a `calendar` row (foreign key). Account deletion takes the advisory lock, then the account row. Account creation takes the advisory lock only. The purge touches `calendar` and never an account. No cycle exists.

**Purge of batch memory**, nightly, one statement, so `forgotten` and the deletion are seen together:

```sql
WITH gone AS (DELETE FROM sync_batch WHERE created_at < now() - interval '90 days'
              RETURNING account_id, version)
UPDATE sync_account a SET forgotten = greatest(a.forgotten, g.v)
  FROM (SELECT account_id, max(version) AS v FROM gone GROUP BY 1) g WHERE a.id = g.account_id;
```

### 4.5 Why one lock is enough

A number is assigned and becomes visible in the same commit as the counter. A reader sees both or neither, so it can never see 12 and miss 11. X01 shows the alternative with two real transactions: with a sequence or `updated_at`, the slow one commits after its number was passed and "is never seen" (Variant 5).

### 4.6 Calendars: link, merge, unlink

On `set` with a token and no existing link:

1. `SELECT id, url, "customData" FROM calendar WHERE token = $1`. None: `refused`, `calendar_not_found`.
2. `source_key = sha256(normalise(url) + canonical(customData))`.
3. Another live link of this account has that `source_key`: write the new key as a marker with `merged_into` = the survivor, answer `merged`, and give the survivor **only the fields it never had**. Adding a calendar is not an edit of the one the account already has, so its default name must not replace a chosen one.
4. Otherwise insert the link and the record.

The same fill-only rule holds for any later change that carries a token and reaches a survivor (a restored copy that repeats the creation).

On delete: marker and `DELETE FROM sync_calendar_link`. Later changes to a merged key reach the survivor. A delete of a merged key is ignored: that phone meant its duplicate.

### 4.7 Account endpoints

| Route | Effect |
| --- | --- |
| `POST /v1/account` | "Start sync". Called once, after an explicit sign-in. Creates the row or returns it. 410 if fenced |
| `GET /v1/account` | Counts and creation date, for the account screen |
| `DELETE /v1/account` | 202. Works when sync is paused |
| `POST /v1/account/sign-out-everywhere` | Keycloak `logoutUser` through the `account-deletion` service client. X04 3.3: ends offline sessions |

```sql
-- POST /v1/account                                     -- DELETE /v1/account
BEGIN;                                                   BEGIN;
SELECT pg_advisory_xact_lock(                            SELECT pg_advisory_xact_lock(
  hashtextextended($iss || '|' || $sub, 0));               hashtextextended($iss || '|' || $sub, 0));
SELECT 1 FROM account_deletion                           INSERT INTO account_deletion (issuer, subject)
 WHERE issuer = $iss AND subject = $sub; -- 410            VALUES ($iss, $sub) ON CONFLICT DO NOTHING;
INSERT INTO sync_account (issuer, subject)               DELETE FROM sync_account
 VALUES ($iss, $sub) ON CONFLICT DO NOTHING;              WHERE issuer = $iss AND subject = $sub;
COMMIT;                                                  COMMIT;
```

R04 ran this fence on Postgres: 0 of 150 accounts revived, against 147 of 150 without it. After the commit, a BullMQ job revokes the Apple token if one is stored, then deletes the Keycloak user. 204 and 404 both count as done. A nightly sweep retries rows without `identity_deleted_at`. The fence row leaves one hour after Keycloak confirms, because an old access token passes our guard for up to 5 minutes (X04 3.7).

### 4.8 Errors

Every error body is `{ "code": "...", "retryAfterSeconds": n? }`.

| Status and code | Client |
| --- | --- |
| Network error, timeout, 5xx, unreadable body | Wait: 2 s, doubling to 15 min, random spread. Same batch, `retry: true` |
| 401 | Refresh the token once, then retry once, then wait. **Never a sign-out** (R10 Y7) |
| 403 `ACCOUNT_BLOCKED` | Stop until next launch. Row: "En pause" |
| 404 `SYNC_NOT_STARTED` | State bug or lost row. Phase `paused`, sign in again |
| 410 `ACCOUNT_DELETED` | Phase `off`, keep the data, forget the queue and the token. Nothing is uploaded again without a new sign-in |
| 413 | Undo the freeze, halve the batch size, freeze again under a **new** id. Safe: this answer is given before the body is read |
| 426 `UPDATE_REQUIRED` | Stop until the app version changes. Row: "Mise à jour requise" |
| 429, 503 `SYNC_PAUSED`, 503 `AUTH_UNAVAILABLE` | Wait `Retry-After`, plus up to 50% at random |
| Other 4xx | Our bug. Wait 1 hour, report once. Do not drop anything |

## 5. Mobile, and the shared client core

### 5.1 Local tables

```sql
CREATE TABLE sync_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  phase TEXT NOT NULL DEFAULT 'off',      -- off | joining | on | paused | kept
  capture INTEGER NOT NULL DEFAULT 0,     -- the triggers read this
  account TEXT,                           -- issuer|subject
  epoch TEXT, cursor INTEGER NOT NULL DEFAULT 0,
  needs_full INTEGER NOT NULL DEFAULT 0,  -- a full download is owed
  base INTEGER,                           -- restore point, set by a reset answer
  stage_epoch TEXT, stage_cursor INTEGER, stage_done INTEGER NOT NULL DEFAULT 0,
  schema INTEGER NOT NULL DEFAULT 1,      -- kinds and fields this app knows
  install_id TEXT, environment TEXT,
  hold TEXT, retry_at TEXT, last_ok_at TEXT, last_full_at TEXT
);
CREATE TABLE sync_unsent (
  id INTEGER PRIMARY KEY AUTOINCREMENT,   -- grows: a new edit is always a new row
  kind TEXT NOT NULL, key TEXT NOT NULL,
  field TEXT NOT NULL,                    -- a field name, '*' whole new record, '-' delete
  soft INTEGER NOT NULL DEFAULT 0,
  sent INTEGER NOT NULL DEFAULT 0,        -- 1: part of the current batch
  refused TEXT
);
CREATE INDEX sync_unsent_record_idx ON sync_unsent (kind, key);
CREATE TABLE sync_batch (id TEXT PRIMARY KEY, body TEXT NOT NULL, tried INTEGER NOT NULL DEFAULT 0); -- 0 or 1 row
CREATE TABLE sync_stage (kind TEXT, key TEXT, record TEXT NOT NULL, PRIMARY KEY (kind, key));
CREATE TABLE sync_before_join (saved_at TEXT NOT NULL, records TEXT NOT NULL, added TEXT NOT NULL);
ALTER TABLE user_calendars ADD COLUMN sync_key TEXT;   -- filled with random ids by the migration
```

Domain tables get no `dirty`, `version` or `deleted` column. A deleted record is a deleted row (X05 section 2).

### 5.2 The rules of the queue

"Hard" = the student did it. "Soft" = a repair or a merge proposes it.

| Event | Effect on `sync_unsent` |
| --- | --- |
| Create a record | One hard `*` |
| Edit a field | A hard `*` **not yet sent** exists: only clear its `refused`. Otherwise delete the unsent row of this field and insert a new hard one |
| Delete a record | Remove its unsent rows, insert a hard `-`. Always, even if the server never saw the record: a lost answer may hide that it did. In phase `kept`: no `-` |
| Clear a mark or a subject | A normal edit to null. If a screen deletes the local row, one row per optional field: a missing value reads as null |

A row with `sent = 1` is never changed by an edit. An edit during a send adds a second row for the same field.

### 5.3 How "names only" and "frozen batch" fit together

This is the question left open between X05 (values read at send time), R01 (a retry must repeat the same bytes) and R10 1.1 (a confirmed revision per record).

- **Names until the moment of sending.** Ten edits to one note are one row. Nothing to compact, no old value to send by accident.
- **Bytes from that moment.** The freeze reads the current values and writes them to `sync_batch`, in one local transaction, before the first network call.
- **Rows are matched by `sent`, never by name.** An answer deletes only rows with `sent = 1`. An edit made during the flight has its own row and stays.
- **The confirmed revision is the cursor.** Answer, records and cursor are applied in one transaction. So for every record with no row in `sync_unsent`: local value = server value at `cursor`. One integer is the confirmed revision of all of them.
- **The batch carries `seen`**, the cursor at freeze time, so the server can judge soft changes the same way each time the bytes arrive.

```
freeze()                                   // one synchronous transaction
  rows  = unsent rows with sent = 0 and refused is null, by id
  for each record in order of its first row:
      a soft change first (its soft fields), then a hard change (its hard fields)
      '*' = every field whose local value is not null, plus the token for a calendar
      '-' = delete
      clean text: remove NUL, replace lone surrogates
      a record above 64 kB is marked refused = 'too_large' here and skipped
      stop at 200 changes or 256 kB. Never split one record between two batches
  write sync_batch {id: random, seen: cursor, changes}, set sent = 1 on those rows
```

### 5.4 The state machine

| Phase | Capture | Deletes recorded | Network | Leaves when |
| --- | --- | --- | --- | --- |
| `off` | No | No | None | Sign-in, after `POST /v1/account` succeeds: `joining` |
| `joining` | Yes | Yes | Full download only | Merge committed: `on`. Cancel: `off`, stage and queue emptied, session revoked |
| `on` | Yes | Yes | All | `invalid_grant`, 404 or a restored copy: `paused`. Sign-out with keep: `kept`. Sign-out with remove: records deleted, `off`. 410: `off`, records kept |
| `paused` (session lost, or a restored copy) | Yes | Yes | One token refresh per launch, if a token exists | Sign-in, same account: `on` with `needs_full`. Other account: question, then `joining`. Sign-out: as from `on` |
| `kept` (signed out, data kept) | Yes | **No** | None | Sign-in: as from `paused` |

A delete in `kept` is not recorded: the student is signed out and expects to act on this phone only. The record comes back at sign-in (X01 R06-9 shows what happens otherwise).

**One runner.** A module flag on the phone, a Web Lock on the web. An answer that arrives after its request was given up is thrown away. Each step: decide, one request, one local transaction.

| Situation (first match) | Next step |
| --- | --- |
| `hold`, or `retry_at` in the future | Nothing |
| A batch exists (phase `on`) | Ordinary request with it. `retry` = `tried`; then set `tried = 1` before sending |
| `joining` or `needs_full`, stage not done | Stage request: `{epoch: stage_epoch, cursor: stage_cursor, batch: null}` |
| `joining`, stage done | Decide whether to ask (3.5). Then merge |
| `needs_full`, stage done | Merge |
| Sendable rows exist | Freeze, ordinary request |
| Otherwise | Ordinary request without a batch |

**Invariant 1: a full download never starts while the fate of a batch is unknown.** The order of the table guarantees it. My model lost edits without this rule: a full download can carry the cursor past the version of an accepted batch.

**Answer to an ordinary request, one local transaction:**

1. `reset`: if results came, settle them (point 2). If not, nothing of the batch exists in this database: set its rows back to `sent = 0`, **still hard if they were hard**, and delete the batch. Set `needs_full = 1`, `base = min(base, answer.base)`, `stage_epoch = answer.epoch`, stage empty. Stop.
2. Results present: delete rows with `sent = 1`, except refused fields, which become `sent = 0, refused = reason` (a `*` becomes one row per refused field). For `gone`, delete the local record and its rows. For `merged`, relabel (5.6). Delete the batch.
3. Apply each record (5.5, incremental).
4. `cursor = answer.cursor`. `last_ok_at`, clear `retry_at`.

**Answer to a stage request:** upsert into `sync_stage`, move `stage_cursor`, set `stage_done` when `more` is false. A `reset` here empties the stage, sets `stage_epoch` and lowers `base`, and paging starts again.

**Merge** (5.5, full) is one transaction that also sets `phase = on`, `needs_full = 0`, `epoch = stage_epoch`, `cursor = stage_cursor`, `base = null`, and empties the stage. Killed before the commit: the stage is complete and the merge runs again. Killed after: done.

**Who sets `needs_full`:** return from `paused` or `kept`; `reset`; a new app version that knows more kinds or fields (`schema`); once a week, as a repair whose number of differences is reported and should be zero.

### 5.5 Applying records

`prev` is the cursor before this answer. A record field is **set** when its key is present, also with null.

**Incremental, per record**

| Case | Rule |
| --- | --- |
| Marker | Delete the local row, its tasks if it is an event, and all its unsent rows. Delete wins |
| Marker with `mergedInto` | Relabel (5.6) |
| No local row, hard `-` waiting | Stay deleted |
| No local row, soft `-` waiting | `version > prev`: drop the `-`, insert. Otherwise stay deleted |
| No local row | Insert |
| Field with a hard row (or hard `*` and a non-null local value) | Keep the local value |
| Field with a soft row (or soft `*`), set by the server, `version > prev` | Somebody wrote since we last looked: take it, drop the soft row |
| Field with a soft row otherwise | Keep the local value |
| Any other field | Take the server's value. Never set = null |

After this, a surviving soft `*` becomes soft rows for the fields it still covers.

**Full merge, additional rules.** `prev` is 0 when joining, otherwise the old cursor. `lost` = `base` is set and `prev > base` (this phone saw changes that the restore threw away).

| Case | Rule |
| --- | --- |
| Local record, absent from the download | Soft `*`. **Never delete.** Markers live for ever, so absence means "the server never had it, or lost it" |
| Clean field, never set on the server, not null here | Soft row. This is the first merge, and a new field after an app update |
| Clean field, both have it, they differ, `lost` and `version <= base` | Keep ours, soft row. The server is showing us the past |
| Clean field, they differ, otherwise | Take the server's |

That is the whole answer to R10 1.1. "Cleared" is a set field, so the phone never fills it. "Lost by the restore" is a comparison of two numbers the phone already has.

**Joining** starts by emptying `sync_unsent` and `sync_batch` (they belong to nobody or to another account) and switching capture on. Edits made during the download are therefore hard, and everything else is proposed as soft. Personal events and tasks that equal one in the account (title and time; content and owner) are relabelled to it first.

### 5.6 Relabelling a calendar (K2)

One transaction: copy the values of unsent hard fields from the row of the duplicate to the survivor's row, and move these rows to the survivor's key. Drop the duplicate's `*`, `-` and soft rows. If the survivor is not on this phone, the duplicate's row becomes it: `sync_key`, `id` and `token` change. Move `calendar_events.user_calendar_id` and `activity_logs.calendar_id` from the old id to the new one. After the commit, renew the push subscription.

### 5.7 Capture: triggers, and why

**The reason X05 gives does not decide it.** X05 prefers triggers because an update rollback could bring back a bundle that knows nothing about sync, whose writes the triggers would still catch. An update only reaches binaries with the same native fingerprint (`mobile/app.config.ts:189`, `mobile/RELEASES.md`). If the first sync build has a **new** fingerprint, every bundle published for that runtime contains sync, and there is no older one to roll back to.

R11 section 6.1 wants `expo-secure-store` and the URL scheme in v4.0, which would keep one runtime for both. Three ways:

| Option | Old bundle possible | Cost |
| --- | --- | --- |
| Both native parts in v4.0, 4.1 has the same fingerprint | **Yes** | Triggers become necessary, and an old bundle's database reset would queue a delete for every record (X05 section 2) |
| Hold back one native part until 4.1 | No | Sign-in cannot be tested on the preview channel for weeks (R11, option B) |
| **Both in v4.0, and cut the runtime on purpose with the 4.1 candidate** | No | From that merge, v4.0 binaries get no more updates from main, as with any native change |

I choose the third. `@expo/fingerprint` accepts `extraSources` in `fingerprint.config.js` ([docs](https://docs.expo.dev/versions/latest/sdk/fingerprint/), read today), so one line, `sync-runtime-1`, changes the hash. **Not proven:** the page does not say that the runtime policy reads this file. A 10-minute check before v4.0 (compute the runtime version with and without the line) decides it. If it fails, hold back the second URL scheme.

**I still choose triggers, for a different reason: they fail safe.** With capture in repositories, one forgotten write path means an edit with no queue row. The phone calls the record clean, and the weekly full download then **overwrites the edit**. That is not hypothetical: X05 found two writers outside the obvious repositories (`adaptive-workspace-shell.tsx:153`, and personal events writing checklist rows). Cost is equal (843 against 850 lines).

The strongest argument against: rules in SQL strings, and the web cannot use them. So the triggers stay dumb. They insert a name and nothing else. Every decision is in `client-core`. X05's second choice (repositories plus a test that compares snapshots with the queue) is sound, and I would accept it.

```sql
-- generated from the entity map; dropped before migrations, installed at each launch
CREATE TRIGGER sync_personal_events_time AFTER UPDATE OF starts_at, ends_at ON personal_events
WHEN (SELECT capture FROM sync_state WHERE id = 1) = 1
 AND (OLD.starts_at IS NOT NEW.starts_at OR OLD.ends_at IS NOT NEW.ends_at)
BEGIN
  UPDATE sync_unsent SET refused = NULL
   WHERE kind = 'personal_event' AND key = NEW.uid AND field = '*' AND soft = 0 AND sent = 0;
  DELETE FROM sync_unsent
   WHERE kind = 'personal_event' AND key = NEW.uid AND field = 'time' AND sent = 0;
  INSERT INTO sync_unsent (kind, key, field) SELECT 'personal_event', NEW.uid, 'time'
   WHERE NOT EXISTS (SELECT 1 FROM sync_unsent WHERE kind = 'personal_event' AND key = NEW.uid
                       AND field = '*' AND soft = 0 AND sent = 0);
END;
```

Applying server records sets `capture = 0` first and back to 1 last, inside the same synchronous transaction, so no screen can write in between. `INSERT OR IGNORE` must not appear in a trigger (X05 section 2: it breaks the user's own save). `updateNames` (`user-calendars/repository.ts:88`) gets the same guard, because it writes server data.

### 5.8 The rest of the phone

- **Restored copy.** `install_id` is in `sync_state` (travels with a backup) and in secure storage (does not). At launch: equal, nothing. Different or absent: all unsent rows become soft and unsent, the batch is dropped, phase `paused` (`joining` becomes `off`, `kept` stays `kept`), and the new id is written. **Cannot read the keychain: decide nothing**, try at the next launch (R10 Y10).
- **When to sync:** launch; return to the app (at most every 5 minutes); network back; 2 seconds after an edit; once when leaving; pull to refresh. Not in the background task. Calendars first, so "0 tâches" is never shown while events load.
- **Mass-delete brake.** A freeze that contains more than 20 deletes and more than half of the records of a kind stops with `hold = 'mass_delete'`. The account screen then asks "25 éléments ont été supprimés sur ce téléphone" [Les supprimer partout] [Les récupérer]. It should never appear. It exists for our own bugs.
- **Environment.** The preview and production builds have different `environment` values. A mismatch sets phase `off`.
- **Reset and developer tools.** `reset.ts` deletes `sync_state` first, so the triggers are silent. The screenshot seed refuses to run unless the phase is `off`.
- **Migrations add only.** An update rollback goes to an older sync bundle on a newer database. Unknown kinds and columns are ignored, never rewritten.
- **Moving the blobs** (hidden events, exam choices) to rows happens before accounts, by difference from the source text, so an old bundle's later writes are still picked up (X05 section 6).

### 5.9 How sure are we

**My model.** Four suites (signed in with copies, late and repeated requests and memory purge; join and keep; restore after everyone synced; restore at any time), 60,000 random schedules. 9 ended with an older value winning. No record was lost, revived, or different between devices. I read three of the nine in full and the messages of the others: all are the "twin" case accepted in section 9.

Taking one rule out at a time (failures per suite, 1,500 or 2,500 schedules each):

| Rule removed | Failures |
| --- | --- |
| Answer matched by field name, not by `sent` ("ackByName") | 133 / 36 / 104 / 0 |
| A retry builds a new batch | 24 / 0 / 18 / 0 |
| A restored copy sends its old edits as hard | 46 / 7 / 59 / 0 |
| The client ignores "somebody wrote since" | 66 / 12 / 89 / 0 |
| The server treats soft as hard | 13 / 1 / 3 / 0 |
| After a restore the server's value always wins | 0 / 0 / 19 / 0 |
| Absent from a full download = deleted | 0 / 0 / 109 / 0 |
| No `forgotten` marker | 8 / 0 / 0 / 0 |

**X01, on real databases.** 6,593 random scripts without a database restore (159,368 actions): no failure. 6,300 more with frequent restores: one failure, in one of four shapes it lists and accepts. All 11 hand-written scripts pass.

**What nobody has run:** my exact wire format, on real databases. Four details were added after the model: `forgotten` compares with `<=`, `base` is the smallest of several restores, the fill-only rule of 4.6, and undoing a first merge. The first ticket of step 4 in section 8 is therefore to port this protocol into X01's harness, which has the generator, the judge and 35 planted bugs. Two lessons of X01 go with it: random scripts alone miss bugs, so its hand-written scripts run on every pull request; and one property must be added, "no live task belongs to a deleted event".

### 5.10 Where this differs from X01

| X01 | Here | Why |
| --- | --- | --- |
| The queue holds values, one id per save (this is exactly Todoist) | Names, one id per batch | X05 found names simplest in the real app: a trigger inserts one word, ten saves of a note send one change, nothing to compact |
| A restored copy needs no marker, because it repeats the same ids and the server knows them | Marker and `soft` | **This is the price of names.** A copy's unsent edits have no id yet, so the copy must be told that it is one. My model fails 46, 7 and 59 times without it |
| Push and pull are two calls. An accepted command is kept until a pull has passed it | One call. Results, records and cursor are applied together | X01's bug 2 (accepted, then restored before the pull) cannot happen: either the batch is still there, or the cursor proves that this phone was ahead |
| Ids remembered 180 days, and no phone may be offline longer | 90 days and `forgotten` | No assumption about how long a phone sleeps |
| One restore point per account | A list | A phone can sleep through two restores |

**If the port shows trouble that takes more than a few days, use X01's queue.** Tables, endpoint, merge rules, kinds and screens stay. Only the queue row changes: it gains an id and a value.

## 6. Web

- **Store.** Dexie, behind one module with one write function. `tc-local` for a guest, `tc-account-<id>` for a trusted sign-in, memory for an untrusted one. Zustand keeps view state only.
- **Leaving the old blob.** `tc_web_workspace_v1` is imported by difference under a Web Lock and never written again (X03 section 5.4). An old tab closes its database when a newer version opens (`versionchange`, X03 section 5.3).
- **Signing in** opens the account's own database, so a guest's data and an account's data never share a table. "Tout réunir" copies the guest records in as soft rows. The guest database is left as it was and remembers the account it joined, so a later sign-in does not ask again.
- **Two tabs.** One Web Lock per account runs the sync. Dexie's live queries refresh the other tabs. In memory mode each tab is its own device, which random ids allow.
- **Sign-out.** Send (5 seconds at most), delete the account's database, end the server session and the Keycloak session, return to the guest's data. If something could not be sent, say how many changes and ask to stay or leave.
- **Session.** Server-side, in Redis; cookie `__Host-tc_session`, `HttpOnly`, `SameSite=Lax`; 30 days when trusted, 12 hours otherwise (R05 section 11). The browser calls our server, which adds the token. No token reaches JavaScript.
- **Session lost on a trusted computer:** the data stays, the menu shows "Reconnexion requise", edits wait.
- **Parity slices** of X03 section 4.3, in its order: shared rules, safe store, hide, personal events, checklists, orphans. The limit of 12 calendars goes to 30 on the web and in the server's request check (R10 Y14) before sign-in exists.
- **Print** must respect hidden classes, once they exist.

## 7. Identity and account

### 7.1 Realm

Own realms `timecalendarpreprod` and `timecalendarproduction` on `sso.timecalendar.app`. Before the first user: Keycloak **26.8.4** (V01: 26.8.2 has a critical CVE); offline idle 365 or 400 days, no maximum; `revoke_refresh_token = true`, reuse 2; verification link 24 hours; never "always set password on register form" (X04: account takeover); first and last name removed from the profile; `full_scope_allowed = false`. Never-verified accounts are deleted after 7 days.

| Client | Type | Redirect |
| --- | --- | --- |
| `timecalendar-mobile` | Public, PKCE | `fr.samuelprak.timecalendar://oauth/callback` |
| `app` (web) | Confidential, offline idle 30 days | `https://timecalendar.app/auth/callback` |
| `account-deletion` | Service account | None |

### 7.2 The session on the phone

- Only the refresh token is stored (`expo-secure-store`, after first unlock, this device only). The access token stays in memory.
- One refresh at a time. **Write the new token before using it.** After a **network** error, repeat with the same token, at most 2 times, count kept across restarts, and keep the **last** answer (X04 3.2).
- **Any** `invalid_grant` ends the session: phase `paused`. The description is never read. Every other failure means "wait".
- A disabled and re-enabled account refreshes again by itself (X04 3.3). `paused` must therefore keep the refused token and try it once per launch, before asking the student to sign in.
- New sign-ins use `max_age=0`, not `prompt=login`.
- After every sign-in, compare `issuer|subject` with `sync_state.account`. Same: `on` with `needs_full`. Different: the question of section 2.
- Sign-out offline: the token moves to a "to revoke" slot and is revoked at the next connection. Browser logout does not end an app session, so the app must do it (X04 3.3).

### 7.3 The guard

Issuer, signature, expiry, audience `app`, **`typ === "Bearer"`, and `azp` in (`app`, `timecalendar-mobile`)**. Without the last two, a web ID token passes (X04 3.9). When the keys cannot be loaded: 503 `AUTH_UNAVAILABLE`, not 401.

### 7.4 Deleting the account

1. Two-step confirmation: what goes, what stays. No password.
2. `DELETE /v1/account` (4.7). Our rows are gone when it answers.
3. The job revokes the Apple token, then deletes the Keycloak user, and retries until 204 or 404.
4. This phone asks keep or remove. Keep: phase `off`, plain local data.
5. Another phone: within 5 minutes, 410 `ACCOUNT_DELETED`. Later its refresh fails and it cannot know why: "Reconnexion requise". Both keep their data.
6. The same person signs up again: new subject, new empty account. The kept data counts as "another account", so nothing goes up without an answer.

Fallback for Apple: if the token cannot be revoked, delete anyway and show Apple's steps (R05 section 9.3).

## 8. Operations and rollout, in order

| Step | Content | Gate |
| --- | --- | --- |
| 0. Now, before v4 | Delayed calendar delete **before #706 is promoted**; both native parts and the version header in v4.0; fingerprint check (5.7) | Promotion contains no hard delete |
| 1. v4.0 stable | Foreground refresh, calendar status, "Actualiser" | Two quiet weeks |
| 2. Local groundwork | Marks as rows, snapshots, resolver, orphans, ids trimmed, limits, fractional order, `sync_key`; `client-core` with the rules | 100 generated old databases show the same screens before and after |
| 3. Web without accounts | X03 slices 1 to 6 | Real use on the live site |
| 4. Protocol | Port into X01's harness, then the real server module, then the phone adapter. One kind first (`event_mark`), then the four others | Planted bugs found; 10,000 schedules clean |
| 5. Identity | Keycloak 26.8.4, realms, theme, SES, sign-in, deletion, on preprod | R11 rehearsals 4 to 7 |
| 6. Dark production | Server promoted, all switches off; restore drill 1 to 3 | A phone heals a restored database |
| 7. Beta (4.1) | Runtime cut; internal, then 20 students, French first | 14 days, zero `cursor ahead`, full-download differences at zero |
| 8. Open | February to June, never September. Phone, then web | |

Steps 1 to 3 are worth shipping if the project stops there.

**Switches** (R08 section 5.8): `cloud-sync-enabled`, `cloud-sync-writes-enabled`, `cloud-sync-signups-enabled`, minimum version, per-account block. Deletion ignores all of them.

**Restore runbook.** Pause sync. Fork the cluster at the chosen time, dump and load only our database. Replay the erasure ledger (a hash of each deleted account, kept 40 days in the backup bucket). Then, in one statement:

```sql
UPDATE sync_account SET
  restores = restores || jsonb_build_array(jsonb_build_object('epoch', epoch, 'base', version)),
  epoch = gen_random_uuid();
```

Open pulls, watch, open pushes. Phones send back what the restore lost.

**Nightly jobs:** blank content of markers older than 30 days (no version change: clients never receive it); purge batches at 90 days; delete calendars whose request is older than 30 days, unused since and unlinked; warn, then delete accounts unused for 24 months; retry Keycloak deletions.

**Numbers to watch:** requests by result; time under lock; refused fields by reason; `cursor ahead` (alert at 1); differences found by weekly full downloads (alert above 0.1% of downloads); age of the oldest unfinished deletion (alert at 1 hour); `invalid_grant` rate. No content and no account id in logs.

## 9. Edge cases

### 9.1 Sixteen interleavings by hand

S is the server, A and B are devices. `v11` is a version, `c10` a cursor. `hard(x)`, `soft(x)`, `sent(x)` are queue rows.

1. **Lost answer, newer edit elsewhere.** All at v10. A sets note = "a", freezes b1 (seen 10), sends. S: v11. The answer is lost. B sets note = "b": v12. A retries b1, `retry: true`. S knows b1: returns the first results, applies nothing, and returns the note at v12 ("b"). A deletes `sent(note)`, takes "b", c12. Both show "b", the later arrival. With a new batch id, "a" would have been written again at v13 and B's edit lost.
2. **Edit while the batch is in flight.** A sends "a1". Before the answer, A types "a2": the row `sent(note)` stays and `hard(note)` is added. Answer: ok, note = "a1" at v11. `sent` goes. `hard` protects the screen: it still shows "a2". Next batch sends "a2".
3. **Two devices push at once.** Same event, both c10. A changes the title, B the time. A holds the row lock. B waits. A commits v11. B's `FOR UPDATE` now reads version 11, writes the time at v12, and its answer contains the event at v12 with both changes. A gets v12 at its next request. C, reading in between, sees 10 or 11, never 12 without 11.
4. **The same request arrives twice at once** (a proxy retries). The second waits for the lock, then finds b1 in `sync_batch`. One application, two equal answers. If the id were checked before the lock, both would apply.
5. **Far behind, with edits.** A is at c10 with b1 frozen. S is at v900. Four times: 200 records, `results: null`, `more: true`. A applies the pages. Hard fields keep the local value on screen, `sent` rows stay. The fifth request is less than a page behind: b1 is applied at v901. A soft row in b1 whose record arrives in page 2 at v300 is dropped by A (300 > `prev`), and S skips it too (300 > seen 10). Both sides decide the same way without talking.
6. **A copy restored from a backup.** On Sunday the backup of A holds c50, `hard(note)` = "old" and a frozen b7. On Monday A sends "old" (v51), then the student writes "new" (v60). On Friday the backup goes to A2. No secret, so A2 is a copy: `soft(note)`, b7 dropped, `paused`. Sign-in, same account: full download. The note is set at v60 > 50: soft row dropped, "new" is shown.
   *Variant:* A fell into a lake on Sunday, before sending. The note on S is at v40 <= 50: `soft(note)` stays, is sent with seen = 60, S finds start 40 <= 60 and writes "old". The edit is saved.
7. **A calendar merged into its duplicate while edits wait.** The account has K1 (feed F, server calendar c1, name "Groupe A", v20). On B, the student adds F again: server calendar c2, key K2, one `hard(*)`. Sent in b1. During the flight the student hides K2: `hard(K2.visible)`. S: c2 has the same source key as c1, so K2 is written as a marker into K1 (v21), K1 receives only the fields it never had (name and colour exist, so nothing changes), answer `merged`. B, one transaction: `sent(*)` settled; the row takes key K1, id c1 and c1's token; cached events and activity move from c2 to c1; `hard(K2.visible)` becomes `hard(K1.visible)`; the name becomes "Groupe A"; the calendar stays hidden on screen. Then the push subscription is renewed. Next batch: K1.visible = false, v22. An older copy of B that still edits K2 is led to K1. If it deletes K2, nothing happens to K1.
8. **Session lost, or signed out, with a lost answer and a cleared note** (R10 1.1, first row). All at v10, note "x", task T. A sends b1 (title "t"), v11, answer lost. A signs out and keeps: phase `kept`, b1 stays. On B the student clears the note: null at v12. On A, signed out, the student deletes T: the row goes, nothing is recorded. A signs in again. b1 first: known, ok, records at v11 and v12, c12. The note is set to null and clean on A: cleared. Then the full download: T is live, so it returns. Note: null = null. Nothing brings "x" back.
9. **A merge interrupted halfway.** A new phone with 40 records joins an account of 500. Pages 1 and 2 are in `sync_stage`, stage cursor 400. The app is killed. Meanwhile B edits a record of page 1: v501. Restart: phase `joining`, paging continues at 400, the edited record comes again at v501 and replaces the staged one. The question is shown. Killed: shown again. "Tout réunir": the merge transaction is killed in the middle: SQLite rolls back, the stage is complete, the question is shown again. Second try commits: 38 soft `*`, 2 relabelled twins, phase `on`. The first batch is accepted, the app dies before the answer. Restart: same batch, `retry: true`, known. No duplicate, because every record kept its id.
10. **The database is restored** (R10 1.1, second row). S at v100, epoch E1. The backup is from v80. After the runbook: E2, version 80, `restores = [{E1, 80}]`. A is at E1 c100 and clean. B is at E1 c75.
   A: epoch differs, `reset`, base 80. Full download, `prev` 100 > 80, so `lost`. A title that A has as "new" (v95 before) is "old" at v70 <= 80: `soft(title)`. A record created at v90 is absent: `soft(*)`. A note cleared at v85 is "n" at v60: `soft(note)`, value null. All sent with seen = 80, all start versions <= 80: written at v81 to v83. The clearing survives too. A record deleted at v88 is live again and A inserts it: **accepted**.
   B: `prev` 75 <= 80, not `lost`: takes the server's values.
   C, c100, comes later: the title is now at v81 > base, so C takes it. No fight.
11. **A batch in flight across a restore.** A sent b1 at v90, the answer was lost, then S is restored to v80. A repeats b1 with E1: `reset`, `results: null`. b1 does not exist in this history, so its rows return to **hard** and unsent, and go out in a new batch after the full download. Turning them soft here lost edits in 42 of 1,500 schedules of my model, when another phone had written first.
12. **The account is deleted during a push.** A's push holds the account row. B's student confirms deletion: advisory lock, fence row written, then the `DELETE` waits for A's row lock. A commits v11 and gets its answer. The deletion continues and removes everything, v11 included. A third device C was waiting on the same row: after the commit its `SELECT` finds no row, reads the fence, 410. C goes `off` and keeps its data. A's next request inside 5 minutes: 410. After that: `invalid_grant`, `paused`. C calls `POST /v1/account` with its old token: advisory lock, fence, 410. The account cannot come back.
13. **Deleted here, edited there.** A deletes event E offline. B adds a task to it (v11) and edits its title (v12). A reconnects: marker for E at v13, for its task at v14. B: both disappear. B's later edit of the title, still unsent: `gone`, its row is dropped. On A, "Annuler" within 5 seconds creates E2 with its tasks under new ids, whether or not the delete was already sent.
14. **A refused field in the middle.** A's batch has a title of 700 characters, a note, and 50 other changes. S: title `too_long`, everything else applied. A keeps the title on screen, marked. Its row has `refused` set and is not sent again until the student edits it. The queue is empty otherwise. In X01, a refused command that blocks the queue fails after one script.
15. **A batch older than our memory.** A froze b1 at seen 10, S applied it at v11, the answer was lost, the phone lay in a drawer for 5 months. Memory purged: `forgotten` = 11. The laptop changed the note at v30. A returns: unknown, `retry`, 10 <= 11: the whole batch is soft. The note has start 30 > 10 and is set: skipped. A takes v30. Without the marker, a five-month-old note would win.
16. **A slow old answer.** A's request times out on a train and A gives up on it. A retries and gets c12. The first answer (c11) arrives now: thrown away, because its request is no longer the current one. If it were applied, the cursor would go backwards, which is harmless, and rows of a newer batch would be settled, which is not.

### 9.2 Accepted, with the reason

| Case | Why accepted |
| --- | --- |
| A late offline edit replaces a newer one | Arrival order (3.1) |
| The old phone and its restored copy both live, both hold the same unsent edit; the copy edits further, then the old phone sends the old value | Two living copies of one phone. 9 of 60,000 schedules, plus 143 plain cases the oracle excused |
| Backup restored onto the **same** iPhone: the keychain may come back too, so the copy is not noticed | Batches are still known for 90 days, and an old edit counts as a late edit. INFER, not tested on a device |
| An edit unsent for more than 90 days after a lost answer yields to later ones | Interleaving 15 |
| Two phones hold different values for the same record before the account exists: the first to sign in wins | X01: no clock-free rule can do better. Mostly phones restored from one backup |
| Apple with a hidden address today, Google tomorrow: two accounts | Sign out, keep, sign in to the right one, "Tout réunir". No account merging (R05 section 7) |
| Records deleted after the restore point come back | The marker was lost with the rest. Better too much than too little |
| Feed added again on B while A's delete of the old subscription waits: the delete wins | One more tap. Any other rule can revive deleted things |
| Unsent edits in Safari after 7 days without a visit | Visible line (3.3). No API prevents it |
| A hidden class still sends an alert | The server does not read marks today. Written down, decided later |
| Feeds that change every id and title at once | Orphans, visible. X02 |

### 9.3 Refused

Merging two accounts. Asking the student to choose between two values. Reading a deletion from absence. Syncing the timetable. Any rule that needs a device clock, name or number.

## 10. Size

Production lines, tests extra (about the same again). Estimates are INFER unless a basis is given.

| Part | Lines | Basis |
| --- | --- | --- |
| Local groundwork on the phone (marks as rows, snapshot, resolver, orphans, limits, order) | 1,000 to 1,400 | X05 section 7 (+196 for hidden events alone), X02 section 6 |
| `client-core` (machine, freeze, settle, merge, kinds, limits) | 900 to 1,200 | X01's client is 192 lines and it expects two to three times that in production; X05 pull and queue 312 |
| Phone adapter, triggers, runner, HTTP | 700 to 1,000 | X05: capture 120, map 77, tables 138, runner 250 to 400 |
| Server: sync, registry, links, delayed delete, jobs | 1,200 to 1,600 | X01's server is 158 lines, times three, plus R04 section 6 |
| Server: accounts, guard, deletion, switches, configuration | 900 to 1,200 | Tasks accounts tickets, median 1,050 (R11 7.1) |
| Phone sign-in, account screens, first merge, sign-out, undo | 1,800 to 2,400 | The sister app's phone sign-in: 4,751 with tests (R11 7.1) |
| Web without accounts | 3,200 to 4,600 | X03 section 4.3 |
| Web session, account screens, sync adapter | 1,000 to 1,400 | X03 section 2.4 (230 to 370 for sync) |
| Platform (realms, theme, mail, alerts, drills) | 500 to 800 | R05 section 15 |
| **Total** | **11,200 to 15,600** | plus as many test lines |

**Pull requests, by step of section 8:** steps 0 and 1: 5 to 6. Step 2: 6 to 7. Step 3: 7 to 8. Step 4: 11 to 13. Step 5: 9 to 10. Steps 6 and 7: 5 to 6. Web with accounts: 4. **Total 47 to 54** (R11: 41 to 50).

It is a little above R11, because orphans and undo of the first merge are included. More than a third of it (steps 0 to 3) helps students who never sign in.

## 11. The three weakest points

**1. The `soft` rule is ours.** Everything else has a published twin. `soft` has cousins (`If-Match`, `ifInState`) but no product publishes "conditional, per record, falling back to never-set fields". It decides exactly the rare moments: a restored database, a restored phone, a batch older than our memory. These are the moments with the least practice, on code that must already be in old apps when the day comes. My model says it works. A model has the blind spots of its author. X01's queue of values is closer to Todoist, needs no copy marker, and has run on real databases. Mine has not. I prefer mine for the real app, and I would not argue long against the other.

**2. Silence.** The older edit can win and nobody is told. The session can end and only one line in Settings says so. Each is standard practice. Together they mean that when sync goes wrong, the student finds out from missing data, months later, and support can only look at markers from the last 30 days. The weekly differences counter tells **us**. It does not tell the student.

**3. The price against the demand.** One of 34 public reviews asks for sync (R10 K8). This is 11,000 to 15,000 production lines, a login server with a critical CVE to watch, an Apple key that expires, a restore drill twice a year, and a package shared by two apps, for one maintainer. A textbook design is the right way to build sync. It is no argument that sync should be built. If the first signed-in release were calendars and marks only, a good part of the risk would go, and I could not call that wrong.

## 12. What would make me drop it

| Evidence | What I would do |
| --- | --- |
| Porting this protocol into X01's harness gives failures **without** restores | Take X01's queue of values (5.10) |
| Failures only **with** restores, and still there after a week | Drop `soft` for restores: keep the epoch, let the server win, tell students what happened |
| The runtime policy ignores `fingerprint.config.js`, and v4.0 already contains both native parts | Triggers become mandatory, and `reset.ts` needs a guard in v4.0 itself |
| More than a few percent of feeds have random ids | Ship snapshots first and measure orphans for a term before any account |
| Real accounts above 5,000 records, or lock time above 50 ms at p95 | Per-kind counters, or an engine (R02) |
| Fewer than 2% of active students sign in within 3 months of opening | Freeze the feature. Keep the local groundwork and the web parity, which stand alone |
| A maintained library appears that runs on Expo SQLite and a browser, with a self-hosted Postgres side and a published merge test | Use it for `client-core`. The tables, kinds and screens stay |
| The first release shrinks to marks and subject styles only | X01's document variant: half the protocol code, and a lost answer costs one choice |
