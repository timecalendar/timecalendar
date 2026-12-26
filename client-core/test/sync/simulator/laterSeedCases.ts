import {
  add,
  addAgain,
  addAgainDuring,
  backUpServer,
  bringBack,
  CALENDAR,
  calendarColor,
  type Case,
  clone,
  define,
  edit,
  EVENT,
  loseCalendar,
  MARK,
  remove,
  restoreServer,
  script,
  signIn,
  signOut,
  slow,
  step,
  sync,
  TASK,
  type,
} from "./cases"
import type { Action } from "./script"
import { CHANGED_DATE, DATE_MARK, REPEATS_CHANGED_DATE, SERIES } from "./series"
import {
  devices,
  first,
  laptop,
  meets,
  phone,
  plain,
  remove as removeDate,
  save,
  second,
  task as taskOn,
} from "./seriesEditScripts"

// More stories of random scripts that end well, although the judge once refused them.
// Then stories close to them, where the judge must find a planted bug: each one is
// silent when the rule of the judge accepts more than it should (`bugs.test.ts`).

const [event, task] = [0, 1]
const [A, B, C] = [0, 1, 2]
const three = { devices: 3 }

const rename = (d: number, value: string, n = 0): Action => ({
  ...type(d, value),
  n,
})
const write = (d: number, value: string, n = 0): Action => ({
  ...type(d, value, 0, task),
  n,
})
const move = (d: number, to: number): Action => ({
  a: "changeOwner",
  d,
  n: 0,
  to,
})
/** The student types in this task while a request is on its way. */
const writeDuring = (d: number, n: number): Action => ({
  ...slow(d, d, 0),
  kind: task,
  n,
})
const erase = (d: number): Action => ({ a: "wipe", d })

/** A brings its deleted event back, and so does B later: two lines, two texts. */
const lineIsBack = (name: string, last: readonly Action[], page?: number) =>
  define(
    `a line that another device brought back: ${name}`,
    script(
      [EVENT, TASK],
      0,
      [
        add(A, event),
        add(A, task),
        sync(A),
        sync(B),
        write(A, "typed"),
        remove(B, task),
        sync(B),
        sync(A),
        rename(A, "asked"),
        remove(A, event),
        rename(B, "other"),
        sync(B),
        bringBack(A),
        rename(A, "changed", 1),
        sync(A),
        ...last,
      ],
      { ...three, ...(page && { page }) },
    ),
  )

/** The task comes back twice, and A moves it before its event is deleted. */
const moved = (name: string, last: readonly Action[]) =>
  define(
    `a text that waits on another event: ${name}`,
    script(
      [EVENT, TASK],
      0,
      [
        add(A, event),
        add(A, event),
        add(A, task),
        sync(A),
        sync(C),
        write(A, "old"),
        sync(B),
        remove(C, task),
        sync(C),
        sync(A),
        write(B, "asked"),
        sync(B),
        bringBack(B),
        bringBack(A),
        move(A, 1),
        sync(A),
        remove(C, event),
        sync(C),
        ...last,
      ],
      three,
    ),
  )

const LEAVES: Action = { a: "signOut", d: 1, mode: "remove", online: true }
/** The backup has the task on its new event, and not this event yet. */
const movedAndRestored = (
  name: string,
  before: readonly Action[],
  accepts: Case["accepts"] = [],
) =>
  define(
    `a restore between a task and its event: ${name}`,
    script(
      [EVENT, TASK],
      0,
      [
        add(B, task),
        add(B, event),
        move(B, 0),
        step(B),
        sync(A),
        sync(B),
        ...before,
        restoreServer,
      ],
      { isCut: true },
    ),
    { accepts },
  )

/** B moves the task to a new event, and a restore of the server takes both. */
const erased = (name: string, last: readonly Action[]) =>
  define(
    `data erased after a restore: ${name}`,
    script([EVENT, TASK], 0, [
      add(A, event),
      rename(A, "Here"),
      add(A, task, 0),
      write(A, "old"),
      sync(A),
      sync(B),
      backUpServer,
      add(B, event),
      rename(B, "New", 1),
      move(B, 1),
      sync(B),
      sync(A),
      restoreServer,
      ...last,
      remove(B, event, 1),
      sync(B),
      sync(A),
    ]),
  )

const restoreLine = (d: number, n = 0): Action => ({
  a: "restoreOffer",
  d,
  n,
})

