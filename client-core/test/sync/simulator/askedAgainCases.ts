import {
  add,
  backUpServer,
  bringBack,
  bringBackText,
  type Case,
  clone,
  define,
  demand,
  EVENT,
  note,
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
/** The line of this text waits for the account, and only that one says it. */
const waitsWith =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const lines = (devices[d]?.offers ?? []).filter(({ fields, tasks }) =>
      JSON.stringify([fields, tasks]).includes(text),
    )
    demand(
      lines.length === 1 && lines.every(({ restored }) => restored),
      `one line with ${text} that waits on device ${d}`,
      devices[d]?.offers,
    )
  }
/** Only in a line that the student closed. */
const keepsClosed =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const lines = (devices[d]?.offers ?? []).filter((offer) =>
      JSON.stringify(offer).includes(text),
    )
    demand(
      lines.length === 1 &&
        lines.every(({ closed, restored }) => closed && !restored),
      `one closed line with ${text} on device ${d}`,
      devices[d]?.offers,
    )
  }
/**
 * The title of the first event left the devices twice, with a new event in between: one
 * line for each, of the same text.
 */
const lostTwice: readonly Action[] = [
  add(0),
  sync(0),
  signIn(1),
  sync(1),
  signIn(2),
  sync(2),
  type(0, "typed"),
  sync(0),
  remove(1),
  sync(1),
  sync(0),
  sync(2),
  bringBack(1),
  sync(1),
  sync(2),
  type(2, "between"),
  sync(2),
  type(2, "typed"),
  sync(2),
  remove(1),
  sync(1),
  sync(0),
]
const closeSecond: Action = { a: "closeOffer", d: 0, n: 1 }
/** Device 1 deletes the task, and had not heard of the last text of device 0. */
const deletedWith = (value: string) => [
  typeTask(0, value),
  sync(0),
  remove(1, 1),
  sync(1),
]

export const ASKED_AGAIN: readonly Case[] = [
  // One press, and no line was ever closed by the student.
  define(
    "asked again: the event of the task is deleted before the account has it, and the line opens",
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
  // Device 2 had not read "other", so its deletion brings it along. The line of device 0
  // moves for it, and the title that it was giving back loses against "other".
  define(
    "asked again: another title takes the line, and the one asked for has an open line",
    script(
      [EVENT, TASK],
      1,
      [
        type(0, "asked for"),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        typeTask(0, "typed"),
        sync(0),
        remove(1, 1),
        sync(1),
        sync(0),
        remove(0),
        type(1, "other"),
        sync(1),
        remove(2),
        sync(2),
        bringBack(0),
        bringBackText(2, "other"),
        sync(2),
        sync(0),
      ],
      { devices: 3 },
    ),
    { check: offersOpen(0, "asked for") },
  ),
  // Device 0 has a line of "asked" from before the restore, and the same title again in
  // the event that the restore gave back. It asks for both, and "other" comes with the
  // deletion of that event: both lines become one, and both texts are on the screen.
  define(
    "asked again: two lines that wait become one, and it waits too",
    script(
      [EVENT, TASK],
      0,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        backUpServer,
        type(1, "before"),
        type(0, "asked"),
        sync(1),
        remove(2),
        sync(2),
        sync(0),
        bringBackText(0, "before"),
        remove(0),
        restoreServer,
        sync(0),
        typeTask(0, "typed"),
        remove(1, 1),
        sync(1),
        sync(0),
        type(0, "asked"),
        remove(0),
        type(1, "other"),
        sync(1),
        bringBackText(0, "asked"),
        bringBack(0),
        step(0),
        signOut(0),
      ],
      { devices: 3, page: 1 },
    ),
    { check: waitsWith(0, "asked") },
  ),
  // The limit of `design.md`: the student closed a line of this text, and brings it back
  // from another one.
  define(
    "asked again: a line with the same text was closed, and keeps it without a notice",
    script(
      [EVENT],
      0,
      [signIn(0), ...lostTwice, closeSecond, bringBack(0), sync(0)],
      { devices: 3, signedIn: false },
    ),
    { check: keepsClosed(0, "typed") },
  ),
  define(
    "asked again: a line with the same text was closed, and keeps it at the next join",
    script(
      [EVENT],
      0,
      [
        backUpServer,
        signIn(0),
        ...lostTwice,
        closeSecond,
        bringBack(0),
        restoreServer,
        signIn(2),
        sync(2),
        bringBack(2),
        sync(2),
        remove(2),
        sync(2),
        signIn(0),
        sync(0),
      ],
      { devices: 3, signedIn: false },
    ),
    { check: keepsClosed(0, "typed") },
  ),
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
