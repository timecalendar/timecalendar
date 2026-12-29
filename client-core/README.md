# @timecalendar/client-core

The rules the website and the phone app share, so both give the same answer.
Consumed as TypeScript source (`workspace:*`, no build step).

| Import                                      | What it holds                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------ |
| `@timecalendar/client-core/classes`         | Finding a class again after the school changed it, and its marks         |
| `@timecalendar/client-core/subjects`        | The key that identifies a subject, text and colour cleaning              |
| `@timecalendar/client-core/exams`           | Exam detection, and the student's own exam marks                         |
| `@timecalendar/client-core/events`          | The form of a personal event, and the dates of one that repeats          |
| `@timecalendar/client-core/tasks`           | The order of tasks, their class or event, and the check of a text        |
| `@timecalendar/client-core/limits`          | Longest texts, and the limits of an account                              |
| `@timecalendar/client-core/import-recovery` | What to do after a link that gave no calendar, with its texts and guides |
| `@timecalendar/client-core/pictures/*.png`  | The pictures of the guides, drawn by `test/tools/pictures.ts`            |
| `@timecalendar/client-core/sync`            | The contract of the account sync                                         |
| `@timecalendar/client-core/sync/*`          | What fills it, one folder each (below)                                   |

`@timecalendar/client-core/published-texts` holds no rule: it is the one date that
makes the public texts about the account appear.

`web/` and `mobile/` use it, and neither has a rule of its own beside it.

- The source is plain TypeScript: no React, storage, schema library, DOM,
  network, or regular expression with Unicode classes. `test/purity.test.ts`
  keeps it that way.
- `examples/rules.json` and `examples/classes.json` are tables of examples.
  Both run on the package, on the website (`sharedRules.test.ts` and
  `sharedClasses.test.ts` in `web/src/modules/calendar/business/`) and on the
  phone (`shared-rules.test.ts` and `shared-classes.test.ts` in
  `mobile/src/features/calendar/data/`). Change a rule here, and add its example.
- `examples/events.json` and `examples/tasks.json` run in the same three places:
  `sharedEvents.test.tsx` and `sharedTasks.test.ts` on the website,
  `personal-events/form/values.test.ts` and
  `event-checklists/data/shared-tasks.test.ts` in `mobile/src/features/`. Only the
  drag of the phone's list counts places by itself, and `test/tasks.test.ts`
  compares it with the shared move.
- `examples/repeats.json` runs there too: `sharedRepeats.test.ts` on the website and
  `personal-events/data/shared-repeats.test.ts` on the phone, each with the time zones
  of its own tests. The tests of a store can import what reads its edits
  (`@timecalendar/client-core/test/seriesEdits`), and no code of an app may.
- Each app compiles the source with its own tools. A pattern with the `u` flag
  must not name halves of emojis: Babel can rewrite it into another pattern.
- A change here reaches the students' phones with the next app update, like a
  change in `mobile/`.
- Students' saved customizations are stored under the subject key: a change to
  `normalizeSubjectKey` loses them. Compute it once, from a raw title, and use a
  stored key as it is: the key of a key can be the key of another subject. The
  `SubjectKey` type tells the two apart.
- A personal event keeps a title, a place and notes of any length, as the phone
  does. An account refuses the longest ones (`ACCOUNT_LIMITS.texts.personalEvent`).

## Account sync

The messages and the rules are in
[design.md](../docs/projects/cloud-sync/design.md), "Data and contracts". This
package gives them types, examples, the interfaces between the parts, and the
engine that both apps ship. No app uses any of it yet.

| Folder               | Import                | What it holds                                                                                          | Filled by |
| -------------------- | --------------------- | ------------------------------------------------------------------------------------------------------ | --------- |
| `sync/contract`      | `sync`                | Kinds, messages, routes, and the interfaces of the storage, the network, the comparison and the client | T50       |
| `sync/testing`       | `sync/testing`        | Storage in memory, the cases every storage must pass, stand-in client, ready contents for the screens  | T50       |
| `sync/engine`        | `sync/engine`         | `createSyncClient` (`CreateSyncClient`) and the rows of an edit (`QueueEdit`)                          | T19       |
| `sync/comparison`    | `sync/comparison`     | `Compare`: a device against a full download                                                            | T42       |
| `sync/configuration` | `sync/configuration`  | Reading the public configuration (`ClientConfiguration`)                                               | T16       |
| `sync/format`        | `sync`, `sync/format` | `SYNC_FORMAT`, which the store build of the phone app reads too                                        | T50       |

A change of the contract is a pull request of its own.

**An app says a format once it has a place for all of it.** `SYNC_FORMAT` is 2 since
repeating events, and the website and the phone both say it. When a next one comes first in
this package, each app goes on saying 2 from a constant of its own beside `SYNC_FORMAT`: it
keeps the new fields and kinds as they came, and says nothing of them.
`format.test.ts` holds the names, types and required fields of each format. Those of a
format that an app already says never change.

### A storage

A storage does not decide anything. The engine calls `read`, decides, then hands
`apply` a list of finished operations and the `revision` it had read. The storage
writes the list in one transaction, or nothing.

- **Why a list, and not a transaction the engine runs.** An IndexedDB transaction
  closes as soon as something else is awaited, and one of SQLite is synchronous on
  the phone. A list needs no wait, so both databases can write it at once. A page
  and its position, a deletion and the text to offer back, the end of a download
  and the data it replaces are each one list.
- **Why a revision.** The student writes while the engine thinks, or in another
  tab. `apply` compares the revision inside its transaction: when it changed, it
  writes nothing and answers `stale`, and the engine reads and decides again. So a
  late answer never writes over an edit, nor after a sign-out. A counter in memory
  is enough for the phone, where one process writes. The website keeps it in the
  database, because every tab writes.
- **Calls take effect in the order they were made.** A `read` or an `apply` called
  after an `apply` sees its result, also when nobody waited for that one.
- **The student's edits** do not go through `apply`. The write function of each
  app saves the item and the rows given by `QueueEdit` in one transaction, and
  changes the revision. Deleting an event is one edit: the function deletes its
  tasks too, and gives `QueueEdit` their records, their rows and their open offers
  with those of the event. A task offered back has no record any more: its offer is
  found by the `owner` in its `fields`. `QueueEdit` may also answer `offer` and
  `dropOffer`. Everything it answers is written before the event is removed.
