import { datesBetween, intlClock } from "../../../src/events"
import type { DateOf, Repeat } from "../../../src/events"
import {
  add,
  bringBack,
  type Case,
  define,
  demand,
  EVENT,
  offersNothing,
  remove,
  restoreServer,
  script,
  signIn,
  sync,
  type,
} from "./cases"
import type { Action } from "./script"
import { CHANGED_DATE, DATE_MARK, DAYS, SERIES } from "./series"
import { counts, every, itemsOf } from "./seriesCases"
import type { End } from "./world"

// A series is found whole after it comes back, and after its device joins an account
// (docs/projects/repeating-events/design.md). Every rule gives each day from October 1.

const [series, changed, mark, event] = [0, 1, 2, 3]
const KINDS = [SERIES, CHANGED_DATE, DATE_MARK, EVENT]
/** The fields of a series, and of a changed date. */
const seriesTitle = 1
const title = 0
/** The number of `add` that picks each of the `DAYS`. */
const [first, second, third] = [0, 2, 4]
/** A second part, from the second of the `DAYS`. */
const CUT = 3

/** The dates in the days of the scripts, by name, and the series that shows each. */
function shownDates({ accounts: [account = []] }: End) {
  const read = ({ kind, record, fields }: (typeof account)[number]) => {
    const time = fields?.["time"] as { startsAt: string; endsAt: string }
    const repeat = fields?.["repeat"] as Repeat | null | undefined
    const partOf = fields?.["partOf"] as DateOf | null | undefined
    if (kind !== "personalEvent" || !(repeat || partOf)) return []
    const [startsAt, endsAt] = [new Date(time.startsAt), new Date(time.endsAt)]
    return [{ id: record, time: { startsAt, endsAt }, repeat, partOf }]
  }
  const marks = account.flatMap(({ kind, fields }) =>
    kind === "dateMark"
      ? [
          {
            date: fields?.["date"] as DateOf,
            hidden: fields?.["hidden"] === true,
          },
        ]
      : [],
  )
  const range = {
    from: new Date("2026-10-07T00:00:00Z"),
    to: new Date("2026-10-12T00:00:00Z"),
  }
  return datesBetween(
    { events: account.flatMap(read), marks },
    range,
    intlClock,
  ).flatMap(({ day, event }) => (day && event.repeat ? [{ day, event }] : []))
}

/** Each of the `DAYS` is shown by this number of series, and none by two. */
const showsDays =
  (...expected: readonly string[]) =>
  (end: End): void => {
    const found = shownDates(end)
      .map(({ day }) => day)
      .filter((day) => (DAYS as readonly string[]).includes(day))
    demand(
      JSON.stringify(found.toSorted()) === JSON.stringify(expected),
      `the dates of ${expected.join(", ")}`,
      found,
    )
  }
/** The part that begins on the second day is the one that the student made. */
const keepsSecondPart = (end: End): void => {
  const [part, ...others] = itemsOf(end, "personalEvent").filter(
    ({ fields }) =>
      fields["repeat"] && (fields["partOf"] as DateOf | null)?.day === DAYS[1],
  )
  const from = (part?.fields["repeat"] as Repeat | undefined)?.from
  demand(from === DAYS[1] && others.length === 0, "the second part", part)
}

// --- The scripts ---------------------------------------------------------------

const devices = (
  actions: readonly Action[],
  shared: number,
  more: Parameters<typeof script>[3] = {},
) => script(KINDS, shared, actions, more)
/** A series, and the event that replaces the first of the `DAYS`. */
const both = 2

/**
 * Device 0 deletes this series while device 1 types in it, so device 1 is offered it. It
 * brings it back.
 */
