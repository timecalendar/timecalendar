import {
  add,
  addAgain,
  backUpServer,
  bringBack,
  CALENDAR,
  type Case,
  clock,
  clone,
  define,
  edit,
  ends,
  EVENT,
  holds,
  loseCalendar,
  MARK,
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
  tooLong,
  type,
  typeDuringAnswer,
  wait,
} from "./cases"
import { isAlone } from "./movedToDeletedCases"
import type { Action, Script } from "./script"

// Stories of random scripts that end well, although the judge once refused them. Then
// stories close to them, without a check of their own: there the judge must find a
// planted bug, so that it does not accept more than it should (`bugs.test.ts`).

const [event, task] = [0, 1]
/** Of a task. */
const [text, done] = [0, 1]
/** The events, in the order of their creation. */
const [HERE, THERE] = [0, 1]
/** A task that is added with this number is on a class. */
const ON_CLASS = 1

const named = (n: number, value: string): Action => ({ ...type(0, value), n })
const write = (d: number, value: string) => type(d, value, text, task)
const tick = (d: number): Action => ({
  a: "edit",
  d,
  kind: task,
  n: 0,
  field: done,
})
const moveTo = (d: number, to: number): Action => ({
  a: "changeOwner",
  d,
  n: 0,
  to,
})
const three = { devices: 3 }

/** The second device adds a calendar, and never hears that the account has it. */
const unheard = (
  name: string,
  actions: readonly Action[],
  more: Partial<Omit<Case, "name" | "script">>,
) =>
  define(
    name,
    script([CALENDAR], 0, [add(1), step(1, "loseAnswer"), ...actions]),
    more,
  )
const rename = (value: string) => [sync(0), type(0, value), sync(0)]
const DAY_BACK = -24 * 60

const titles = (
  name: string,
  actions: readonly Action[],
  more: Partial<Omit<Case, "name" | "script">>,
) => define(name, script([EVENT], 1, actions), more)

/** Two events, and a task on the first one. Everybody has the three. */
const tasks = (
  name: string,
  actions: readonly Action[],
  more: Partial<Omit<Case, "name" | "script">>,
  settings: Partial<Script> = {},
) =>
  define(
    name,
    script(
      [EVENT, TASK],
      0,
      [
        add(0, event),
        add(0, event),
        named(HERE, "Here"),
        named(THERE, "There"),
        add(0, task, HERE),
        write(0, "old"),
        sync(0),
        sync(1),
        ...actions,
      ],
      settings,
    ),
    more,
  )

/** The student signs out and takes the data away. */
const removeData = (d: number): Action => ({ a: "signOut", d, mode: "remove" })
const ended = (d: number): Action => ({
  a: "signOut",
  d,
  mode: "ended",
  online: true,
})

const signsInAgain = [signOut(1), signIn(1)]
const moveTaken = [
  backUpServer,
  moveTo(1, THERE),
  sync(1),
  restoreServer,
  ...signsInAgain,
]

/** A calendar added with this number has a color. */
const WITH_COLOR = 2
const otherAccount = (
  name: string,
  actions: readonly Action[],
  more: Partial<Omit<Case, "name" | "script">>,
) =>
  define(
    `another account: ${name}`,
    script([CALENDAR], 0, actions, { signedIn: false, accounts: 2 }),
    more,
  )
/**
 * A restore takes the calendar that device 1 shows. Its student adds it a second time,
 * then the first one again, and goes with both to another account.
 */
const addedTwice = (second: Action) => [
  signIn(0),
  add(0),
  sync(0),
  signIn(1),
  restoreServer,
  signOut(1),
  second,
  addAgain(1),
  signIn(1, 1),
  { ...removeData(1), online: true } as Action,
]
/** Device 1 ticks a task that goes with an event. Device 0 ticked it too, and is out. */
const bothTick = [
  backUpServer,
  remove(1, event, THERE),
  moveTo(0, THERE),
  sync(0),
  tick(1),
  tick(0),
  ended(0),
  sync(1),
  restoreServer,
]

