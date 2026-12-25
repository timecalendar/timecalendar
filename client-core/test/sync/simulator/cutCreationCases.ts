import {
  add,
  all,
  type Case,
  clock,
  clone,
  color,
  define,
  edit,
  EVENT,
  offers,
  offersNothing,
  remove,
  removeDuring,
  script,
  signOut,
  step,
  sync,
  type,
} from "./cases"
import type { Exception } from "./judge"
import type { Action } from "./script"

// A new item was edited before the account had it, and its message is full after
// the creation. The account then has the new value by the creation, and takes the
// edit itself in a later request (D02).

/** On the event of device 0: the one of device 1 makes its page full. */
const typeNewer: Action = { ...type(1, "newer"), n: 1 }
const removeData = (d: number): Action => ({ a: "signOut", d, mode: "remove" })
const pages = (page: number) => ({ page })
/** Every message ends between a creation and its edit, whatever the page. */
export const cut = { isCut: true }

/** Device 1 may read the text of the creation. The edit itself still waits. */
export const creationWent = [add(0), type(0, "older"), step(0)] as const
const newer = type(1, "newer")
/** The request of `d` takes this long, and `newer` is typed meanwhile. */
const slow = (minutes: number): Action => ({
  a: "slow",
  d: 0,
  e: 1,
  minutes,
  kind: 0,
  n: 0,
  field: 0,
  fate: "ok",
})

// The advisor's table for D02, 2 (b): the reason, then who sends first.
const replaced = (
  name: string,
  accepts: readonly Exception[],
  ...actions: readonly Action[]
) =>
  define(
    `cut creation, read on another device: ${name}`,
    script([EVENT], 0, [...creationWent, ...actions], cut),
    { accepts },
  )
const READ_ELSEWHERE: readonly Case[] = [
  replaced(
    "its clock goes forward, and it sends first",
    ["clock"],
    step(1),
    newer,
    clock(1, 300),
    sync(1),
    sync(0),
  ),
  replaced(
    "its clock goes forward, and the edit goes first",
    ["clock"],
    step(1),
    newer,
    clock(1, 300),
    sync(0),
    sync(1),
  ),
  replaced(
    "a copy of the first one sends the edit, with its clock put back",
    ["clock"],
    clone(0),
    step(1),
    newer,
    clock(2, -300),
    sync(1),
    sync(2),
  ),
  ...[5, 30].map((minutes) =>
    replaced(
      `the edit is ${minutes} minutes on its way`,
      ["delay"],
      step(1),
      slow(minutes),
      sync(1),
    ),
  ),
  replaced(
    "the edit has arrived, not yet on this device, and its clock goes forward",
    ["clock"],
    step(1),
    sync(0),
    newer,
    clock(1, 300),
    sync(1),
  ),
  // No reason, or the device had received the edit: the text typed last stays.
  replaced(
    "the edit has arrived, not yet on this device",
    [],
    step(1),
    sync(0),
    newer,
    sync(1),
  ),
  replaced(
    "nothing else happens, and the edit goes first",
    [],
    step(1),
    newer,
    sync(0),
    sync(1),
  ),
]
/**
 * Close to them, and the text typed last stays. A server that ignores the time of
 * typing ends each of them on the older one.
 */
export const KEEP_NEWER: Readonly<Record<string, readonly Action[]>> = {
  "nothing else happens, and it sends first": [
    step(1),
    newer,
    sync(1),
    sync(0),
  ],
  "a copy of the first one sends the edit, with its clock forward": [
    clone(0),
    step(1),
    newer,
    clock(2, 300),
    sync(1),
    sync(2),
  ],
  "its clock is put back": [step(1), newer, clock(1, -300), sync(1), sync(0)],
  "its clock went forward before it typed": [
    step(1),
    clock(1, 300),
    newer,
    sync(1),
    sync(0),
  ],
  "its clock goes forward once it has sent": [
    step(1),
    newer,
    sync(1),
    clock(1, 300),
    sync(0),
  ],
  "its own request is slow": [
    step(1),
    newer,
    { ...slow(30), d: 1, e: 0, field: color } as Action,
    sync(0),
  ],
}

