---
kind: decision
id: D03
status: approved
traces-to: [P01, P02, P06]
---

# D03: An edit and its place in the queue are saved together, by name

## Context and evidence

The device must know what the server has not received yet, through crashes, lost answers, updates and copies of
the phone. A lost answer is the most common trap: the server has the change, the device does not know it.

Four ways of remembering ran through the same 79 hand-written scripts and thousands of random ones
([X06](../research/X06-disputed-rules.md)).

| The device remembers | Scripts that break a rule | Random scripts |
| --- | --- | --- |
| The new values, one id per edit | 7 | 6,100 good, 1 failure |
| Field names, one id per edit | 6 | 6,700 good, 1 failure |
| Field names with times, one id per batch | 4 | 5,500 good |
| **Field names, one id per edit, with times** | **3** | **7,100 good** |

The three that remain are an edit made by an app without sync, which the choice below prevents, and twice the same
case: a deletion not sent before signing out, which stays in the queue until the next sign-in
([D04](D04-joining-and-leaving.md)).

Two other facts:

- An update of the app can be withdrawn. The older code then runs on what the newer one wrote, in the same tables and the
  same sync format: another shape has another runtime version ([D11](D11-restore-pause-versions.md)).
- A capture by database triggers works in the real app, and an older app that empties its tables then queues the
  deletion of everything ([X05](../research/X05-mobile-capture-spike.md)).

## Choice

**A queue of names, the standard "outbox" pattern.** One row says "the title of this event was changed", with a
random id, `at` and `seen` of [D02](D02-conflict-rules.md). The value is read from the event itself when the
request is built, so ten edits of a note send one change, and what is sent is what the student sees.

- **Same transaction.** The edit and its row are written together, or neither is.
- **One row per changed field.** Changing a title and a description in one form gives two rows, so a later change of
  the title never touches the row of the description.
- **A second edit of the same field** before the first is accepted replaces that row, and lists its id and the ids it
  had itself replaced. The
  server then recognises the older edit if a copy of the phone sends it within 180 days.
- **A new item** is one row that names all its fields. An edit made before it is accepted adds its own row, and the
  row of the new item stays.
- **An accepted row stays** until the device has downloaded past it. If the server is restored in between, it is
  sent again.
- **A refused row stays** with its reason and is not sent again until the student edits the field. It counts as "not
  in the account" when the student signs out ([D04](D04-joining-and-leaving.md)).
- **One request at a time.** An edit made meanwhile has its own row, so the answer can only settle what was sent.

**One function writes synced data.** Every screen goes through it, on the phone and on the website: it saves the
fields that really changed and adds the rows. The import from the old app, the reset, the demo data and names sent
by the server use another function, which adds none. **Only an explicit deletion by the student queues a
deletion.** Emptied tables never do.

**A test guards against a forgotten path.** In tests, database triggers record every write to synced tables, and
the test fails when a write has no row in the queue. The shipped app has no trigger.

**Never signed in: nothing is recorded.**

**The device downloads everything and compares** ([D04](D04-joining-and-leaving.md), [D11](D11-restore-pause-versions.md))
at the first sign-in, after an update that raises the sync format, when the server announces a restore, and
**when its number of items differs from the number given by the server.** That last check repairs tables emptied by
accident. It runs once per difference.

**Copies of a phone.** Tokens are never copied, so a phone set up from a backup keeps its data and queue, and asks
for one sign-in before it sends anything. The queue belongs to one account and one server address: a preview build
that changes server never sends it elsewhere.

**Unknown is kept.** Fields and kinds that the account sends from a newer version stay in the database untouched.
Changes that name them wait. When the account lacks one of them, at a joining or after a restore, the comparison queues
a change that only fills and waits for the update. Until then the item counts as not in the account, and a sign-out
says it. This says nothing about an edit made on this phone and not sent yet: older code could lose it, so no older
code runs on newer data ([D11](D11-restore-pause-versions.md)). What a device keeps for an item goes away with it, and
comes back with it when the deletion is undone in the same account. Before a write on an item, the phone first gives
their place to the kept values that this version accepts, in the same transaction. If that fails, the write fails too.
Code that reads in order to know what to write does the same before it reads.

**On the website** the same queue lives in IndexedDB on a trusted computer, in memory otherwise
([D08](D08-web-session-and-storage.md)). The code that decides is the same package, `client-core`.

## Options considered

| Option | Why not |
| --- | --- |
| Database triggers write the queue | Cannot forget a path, and catch edits made by an older app. Three of four designs preferred them. They do not exist on the website, must be switched off while server data is written and rebuilt around each migration, and turn an emptied table into deletions. They were never tested with this queue. The test above gives their main benefit |
| Keep the values in the queue | One more copy to keep in line with the item. Failed when an older app edited the same field in between |
| No queue: compare with a copy of the last download | Emptied tables look like deletions. Its author withdrew it |
| A "changed" mark on each item | Does not say which field, nor recognise an answer that was lost |
| One id per batch | Relies on clocks alone for copied phones. A clock one day ahead brought an old value back |
| An existing library | [D01](D01-own-protocol.md). The queue is the small part. Rules, joining and deletion remain ours |

## Tradeoffs and consequences

- **This choice relies on one condition:** no app without the queue can run on a phone that syncs. 4.0.0, the first public
  version, contains the queue, and every screen writes through it. While one write path does not, CI refuses any public build or
  update ([D11](D11-restore-pause-versions.md)). If that cannot be guaranteed, the triggers become necessary.
- If the app's tables are emptied while an edit waits, that edit is lost, because only its name is in the queue.
- The queue was tested in Node with SQLite files, never on a real phone. The shipped code runs the same scripts
  on the phone's database layer before any student uses it.
- About 260 lines on the client in the prototype, without network, screens or sign-in.

## Approval

- D03: approved by advisor (Claude Opus 5.6 xhigh, task cloud-sync-gate-design-r1, round 1),
  2026-12-23, verdict `approve_with_edits`, all edits applied; mandate: "auto until the roadmap is approved";
  evidence `D03-device-memory.md` body sha256 `a11edd2e71bd`
- D03, amendment (no public build while one write path avoids the queue): approved by advisor (Claude Opus 5.6 xhigh,
  task cloud-sync-gate-parallel-roadmap-r1, round 1),
  2026-12-24, verdict `approve_with_edits`,
  required edits applied; mandate: "auto until the end", given with "just rework on the roadmap before"; evidence #737 at `06ecb932`,
  the edits in the commits after it
- D03, amendment (a field never changes, an undo gives back what is unknown): approved by advisor
  (Claude Opus 5.6 xhigh, task cloud-sync-phone-1-advisor-learned-fields-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, edits applied; mandate: "auto until the end"; evidence `main` at `3accc13a3`, #875 at `9216bb361`
- D03, amendment (what the account lacks and the app does not know waits for the update): approved by advisor
  (Claude Opus 5.6 xhigh, tasks repeat-gate-oldApp-r1 and repeat-gate-oldApp-r2, rounds 1 and 2), 2026-12-25, verdict
  `approve_with_edits`, required edits applied; mandate: "hey can we go further and auto until the end this project";
  evidence #906 at `d7b8e1381`