/** C deletes a task that A typed in, and A brings it back. B had typed meanwhile. */
const copyIsDeleted = (name: string, last: readonly Action[]) =>
  define(
    `the item that came back is deleted: ${name}`,
    script(
      [EVENT, TASK],
      0,
      [
        add(A, task),
        sync(A),
        sync(B),
        sync(C),
        write(A, "first"),
        sync(A),
        remove(C, task),
        sync(C),
        sync(A),
        write(B, "typed"),
        bringBack(A),
        sync(A),
        ...last,
        sync(A),
        sync(B),
        sync(A),
      ],
      three,
    ),
  )

const TWO_BACKUPS = [
  add(A),
  type(A, "zero"),
  sync(A),
  sync(B),
  backUpServer,
  type(A, "first"),
  sync(A),
  sync(B),
  backUpServer,
]
const restoreEarlier = { ...restoreServer, back: 1 }
const twoRestores = (
  name: string,
  actions: readonly Action[],
  accepts: Case["accepts"] = [],
) =>
  define(
    `two restores, then a deletion: ${name}`,
    script([TASK], 0, [...TWO_BACKUPS, ...actions]),
    { accepts },
  )

const twoAccounts = (name: string, actions: readonly Action[]) =>
  define(
    `one lost calendar on two phones: ${name}`,
    script([CALENDAR], 1, [signIn(A, 0), sync(A), ...actions], {
      signedIn: false,
      accounts: 2,
    }),
  )

/** A class marked as an exam on every device. Each `tick` says the other one: no, yes. */
const MARKED = [add(A), sync(A), sync(B)]
const tick = (d: number) => edit(d)
const putBack = (d: number): Action => ({ a: "clock", d, minutes: -900 })
const ticks = (
  name: string,
  actions: readonly Action[],
  more: Parameters<typeof script>[3] = {},
  accepts: Case["accepts"] = [],
) =>
  define(
    `the mark of a class, changed again: ${name}`,
    script([MARK], 0, [...MARKED, ...actions], more),
    { accepts },
  )

/** The student cut a series twice on the same day, and changed that date. */
const [aSeries, aDate] = [0, 1]
const [cutOnSecond, onSecond] = [3, 2]
const twoParts = define(
  "the sheet of a joining: a changed date that two parts of a series give is an event",
  script(
    [SERIES, CHANGED_DATE, DATE_MARK],
    0,
    [
      add(A, aSeries),
      add(A, aSeries, cutOnSecond),
      add(A, aSeries, cutOnSecond),
      add(A, aDate, onSecond),
      signIn(A),
    ],
    { signedIn: false },
  ),
)

/**
 * Places typed for a changed date and for a later series wait on A, which joins another
 * account and makes a series of that date. Back in the first account it is a date again,
 * as the account has it, and only one event is added.
 */
const place = 1
const isDateAgain = define(
  "the sheet of a joining: a series that is a changed date in the account",
  script(
    [SERIES, CHANGED_DATE, DATE_MARK],
    4,
    [
      edit(A, place, aDate),
      edit(A, place, aDate, 1),
      signOut(A),
      signIn(A, 1),
      { a: "signOut", d: A, mode: "ended" },
      add(A, aSeries, REPEATS_CHANGED_DATE),
      signIn(A),
    ],
    { accounts: 2 },
  ),
)

/**
 * A sign-out, when a restore of the server took the task of an event from the account.
 * The deletion of the task still waits on this device.
 */
const leaves = (
  name: string,
  actions: readonly Action[],
  accepts: Case["accepts"] = [],
) =>
  define(
    `a sign-out after a restore: ${name}`,
    script([EVENT, TASK], 0, [add(A, event), add(A, task), ...actions]),
    { accepts },
  )

/**
 * A restore takes the account and a calendar with a colour. Its phone changes this
 * colour, adds the calendar a second time with another one, and answers [Do not add].
 */
const [groupB, withColor] = [1, 2]
const refusesCopy = (name: string, last: Action, accepts: Case["accepts"]) =>
  define(
    `[Do not add], when a restore took a calendar that is there twice: ${name}`,
    script(
      [CALENDAR],
      0,
      [
        add(B, CALENDAR, groupB + withColor),
        signIn(B),
        sync(B),
        restoreServer,
        edit(B, calendarColor),
        add(B, CALENDAR, groupB + withColor),
        signIn(B, 0, "doNotAdd"),
        last,
      ],
      { signedIn: false },
    ),
    { accepts },
  )