- **What an app writes by itself** is an edit with `isRepair`: the copy that a changed
  date takes from its series, or a value that follows another one. It has no time, so
  the account takes it only when nobody changed that field since. What the student
  types in the same item is a second edit, after it: one edit for both would give the
  copy the time of now. Read the item in the transaction that writes, and decide there
  what follows: the repair says that the device has seen the value it replaces, and not
  one that its own rows hide until their page comes. A field typed in the same
  transaction stays as typed, whichever of the two comes first. The id of a deleted item
  never comes back: while its deletion waits, `QueueEdit` refuses to make the item again
  by itself, and the whole transaction with it. Give another id. The engine keeps to this
  rule too: a task whose deletion waits is offered, and not made again with its event.
- Unknown kinds and fields are kept as they came. `memory` can be one JSON column.
- A stored exam mark is `"forced"` or `"dismissed"` in `classes`, and `"yes"` or
  `"no"` in the account: the storage of each app translates.

Run the same cases on every storage, with Jest or Vitest. `save` is the write
function of the app with the `QueueEdit` of the engine, `failQueueWrites` makes the
database refuse the rows of the queue, and `reopen` opens what a closed app left. A
storage that keeps nothing has no `reopen`:

```ts
import { STORAGE_CASES } from "@timecalendar/client-core/sync/testing"

for (const { name, run } of STORAGE_CASES)
  it(name, async () => {
    const { storage, save, failQueueWrites, reopen } = await openEmptyStorage()
    await run({ storage, save, failQueueWrites, reopen })
  })
```

`createMemoryStorage` needs `newId` as soon as it is given `queueEdit`.

### The engine

```ts
import {
  createSyncClient,
  queueEdit,
} from "@timecalendar/client-core/sync/engine"

const client = createSyncClient({
  storage,
  network,
  platform,
  server,
  whenDeleted,
  compare,
  format: SYNC_FORMAT,
})
await client.start() // once, when the app opens
const { retryAfterMs } = await client.syncNow()
```

`compare` is the comparison of `sync/comparison`. The engine reads the queue and the
items it is about to send, never every item, but for the comparison and for one count
after each start.

`getUnsent` says which items the account does not have, for an app that counts them
by itself. It needs every record, not only those of the queue: after a restore of the
server, an item that does not wait may be missing too. A change that was accepted
counts until its page came: another device may have been first.

What an app has to know:

- **It sets the timers.** `syncNow` ends when nothing is left to send or to receive,
  or says in `retryAfterMs` when to try again. That time has a random part, so that
  devices do not all come back together. Two calls at once are one sync, then another.
- **`syncNow` rejects when the storage cannot write**, on a full disk for example.
  While joining, the same failure is the answer `noSpace`.
- **A join that fails has changed nothing**, during a pause too, which `readAccount`
  does not see. While the student is signed in, call `beginJoin` again at the usual
  moments of a sync: it starts afresh, and passes once the pause is over.
- **What is new is written once it is all there.** A client keeps the pages in memory
  until the last one, so an app that is closed in the middle asks for them again.
- **An edit of an item that is no longer there writes nothing**: neither the item nor a
  row. Another tab, or a download, may have removed it a moment before.
- **A calendar that the server lost is added again with a `create`** of the same
  subscription: the new calendar, and `visible: true` as its only field. Its name keeps
  the time when it was typed. Until the server answers, the device keeps the new
  calendar. Then it takes the one of the account, which is another one when a second
  device added it first. A new link for a calendar that stopped (`problem` in the answer of
  `POST /v1/calendars/sync`) is sent the same way.
- **Undoing a recorded deletion creates new items**, with new ids: the deletion is on its
  way. After signing out with "keep", `queueEdit` records none: the app puts back the item
  and the rows that the deletion took, as they were.
- **Bringing a text back** (`restoreOffer`) gives the item an id that every device
  computes alike (`getDerivedId`), so two devices bring back one item. It never ends
  without a word: a task whose event is gone, and that no offer can bring back, comes
  back alone, like one whose class is gone. A text whose item came back already, and
  holds another one now, comes back beside it.
- **A late answer is about the account that was asked**, and about one session. Each
  write that follows a request looks at both again in every try, because another tab
  may have joined another account meanwhile.
- **The list `replaces` keeps both ends** past 500 ids, and forgets the middle. The
  first is the one that was sent just before the network went.

| File                              | What it decides                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------------ |
| `client.ts`                       | When to ask, what to do with a failure, joining, leaving. Every read and every write |
| `queueEdit.ts`                    | The rows of an edit                                                                  |
| `request.ts`                      | What goes in one message                                                             |
| `answer.ts`                       | What an answer changes                                                               |
| `offers.ts`                       | The texts that a deletion throws away, and bringing them back                        |
| `calendars.ts`                    | A calendar that the account already has                                              |
| `fullDownload.ts`                 | From a full download to the comparison                                               |
| `draft.ts`, `rows.ts`, `items.ts` | The device as it will be, the rows of the queue, what is read in an item             |

### The simulator

`test/sync/simulator` plays scripts: devices and tabs that edit, lose requests, are
killed between two steps, copied, restored from a backup, signed out, with wrong
clocks, on a server that can be restored too, several times and from an older backup.
Devices join accounts, with every answer to the sheet, and `joining.ts` checks at each
one what D04 promises. The comparison is the real one. At the end every device must hold the
same as the account, and a judge looks for each text a student typed. It accepts what
decision D02 lists, each case by name (`EXCEPTIONS` in `judge.ts`). A new case is a
finding to report, never an exception to add so that a script passes.

One of the names, `oldApp`, is about a version from before repeating events, and covers
one thing, in D02, loss 3: after a restore of the server, the later value was only on a
version that does not know the field. When the backup has no value at all, such a version
is held to the whole rule: it queues what it cannot send, and its update sends it.

```sh
pnpm simulate                      # two minutes of random scripts, new ones each time
pnpm simulate --from 1             # those of the pull requests
pnpm simulate --seed 1234          # a seed again, made short, step by step
pnpm simulate --case "contract 5"  # a script written by hand, step by step
pnpm simulate --offers             # about offers, when an account ends or changes
pnpm simulate --series             # about repeating events, with an app from before them
pnpm simulate --held               # about what an app keeps for the account until its update
pnpm simulate --edits              # about dates that several devices change at the same time
pnpm simulate --moves              # about tasks that go to another event
pnpm simulate --calendars          # about calendars that are added again, and restores
pnpm simulate --lines              # about texts that several devices bring back
pnpm simulate --bugs all           # the planted bugs, and the scripts that find them
pnpm simulate --search             # as at night: a broken rule is printed, and fails nothing
```

- `cases.ts` holds the scripts written by hand about one account, `joiningCases.ts` those
  about joining, merged calendars and several restores. `allCases.ts` lists them all.
  Each one names the exceptions it needs.
