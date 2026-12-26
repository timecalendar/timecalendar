import {
  backUpServer,
  add,
  all,
  bringBack,
  CALENDAR,
  canRead,
  type Case,
  clear,
  define,
  demand,
  ends,
  EVENT,
  holds,
  note,
  offersNothing,
  remove,
  restoreServer,
  script,
  signIn,
  SUBJECT,
  sync,
  TASK,
  type,
} from "./cases"
import type { Action, Script } from "./script"
import type { End } from "./world"

// One script for each rule of a joining (D04) that no other script would miss.

/** Nobody is signed in at the beginning, and every device is empty. */
const apart = (
  kinds: readonly number[],
  actions: readonly Action[],
  more: Partial<Script> = {},
): Script => script(kinds, 0, actions, { signedIn: false, ...more })

const typeIn = (d: number, n: number, value: string): Action => ({
  a: "edit",
  d,
  kind: 0,
  n,
  field: 0,
  value,
})
const VISIBLE = 1
const hide = (d: number): Action => ({
  a: "edit",
  d,
  kind: 0,
  n: 0,
  field: VISIBLE,
})

/** Device 2 was signed out when the event was removed, then brought back. */
const broughtBackBefore = (...typed: readonly Action[]): Script =>
  script(
    [EVENT],
    1,
    [
      { a: "signOut", d: 2, mode: "keep" },
      type(1, "the same"),
      sync(1),
      remove(0),
      sync(0),
      bringBack(0),
      sync(0),
      ...typed,
      signIn(2),
      sync(2),
    ],
    { devices: 3 },
  )

/** The tasks of the account, in the order that the student sees. */
const isInOrder =
  (...texts: readonly string[]) =>
  ({ accounts: [account = []] }: End): void => {
    const positionOf = (fields: End["accounts"][number][number]["fields"]) =>
      typeof fields.position === "string" ? fields.position : ""
    const found = account
      .filter(({ kind }) => kind === "task")
      .toSorted((a, b) =>
        positionOf(a.fields) < positionOf(b.fields) ? -1 : 1,
      )
      .map(({ fields }) => fields.text)
    demand(
      JSON.stringify(found) === JSON.stringify(texts),
      `the tasks ${texts.join(", ")}`,
      found,
    )
  }

export const JOINING_RULE_CASES: readonly Case[] = [
  define(
    "joining: the tasks of this device go after those of the account, in their order",
    apart(
      [TASK],
      [
        // Typed first, so that they would come first.
        add(1),
        add(1),
        typeIn(1, 0, "mine 1"),
        typeIn(1, 1, "mine 2"),
        add(0),
        add(0),
        typeIn(0, 0, "theirs 1"),
        typeIn(0, 1, "theirs 2"),
        signIn(0),
        sync(0),
        signIn(1),
        sync(1),
        sync(0),
      ],
    ),
    { check: isInOrder("theirs 1", "theirs 2", "mine 1", "mine 2") },
  ),
  define(
    "joining: a note that the account has cleared stays cleared",
    apart(
      [SUBJECT],
      [
        add(0),
        type(0, "once", note),
        signIn(0),
        sync(0),
        clear(0, note),
        sync(0),
        add(1),
        type(1, "mine", note),
        signIn(1),
        sync(1),
      ],
    ),
    { check: holds("subject", { note: null }) },
  ),
  define(
    "joining: a calendar hidden on this device only is a value that differs",
    apart(
      [CALENDAR],
      [add(0), signIn(0), sync(0), add(1), hide(1), signIn(1), sync(1)],
    ),
    { check: holds("calendar", { visible: true }) },
  ),
  define(
    "joining: a calendar with one id on both sides, hidden on this device only",
    apart(
      [CALENDAR],
      [
        add(0),
        backUpServer,
        signIn(0),
        sync(0),
        signIn(1),
        // The account is erased, and the other phone starts it again.
        restoreServer,
        signIn(0),
        sync(0),
        hide(1),
        signIn(1),
        sync(1),
      ],
    ),
    {
      accepts: ["joined"],
      check: holds("calendar", { visible: true }),
    },
  ),
  define(
    "joining: a text thrown away before this device came is not offered to it",
    apart(
      [EVENT],
      [
        add(0),
        signIn(0),
        sync(0),
        signIn(2),
        type(0, "not seen"),
        sync(0),
        remove(2),
        sync(2),
        sync(0),
        signIn(1),
        sync(1),
      ],
      { devices: 3 },
    ),
    { check: all(offersNothing(1), holds("personalEvent")) },
  ),
  define(
    "joining: a text is not offered when the event that came back shows it",
    broughtBackBefore(type(2, "the same")),
    { check: all(offersNothing(2), ends("personalEvent", "the same")) },
  ),
  define(
    "joining: another text stays readable beside the event that came back",
    broughtBackBefore(type(2, "the same"), type(2, "a note of its own", note)),
    {
      check: all(
        canRead(2, "a note of its own"),
        ends("personalEvent", "the same"),
      ),
    },
  ),
  define(
    "joining: a deletion that waited for one account never goes to the next one",
    script(
      [EVENT],
      2,
      [
        type(0, "typed"),
        remove(0, 0, 1),
        { a: "signOut", d: 0, mode: "keep" },
        signIn(0, 1),
        sync(0),
      ],
      { accounts: 2 },
    ),
    {
      // The first account keeps "typed" out of its values: it was never sent.
      accepts: ["joined"],
      check: (end) => {
        const accounts = [end.accounts[1] ?? []]
        ends("personalEvent", "typed")({ ...end, accounts })
        const sent = end.requests
          .filter(({ device }) => device === 0)
          .flatMap(({ request }) => request.changes)
          .filter((one) => one.delete)
        demand(sent.length === 0, "no deletion sent", sent)
      },
    },
  ),
  define(
    "joining: somebody else takes the session after the answer, before the account starts",
    apart(
      [EVENT],
      [
        add(0),
        type(0, "own"),
        {
          a: "signIn",
          d: 0,
          account: 0,
          choice: "add",
          under: { a: "session", account: 1, isLate: true },
        },
      ],
      { accounts: 2 },
    ),
    {
      check: ({ accounts, devices }) => {
        demand(
          accounts.every((one) => one.length === 0),
          "two accounts with nothing in them",
          accounts,
        )
        const found = devices[0]?.records.map(({ fields }) => fields.title)
        demand(
          JSON.stringify(found) === '["own"]',
          "the event on its device",
          found,
        )
      },
    },
  ),
]
