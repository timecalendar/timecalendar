import {
  add,
  all,
  bringBack,
  canRead,
  type Case,
  define,
  demand,
  EVENT,
  hasTitle,
  holds,
  remove,
  script,
  signIn,
  signOut,
  sync,
  TASK,
  type,
} from "./cases"
import { closeLine, typeTask } from "./lineCases"
import { endsAccount } from "./lineEndCases"
import type { Action } from "./script"
import type { End } from "./world"

// Scripts of the review r12: a line that the student had closed, and brings back.

const bringBackClosed = (d: number): Action => ({
  a: "restoreOffer",
  d,
  n: 0,
  closed: true,
})
const leave = (d: number): Action => ({ a: "signOut", d, mode: "remove" })

/** Device 0 closed the line of "v2", then the one of its event. */
const closedBoth: readonly Action[] = [
  add(0),
  add(0, 1),
  sync(0),
  sync(1),
  typeTask(0, "v2"),
  sync(0),
  remove(1, 1),
  sync(1),
  sync(0),
  closeLine(0),
  type(1, "newer"),
  sync(1),
  remove(0),
  sync(0),
  sync(1),
  closeLine(0),
]

/** Not even a closed one. Both items are on the screen again. */
const hasBothAndNoLine = ({ devices }: End): void => {
  const { offers = [], records = [] } = devices[0] ?? {}
  demand(offers.length === 0, "no line on device 0, open or closed", offers)
  demand(records.length === 2, "the event and its task on device 0", records)
}

/** Device 0 types "v2" in a task that device 2 deletes without having seen "v1". */
const withThird = (...received: readonly Action[]) =>
  script(
    [EVENT, TASK],
    0,
    [
      add(0),
      add(0, 1),
      sync(0),
      sync(1),
      sync(2),
      typeTask(1, "v1"),
      sync(1),
      ...received,
      remove(2, 1),
      sync(2),
      sync(1),
      typeTask(0, "v2"),
      sync(0),
      closeLine(0),
      type(2, "newer"),
      sync(2),
      sync(0),
      remove(0),
      sync(0),
      closeLine(0),
      sync(1),
      bringBack(1),
      bringBack(1),
      sync(1),
      bringBackClosed(0),
      sync(0),
    ],
    { devices: 3, page: 10 },
  )

const TASKS: readonly Case[] = [
  define(
    "closed line: a task joins the closed line of its event, and the text loses",
    script(
      [EVENT, TASK],
      0,
      [
        ...closedBoth,
        bringBack(1),
        typeTask(1, "v3"),
        sync(1),
        bringBackClosed(0),
        sync(0),
      ],
      { page: 10 },
    ),
    { check: canRead(0, "v2") },
  ),
  define(
    "closed line: a task joins the closed line of its event, and nobody else did",
    script([EVENT, TASK], 0, [...closedBoth, bringBackClosed(0), sync(0)]),
    { check: hasBothAndNoLine },
  ),
  define(
    "closed line: a task joins the closed line of its event, without an account",
    script([EVENT, TASK], 0, [
      ...closedBoth,
      ...endsAccount(0),
      bringBackClosed(0),
    ]),
    { check: hasBothAndNoLine },
  ),
  define(
    "closed line: a third device had another text, and the account never had this one",
    withThird(sync(0)),
    { check: canRead(0, "v2") },
  ),
  define(
    "closed line: a third device had another text, that this one never received",
    withThird(),
    { check: holds("task", { text: "v1" }, { text: "v2" }) },
  ),
]

/** Device 0 has "v2" in a closed line, and device 1 brings "v1" back. */
const LOSES = define(
  "closed line: the student brings it back, and the text loses",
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
      sync(0),
      closeLine(0),
      bringBack(1),
      sync(1),
      bringBackClosed(0),
      sync(0),
    ],
    { page: 10 },
  ),
  { check: canRead(0, "v2") },
)

/** Device 0 types "v2" in an event that device 2 deletes without having seen "v1". */
const bothBack = (...received: readonly Action[]) =>
  script(
    [EVENT],
    0,
    [
      add(0),
      sync(0),
      sync(1),
      sync(2),
      type(1, "v1"),
      sync(1),
      ...received,
      remove(2),
      sync(2),
      sync(1),
      type(0, "v2"),
      sync(0),
      bringBack(0),
      sync(0),
      sync(1),
      sync(2),
      bringBackClosed(1),
      { a: "edit", d: 1, kind: 0, n: 1, field: 0, value: "v3" },
      sync(1),
      bringBackClosed(2),
      sync(2),
    ],
    { devices: 3, page: 10 },
  )
const BESIDE: readonly Case[] = [
  define(
    "closed line: two devices bring a text back beside another, and one edits it",
    bothBack(sync(0)),
    { check: all(canRead(2, "v1"), hasTitle("personalEvent", "v2")) },
  ),
  // The one that comes back first is the text of device 0, that nobody has beside it.
  define(
    "closed line: only the text typed here comes back, and another device edits it",
    bothBack(),
    { check: all(holds("personalEvent", { title: "v3" }), canRead(0, "v1")) },
  ),
]

/** Device 0 loses "same text", leaves the account, and types it in the next one. */
const inNextAccount = (left: Action): Case["script"] =>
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
      type(0, "same text"),
      sync(0),
      bringBack(1),
      sync(1),
      bringBack(0),
      sync(0),
      left,
      leave(2),
      signIn(0, 1),
      signIn(2, 1),
      add(0),
      type(0, "same text"),
      sync(0),
      sync(2),
      type(2, "v3"),
      sync(2),
      sync(0),
    ],
    { devices: 3, accounts: 2, page: 10 },
  )
const NEXT_ACCOUNT: readonly Case[] = [
  define(
    "closed line: the account goes with its items, and the next one has the text",
    inNextAccount(leave(0)),
  ),
  define(
    "closed line: the items stay on the device, and the next account has the text",
    inNextAccount(signOut(0)),
  ),
]

export const CLOSED_LINE_CASES: readonly Case[] = [
  ...TASKS,
  LOSES,
  ...BESIDE,
  ...NEXT_ACCOUNT,
]
