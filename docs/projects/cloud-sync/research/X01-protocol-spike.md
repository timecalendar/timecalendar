# X01. Protocol spike: does a small push and pull of our own converge?

Hands-on spike, run on 2026-12-23. Code: [`X01-protocol-spike/`](X01-protocol-spike/README.md).

## Summary

1. **Yes, a small protocol of our own on Postgres converges.** The final version ran 6,593 random scripts (159,368 actions) without a server restore and broke no property.
2. **After a server restore it can still lose a value, rarely.** 6,300 more scripts with frequent restores gave two failures. Over all runs I found four ways to lose a value like this, listed below. I would accept them.
3. **It is about 350 lines.** Server 158, client 192. With the shared contract, schema and task ordering it is about 450, plus 75 lines that map records to the existing SQLite tables. This is without HTTP, sign-in, screens or clean-up jobs.
4. **R06's design is right in its main lines, but not safe as written.** The simulator found five real holes in my implementation of it. Two are serious: a phone can stay on an old value forever, and an accepted edit can be lost.
5. **Whole-record last write is not good enough.** When one phone changes the title of an event and another changes its colour, one of the two changes is lost. The smallest failing script has two steps.
6. **Client clocks are not good enough.** One phone that is one minute late loses its newer edit.
7. **A Postgres sequence or `updated_at` as cursor loses changes for good.** I reproduced it with two real transactions: the third device never sees one of the two edits.
8. **One document per account is half the code (169 lines) and nearly good enough.** But a lost answer can bring back an old value, one invalid record blocks everything, and ticking one task sends 36 kB instead of 0.3 kB.
9. **Cost is small.** A full student (865 records) downloads 42 kB compressed. A sync with nothing new is one request of about 0.1 kB each way. Storage is about 0.5 MB per student.
10. **The tests are worth as much as the protocol.** I planted 34 bugs. Some took almost 500 random scripts to find, seven were caught only by hand-written scripts, and five escaped the final runs.

## Recommendations, ranked by confidence

| # | Recommendation | Confidence |
| --- | --- | --- |
| 1 | Cursor = a counter per account, taken under a row lock on the account. Never a sequence, never `updated_at` | Very high. Shown for real, and required by Postgres semantics |
| 2 | Send only changed fields, each change with a UUID the server remembers with its answer | Very high |
| 3 | When a command is repeated, the server also returns the record as it is now | Very high. Without it a phone can stay wrong forever. Missing from R06 |
| 4 | Keep an accepted command on the phone until a pull has passed it | High. Missing from R06 |
| 5 | Treat "this field was cleared" (explicit null) and "this field was never set" (key absent) as different things | High. R06 mixes them |
| 6 | Drop unchanged fields in the repository, not only in the form | High |
| 7 | After a server restore, a phone that is ahead of the restored counter wins over older records | High. R06 lets the cloud win, which loses accepted edits |
| 8 | Port the simulator and the hand-written scripts with the protocol, and keep the planted bugs in the nightly run | High |
| 9 | If the schedule gets tight, fall back to the document variant plus a remembered write UUID. Do not fall back to whole-record writes or client clocks | Medium |

## The question and the setup

Does a small push and pull protocol of our own on Postgres converge without losing data, how much code is it, and which simpler variant is good enough?

| Part | What I used |
| --- | --- |
| Server | Postgres 14.15 in my own container (`postgres:14`, as in `server/docker-compose.worker.yml:8`), `pg` 8.23.1, real concurrent transactions |
| Phone | Real SQLite files through `node:sqlite`, with the committed mobile migrations applied like `mobile/src/test-support/drizzle-sqlite.ts` does. Data, outbox and cursor are in one file and change in one transaction |
| Records | Calendar subscription, personal event, checklist item, hidden event, exam choice, subject style |
| Tests | fast-check 4.11.1. A script is a list of actions for 2 to 4 phones and 1 or 2 accounts |
| Judge | It knows what each student did and saw, not how the protocol works. Every test value is unique, so a value names the edit that wrote it. The same judge is used for every variant |

**What a script can do:** add, edit, delete, undo, reorder, send a value that is too long, sync in one go or one request at a time, lose a request, lose an answer, send the same request twice at the same moment, replay an old request, get a Wi-Fi login page, kill the app between two SQL statements, clone a phone from an OS backup, update an old app, sign in and out (keep or remove), move the clock by up to two days, snapshot and restore the server, and hold one phone's transaction open while another one commits.

