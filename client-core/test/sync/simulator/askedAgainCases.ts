import {
  add,
  bringBack,
  type Case,
  clone,
  define,
  demand,
  EVENT,
  note,
  remove,
  script,
  step,
  sync,
  TASK,
  type,
  wait,
} from "./cases"
import { closeLine, typeTask } from "./lineCases"
import { hasNoLine } from "./lineEndCases"
import type { Action } from "./script"
import type { End } from "./world"

// The student asked for a text again, and a deletion throws it away once more.

const bringClosedBack = (d: number, n = 0): Action => ({
  a: "restoreOffer",
  d,
  n,
  closed: true,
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
  // Only the task comes back: device 0 brought the event back with another title. "A closed
  // line does not wait" (`design.md`), so nothing holds the text after these 30 days.
  define(
    "asked again: a part of a closed line comes back on its last day, and loses after it",
    script(
      [EVENT, TASK],
      1,
      [
        add(0, 1),
        typeTask(0, "asked"),
        sync(0),
        remove(1),
        sync(1),
        type(0, "other"),
        sync(0),
        bringBack(0),
        closeLine(1),
        step(0),
        sync(1),
        typeTask(0, "later"),
        wait(30 * 24 - 1),
        bringClosedBack(1),
        sync(0),
        wait(2),
        sync(1),
      ],
      { page: 1 },
    ),
    { check: hasNoLine(1) },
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
  define(
    "asked again: the student deletes the text that came back beside, and the other one is rewritten",
    script([EVENT], 1, [
      type(0, "asked"),
      sync(0),
      remove(1),
      sync(1),
      type(0, "a note", note),
      bringBack(1),
      sync(1),
      sync(0),
      bringBack(0),
      remove(0, 0, 1),
      type(1, "other"),
      sync(1),
      sync(0),
    ]),
    { check: hasNoLine(0) },
  ),
]
