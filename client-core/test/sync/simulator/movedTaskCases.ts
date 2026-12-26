import {
  add,
  all,
  backUpServer,
  bringBack,
  canRead,
  type Case,
  define,
  EVENT,
  holds,
  lines,
  offers,
  offersNothing,
  remove,
  restoreServer,
  script,
  step,
  sync,
  TASK,
  title,
  type,
} from "./cases"
import type { Action, Script } from "./script"

// A task goes to another event on device 0, and device 1 deletes that event. The
// event looked empty there, so the task has to be offered back (D02).

const [event, task] = [0, 1]
/** The events, in the order of their creation. */
const [HERE, THERE] = [0, 1]

const named = (n: number, value: string): Action => ({ ...type(0, value), n })
const write = (d: number, value: string) => type(d, value, title, task)
const moveTo = (d: number, to: number): Action => ({
  a: "changeOwner",
  d,
  n: 0,
  to,
})
const moveThere = (d: number) => moveTo(d, THERE)
const removeEvent = (d: number, n: number) => remove(d, event, n)

const devices = (
  name: string,
  actions: readonly Action[],
  check: Case["check"],
  settings: Partial<Script> = {},
) =>
  define(
    `moved task: ${name}`,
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
    { check },
  )

const bothOffer = (text: string) =>
  all(
    offers(0, "personalEvent", 1, "There", text),
    offers(1, "personalEvent", 1, "There", text),
    holds("task"),
  )
/** An open line has the task alone. A restore brings the task back, and the event goes. */
const deleteAfterRestore = (text: string): readonly Action[] => [
  backUpServer,
  write(0, "typed since"),
  sync(0),
  remove(1, task),
  sync(1),
  sync(0),
  restoreServer,
  sync(0),
  sync(1),
  write(0, text),
  sync(0),
  sync(1),
  moveThere(0),
  sync(0),
  removeEvent(1, THERE),
  sync(1),
  sync(0),
]
/** Device 1 has two lines of the task alone. A restore brings it back, with one of them. */
const deleteOneOfTwo = (text: string): readonly Action[] => [
  sync(2),
  backUpServer,
  write(1, "mine"),
  write(2, "theirs"),
  sync(2),
  remove(0, task),
  sync(0),
  sync(1),
  restoreServer,
  sync(0),
  sync(1),
  write(0, text),
  moveThere(0),
  sync(0),
  removeEvent(1, THERE),
  sync(1),
  sync(0),
]
/**
 * Device 0 brought the task back, and its creation waits. After a restore the task goes
 * with another event. Then device 2 brings another text of it back first.
 */
const waitsWhileMoved: readonly Action[] = [
  add(0, event),
  add(0, event),
  add(0, event),
  named(0, "First"),
  named(1, "Second"),
  named(2, "Third"),
  add(0, task, 2),
  write(0, "old"),
  sync(0),
  sync(1),
  sync(2),
  backUpServer,
  write(2, "other"),
  sync(2),
  remove(1, task),
  sync(1),
  sync(2),
  restoreServer,
  sync(0),
  sync(1),
  type(1, "First, edited"),
  sync(1),
  removeEvent(0, 0),
  sync(0),
  bringBack(0),
  sync(0),
  write(1, "typed"),
  moveTo(1, 0),
  sync(1),
  step(0),
  restoreServer,
  sync(2),
  sync(1),
  write(1, "typed"),
  moveTo(1, 0),
  sync(1),
  removeEvent(2, 1),
  sync(2),
  step(0),
  step(0),
  step(0, "loseRequest"),
  bringBack(2),
  sync(2),
  { a: "wait", hours: 31 * 24 },
  sync(0),
  sync(1),
  sync(2),
  sync(0),
]
const nobodyOffers = all(offersNothing(0, 1), holds("task"))

export const MOVED_TASKS: readonly Case[] = [
  devices(
    "the event that received it is deleted by a device that did not know",
    [moveThere(0), sync(0), removeEvent(1, THERE), sync(1), sync(0)],
    bothOffer("old"),
  ),
  devices(
    "the same, and that device typed in the task",
    [
      moveThere(0),
      sync(0),
      write(1, "important"),
      removeEvent(1, THERE),
      sync(1),
      sync(0),
    ],
    bothOffer("important"),
  ),
  devices(
    "it left a deleted event, and one message says both",
    [
      moveThere(0),
      removeEvent(0, HERE),
      sync(0),
      write(1, "important"),
      removeEvent(1, THERE),
      sync(1),
      sync(0),
    ],
    bothOffer("important"),
  ),
  devices(
    "it left a deleted event, and each step has its message",
    [
      moveThere(0),
      sync(0),
      removeEvent(0, HERE),
      sync(0),
      write(1, "important"),
      removeEvent(1, THERE),
      sync(1),
      sync(0),
    ],
    bothOffer("important"),
  ),
  devices(
    "nobody offers it when the device had seen it there",
    [moveThere(0), sync(0), sync(1), removeEvent(1, THERE), sync(1), sync(0)],
    nobodyOffers,
  ),
  devices(
    "nobody offers it when the device moved it itself, in one message",
    [moveThere(1), removeEvent(1, THERE), sync(1), sync(0)],
    nobodyOffers,
  ),
  devices(
    "nobody offers it when the device moved it itself, in two messages",
    [moveThere(1), sync(1), removeEvent(1, THERE), sync(1), sync(0)],
    nobodyOffers,
  ),
  devices(
    "nobody offers it when the device moved it itself, and heard no answer",
    [
      moveThere(1),
      step(1, "loseAnswer"),
      removeEvent(1, THERE),
      sync(1),
      sync(0),
    ],
    nobodyOffers,
  ),
  devices(
    "nobody offers it when the task itself is deleted",
    [moveThere(0), sync(0), remove(1, task), sync(1), sync(0)],
    nobodyOffers,
  ),
  devices(
    "its own line becomes the one of the event, when both have the same text",
    deleteAfterRestore("typed since"),
    bothOffer("typed since"),
  ),
  devices(
    "and the task comes back once",
    [...deleteAfterRestore("typed since"), bringBack(1), sync(1), sync(0)],
    all(offersNothing(0, 1), holds("task", { text: "typed since" })),
  ),
  devices(
    "its own line stays when its text is another one",
    deleteAfterRestore("other"),
    all(lines(0, "typed since", "There"), lines(1, "typed since", "There")),
  ),
  devices(
    "two texts are offered alone, and the event has the one of the task",
    deleteOneOfTwo("theirs"),
    lines(1, "mine", "There"),
    { devices: 3 },
  ),
  devices(
    "two texts are offered alone, and the event has the one beside it",
    deleteOneOfTwo("mine"),
    lines(1, "theirs", "There"),
    { devices: 3 },
  ),
  define(
    "moved task: a line that waits for the account stays, and has its 30 days",
    script([EVENT, TASK], 0, waitsWhileMoved, { devices: 3 }),
    { accepts: ["restore", "restoredItem"], check: canRead(0, "typed") },
  ),
]