**Differences between the real shapes and R06 (OBSERVED at 02f4ed27):**

- `user_calendars` on mobile has no colour (`mobile/src/db/schema.ts:101`). R06 lists one. The web app has one (`web/src/modules/calendar/store/workspacePersistence.ts:61`).
- Exam choices are four lists in a stored blob (`mobile/src/features/calendar/data/exam-overrides.ts:29-34`), and hidden events are a blob too. Sync needs one row per key, so I added two tables.
- Checklist items have an integer `order`. I added a text `position`.

## Results per variant

All variants share the tables, the client shell and the simulator. "Smallest script" is what fast-check shrank to, unless I say it was hand-written.

| Variant | Properties it breaks | Verdict |
| --- | --- | --- |
| **1. Field-level last write, server order** | None without a server restore. P4 rarely after one | **Use this** |
| 2. Whole-record last write, server order | P4 | No |
| 3. Last write by client clock, per field | P4 | No |
| 3b. Last write by client clock, whole record (a plain `updatedAt` column) | P4 | No |
| 4. One document per account, ETag, three-way merge on the phone | P4, P7, P8, and P3 after a restore | Fallback only |
| 5. Cursor from a sequence, or from `updated_at` | P1 | No |

P1 convergence, P2 no silent loss, P3 deleted stays deleted, P4 independent changes survive, P7 my edit stays on my screen, P8 it finishes (R06, section 5.4).

### Variant 2: whole record

```
2 devices, all signed in to account 0, 1 shared personal event
  edit d=1 field=0   (title)
  edit d=0 field=1   (colour)
=> P4: color ends as "#000002", although device 0 had replaced it with "#000005"
```

Found after 2 to 70 scripts depending on the seed. It is one changed line in the client, so it saves nothing.

### Variant 3: client clock

```
2 devices, all signed in to account 0, 1 shared subject
  clock d=0 minutes=-1
  edit d=0 field=0   (title)
=> P4: customTitle ends as "customTitle-1", although device 0 had replaced it with "customTitle-2"
```

The phone's own edit is refused because its clock is one minute behind the phone that created the record. It is also more code than variant 1 (10 lines), because each field needs a stored time.

### Variant 4: one document per account

The phone keeps the last document it saw, merges by field, and sends the whole document with the version it is based on.

**A lost answer brings back an old value (P4, hand-written script).**

```
d1 sets the title to 2 and sends it. The server saves it. The answer is lost.
d0 downloads 2, changes it to 3, sends it.
d1 syncs again: it still thinks 2 is unsent, and sends it over 3.
=> P4: customTitle ends as "customTitle-2", although device 0 had replaced it with "customTitle-3"
```

The simulator found the same thing with a cloned phone. The server would have to remember the UUIDs of recent writes, which is the first step back towards variant 1.

**One invalid record blocks everything (P8).** Smallest script: one title that is too long. No later change of that phone is ever saved.

**After a server restore,** deleted records come back (P3) and a phone that is behind can overwrite a newer edit (P4), because one version for the whole document cannot say which record is newer.

**A value changed and changed back is lost (P7).** The phone compares with its last copy, sees no difference, and lets a download replace what the student just set.

What is good about it: half the code, a trivial server, a first upload in 2 requests, and no tombstone or command tables. It passed the other ten hand-written scripts.

### Variant 5: the commit-order gap, for real

`sim/gap.ts` opens two transactions of one account. A takes its number first and commits last. The output:

```
Postgres sequence
  B commits while A is still open
  laptop, first pull : sees [B]
  laptop, second pull: sees []
  laptop, third pull : sees []
  => A IS NEVER SEEN
updated_at = now()
  B commits while A is still open
  laptop, first pull : sees [B]
  laptop, second pull: sees []
  laptop, third pull : sees []
  => A IS NEVER SEEN
per-account counter
  B waits for A
  laptop, first pull : sees []
  laptop, second pull: sees [A,B]
  laptop, third pull : sees []
  => nothing lost
```