- `bugs.ts` plants bugs in the engine and in the model, one at a time. A script must
  find each of them. A new rule comes with its script and its bug. `bugs1.test.ts`
  to `bugs4.test.ts` share them, because the files run side by side.
- `drawOffers` in `script.ts` draws the scripts of `--offers`: chance alone almost never
  brings an offer to a joining. `offers.test.ts` plays 400 of them.
- `series.ts` and the files named after it are about repeating events: what a student
  does with them, the scripts, the rules of the judge and the planted bugs.
  `series.test.ts` plays 400 scripts of `--series`, and 400 of `--held`: chance alone
  almost never leaves an app alone with what it does not know.
- `editRules.ts` follows each edit from the moment it is made, with its time and what its
  device had seen, and says which of two an account must keep. It looks at no text, so
  two equal ones are two edits. The model tells it the times that it stores (`readEdits`).
- `apps.ts` holds the versions of an app that a device can have. The one from before
  repeating events has the kinds and fields of its time, copied and never edited, and
  not only an older number. A new format adds one there.
- `invented.ts` adds a field and a kind from nowhere to the version of today, which keeps
  them for the next format. The invented kind names only events that hold an unknown
  field, like the marks of repeating events. A kind that names another event could lose
  it: an app joins two equal events, and cannot change a name in a kind that it does not
  know. No script proves that case. The next format has to say what happens then
  ([design](../docs/projects/cloud-sync/design.md), "Compatibility").
- `drawCalendars` draws those of `--calendars`: a lost calendar is added again while the
  account fills several pages, then the server is restored. `calendars.test.ts` plays 400.
- `drawLines` draws those of `--lines`: three devices type, delete and bring back one
  event and its task. `lines.test.ts` plays 400.
- `drawPlanned` in `plannedScript.ts` draws those of `--edits`: two or three devices change
  the dates of one series as the apps do, and take a change back. `drawMoves` in `script.ts`
  draws those of `--moves`: a task goes to another event while that event, or the first
  one, is deleted. `plannedScript.test.ts` plays 200 of each.
- `calendarJudge.ts` looks at the calendar in the scripts with such changes: what the student
  reads just after each one (`calendarStep.ts`), then at the end every date
  (`calendarEnd.ts`) and every text (`calendarTexts.ts`, `calendarHidden.ts`). It reads the
  records with `calendar.ts`, written apart from the code of the apps. `ACCEPTED` names what
  the [design](../docs/projects/repeating-events/design.md) accepts, under "Open risks".
- `seriesEditCases.ts`, `seriesPlanCases.ts`, `seriesCutCases.ts`, `seriesHiddenCases.ts` and
  `seriesAcceptedCases.ts` are the scripts of these changes. `seriesSeedCases.ts` and
  `seriesRareCases.ts` keep what the random scripts found in the judge.
- `smallestStory.ts` says what an alarm needs. It takes the rare things out of the short
  script (a restore, a copied phone, a changed clock, a lost calendar, emptied tables, more
  than 30 days) for as long as the same value is still lost, also when the judge then
  accepts the loss. Each report ends with that story, its rare things and the reason that
  the judge gives there. A few alarms name no value: then it looks for the same words of
  the alarm, which can keep one rare thing too many.
- `knownAlarms.ts` is the list of the alarms that are sorted and that no rule of the judge
  covers, each with its short script and the sentence that covers it. A report says when an
  alarm has the script of one of them. D02, "A new loss is sorted", says when an alarm goes
  into this list, and when the judge gets a rule.
- `nightly-sync-simulation.yml` has two kinds of jobs, each on the model and on the real
  server. **Must be green** plays the same scripts each night: the planted bugs, the scripts
  written by hand and the first seeds: 20,000 plain ones on the model, 4,000 of `--edits` and
  20,000 of `--moves`, and 500 plain ones on the server. **Search** plays new seeds: on the
  model 10 minutes of plain ones, 15 of `--calendars`, 10 of `--offers` and 10 of `--held`,
  on the server an hour of plain ones, 15 minutes of `--calendars` and 10 of `--offers`,
  `--series`, `--lines` and `--held`. A broken rule leaves a search green (`--search`). A
  crash, or 100 alarms in one step, does not. Every seed is reported: each broken rule has
  one issue, and the next nights are comments on it while it is open.
- `sync-release-run.yml` is started by hand, before students get accounts: the counts of
  "After delivery" in the roadmap of the project, on one commit. `ci/sync-release-run.mjs`
  gives each job its own seeds, and opens one issue with a comment for each rule that a job
  met. With `percent` it plays a share, to try the workflow.
- **The real server** takes the place of the model (`server.ts`) through
  `createServer` in `WorldOptions`: anything that is a `SimulatedServer`.
  Run it from `server/`: see "The sync on the real server" in `server/README.md`.
- **The storage of an app** takes the place of the one in memory through
  `createStorage`: one new and empty storage at each call, that keeps its data.

Known limits of the simulator:

- **One item larger than a page.** With the small pages of a script, a page can hold
  none and say position 0. In production it cannot happen: an item has 64 kB at
  most, and a page 1 MB.
- **The cleaning after 30 and 180 days.** The queries of the server run, not the daily
  job that calls them. `sync-cleanup.service.test.ts` covers the job.
- **The most deletions and the most bytes of an account** (`allRecords`,
  `accountBytes`). A script fills an account with its items only.
- **The last millisecond of the 30 days.** At exactly 30 days the model still shows a
  text, and the server has erased it.
- **Two devices of `real-devices.test.ts`** call the service of the server without HTTP.
  The scripts on the real server go through its routes.

### The comparison

`compare` reads a device and a full download, and says what to send, what to keep
and what to ask. It has two ways, chosen from what the device remembers:

- **The data belongs to this account** (a restore, an update, a count that differs):
  no question. After a restore, a device that went further than the common point
  sends back each value that differs, and every device sends what the account lacks.
- **The data joins the account:** the account's values stay, the values that differ
  are listed, and a sheet is needed when the device holds something the account lacks,
  or a value that no copy will keep.

| Row                                        | `id`, `at`                            | `seen`                                                      |
| ------------------------------------------ | ------------------------------------- | ----------------------------------------------------------- |
| What a device sends again by itself        | New id, `at: null`: it never replaces | The common point, else the position of the download         |
| An edit that waits, or that a restore lost | Its own id and time                   | Lowered to the common point after a restore, else unchanged |
| An edit of a calendar that was merged      | New id, its own time                  | As above. `replaces` also names the finished creation       |

