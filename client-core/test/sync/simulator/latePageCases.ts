import {
  add,
  backUpServer,
  CALENDAR,
  type Case,
  define,
  demand,
  edit,
  EVENT,
  holds,
  restoreServer,
  script,
  step,
  sync,
  type,
} from "./cases"
import { makeRefused } from "./judge"
import type { Action } from "./script"
import type { End } from "./world"

// Scripts of the last review of the engine. The account fills more than one page,
// so a device holds the first one while its change is sent with the second. And a
// server that is restored gives back a calendar that was added again.

const loseCalendar: Action = { a: "loseCalendar", n: 0, several: true }
const addAgain = (d: number): Action => ({ a: "addAgain", d, n: 0 })
const removeData = (d: number): Action => ({ a: "signOut", mode: "remove", d })
/** Of a calendar. */
const VISIBLE = 1
const COLOR = 2
const PAGES = { devices: 2, page: 1 }
/**
 * For the model only: a change is accepted while a page is still to come. The real
 * server leaves it for the next request, as `isBetweenPages` says of `isSpread`.
 */
const SPREAD = { ...PAGES, isSpread: true }
/** On the real server too, no other calendar fits in its page. */
const LONG_NAME = "A long name ".repeat(40)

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
const nothingRefused = ({ devices }: End) => {
  const refused = devices.flatMap(({ queue }) =>
    queue.filter((row) => row.refused.length > 0),
  )
  demand(refused.length === 0, "nothing refused", refused)
}

/**
 * The restore took the new link too: the account refuses it, and says it once. No
 * request gives two links to one calendar.
 */
const oneCreation = ({ devices, requests }: End) => {
  for (const { request } of requests) {
    const linked = request.changes
      .filter(({ link }) => link !== undefined)
      .map(({ record }) => record)
    demand(
      new Set(linked).size === linked.length,
      "one link for each calendar in a request",
      linked,
    )
  }
  for (const { queue } of devices) {
    const created = queue
      .filter(({ action }) => action === "create")
      .map(({ record }) => record)
    demand(
      new Set(created).size === created.length,
      "one creation for each calendar",
      created,
    )
  }
}

/** The second calendar has no colour. */
const hasColor = ({ accounts: [account = []] }: End) =>
  demand(
    account.some(({ fields, calendar }) => fields?.["color"] && calendar),
    "the colour of the calendar that was added again",
    account,
  )
const both =
  (...checks: readonly ((end: End) => void)[]) =>
  (end: End) => {
    for (const check of checks) check(end)
  }

/** Its name is too long for the account, and waits for the student. */
const onlyNameRefused = ({ devices, accounts: [account = []] }: End) => {
  const [mine] = devices
  const queue = mine?.queue ?? []
  demand(
    queue.length === 1 && queue[0]?.fields.join() === "name",
    "the name alone in the queue",
    queue,
  )
  const here = mine?.records.find(({ record }) => record === queue[0]?.record)
  const there = account.find(({ record }) => record === queue[0]?.record)
  demand(
    Boolean(there?.calendar) &&
      there?.fields["color"] === here?.fields["color"],
    "its link and its colour in the account",
    there,
  )
}

/** The first link is accepted with a later page, and the second one waits. */
const ADDED_TWICE: readonly Action[] = [
  backUpServer,
  add(0, 0, 2),
  { a: "clone", d: 0 },
  sync(0),
  type(0, "Name on 0"),
  sync(0),
  add(0, 0, 1),
  sync(0),
  removeData(0),
  loseCalendar,
  addAgain(2),
  step(2),
  step(2),
  loseCalendar,
  addAgain(2),
]

/** The account took the link and none of its values, on a page still to come. */
const LINK_ACCEPTED_LATE: readonly Action[] = [
  add(0),
  sync(0),
  sync(1),
  loseCalendar,
  sync(0),
  sync(1),
  addAgain(0),
  edit(1, VISIBLE),
  sync(1),
  add(1, 0, 1),
  // It has every calendar: one that is gone after a restore is refused (D05).
  backUpServer,
  sync(1),
  step(0),
  step(0),
]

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
      SPREAD,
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
        // It has every calendar: one that is gone after a restore is refused (D05).
        backUpServer,
        step(1),
        step(1),
        restoreServer,
        sync(1),
      ],
      SPREAD,
    ),
    { check: hasCalendars(2) },
  ),
]

