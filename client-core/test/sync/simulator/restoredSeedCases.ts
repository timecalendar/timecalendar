import {
  add,
  addAgain,
  backUpServer,
  CALENDAR,
  calendarColor,
  type Case,
  clock,
  define,
  edit,
  ends,
  EVENT,
  loseCalendar,
  remove,
  restoreServer,
  script,
  signIn,
  signOut,
  step,
  sync,
  type,
} from "./cases"
import type { Action } from "./script"

// Stories of random scripts with a restore of the server that end well, although the judge
// once refused them. Then, beside each of its rules, a story where it must still find a
// planted bug (`bugs.test.ts`).

const [A, B] = [0, 1]
const back = (count: number): Action => ({ a: "restoreServer", back: count })
/** With a word before, so that the account holds nothing of the device any more. */
const leave = (d: number): Action => ({
  ...signOut(d),
  mode: "remove",
  online: true,
})

// The account refuses the calendar since the restore, and the new colour stays with it.
const colored = (name: string, again: readonly Action[], more = {}): Case =>
  define(
    `a colour, a restore from before the calendar, another colour, and ${name}`,
    script(
      [CALENDAR],
      0,
      [
        add(A),
        edit(A, calendarColor),
        sync(A),
        restoreServer,
        sync(A),
        edit(A, calendarColor),
        sync(A),
        ...again,
      ],
      { devices: 1 },
    ),
    more,
  )

const lostTwice = (name: string, end: readonly Action[], more = {}): Case =>
  define(
    `a restore, a calendar added again, and ${name}`,
    script(
      [CALENDAR],
      1,
      [
        restoreServer,
        signIn(A),
        loseCalendar,
        addAgain(A),
        sync(A),
        ...end,
        leave(A),
      ],
      { devices: 1, signedIn: false },
    ),
    more,
  )

/** B gave a colour to a calendar that the server had lost, before two restores. */
const joinsLost = (name: string, end: readonly Action[], more = {}): Case =>
  define(
    `the colour of a lost calendar, a restore, and ${name}`,
    script(
      [CALENDAR],
      1,
      [
        backUpServer,
        signIn(A),
        sync(A),
        signIn(B),
        loseCalendar,
        edit(B, calendarColor),
        sync(B),
        back(1),
        ...end,
      ],
      { signedIn: false },
    ),
    more,
  )

const deletedAgain = (name: string, end: readonly Action[], more = {}): Case =>
  define(
    `an event deleted, back after a restore, ${name}`,
    script(
      [EVENT],
      1,
      [backUpServer, remove(B), sync(B), restoreServer, sync(B), ...end],
      {},
    ),
    more,
  )

/** "two" is in the newer backup, "three" is typed between the two restores. */
const newer: readonly Action[] = [
  type(A, "one"),
  sync(A),
  backUpServer,
  type(A, "two"),
  sync(A),
  backUpServer,
  back(1),
  type(A, "three"),
  sync(A),
]

/** B types first, and its request is the first of the two. */
const atOnce = (name: string, minutes: number, more = {}): Case =>
  define(
    `two devices send at the same moment, ${name}, then a restore`,
    script([EVENT], 1, [
      type(B, "early"),
      clock(B, minutes),
      type(A, "late"),
      { a: "together", d: B, e: A },
      sync(A),
      restoreServer,
    ]),
    more,
  )