A calendar that was merged follows one rule, in a page and in a full download
(`moveEdits` of `engine/calendars.ts`): a repair only fills, and a typed edit carries
only what it replaced. The later of two edits stays, but one that the account refuses,
or a name too long for it, never takes the place of a valid one. The edit that stays
names the earlier ones, never a later one, and takes its field out of a waiting repair.
An edit that was refused only with its lost calendar is sent again. A value that is only
sent again goes where there is no value and no edit, and says that it replaces nothing.

**A repeating event joins as a whole** (`comparison/families.ts`, and the design in
`docs/projects/repeating-events/design.md`):

- What begins a family is its only series on the first day: the first one, or the one
  that came back in its place. These meet by the rules for events, and only with the
  same `repeat`. Its `shift` is not compared: the days that the student sees are. One
  whose family the other side already knows does not meet: dates of one would hide
  dates of the other. Then the later series and the changed dates of the same day meet.
- What names the family of the device names the one of the account, and its marks are
  written again, because their id comes from that name. The offers do the same, with
  both answers of the student: a task goes back to the event that met, and a date to
  the family that met.
- A series counts as one event. A changed date counts only when nothing else is added,
  and a mark never: marks alone open no question. A mark goes to the account when an event
  of its family is there or on the device. Otherwise it goes away with the joining: it
  hides nothing, and it can be about the series of another student.
- An event that comes back under a new id says its family (`keepFamily`): the first
  series that it was, and the day it had. Its marks and later series name that family.

`test/sync/comparison/seriesPairs.ts` makes random families for both sides and judges the
result with rules of its own. `seriesJoining.test.ts` plays them, with an example for each
sentence of the design and a mistake for each rule. `FIRST_SEED` and `SEEDS` choose others.

The result is the difference between what the device holds and what it must hold, so
a second comparison has nothing to do. To the operations that the contract names, it
adds `offer` and `dropOffer` for the deletions it meets: the caller does not make
them again. `test/sync/comparison/pairs.ts` makes random pairs of data sets, and
`random.test.ts` plants a mistake for each rule and checks that the pairs find it.
`node test/tools/run.mjs compareSpeed` measures 10,000 items.

### A screen

```ts
import {
  createStandInClient,
  STATES,
} from "@timecalendar/client-core/sync/testing"

const client = createStandInClient({ state: STATES.waiting })
client.show({ state: STATES.offline }) // the screens are told
```

`SHEETS`, `DIFFERENCES`, `OFFERS`, `REFUSED`, `NOT_IN_ACCOUNT` and `IDENTITIES`
hold the other contents of the screens.

### The examples

`examples/sync.json` is `{ format, examples }`. Every example has a `name`, what it
shows (`about`), a `route` and a `status`, and says what it is:

- `exchange`: the server in the state `before`, given `request`, gives `answer`.
  The server runs it whole. The engine sends the request and applies the answer.
- `pair`: a request and its answer, without the state.
- `answer`: an answer alone, sometimes with `headers`.

In `before`, each field has its value, its version and the time it was typed (1970
for a repair). `accepted` lists the changes already known: the `result` of each, and
what it `written`, null when it wrote nothing. `calendars` lists those of the server:
two are the same when their `address`, their `schoolId` and their `customData` (the
import settings) are all equal. `newer: true` marks an example that holds something
this version does not know. `results` may be shorter than `changes` when `more` is
true: a change without a result was not applied.

The examples are written in `test/sync/examples/`, where the compiler checks them.
Change them there, then run `pnpm run examples`. The tests run each exchange on a
small model of the rules, and compare the first one with design.md.

## Finding a class again

Schools change the ids of their classes. So an edit on a class (hidden, exam,
task) stores a copy of that class, and `findClass` says which class of today's
timetable it is, or that it cannot be found.

```ts
import {
  copyClass,
  findClass,
  getClassMarkKey,
  indexTimetable,
  matchClassMarks,
} from "@timecalendar/client-core/classes"

// Once per refresh, with every class of every calendar, and the student's own
// list of calendars.
const timetable = indexTimetable(events, savedCalendars)

// A task: store the copy, then look for its class at each display.
const owner = copyClass(event, timetable)
const match = findClass(owner, timetable) // { rule, events } or null

// Marks: read them all at once.
const { marksOf, notFound } = matchClassMarks(records, timetable)
const isHidden = marksOf(event)?.hidden === true

// Change a mark in every record of the class, or create the first one.
const keys = marksOf(event)?.records.map(({ key }) => key)
const newRecord = {
  key: getClassMarkKey(event),
  class: copyClass(event, timetable),
  hidden: true,
}
```

The rules, the closest first:

1. same id, title and start;
2. same title and start, and the only one in the same place;
3. same title and start, the only one, and it had no twin (a class with its title
   and start) when it was copied. Several of them: not found;
4. same id, with the same title or the same start, moved by 120 days or less.

- Give the school's own title, whole, and never the name the student chose. Give
  the classes of the calendars the student switched off too: a class that is only
  out of sight is not lost.
- `savedCalendars` is the list the student manages, whole: also the calendars that
  are empty, switched off, still loading or that failed to refresh. Never build it
  from the classes, nor from the answers of the server. A calendar missing from it
  counts as removed, and an edit on one of its classes may then go to a class of
  another calendar. While a calendar loads, its edits are
  only not found: store nothing because of that.
- Give each event the id that its calendar has in `savedCalendars`, as
  `calendarId`. Rules 2 to 4 compare the two.
- Rule 1 searches every calendar. While the calendar of a copy loads, an identical
  class (same id, title and start) of another calendar takes the mark: it is the same
  class. Showing marks is safe meanwhile. Before writing something that depends on
  how many classes match, such as a copy for a mark known by its id alone, wait
  until every calendar of the list has its classes.
- A start is an ISO instant with its offset, in the years 1000 to 9999 once in UTC. `copyClass` and `getClassMarkKey`
  return null for a class without a usable id or start: it cannot be marked.
- Never rewrite a copy after a match, and keep an edit whose class is not found:
  a cancelled class that returns finds its edits again.
- Two events with the same id, title and start are one class, even in two
  calendars: `events` holds both, and they share their marks. Two different
  classes with one id each keep their own.
- After rule 1, only the calendar of the copy is searched while the student has it,
  and every calendar once it is removed. An id such as "1" means nothing in
  another calendar.
- When several records match one class, each field comes from the closest rule
  that carries it, then from the smallest key. An absent field was never set, a
  null one was cleared and counts.
