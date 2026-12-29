import type { AnyChange, Fields, Json } from "../../../src/sync/contract"
import {
  add,
  all,
  backUpServer,
  bringBack,
  bringBackText,
  canRead,
  type Case,
  clone,
  define,
  demand,
  downgrade,
  edit,
  EVENT,
  offersNothing,
  remove,
  restoreServer,
  script,
  signIn,
  signOut,
  step,
  sync,
  TASK,
  tooLong,
  type,
  typeDuringAnswer,
  undo,
  upgrade,
} from "./cases"
import type { Action, Script } from "./script"
import {
  changedDateOf,
  CHANGED_DATE,
  DATE_MARK,
  DAYS,
  REPEATS_CHANGED_DATE,
  REPEATS_PLAIN_EVENT,
  SERIES,
} from "./series"
import { toText } from "./toText"
import type { End } from "./world"

// Repeating events, as plain records: a series, the events that replace some of its
// dates, and the marks that hide them. The kinds of these scripts, in this order.
const [series, changed, mark, event, task] = [0, 1, 2, 3, 4]
const KINDS = [SERIES, CHANGED_DATE, DATE_MARK, EVENT, TASK]

/** The fields of `KIND_CHOICES`. */
const [rule, seriesTitle] = [0, 1]
const [title, place] = [0, 1]
/** An app that does not show the rule begins with the title. */
const shownTitle = 0
const hidden = 0
/** The number of `add` that picks each of the `DAYS`. */
const [first, second] = [0, 2]
const dayOf = (n: number) => DAYS[n / 2] ?? ""
/** For a series, the number that cuts it from this date: one more adds another. */
const cutAt = (n: number) => (n === first ? 0 : 3)

/** Every device has a series, and the event that replaces its first date. */
const both = 2
const devices = (
  actions: readonly Action[],
  shared: number = both,
  more?: Partial<Script>,
) => script(KINDS, shared, actions, more)
const syncAll = [sync(0), sync(1), sync(0)]
/** Device 1 has the version from before, or the first one that stores all this. */
const isOld = { oldApp: true }
const bringClosedBack = (d: number): Action => ({
  a: "restoreOffer",
  d,
  n: 0,
  closed: true,
})
const toFirst: Action = { a: "upgrade", d: 1, first: true }
/** Only device 1 is left with what the backup does not have. */
export const goneAfter = (...actions: readonly Action[]): readonly Action[] => [
  ...actions,
  sync(0),
  sync(1),
  { a: "signOut", d: 0, mode: "remove", online: true },
  restoreServer,
]

// --- What is there at the end ------------------------------------------------

export const every =
  (...checks: readonly ((end: End) => void)[]) =>
  (end: End) => {
    for (const check of checks) check(end)
  }
export const itemsOf = ({ accounts: [account = []] }: End, kind: string) =>
  account.filter((one) => one.kind === kind)
const isSet = (value: Json | undefined) => value !== undefined && value !== null

/** How many series, events in the place of a date, and marks that hide one. */
export const counts =
  (allSeries: number, allChanged: number, allHidden: number) => (end: End) => {
    const events = itemsOf(end, "personalEvent")
    const found = [
      events.filter(({ fields }) => isSet(fields.repeat)).length,
      events.filter(({ fields }) => isSet(fields.partOf)).length,
      itemsOf(end, "dateMark").filter(({ fields }) => fields.hidden).length,
    ]
    const wanted = [allSeries, allChanged, allHidden]
    demand(
      JSON.stringify(found) === JSON.stringify(wanted),
      `${wanted.join(", ")} series, changed dates and hidden ones`,
      found,
    )
  }
export const changesOf = (
  { requests }: End,
  device: number,
): readonly AnyChange[] =>
  requests
    .filter((one) => one.device === device)
    .flatMap(({ request }) => request.changes)
const names = ({ kind, set = {} }: AnyChange) =>
  kind === "dateMark" || "repeat" in set || "partOf" in set
const saysNothing =
  (device: number) =>
  (end: End): void => {
    const said = changesOf(end, device)
    demand(said.length === 0, `nothing sent by device ${device}`, said)
  }
