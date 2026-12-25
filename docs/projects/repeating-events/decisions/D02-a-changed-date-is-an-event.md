---
kind: decision
id: D02
status: approved
traces-to: [P02, P04]
---

# D02: A date that differs is an event of its own

## Context and evidence

Practices are cancelled, moved to another room, or need shoes one time. The student then changes one date. It must stay changed when the
series changes later, merge between two devices, and carry its own tasks and its own exam mark.

Today tasks name a personal event by its id, and the server drops a part it does not know from the owner of a task. The account
merges whole fields, and deletes whole records.

An app that does not know this feature keeps a kind of record it does not know and shows nothing of it. A personal event that carries an
unknown field is shown as a simple event. Two devices without a network must be able to remove two different dates of one series
([P04](../product.md)).

## Choice

**A date has a name:** the first series, and the day the date had before the series was moved. The name does not change when the series is moved, cut or deleted. Only a changed date that the student moves onto a date of a new repetition takes the name of that date ([D03](D03-this-following-all.md))
([design.md](../design.md#data-and-contracts)). Marks, changed dates and later series use it.

**Removing one date** writes a record of a new kind, `dateMark: { date: { event, day }, hidden: true }`. The series does not show on that day. Undo writes
`hidden: false`. A mark is never deleted, like the marks on classes, so its computed id can always be used again.

**Changing one date** writes an ordinary personal event with all its fields plus `partOf: { event, day }`, then the same mark. The event hides the date it replaces by itself. Its id is
computed from the name, the first time that date is changed. The copy of the series only fills what is missing, and the change of the student is a change of its own, so two devices that change
the title and the hour of the same practice keep both.

**An event with a `partOf` always says its `repeat` too,** `null` when it does not repeat. Both are in the copy that only fills what is missing. If the account had only one of the two, a joining
or a restore could take the other from a device, and a changed date would become a later part that ends the series.

**Changing back, or undoing a change,** gives the event the values of the series again. It stays an event of its own.

**A task or an exam mark on one date** does the same first: the date becomes an event of its own, and the task belongs to that event. The
student sees no difference: "Modifié pour cette date" shows only when a value differs from the series.

**Tasks that name the series itself** exist when a simple event with tasks starts to repeat, or when an old app adds one. They show
on the first date of the series that still shows. It is the first one on screen, so a later date that was moved before the others holds them. When that date leaves the series, they go with it. Changing that date alone moves them to the new event, and removing it removes them.

**Removing a date removes its tasks,** and the question says so, as for a simple event.

## Options considered

| Option | Why not |
| --- | --- |
| The removed days as one list in the series | One field: removing 8 October on the phone and 15 October on the laptop before they sync brings one back |
| One record per removed date, deleted by an undo | A deleted id never comes back by a sync, so the same date could not be removed again under its computed id |
| A map of exceptions inside the series, by day | The same problem for changed dates too. Tasks and marks still need a way to name one date |
| Changed dates in the new kind as well, holding only what differs | Cleanest on paper. An old app shows nothing of a kind it does not know, so a practice moved to Friday would be shown on no day |
| Give a day to the owner of a task | The phone, the website and the server drop a part they do not know inside `owner`, so an old app would move the task to the first date |
| A changed date without a mark | An old app that deletes the moved practice would bring back the original one on the other devices |
| Name a date by the day it shows | Moving the series would rewrite every mark and every changed date, and miss those made on another device at the same time |
| Name a date by its number, the 7th | A change of the rule would give the marks to other days |

## Tradeoffs and consequences

- A new kind touches the contract, the server, both stores, the joining of an account and the support tools. It has two fields and no text.
- A changed date holds a copy of the title and the notes. Changing "all" has to update the copies that the student did not touch
  ([D03](D03-this-following-all.md)).
- This shape is kept although 4.0.0 should know series: it lets 4.0.0 leave without them ([D04](D04-merged-hidden.md)).
- An old app shows a changed date as the event it is, on the right day. It keeps showing the first date of a series when that one was removed or changed.
- When the series is changed on an old app, the changed dates keep the old value.

## Approval

- D02: approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-design-r1, round 1), 2026-12-24, verdict
  `approve_with_edits`, all edits applied; mandate: stage `roadmap`; evidence body sha256 `bded77d5bd5d` (without this section)
- D02, amendment (a consequence): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-order-r1, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `ec7601d0eb32` (without this section)
- D02, amendment (`partOf` and `repeat` are always written together): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-join-repeat, round 1), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `5632b93a9e06` (without this section)
- D02, amendment (when a name changes): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-six, round 3), 2026-12-25, verdict
  `approve_with_edits`, all edits applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `67c79c48139f` (without this section)
- D02, amendment (which date holds the tasks of a series): approved by advisor (Claude Opus 5.6 xhigh, task repeat-gate-t03-same-name-note, round 5), 2026-12-25, verdict
  confirmed, the text applied; mandate: "hey can we go further and auto until the end this project"; evidence body sha256 `81b8ab5279d0` (without this section)
