import {
  add,
  backUpServer,
  bringBack,
  type Case,
  define,
  EVENT,
  lines,
  note,
  offers,
  remove,
  restoreServer,
  script,
  signIn,
  signOut,
  step,
  sync,
  TASK,
  type,
} from "./cases"
import { typeTask } from "./lineCases"
import { hasNoLine } from "./lineEndCases"
import type { Action, Script } from "./script"

// The account answers a change with one page, and what it did with it comes with a
// later one. Between the two, this device shows a text that the account may not
// have: another device brought the item back first, and its text stays (D02).

const PAGES = { page: 1 }
/**
 * The real server never makes this gap when the text of another device stays: it
 * answers the change with the page that has its record. `design.md` would allow a
 * server that does. See `isSpread`.
 */
const SPREAD = { ...PAGES, isSpread: true }

/** Device 0 has an answer about the event, and its page has not come. */
const isBetweenPages = (...typed: readonly Action[]): readonly Action[] => [
  add(0),
  add(0, 0, 1),
  sync(0),
  sync(1),
  type(0, "v1"),
  sync(0),
  remove(1),
  sync(1),
  type(0, "v2"),
  type(0, "a note", note),
  sync(0),
  bringBack(1),
  ...typed,
  sync(1),
  // Another change, for the first page.
  type(0, "the other event"),
  bringBack(0),
  step(0),
  step(0),
]

const TYPED_ON_1 = {
  a: "edit",
  d: 1,
  kind: 0,
  n: 1,
  field: 0,
  value: "typed on device 1",
} as const
/** Device 1 brought it back first, and deletes it without having seen "v2". */
const isDeletedThere = (
  pages: Partial<Script>,
  ...between: readonly Action[]
) =>
  script(
    [EVENT],
    0,
    [
      ...isBetweenPages(TYPED_ON_1),
      ...between,
      remove(1, 0, 1),
      sync(1),
      ...(between.some(({ a }) => a === "signOut") ? [signIn(0)] : []),
      sync(0),
    ],
    pages,
  )

/** The account takes "v2" and refuses the note, which is too long. */
const isHalfRefused = (...later: readonly Action[]) =>
  script(
    [EVENT],
    0,
    [
      add(0),
      sync(0),
      sync(1),
      type(0, "v1"),
      sync(0),
      remove(1),
      sync(1),
      type(0, "v2"),
      type(0, "n".repeat(10_001), note),
      sync(0),
      bringBack(0),
      sync(0),
      ...later,
      sync(1),
      remove(1),
      sync(1),
      sync(0),
    ],
    { page: 10 },
  )

export const BETWEEN_PAGES: readonly Case[] = [
  define(
    "left out: a refused note, and the item is deleted: one line",
    isHalfRefused(),
    { check: lines(0, "v2") },
  ),
  define(
    "left out: a refused note, and the student replaced the title",
    isHalfRefused(type(0, "v3"), sync(0)),
    { check: lines(0, "v3") },
  ),
  define(
    "left out: the server is restored between two pages: one line",
    script(
      [EVENT],
      0,
      [
        // The backup is from before the text comes back.
        ...isBetweenPages(TYPED_ON_1).flatMap((action) =>
          action.a === "edit" && action.value === "the other event"
            ? [backUpServer, action]
            : [action],
        ),
        restoreServer,
        remove(1, 0, 1),
        sync(1),
        sync(0),
      ],
      SPREAD,
    ),
    { check: lines(0, "v2") },
  ),
  define(
    // Another device rewrites the task that came back beside the other one.
    "left out: a task gets a line of its own, and follows its event",
    script(
      [EVENT, TASK],
      0,
      [
        add(0),
        add(0, 1),
        add(0, 0, 1),
        sync(0),
        sync(1),
        typeTask(0, "t1"),
        sync(0),
        remove(1),
        sync(1),
        typeTask(0, "t2"),
        sync(0),
        bringBack(1),
        sync(1),
        sync(0),
        type(1, "the other event"),
        sync(1),
        { a: "restoreOffer", d: 0, n: 0, closed: true },
        step(0),
        signOut(0),
        sync(1),
        { ...typeTask(1, "t2, rewritten"), n: 1 },
        remove(1, 1),
        sync(1),
        signIn(0),
        sync(0),
      ],
      PAGES,
    ),
  ),
  define(
    "between two pages: another device deletes the item, and never saw this text",
    isDeletedThere(SPREAD),
    {
      // In pages of one, the account has not answered about "v2" yet.
      onServer: isDeletedThere({ page: 2 }),
      check: lines(0, "typed on device 1", "v2"),
    },
  ),
  define(
    "between two pages: another device reads the item, and deletes it",
    isDeletedThere(SPREAD, sync(1)),
    { check: lines(0, "v2") },
  ),
  define(
    "between two pages: the student is away while another device deletes the item",
    isDeletedThere(SPREAD, signOut(0), sync(1)),
    { check: lines(0, "v2") },
  ),
  define(
    // The text is offered under the id that it had on the screen.
    "between two pages: no answer yet, and the item is deleted while the student is away",
    isDeletedThere(PAGES, signOut(0), sync(1)),
    { check: lines(0, "v2") },
  ),
  define(
    // The account took "v2". Device 1 read it, and deleted it.
    "between two pages: another device saw this text, and deletes it",
    script(
      [EVENT],
      0,
      [
        add(0),
        add(0, 0, 1),
        sync(0),
        sync(1),
        type(0, "v1"),
        sync(0),
        remove(1),
        sync(1),
        type(0, "v2"),
        sync(0),
        { ...TYPED_ON_1, n: 0 },
        sync(1),
        bringBack(0),
        step(0),
        sync(1),
        remove(1, 0, 1),
        sync(1),
        sync(0),
      ],
      PAGES,
    ),
    { check: hasNoLine(0) },
  ),
  define(
    "between two pages: a sign-out that removes says what is not in the account",
    script(
      [EVENT],
      0,
      [...isBetweenPages(), { a: "signOut", d: 0, mode: "remove" }],
      SPREAD,
    ),
  ),
  define(
    "between two pages: a sign-out that keeps the data, and the student is back",
    script(
      [EVENT],
      0,
      [...isBetweenPages(), signOut(0), signIn(0), sync(0)],
      SPREAD,
    ),
    { check: offers(0, "personalEvent", 0, "v2") },
  ),
  define(
    // The screen never showed the text of device 1, so the deletion offers it back.
    "between two pages: a deletion says that it did not see a newer text",
    script(
      [EVENT],
      0,
      [...isBetweenPages(TYPED_ON_1), remove(0, 0, 1), sync(0), sync(1)],
      SPREAD,
    ),
  ),
]
