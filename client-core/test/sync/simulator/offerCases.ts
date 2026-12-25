import {
  add,
  all,
  backUpServer,
  bringBack,
  type Case,
  define,
  demand,
  ends,
  EVENT,
  exam,
  holds,
  lines,
  location,
  MARK,
  note,
  offers,
  offersNothing,
  remove,
  restoreServer,
  script,
  signIn,
  signOut,
  step,
  sync,
  TASK,
  type,
  wait,
} from "./cases"
import type { Action } from "./script"
import type { End } from "./world"

// Scripts written by hand from the two reviews of the joining. Most are about a
// text that only an offer holds, when the server is restored and the same item
// is deleted once more.

const restoreOlder: Action = { a: "restoreServer", back: 1 }
const removeData = (d: number): Action => ({
  a: "signOut",
  mode: "remove",
  d,
})
/** The first task of an event. */
const typeTask = (d: number, value: string): Action => ({
  ...type(d, value),
  kind: 1,
})

const reads =
  (d: number, value: string) =>
  ({ devices }: End): void => {
    const closed = (devices[d]?.offers ?? []).filter((one) => one.closed)
    demand(
      closed.length === 1 && closed[0]?.fields.title === value,
      `device ${d} to keep the closed line ${value}`,
      closed,
    )
  }

/** Both phones hold the event again after the restore, and phone 1 offers "mine". */
const offeredThenBack = (typeMine: Action): readonly Action[] => [
  typeMine,
  remove(0),
  sync(0),
  sync(1),
  restoreServer,
  sync(1),
  sync(0),
]

/** The text of the account, seen by everybody, thrown away once more. */
const throwAway = (value: string): readonly Action[] => [
  type(0, value),
  sync(0),
  sync(1),
  remove(2),
  sync(2),
  sync(1),
  sync(0),
]
const comesBack: readonly Action[] = [restoreServer, sync(0), sync(1), sync(2)]
/** "first" and "second" were each deleted without being seen. Both are offered. */
const twoLines: readonly Action[] = [
  ...throwAway("first"),
  ...comesBack,
  wait(1),
  ...throwAway("second"),
]
/** The line of the earlier text is the oldest one. */
const FIRST = 0
const SECOND = 1
const restoreLine = (d: number, n: number): Action => ({
  a: "restoreOffer",
  d,
  n,
})
const closed: Extract<Action, { a: "closeOffer" }> = {
  a: "closeOffer",
  d: 0,
  n: FIRST,
}

/** The lines of a device, the last one first, all of them open. */
const lastFirst =
  (d: number, ...texts: readonly string[]) =>
  ({ devices }: End): void => {
    const found = (devices[d]?.offers ?? []).toSorted((a, b) =>
      a.offeredAt < b.offeredAt ? 1 : -1,
    )
    demand(
      found.every((one) => !one.closed) &&
        JSON.stringify(found.map(({ fields }) => fields.title)) ===
          JSON.stringify(texts),
      `device ${d} to offer ${texts.join(", then ")}`,
      found,
    )
  }
/**
 * Phone 1 offers "mine", for an event that it deleted while it was signed out.
 * The event is back when it signs in, and nobody restored the server.
 */
const deletedWhileSignedOut = (
  ...before: readonly Action[]
): readonly Action[] => [
  typeTask(1, "task mine"),
  remove(0, 1),
  sync(0),
  sync(1),
  type(1, "mine"),
  signOut(1),
  remove(1),
  ...before,
  signIn(1),
  sync(1),
  sync(0),
]