/** The page is full before the event, the last of these to leave. */
const taskThenItsEvent = [
  add(1, task, HERE),
  write(1, "old"),
  add(1, task, HERE),
  add(1, event),
  moveTo(1, THERE),
]
/** The task leaves and its event waits. Then the student does something with the phone. */
const cutBeforeTheEvent = (
  name: string,
  actions: readonly Action[],
  accepts: Case["accepts"],
) =>
  define(
    `request cut: a task goes to an event that never leaves, and ${name}`,
    script(
      [EVENT, TASK],
      1,
      [...taskThenItsEvent, step(1, "loseAnswer"), ...actions],
      { page: 2, accounts: 2 },
    ),
    // The real server cuts by size: the event leaves with its task there.
    {
      accepts,
      acceptsOnServer: [],
      check: holds("task", { text: "old" }, {}),
    },
  )
/** The same, and both left. The phone does not know that the event did. */
const afterTheEvent = (name: string, actions: readonly Action[]): Case =>
  define(
    `request cut: the event left too, and ${name}`,
    script(
      [EVENT, TASK],
      1,
      [...taskThenItsEvent, step(1, "loseAnswer"), ...actions],
      { accounts: 2 },
    ),
  )

/**
 * Device 0 types after device 1. The clock of 1 goes back before it sends its text, which
 * then looks typed last (D02, 2), and wins. Device 0 does not hear of it.
 */
const wonByClock = [write(1, "won"), write(0, "lost"), clock(1, -92)]

/** A task comes back in its event. Device 0 deletes that one, and device 1 joins again. */
const joinsWithTaskBack = (...change: readonly Action[]) =>
  script([EVENT, TASK], 0, [
    add(0, event),
    add(0, task),
    sync(0),
    sync(1),
    restoreServer,
    remove(1, task),
    sync(0),
    sync(1),
    remove(0, event),
    bringBack(1),
    ...change,
    sync(0),
    signOut(1),
    signIn(1),
  ])

/** After a restore, two devices type in two tasks of an event that one of them deletes. */
const typedOnBoth = (value: string) => [
  add(0),
  add(0, task),
  add(0, task, 1),
  sync(0),
  sync(1),
  backUpServer,
  restoreServer,
  remove(1),
  { ...write(0, "gamma"), n: 1 },
  write(1, value),
  { ...moveTo(0, 0), n: 1 },
]