/** Each part begins on its date, and has the rule and the end of the first one (D03). */
const areParts =
  (...days: readonly string[]) =>
  (end: End): void => {
    const all = itemsOf(end, "personalEvent").filter(({ fields }) =>
      isSet(fields.repeat),
    )
    const first = all.find(({ fields }) => !isSet(fields.partOf))
    const parts = all
      .filter((one) => one !== first)
      .map(({ fields: { partOf, repeat } }) => ({ partOf, repeat }))
    const wanted = days.map((day) => ({
      partOf: { event: first?.record, day },
      repeat: { ...(first?.fields.repeat as object), from: day },
    }))
    const inOrder = (some: readonly object[]) =>
      toText(some.map(toText).toSorted())
    demand(inOrder(parts) === inOrder(wanted), toText(wanted), parts)
  }
/** What device 1 kept went back to the account, and as a repair. */
const isGivenBack = (end: End): void => {
  const given = changesOf(end, 1).filter(names)
  demand(given.length > 0, "something given back by device 1", given)
  demand(
    given.every(({ at }) => at === null),
    "repairs only",
    given,
  )
}
/** The last value that a student typed in this field is the one that stays. */
const endsAsTyped =
  (device: number, kind: string, field: string) =>
  (end: End): void => {
    const last = changesOf(end, device)
      .filter(({ at, set = {} }) => at !== null && isSet(set[field]))
      .at(-1)
    const typed = last?.set?.[field]
    const found = itemsOf(end, kind).find(
      ({ record }) => record === last?.record,
    )?.fields[field]
    demand(
      typed !== undefined && toText(found) === toText(typed),
      `${field} as device ${device} typed it, ${JSON.stringify(typed)}`,
      found,
    )
  }
/** The line says what the account no longer has, with the rule. */
const isOffered = ({ devices: all }: End): void => {
  const offers = all.flatMap((one) => one.offers)
  demand(
    offers.some(({ fields }) => isSet(fields.repeat)),
    "a series offered back with its rule",
    offers,
  )
}
const hasNoRefusal = ({ devices: all }: End): void => {
  const queue = all.flatMap((one) => one.queue)
  demand(queue.length === 0, "nothing left in a queue", queue)
}
const place1: Fields = { title: "the title", location: "the place" }

// --- The scripts ---------------------------------------------------------------

