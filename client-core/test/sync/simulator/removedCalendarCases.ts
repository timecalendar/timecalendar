import {
  add,
  backUpServer,
  all,
  CALENDAR,
  type Case,
  calendarColor,
  calendarName,
  define,
  demand,
  EVENT,
  holds,
  remove,
  restoreServer,
  script,
  signIn,
  step,
  sync,
  type,
  wait,
} from "./cases"
import type { Action, SignIn } from "./script"

// A calendar that is removed on one device: D02, loss 13. It goes from every
// device of the account, with what the device that removes it had not received
// yet. Device 0 has the calendar, and device 1 adds the same school link as "K".

const calendars = (devices: number, ...actions: readonly Action[]) =>
  script([CALENDAR], 0, actions, { devices })
/** Three devices that show the same calendar. */
const shared = (...actions: readonly Action[]) =>
  script([CALENDAR], 1, actions, { devices: 3 })

const own = [add(0), sync(0)]
const copy = [add(1), type(1, "K", calendarName)]
const other = [add(2), type(2, "T", calendarName)]
/** Device 2 replaces the shared calendar, and device 0 names it. */
const renamed = [add(0), type(0, "typed", calendarName), sync(0), sync(2)]
const leave: Action = { a: "signOut", d: 1, mode: "remove" }

const join = (d: number, choice: SignIn["choice"]): SignIn => ({
  a: "signIn",
  d,
  account: 0,
  choice,
})

const isGone = holds("calendar")
const isCalled = (name: string) => holds("calendar", { name })

