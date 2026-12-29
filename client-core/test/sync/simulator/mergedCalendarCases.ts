import { SYNC_FORMAT } from "../../../src/sync/contract"
import {
  add,
  all,
  backUpServer,
  CALENDAR,
  calendarName,
  type Case,
  clock,
  clone,
  define,
  demand,
  downgrade,
  holds,
  restoreServer,
  script,
  step,
  sync,
} from "./cases"
import { makeRefused } from "./judge"
import type { Action } from "./script"
import type { End } from "./world"

// The account merged two calendars (D05), and the copy had rows that are not a
// plain edit: one refused with its calendar, a value that is only sent again, a
// name the account cannot take. Each case is read by a page, and by a full
// download: a device that reads another format asks for one. Calendar 0 and 1 are
// the ones a device shows, in their order.

const lose: Action = { a: "loseCalendar", n: 0, several: true }
const addAgain = (d: number, n = 0): Action => ({ a: "addAgain", d, n })
const name = (d: number, value: string, n = 0): Action => ({
  a: "edit",
  d,
  kind: 0,
  n,
  field: calendarName,
  value,
})

const isCalled = (value: string) => holds("calendar", { name: value })
const isOneCalled =
  (...values: readonly string[]) =>
  ({ accounts: [account = []] }: End) => {
    const names = account.map(({ fields }) => fields["name"])
    demand(
      values.some((value) => names.includes(value)),
      `a calendar named ${values.join(" or ")}`,
      names,
    )
  }
const isOneCalendar = ({ accounts: [account = []] }: End) =>
  demand(account.length === 1, "one calendar", account)
/** Nothing waits, and nothing is said to be refused. */
const isSettled = ({ devices }: End) => {
  for (const [d, { queue }] of devices.entries())
    demand(queue.length === 0, `nothing waiting on device ${d}`, queue)
}

const newOne = add(1, 0, 1)
const valid = name(1, "Valid Name on C0", 1)
const tooLong = name(1, makeRefused(1))
/** The account stores each of these accents as two characters. */
const tooLongOnceStored = name(
  1,
  `${makeRefused(1).slice(0, 11)}${"\u0344".repeat(300)}`,
)
const tooLongOnC0 = name(1, makeRefused(1), 1)
/**
 * Device 1 typed on both calendars, and the account merges calendar 0 into 1. The
 * new calendar takes the only place of the next answer, so the names still wait.
 */
const typedOnBoth = (typed: readonly Action[], last: readonly Action[]) =>
  script(
    [CALENDAR],
    0,
    [
      add(1),
      sync(1),
      lose,
      sync(0),
      add(0),
      sync(0),
      sync(1),
      clone(1),
      ...typed,
      addAgain(2),
      sync(2),
      ...last,
    ],
    { page: 1 },
  )

/** Without it, a case would read a second page and say nothing about it. */
const isDownloaded = ({ requests }: End) =>
  demand(
    requests.some(
      ({ device, request }) =>
        device === 1 && request.format < SYNC_FORMAT && request.position === 0,
    ),
    "a full download by device 1",
    requests.filter(({ device }) => device === 1).map(({ request }) => request),
  )

/** By a page, then by a full download. */
const inBothWays = (
  about: string,
  play: (last: readonly Action[]) => ReturnType<typeof script>,
  check: (end: End) => void,
  accepts: Case["accepts"] = [],
): readonly Case[] => [
  define(`merged calendar: ${about}`, play([sync(1)]), { accepts, check }),
  define(
    `merged calendar: ${about}, in a full download`,
    play([downgrade(1), sync(1)]),
    {
      accepts,
      check: all(check, isDownloaded),
    },
  ),
]