const TOGETHER: readonly Case[] = [
  define(
    "series: two dates hidden on two devices without a network",
    devices([add(0, mark, first), add(1, mark, second), sync(0), sync(1)], 1),
    { check: counts(1, 0, 2) },
  ),
  define(
    "series: the same date hidden on two devices is one mark",
    devices([add(0, mark, first), add(1, mark, first), sync(0), sync(1)], 1),
    {
      check: every(counts(1, 0, 1), (end) => {
        const marks = itemsOf(end, "dateMark")
        demand(marks.length === 1, "one mark", marks)
      }),
    },
  ),
  define(
    "series: a date is hidden, and shown again on the other device",
    devices([
      add(0, mark, second),
      sync(0),
      sync(1),
      edit(1, hidden, mark, 1),
      sync(1),
      sync(0),
    ]),
    { check: counts(1, 1, 1) },
  ),
  define(
    "series: the place and the title of one date, changed on two devices",
    devices([
      type(0, "the place", place, changed),
      type(1, "the title", title, changed),
      sync(1),
      sync(0),
    ]),
    { check: every(counts(1, 1, 1), hasEvents(place1)) },
  ),
  define(
    "series: the same date changed on two devices without a network is one event",
    devices(
      [add(0, changed, first), add(1, changed, first), sync(0), sync(1)],
      1,
    ),
    { check: counts(1, 1, 1) },
  ),
  define(
    "series: a changed date is deleted, and the date stays hidden",
    devices([remove(1, changed), sync(1), sync(0)]),
    { check: counts(1, 0, 1) },
  ),
  define(
    "series: a changed date is deleted, and the same date changed again",
    devices([
      remove(0, changed),
      sync(0),
      sync(1),
      add(1, changed, first),
      sync(1),
      sync(0),
    ]),
    {
      check: every(counts(1, 1, 1), (end) => {
        const [one] = itemsOf(end, "personalEvent").filter(({ fields }) =>
          isSet(fields.partOf),
        )
        const [parent] = itemsOf(end, "personalEvent").filter(({ fields }) =>
          isSet(fields.repeat),
        )
        const computed = changedDateOf({
          event: parent?.record ?? "",
          day: DAYS[0],
        })
        demand(one?.record !== computed, "another id than the deleted one", one)
      }),
    },
  ),
  define(
    "series: a changed date is deleted while its title changes elsewhere",
    devices([
      type(1, "typed", title, changed),
      sync(1),
      remove(0, changed),
      sync(0),
      sync(1),
      bringBack(1),
      sync(1),
      sync(0),
    ]),
    { check: every(counts(1, 1, 1), hasEvents({ title: "typed" })) },
  ),
  ...[
    { when: "from two dates", days: [first, second] },
    { when: "from the same date", days: [first, first] },
  ].map(({ when, days: [here = 0, there = 0] }) =>
    define(
      `series: this event and the following ones, on two devices, ${when}`,
      devices([
        add(0, series, cutAt(here)),
        add(1, series, cutAt(there)),
        ...syncAll,
      ]),
      {
        check: every(counts(3, 3, 1), areParts(dayOf(here), dayOf(there))),
      },
    ),
  ),
  define(
    "series: a changed date starts to repeat, and leaves its family",
    devices([
      add(0, series, REPEATS_CHANGED_DATE),
      type(1, "typed", title, changed),
      ...syncAll,
    ]),
    { check: every(counts(2, 0, 1), hasEvents({ partOf: null })) },
  ),
  define(
    "series: the rule changes on two devices, and the last one stays whole",
    devices([edit(0, rule), edit(1, rule), ...syncAll], 1),
    { check: endsAsTyped(1, "personalEvent", "repeat") },
  ),
  define(
    "series: it stops repeating on one device, and its title changes on the other",
    devices(
      [
        { a: "clear", d: 0, kind: series, n: 0, field: rule },
        type(1, "typed", seriesTitle, series),
        ...syncAll,
      ],
      1,
    ),
    {
      check: every(
        counts(0, 0, 0),
        hasEvents({ title: "typed", repeat: null }),
      ),
    },
  ),
  define(
    "series: deleted while its rule changes elsewhere, so it is offered back with it",
    devices([edit(0, rule), sync(0), remove(1), sync(1), sync(0)]),
    { check: every(counts(0, 1, 1), isOffered) },
  ),
  define(
    "series: deleted while its rule changes elsewhere, and brought back whole",
    devices([
      edit(0, rule),
      sync(0),
      remove(1),
      sync(1),
      bringBack(1),
      sync(1),
      sync(0),
    ]),
    // The series names the family that it began, as its changed date does.
    { check: counts(1, 2, 1) },
  ),
  // The other text has an id of its own in its line, and no device ever had it.
  ...["first", "last"].map((text) =>
    define(
      `series: deleted elsewhere after two texts, and "${text}" is brought back`,
      devices([
        remove(1),
        type(0, "first", seriesTitle),
        step(0, "loseAnswer"),
        type(0, "last", seriesTitle),
        sync(1),
        sync(0),
        bringBackText(0, text),
        sync(0),
        sync(1),
      ]),
      { check: every(counts(1, 2, 1), hasEvents({ title: text })) },
    ),
  ),
  define(
    "series: its task is deleted with it, the changed date and its mark are not",
    devices(
      [add(0, task, 0), sync(0), sync(1), remove(1), sync(1), undo(1), sync(1)],
      both,
    ),
    { check: every(counts(1, 1, 1), hasNoRefusal) },
  ),
  define(
    "series: answers lost and requests twice, in small pages",
    devices(
      [
        add(0, changed, second),
        step(0, "loseAnswer"),
        edit(0, rule),
        step(0, "twice"),
        add(1, mark, second),
        step(1, "loseAnswer"),
        edit(1, hidden, mark, 1),
        ...syncAll,
      ],
      both,
      { page: 2 },
    ),
    { check: every(counts(1, 2, 1), hasNoRefusal) },
  ),
]

