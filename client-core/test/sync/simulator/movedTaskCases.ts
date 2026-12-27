import {
  add,
  all,
  backUpServer,
  bringBack,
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
  wait,
} from "./cases"
import type { Action } from "./script"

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
) =>
  define(
    `moved task: ${name}`,
    script([EVENT, TASK], 0, [
      add(0, event),
      add(0, event),
      named(HERE, "Here"),
      named(THERE, "There"),
      add(0, task, HERE),
      write(0, "old"),
      sync(0),
      sync(1),
      ...actions,
    ]),
    { check },
  )

const bothOffer = (text: string) =>
  all(
    offers(0, "personalEvent", 1, "There", text),
    offers(1, "personalEvent", 1, "There", text),
    holds("task"),
  )
const nobodyOffers = all(offersNothing(0, 1), holds("task"))

/**
 * Device 1 offers the task alone with "older", from THERE. A restore brings the task
 * back, and it goes to HERE. Then THERE and the task are deleted, with a newer text,
 * and device 1 hears of all that at once.
 */
const offeredThenMoved = (
  bug: string,
  name: string,
  actions: readonly Action[],
) => ({
  bug,
  one: define(
    `moved task: ${name}`,
    script(
      [EVENT, TASK],
      0,
      [
        add(0, event),
        add(0, event),
        add(0, task, THERE),
        sync(0),
        sync(2),
        backUpServer,
        write(0, "older"),
        sync(0),
        remove(2, task),
        sync(2),
        ...actions,
      ],
      { devices: 3 },
    ),
  ),
})

/** The rules of the judge find the bug: these have no check of their own. */
export const MOVED_LINE_SPOTS = [
  offeredThenMoved(
    "oldTaskLines",
    "its line has a newer text, and the event that it left is deleted",
    [
      removeEvent(0, THERE),
      sync(0),
      sync(1),
      restoreServer,
      sync(0),
      sync(2),
      moveTo(0, HERE),
      write(0, "newer"),
      remove(2, task),
      named(THERE, "There"),
      sync(0),
      removeEvent(2, THERE),
      sync(2),
    ],
  ),
  offeredThenMoved(
    "oldLineDate",
    "the event that it left takes its line, and a newer text has 30 days",
    [
      sync(1),
      wait(29 * 24),
      restoreServer,
      moveTo(0, HERE),
      sync(0),
      removeEvent(2, THERE),
      sync(2),
      write(0, "newer"),
      sync(0),
      remove(2, task),
      sync(2),
    ],
  ),
]

const setFull = (isFull: boolean): Action => ({ a: "fillAccounts", isFull })

export const MOVED_TASKS: readonly Case[] = [
  ...MOVED_LINE_SPOTS.map(({ one }) => one),
  define(
    "moved task: its line closes after two days, with the title that is on the screen",
    script(
      [EVENT, TASK],
      0,
      [
        add(0, event),
        add(0, event),
        add(0, task, HERE),
        sync(0),
        sync(2),
        named(THERE, "There"),
        sync(0),
        moveThere(0),
        removeEvent(2, THERE),
        sync(2),
        sync(1),
        bringBack(1),
        sync(0),
        setFull(true),
        sync(1),
        wait(48),
        setFull(false),
        sync(2),
        bringBack(2),
        { ...type(2, "Later"), n: THERE },
        write(2, "Task, later"),
      ],
      { devices: 3 },
    ),
    { check: all(offersNothing(0, 2), lines(1, "There")) },
  ),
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
]
