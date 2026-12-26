import {
  add,
  all,
  backUpServer,
  CALENDAR,
  calendarColor,
  calendarName,
  type Case,
  define,
  demand,
  EVENT,
  holds,
  remove,
  restoreServer,
  script,
  signIn,
  slow,
  step,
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
const loseAll: Action = { ...lose, several: true }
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

// The account refused a calendar that the server had lost, and a restore brings
// that calendar back. The device does not send it again by itself (D05): it
// stays there, listed as not in the account, until the student changes it.

const older: Action = { a: "restoreServer", back: 1 }
/** Every device is signed in, and phone 0 adds the calendar. */
const signedIn = (devices: number, ...actions: readonly Action[]) =>
  script([CALENDAR, EVENT], 0, actions, { devices })
const lostThenBack = [add(0), backUpServer, lose, sync(0), restoreServer]
/** It is on phone 0 only, and the student reads there that it is not synced. */
const isOnlyOnPhone0 = (end: End) => {
  const isCalendar = (one: { kind: string }) => one.kind === "calendar"
  const held = end.devices.map(({ records }) => records.filter(isCalendar))
  const names = held.map((list) => list.length).join()
  demand(/^1(,0)*$/.test(names), "the calendar on phone 0 only", held)
  demand(
    !(end.accounts[0] ?? []).some(isCalendar),
    "no calendar in the account",
    end.accounts,
  )
  const why = refusedOn(end, 0).map(({ refused }) => refused[0]?.reason)
  demand(
    why.includes("calendar_not_found"),
    "the calendar listed as not in the account",
    refusedOn(end, 0),
  )
}
/** How many times the devices sent the calendar with its link. */
const isSent = (times: number) => (end: End) => {
  const sent = end.requests.flatMap(({ request }) =>
    (request.changes ?? []).filter((change) => "link" in change),
  )
  demand(sent.length === times, `the link sent ${times} times`, sent)
}

const calendarsOf = ({ accounts, devices }: End) =>
  [...accounts, ...devices.map(({ records }) => records)]
    .flat()
    .filter(({ kind }) => kind === "calendar")
/** The student reads on each phone that this calendar no longer exists. */
const hasNoCalendar = (end: End) =>
  demand(
    calendarsOf(end).every(({ calendar }) => !calendar),
    "a subscription without a calendar everywhere",
    calendarsOf(end),
  )
const isWithCalendar = (end: End) =>
  demand(
    calendarsOf(end).every(({ calendar }) => calendar),
    "a calendar everywhere",
    calendarsOf(end),
  )
/** Phone 1 adds it again, and the server loses that calendar too before it knows. */
export const againThenBack = (...more: readonly Action[]) =>
  signedIn(
    2,
    add(0),
    sync(0),
    sync(1),
    loseAll,
    addAgain(1),
    backUpServer,
    loseAll,
    sync(1),
    restoreServer,
    sync(1),
    ...more,
  )

/**
 * Phone 1 never had the link of a calendar that the server lost, and nobody else
 * gives it after the restore. Then phone 0 adds it again.
 */
const withoutLink = (since: readonly Action[] = []) => [
  add(0),
  sync(0),
  lose,
  sync(1),
  restoreServer,
  sync(1),
  addAgain(0),
  ...since,
]
const VISIBLE = 1
const hide: Action = { a: "edit", d: 1, kind: 0, n: 0, field: VISIBLE }
/** The updated app reads the whole account before it sends anything. */
const beforeUpdate = (...since: readonly Action[]) =>
  script(
    [CALENDAR],
    0,
    [signIn(1), signIn(0), backUpServer, ...withoutLink(), ...since],
    { signedIn: false, oldApp: true },
  )
const ON_THE_OTHER = "typed on 2"
const removedCopy = (...others: readonly Action[]) =>
  signedIn(
    3,
    backUpServer,
    add(0),
    sync(0),
    sync(1),
    restoreServer,
    add(2),
    name(2, ON_THE_OTHER),
    name(1, "typed on 1"),
    ...others,
    sync(0),
    remove(0, 0, 0),
    sync(0),
    sync(1),
    sync(2),
    sync(0),
  )
const isHidden = all(nothingRefused, holds("calendar", { visible: false }))

/**
 * Seed 62148164. A complete download brings the calendar while the change of the
 * student waits. "The device drops its refusal as soon as the account sends that
 * calendar" (`design.md`).
 */
export const WITHOUT_LINK: readonly Case[] = [
  define(
    "refused calendar: changed without its link, then the app is updated",
    beforeUpdate(hide),
    { check: isHidden },
  ),
  define(
    "refused calendar: changed without its link, while the account is read after a restore",
    script([CALENDAR], 0, [
      ...withoutLink([sync(0), backUpServer]),
      restoreServer,
      step(1),
      hide,
      sync(1),
    ]),
    { check: isHidden },
  ),
  define(
    "refused calendar: changed without its link, while the app reads the account",
    script([CALENDAR], 0, [...withoutLink([sync(0)]), slow(1, 1, 0, VISIBLE)]),
    { check: isHidden },
  ),
  // Beside it: a phone that has a link of its own keeps it (D02, 7).
  define(
    "refused calendar: added again on both phones, then the app is updated",
    beforeUpdate(sync(0), addAgain(1), hide),
    { accepts: ["secondLink"], check: isHidden },
  ),
  define(
    "refused calendar: lost once more, and only the updated app has a new link",
    beforeUpdate(sync(0), loseAll, addAgain(1), hide),
    { check: all(isHidden, isWithCalendar) },
  ),
]

export const REFUSED_THEN_RESTORED: readonly Case[] = [
  // `--calendars`, seed 71007150.
  define(
    "lost calendar: added again when the server had lost it twice, then a restore",
    againThenBack(sync(0)),
    { check: hasNoCalendar },
  ),
  define(
    "lost calendar: the same, and the student adds it once more",
    againThenBack(addAgain(1), sync(1), sync(0)),
    { check: all(nothingRefused, isWithCalendar) },
  ),
  define(
    "refused calendar: a restore brings it back, and it stays on its device",
    signedIn(1, ...lostThenBack, sync(0), sync(0)),
    { check: all(isOnlyOnPhone0, isSent(1)) },
  ),
  define(
    "refused calendar: a restore brings it back, with a second device",
    signedIn(2, ...lostThenBack, sync(1), sync(0), sync(1)),
    { check: all(isOnlyOnPhone0, isSent(1)) },
  ),
  define(
    "refused calendar: an older backup first, then the one that has it",
    signedIn(
      1,
      backUpServer,
      add(0),
      backUpServer,
      older,
      sync(0),
      restoreServer,
      sync(0),
    ),
    { check: isOnlyOnPhone0 },
  ),
  define(
    "refused calendar: renamed while it was refused, then a restore",
    signedIn(
      1,
      add(0),
      backUpServer,
      lose,
      sync(0),
      name(0, "typed while refused"),
      restoreServer,
      sync(0),
    ),
    { check: isCalled("typed while refused") },
  ),
  define(
    "refused calendar: a change after the restore brings it, with its event",
    signedIn(
      2,
      add(0),
      add(0, EVENT),
      backUpServer,
      lose,
      sync(0),
      restoreServer,
      sync(0),
      name(0, "typed later"),
      sync(0),
      sync(1),
    ),
    {
      check: all(
        isCalled("typed later"),
        ({ accounts: [account = []], devices }) =>
          demand(
            [account, ...devices.map(({ records }) => records)].every((list) =>
              list.some(({ kind }) => kind === "personalEvent"),
            ),
            "its event in the account and on both phones",
            account,
          ),
      ),
    },
  ),
  define(
    "refused calendar: the backup has it no more either, and it is sent once",
    signedIn(1, add(0), lose, backUpServer, sync(0), restoreServer, sync(0)),
    { check: all(isOnlyOnPhone0, isSent(1)) },
  ),
  // Phone 0 imports the same school link anew. Phone 1 adds the old calendar
  // again, and the account keeps the one of phone 0.
  define(
    "refused calendar: another copy stays, and a colour typed before goes to it",
    signedIn(
      2,
      backUpServer,
      add(0),
      sync(0),
      sync(1),
      type(0, "#111111", calendarColor),
      restoreServer,
      add(0),
      addAgain(1),
      sync(0),
      sync(1),
      sync(0),
    ),
    {
      check: all(nothingRefused, holds("calendar", { color: "#111111" })),
    },
  ),
  // Phone 0 and phone 1 have the calendar that the restore took, and phone 2 imports
  // the same school link anew. The account refuses the first one, so phone 0 shows two
  // copies. It removes that one: a name typed there goes with it, and the other stays
  // with its own ("one of two copies of a calendar that the student removed", D02).
  define(
    "refused calendar: the student removes that copy, and a name typed later in it goes too",
    removedCopy(sync(2)),
    { accepts: ["duplicate"], check: isCalled(ON_THE_OTHER) },
  ),
  define(
    "refused calendar: the student removes that copy, and the other keeps its later name",
    removedCopy(sync(2), name(2, "later on 2")),
    { accepts: ["duplicate"], check: isCalled("later on 2") },
  ),
]