export const MERGED_CALENDARS: readonly Case[] = [
  ...inBothWays(
    "a name refused with its lost calendar is sent to the one that stays",
    (last) =>
      script([CALENDAR], 0, [
        add(0),
        sync(0),
        add(1),
        lose,
        sync(1),
        clone(1),
        name(1, "Renamed on 1"),
        sync(1),
        addAgain(0),
        sync(0),
        addAgain(2),
        sync(2),
        ...last,
      ]),
    all(isCalled("Renamed on 1"), isSettled),
  ),
  ...inBothWays(
    "a name that is only sent again replaces no later one",
    (last) =>
      script([CALENDAR], 0, [
        add(0),
        sync(0),
        lose,
        sync(1),
        add(1),
        sync(1),
        sync(0),
        name(1, "Earlier on C1", 1),
        name(0, "Later on C0"),
        sync(0),
        backUpServer,
        sync(1),
        restoreServer,
        step(1),
        step(1),
        lose,
        addAgain(0),
        sync(0),
        addAgain(0, 1),
        sync(0),
        ...last,
      ]),
    all(isCalled("Later on C0"), isSettled),
  ),
  ...inBothWays(
    "a name too long for the account replaces no valid one",
    (last) => typedOnBoth([newOne, valid, tooLong], last),
    isOneCalled("Valid Name on C0"),
    ["refused"],
  ),
  ...inBothWays(
    "a name that was refused replaces no valid one",
    (last) =>
      typedOnBoth(
        [clock(1, 60), tooLong, sync(1), clock(1, 0), newOne, valid],
        last,
      ),
    isOneCalled("Valid Name on C0"),
  ),
  ...inBothWays(
    "a later name comes through three copies, over one that is only sent again",
    (last) =>
      script([CALENDAR], 0, [
        add(0),
        sync(0),
        add(1),
        clone(1),
        sync(2),
        lose,
        add(0),
        name(0, "Earlier on C0", 1),
        sync(0),
        name(1, "Later Typed on C2"),
        addAgain(0),
        sync(0),
        ...last,
      ]),
    all(isCalled("Later Typed on C2"), isSettled),
  ),
  ...[
    { about: "too long", typed: [tooLongOnC0] },
    { about: "refused", typed: [tooLongOnC0, sync(1)] },
  ].flatMap(({ about, typed }) =>
    inBothWays(
      `an earlier name replaces a later one that is ${about}, and not the one before`,
      (last) =>
        script([CALENDAR], 0, [
          add(0),
          sync(0),
          add(1),
          lose,
          sync(1),
          clone(1),
          name(1, "Earlier on C1"),
          sync(1),
          addAgain(0),
          sync(0),
          sync(1),
          name(1, "Later on C0", 1),
          step(1, "loseAnswer"),
          ...typed,
          addAgain(2),
          sync(2),
          ...last,
        ]),
      isOneCalled("Later on C0"),
      ["refused"],
    ),
  ),
  ...inBothWays(
    "a long name counts as the account stores it",
    (last) =>
      typedOnBoth([newOne, valid, name(1, "e\u0301".repeat(500))], last),
    isOneCalled("\u00e9".repeat(500)),
  ),
  ...inBothWays(
    "a name that is too long once it is stored replaces no valid one",
    (last) => typedOnBoth([newOne, valid, tooLongOnceStored], last),
    isOneCalled("Valid Name on C0"),
    ["refused"],
  ),
  define(
    "merged calendar: an earlier name does not go with one that is sent again after a restore",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        sync(0),
        add(1),
        lose,
        sync(1),
        clone(1),
        name(1, "Earlier on C1"),
        sync(1),
        addAgain(0),
        sync(0),
        name(0, "Later on C0"),
        sync(0),
        backUpServer,
        name(0, "Last on C0"),
        sync(0),
        sync(1),
        { a: "signOut", mode: "remove", d: 0 },
        restoreServer,
        step(1),
        step(1),
        addAgain(2),
        sync(2),
        downgrade(1),
        sync(1),
      ],
      { page: 1 },
    ),
    {
      accepts: ["restore"],
      check: all(isOneCalled("Later on C0", "Last on C0"), isDownloaded),
    },
  ),
  // It adds nothing to the account, so a full one takes it too.
  define(
    "merged calendar: two devices add the same timetable, and the account is full before the second one is sent",
    script([CALENDAR], 0, [
      add(0),
      add(1),
      sync(0),
      { a: "fillAccounts", isFull: true },
      sync(1),
    ]),
    { check: all(isOneCalendar, isSettled) },
  ),
]