/** The laptop reads the messages of the account one by one, and stops before the last. */
const [studio, room] = [{ place: "Studio" }, { place: "Room 2" }]
const isUnderCopy = devices(
  "a place arrives under a copy that waits, and the student there types another one",
  [
    save(phone, first, "this", studio),
    sync(phone),
    // The first one goes before the copy that the task makes of its date.
    removeDate(laptop, second, "this"),
    taskOn(laptop, first, "Racket"),
    step(laptop),
    step(laptop),
    step(laptop),
    save(laptop, first, "this", room),
  ],
  meets(),
  { page: 1 },
)
/** Only the title waits there: the screen has to show the new place. */
const isNotUnderTitle = devices(
  "a place arrives while the title waits, and the student there types another one",
  [
    save(phone, first, "this", studio),
    sync(phone),
    { ...plain, title: "Judo", day: second },
    save(laptop, first, "this", { title: "Club 2" }),
    step(laptop),
    step(laptop),
    save(laptop, first, "this", room),
  ],
  meets(),
  { page: 1, start: plain },
)

const ACCEPTED: readonly Case[] = [
  // Seed t1. B typed "other", and it stands in the item that A brought back beside.
  lineIsBack(
    "the text stands in the item beside",
    [rename(B, "asked"), bringBack(A)],
    2,
  ),
  // Seed o3. The account has the task on another event: nothing went with this one.
  moved("typed while the event is deleted", [writeDuring(B, 1)]),
  // Seed 837008849. A had the task on the new event, and lost its data before it synced.
  erased("the other phone cannot give the move back", [erase(A)]),
  // Seed 1540014701. A device that deleted the task itself needs no value of it.
  twoRestores(
    "the device that deleted it had the older value",
    [
      restoreEarlier,
      sync(A),
      sync(B),
      type(A, "mine"),
      sync(A),
      sync(B),
      restoreServer,
      sync(A),
      sync(B),
      remove(B),
      sync(B),
      sync(A),
    ],
    ["wrongOrder"],
  ),
  // Seed 1620005806. B gave its calendar a new link in account 0. A is in account 1.
  twoAccounts("each one goes to its own account", [
    loseCalendar,
    signIn(B, 0),
    restoreServer,
    addAgain(B),
    signOut(A),
    signIn(A, 1),
  ]),
  // Seed 886402596 of `--lines`. "typed" stood in the task that came back on every device.
  define(
    "the item that came back is deleted: with the text of another device on the screen",
    script(
      [EVENT, TASK],
      0,
      [
        add(A, event),
        add(A, task),
        sync(A),
        sync(B),
        write(A, "first"),
        sync(A),
        remove(B, task),
        sync(B),
        sync(A),
        remove(A, event),
        sync(C),
        restoreLine(C, 2),
        write(C, "typed"),
        rename(C, "New", 2),
        sync(C),
        restoreLine(A),
        write(A, "mine"),
        sync(A),
        sync(C),
        remove(A, event),
      ],
      { ...three, page: 1 },
    ),
  ),
  // Seed 640210445. The copy replaces a value that has a wrong time, and takes it over.
  ticks(
    "a copy takes over the wrong time of the first phone",
    [
      tick(B),
      tick(A),
      clone(B),
      tick(C),
      tick(A),
      sync(A),
      putBack(B),
      tick(A),
      sync(A),
      sync(B),
      sync(C),
    ],
    {},
    ["clock"],
  ),
  // `--series` 640101735, then 895400947.
  twoParts,
  isDateAgain,
  // Seed 302743074 of `--moves`. The copy deletes both, and the account has neither.
  leaves("another device deleted the event and its task", [
    clone(A),
    remove(A, task),
    sync(A),
    restoreServer,
    sync(A),
    remove(A, event),
    sync(A),
    remove(2, event),
    { ...signOut(2), online: true },
  ]),
  // Seed 720100440 of `--edits`: loss 1 of D02, nobody read "Studio" on the laptop.
  isUnderCopy,
  // Seed 2026129894. The link of the copy waits, and its calendar merges into the one
  // that the first phone gave: loss 7 of D02.
  define(
    "added again: a link waits on a calendar that merges into another one",
    script([CALENDAR], 1, [
      add(B),
      restoreServer,
      add(A),
      clone(B),
      addAgain(B, 1),
      addAgain(C, 1),
    ]),
  ),
  // Seed 2026137169 of `--moves`. A never read the event, and only B could give it back.
  movedAndRestored("its phone signed out before", [LEAVES], ["restore"]),
  movedAndRestored(
    "its phone keeps it, signed out",
    [{ ...LEAVES, mode: "keep" }],
    ["notSentYet"],
  ),
  // Seed 305220569. The student threw all three colours away, and chose none since.
  refusesCopy("added once more, without a colour", add(B, CALENDAR, groupB), [
    "joined",
  ]),
]