/** What the versions without a screen for all this do with it. */
const OLDER_APPS: readonly Case[] = [
  ...[
    // It has no place for `partOf`, so a series that it gives back says no family.
    { app: "the version from before", to: [], named: 1 },
    { app: "the first version that stores them", to: [toFirst], named: 2 },
  ].flatMap(({ app, to, named }) => [
    define(
      `series: ${app} downloads everything again, finds no difference and says nothing`,
      devices(
        [...to, backUpServer, restoreServer, sync(1), sync(1)],
        both,
        isOld,
      ),
      { check: every(counts(1, 1, 1), saysNothing(1)) },
    ),
    define(
      `series: ${app} changes a title, and the rule and the date stay`,
      devices(
        [
          ...to,
          type(1, "typed", shownTitle, series),
          type(1, "typed too", title, changed),
          sync(1),
          sync(0),
        ],
        both,
        isOld,
      ),
      {
        check: every(
          counts(1, 1, 1),
          hasEvents({ title: "typed" }, { title: "typed too" }),
        ),
      },
    ),
    define(
      `series: ${app} deletes a changed date, and the mark still hides it`,
      devices([...to, remove(1, changed), sync(1), sync(0)], both, isOld),
      { check: counts(1, 0, 1) },
    ),
    define(
      `series: ${app} deletes a series and takes it back, with its rule`,
      devices([...to, remove(1), sync(1), undo(1), sync(1)], both, isOld),
      { check: counts(1, 1, 1) },
    ),
    define(
      `series: ${app} deletes a changed date and takes it back, in the place of its date`,
      devices(
        [...to, remove(1, changed), sync(1), undo(1), sync(1)],
        both,
        isOld,
      ),
      { check: counts(1, 1, 1) },
    ),
    define(
      `series: ${app} hears that a changed date left its family, and sends it back whole`,
      devices(
        [
          ...to,
          add(0, series, REPEATS_CHANGED_DATE),
          sync(0),
          sync(1),
          remove(1, series, 1),
          sync(1),
          undo(1),
          sync(1),
        ],
        both,
        isOld,
      ),
      { check: counts(2, 0, 1) },
    ),
    define(
      `series: ${app} gives a series back that was deleted here, with its rule`,
      devices(
        [
          ...to,
          type(1, "typed", shownTitle, series),
          remove(0),
          sync(0),
          sync(1),
          bringBack(1),
          sync(1),
        ],
        both,
        isOld,
      ),
      { check: every(counts(1, named, 1), hasEvents({ title: "typed" })) },
    ),
  ]),
  define(
    "series: after a restore, the first version that stores them gives everything back",
    devices(
      [
        toFirst,
        ...goneAfter(
          add(0, series, 0),
          add(0, changed, first),
          add(0, mark, second),
        ),
        sync(1),
        sync(1),
      ],
      0,
      isOld,
    ),
    { check: every(counts(1, 1, 2), isGivenBack) },
  ),
  define(
    "series: after a restore, it gives back a later rule and a date shown again",
    devices(
      [
        toFirst,
        ...goneAfter(edit(0, rule), edit(0, hidden, mark)),
        sync(1),
        sync(1),
      ],
      both,
      isOld,
    ),
    {
      check: every(
        counts(1, 1, 0),
        isGivenBack,
        endsAsTyped(0, "personalEvent", "repeat"),
      ),
    },
  ),
  define(
    "series: after a restore, the version from before gives back the events, and its update the rest",
    devices(
      [
        // What follows comes in a page of its own, not in a full download.
        add(0, event, 0),
        sync(0),
        sync(1),
        ...goneAfter(
          add(0, series, 0),
          add(0, changed, first),
          add(0, mark, second),
        ),
        sync(1),
        toFirst,
        sync(1),
      ],
      0,
      isOld,
    ),
    { check: counts(1, 1, 2) },
  ),
  define(
    "series: after a restore, the version from before is updated, and its data is removed right after",
    devices(
      [
        ...goneAfter(add(0, series, 0), sync(0), add(0, changed, first)),
        sync(1),
        toFirst,
        sync(1),
        { a: "signOut", d: 1, mode: "remove", online: true },
        signIn(0),
      ],
      0,
      isOld,
    ),
    { check: counts(1, 1, 1) },
  ),
  define(
    "series: a cleared rule waits on the version from before, and the event is deleted",
    devices(
      [
        add(0, event),
        sync(0),
        sync(1),
        backUpServer,
        add(0, series, REPEATS_PLAIN_EVENT),
        sync(0),
        { a: "clear", d: 0, kind: series, n: 0, field: rule },
        sync(0),
        sync(1),
        { a: "signOut", d: 0, mode: "remove", online: true },
        restoreServer,
        sync(1),
        signIn(0),
        sync(0),
        remove(0, event),
        sync(0),
        upgrade(1),
        sync(1),
      ],
      0,
      isOld,
    ),
    { check: all(counts(0, 0, 0), offersNothing(1)) },
  ),
  define(
    "series: a text comes back beside another one, and the student removes the data",
    devices(
      [
        add(0, series, first + 1),
        add(0, changed, first),
        sync(0),
        sync(1),
        type(0, "asked", title, changed),
        sync(0),
        remove(1, event, 1),
        sync(1),
        sync(0),
        bringBack(0),
        sync(0),
        type(0, "other", title, changed),
        sync(0),
        sync(1),
        bringClosedBack(1),
        { a: "signOut", d: 1, mode: "remove", online: false },
      ],
      0,
      isOld,
    ),
  ),
  // The version from before counts the name of the series in the id of a text that
  // comes back beside another one, and the next version does not. Another device wrote
  // over that text first.
  ...[true, false].map((isFirst) =>
    define(
      `series: a text comes back beside another one, and the ${isFirst ? "storing" : "newest"} version sends it`,
      devices(
        [
          add(0, series, first + 1),
          add(0, changed, first),
          sync(0),
          sync(1),
          sync(2),
          downgrade(2),
          type(0, "asked", title, changed),
          sync(0),
          remove(1, event, 1),
          sync(1),
          sync(2),
          sync(0),
          bringBack(0),
          sync(0),
          type(0, "other", title, changed),
          sync(0),
          sync(1),
          sync(2),
          bringClosedBack(2),
          sync(2),
          sync(0),
          { ...type(0, "written over", title, changed), n: 1 },
          sync(0),
          bringClosedBack(1),
          isFirst ? toFirst : upgrade(1),
          sync(1),
        ],
        0,
        { ...isOld, devices: 3 },
      ),
      { check: canRead(1, "asked") },
    ),
  ),
  // The event came back on device 2, and device 1 has it already. Only its task was
  // missing here.
  define(
    "series: a task comes back beside another one, and its event is in the account",
    devices(
      [
        add(0, series, first + 1),
        add(0, changed, first),
        add(0, task, 1),
        sync(0),
        sync(1),
        sync(2),
        downgrade(2),
        type(0, "asked", title, changed),
        type(0, "asked of the task", title, task),
        sync(0),
        remove(1, event, 1),
        sync(1),
        sync(2),
        sync(0),
        bringBack(0),
        sync(0),
        type(0, "other", title, changed),
        sync(0),
        sync(1),
        sync(2),
        bringClosedBack(2),
        sync(2),
        sync(0),
        remove(0, task),
        sync(0),
        sync(1),
        { ...type(0, "written over", title, changed), n: 1 },
        sync(0),
        bringClosedBack(1),
        toFirst,
        sync(1),
      ],
      0,
      { ...isOld, devices: 3 },
    ),
  ),
  define(
    "series: after a restore, the version of today gives back the rule of an event that is there",
    devices(
      [
        add(0, event),
        sync(0),
        sync(1),
        backUpServer,
        ...goneAfter(add(0, series, REPEATS_PLAIN_EVENT)),
        sync(1),
        signIn(0),
      ],
      0,
    ),
    { check: counts(1, 0, 0) },
  ),
  define(
    "series: after a restore, the version from before takes an earlier rule from the account",
    devices(
      [...goneAfter(edit(0, rule), edit(0, hidden, mark)), sync(1)],
      both,
      isOld,
    ),
    { accepts: ["oldApp"], check: counts(1, 1, 1) },
  ),
]

