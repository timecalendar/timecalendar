import {
  add,
  backUpServer,
  CALENDAR,
  type Case,
  define,
  demand,
  EVENT,
  holds,
  restoreServer,
  script,
  step,
  sync,
  type,
} from "./cases"
import type { Action } from "./script"
import type { End } from "./world"

// Scripts of the last review of the engine. The account fills more than one page,
// so a device holds the first one while its change is sent with the second. And a
// server that is restored gives back a calendar that was added again.

const loseCalendar: Action = { a: "loseCalendar", n: 0, several: true }
const addAgain = (d: number): Action => ({ a: "addAgain", d, n: 0 })
const removeData = (d: number): Action => ({ a: "signOut", mode: "remove", d })
const PAGES = { devices: 2, page: 1 }

const hasCalendars =
  (count: number) =>
  ({ accounts: [account = []] }: End) => {
    const found = account.filter(({ kind }) => kind === "calendar")
    demand(
      found.length === count && found.every(({ calendar }) => calendar),
      `${count} calendars that the server has`,
      found,
    )
  }

export const LATE_PAGES: readonly Case[] = [
  define(
    "late page: an older value does not replace an edit that was just accepted",
    script(
      [EVENT],
      0,
      [
        backUpServer,
        add(0),
        sync(0),
        sync(1),
        type(0, "V2"),
        sync(0),
        add(0),
        sync(0),
        removeData(0),
        type(1, "the last text"),
        step(1),
        step(1),
        restoreServer,
        sync(1),
      ],
      PAGES,
    ),
    {
      check: holds(
        "personalEvent",
        { title: "the last text" },
        { title: "personalEvent title 4" },
      ),
    },
  ),
  define(
    "late page: the page from before a new link does not take the calendar away",
    script(
      [CALENDAR],
      0,
      [
        backUpServer,
        add(0),
        sync(0),
        sync(1),
        loseCalendar,
        type(0, "V2"),
        sync(0),
        add(0, 0, 1),
        sync(0),
        removeData(0),
        addAgain(1),
        step(1),
        step(1),
        restoreServer,
        sync(1),
      ],
      PAGES,
    ),
    { check: hasCalendars(2) },
  ),
]
