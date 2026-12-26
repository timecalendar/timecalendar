import {
  add,
  backUpServer,
  bringBack,
  type Case,
  clone,
  define,
  ends,
  EVENT,
  holds,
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
} from "./cases"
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

const ACCEPTED: readonly Case[] = [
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
    "request cut: a task goes to an event that never leaves, and the phone is erased",
    script(
      [EVENT, TASK],
      1,
      [...taskThenItsEvent, step(1, "loseAnswer"), { a: "wipe", d: 1 }],
      { page: 2 },
    ),
    { accepts: ["lostDevice"] },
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

type Spot = { readonly bug: string; readonly one: Case }
export const SEED_SPOTS: readonly Spot[] = [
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
]

export const SEED_CASES: readonly Case[] = [
  ...ACCEPTED,
  ...SEED_SPOTS.map(({ one }) => one),
]