/** Taken back over the air while repairs wait, then updated again. */
const thereAndBack = (update: Action): readonly Action[] => [
  // It heard of the restore, compared its data, and its repairs have not left.
  step(1),
  step(1),
  downgrade(1),
  type(1, "typed since", shownTitle, series),
  sync(1),
  update,
  sync(1),
]
/** The version from before sent what it knows, while the rest waited. */
const goesOn = ({ requests }: End): void => {
  const isFirst = (test: (change: AnyChange) => boolean) =>
    requests.findIndex(
      ({ device, request }) => device === 1 && request.changes.some(test),
    )
  const typed = isFirst(({ set = {} }) => set.title === "typed since")
  const waited = isFirst(({ kind }) => kind === "dateMark")
  demand(
    typed !== -1 && typed < waited,
    "the title sent before the mark that waited",
    [typed, waited],
  )
}
/**
 * Seed 449781233: after a restore, the version from before gives a part of a series back to
 * the account as an event of one date. The part is deleted, and comes back from the line of
 * the device that had it whole.
 */
const isPartBack = (end: End) => {
  const events = itemsOf(end, "personalEvent")
  const [parent] = events.filter(({ fields }) => !fields.partOf)
  const part = events.find(({ fields }) => fields.repeat && fields.partOf)
  const partOf = { event: parent?.record ?? null, day: "2026-10-08" }
  demand(
    toText(part?.fields.partOf ?? null) === toText(partOf),
    "a part of the first series",
    events,
  )
}
const PART_BACK = define(
  "series: a part comes back after a restore and the version from before, in the family that it had",
  script(
    [SERIES],
    0,
    [
      add(0, 0, 4),
      add(0, 0, 0),
      sync(0),
      sync(1),
      restoreServer,
      sync(1),
      toFirst,
      remove(0, 0, 1),
      sync(0),
      sync(1),
      { a: "restoreOffer", d: 1, n: 0 },
      ...syncAll,
    ],
    isOld,
  ),
  { check: isPartBack },
)
/** A changed date does not repeat, and says so: both fields are always together. */
const isDateBack = (end: End) => {
  const events = itemsOf(end, "personalEvent")
  demand(
    events.some(({ fields }) => fields.partOf && fields.repeat === null),
    "a changed date that says that it does not repeat",
    events,
  )
}
const DATE_BACK = define(
  "series: a changed date comes back on the version from before after a restore, and says that it does not repeat",
  devices(
    [
      add(0, series, 0),
      add(0, changed, first),
      sync(0),
      sync(1),
      restoreServer,
      sync(1),
      remove(0, changed, 0),
      sync(0),
      sync(1),
      { a: "restoreOffer", d: 1, n: 0 },
      sync(1),
      toFirst,
      ...syncAll,
    ],
    0,
    isOld,
  ),
  { check: isDateBack },
)