const deletedAndBack = (n: number, text: string): readonly Action[] => [
  { ...type(1, text, seriesTitle, series), n },
  remove(0, series, n),
  sync(0),
  sync(1),
  bringBack(1),
  sync(1),
  sync(0),
]
/** The series is cut in two: the first date is changed, the last one hidden. */
const cutInTwo = [add(0, mark, third), add(0, series, CUT), sync(0), sync(1)]
/** Under its new id, it comes after the other part. */
const [firstPart, sameWhenBack] = [0, 1]
const CYCLE = [
  deletedAndBack(firstPart, "once"),
  deletedAndBack(sameWhenBack, "twice"),
  deletedAndBack(sameWhenBack, "three times"),
]

const COMING_BACK: readonly Case[] = [
  ...CYCLE.map((_, index) =>
    define(
      `series: cut in two, its first part is deleted and brought back, ${index + 1} times`,
      devices([...cutInTwo, ...CYCLE.slice(0, index + 1).flat()], both),
      {
        // Both parts have a `partOf` by then, and the changed date.
        check: every(
          counts(2, 3, 2),
          showsDays(DAYS[1]),
          keepsSecondPart,
          offersNothing(0, 1),
        ),
      },
    ),
  ),
  define(
    "series: its second part is deleted and brought back, and the first one stays as it was",
    devices([...cutInTwo, ...deletedAndBack(1, "typed")], both),
    { check: every(counts(2, 2, 2), showsDays(DAYS[1]), keepsSecondPart) },
  ),
  ...[
    { back: "and only the date comes back", more: [], ends: counts(0, 1, 1) },
    {
      back: "and both come back, the date first",
      more: [bringBack(1), sync(1)],
      ends: every(counts(1, 2, 1), showsDays(DAYS[1], DAYS[2])),
    },
  ].map(({ back, more, ends }) =>
    define(
      `series: a changed date and its series are deleted, ${back}`,
      devices(
        [
          type(1, "typed", title, changed),
          remove(0, changed),
          sync(0),
          sync(1),
          type(1, "typed too", seriesTitle, series),
          remove(0, series),
          sync(0),
          sync(1),
          bringBack(1),
          sync(1),
          ...more,
          sync(0),
        ],
        both,
      ),
      { check: ends },
    ),
  ),
]

/**
 * A restore erases the account, and device 0 starts it again with the series. Device 1
 * has something more.
 */
const joinsWithMore = (...actions: readonly Action[]) =>
  devices(
    [
      add(0, series, 0),
      signIn(0),
      sync(0),
      signIn(1),
      sync(1),
      { a: "signOut", d: 0, mode: "keep" },
      ...actions,
      restoreServer,
      signIn(0),
      sync(0),
      sync(1),
      signIn(1),
      sync(1),
      sync(0),
    ],
    0,
    { signedIn: false },
  )

const JOINING: readonly Case[] = [
  define(
    "series: a device joins, and a changed date is all that it adds",
    joinsWithMore(add(1, changed, first)),
    { check: every(counts(1, 1, 1), showsDays(DAYS[1], DAYS[2])) },
  ),
  define(
    "series: a device joins, and adds a changed date and an event",
    joinsWithMore(add(1, changed, first), add(1, event)),
    { check: every(counts(1, 1, 1), showsDays(DAYS[1], DAYS[2])) },
  ),
  define(
    "series: cut in two on a device, it joins an account that has the first part whole",
    joinsWithMore(add(1, series, CUT), add(1, mark, second)),
    { check: every(counts(2, 1, 1), showsDays(DAYS[0], DAYS[2])) },
  ),
]

/** Another script may find the same bug: these have to find it. */
export const SERIES_FAMILY_SPOTS = [
  ...COMING_BACK.slice(0, CYCLE.length).map((one) => ({
    bug: "backWithoutFamily",
    one,
  })),
  ...JOINING.slice(0, 1).map((one) => ({ bug: "lastDateNotCounted", one })),
  ...JOINING.slice(1, 2).map((one) => ({ bug: "datesCounted", one })),
]

export const SERIES_FAMILY_CASES: readonly Case[] = [...COMING_BACK, ...JOINING]
