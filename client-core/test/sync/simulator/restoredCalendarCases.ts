import {
  add,
  addAgain,
  backUpServer,
  CALENDAR,
  type Case,
  calendarName,
  clone,
  define,
  demand,
  holds,
  loseCalendar,
  ofKind,
  remove,
  restoreServer,
  script,
  step,
  sync,
  type,
} from "./cases"
import type { Action } from "./script"
import type { End } from "./world"

// A calendar that was removed and added again since the backup, and then a
// restore of the server: D02, loss 12. The backup has the new calendar, since the
// device had just imported it, and an account that still shows the calendar `OLD`.

const OLD = "calendar name 1"
const calendars = (devices: number, ...actions: readonly Action[]) =>
  script([CALENDAR], 1, actions, { devices })

/** Device 0 replaces the calendar, and the account has the new one. */
const replaced = [
  remove(0),
  add(0),
  backUpServer,
  type(0, "new", calendarName),
  sync(0),
]
/** Device 1 replaces it as well, and says nothing. Device 2 renames the new one. */
const renamedAfter = [
  remove(1),
  add(1),
  type(1, "of device 1", calendarName),
  ...replaced,
  sync(2),
  restoreServer,
  type(2, "after the restore", calendarName),
  sync(2),
]
const hasFirstLink = ({ accounts: [account = []] }: End): void => {
  const found = ofKind(account, "calendar").map((one) => one.calendar?.token)
  demand(found.join() === "token-1", "the calendar of the first link", found)
}
const isGone = holds("calendar")
const isCalled = (name: string) => holds("calendar", { name })

export const RESTORED_CALENDARS: readonly Case[] = [
  define(
    "restored calendar: its removal takes the new one away, and a third copy stays",
    // Seed 81025669 of the simulator of before the real comparison.
    calendars(3, ...renamedAfter, sync(1), sync(0)),
    { accepts: ["restoredCalendar"], check: isCalled("of device 1") },
  ),
  define(
    "restored calendar: its removal takes the new one away, whose device synced before",
    calendars(3, ...renamedAfter, sync(0), sync(1)),
    { accepts: ["restoredCalendar"], check: isCalled("of device 1") },
  ),
  define(
    "restored calendar: a removal from before the restore takes the new one away",
    calendars(2, remove(1), ...replaced, restoreServer, sync(0), sync(1)),
    { accepts: ["restoredCalendar"], check: isGone },
  ),
  define(
    "restored calendar: a removal from after the restore takes the new one away",
    calendars(2, ...replaced, restoreServer, sync(0), remove(1), sync(1)),
    { accepts: ["restoredCalendar"], check: isGone },
  ),
  define(
    "restored calendar: the new one arrives while the other device compares",
    calendars(
      2,
      remove(1),
      ...replaced,
      restoreServer,
      step(1),
      step(1),
      sync(0),
      sync(1),
    ),
    { accepts: ["restoredCalendar"], check: isGone },
  ),
  define(
    "restored calendar: it comes back with its old name",
    calendars(1, ...replaced, restoreServer, sync(0)),
    { accepts: ["restoredCalendar"], check: isCalled(OLD) },
  ),
  define(
    "restored calendar: the device that removed it syncs first, and the new one stays",
    calendars(2, remove(1), ...replaced, restoreServer, sync(1), sync(0)),
    { check: isCalled("new") },
  ),
  define(
    "restored calendar: without a restore, the new one stays",
    calendars(2, remove(1), ...replaced, sync(1), sync(0)),
    { check: isCalled("new") },
  ),
  define(
    "restored calendar: a removal that the account had before the restore takes nothing away",
    calendars(
      2,
      remove(0),
      add(0),
      backUpServer,
      remove(1),
      sync(1),
      type(0, "new", calendarName),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
    ),
    { accepts: ["restoredCalendar"], check: isCalled(OLD) },
  ),
  define(
    "restored calendar: the answer was lost, and another device gave the new one back first",
    calendars(
      2,
      remove(0),
      add(0),
      backUpServer,
      type(0, "new", calendarName),
      step(0, "loseAnswer"),
      sync(1),
      restoreServer,
      sync(1),
      sync(0),
    ),
    { accepts: ["restoredCalendar"], check: isCalled("new") },
  ),
  define(
    // Seed 1000997. The restore brings the calendar of the first link back, and
    // takes the one that the student had added again on the copy.
    "restored calendar: the device that signs in after the restore still has the first link",
    script(
      [CALENDAR],
      1,
      [
        clone(0),
        loseCalendar,
        addAgain(2),
        {
          a: "signIn",
          d: 0,
          account: 0,
          choice: "add",
          under: restoreServer,
        },
      ],
      { signedIn: false },
    ),
    { check: hasFirstLink },
  ),
]
