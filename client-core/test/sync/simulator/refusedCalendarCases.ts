import {
  add,
  all,
  backUpServer,
  CALENDAR,
  calendarName,
  type Case,
  define,
  demand,
  EVENT,
  holds,
  restoreServer,
  script,
  signIn,
  sync,
  type,
} from "./cases"
import { makeRefused } from "./judge"
import type { Action } from "./script"
import type { End } from "./world"

// The account refused a calendar that the server had lost, and has it later:
// another phone added it again. Phone 1 comes from the backup of phone 0, so the
// calendar has one id on both. Nobody is signed in at the beginning. A sync here
// is a start of the app, which counts the items and compares when they differ:
// `sessions.test.ts` has the app that stays open.

const lose: Action = { a: "loseCalendar", n: 0 }
const addAgain = (d: number): Action => ({ a: "addAgain", d, n: 0 })
const phones = (...actions: readonly Action[]) =>
  script(
    [CALENDAR, EVENT],
    0,
    [add(0), { a: "backUp", d: 0 }, { a: "fromBackup", d: 0 }, ...actions],
    { signedIn: false, devices: 1 },
  )
/** Phone 1 joins, and its calendar is refused. The account has its event only. */
const refused = [lose, signIn(1), add(1, 1), sync(1)]
/** Phone 0 brings the calendar with another link. */
const added = [addAgain(0), signIn(0), sync(0)]
const name = (d: number, value: string) => type(d, value, calendarName)

const refusedOn = ({ devices }: End, d: number) =>
  (devices[d]?.queue ?? []).filter((row) => row.refused.length > 0)
/** The student reads on no phone that something is not in the account. */
const nothingRefused = (end: End) => {
  for (const d of end.devices.keys())
    demand(
      refusedOn(end, d).length === 0,
      `nothing refused on device ${d}`,
      refusedOn(end, d),
    )
}
const isCalled = (value: string) =>
  all(nothingRefused, holds("calendar", { name: value }))

export const REFUSED_CALENDARS: readonly Case[] = [
  define(
    "refused calendar: another phone added it again, and it is said to be in the account",
    phones(...refused, ...added, sync(1)),
    { check: isCalled("calendar name 1") },
  ),
  define(
    "refused calendar: a name typed before the other phone added it again goes to both",
    phones(...refused, name(1, "typed on 1"), sync(1), ...added, sync(1)),
    { check: isCalled("typed on 1") },
  ),
  define(
    "refused calendar: a name typed later on the other phone wins",
    phones(
      ...refused,
      name(1, "typed on 1"),
      sync(1),
      ...added,
      name(0, "later on 0"),
      sync(0),
      sync(1),
    ),
    { check: isCalled("later on 0") },
  ),
  define(
    "refused calendar: phone 1 hears of it by a whole comparison",
    phones(
      ...refused,
      backUpServer,
      name(1, "typed on 1"),
      sync(1),
      restoreServer,
      ...added,
      sync(1),
    ),
    { check: isCalled("typed on 1") },
  ),
  define(
    "refused calendar: phone 1 had nothing in the account until then",
    phones(lose, signIn(1), name(1, "typed on 1"), sync(1), ...added, sync(1)),
    { check: isCalled("typed on 1") },
  ),
  define(
    "refused calendar: too long a name is still refused once the calendar is there",
    phones(...refused, name(1, makeRefused(1)), sync(1), ...added, sync(1)),
    {
      accepts: ["refused"],
      check: (end) => {
        const rows = refusedOn(end, 1).map(({ refused: why }) => why[0]?.reason)
        demand(rows.join() === "too_long", "one name that is too long", rows)
      },
    },
  ),
  define(
    "refused calendar: the account has it, and the server lost it once more",
    phones(...refused, name(1, "typed on 1"), sync(1), ...added, lose, sync(1)),
    { check: isCalled("typed on 1") },
  ),
]