const TWO_LINES: readonly Case[] = [
  define(
    "two lines: the earlier text again, and its line is the last one, open",
    script(
      [EVENT],
      1,
      [
        ...throwAway("first"),
        closed,
        ...comesBack,
        ...throwAway("second"),
        wait(24),
        ...comesBack,
        ...throwAway("first"),
      ],
      { devices: 3 },
    ),
    {
      check: all(
        lastFirst(0, "first", "second"),
        lastFirst(1, "first", "second"),
        lastFirst(2, "first", "second"),
      ),
    },
  ),
  define(
    "two lines: without a restore, the event was deleted while signed out",
    script(
      [EVENT, TASK],
      2,
      [
        ...deletedWhileSignedOut(),
        sync(2),
        type(0, "other"),
        sync(0),
        remove(2),
        sync(2),
        sync(1),
      ],
      { devices: 3 },
    ),
    { check: lines(1, "other", "mine") },
  ),
  define(
    // D02, loss 10. The new line takes the place of the closed one.
    "two lines: closed, and lost when the event is deleted here with a task offered",
    script([EVENT, TASK], 2, [
      ...deletedWhileSignedOut({ ...closed, d: 1 }),
      add(0, 1),
      sync(0),
      sync(1),
      typeTask(1, "other task"),
      remove(0, 1),
      sync(0),
      sync(1),
      remove(1),
      sync(1),
    ]),
    { breaks: "TEXT" },
  ),
  define(
    "two lines: two devices restore the earlier text, and there is one event",
    script(
      [EVENT],
      1,
      [
        ...twoLines,
        restoreLine(0, FIRST),
        restoreLine(1, FIRST),
        sync(0),
        sync(1),
      ],
      { devices: 3 },
    ),
    {
      check: all(
        ends("personalEvent", "first"),
        lines(0, "second"),
        lines(1, "second"),
        lines(2, "second"),
      ),
    },
  ),
  define(
    "two lines: the newer text is restored, and the earlier line stays",
    script([EVENT], 1, [...twoLines, restoreLine(0, SECOND), sync(0)], {
      devices: 3,
    }),
    { check: all(ends("personalEvent", "second"), lines(0, "first")) },
  ),
  define(
    "two lines: both are restored, and there are two events",
    script(
      [EVENT],
      1,
      [...twoLines, restoreLine(0, FIRST), restoreLine(1, SECOND)],
      {
        devices: 3,
      },
    ),
    {
      check: all(
        holds("personalEvent", { title: "first" }, { title: "second" }),
        offersNothing(0, 1, 2),
      ),
    },
  ),
  define(
    "two lines: the 30 days of the earlier text count from its first offer",
    script(
      [EVENT],
      1,
      [
        ...throwAway("first"),
        wait(20 * 24),
        ...comesBack,
        ...throwAway("second"),
        wait(11 * 24),
      ],
      { devices: 3 },
    ),
    { check: all(lines(0, "second"), lines(1, "second")) },
  ),
  define(
    "two lines: closed, and the newer text comes in a line of its own",
    script(
      [EVENT],
      1,
      [
        ...throwAway("first"),
        closed,
        ...comesBack,
        ...throwAway("second"),
        ...comesBack,
        ...throwAway("third"),
      ],
      { devices: 3 },
    ),
    {
      check: all(
        reads(0, "first"),
        lines(0, "third", "second"),
        lines(1, "third", "second", "first"),
      ),
    },
  ),
  define(
    "two lines: the task goes with the line of the event, and comes back once",
    script(
      [EVENT, TASK],
      2,
      [...twoLines, restoreLine(0, FIRST), restoreLine(1, SECOND)],
      {
        devices: 3,
      },
    ),
    {
      check: all(
        holds("personalEvent", { title: "first" }, { title: "second" }),
        ({ accounts: [account = []] }) => {
          const event = account.find(({ fields }) => fields.title === "second")
          const tasks = account.filter(({ kind }) => kind === "task")
          demand(
            tasks.length === 1 &&
              JSON.stringify(tasks[0]?.fields.owner) ===
                JSON.stringify({ personalEvent: event?.record }),
            "one task, in the event of the newer text",
            account,
          )
        },
      ),
    },
  ),
  define(
    "two lines: signing out names both",
    script([EVENT], 1, [...twoLines, removeData(0)], { devices: 3 }),
    { check: lines(1, "second", "first") },
  ),
  define(
    "two lines: the same two texts again and again, and never a third line",
    script(
      [EVENT],
      1,
      [
        ...twoLines,
        ...comesBack,
        ...throwAway("first"),
        ...comesBack,
        ...throwAway("first"),
        ...comesBack,
        ...throwAway("second"),
      ],
      { devices: 3 },
    ),
    { check: all(lines(0, "second", "first"), lines(1, "second", "first")) },
  ),
]

const throwAwayHere: readonly Action[] = [
  type(1, "mine"),
  remove(0),
  sync(0),
  sync(1),
]
/** "mine" is only in the line of phone 1, and the event is back everywhere. */
const mineOffered: readonly Action[] = [
  backUpServer,
  ...throwAwayHere,
  restoreServer,
  sync(0),
  sync(1),
]
const DAY = 24