const REPAIRS: readonly Case[] = [
  PART_BACK,
  DATE_BACK,
  ...[
    { again: "the same version", update: toFirst },
    { again: "a newer one", update: upgrade(1) },
  ].flatMap(({ again, update }) => [
    define(
      `series: updated, taken back while whole items wait to be given back, then ${again}`,
      devices(
        [
          toFirst,
          ...goneAfter(
            add(0, series, 0),
            add(0, changed, first),
            add(0, mark, second),
          ),
          ...thereAndBack(update),
        ],
        0,
        isOld,
      ),
      {
        check: every(
          counts(1, 1, 2),
          hasEvents({ title: "typed since" }),
          hasNoRefusal,
          goesOn,
        ),
      },
    ),
    define(
      `series: updated, taken back while a rule and a mark wait to be given back, then ${again}`,
      devices(
        [
          toFirst,
          ...goneAfter(edit(0, rule), edit(0, hidden, mark)),
          ...thereAndBack(update),
        ],
        both,
        isOld,
      ),
      {
        check: every(
          counts(1, 1, 0),
          hasEvents({ title: "typed since" }),
          endsAsTyped(0, "personalEvent", "repeat"),
          hasNoRefusal,
          goesOn,
        ),
      },
    ),
  ]),
  ...[
    { order: "arrives first", syncs: [sync(1), sync(0), sync(1)] },
    { order: "arrives last", syncs: [sync(0), sync(1), sync(0)] },
  ].flatMap(({ order, syncs }) => [
    define(
      `series: a rule given back loses to a rule typed elsewhere, when it ${order}`,
      devices(
        [
          toFirst,
          edit(0, rule),
          sync(0),
          sync(1),
          edit(0, rule),
          restoreServer,
          ...syncs,
        ],
        both,
        isOld,
      ),
      { check: endsAsTyped(0, "personalEvent", "repeat") },
    ),
    define(
      `series: a mark given back loses to one changed elsewhere, when it ${order}`,
      devices(
        [
          toFirst,
          edit(0, hidden, mark),
          sync(0),
          sync(1),
          edit(0, hidden, mark),
          restoreServer,
          ...syncs,
        ],
        both,
        isOld,
      ),
      { check: endsAsTyped(0, "dateMark", "hidden") },
    ),
  ]),
]

/**
 * A restore erases the account, and device 0 starts it again. All that device 1 has
 * more is a mark.
 */
const oneMarkMore = (...actions: readonly Action[]) =>
  devices(
    [
      add(0, series, 0),
      signIn(0),
      sync(0),
      signIn(1),
      sync(1),
      { a: "signOut", d: 0, mode: "keep" },
      add(1, mark, first),
      ...actions,
      restoreServer,
      signIn(0),
      sync(0),
      sync(1),
      signIn(1),
      sync(1),
    ],
    0,
    { signedIn: false },
  )

/**
 * Device 1 has a series of the first account, and joins the second one. The version
 * from before sends its events without their rule, and keeps the rule.
 */
const inBoth = (...actions: readonly Action[]) =>
  devices(actions, both, { ...isOld, accounts: 2 })
const joinSecond: readonly Action[] = [
  { a: "signOut", d: 1, mode: "ended" },
  signIn(1, 1),
  sync(1),
]
const toSecond = (...more: readonly Action[]) => inBoth(...joinSecond, ...more)
const inSecond =
  (check: (end: End) => void) =>
  (end: End): void => {
    check({ ...end, accounts: end.accounts.slice(1) })
  }