- The key of a record is the SHA-256, in lower-case hexadecimal, of four lines
  joined by a line break: the word `class`, the trimmed id, the title key, and the
  start in UTC to the second. `getIdOnlyMarkKey` makes the key of a mark saved
  before copies existed, whose class is no longer known: the word `id`, then the
  trimmed id. `examples/classes.json` freezes both: another key for the same class
  would rename records in every account.
- Half an emoji in an id, a title or a place is read as U+FFFD everywhere: in the
  timetable, in the copy and in the key.
- Known limits, kept in the examples: two classes of one course that swap their
  times keep the edit on the date, and a twin in the same room, or without room
  like the marked class, takes the edit when that class moves or is cancelled.
- SHA-256 is written in the package: WebCrypto only answers with a promise, on
  secure pages, and the phone's engine does not have it. The tests compare it
  with Node's.

`pnpm run replay` follows classes through the public histories of real timetables
listed in `test/tools/histories.ts`, and fails when a result is worse than the
research. It fetches them into a temporary folder and deletes them: they name
teachers, never commit them. `pnpm run speed` measures 500 marks on 5,000 classes.

## Tasks

A task has an `owner`, which is a copy of its class or the id of a personal event,
and a `position`, a text that sorts it among the tasks of that owner.

- `matchTasks(tasks, timetable, personalEvents)` gives each task to its class, to
  its event, or to `withoutOwner`: every task is in the answer exactly once. It
  finds a class with the rules above, so a doubtful class takes nothing. Store
  nothing from the answer, and keep a task without an owner.
- `placeTask` and `moveTask` give the positions to save. That is one position,
  except where nothing fits between two neighbours: those next to it then move
  too. Two tasks with one position are sorted by id, on every device.
- `validateTaskText` refuses a text that is empty or longer than an account takes.
  Never cut it: keep what the student typed in its field.

## An event that repeats

An event that repeats is stored once, with its rule in `repeat`. Its dates are
computed each time they are shown, and never stored. The reasons are in
[design.md](../docs/projects/repeating-events/design.md). The phone app reads its
personal events with it, and no event of a student has a rule yet.

```ts
import {
  datesBetween,
  findDate,
  intlClock,
  nextDate,
} from "@timecalendar/client-core/events"

// What a calendar shows from one instant to another.
const dates = datesBetween({ events, marks }, { from, to }, intlClock)
// [{ event, day, startsAt, endsAt }], in order

// Where each event stands in a list that shows it once.
const date = nextDate({ events, marks }, now, intlClock).get(event.id)

// The date that a link, a reminder or a widget names. Nothing once it is not shown.
const linked = findDate({ events, marks }, { event: id, day }, intlClock)
```

- **Give every event that has a `repeat` or a `partOf`, and every mark**, whatever the
  range. A practice moved from October to December still hides the one of October.
  Events that do not repeat can be left out when they are out of the range.
- `event` is the record to read: the series, or the event that replaces this date.
  `day` is the day in the name of the date, for a mark, a task or a `partOf`. It is
  not the day on screen once the series was moved: read that one in `startsAt`. It is
  null for an event that belongs to no series.
- `nextDate` gives the next date, the one going on included, or the last one when all
  are over. An event has no line when the student removed all its dates. With
  `{ toCome: true }` as its last argument, it passes over a date that started: the next
  class is the first one that starts after now, a changed date included.
- `findDate` finds a date where it is now: in the event that replaced it, or in the
  series that goes on after a cut. An event that shows once is found whatever the day.
  A link without a day opens the first date of a series that still shows, a changed one
  included. `firstDate` gives that date for every event at once: use it for a list.
- `eventsOfDate` gives the events that show the date of one name (`DateOf`), whatever its
  day on screen. More than one is a date that two devices changed or cut apart: do not
  choose between them for the student.
- A changed date has its own line in `nextDate`, and counts for every series that gives
  its name. A list that shows it apart says when it does not count, for each series:

  ```ts
  // The search shows a date apart from a series that has another title.
  nextDate(
    { events, marks },
    now,
    intlClock,
    (changed, series) => changed.title === series.title,
  )
  ```

- The hours follow the clock of the zone in the rule, not the one of the device. An
  hour that this clock skips is moved forward by the jump, and one that it shows twice
  is the first one. An end that would come before the start keeps the usual length.
- **`readRepeat` reads a rule strictly.** One unknown part or value, or a zone that the
  device does not know, and it answers null: the event shows its first date alone, and
  must not be changed. Ask it before opening the form of a rule. The server refuses the
  same rules, but for the zone: it computes no date, so it looks at how the name is
  written and not at whether it knows it. A name begins with a capital in each of its
  parts, holds 64 characters at most, and has only letters, digits, `_`, `+` and `-`
  between its slashes. `readRepeat` asks the same before it asks the device. So the
  server accepts exactly what `readRepeat(value, () => ({}))` reads.
- **Which zones exist depends on the machine**, and new ones appear. America/Coyhaique
  came with version 2025b of the zone data (`process.versions.tz` in Node): Node 22.14
  has 2024b and refuses it. Two machines agree on which rules they understand, for the
  zones that both know. A rule in a zone that a machine does not know is not understood
  there: it shows its first date alone until that machine is updated. For a zone that
  both know, an hour can still differ where the law changed since one of them was
  updated. The examples name only zones that have existed for a long time, and one that
  never did.
- An event whose start or end is damaged never shows. When it is a changed date, the
  series does not show that date either.
- **A changed date must not be changed when nobody can read the series that covers its
  name.** `unsureDates` gives these events, by their id. A changed date names the first
  series of its family only, so the rule that counts can be the one of a later part. The
  student can delete such a date: `planSeriesEdit` then marks its name as removed, or a
  device that reads the rule would show it again.
- A series cut in two is two series, and each shows its dates until the first one of the
  next. Two that start on the same date both show, so nothing the student typed is
  hidden.
- **A changed date that two series give is of neither.** Two devices each cut a series on
  one day, and its name then says no longer which part it is of. It is an ordinary event:
  its form says "Jamais", it is changed and deleted alone, without a question, and "all" of
  one part leaves it as it is.
- `untilAfterTimes` turns "10 times" into the day to save in `until`, or answers null
  when no rule could be saved with that end, after 2199 for example. It counts the days
  of the rule, removed ones too unless `timesOn` answers 0 for them. For a series that
  exists, give `times` to the edit instead: each answer then finds its own last day.
- `summaryOfRepeat` says which sentence describes a rule, and each app writes it in its
  languages.
- `src/events/zones.ts` is the only place that converts a time zone. It asks the
  `clock` it is given, so a test can give one of its own.

### Changing an event that repeats