This matches the Postgres 14 manual, checked on 2026-12-23: `nextval` is built "to avoid blocking concurrent transactions" ([sequences](https://www.postgresql.org/docs/14/functions-sequence.html)), and `now()` returns "the start time of the current transaction" ([dates](https://www.postgresql.org/docs/14/functions-datetime.html)).

In the full simulator, the hand-written script "two pushes at once, one slow to commit, a third phone reads" ends with the third phone showing `customTitle-1` while the server has `customTitle-5` (P1), for both kinds of cursor. **Random search did not find it:** no failure in 561 scripts with a sequence and 578 with `updated_at` (seed 63, no restores). Without the hand-written script I would have called this cursor safe.

**A trap I fell into:** my first version of this bug passed 1,230 scripts. It still updated the account row inside the transaction, and that lock made the pushes run one after another. An implementation can look safe for the same accidental reason, until someone removes that line.

## What the simulator found in my own implementation of R06

I started from R06's rules. These are real protocol bugs, each fixed and kept as a planted bug.

| # | What happened | Fix | Was it in R06? |
| --- | --- | --- | --- |
| 1 | **A phone stays on an old value forever.** Its answer is lost, the student signs out and keeps the data, another phone changes the same field, the first phone signs in again. The full merge keeps the unsent value on screen, the server answers "ok" because it knows the UUID, and the cursor is already past the newer value | On a repeated command, the server also returns the current record | No. Sections 2.3 and E3 together lead to it |
| 2 | **An accepted edit is lost.** The server accepts it, then is restored before the phone's next pull. The phone has already forgotten the command, and its cursor does not show that it was ahead | Keep accepted commands until a pull has passed them | No |
| 3 | **A server restore undoes accepted edits.** R06 says the cloud value wins in a full merge | Store the counter at the time of the restore (`base`). A phone with a cursor above it wins for records at or below it | R06 says the opposite |
| 4 | **A form that saves every field undoes another phone's edit** | `save` drops fields that did not change | R06 C17 asks this of the form only |
| 5 | **After a restore, a cloned phone overwrites a newer edit,** because the merge gave the same unsent create a new UUID | The merge keeps existing commands and their UUIDs | Not mentioned |

Smallest script for bug 1, no restore needed (hand-written, fails without the fix):

```
edit d=1 title, send it, lose the answer, sign out d=1 and keep the data
sync d=0, edit d=0 title, sync d=0, sign in d=1
=> P1: subject/algebra is customTitle-2 on device 1 and customTitle-3 on the server
```

Smallest script for bug 3:

```
edit d=0, sync d=0, sync d=1, restore the server, sync d=0
=> P4: customTitle ends as "customTitle-1", although device 0 had replaced it with "customTitle-2"
```

## R06, claim by claim

| R06 claim | Verdict | Evidence |
| --- | --- | --- |
| I1 only a person's delete deletes | **Right** | Deleting what a full pull does not contain loses data after 12 scripts (P2). R01's softer rule, "delete it if it has no unsent change", fails after 12 too |
| I2 small commands with a UUID | **Right, incomplete** | Needs the current record on repeats (bug 1) |
| I3 server order, counter per account | **Right** | Variants 3 and 5 |
| I4 one file, one transaction | **Right** | Saving the cursor first loses a download when the app is killed (P1, 49 scripts) |
| I5 a pull never overwrites an unsent field | **Right** | P7 after 12 scripts without it |
| I6 owner, environment, epoch, **install marker** | **Marker not needed by this protocol** | The server keeps nothing per device, so a clone is just one more device. Clones are in the scripts. The marker may still be useful for push tokens |
| I7 server key is (account, record id) | **Right** | P1 after 3 scripts without the account in the key |
| I9 a refused command does not block | **Right** | P8 after 1 script without it |
| 2.1 items with a tombstone, choices without | **Right** | |
| 2.2 start and end are one field | **Right** | Split, an event ends before it starts |
| 2.2 match calendars on the phone by id, then URL | **Not needed** | The phone only has tokens. The server knows the URL and answers `merged` with the id to use |
| 2.2 union of hidden at first merge | **No special case needed** | The normal rule gives the same records |
| 2.3 local fills what is empty in the cloud | **Wrong as written** | It brings back a note the student cleared (hand-written script, P4) |
| 2.3 one merge algorithm | **Right** | 35 lines cover first sign-in, return, app update and restore |
| 2.3 cloud wins after a new epoch | **Wrong** | Bug 3 |
| 3.2 deletes made while signed out are not sent | **Right, incomplete** | Unsent changes to that record must be dropped with it |
| C18 undo creates a new id | **Right** | With the old id the task disappears (P2, 334 scripts) |
| 5.4 P10, sign-in order | **Holds** | 60 pairs of runs gave the same records. In 7 of them some field values differed |
| 5.5 "if one survives, the generator is too weak" | **Right, and it happened** | See the next section |

**First-merge ties are worse than R06 suggests.** When two full phones hold different values for the same record, the first to sign in wins. If a student signs in on the old phone first, its older title beats the newer one on the new phone. No clock-free rule can fix this. It only concerns records that both phones share, so mostly phones restored from the same backup.

## Planted bugs: what the tests catch

34 bugs: the 11 of R06 section 5.5, three more variants, and 20 others (mine, and rules of R01 and R06 taken literally). "Random" is the number of scripts before the first failure in the final run (seed 61 with restores, 62 and 63 without, 60 to 95 seconds each). With seed 61 the correct protocol itself fails at script 535, after a restore, so a "failure" at 535 does not count as finding a bug.

| Bug | Random | Hand-written script |
| --- | --- | --- |
| R06-1 latest row wins | 2 (P4) | Found |
| R06-2 cursor saved before the data | 49 (P1) | Not covered |
| R06-3 missing record deleted | 12 (P2) | Not covered |
| R06-4 server forgets command UUIDs | 28 without restores, none in 533 with them | Found (P4) |
| R06-5 key without the account | 3 (P1) | Found |
| R06-6 every task renumbered | **Not found** | Found (P4) |
| R06-7 cursor from a sequence / from `updated_at` | **Not found** in 561 / 578 without restores. With restores it fails after 12, but because of how I planted it, so not counted | Found (P1), both |
| R06-8 start and end apart | 487 (P4) | Found (P4) |
| R06-9 signed-out deletes are sent | 467 (P2) | Found (P2) |
| R06-10 a pull creates commands | 9 (P8) | Found |
| R06-11 undo with the old id | 334 (P2) | Not covered |
| Cleared field filled again (R06 as written) | **Not found** in 678 | Found (P4) |
| Cloud wins after a restore (R06 as written) | 12 (P4) | Not covered |
| Repeat without the current record (bug 1) | 219 (P1) | Found (P1) |
| Accepted command forgotten (bug 2) | **Not found** in this run, found by an earlier run after 532 | Found (P4) |
| New UUID in the merge (bug 5) | **Not found** in this run, found by an earlier run | Not covered |
| Unchanged fields sent (bug 4) | 97 (P4) | Not covered |
| Client clock, per field / whole record | 109 / 2 (P4) | Not covered / found |
| Full pull skipped after an app update | **Not found** | Found (P1) |
| Epoch not changed, pull overwrites unsent, deleted record back, kept edits not queued, wrong answer on repeat, stale cursor after Keep, blocked queue | 1 to 355 | Partly |
| New UUID for every retry | Stopped by an error of the simulator, so not counted | Found (P4) |
| **No row lock on the account** | **Not found** in 708. An earlier run found it after 411 (P1) | Not found |
| **UUIDs checked before the lock** | **Survives** | Survives |
| **Server keeps the tasks of a deleted event** | **Survives** | Survives |
| **Late task for a deleted event accepted** | **Survives** | Survives |

The last two leave tasks nobody can see. No property forbids that, so the judge is silent. Add one: "no live task belongs to a deleted event". The two bugs about the lock need a targeted test in the real suite.

**What this means for the plan**

- Random scripts alone are not enough. In an early run, eight planted bugs were still alive after 2,166 scripts each.
- What helped: each script uses few record kinds and switches some actions off, phones start with shared records, and one action holds a transaction open on purpose.
- One bug could not be found because the generator never moved only the end of an event. Only the planted bug showed me that.
- More than half of the red runs on the core were mistakes of the judge, not of the protocol. Expect to spend time there. Seeds and shrinking made each one a matter of minutes.

## What can still be lost after a server restore

All need a database restore, and the counter can only help so much. I accept them:

1. Two phones were both ahead of the backup, by different amounts. The first to sync wins.
2. Another phone changes a different field of the same record before the phone that is ahead comes back. The version is per record, so the older value of the first field stays.
3. A phone never got its answer, then the restore, then a newer edit elsewhere. The phone sends its old edit again and wins.
4. The restore removed the record, and a phone creates it again. A field that had been cleared may be filled by another phone's old value.

Also, items deleted since the backup come back, as R06 E8 says. A version per field would fix 2. I do not think it is worth it.

## Measurements

One realistic student: 5 calendars, 200 personal events, 500 tasks, 60 subject styles, 60 hidden events, 40 exam choices, so 865 records. Function calls with real JSON, no HTTP and no network. **The machine was shared with other agents (load 15 to 20 on 16 cores), and times moved by a factor of two between runs. Trust the sizes, and read the times as an order of magnitude.**

| Step | Variant 1: commands | Variant 4: document |
| --- | --- | --- |
| First upload | 12 requests, 218 kB up (64 kB gzip), 244 kB down (61 kB) | 2 requests, 159 kB up (36 kB) |
| First download on a new phone | 3 requests, 191 kB (42 kB gzip) | 1 request, 159 kB (36 kB gzip) |
| Nothing changed | 1 request, 136 B up, 96 B down | 1 request, 122 B up, 69 B down |
| One task ticked | 2 requests, 400 B up, 478 B down | 2 requests, **159 kB up (36 kB gzip)** |
| Other phone receives it | 1 request, 322 B down | 1 request, **159 kB down (36 kB gzip)** |

| Time, median | Variant 1 | Variant 4 |
| --- | --- | --- |
| First upload | 0.3 to 0.6 s | 0.06 to 0.12 s |
| First download | 50 to 100 ms | 40 to 70 ms |
| Nothing changed | 1.6 ms | 13 to 26 ms, mostly comparing the document on the phone |
| One task ticked | 9 to 22 ms | 34 to 57 ms |

- **The first upload downloads everything again,** because the phone's own records are newer than its cursor. The answer already says which counter value the push reached. If the server also said where it started, a phone that was up to date could skip its own echo. Not tried.
- **My first client was quadratic.** It read the whole outbox again for each answer, and a first upload took more than 1.6 s. An index and a query by UUID fixed it. Watch for this in the real client.

**Storage per student**

| Table | Rows | Table | Indexes |
| --- | --- | --- | --- |
| `sync_record` | 865 | 235 kB | 127 kB |
| `sync_command` | 866, one more per edit | 123 kB | 44 kB |
| `sync_document` (variant 4) | 1 | 72 kB | 1 kB |

About 0.5 MB per student, or 5 GB for 10,000 students like this one. `sync_command` only grows, so it needs a retention job.

**Push throughput** (500 students at once, one Node process, 10 connections, `fsync` on)

| Push | Rate | Median wait |
| --- | --- | --- |
| One edit | about 330 pushes per second | 1.2 s, almost all in the queue |
| 100 new tasks | about 180 pushes per second, so 18,000 records per second | 1.8 s |
| Whole document (variant 4, 30 students) | about 300 per second | 88 ms |

The lock is per account, so students do not wait for each other. The limit here is the disk and the 10 connections. 10,000 students opening the app within ten minutes is about 17 per second.

## Lines of code

Without blank lines and comments.

| Part | Variant 1 | Variant 4 |
| --- | --- | --- |
| Server, with tables | 158 | 36 |
| Client | 192 | 133, with its migration |
| Record kinds, checks and wire types | 31 | part of these |
| Client migration | 44, of which about 20 load the existing migrations | same loader |
| Task ordering | 22 | 22 |
| Mapping to the existing SQLite tables | 75 | 75 |
| **Protocol only (server + client)** | **350** | **169** |

Compared with variant 1: variant 2 changes 1 line, variant 3 adds 10 and removes 8, and variant 5 adds 6 and removes 5 (sequence).

The simulator, planted bugs and hand-written scripts are about 1,100 lines, three times the protocol. INFERRED: production code will be two to three times larger than the prototype, with HTTP, sign-in, logs, clean-up jobs and screens for refused changes.

## Recommended protocol

### Tables

```sql
create table sync_account (
  account_id uuid primary key,
  epoch      uuid   not null default gen_random_uuid(),
  base       bigint not null default 0,  -- counter value at the last database restore
  version    bigint not null default 0   -- the per-account counter
);
create table sync_record (
  account_id uuid    not null references sync_account on delete cascade,
  kind       text    not null,
  key        text    not null,
  version    bigint  not null,
  deleted    boolean not null default false,
  data       jsonb   not null,
  unique_key text,                        -- normalised feed URL, calendars only
  updated_at timestamptz not null default now(),
  primary key (account_id, kind, key)
);
create unique index sync_record_version on sync_record (account_id, version);
create unique index sync_record_unique  on sync_record (account_id, kind, unique_key) where not deleted;
create table sync_command (
  account_id uuid  not null references sync_account on delete cascade,
  id         uuid  not null,
  result     jsonb not null,
  created_at timestamptz not null default now(),
  primary key (account_id, id)
);
```

On the phone, in the same file as the data:

```sql
CREATE TABLE sync_state (
  id integer PRIMARY KEY CHECK (id = 1),
  state text NOT NULL DEFAULT 'never',          -- never | connected | kept
  account text, epoch text,
  cursor integer NOT NULL DEFAULT 0,
  schema_version integer NOT NULL DEFAULT 0
);
CREATE TABLE sync_outbox (
  seq integer PRIMARY KEY AUTOINCREMENT,
  command_id text NOT NULL UNIQUE,
  kind text NOT NULL, key text NOT NULL,
  patch text,                                   -- JSON of changed fields, NULL for a delete
  accepted integer,                             -- account counter when the server took it
  refused text                                  -- refusal code: kept, shown, not sent again
);
CREATE INDEX sync_outbox_record ON sync_outbox (kind, key);
```

### Push

One transaction:

1. `select epoch, base, version from sync_account where account_id = $1 for update`. This lock is what makes the cursor safe.
2. Another epoch: answer `{ epoch, base, reset: true }` and change nothing.
3. Read the known command UUIDs, **after** taking the lock, and the records they touch.
4. Apply the new commands in memory. Each changed record takes the next counter value.
5. Write the records, the command results and the counter, then commit.

Real request and answer from the prototype. It holds the same feed under another token, a normal edit, and a title of 81 characters:

```json
POST /v1/sync/push
{ "epoch": "5b0c7f7e-0000-4000-8000-0000000000e1",
  "commands": [
    { "id": "c0000000-0000-4000-8000-000000000003", "kind": "calendar",
      "key": "ca000000-0000-4000-8000-000000000002",
      "set": { "token": "tok-B", "name": "My group", "visible": true, "createdAt": "2026-09-02T08:00:00.000Z" } },
    { "id": "c0000000-0000-4000-8000-000000000004", "kind": "personalEvent",
      "key": "e1000000-0000-4000-8000-000000000001", "set": { "title": "Dentist, bring card" } },
    { "id": "c0000000-0000-4000-8000-000000000005", "kind": "personalEvent",
      "key": "e1000000-0000-4000-8000-000000000001", "set": { "title": "xxxx... (81)" } } ] }

{ "epoch": "5b0c7f7e-0000-4000-8000-0000000000e1", "base": 0, "version": 3,
  "results": [
    { "id": "c0000000-0000-4000-8000-000000000003", "status": "merged", "into": "ca000000-0000-4000-8000-000000000001" },
    { "id": "c0000000-0000-4000-8000-000000000004", "status": "ok" },
    { "id": "c0000000-0000-4000-8000-000000000005", "status": "refused", "code": "invalid:title" } ],
  "records": [] }
```

A repeated command gives its first result **and the record as it is now**. Here the first phone repeats its create, after the second phone changed the title:

```json
{ "epoch": "5b0c7f7e-0000-4000-8000-0000000000e1", "base": 0, "version": 3,
  "results": [ { "id": "c0000000-0000-4000-8000-000000000002", "status": "ok" } ],
  "records": [
    { "kind": "personalEvent", "key": "e1000000-0000-4000-8000-000000000001", "version": 3,
      "data": { "title": "Dentist, bring card", "color": "#3355FF",
                "time": { "startsAt": "2026-10-05T12:00:00.000Z", "endsAt": "2026-10-05T13:00:00.000Z" } } } ] }
```

A delete is `{ "id": "...", "kind": "personalEvent", "key": "...", "delete": true }`.

| Status | What the phone does |
| --- | --- |
| `ok` | Marks the command accepted at `version`. Deletes it once a pull has reached that value |
| `gone` | The record was deleted elsewhere. Drops it and its unsent changes |
| `merged` | Drops its copy and points its unsent changes to `into` |
| `refused` | Keeps the value on screen with the reason, and does not send it again until it is edited |

### Pull

```json
POST /v1/sync/pull
{ "epoch": "5b0c7f7e-0000-4000-8000-0000000000e1", "cursor": 2, "limit": 500 }

{ "epoch": "5b0c7f7e-0000-4000-8000-0000000000e1", "base": 0,
  "records": [ { "kind": "personalEvent", "key": "e1000000-0000-4000-8000-000000000001", "version": 3, "data": { "title": "Dentist, bring card", "...": "..." } } ],
  "cursor": 3, "more": false }
```

- Query: `where account_id = $1 and version > $2 order by version limit $3`. The account row is read before the records.
- A deleted record is `{ "kind", "key", "version", "deleted": true }`.
- Another epoch, or a cursor above the counter: `{ "epoch", "base", "reset": true }`. The phone then pulls everything from cursor 0 with a null epoch and merges.
- An answer without an `epoch` is a network error. That covers Wi-Fi login pages.

### Full merge on the phone

Used for first sign-in, return after Keep, app update and a new epoch. All pages first, then one SQLite transaction:

1. Another account: empty the outbox. New epoch: accepted commands become unsent again, with the same UUID. Same epoch: delete them.
2. For each local record:
   - Unknown to the cloud: keep its unsent create if there is one, else queue the whole record.
   - Deleted in the cloud: delete it.
   - Live in the cloud: unsent fields stay. Fill only fields whose key is **absent** in the cloud data. If the phone's cursor was above `base` and the record's version is at or below `base`, send every field that differs.
3. Apply the cloud records with unsent changes on top. Save the cursor, epoch, account and app schema version.

### After a database restore

Run this before opening the server to phones: `update sync_account set epoch = gen_random_uuid(), base = version;` The simulator does the same thing, one account at a time.

## What the prototype did not cover

- **HTTP, sign-in, rate limits, request size limits and version checks.** The requests are function calls.
- **The real mobile stack.** I used `node:sqlite`, not `expo-sqlite` with Drizzle. A kill is simulated by closing the file inside a transaction, not by killing a process.
- **Type checking.** A local rule on this machine blocks it, so the TypeScript ran but was never checked.
- **The web client,** several tabs, and local storage in a browser.
- **Derived things (P13):** reminders, widgets, push registration, activity read position.
- **Quotas** are in the code but no script reaches them. Splitting a batch after a "too large" answer is not written.
- **Clean-up jobs:** command retention, emptying the text of deleted records, account deletion. A command older than the retention would be applied again, so the retention must be longer than the longest offline time we accept.
- **Clocks (P9)** hold by construction: the client never reads one. I did not test it as its own property.
- **Volume.** About 12,900 scripts in the final runs. R06 asks for 100,000 a night. The last real protocol bug showed up at script 532 of a run, late in the work, so rare cases may remain.
- **First-merge order of tasks.** R06 puts local-only tasks after cloud tasks. I kept positions as they are.

## What would change my mind

- **Towards the document variant:** if v1 synced only hidden events, exam choices and subject styles. They are few and small, and a lost answer would cost one choice.
- **Towards an existing engine:** if the owner wants live updates or sharing. This protocol has neither, and adding them would remove its main advantage, its size.
- **Against this protocol:** if a nightly run of 100,000 scripts kept finding new kinds of failure that do not involve a restore. In my last 6,593 such scripts there were none.
- **On the row lock:** if one account could have many writers. A student has a few devices.

## Open questions

| Question | My default |
| --- | --- |
| How long does the server remember command UUIDs? | 90 days, as R06 E3 says. After that, a phone whose answer was lost can bring back one older value. Accept it |
| Do we accept the four losses after a restore? | Yes. Write them in the restore runbook |
| Should a push skip the echo of its own records? | Later. It halves the first upload and changes nothing else |
| One JSON column per record, or one table per kind? | One JSON column, checked by the shared contract. Six typed tables would multiply the server code for no gain in the merge |
| Where do the simulator and planted bugs live? | Next to the shared contract, with the hand-written scripts in the normal test run and the random ones at night |
