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
} from "./cases"
import type { Action } from "./script"

// A task goes to another event on device 0, and device 1 deletes that event. The
// event looked empty there, so the task has to be offered back (D02).

const [event, task] = [0, 1]
/** The events, in the order of their creation. */
const [HERE, THERE] = [0, 1]

const named = (n: number, value: string): Action => ({ ...type(0, value), n })
const write = (d: number, value: string) => type(d, value, title, task)
const moveThere = (d: number): Action => ({
  a: "changeOwner",
  d,
  n: 0,
  to: THERE,
})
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
]
