import {
  add,
  all,
  bringBack,
  type Case,
  color,
  define,
  demand,
  edit,
  EVENT,
  hasTitle,
  lines,
  note,
  offers,
  remove,
  script,
  signIn,
  signOut,
  step,
  sync,
  TASK,
  title,
  type,
  wait,
} from "./cases"
import { erase, typeTask } from "./lineCases"
import { bothBringBack, hasNoLine, opensAfter } from "./lineEndCases"
import type { Action } from "./script"
import type { End } from "./world"

// A line remembers that its text was brought back, and is in no list until the
// account answers. Device 1 gave the account "v1" first in most of these.

/** The text is on no screen of this device and in no line. The student did it. */
const hasNoTextOf =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const { offers: found = [], records = [] } = devices[d] ?? {}
    demand(
      !JSON.stringify([found, records]).includes(text),
      `device ${d} to have no ${text}`,
      { found, records },
    )
  }
/** A text on the screen, and its line in no list. */
const waitsHidden =
  (d: number, text: string) =>
  ({ devices }: End): void => {
    const { offers: found = [], records = [] } = devices[d] ?? {}
    demand(
      found.length === 1 && found[0]?.closed === true && found[0].restored,
      `one line on device ${d}, marked as restored`,
      found,
    )
    demand(
      JSON.stringify(records).includes(text),
      `${text} on the screen of device ${d}`,
      records,
    )
  }

const twoTasks = (page: number, ...last: readonly Action[]) =>
  script(
    [EVENT, TASK],
    0,
    [
      add(0),
      add(0, 1),
      add(0, 1),
      sync(0),
      sync(1),
      typeTask(0, "v1"),
      sync(0),
      remove(1),
      sync(1),
      typeTask(0, "typed"),
      sync(0),
      bringBack(1),
      sync(1),
      bringBack(0),
      ...last,
    ],
    { page },
  )
const PARTS: readonly Case[] = [
  define(
    "restored line: one text of three loses, and the account takes the others",
    twoTasks(1, sync(0)),
    { check: offers(0, "task", 0, "typed") },
  ),
  define(
    "restored line: one text of three loses, and the others wait for another page",
    twoTasks(1, step(0), step(0), step(0), step(0), signOut(0)),
    {
      check: all(offers(0, "task", 0, "typed"), ({ devices }) => {
        const found = devices[0]?.offers.filter((one) => one.restored) ?? []
        // Nothing waits any more in a longer page.
        demand(
          found.length <= 1 && !JSON.stringify(found).includes("typed"),
          "the rest of the line, without the text that lost",
          found,
        )
      }),
    },
  ),
]

/** Device 0 asks for "typed", and has not sent it yet. */
const asksFor = (...last: readonly Action[]) =>
  script([EVENT], 1, [
    type(0, "v1"),
    sync(0),
    remove(1),
    sync(1),
    type(0, "typed"),
    sync(0),
    bringBack(1),
    sync(1),
    bringBack(0),
    ...last,
  ])
const CHANGED: readonly Case[] = [
  define(
    "restored line: the student deletes the item before the answer",
    asksFor(remove(0), sync(0)),
    // The deletion takes "v1" along, which device 0 never showed.
    { check: all(hasNoTextOf(0, "typed"), lines(0, "v1")) },
  ),
  define(
    "restored line: the student rewrites the text before the answer",
    asksFor(type(0, "written again"), sync(0)),
    {
      check: all(
        hasNoLine(0),
        hasNoTextOf(0, "typed"),
        hasTitle("personalEvent", "written again"),
      ),
    },
  ),
  define(
    "restored line: the student rewrites the note only, and the title loses",
    script([EVENT], 1, [
      type(0, "v1"),
      sync(0),
      remove(1),
      sync(1),
      type(0, "typed"),
      type(0, "note 1", note),
      sync(0),
      bringBack(1),
      sync(1),
      bringBack(0),
      type(0, "note 2", note),
      sync(0),
    ]),
    { check: all(lines(0, "typed"), hasTitle("personalEvent", "v1")) },
  ),
  define(
    "restored line: the student adds a note, and removes the data of this device",
    script(
      [EVENT],
      0,
      [
        add(0),
        sync(0),
        sync(1),
        type(0, "typed"),
        sync(0),
        remove(1),
        sync(1),
        sync(0),
        bringBack(0),
        type(0, "a note", note),
        erase(0),
      ],
      { page: 10 },
    ),
    { check: hasNoLine(0) },
  ),
  define(
    // Seed 81 of the lines. The deletion goes with the text, and wins.
    "restored line: the student had just deleted the item that the text goes to",
    script(
      [TASK],
      0,
      [
        add(0),
        sync(0),
        sync(1),
        type(0, "v1"),
        sync(0),
        remove(1),
        sync(1),
        bringBack(1),
        sync(1),
        type(0, "typed"),
        sync(0),
        remove(0),
        { a: "restoreOffer", d: 0, n: 0, closed: true },
        sync(0),
      ],
      { page: 1 },
    ),
    { check: offers(0, "task", 0, "typed") },
  ),
]

const REFUSED: readonly Case[] = [
  define(
    "restored line: refused, sent again with a change, and it loses",
    script([EVENT], 1, [
      type(0, "v1"),
      sync(0),
      remove(1),
      sync(1),
      type(0, "typed"),
      sync(0),
      bringBack(0),
      { a: "fillAccounts", isFull: true },
      sync(0),
      { a: "fillAccounts", isFull: false },
      bringBack(1),
      sync(1),
      edit(0, color),
      sync(0),
    ]),
    { check: all(lines(0, "typed"), hasTitle("personalEvent", "v1")) },
  ),
]

const LATER: readonly Case[] = [
  define(
    "restored line: brought back on day 29, and sent on day 31, when it loses",
    bothBringBack(wait(29 * 24), bringBack(0), ...opensAfter(0, 2), sync(0)),
    { check: lines(0, "typed") },
  ),
  define(
    "restored line: signed out with the data kept, it is in no list",
    asksFor(signOut(0)),
    { check: waitsHidden(0, "typed") },
  ),
  define(
    "restored line: the student signs in again, and the text loses then",
    asksFor(signOut(0), signIn(0), sync(0)),
    { check: lines(0, "typed") },
  ),
]

/** Seed 2146 of the lines. The task joins the line of an event. */
const JOINED: readonly Case[] = [
  define("restored line: its event is deleted with another text of the task", {
    ...script(
      [EVENT, TASK],
      1,
      [
        add(0),
        add(0, 1),
        sync(0),
        sync(1),
        sync(2),
        edit(0, title, 1),
        sync(0),
        { a: "delete", d: 2, kind: 1, n: 0 },
        sync(2),
        edit(1, title, 1, 2),
        sync(1),
        bringBack(1),
        sync(1),
        { a: "delete", d: 0, kind: 0, n: 0 },
        sync(0),
        sync(2),
        bringBack(2),
      ],
      { page: 1000 },
    ),
    devices: 3,
  }),
]

export const RESTORED_LINE_CASES: readonly Case[] = [
  ...PARTS,
  ...CHANGED,
  ...REFUSED,
  ...LATER,
  ...JOINED,
]