Two functions turn what the student did into the records to write, by the rules of
[D03](../docs/projects/repeating-events/decisions/D03-this-following-all.md). They read no
storage and no clock. The same steps serve both apps:

```ts
import {
  dateFormValuesOf,
  intlClock,
  planSeriesEdit,
  questionOfSeriesEdit,
  type SeriesIds,
} from "@timecalendar/client-core/events"
import { getDerivedId } from "@timecalendar/client-core/sync/engine"

const ids: SeriesIds = {
  dateMark: ({ event, day }) => getDerivedId("dateMark", event, day),
  changedDate: ({ event, day }) => getDerivedId("changedDate", event, day),
  newId: () => crypto.randomUUID(), // the one of each app
}

// 1. The form opens on `shown`, a date on screen as `datesBetween` gave it. Keep what it
// starts with until the edit is written.
const valuesWhenOpened = dateFormValuesOf(shown)

// 2. The student saves. `valuesNow` is all that the form shows then. Here, the student
// also picked another end.
const input = {
  open: { event: shown.event.id, day: shown.day },
  edit: {
    do: "change",
    form: { opened: valuesWhenOpened, saved: valuesNow },
    repeat: { until: "2026-12-17" },
  },
  clock: intlClock,
} as const
const question = questionOfSeriesEdit({ ...input, content })
if (!question) return sayThatItCannotBeSaved()
const answer =
  question.ask === "nothing" ? question.answer : await askTheStudent(question)

// 3. In the transaction that writes, with the content as it is now.
const plan = planSeriesEdit({
  ...input,
  content: contentNow,
  question,
  answer,
  ids,
})
if (!plan) return askAgain() // from the second step, with the content as it is now
for (const write of plan.writes) save(write)
```

- **`content` is what `datesBetween` is given**, with the `tasks` of these events. Give it
  every event of the family, whatever the dates on screen: a part that is missing would
  not be cut or deleted with the others. Leave out a place, a note or an exam mark that
  nobody ever set: null says that a student emptied it. The plan copies an event as it is,
  and an empty note could replace the one that another device typed on that date.
- **`form` is all that the form showed, and nothing to compute.** Start it with
  `dateFormValuesOf(shown)`, and give what the event has with what the form saves, also
  when nothing was typed. The record of a series holds the time of its first date: a form
  that starts from it would move the open date there, so `eventFormValuesOf` refuses an
  event that can repeat. The series gets only what differs between the two. Its `zone` is the
  one where the form shows its days and hours. Always give it: 23:00 typed on the day before
  can be the same day in the zone of the series, and would not look like another day.
  `repeat` has only the parts of the rule that the student changed, or null for "Jamais".
  The other edits are `delete`, and `own` for a date that gets a task or an exam mark.
- **`question` is a kind and not a text.** `nothing` has the answer to apply, and
  `onlyThisDate` when the form must say why. `confirm` has a sentence: `changeAll`,
  `changeFollowing` or `deleteFollowing`. `choose` has the `answers` in the order of the
  screen. On the first date that shows and on the last one, "the following ones" are not
  one of them, unless the rule changes. `hasDatesThatStay` says that some dates the student
  changed, or that have tasks, stay after a new rule. Null: this edit cannot be written, because the date shows no more
  or because the new rule leaves no date.
- **Each answer says how much it is about:** `dates` is a number of dates, or null when the
  series has no end, and `tasks` is how many tasks a deletion takes. Say these numbers, and
  not some that the app counts by itself. `datesOfAnswer({ ...input, content, now }, answer)`
  gives the `first` and the `last` of these dates on screen (`last` is null without an end)
  and how many are `past`. Ask it with the content of the question, and again when the
  question is asked again: `planSeriesEdit` does not compare them.
- **The answer goes with its question.** The content can change while the question is open,
  and "the following ones" can then delete dates or tasks that nobody spoke of.
  `planSeriesEdit` answers null when the question would say something else now: ask again.
  A new title or a new room from another device changes nothing in it.
- **What the student did not type is read again when it is saved.** The open date has a
  day, a start and a length. Each is what was typed, or else what the date has at that
  moment: another device can change it after the last thing that the form heard. The
  form is not to be corrected for that: `planSeriesEdit`, the question and `readRepeatForm` do it
  the same way. What was typed is a day and not a number of days. All of this is read in
  the `zone` of the form, so the day that it shows is the one that is saved. The other dates
  move by the days between the two in the zone of the series. With only the end typed,
  the length is the one of the form, so the end can be another one than on screen.
- **A new repetition starts on the day of the form**, at the hour of now. A date that is
  an event of its own keeps the day that it has now.
- **The open date always shows after a change.** When the series does not give that day and
  that hour, it stays there as an event of its own. An event that starts to repeat goes to
  the first of the picked days when they leave out its own.