const ITEM_BESIDE = [rename(B, "asked"), bringBack(A)]
const WITH_DELETION = [
  restoreEarlier,
  sync(A),
  sync(B),
  type(A, "mine"),
  sync(A),
  restoreServer,
  sync(B),
  remove(B),
  sync(B),
  sync(A),
]

export const LATER_SEED_SPOTS: readonly { bug: string; one: Case }[] = [
  // Not any text beside: it has to be this one.
  {
    bug: "besideOtherText",
    one: lineIsBack("the item beside has another text", [bringBack(A)], 2),
  },
  {
    bug: "restoredStaysHidden",
    one: lineIsBack("the line says nothing", ITEM_BESIDE),
  },
  // Not any text of a task on another event: the one that was typed.
  {
    bug: "overwrites",
    one: moved("typed, and the account writes over it", [writeDuring(B, 1)]),
  },
  // Not when it had synced since the restore, and not for a phone with its data.
  {
    bug: "noRepair",
    one: erased("it had synced before", [sync(A), erase(A)]),
  },
  { bug: "noRepair", one: erased("it still has its data", [sync(A)]) },
  // Not when its data was erased before the restore: it has downloaded them since.
  {
    bug: "commonPointTwo",
    one: define(
      "data erased after a restore: it was erased long before",
      script([EVENT, TASK], 0, [
        erase(A),
        add(A, task),
        write(A, "old"),
        sync(A),
        sync(B),
        backUpServer,
        add(B, event),
        move(B, 1),
        sync(B),
        sync(A),
        restoreServer,
        remove(B, event, 1),
        sync(B),
        sync(A),
      ]),
    ),
  },
  // Only the device that deleted the task: another one can still lose its text.
  {
    bug: "commonPointTwo",
    one: twoRestores("another device had the newer value", WITH_DELETION),
  },
  // Not when it had another text on the screen, and not another item with this text.
  {
    bug: "otherHidesTyped",
    one: copyIsDeleted("with another text on the screen", [remove(A, task)]),
  },
  {
    bug: "otherHidesTyped",
    one: copyIsDeleted("another task had that text", [
      add(A, task),
      write(A, "typed", 1),
      sync(A),
      remove(A, task, 1),
    ]),
  },
  // Not the wrong time of the same value from a device that this one never heard of.
  {
    bug: "lastArrivalWins",
    one: ticks(
      "a wrong time that the last device never had",
      [
        sync(C),
        tick(C),
        tick(A),
        putBack(A),
        sync(A),
        tick(C),
        sync(B),
        tick(B),
        tick(B),
        sync(B),
        sync(C),
      ],
      three,
    ),
  },
  // Not a date that one part gives, and not left out when two of them do.
  { bug: "sharedDateNotCounted", one: twoParts },
  { bug: "addedAsHere", one: isDateAgain },
  // Not a task that the account lacks while it still has the event.
  {
    bug: "deletionNotWaiting",
    one: leaves(
      "the deletion of the task alone waits",
      [sync(A), sync(B), restoreServer, remove(B, task), signOut(B)],
      ["notSentYet"],
    ),
  },
  // Not a text that arrived, and that no waiting value of its field covers.
  { bug: "arrivedNotShown", one: isNotUnderTitle },
  // Not a link whose calendar is still there.
  {
    bug: "pageOverLink",
    one: define(
      "added again: a page brings the link of another phone while this one waits",
      script([CALENDAR], 1, [
        loseCalendar,
        addAgain(B),
        sync(B),
        addAgainDuring(A),
        sync(A),
      ]),
      { accepts: ["secondLink"] },
    ),
  },
  // Not an event that a phone of this account can still give back.
  {
    bug: "eventNotGivenBack",
    one: movedAndRestored("its phone is still there", []),
  },
  // Not a colour that was chosen after the answer.
  {
    bug: "newColorLost",
    one: refusesCopy(
      "added once more, with a colour",
      add(B, CALENDAR, groupB + withColor),
      [],
    ),
  },
  // Not a link of the same account.
  {
    bug: "ignoresEveryLink",
    one: twoAccounts("both are in the same account", [
      signIn(B, 0),
      sync(B),
      backUpServer,
      restoreServer,
      sync(A),
      loseCalendar,
      addAgain(B),
      sync(B),
      sync(A),
    ]),
  },
]

export const LATER_SEED_CASES: readonly Case[] = [
  ...ACCEPTED,
  ...LATER_SEED_SPOTS.map(({ one }) => one),
]