export const PARTS_OF_CREATIONS: readonly Case[] = [
  define(
    "added again: each value of the earlier creation is sent alone",
    script(
      [CALENDAR],
      0,
      [
        backUpServer,
        add(0, 0, 2),
        { a: "clone", d: 0 },
        sync(0),
        type(0, "Name on 0"),
        sync(0),
        add(0, 0, 1),
        sync(0),
        removeData(0),
        loseCalendar,
        addAgain(2),
        step(2),
        step(2),
        restoreServer,
        step(2),
        step(2),
        // Its other values were typed with this one, and wait with it.
        edit(2, VISIBLE),
        addAgain(2),
        sync(2),
      ],
      SPREAD,
    ),
  ),
  define(
    "added again: a creation that wrote nothing sends nothing empty",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        sync(0),
        sync(1),
        loseCalendar,
        sync(0),
        sync(1),
        addAgain(0),
        edit(1, VISIBLE),
        sync(1),
        add(1, 0, 1),
        // It has every calendar: one that is gone after a restore is refused (D05).
        backUpServer,
        sync(1),
        step(0),
        step(0),
        restoreServer,
        step(0),
        step(0),
        addAgain(0),
        sync(0),
      ],
      SPREAD,
    ),
    { check: nothingRefused },
  ),
  define(
    "added again: an empty creation still gives its link to the backup",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        type(0, LONG_NAME),
        sync(0),
        sync(1),
        loseCalendar,
        sync(0),
        sync(1),
        addAgain(0),
        edit(1, VISIBLE),
        sync(1),
        add(1, 0, 1),
        // It has every calendar: one that is gone after a restore is refused (D05).
        backUpServer,
        sync(1),
        step(0),
        step(0),
        restoreServer,
        sync(0),
      ],
      SPREAD,
    ),
    {
      check: both(nothingRefused, hasCalendars(2)),
    },
  ),
  define(
    "added again: an empty creation is over when the backup has the calendar",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        type(0, LONG_NAME),
        sync(0),
        sync(1),
        backUpServer,
        loseCalendar,
        sync(0),
        sync(1),
        addAgain(0),
        edit(1, VISIBLE),
        sync(1),
        add(1, 0, 1),
        sync(1),
        step(0),
        step(0),
        restoreServer,
        sync(0),
      ],
      SPREAD,
    ),
    { accepts: ["restore"], check: both(oneCreation, hasCalendars(1)) },
  ),
  define(
    "added again: the value that goes with the link replaces nothing",
    script(
      [CALENDAR],
      0,
      [
        ...LINK_ACCEPTED_LATE,
        type(1, "Name typed after the backup"),
        sync(1),
        restoreServer,
        sync(0),
        sync(1),
        sync(0),
      ],
      SPREAD,
    ),
    {
      check: both(nothingRefused, hasCalendars(2)),
    },
  ),
  define(
    "added again: a name that is too long holds back neither link nor colour",
    script(
      [CALENDAR],
      0,
      [
        ...LINK_ACCEPTED_LATE.flatMap((action) =>
          action.a === "addAgain"
            ? [type(0, makeRefused(1)), sync(0), action]
            : [action],
        ),
        restoreServer,
        sync(0),
        edit(0, COLOR),
        sync(0),
        sync(1),
      ],
      SPREAD,
    ),
    {
      accepts: ["refused"],
      check: onlyNameRefused,
    },
  ),
  define(
    "a refused name holds back no colour once another device gave the calendar",
    script(
      [CALENDAR],
      0,
      [
        add(0),
        backUpServer,
        sync(0),
        sync(1),
        type(0, makeRefused(1)),
        sync(0),
        edit(0, COLOR),
        sync(0),
        restoreServer,
        sync(0),
        sync(1),
        sync(0),
        edit(0, VISIBLE),
        sync(0),
      ],
      { devices: 2 },
    ),
    { accepts: ["refused"], check: onlyNameRefused },
  ),
  // `--calendars`, seed 487. The first link to arrive in a creation that is taken stays.
  define(
    "a refused name: the link that went with it is not the first to arrive",
    script(
      [CALENDAR],
      0,
      [
        // The first restore empties the account. The second one keeps the new links.
        backUpServer,
        add(0),
        sync(0),
        sync(1),
        restoreServer,
        type(0, makeRefused(1)),
        addAgain(1),
        addAgain(0),
        // It has every calendar: one that is gone after a restore is refused (D05).
        backUpServer,
        sync(1),
        restoreServer,
        sync(0),
        sync(1),
        sync(0),
        edit(0, COLOR),
        sync(0),
      ],
      { devices: 2 },
    ),
    { accepts: ["refused", "secondLink"], check: onlyNameRefused },
  ),
  define(
    "added again: an older edit that a restore sends again keeps its place",
    script(
      [CALENDAR],
      0,
      [
        // It comes on a page before the edit of device 0, which is not read yet.
        add(1, 0, 1),
        backUpServer,
        add(0),
        sync(0),
        sync(1),
        edit(0, VISIBLE),
        step(0),
        edit(1, VISIBLE, 0, 1),
        restoreServer,
        addAgain(0),
        sync(0),
        sync(1),
        sync(0),
      ],
      SPREAD,
    ),
    { check: nothingRefused },
  ),
  define(
    "added again twice: one creation is left after a restore",
    script([CALENDAR], 0, [...ADDED_TWICE, restoreServer, sync(2)], SPREAD),
    { check: oneCreation },
  ),
  define(
    "added again twice: one creation is left when the backup has the calendar",
    script(
      [CALENDAR],
      0,
      [
        add(0, 0, 2),
        { a: "clone", d: 0 },
        sync(0),
        ...ADDED_TWICE.filter(
          (_, rank) => rank !== 1 && rank !== 2 && rank !== 3,
        ),
        restoreServer,
        sync(2),
      ],
      SPREAD,
    ),
    { accepts: ["restore"], check: both(oneCreation, hasColor) },
  ),
]