/** Texts that come into a line that is there already. */
const NEW_TEXT: readonly Case[] = [
  define(
    "line: the phone that offers deletes the event again",
    script([EVENT], 1, [...mineOffered, remove(1), sync(1)]),
    { accepts: ["restore"], check: lines(1, "mine") },
  ),
  define(
    "line: the phone that offers deletes the event again, with its task",
    script([EVENT, TASK], 2, [...mineOffered, remove(1), sync(1)]),
    { accepts: ["restore"], check: offers(1, "personalEvent", 1, "mine") },
  ),
  define(
    "line: closed, then a new text of a task opens it",
    script([EVENT, TASK], 2, [
      ...mineOffered,
      { ...closed, d: 1 },
      typeTask(1, "new task"),
      remove(0),
      sync(0),
      sync(1),
    ]),
    {
      accepts: ["restore", "restoredItem"],
      check: offers(1, "personalEvent", 2, "mine", "new task"),
    },
  ),
  define(
    "line: a new text of a task has its own 30 days",
    script([EVENT, TASK], 2, [
      ...mineOffered,
      wait(20 * DAY),
      typeTask(1, "new task"),
      remove(0),
      sync(0),
      sync(1),
      wait(20 * DAY),
      sync(1),
    ]),
    {
      accepts: ["restore", "restoredItem"],
      check: offers(1, "personalEvent", 2, "new task"),
    },
  ),
  define(
    "line: closed, and it stays closed when the same text is deleted again",
    script([EVENT], 1, [
      ...throwAwayHere,
      { ...closed, d: 1 },
      restoreServer,
      sync(0),
      sync(1),
      remove(0),
      sync(0),
      sync(1),
    ]),
    { accepts: ["restore"], check: all(offersNothing(1), reads(1, "mine")) },
  ),
]

/**
 * A restore takes "mine", which only phone 0 shows. Another field is typed, and a
 * deletion that did not see it carries the title of the backup.
 */
const takenThenDeleted = (
  typeIt: (d: number, value: string) => Action,
  hears: readonly Action[] = [],
): readonly Action[] => [
  typeIt(1, "old"),
  sync(1),
  sync(0),
  sync(2),
  backUpServer,
  typeIt(0, "mine"),
  sync(0),
  restoreServer,
  ...hears,
  type(1, "other note", note),
  sync(1),
  remove(2),
  sync(2),
]
/** It compares, and has no network left to give its text back. */
const compares = [step(0), step(0)]

const TAKEN: readonly Case[] = [
  define(
    "offer: a restore took the text, and the deletion carries the one of the backup",
    script([EVENT], 1, [...takenThenDeleted(type), sync(0)], { devices: 3 }),
    { check: all(lines(0, "mine", "old"), lines(1, "old")) },
  ),
  define(
    "offer: the text to give back waits, and a page deletes the item",
    script([EVENT], 1, [...takenThenDeleted(type, compares), sync(0)], {
      devices: 3,
    }),
    { check: all(lines(0, "mine", "old"), lines(1, "old")) },
  ),
  define(
    "offer: the text to give back waits, and a second restore deletes the item",
    script(
      [EVENT],
      1,
      [
        ...takenThenDeleted(type, compares),
        backUpServer,
        restoreServer,
        sync(0),
      ],
      { devices: 3 },
    ),
    { accepts: ["restore"], check: lines(0, "mine", "old") },
  ),
  define(
    "offer: a restore took the text of a task, and its event is deleted",
    script(
      [EVENT, TASK],
      2,
      [...takenThenDeleted(typeTask), typeTask(1, "late"), sync(0), sync(1)],
      { devices: 3 },
    ),
    { check: offers(0, "personalEvent", 2, "mine", "old") },
  ),
  define(
    "offer: a comparison closes the line of an event that came back, without a second request",
    script(
      [EVENT],
      1,
      [
        type(1, "not seen"),
        sync(1),
        remove(0),
        sync(0),
        sync(1),
        sync(2),
        bringBack(1),
        sync(1),
        backUpServer,
        restoreServer,
        step(2),
        step(2),
        { a: "signOut", d: 2, mode: "keep" },
      ],
      { devices: 3 },
    ),
    { check: offersNothing(1, 2) },
  ),
]

