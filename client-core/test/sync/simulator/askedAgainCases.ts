import {
  add,
  bringBack,
  type Case,
  clone,
  define,
  demand,
  EVENT,
  remove,
  script,
  step,
  sync,
  TASK,
  type,
} from "./cases"
import { closeLine, typeTask } from "./lineCases"
import type { Action } from "./script"
import type { End } from "./world"

// The student asked for a text again, and a deletion throws it away once more. It
// "is offered again as it was last typed, in an open line" (`design.md`), also when
// the student had closed a line of it before they asked.

const three = (...actions: readonly Action[]) =>
  script([EVENT, TASK], 1, actions, { devices: 3 })
const bringClosedBack = (d: number, n = 0): Action => ({
  a: "restoreOffer",
  d,
  n,
  closed: true,
})
const closeNth = (d: number, n: number): Action => ({ ...closeLine(d), n })
const typeIn = (d: number, n: number, value: string, kind = 1): Action => ({
  ...type(d, value),
  kind,
  n,
})
/** The real server cuts a page by its bytes: the next item is on another one. */
const LONG = "typed ".repeat(60).trim()
/** In a line that the student finds in the list. */
const offersOpen =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const open = (devices[d]?.offers ?? []).filter(({ closed }) => !closed)
    demand(
      JSON.stringify(open).includes(text),
      `an open line with ${text} on device ${d}`,
      devices[d]?.offers,
    )
  }
/** Device 1 deletes the task, and had not heard of the last text of device 0. */
const deletedWith = (value: string) => [
  typeTask(0, value),
  sync(0),
  remove(1, 1),
  sync(1),
]

export const ASKED_AGAIN: readonly Case[] = [
  define(
    "asked again: a text comes back, its event is deleted, and it is in an open line",
    script([EVENT, TASK], 0, [
      add(0),
      add(0, 1),
      sync(0),
      sync(1),
      ...deletedWith("typed"),
      sync(0),
      bringBack(0),
      sync(0),
      remove(1),
      bringBack(1),
      sync(1),
    ]),
    { check: offersOpen(1, "typed") },
  ),
  // The deletion of the task that came back waits. Until it left, the text is
  // only offered: made again under this id, it would leave with the deletion.
  define(
    "asked again: the student deletes the task that came back, and it stays deleted",
    script(
      [EVENT, TASK],
      1,
      [
        add(0, 1),
        sync(0),
        sync(1),
        ...deletedWith(LONG),
        sync(0),
        sync(2),
        bringBack(0),
        sync(0),
        remove(1),
        sync(1),
        closeLine(2),
        sync(2),
        bringBack(2),
        bringClosedBack(2, 2),
        remove(2, 1),
      ],
      { devices: 3, page: 1 },
    ),
    { check: offersOpen(2, LONG) },
  ),
  // Device 0 gave the task back with "later", so "asked for" of device 2 loses. Its
  // line was open, and only waited while the text was on the screen.
  define(
    "asked again: a task has another text by then, and the one asked for has an open line",
    three(
      add(0, 1),
      sync(0),
      sync(1),
      ...deletedWith("asked for"),
      typeTask(0, "later"),
      sync(0),
      remove(0),
      closeLine(1),
      bringClosedBack(1),
      remove(1, 1, 1),
      step(1),
      bringBack(0),
      sync(0),
      typeIn(2, 0, "note", 0),
      sync(2),
      bringBack(2, 2),
      sync(2),
      bringBack(0),
      bringClosedBack(2),
    ),
    { check: offersOpen(2, "asked for") },
  ),
  // Device 1 wrote "later" in the task that is back, so the deletion of device 0
  // offers both. The student closes the line of the first text, and asks for it in
  // the line of the event.
  define(
    "asked again: the line of an earlier text was closed, and opens again",
    script([EVENT, TASK], 1, [
      add(0, 1),
      sync(0),
      remove(1),
      sync(1),
      typeIn(0, 0, "new title", 0),
      sync(0),
      bringBack(1),
      sync(1),
      sync(0),
      typeIn(1, 2, "later"),
      sync(1),
      remove(0, 1),
      bringClosedBack(0),
      step(0),
      closeLine(0),
      bringClosedBack(0),
    ]),
    { check: offersOpen(0, "task text 4") },
  ),
  // The student closes the line of the task, and asks for the same text in the line
  // of its event.
  define(
    "asked again: the line of the task was closed, and opens again",
    three(
      add(0, 1),
      sync(0),
      remove(1),
      sync(1),
      typeIn(0, 0, "new title", 0),
      sync(0),
      sync(2),
      closeLine(0),
      bringClosedBack(0, 1),
      sync(0),
      step(1),
      bringBack(2),
      remove(2, 1),
      sync(2),
      sync(1),
      closeNth(1, 2),
      bringClosedBack(1),
    ),
    { check: offersOpen(1, "task text 4") },
  ),
  // The judge knows for a copy of a phone too what the student asked for there.
  define(
    "asked again: a copy of the phone says at the sign-out what it still offers",
    script([EVENT], 0, [
      add(0),
      sync(0),
      sync(1),
      type(0, "typed"),
      sync(0),
      remove(1),
      sync(1),
      bringBack(1),
      clone(1),
      { a: "signOut", d: 2, mode: "remove" },
    ]),
  ),
]