- **An undo of this device can move the date under an open form.** Show its new day in the
  form, in `opened` and in `saved`, unless the student typed another one: the form shows the
  day that will be saved. `src/events/formDay.ts` does it on the clock of the form, its
  `zone` and `clock`: see [below](#an-event-that-changes-under-its-open-form).
- **An event of its own can become another date of its series.** When a new repetition has
  a date on the day and at the hour of the open one, the event takes the name of that date,
  and the day that it leaves is free again.
- **Save `writes` in their order, in one transaction.** The other devices can receive them
  in several messages, and no date is then missing or shown twice. A task can show on
  another date of its series until the last one comes. The order of the fields in a change
  counts too.
- **Two devices can each start a part of a series on the same day.** Nothing then says
  which part a mark or a changed date is about. So the first edit of one of them starts
  with the records that make each of them a series of its own. What another device sends
  late then reaches neither. They change nothing on screen, and an undo leaves them there.
  The first series gives its id to the family and cannot leave: the others do. When a part
  that they cover would show again (next rule), only the edited one leaves. An edit of a
  changed date that both give separates nothing: that date is an ordinary event.
- **A part can show no date**, when the next one starts before its first day. It stays
  stored as it is: an edit of another part never changes or deletes it. When the part that
  covers it goes, by a deletion or by "Jamais", its own dates show, with what was typed on
  them.
- **`by` says who wrote a value.** `student` is an ordinary edit with its time. `repair`
  copies the series or follows it, and what a student typed on another device wins over
  it. Give it to the write function of the app as an edit that the app makes by itself,
  and never change the rows of the queue: see [A storage](#a-storage).
- **The id of a deleted item never comes back.** A changed date has a computed id, and its
  mark says that this id was used. The mark can be missing, because a save can arrive in
  two parts: the plan then writes a visible one before the event is deleted.
- **An event with a `partOf` always says its `repeat` too**, null when it does not repeat.
  With only one of the two in the account, a joining could take the other from a device,
  and a changed date would end its series. For the same reason, null and an absent field
  are two values: an old event that starts to repeat gets `partOf: null`.
- **The tasks of a series are those of its first date on screen**, the one of `firstDate`.
  It can be a later date that the student moved. The question, the edit and the undo all
  use it: only the date that shows a task can take it away. "The following ones" are still
  counted by the names of the dates.
- **Tasks go with their event.** `tasks` of a deletion names those to delete in the same
  edit. A task that the edit would first give to that event has a `delete` of its own, before
  that deletion: once the account deletes an event, nothing can move its tasks away.
  `event` is where a new task goes. A series never holds a new task itself, so ask
  for `own` first and give the task to that event.
- `undo` gives back the calendar, and not the same records. A date that became an event of
  its own stays one with the values of the series, and follows it again. What was deleted
  comes back under new ids. Its writes are saved and queued like the others.

#### An event that changes under its open form

One rule for all fields, for an event that repeats or not: **what nobody typed is what the
event has now, and what was typed stays.** Typed back, a field follows again. A field where
the student is does not change: it follows when they leave it.

`known` is what the form knows of its event: what the event has now, or had when it was last
there. `knownOf(now, held)` puts over it the fields where the student is. Give the fields to
`withFieldsHeld` when the student goes into one or opens its picker, and to `withFieldsLeft`
after. The start and the end wait together (`TIME_FIELDS`), since the start moves the end. The
picker of an iPhone does not say that it is open, so nothing waits there.

**The texts and the colour** are in `src/events/formTexts.ts`. Give what is typed to
`withTextTyped`, which keeps it with the text that it was typed over, and show what
`textsOnForm` gives. A text is compared as it will be saved, so spaces around it are not a
change. Only `isEventFormDirty`, before a form closes, compares what is on screen.

**The days** are in `src/events/formDay.ts`. The form keeps two things that the student typed,
`TypedDays`, and starts with `{ replacedDay: null, isEndDayTyped: false }`:

- `replacedDay` is the day of the event that another one was typed over. Give each day typed
  in the start to `replacedDayAfter`.
- `isEndDayTyped` says that the day of the end was typed, and is not as many days after the
  start as those of the event: `daysBetween` counts them.

When the event goes to another day, `withEventMoved` gives what the form shows: a day that
nobody typed goes there with its hours, and the end with the start. Give it the hours of
`FormHours`, below, and never those that a move put on screen: on a day when the clocks skip
its hour 02:15 is 03:15, and would stay so on the next one.

**The hours** are there too, in `FormHours`: `first` has those of the event, and `asked` the
same or those typed over them. Start with `hoursOf`, give what is typed to `withHoursTyped` and
the time that the event has to `withHoursNow`. A start that was typed stays, and the end is
then after it by the duration that the event has now. An end that was typed stays, and the
start follows alone. A typed day stays, with the hours of now.

When the fields hold whole moments, as on a phone, `src/events/formTime.ts` does all of this:
start with `openFormTime`, give each pick to `withStartPicked` or `withEndPicked`, and show
what `timeOnForm` gives.

`opened` is `known`, with the texts of `textsTypedOver` and the time of `timeTypedOver`: what
the student typed over, and the hours of the event on the day that they typed over. Without
that, a title or a day that the event gets too would not look typed, and would be lost when
the event changes again while the question is open. Give the same `opened` to the lines of the
form, to the question and to the save: `changesToSave` says what there is to save, and an
empty answer closes the form. Only a form that closes asks `known`: nothing is lost when the
event has all that was typed.
`withDayOf` moves a form that waits behind a question.

#### From the screen to the plan

**An app has a screen before the question**, and other devices write while both are open.
`src/events/askedEdit.ts` goes from the one to the other, and each app calls it in the
transaction that writes. Most of it takes a `StudentClock`: the clock, and `isSameDay` for the
days that the student sees. `src/events/seenDate.ts` finds the date again.

| Function         | What it says                                                                         |
| ---------------- | ------------------------------------------------------------------------------------ |
| `seenOf`         | What a screen keeps of a date that it shows: a `SeenDate`                            |
| `findShown`      | That date, where it is now. Null when it is gone                                     |
| `findAgain`      | The same for a date that was missing, or that an edit of this device just named      |
| `stateOfSeen`    | `found` with the date, `changed` or `gone`, for the words of a page                  |
| `hasSeriesOf`    | Whether the series of a date is still there, with or without that date               |
| `openOf`         | The `open` of an edit, for a date that was found                                     |
| `askAbout`       | The question, with the days of each answer. Null when the edit cannot be written     |
| `saysSameDates`  | Whether two of these questions name the same days, and count as many that are over   |
| `planAnswer`     | The plan of an answer. Null when the question would say other days now: ask it again |
| `planOwnDate`    | The plan that gives a date an event of its own, before it gets a task                |
| `shownAfter`     | The `SeenDate` that a plan leaves on screen. Null when it shows no more              |
| `shownAfterUndo` | Where the undo of that edit puts the date again. Null when it shows no more          |
| `isMovedBy`      | Whether what is on a date goes with it, for an edit or an undo of this device        |

**Only `findShown` says which date the open one has become**: the details, the forms, the
tasks, the undo, a deletion and the list of a new task all ask it, with the `SeenDate` that
their screen keeps: the event, whether it showed once, and when it started. After each
change, a screen keeps the `seenOf` of what was found.

**The id of the event decides, never the name.** A later edit can give a name to another
date: two parts can have the same names, and a series that moves gives them out again.

- An event that showed once is found on any day, as long as it shows once.
- In a series, it is what the same event gives on the same **day** of the student, also at
  other hours. An event that showed once and repeats since follows this rule.
- Anything else is gone, also when something similar shows there: a cut before that date,
  a change of that date alone, its first task on another device. A date that is gone by
  mistake costs one tap, and a task on another date costs more.

An edit of this device gives another event when it moves the date or makes it an event of
its own, and so does the first task of a date. The screen then takes what `shownAfter`
says. The undo asks `shownAfterUndo`: a date that got an event of its own keeps it, with the
values of the series. Only what is on that very date moves with it, and `isMovedBy` says it
by the exact moment: a student can have two dates of one series on one day.

**Look for a date that is missing between two messages of a sync with `findAgain`**: the same
rules, at the same moment only. After half a second, it is gone for good.

**What is written without a question goes only to the day on screen**: a new task, and a
deletion that asks nothing. `planOwnDate` and `askAbout` see to it for a date of a series.
`isOnDay` says it for an event that shows once. A text that was typed keeps the `SeenDate`
of where it was typed, and is saved by itself only there. `name` is only for the words, and
to show that text again: never to choose where to write.

A page that adds what was typed when its event is gone asks `stateOfSeen` first. After
`changed`, something of it still shows, and adding it again would make two of them. Its
event can name a family since: it repeats, or an edit separated two parts of one day. Any
date of that family on the day on screen is something of it, also under another id. On
another day, only its name says it. "Changed" where nothing is certain costs a tap, and
"gone" by mistake makes two events.

A page that would add it **with its rule** asks `hasSeriesOf` too: when the series is still
there, the date is added alone, or there would be two series.

`test/openDateCases.ts` has the cases, and each app plays them on its store too.
`test/seenDateRounds.ts` plays random edits. Its judge copies what the student saw, and asks
nothing to `findShown`. It counts the dates that close although what was seen is still
there, the price of these rules: a rule with the clock of another country puts such a date
on another of its days.

### "Répéter" in the form

`readRepeatForm` turns what the student picked into every word of the form and what it
saves, for a new event and for one that exists. Keep what is picked (`RepeatValues`, empty
when the form opens) next to the fields of the event, and read it again at each change:

```ts
const form = readRepeatForm({
  content,
  open, // the date on screen, or null for a new event
  form: { opened: valuesWhenOpened, saved: valuesNow },
  repeat: { choice: REPEAT_PRESETS.week, end: { by: "times", times: 10 } },
  zone: "Europe/Paris", // of the device, for a rule that starts here
  clock: intlClock,
})
```

- `choice` and `end` are what the lines say. `presetsOn(form.day)` gives the lines of the
  menu and `presetOf` the picked one, which is null for "Personnaliser…". `form.day` is the
  day that they name: "Tous les jeudis" for a practice moved once to a Friday. `form.start`
  is that Friday, the first day that "À une date" can take.
- `rule` is for `summaryOfRepeat`. `first`, `skips`, `stops`, `dates` and `next` are the
  sentences around it, null or empty when there is nothing to say.
- On an earlier day than the open date, a new repetition starts on the day of the form: its
  first date takes the name of that day. When another date shows between the two, or was
  changed there, or another part starts there, also one that shows no date, it stays, and
  the open date alone goes before it. "Tous" is then offered only when it gives the same
  dates: not when the open date would leave its old day to another one, or show twice.
- The open date is always the first one, also when the picked days leave it out: "3 fois" is
  that date and two more. Once is then an error, for nothing would repeat. The days that
  the series already has count as picked too, when the student picks them again.
- The words are true for each answer that is offered. A number of times is kept as `times`
  in `edit`, and `planSeriesEdit` turns it into a day for the answer, with the dates that
  the series has at that moment. The answers can store other days, but their last date is
  the same.
- A series cut in two ends, in the form, on the last date that its part shows, whatever its
  rule holds. It is stored only when the student picks another end: the same one, typed
  again by its day or its number of times, keeps the dates that are there.
- With an `error`, save nothing. Else a new event is saved with `created`, and an event that
  exists with `edit` as the `repeat` of its `SeriesEdit`. `isChanged` tells the form that
  closing it would lose something.
- The page of a custom rule holds a `RepeatDraft`, from `draftOf` to `choiceOfDraft`. Its
  sentence is what `readTriedRepeat` answers for that choice: without the end, and with the
  next dates also while that end is wrong.
- Under "Supprimer les dates suivantes ?", `deleted` in what `askAbout` gives has the first
  and the last date that go, and `deleted` in its question their number. The open date is
  not one of them, nor are those that stay. `planAnswer` writes nothing once they changed.
- `withEndOfKind` gives the values once a kind of end is picked. The first time, "À une date"
  is three months after the start and "Nombre de fois" is ten. An end that the student left
  comes back with its kind, from `leftEnds`: keep the values whole, and change only their
  `end` for another day or number. An end that the event has (`ownEnd`) is no pick, when it
  is left and when it comes back. The values then hold no `end`: like a field that nobody
  touched, it follows a change made elsewhere.
- `readDeletedRepeat` reads an event that was deleted with its series under its open form,
  from what the form had last. It is saved as a new event with what the form shows. Its end
  stays the one that a pick replaces: "Jamais" takes it away, and "À une date" gives it back.
- `offeredLastClass` is the day of the last class while one press can end the event with it.
  `lastClassStart` finds that class among those that the student sees. Look for it only when
  `asksForEndDay` says that the student asked for an end by date.

### The examples

`examples/repeats.json` holds one list for each function. An example has a `name`, and:

| List        | What it says                                                                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| `rules`     | Whether a `value` of `repeat` is `understood`, and `accepted` by the server when the two differ. No null   |
| `summaries` | The `summary` of `rule` with these `parts`                                                                 |
| `ends`      | The `until` of `rule` with these `parts`, for this number of `times`, from the day `start` when it has one |
| `dates`     | What `datesBetween` gives for these `events` and `marks`, from `from` to `to`                              |
| `next`      | What `nextDate` gives for each event at `now`, with `toCome` when the example has it                       |
| `edits`     | What `questionOfSeriesEdit` asks and `planSeriesEdit` writes, in one or more `steps`                       |

`events` holds the events that `dates` and `next` name, by id, and `edited` the events
and tasks that `edits` names. Their expected values were worked out by hand: never copy
them from what the code answers.

Each step of `edits` starts from the content that the one before it left. It has the date
that is `open`, the `edit`, the `question` with the `answer` that the student gives, the
`writes` in order, the `event` that then holds the open date, and the `calendar` that every
device shows between `from` and `to`. That date starts where the form says, or at `startsAt`
where the step has one. A line of the calendar is one date: its start and its
end, the title, the place, its tasks between brackets, then the id of its event and the day
in its name. `writes` is null when nothing can be written. `asked` is the question that the
student had answered, where another one must be asked now. `saved` has only the values
of the form that differ from those of `opened`. `undo` is there where it says
more than the test, which plays every undo. New ids are `new 1`, `new 2` and so on, and a
computed id is written `date of basket 2026-10-22` or `mark of basket 2026-10-22`.

`test/randomSeriesEdits.test.ts` draws families of series and edits from fixed seeds, and
checks what must hold for all of them. `test/sync/seriesEditsQueue.test.ts` plays each
step of `edits` and its undo through the real queue of a device and a test server.

`test/repeatsAndRrule.test.ts` draws 2,000 rules from a seed and compares their days with
those of the `rrule` package, which the apps do not have. `pnpm run speed:dates`
measures 60 series of ten years over six weeks.