/** A copy of a phone, or its backup, and one of the two is lost (D02, 4). */
const LOST: readonly Case[] = [
  define(
    "cut creation: the phone is lost before its edit goes, and its backup sends the text before",
    script(
      [EVENT],
      0,
      [
        add(0),
        type(0, "typed first"),
        { a: "backUp", d: 0 },
        type(0, "typed last"),
        step(0),
        { a: "fromBackup", d: 0, lost: true },
      ],
      cut,
    ),
    { accepts: ["lostDevice"] },
  ),
  define(
    "cut creation: the phone is lost before its edit goes, and its backup sends the creation once its id is forgotten",
    script(
      [EVENT],
      0,
      [
        add(0),
        { a: "backUp", d: 0 },
        type(0, "typed last"),
        step(0),
        { a: "fromBackup", d: 0, lost: true },
        { a: "forget" },
      ],
      cut,
    ),
    { accepts: ["lostDevice"] },
  ),
]
/** Close to them, and the text typed last stays. */
export const creationOfCopy = (...more: readonly Action[]) =>
  script(
    [EVENT],
    0,
    [add(0), clone(0), type(0, "typed last"), step(0), ...more],
    cut,
  )

/** The creation carries the text of the copy, and the page has no room left. */
export const cutBeforeTheEdit = (...more: readonly Action[]) =>
  script(
    [EVENT],
    0,
    [
      add(1),
      add(0),
      clone(0),
      type(2, "typed on the copy"),
      sync(1),
      step(2),
      ...more,
    ],
    pages(1),
  )

const seedOfTheCopy = (page: number) =>
  script(
    [EVENT],
    1,
    [
      add(1),
      add(2),
      add(3),
      edit(0, color),
      clone(3),
      {
        a: "slow",
        d: 3,
        e: 2,
        minutes: 1,
        kind: 0,
        n: 1,
        field: 2,
        fate: "loseRequest",
      },
      step(3),
      { ...removeDuring(2, 0, 1), e: 1, minutes: 5, fate: "loseAnswer" },
    ] as readonly Action[],
    pages(page),
  )

export const CUT_CREATIONS: readonly Case[] = [
  ...READ_ELSEWHERE,
  ...LOST,
  define(
    "cut creation: another device replaced its text, and a clock changed before the edit went",
    script(
      [EVENT],
      0,
      [
        add(1),
        sync(1),
        add(0),
        type(0, "older"),
        step(0),
        step(1),
        typeNewer,
        clock(0, -300),
        sync(0),
        sync(1),
      ],
      pages(1),
    ),
    { accepts: ["clock"] },
  ),
  define(
    "cut creation: the clock changed before the creation, and another device replaced its text",
    script(
      [EVENT],
      0,
      [
        add(1),
        sync(1),
        add(0),
        type(0, "older"),
        clock(0, -300),
        step(0),
        step(1),
        typeNewer,
        sync(1),
        sync(0),
      ],
      pages(1),
    ),
    { accepts: ["clock"] },
  ),
  define(
    "cut creation: the clocks did not change, and the text typed last stays",
    script(
      [EVENT],
      0,
      [
        add(1),
        sync(1),
        add(0),
        type(0, "older"),
        step(0),
        step(1),
        typeNewer,
        sync(0),
        sync(1),
      ],
      pages(1),
    ),
  ),
  ...[1, 2].map((page) =>
    define(
      `cut creation: a time is typed on the copy, and the first phone deletes the event, in pages of ${page}`,
      seedOfTheCopy(page),
    ),
  ),
  define(
    "cut creation: the first phone deletes the event, and only the copy offers its text",
    cutBeforeTheEdit(remove(0), sync(0)),
    {
      // Sent whole, the text would be offered on every device.
      check: all(
        offers(2, "personalEvent", 0, "typed on the copy"),
        offersNothing(0, 1),
      ),
    },
  ),
  define(
    "cut creation: the copy is removed, and the first phone deletes the event",
    cutBeforeTheEdit(removeData(2), remove(0), sync(0)),
    { accepts: ["removed"] },
  ),
  define(
    "cut creation: the first phone deletes the event, and the copy is damaged before it hears",
    cutBeforeTheEdit(remove(0), sync(0), { a: "wipe", d: 2 }),
    { accepts: ["lostDevice"] },
  ),
  define(
    "cut creation: the first phone deletes the event, and the copy is still signed out",
    cutBeforeTheEdit(signOut(2), remove(0), sync(0)),
    { accepts: ["notSentYet"] },
  ),
]