const ACCEPTED: readonly Case[] = [
  tasks(
    "beaten before a restore: the device that has the winner gives it back",
    [...wonByClock, sync(0), backUpServer, sync(1), restoreServer],
    { accepts: ["clock"], check: ends("task", "won", "text") },
  ),
  titles(
    "same value twice: a restore takes a title, one that is refused hides it, and the other device never sent its own",
    [
      type(0, "Large"),
      sync(0),
      type(1, "Large"),
      removeData(1),
      restoreServer,
      tooLong(0),
    ],
    { accepts: ["refused", "removed"] },
  ),
  titles(
    "same value twice: a restore takes a title, its device is gone, and one that is refused hides the other",
    [
      type(1, "Large"),
      sync(1),
      type(0, "Large"),
      removeData(1),
      restoreServer,
      tooLong(0),
    ],
    { accepts: ["refused", "restore"] },
  ),
  titles(
    "same value twice: a restore takes a title that another device sent and this one showed, and one that is refused hides it",
    [
      type(1, "Large"),
      sync(1),
      sync(0),
      removeData(1),
      restoreServer,
      tooLong(0),
    ],
    { accepts: ["refused"] },
  ),
  tasks(
    "same value twice: a restore takes a tick, and the other device is still signed out with its own",
    bothTick,
    { accepts: ["notSentYet", "restore", "restoredItem"] },
  ),
  tasks(
    "same value twice: that other device signs in again, and its tick comes",
    [...bothTick, sync(1), signIn(0)],
    {
      accepts: ["restoredItem"],
      check: holds("task", { text: "old", done: true }),
    },
  ),
  define(
    "move to a deleted event: a restore brings the event back, and a copy of the phone the task",
    script([EVENT, TASK], 1, [
      remove(1, event, HERE),
      add(0, task, ON_CLASS),
      sync(1),
      clone(0),
      moveTo(0, HERE),
      sync(0),
      restoreServer,
    ]),
    { accepts: ["restoredItem"] },
  ),
  define(
    "move to a deleted event: the event goes after a restore, and a copy of the phone has the task",
    script([EVENT, TASK], 1, [
      add(1, task, ON_CLASS),
      clone(1),
      step(1, "loseAnswer"),
      remove(0, event, HERE),
      moveTo(1, HERE),
      restoreServer,
    ]),
  ),
  // The move was lost with the task, not with its event: the restore explains it.
  tasks(
    "move to a deleted event: the event is live, the task was deleted, and a restore brings it back",
    [
      backUpServer,
      remove(1, task),
      sync(1),
      moveTo(0, THERE),
      sync(0),
      restoreServer,
    ],
    { accepts: ["restore", "restoredItem"] },
  ),
  tasks(
    "back by itself: a task follows its event, and gets another text there",
    [
      sync(2),
      moveTo(2, THERE),
      sync(2),
      sync(0),
      sync(1),
      { ...type(1, "Here, later"), n: HERE },
      sync(1),
      remove(0, event, HERE),
      sync(0),
      moveTo(1, HERE),
      bringBack(0),
      sync(0),
      sync(2),
      sync(1),
      sync(2),
      write(2, "new"),
    ],
    { check: ends("task", "new", "text") },
    three,
  ),
  define(
    "brought back: the text is typed over, and the event goes before the next join",
    joinsWithTaskBack(write(1, "beta")),
    { check: offers(1, "personalEvent", 1, "beta") },
  ),
  define(
    "brought back: the task is ticked, and the event goes before the next join",
    joinsWithTaskBack(tick(1)),
    { check: offers(1, "personalEvent", 1, '"done":true') },
  ),
  define(
    "refused: a student leaves, and the task of the refused event is in the account",
    script([EVENT, TASK], 0, [
      add(0, event),
      add(0, task),
      write(0, "old"),
      sync(0),
      sync(1),
      remove(0, event),
      sync(0),
      tooLong(1),
      sync(1),
      bringBack(1),
      { a: "signOut", d: 1, mode: "remove", online: true },
      // A clean device now. The event was named, and the task is on the screen.
      signIn(1),
      sync(1),
    ]),
    { accepts: ["refused"], check: isAlone(0, 0, 1) },
  ),
  define(
    // The copy has the first "yes" (D02, 3).
    "copied phone: yes, no and yes again, and two restores, the second from a newer backup",
    script(
      [MARK],
      1,
      [
        backUpServer,
        type(0, "no", 0),
        sync(0),
        backUpServer,
        { a: "restoreServer", back: 1 },
        sync(0),
        type(0, "yes", 0),
        sync(0),
        restoreServer,
        clone(2),
      ],
      three,
    ),
    { accepts: ["wrongOrder"], check: ends("classMark", "no", "exam") },
  ),
  define(
    // Given back by the third device, "third" has no time in the second backup (D02, 3).
    "sent without an answer: two restores, and the backup of the second has the title without a time",
    script(
      [EVENT],
      1,
      [
        backUpServer,
        type(1, "second"),
        type(0, "third"),
        step(0, "loseAnswer"),
        sync(2),
        restoreServer,
        sync(2),
        backUpServer,
        sync(0),
        restoreServer,
      ],
      three,
    ),
    { accepts: ["restore"], check: ends("personalEvent", "second") },
  ),
  // Its device never got the answer: it sends the title again, with its time.
  define(
    "sent without an answer: two restores, and its device is still there with the later title",
    script(
      [EVENT],
      1,
      [
        backUpServer,
        type(1, "second"),
        type(0, "third"),
        step(0, "loseAnswer"),
        sync(2),
        restoreServer,
        sync(2),
        backUpServer,
        restoreServer,
      ],
      three,
    ),
    { check: ends("personalEvent", "third") },
  ),
  // D02, 2 (c), then the same without the clock.
  unheard(
    "added again: a creation goes once more after its clock was set back, and hides a new name",
    [clock(1, DAY_BACK), loseCalendar, addAgain(1), ...rename("mine")],
    {
      accepts: ["clock"],
      check: ends("calendar", "calendar name 1", "name"),
    },
  ),
  unheard(
    "added again: a creation goes once more after its clock was set back, and shows a hidden calendar",
    [
      clock(1, DAY_BACK),
      loseCalendar,
      addAgain(1),
      sync(0),
      { a: "edit", d: 0, kind: CALENDAR, n: 0, field: 1 },
    ],
    { accepts: ["clock"], check: holds("calendar", { visible: true }) },
  ),
  unheard(
    "added again: a creation goes once more, and the new name stays",
    [loseCalendar, addAgain(1), ...rename("mine")],
    { check: ends("calendar", "mine", "name") },
  ),
  titles(
    "clock: a line ends after 30 days of a phone that is two days ahead",
    [
      type(1, "typed"),
      clock(1, 48 * 60),
      remove(0),
      sync(0),
      sync(1),
      wait(31 * 24),
    ],
    { check: offersNothing(0, 1) },
  ),
  define(
    "cleared: the empty text of a line goes, and the later one is offered",
    script(
      [TASK],
      1,
      [
        sync(2),
        type(1, ""),
        sync(1),
        type(1, "later"),
        remove(2),
        sync(2),
        remove(0),
        restoreServer,
        sync(1),
      ],
      three,
    ),
    {},
  ),
  define(
    "cleared: a student brings back a task, its event is typed empty, and it goes",
    script(
      [EVENT, TASK],
      0,
      [
        add(0, event),
        add(0, event),
        add(0, task),
        sync(0),
        sync(1),
        sync(2),
        remove(2, event, THERE),
        sync(2),
        moveTo(1, 1),
        sync(1),
        bringBack(1),
        named(THERE, ""),
        sync(0),
        bringBack(0),
        sync(1),
      ],
      three,
    ),
    {},
  ),
  define(
    "beaten before a restore: a third device types too, and the item is deleted",
    script(
      [EVENT],
      1,
      [
        sync(2),
        type(1, "first"),
        sync(1),
        backUpServer,
        type(0, "second"),
        sync(0),
        remove(0),
        type(2, "third"),
        restoreServer,
      ],
      three,
    ),
    { check: offers(2, "personalEvent", 0, "third") },
  ),
  titles(
    "deleted twice: the second deletion waits, the items are damaged, and the server is restored",
    [
      remove(0),
      sync(0),
      restoreServer,
      sync(0),
      remove(0),
      { a: "wipe", d: 0 },
      { a: "restoreServer", back: 2 },
    ],
    { check: holds("personalEvent") },
  ),
  define(
    "request cut: a task goes to an event that never leaves, and the phone is erased",
    script(
      [EVENT, TASK],
      1,
      [...taskThenItsEvent, step(1, "loseAnswer"), { a: "wipe", d: 1 }],
      { page: 2 },
    ),
    // The real server cuts by size: the event leaves with its task there.
    { accepts: ["lostDevice"], acceptsOnServer: [] },
  ),
  cutBeforeTheEvent(
    "the student removes the data",
    [removeData(1)],
    ["removed"],
  ),
  cutBeforeTheEvent(
    "the student stays signed out",
    [signOut(1)],
    ["notSentYet"],
  ),
  cutBeforeTheEvent(
    "the student takes it to another account",
    [signOut(1), signIn(1, 1)],
    ["joined"],
  ),
  // Seed 943000443.
  titles(
    "beaten before a restore: the title that waited had replaced another one",
    [
      type(1, "won"),
      type(0, "never sent"),
      type(0, "lost"),
      clock(1, DAY_BACK),
      sync(1),
      sync(0),
      restoreServer,
    ],
    { accepts: ["clock"], check: ends("personalEvent", "won") },
  ),
  // Seed 940058255.
  otherAccount(
    "a calendar added twice, and the student removes the data",
    addedTwice(add(1)),
    {
      check: (end) =>
        holds("calendar", { name: "calendar name 1" })({
          ...end,
          accounts: end.accounts.slice(1),
        }),
    },
  ),
  define(
    "two copies of a calendar: a name typed while they become one waits, and the student removes the data",
    script([CALENDAR], 0, [
      add(0),
      sync(0),
      add(1),
      typeDuringAnswer(1, "mine"),
      removeData(1),
    ]),
    {
      accepts: ["removed"],
      check: ends("calendar", "calendar name 1", "name"),
    },
  ),
  // Seed 960032050.
  define(
    "two copies of a calendar: a phone brings both, and the first one keeps its name",
    script(
      [CALENDAR],
      0,
      [add(0), restoreServer, add(0), addAgain(0), signIn(0)],
      { signedIn: false },
    ),
    { check: ends("calendar", "calendar name 1", "name") },
  ),
  // Game of the reviewer, 78520.
  tasks(
    "move taken by a restore: its device signs in again, and deletes the new event",
    [...moveTaken, remove(1, event, THERE)],
    { check: holds("task") },
  ),
  tasks(
    "move taken by a restore: its device had no answer, and deletes the new event",
    [
      backUpServer,
      moveTo(1, THERE),
      step(1, "loseAnswer"),
      restoreServer,
      ...signsInAgain,
      remove(1, event, THERE),
    ],
    { check: holds("task") },
  ),
  define(
    "a task whose text was emptied waits, and the event deleted here comes back with it",
    script([EVENT, TASK], 0, typedOnBoth(""), { page: 2 }),
  ),
  // `--moves` 967004136. The first tab decides to write the line, the request of the
  // other one takes 200 ms, and the line is written after it: its 30 days are new.
  define(
    "a text asked for loses in one tab, while a request of the other tab is on its way",
    script(
      [EVENT, TASK],
      3,
      [
        remove(0, task),
        edit(2, 2, task),
        {
          a: "tabs",
          d: 0,
          fates: [],
          busy: { before: 1, kind: event, n: 3, field: 8 },
        },
        step(2),
        { a: "closeOffer", d: 0, n: 0 },
        remove(0),
        edit(0, 2),
        { a: "sync", d: 2, fates: ["loseRequest"] },
        moveTo(1, THERE),
        sync(0),
        sync(1),
        bringBack(2),
        { a: "tabs", d: 2, fates: ["loseAnswer"] },
      ],
      { devices: 3, page: 2 },
    ),
  ),
]

