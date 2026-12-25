import {
  add,
  backUpServer,
  CALENDAR,
  type Case,
  calendarColor,
  calendarName,
  clear,
  clock,
  clone,
  define,
  EVENT,
  note,
  remove,
  restoreServer,
  script,
  signIn,
  step,
  sync,
  type,
  wait,
} from "./cases"
import type { Action } from "./script"

// Faults that the judge once let pass, each with the bug that shows it. These
// scripts have no check of their own: the rules of the judge must find the bug.

type BlindSpot = { readonly bug: string; readonly one: Case }
const spot = (bug: string, ...defined: Parameters<typeof define>) => ({
  bug,
  one: define(...defined),
})

const three = { devices: 3 }
const signedOut = { signedIn: false }
const signOut = (
  d: number,
  mode: "keep" | "remove" = "remove",
  isOnline = false,
): Action => ({ a: "signOut", d, mode, ...(isOnline && { online: true }) })
const putBack = (d: number): Action => ({ a: "putBack", d })
const onSecond = (action: Action) => ({ ...action, n: 1 }) as Action
/** Device 1 types while a request of device 0 is on its way, for 5 minutes. */
const typedMeanwhile: Action = {
  a: "slow",
  d: 0,
  e: 1,
  minutes: 5,
  kind: 0,
  n: 0,
  field: 0,
  fate: "ok",
}