/**
 * Device 0 has a copy set aside already. Signed out, it changes the rule, makes the
 * changed date a series of its own and shows the hidden date again. It then joins the
 * account that has all three as they were, and no second copy is made.
 */
const joinsWithoutCopy = (choice: "add" | "doNotAdd") =>
  devices(
    [
      signOut(1),
      signIn(1, 1),
      sync(1),
      signOut(0),
      signIn(0, 1),
      sync(0),
      signOut(0),
      edit(0, rule, series),
      add(0, series, REPEATS_CHANGED_DATE),
      edit(0, hidden, mark),
      signIn(0, 0, choice),
      sync(0),
    ],
    both,
    { accounts: 2 },
  )

const MARK_ALONE = define(
  "series: a device joins with a hidden date that the account lacks, without a question",
  oneMarkMore(),
  { check: counts(1, 0, 1) },
)
const JOINING: readonly Case[] = [
  define(
    "series: what a joining erases of a series, and no copy holds, is on the sheet, and [Add]",
    joinsWithoutCopy("add"),
    // The account says that the changed date does not repeat, so its new rule goes.
    { accepts: ["joined"], check: counts(1, 1, 1) },
  ),
  define(
    "series: what a joining erases of a series, and no copy holds, refused",
    joinsWithoutCopy("doNotAdd"),
    { accepts: ["joined"], check: counts(1, 1, 1) },
  ),
  MARK_ALONE,
  define(
    "series: a device joins with a date shown again, and there is nothing to ask",
    oneMarkMore(edit(1, hidden, mark)),
    { check: counts(1, 0, 0) },
  ),
  define(
    "series: a device joins an account with a series, its changed date and its marks",
    devices(
      [
        add(0, series, 0),
        add(0, changed, first),
        add(0, mark, second),
        signIn(0),
        sync(0),
        signIn(1),
        sync(1),
      ],
      0,
      { signedIn: false },
    ),
    { check: counts(1, 1, 2) },
  ),
  define(
    // Seed 807794. The first series is deleted, and the next one takes a rule from
    // before its own day: the date before that day is an event of its own, and counts.
    "series: a device joins with a date from before the day of its series",
    devices(
      [
        add(0, series),
        add(0, series, cutAt(second)),
        remove(0, series),
        edit(0, rule),
        add(0, changed, first),
        signIn(0),
        sync(0),
      ],
      0,
      { signedIn: false },
    ),
    // Beside the two events of the family, which both name their day.
    { check: counts(1, 2, 1) },
  ),
  define(
    "series: the version from before joins another account, and its update brings the rule and the mark",
    toSecond(signOut(1), signIn(1, 1), toFirst, sync(1)),
    { check: every(counts(1, 1, 1), inSecond(counts(1, 1, 1))) },
  ),
  ...[
    // The student is told that the second account does not have the rule.
    {
      when: "before its update",
      to: [],
      inTheSecond: counts(0, 0, 0),
    },
    // The same format: this update compares nothing.
    {
      when: "right after its update",
      to: [toFirst],
      inTheSecond: counts(1, 1, 1),
    },
  ].map(({ when, to, inTheSecond }) =>
    define(
      `series: the version from before joins another account, and its data is removed ${when}`,
      toSecond(...to, { a: "signOut", d: 1, mode: "remove", online: true }),
      { check: every(counts(1, 1, 1), inSecond(inTheSecond)) },
    ),
  ),
  define(
    "series: the version from before joins an account where the date shows again, and says nothing of it",
    devices(
      [
        { a: "signOut", d: 0, mode: "ended" },
        signIn(0, 1),
        edit(0, hidden, mark),
        sync(0),
        { a: "signOut", d: 1, mode: "ended" },
        signIn(1, 1),
        sync(1),
      ],
      both,
      { ...isOld, accounts: 2 },
    ),
    { check: every(counts(1, 1, 1), inSecond(counts(1, 1, 0))) },
  ),
]

/**
 * Every way that a creation ends, with a series that is deleted and taken back. Until
 * the account has it, whoever brings the series says its rule.
 */