export const REMOVED_CALENDARS: readonly Case[] = [
  define(
    "removed calendar: the copy of another device goes with it, received after the removal",
    calendars(2, ...own, ...copy, remove(0), sync(1), sync(0)),
    { accepts: ["removedCalendar"], check: isGone },
  ),
  define(
    "removed calendar: the copy of another device goes with it, before device 0 heard of it",
    calendars(2, ...own, ...copy, sync(1), remove(0), sync(0), sync(1)),
    { accepts: ["removedCalendar"], check: isGone },
  ),
  define(
    "removed calendar: a copy added a day after the removal goes with it",
    calendars(2, ...own, remove(0), wait(24), ...copy, sync(1), sync(0)),
    { accepts: ["removedCalendar"], check: isGone },
  ),
  define(
    "removed calendar: a copy that reaches the account after the removal stays",
    calendars(2, ...own, ...copy, remove(0), sync(0), sync(1)),
    { check: isCalled("K") },
  ),
  define(
    "removed calendar: device 0 had received the name of the copy",
    calendars(2, ...own, ...copy, sync(1), sync(0), remove(0), sync(0)),
    { check: isGone },
  ),
  define(
    "removed calendar: device 0 adds it again, and the name of the copy is lost",
    calendars(
      2,
      ...own,
      ...copy,
      remove(0),
      add(0),
      type(0, "again", calendarName),
      sync(1),
      sync(0),
    ),
    { accepts: ["removedCalendar"], check: isCalled("again") },
  ),
  define(
    // F4 of the review: only what the account had put together goes.
    "removed calendar: of two copies, the one that came after the removal stays",
    calendars(
      3,
      ...own,
      ...copy,
      ...other,
      remove(0),
      sync(1),
      sync(0),
      sync(2),
    ),
    { accepts: ["removedCalendar"], check: isCalled("T") },
  ),
  define(
    "removed calendar: a name typed elsewhere goes with it",
    shared(remove(2), type(0, "typed", calendarName), sync(0), sync(2)),
    { check: isGone },
  ),
  define(
    "removed calendar: the one added in its place has a name of its own",
    shared(remove(2), add(2), ...renamed),
    { check: isCalled("calendar name 2") },
  ),
  define(
    "removed calendar: device 0 lost its data and added the calendar once more",
    shared(remove(2), add(2), { a: "wipe", d: 0 }, ...renamed),
    { accepts: ["removedCalendar"], check: isCalled("calendar name 2") },
  ),
  define(
    "removed calendar: a device that joins has a copy, received before the removal",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        signIn(0),
        sync(0),
        ...copy,
        signIn(1),
        sync(1),
        remove(0),
        sync(0),
        sync(1),
      ],
      { signedIn: false },
    ),
    { check: isGone },
  ),
  define(
    // Seed 57691: the copy of device 1 is added after a restore.
    "removed calendar: an earlier copy of the phone comes back after a restore",
    script([CALENDAR], 1, [
      remove(0),
      { a: "backUp", d: 0 },
      sync(0),
      restoreServer,
      add(0),
      { a: "fromBackup", d: 0 },
    ]),
    { accepts: ["restoredCalendar"], check: isGone },
  ),
  define(
    // Seed 13726.
    "removed calendar: an earlier copy of the phone comes back, and it was open twice",
    shared(
      remove(0),
      { a: "backUp", d: 0 },
      add(0),
      backUpServer,
      { a: "tabs", d: 0, fates: [] },
      { a: "fromBackup", d: 0 },
      restoreServer,
    ),
    { accepts: ["restoredCalendar"], check: isGone },
  ),
  define(
    // The copy has not sent its removal. The calendar that it added went into the
    // old one, through the other phone, and it keeps what it shows.
    "removed calendar: an earlier copy of the phone has both, and a restore brings the old one",
    script(
      [CALENDAR],
      1,
      [
        remove(0),
        add(0),
        backUpServer,
        { a: "backUp", d: 0 },
        sync(0),
        { a: "fromBackup", d: 0 },
        restoreServer,
      ],
      { devices: 1 },
    ),
    { accepts: ["restoredCalendar"], check: isCalled("calendar name 1") },
  ),
  define(
    "removed calendar: two copies in the pages of one, and the event stays",
    script(
      [CALENDAR, EVENT],
      0,
      [
        add(1),
        sync(1),
        sync(2),
        remove(2),
        add(2),
        add(0, 1),
        add(0),
        step(0),
        type(0, "typed", calendarName),
        sync(0),
        sync(2),
      ],
      { devices: 3, page: 1 },
    ),
    { accepts: ["removedCalendar"], check: isCalled("calendar name 2") },
  ),
  define(
    // Seed 6578254, D05. The tables of device 0 were emptied, and the student adds
    // the calendar again. The account takes the copy, but the answer is lost, so
    // the removal is about the copy only, and the calendar of the account stays.
    "removed calendar: a copy goes with the change made in it, and the other one stays",
    script([CALENDAR], 1, [
      { a: "wipe", d: 0 },
      add(0),
      type(0, "#111111", calendarColor),
      step(0, "loseAnswer"),
      type(0, "#222222", calendarColor),
      remove(0),
    ]),
    { accepts: ["duplicate"], check: isCalled("calendar name 1") },
  ),
  define(
    // Seed 1210024. The one it replaced comes back, with its old name (D02, 12).
    "removed calendar: a restore forgets the removal, and the calendar comes back",
    script([CALENDAR], 1, [
      remove(0),
      add(0),
      backUpServer,
      type(0, "new", calendarName),
      sync(0),
      sync(1),
      restoreServer,
      sync(0),
      remove(1),
      sync(1),
      leave,
    ]),
    { accepts: ["restoredCalendar"], check: isCalled("calendar name 1") },
  ),
  define(
    // The same script, and no restore to excuse a removal that is lost: the bug
    // `removalIgnored`.
    "removed calendar: without the restore, it does not come back",
    script([CALENDAR], 1, [
      remove(0),
      add(0),
      type(0, "new", calendarName),
      sync(0),
      sync(1),
      sync(0),
      remove(1),
      sync(1),
      leave,
    ]),
    { check: isGone },
  ),
  define(
    // Seed 756181. Device 0 once had this copy too, and left it: device 1 brings it.
    "removed calendar: the copy that device 1 brings back to an account goes with the new one of device 0",
    script(
      [CALENDAR],
      1,
      [
        signIn(0),
        sync(0),
        signIn(1),
        restoreServer,
        signIn(0, 0, "doNotAdd"),
        signIn(1),
        add(0),
        sync(0),
        sync(1),
        remove(0),
      ],
      { signedIn: false },
    ),
    { accepts: ["removedCalendar"], check: isGone },
  ),
  define(
    // Seed 751712. The color never reached the account: the removal wins.
    "removed calendar: a color typed while signed out does not go to the one added since",
    script([CALENDAR], 0, [
      add(1),
      sync(1),
      { a: "signOut", d: 0, mode: "remove" },
      add(0),
      type(0, "#111111", calendarColor),
      signIn(0),
      remove(1),
      add(1),
      sync(1),
      sync(0),
    ]),
    {
      check: all(isCalled("calendar name 3"), ({ accounts: [account = []] }) =>
        demand(
          !account.some(({ fields }) => fields["color"]),
          "no color",
          account,
        ),
      ),
    },
  ),
  define(
    // Seed 969321. The answer says that the copy went into the other one, and the
    // rest of the changes waits for a second page. The removal comes in between.
    "removed calendar: device 1 heard that its copy went into the other one, and removes that one",
    script(
      [CALENDAR, EVENT],
      0,
      [
        add(0),
        add(0, 0, 1),
        sync(0),
        add(1, 0, 1),
        add(1, 1),
        step(1),
        remove(1),
      ],
      { page: 3 },
    ),
    { check: isCalled("calendar name 1") },
  ),
  define(
    // Seed 11136265. The calendar of device 1 went into the one that device 0 added.
    "removed calendar: a copy went into it, and device 1 signs out before it hears",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        backUpServer,
        join(0, "add"),
        sync(0),
        join(1, "add"),
        restoreServer,
        join(1, "add"),
        join(0, "doNotAdd"),
        add(0),
        sync(0),
        sync(1),
        remove(0),
        sync(0),
        leave,
      ],
      { signedIn: false },
    ),
    { accepts: ["removedCalendar"], check: isGone },
  ),
  define(
    // Seed 14004244. Device 2 shows the calendar of device 1, with the same address
    // and the same values as the one of device 0, which nobody else ever had.
    "removed calendar: one was never sent, and device 2 signs out with another copy",
    script(
      [CALENDAR],
      0,
      [
        restoreServer,
        add(1),
        sync(1),
        sync(2),
        remove(1),
        sync(1),
        add(0),
        remove(0),
        { a: "signOut", d: 2, mode: "remove" },
      ],
      { devices: 3 },
    ),
    { check: isGone },
  ),
]