const VALUES: readonly BlindSpot[] = [
  spot(
    "noIdsNoClock",
    "blind spot: a value sent twice replaces a later one, after a restore",
    script([EVENT], 1, [
      remove(0),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
      type(0, "A"),
      step(0, "loseAnswer"),
      sync(1),
      type(1, "B"),
      sync(1),
      sync(0),
      sync(1),
    ]),
    { accepts: ["restoredItem"] },
  ),
  spot(
    "noIdsNoClock",
    "blind spot: a value sent twice replaces a later one, after the server forgot its ids",
    script([EVENT], 1, [
      type(0, "A"),
      { a: "forget" },
      step(0, "loseAnswer"),
      sync(1),
      type(1, "B"),
      sync(1),
      clock(0, 9),
      sync(0),
    ]),
  ),
  spot(
    "firstWins",
    "blind spot: a slow request does not excuse the wrong order of two others",
    script([EVENT], 2, [
      typedMeanwhile,
      onSecond(type(0, "earlier")),
      onSecond(type(1, "later")),
      sync(0),
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "nameOfFirst",
    "blind spot: a name that the account has is lost with the removal of the other copy",
    script([CALENDAR], 0, [
      add(0),
      type(0, "first", calendarName),
      sync(0),
      add(1),
      step(1, "loseAnswer"),
      type(1, "renamed", calendarName),
      clone(1),
      sync(1),
      sync(0),
      remove(2),
      sync(2),
      sync(0),
      sync(1),
    ]),
  ),
  spot(
    "newRefused",
    "blind spot: the server refuses a new item that is right",
    script([EVENT], 0, [add(0), sync(0)]),
  ),
]

const OFFERED: readonly BlindSpot[] = [
  spot(
    "ownText",
    "blind spot: a text is deleted after the clock of its device changed",
    script([EVENT], 1, [
      type(0, "my essay"),
      clock(0, 1),
      remove(1),
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "ownText",
    "blind spot: a text never sent is deleted, and its device comes back after 31 days",
    script([EVENT], 1, [
      type(0, "mine"),
      remove(1),
      sync(1),
      wait(31 * 24),
      sync(0),
    ]),
  ),
  spot(
    "ownText",
    "blind spot: a note typed before its account started again is deleted there",
    script(
      [EVENT],
      0,
      [
        backUpServer,
        signIn(0),
        add(0),
        sync(0),
        signIn(1),
        sync(1),
        restoreServer,
        type(1, "never offered", note),
        signIn(0),
        sync(0),
        signIn(1),
        remove(0),
        sync(0),
        sync(1),
      ],
      signedOut,
    ),
  ),
  spot(
    "takenTextReplaced",
    "blind spot: a restore took the last text, and the others offer the one before it",
    script(
      [EVENT],
      1,
      [
        type(1, "old"),
        sync(1),
        sync(0),
        sync(2),
        backUpServer,
        type(0, "mine"),
        sync(0),
        restoreServer,
        type(1, "other note", note),
        sync(1),
        remove(2),
        sync(2),
        sync(0),
      ],
      three,
    ),
  ),
]

const LEFT: readonly BlindSpot[] = [
  spot(
    "unreadLeft",
    "blind spot: a device that heard of a restore signs out, and another change waits",
    script([EVENT], 2, [
      type(0, "synced"),
      sync(0),
      restoreServer,
      step(0),
      onSecond(type(0, "second")),
      signOut(0),
    ]),
    { accepts: ["removed"] },
  ),
  spot(
    "unreadForgotten",
    "blind spot: a device that heard of a restore signs out, then takes its earlier data",
    script(
      [EVENT],
      0,
      [
        add(1),
        signIn(1),
        sync(1),
        add(0),
        signIn(0),
        sync(0),
        backUpServer,
        type(0, "synced"),
        sync(0),
        restoreServer,
        step(0),
        add(0),
        signOut(0, "keep"),
        putBack(0),
      ],
      signedOut,
    ),
    { accepts: ["removed"] },
  ),
  spot(
    "offersUntold",
    "blind spot: the last device that offers a text of the account signs out",
    script([EVENT], 1, [
      type(0, "sent text"),
      sync(0),
      remove(1),
      sync(1),
      sync(0),
      signOut(1),
      sync(2),
      signOut(0, "remove", true),
    ]),
  ),
  spot(
    "unreadDeletion",
    "blind spot: a deletion waits after a restore, and its device signs out",
    script([EVENT], 2, [
      type(0, "before"),
      sync(0),
      sync(1),
      restoreServer,
      step(1),
      remove(1),
      onSecond(type(1, "other")),
      signOut(1),
    ]),
    { accepts: ["removed"] },
  ),
]

const RESTORED: readonly BlindSpot[] = [
  spot(
    "noRepair",
    "blind spot: a device with the value of the backup signs in after a restore",
    script([EVENT], 1, [
      signOut(1, "keep"),
      type(0, "v2"),
      sync(0),
      restoreServer,
      signIn(1),
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "noRepair",
    "blind spot: the only device with the last value was signed out during the restore",
    script([EVENT], 1, [
      type(0, "v2"),
      sync(0),
      signOut(0, "keep"),
      restoreServer,
      signIn(0),
      sync(0),
    ]),
  ),
  spot(
    "noteNotRepaired",
    "blind spot: two devices give values back, and one has the note of the backup",
    script([EVENT], 1, [
      type(0, "note 1", note),
      sync(0),
      sync(1),
      backUpServer,
      type(0, "title 2"),
      sync(0),
      sync(1),
      type(0, "note 2", note),
      sync(0),
      restoreServer,
      sync(1),
      sync(0),
    ]),
  ),
  spot(
    "clearedReturns",
    "blind spot: a note was cleared before the backup",
    script([EVENT], 1, [
      type(0, "old", note),
      sync(0),
      clear(0, note),
      sync(0),
      sync(1),
      backUpServer,
      restoreServer,
      sync(0),
      sync(1),
    ]),
  ),
  spot(
    "allSentBack",
    "blind spot: a device gives back a value that the backup has too",
    script([EVENT], 1, [
      backUpServer,
      type(0, "other field", note),
      sync(0),
      sync(1),
      type(1, "B"),
      sync(1),
      restoreServer,
      sync(0),
      sync(1),
    ]),
  ),
]

/**
 * D02, loss 5 is about a value that reaches the account after the joining. The
 * account had this color before, so nothing excuses the loss of the other one.
 */
const BROUGHT: readonly BlindSpot[] = [
  spot(
    "colorReturns",
    "blind spot: a joining brings the color of a calendar that was added again",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        type(0, "#111111", calendarColor),
        signIn(0),
        sync(0),
        remove(0),
        add(0),
        sync(0),
        add(1),
        type(1, "#222222", calendarColor),
        signIn(1),
        sync(1),
      ],
      signedOut,
    ),
  ),
]

/** Seed 707513. Two tabs share one storage, which saves one thing at a time. */
const TABS: readonly BlindSpot[] = [
  spot(
    "tabsTogether",
    "blind spot: an event is deleted here while two tabs save",
    script([EVENT], 2, [
      onSecond(remove(0)),
      restoreServer,
      {
        a: "tabs",
        d: 0,
        fates: ["loseAnswer", "loseAnswer"],
        busy: { before: 1, kind: 0, n: 0, field: 0 },
      },
    ]),
  ),
]

export const BLIND_SPOTS: readonly BlindSpot[] = [
  ...VALUES,
  ...OFFERED,
  ...LEFT,
  ...RESTORED,
  ...BROUGHT,
  ...TABS,
]
export const BLIND_SPOT_CASES = BLIND_SPOTS.map(({ one }) => one)
