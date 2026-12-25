import {
  add,
  bringBack,
  type Case,
  define,
  EVENT,
  note,
  offers,
  remove,
  script,
  signIn,
  signOut,
  step,
  sync,
  type,
} from "./cases"
import type { Action } from "./script"

// The account answers a change with one page, and what it did with it comes with a
// later one. Between the two, this device shows a text that the account may not
// have: another device brought the item back first, and its text stays (D02).

const PAGES = { page: 1 }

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

export const BETWEEN_PAGES: readonly Case[] = [
  define(
    "between two pages: a sign-out that removes says what is not in the account",
    script(
      [EVENT],
      0,
      [...isBetweenPages(), { a: "signOut", d: 0, mode: "remove" }],
      PAGES,
    ),
  ),
  define(
    "between two pages: a sign-out that keeps the data, and the student is back",
    script(
      [EVENT],
      0,
      [...isBetweenPages(), signOut(0), signIn(0), sync(0)],
      PAGES,
    ),
    { check: offers(0, "personalEvent", 0, "v2") },
  ),
  define(
    // The screen never showed the text of device 1, so the deletion offers it back.
    "between two pages: a deletion says that it did not see a newer text",
    script(
      [EVENT],
      0,
      [
        ...isBetweenPages({
          a: "edit",
          d: 1,
          kind: 0,
          n: 1,
          field: 0,
          value: "typed on device 1",
        }),
        remove(0, 0, 1),
        sync(0),
        sync(1),
      ],
      PAGES,
    ),
  ),
]