const OFFERS: readonly Case[] = [
  define(
    "offer: typed here and never sent, then an older and a newer backup",
    script(
      [EVENT],
      0,
      [
        add(0),
        sync(0),
        sync(1),
        sync(2),
        type(1, "server"),
        sync(1),
        type(2, "mine"),
        remove(0),
        sync(0),
        sync(2),
        sync(1),
        backUpServer,
        restoreOlder,
        sync(0),
        sync(1),
        sync(2),
        restoreServer,
        sync(2),
      ],
      { devices: 3 },
    ),
    { accepts: ["restore"], check: lines(2, "server", "mine") },
  ),
  define(
    "offer: a task typed here and never sent, then an older and a newer backup",
    script(
      [EVENT, TASK],
      2,
      [
        typeTask(1, "server"),
        sync(1),
        typeTask(2, "mine"),
        remove(0),
        sync(0),
        sync(2),
        sync(1),
        backUpServer,
        restoreOlder,
        sync(0),
        sync(1),
        sync(2),
        restoreServer,
        sync(2),
      ],
      { devices: 3 },
    ),
    {
      accepts: ["restore"],
      check: offers(2, "personalEvent", 2, "server", "mine"),
    },
  ),
  define(
    "offer: its event comes back, and a page deletes it with another text",
    script(
      [EVENT],
      1,
      [
        type(2, "mine"),
        remove(0),
        sync(0),
        sync(2),
        restoreServer,
        sync(0),
        sync(1),
        sync(2),
        type(1, "server"),
        sync(1),
        remove(0),
        sync(0),
        sync(2),
        sync(1),
      ],
      { devices: 3 },
    ),
    {
      check: all(
        lines(2, "server", "mine"),
        lines(1, "server"),
        lines(0, "server"),
      ),
    },
  ),
  define(
    "offer: its event comes back, and is deleted with a text that was seen",
    script([EVENT], 1, [
      ...offeredThenBack(type(1, "mine")),
      type(0, "server"),
      sync(0),
      sync(1),
      remove(0),
      sync(0),
      sync(1),
    ]),
    { check: all(lines(1, "mine"), offersNothing(0)) },
  ),
  define(
    "offer: the event of an offered task comes back, and is deleted here",
    script([EVENT, TASK], 2, [
      ...offeredThenBack(typeTask(1, "mine")),
      typeTask(0, "server"),
      sync(0),
      sync(1),
      remove(1),
    ]),
    { check: offers(1, "personalEvent", 1, "mine") },
  ),
  define(
    "offer: its event comes back with its task, and is deleted here",
    script([EVENT, TASK], 2, [
      ...offeredThenBack(type(1, "mine")),
      type(0, "server"),
      sync(0),
      sync(1),
      remove(1),
    ]),
    { check: offers(1, "personalEvent", 1, "mine") },
  ),
  define(
    "offer: two texts of the account, each thrown away by a deletion of its own",
    script(
      [EVENT],
      1,
      [
        type(0, "first"),
        sync(0),
        sync(1),
        remove(2),
        sync(2),
        sync(1),
        sync(0),
        restoreServer,
        sync(0),
        sync(1),
        sync(2),
        type(0, "second"),
        sync(0),
        sync(1),
        remove(2),
        sync(2),
        sync(1),
        sync(0),
      ],
      { devices: 3 },
    ),
    {
      check: all(
        lines(0, "second", "first"),
        lines(1, "second", "first"),
        lines(2, "second", "first"),
      ),
    },
  ),
  define(
    "offer: a closed line keeps its text, and the newer text has an open one",
    script(
      [EVENT],
      1,
      [
        type(2, "mine"),
        remove(0),
        sync(0),
        sync(2),
        { a: "closeOffer", d: 2, n: 0 },
        restoreServer,
        sync(0),
        sync(1),
        sync(2),
        type(1, "server"),
        sync(1),
        remove(0),
        sync(0),
        sync(2),
        sync(1),
      ],
      { devices: 3 },
    ),
    { check: all(lines(2, "server"), reads(2, "mine")) },
  ),
]

/** Phone 0 is copied, before or after it hears of the older backup. */
const copied = (...middle: readonly Action[]): readonly Action[] => [
  type(0, "second"),
  sync(0),
  backUpServer,
  type(0, "later"),
  sync(0),
  sync(1),
  ...middle,
  restoreServer,
  { a: "fromBackup", d: 0 },
  sync(2),
]
const backUpPhone: Action = { a: "backUp", d: 0 }