/** Device 0 has another text of the task than the one that comes back with the event. */
const textBesideTheOneBack = [
  sync(2),
  moveTo(2, THERE),
  sync(2),
  sync(0),
  sync(1),
  { ...type(1, "Here, later"), n: HERE },
  sync(1),
  remove(0, event, HERE),
  sync(0),
  moveTo(1, HERE),
  bringBack(0),
  sync(0),
  write(0, "important"),
  sync(2),
  sync(1),
  sync(2),
  write(2, "new"),
]

/** Another device moves the task, and this one still has it on its first event. */
const textTaken = [
  backUpServer,
  write(1, "new"),
  sync(1),
  restoreServer,
  ...signsInAgain,
  moveTo(0, THERE),
  sync(0),
]

type Spot = { readonly bug: string; readonly one: Case }
export const SEED_SPOTS: readonly Spot[] = [
  {
    bug: "addedAgainNow",
    one: unheard(
      "added again: its clock was set back by less than the time until the new name",
      [clock(1, -1), loseCalendar, ...rename("mine"), addAgain(1)],
      {},
    ),
  },
  {
    bug: "addedAgainNow",
    one: unheard(
      "added again: only the clock of the other device was set back",
      [loseCalendar, clock(0, -60), ...rename("mine"), addAgain(1)],
      {},
    ),
  },
  {
    bug: "nothingSeen",
    one: unheard(
      "added again: the other device has read the second creation, and types a new name",
      [
        clock(1, -60),
        loseCalendar,
        addAgain(1),
        sync(1),
        sync(0),
        type(0, "mine"),
        clock(0, 60),
      ],
      {},
    ),
  },
  {
    bug: "newId",
    one: unheard(
      "not added again: a creation without an answer goes once more after its clock was set back",
      [clock(1, DAY_BACK), ...rename("mine"), sync(1)],
      {},
    ),
  },
  {
    bug: "lastArrivalWins",
    one: titles(
      "a title waits, and the backup has a later one with its time",
      [
        type(1, "second"),
        type(0, "third"),
        sync(0),
        backUpServer,
        sync(0),
        restoreServer,
      ],
      {},
    ),
  },
  {
    bug: "noRepair",
    one: tasks(
      "beaten before a restore: the winner is gone with its device, and the other text is there",
      [
        sync(2),
        write(2, "first"),
        sync(2),
        ...wonByClock,
        backUpServer,
        sync(0),
        sync(1),
        removeData(1),
        restoreServer,
      ],
      {},
      three,
    ),
  },
  {
    bug: "noRepair",
    one: titles(
      "copied phone: its backup has the title that two restores took",
      [
        type(0, "in between"),
        sync(0),
        backUpServer,
        type(0, "last"),
        sync(0),
        { a: "backUp", d: 0 },
        { a: "restoreServer", back: 1 },
        sync(0),
        restoreServer,
        { a: "fromBackup", d: 0 },
      ],
      {},
    ),
  },
  {
    bug: "lastTold",
    one: define(
      "brought back: a student leaves before the event and its task are sent",
      script([EVENT, TASK], 0, [
        add(0, event),
        add(0, task),
        sync(0),
        sync(1),
        remove(0, event),
        sync(0),
        type(1, "typed"),
        sync(1),
        bringBack(1),
        { a: "signOut", d: 1, mode: "remove", online: false },
      ]),
    ),
  },
  {
    bug: "signInDrops",
    one: titles(
      "sent without an answer: a restore takes the title, and the device sends it again",
      [
        backUpServer,
        type(1, "first"),
        sync(1),
        type(0, "second"),
        step(0, "loseAnswer"),
        signOut(0),
        restoreServer,
        sync(1),
        signIn(0),
      ],
      {},
    ),
  },
  {
    bug: "noRepair",
    one: titles(
      "same value twice: a restore takes a title, and the device that has it gives it back",
      [
        type(0, "Large"),
        sync(0),
        type(1, "Large"),
        removeData(1),
        restoreServer,
      ],
      {},
    ),
  },
  {
    bug: "signInDrops",
    one: titles(
      "same value twice: a restore takes a title, and a device that signs in again has its own",
      [
        type(1, "Large"),
        sync(1),
        type(0, "Large"),
        signOut(0),
        removeData(1),
        restoreServer,
        signIn(0),
      ],
      {},
    ),
  },
  {
    bug: "noRepair",
    one: tasks(
      "move to a deleted event: the event goes once a restore took the move",
      [
        backUpServer,
        moveTo(0, THERE),
        sync(0),
        restoreServer,
        sync(0),
        sync(1),
        remove(1, event, THERE),
        sync(1),
      ],
      {},
    ),
  },
  {
    bug: "noIdsNoClock",
    one: define(
      "move to a deleted event: the event is live, and a copy of the phone has the task",
      script([EVENT, TASK], 1, [
        add(1, task, ON_CLASS),
        clone(1),
        step(1, "loseAnswer"),
        moveTo(1, HERE),
        restoreServer,
      ]),
    ),
  },
  {
    bug: "restoredTaskText",
    one: tasks(
      "back by itself: another device has a text that nobody saw",
      textBesideTheOneBack,
      {},
      three,
    ),
  },
  {
    bug: "eventNotKept",
    one: define(
      "request cut: the event left too, and the phone is erased",
      script(
        [EVENT, TASK],
        1,
        [...taskThenItsEvent, sync(1), { a: "wipe", d: 1 }],
        { page: 2 },
      ),
    ),
  },
  {
    bug: "eventNotKept",
    one: afterTheEvent("the student removes the data", [removeData(1)]),
  },
  {
    bug: "eventNotKept",
    one: afterTheEvent("the student stays signed out", [signOut(1)]),
  },
  {
    bug: "eventNotKept",
    one: afterTheEvent("the student goes to another account", [
      signOut(1),
      signIn(1, 1),
    ]),
  },
  {
    bug: "firstWins",
    one: titles(
      "beaten before a restore: the title that was replaced had been sent",
      [
        type(1, "older"),
        type(0, "sent"),
        backUpServer,
        step(0, "loseAnswer"),
        restoreServer,
        type(0, "lost"),
        clock(0, DAY_BACK),
        sync(1),
        sync(0),
        restoreServer,
      ],
      {},
    ),
  },
  {
    bug: "offeredTaskReplaced",
    one: define(
      "a task with a new text waits, and the event deleted here comes back with it",
      script([EVENT, TASK], 0, typedOnBoth("beta"), { page: 2 }),
    ),
  },
  {
    bug: "colorNotMerged",
    one: otherAccount(
      "only the second copy has a color, and the student removes the data",
      addedTwice(add(1, 0, WITH_COLOR)),
      {},
    ),
  },
  {
    bug: "lastTold",
    one: define(
      "two copies of a calendar: the student removes the second one before the account has it",
      script([CALENDAR, EVENT], 0, [
        add(0),
        sync(0),
        add(1),
        // An event.
        add(1, 1),
        removeData(1),
      ]),
    ),
  },
  {
    bug: "colorReturns",
    one: define(
      "two copies of a calendar: another phone brought the first color, which was removed",
      script(
        [CALENDAR],
        0,
        [
          add(0, 0, WITH_COLOR),
          signIn(0),
          sync(0),
          remove(0),
          add(0),
          sync(0),
          add(1, 0, WITH_COLOR),
          signIn(1),
          sync(1),
        ],
        { signedIn: false },
      ),
    ),
  },
  {
    bug: "deletesElsewhere",
    one: tasks(
      "text taken by a restore: the task had moved, and its first event is deleted",
      [...textTaken, remove(1, event, HERE), sync(1), sync(0)],
      {},
    ),
  },
]

export const SEED_CASES: readonly Case[] = [
  ...ACCEPTED,
  ...SEED_SPOTS.map(({ one }) => one),
]