const CREATIONS = [
  {
    app: "the version from before",
    oldApp: true,
    shown: shownTitle,
    bug: "ruleNotSaidAgain",
  },
  {
    app: "the version that shows them",
    oldApp: false,
    shown: seriesTitle,
    bug: "newRuleNotSaidAgain",
  },
].map(({ app, oldApp, shown, bug }) => {
  const takesBack = (
    how: string,
    actions: readonly Action[],
    options: Parameters<typeof define>[2] = { check: counts(1, 0, 0) },
  ) =>
    define(
      `series: ${app} takes a series back, ${how}`,
      devices([remove(1), sync(1), undo(1), ...actions], 1, { oldApp }),
      options,
    )
  return {
    bug,
    corrected: [
      takesBack("and corrects the title that was refused", [
        tooLong(1),
        sync(1),
        type(1, "good", shown),
        sync(1),
      ]),
      takesBack("and corrects the title during the request that refuses it", [
        tooLong(1),
        typeDuringAnswer(1, "good", shown),
        sync(1),
      ]),
    ],
    /** The account has the series by then: the same change comes again. */
    lost: takesBack("and the answer is lost", [
      step(1, "loseAnswer"),
      type(1, "typed since", shown),
      sync(1),
    ]),
    others: [
      takesBack(
        "and leaves the title that was refused",
        [tooLong(1), sync(1), sync(1), sync(0)],
        {
          check: counts(0, 0, 0),
        },
      ),
      takesBack("and the request comes twice", [step(1, "twice"), sync(1)]),
      takesBack("and a copy of the device brings it first", [
        clone(1),
        sync(2),
        sync(1),
      ]),
    ],
  }
})

/**
 * The version from before creates a whole item, with a rule that it does not know. In a
 * second account it gives the same item back as a repair, and may not name the rule. A
 * changed date would be found there whatever the judge says of the series, so these
 * scripts have none.
 */
const CREATED_THEN_GIVEN: readonly Case[] = [
  {
    how: "an undo",
    actions: [remove(1), sync(1), undo(1), sync(1)],
  },
  {
    how: "a series brought back",
    actions: [
      type(1, "typed", shownTitle, series),
      remove(0),
      sync(0),
      sync(1),
      bringBack(1),
      sync(1),
    ],
  },
  {
    how: "a creation that waited when the app was taken back",
    actions: [toFirst, remove(1), sync(1), undo(1), downgrade(1), sync(1)],
  },
].map(({ how, actions }) =>
  define(
    `series: after ${how}, the version from before joins another account, and does not name the rule there`,
    devices([...actions, ...joinSecond], 1, { ...isOld, accounts: 2 }),
    { check: every(counts(1, 0, 0), inSecond(counts(1, 0, 0))) },
  ),
)
/** Both bring a changed date back. Only device 0 had made it repeat, and it syncs last. */
const BACK_WITH_A_RULE = define(
  "series: both devices bring a changed date back, and only the last one had a rule",
  devices([
    type(0, "typed", title, changed),
    sync(0),
    add(0, series, REPEATS_CHANGED_DATE),
    remove(1, changed),
    sync(1),
    sync(0),
    bringBack(1),
    bringBack(0),
    ...[1, 0, 1, 0].map(sync),
  ]),
)

/** Another script may find the same bug: these have to find it. */
export const SERIES_SPOTS = [
  ...CREATED_THEN_GIVEN.map((one) => ({ bug: "unknownInCreation", one })),
  ...CREATIONS.flatMap(({ bug, corrected }) =>
    corrected.map((one) => ({ bug, one })),
  ),
  ...CREATIONS.map(({ lost }) => ({ bug: "ruleNotSaidTwice", one: lost })),
  // Nothing is asked, so nothing else would say that the mark was lost.
  { bug: "marksNotGivenBack", one: MARK_ALONE },
  // Nor would the calendar here: these scripts do not draw one.
  { bug: "ruleNotOffered", one: BACK_WITH_A_RULE },
]

export const SERIES_CASES: readonly Case[] = [
  ...TOGETHER,
  ...OLDER_APPS,
  ...REPAIRS,
  ...JOINING,
  ...CREATIONS.flatMap(({ corrected, lost, others }) => [
    ...corrected,
    lost,
    ...others,
  ]),
  ...CREATED_THEN_GIVEN,
  BACK_WITH_A_RULE,
]

/** Each of these is in one of the events of the account. */
function hasEvents(...expected: readonly Fields[]) {
  return (end: End): void => {
    for (const fields of expected) {
      const events = itemsOf(end, "personalEvent")
      const isFound = events.some((one) =>
        Object.entries(fields).every(
          ([name, value]) => toText(one.fields[name]) === toText(value),
        ),
      )
      demand(isFound, JSON.stringify(fields), events)
    }
  }
}