const AFTER_RESTORES: readonly Case[] = [
  define(
    "restore: two backups in the wrong order, and a copy made before both gives its value back",
    script([EVENT], 1, copied(backUpPhone, restoreOlder, sync(0), sync(1))),
    { check: ends("personalEvent", "later") },
  ),
  define(
    "restore: two backups in the wrong order, and a copy made after the first",
    script([EVENT], 1, copied(restoreOlder, sync(0), sync(1), backUpPhone)),
    { accepts: ["wrongOrder"], check: ends("personalEvent", "second") },
  ),
  define(
    "sign out: the restore is known, and two changes wait",
    script([EVENT], 2, [
      restoreServer,
      sync(0),
      type(0, "never sent"),
      { ...type(0, "told"), n: 1 },
      removeData(0),
    ]),
    { accepts: ["removed"] },
  ),
  define(
    "sign out: the restore is known, and two values wait to be given back",
    script([EVENT], 2, [
      type(0, "one"),
      { ...type(0, "two"), n: 1 },
      sync(0),
      restoreServer,
      { a: "step", d: 0, fate: "ok" },
      { a: "step", d: 0, fate: "ok" },
      removeData(0),
    ]),
    { accepts: ["removed"] },
  ),
  define(
    "sign out: the restore is known, and the mark shown waits on the other phone",
    script([MARK], 1, [
      restoreServer,
      sync(1),
      sync(0),
      type(0, "no", exam),
      sync(0),
      type(0, "yes", exam),
      removeData(1),
    ]),
    { check: holds("classMark", { exam: "yes" }) },
  ),
]

const JOINED: readonly Case[] = [
  define(
    "joining: the note of an event that nobody else has",
    script(
      [EVENT],
      0,
      [add(0), type(0, "private", note), signIn(0), sync(0), signIn(1)],
      {
        signedIn: false,
      },
    ),
    { check: ends("personalEvent", "private", "description") },
  ),
  define(
    "joining: a task stays with its own event, the first of two",
    script(
      [EVENT, TASK],
      0,
      [add(0), add(0), add(0, 1), signIn(0), sync(0), signIn(1)],
      {
        signedIn: false,
      },
    ),
    {
      check: ({ accounts: [account = []] }) => {
        const first = account.find(({ kind }) => kind === "personalEvent")
        const task = account.find(({ kind }) => kind === "task")
        demand(
          JSON.stringify(task?.fields.owner) ===
            JSON.stringify({ personalEvent: first?.record }),
          "the task of the first event",
          account,
        )
      },
    },
  ),
]

const REFUSED: readonly Case[] = [
  define(
    "joining: the account holds nothing, and threw away another text of the same event",
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "first"),
        { a: "clone", d: 0 },
        signIn(0),
        sync(0),
        signIn(1),
        sync(1),
        type(0, "of the account"),
        sync(0),
        remove(1),
        sync(1),
        type(2, "own"),
        signIn(2),
        { a: "signOut", d: 2, mode: "keep" },
        { a: "putBack", d: 2 },
      ],
      { signedIn: false },
    ),
    {
      check: ({ devices }) => {
        const found = devices[2]?.records.map(({ fields }) => fields.title)
        demand(
          JSON.stringify(found) === JSON.stringify(["own"]),
          "the copy with the own text",
          found,
        )
      },
    },
  ),
]

/** What a deletion throws away of a text that its student never saw (D02, 6). */
const THROWN_AWAY: readonly Case[] = [
  define(
    "offer: a text of the account is still offered 26 days after its deletion",
    script([EVENT], 1, [
      type(0, "typed here"),
      sync(0),
      remove(1),
      sync(1),
      wait(26 * 24),
      sync(0),
    ]),
    { check: offers(0, "personalEvent", 0, "typed here") },
  ),
  define(
    "offer: the deletion throws away a place that it never saw",
    script([EVENT], 1, [
      type(0, "Room 204", location),
      sync(0),
      remove(1),
      sync(1),
      sync(0),
    ]),
    { check: offers(0, "personalEvent", 0, "Room 204") },
  ),
]

/** The scripts of the two reviews of the joining. */
export const OFFER_CASES: readonly Case[] = [
  ...OFFERS,
  ...TWO_LINES,
  ...NEW_TEXT,
  ...TAKEN,
  ...AFTER_RESTORES,
  ...JOINED,
  ...REFUSED,
  ...THROWN_AWAY,
]