const ACCEPTED: readonly Case[] = [
  // The old one waits on its device, with its colour (edge case 72). The new one is
  // another calendar.
  colored("the group is added as a new calendar", [add(A)], {
    accepts: ["refused"],
  }),
  // The link opens nothing any more, and the account has all the rest.
  lostTwice("lost again before the sign-out", [loseCalendar, sync(A)]),
  // The account has the calendar, without its colour: the joining adds it.
  joinsLost("a joining that gives it", [signIn(A), sync(A), signIn(B)]),
  joinsLost("the same, lost once more by the server", [
    signIn(A),
    sync(A),
    loseCalendar,
    signIn(B),
  ]),
  // B read the first deletion before the restore, and made another one since.
  deletedAgain("deleted again by a request that is lost, then an answer", [
    remove(B),
    step(B, "loseRequest"),
    step(B, "loseAnswer"),
    restoreServer,
  ]),
  // "The value of the newer backup stays" (D02, 3), and the devices give it back.
  define(
    "two backups in the wrong order, then the older one once more",
    script([EVENT], 1, [...newer, restoreServer, sync(A), sync(B), back(1)]),
    { accepts: ["wrongOrder"], check: ends("personalEvent", "two") },
  ),
  // B shows the one of the account beside its own, which the account refuses (D05).
  define(
    "two backups in the wrong order, and a phone with a calendar of its own at that address",
    script([CALENDAR], 1, [
      edit(A),
      sync(A),
      leave(B),
      backUpServer,
      add(B),
      back(1),
      edit(A),
      signIn(B),
      sync(A),
      restoreServer,
    ]),
    { accepts: ["wrongOrder"] },
  ),
  // The clock of B was put back before its text left (D02, 2).
  atOnce("one with its clock put back", -382, {
    accepts: ["clock"],
    check: ends("personalEvent", "early"),
  }),
]

export const RESTORED_SEED_SPOTS: readonly { bug: string; one: Case }[] = [
  // The account has the calendar again: the colour that waited goes there.
  {
    bug: "refusedNameLost",
    one: define(
      "a colour waits on a refused calendar, and the other phone adds it again",
      script([CALENDAR], 0, [
        add(A),
        sync(A),
        sync(B),
        edit(A, calendarColor),
        sync(A),
        restoreServer,
        sync(A),
        edit(A, calendarColor),
        sync(A),
        addAgain(B),
        sync(B),
        sync(A),
      ]),
    ),
  },
  // That link works, and waits.
  {
    bug: "linkUnsaid",
    one: define(
      "a restore, a calendar added again, and a sign-out before it leaves",
      script(
        [CALENDAR],
        1,
        [
          restoreServer,
          signIn(A),
          loseCalendar,
          sync(A),
          addAgain(A),
          { ...signOut(A), mode: "remove" },
        ],
        { devices: 1, signedIn: false },
      ),
    ),
  },
  // The account does not have that calendar: it stays on the device, and no joining
  // adds it.
  {
    bug: "lostCounted",
    one: joinsLost("a joining to an account without it", [signIn(B)]),
  },
  {
    bug: "completedUnsaid",
    one: joinsLost(
      "a joining that would give it, refused",
      [signIn(A), sync(A), signIn(B, 0, "doNotAdd")],
      { accepts: ["joined"] },
    ),
  },
  // The student deleted it before the restore only.
  {
    bug: "removalSentAgain",
    one: define(
      "a calendar removed, and back after a restore",
      script([CALENDAR], 1, [remove(B), sync(B), restoreServer, sync(B)]),
      { accepts: ["restoredItem"] },
    ),
  },
  // One device had not heard of the first restore: it gives its text back.
  {
    bug: "noRepair",
    one: define(
      "two backups in the wrong order, and a phone that still has the text between",
      script([EVENT], 1, [...newer, sync(B), restoreServer, back(1)]),
    ),
  },
  {
    bug: "noRepair",
    one: define(
      "one backup, and a phone with a calendar of its own at that address",
      script([CALENDAR], 1, [
        edit(A),
        sync(A),
        leave(B),
        backUpServer,
        add(B),
        edit(A),
        signIn(B),
        sync(A),
        restoreServer,
      ]),
    ),
  },
  // One minute turns nothing around.
  {
    bug: "lastArrivalWins",
    one: atOnce("one clock a minute late", -1),
  },
]

export const RESTORED_SEED_CASES: readonly Case[] = [
  ...ACCEPTED,
  ...RESTORED_SEED_SPOTS.map(({ one }) => one),
]
