import type { AnyChange } from "../../../src/sync/contract"
import {
  add,
  bringBack,
  type Case,
  clock,
  clone,
  define,
  demand,
  downgrade,
  edit,
  EVENT,
  forget,
  remove,
  script,
  step,
  sync,
  type,
  typeDuringAnswer,
  undo,
  upgrade,
} from "./cases"
import { hasNoLine } from "./lineEndCases"
import type { Action, Script } from "./script"
import { CHANGED_DATE, DATE_MARK, SERIES } from "./series"
import { changesOf, counts, every, goneAfter, itemsOf } from "./seriesCases"
import { toText } from "./toText"
import type { End } from "./world"

// A changed date is written in two steps: its copy of the series, which only fills, then
// what the student typed. A new title of the series goes into its changed dates by
// itself, but for those that have one of their own.

const [series, changed, mark, event] = [0, 1, 2, 3]
const title = 0
const [rule, seriesTitle, seriesColor, seriesHour] = [0, 1, 2, 3]
const [place, note] = [1, 3]
const hidden = 0
/** The number of `add` for the first date, and for what is typed in it. */
const [withTitle, withHour] = [0, 1]

/** Every device has a series. The second item is a changed date with its own hour. */
const devices = (
  shared: number,
  actions: readonly Action[],
  more?: Partial<Script>,
) => script([SERIES, CHANGED_DATE, DATE_MARK, EVENT], shared, actions, more)

const [first, last] = [
  [sync(0), sync(1), sync(0)],
  [sync(1), sync(0), sync(1)],
]
const inBothOrders = (
  name: string,
  shared: number,
  actions: readonly Action[],
  check: (end: End) => void,
): readonly Case[] =>
  [
    { order: "first", syncs: first },
    { order: "last", syncs: last },
  ].map(({ order, syncs }) =>
    define(
      `series: ${name}, when device 0 arrives ${order}`,
      devices(shared, [...actions, ...syncs]),
      { check },
    ),
  )

// --- What is there at the end ------------------------------------------------

/** The only event in the place of a date, and its series. */
function getBoth(end: End) {
  const events = itemsOf(end, "personalEvent")
  const date = events.find(({ fields }) => fields.partOf)
  const parent = events.find(({ fields }) => fields.repeat)
  if (!date || !parent) throw new Error("There is no series or changed date")
  return { date, parent }
}
/** What this device said of the changed date. */
const saidOf = (end: End, device: number): readonly AnyChange[] => {
  const { date } = getBoth(end)
  return changesOf(end, device).filter(({ record }) => record === date.record)
}

/** The date has what this device typed in it last, and not a copy of the series. */
const keeps =
  (device: number, field: string) =>
  (end: End): void => {
    const typed = saidOf(end, device)
      .flatMap(({ at, set = {} }) => (at === null ? [] : (set[field] ?? [])))
      .at(-1)
    const found = getBoth(end).date.fields[field]
    demand(
      typed !== undefined && toText(found) === toText(typed),
      `the ${field} that device ${device} typed, ${JSON.stringify(typed)}`,
      found,
    )
  }

const follows =
  (field: string) =>
  (end: End): void => {
    const { date, parent } = getBoth(end)
    demand(
      toText(date.fields[field]) === toText(parent.fields[field]),
      `the ${field} of the series, ${JSON.stringify(parent.fields[field])}`,
      date.fields[field],
    )
  }

const titled =
  (text: string) =>
  (end: End): void => {
    const found = getBoth(end).date.fields.title
    demand(found === text, `the date to be ${text}`, found)
  }

/** The copy has no time, and the only thing with one is what the student typed. */
const saysApart =
  (device: number, field: string) =>
  (end: End): void => {
    const said = saidOf(end, device).map(({ at, set = {} }) =>
      [at === null ? "copy" : "typed", ...Object.keys(set).toSorted()].join(),
    )
    demand(
      toText(said) ===
        toText(["copy,color,partOf,repeat,time,title", `typed,${field}`]),
      `a copy, then the ${field}`,
      said,
    )
  }

/** This device sent that title as a repair of the date. */
const copies =
  (device: number, text: string) =>
  (end: End): void => {
    const said = saidOf(end, device).filter(({ at }) => at === null)
    demand(
      said.some(({ set = {} }) => set.title === text),
      `a repair of the date to ${text}`,
      said,
    )
  }

/**
 * For the model only: a change is accepted, and the page with its record is still to
 * come. The real server sends the two together, or leaves the change for the next
 * request. There these scripts show that the date ends in the same way.
 */
const SPREAD = { isSpread: true }

// --- The scripts ---------------------------------------------------------------

const TWO_CHANGES = inBothOrders(
  "the title and the hour of the same date, typed on two devices without a network",
  1,
  [add(0, changed, withTitle), add(1, changed, withHour)],
  every(
    counts(1, 1, 1),
    keeps(0, "title"),
    keeps(1, "time"),
    follows("color"),
    saysApart(0, "title"),
    saysApart(1, "time"),
  ),
)
const FOLLOWS_LATER = inBothOrders(
  "a new title of the series does not replace the one that a date has elsewhere",
  2,
  [edit(1, title, changed), edit(0, seriesTitle, series)],
  every(counts(1, 1, 1), keeps(1, "title")),
)
const FOLLOWS_BEFORE_SENT = inBothOrders(
  "a changed date follows its series before it is sent, and has an hour elsewhere",
  1,
  [
    add(0, changed, withTitle),
    edit(0, seriesHour, series),
    add(1, changed, withHour),
  ],
  every(counts(1, 1, 1), keeps(0, "title"), keeps(1, "time")),
)
/** Nobody typed "Wide" in the date, but it takes the place of "Match", typed after "Early". */
const FOLLOWS_TYPED = inBothOrders(
  "a date follows its series from a title typed there, which waits, and has an earlier one elsewhere",
  2,
  [
    type(1, "Early", title, changed),
    type(0, "Match", title, changed),
    type(0, "Match", seriesTitle, series),
    type(0, "Wide", seriesTitle, series),
  ],
  every(counts(1, 1, 1), titled("Wide"), follows("title")),
)
/** Device 0 never sees the title of the other one: what waits there hides it. */
const HIDDEN = define(
  "series: a new title of the series, twice, on a device that hides the one of a date",
  devices(2, [
    edit(1, title, changed),
    sync(1),
    typeDuringAnswer(0, "typed", seriesTitle),
    edit(0, seriesTitle, series),
    sync(0),
    sync(1),
  ]),
  { check: every(counts(1, 1, 1), keeps(1, "title")) },
)
/** The account takes the first title, while the page still brings what came before it. */
const TWICE = define(
  "series: a changed date follows a second title, before the page with the first one",
  devices(
    4,
    [
      edit(1, hidden, mark),
      edit(1, title, event, 2),
      sync(1),
      edit(0, seriesTitle, series),
      step(0),
      edit(1, hidden, mark),
      sync(1),
      step(0),
      edit(0, seriesTitle, series),
      forget,
      sync(0),
    ],
    { ...SPREAD, page: 2 },
  ),
  { check: every(counts(1, 1, 2), follows("title")) },
)
const bothKept = every(counts(1, 1, 1), keeps(1, "title"), keeps(0, "time"))
/**
 * Device 0 heard that the other title stays, and still shows its own: the page with the
 * date has not come. It never showed the title that it would replace. The real server
 * sends the title of the other device with that answer: nothing follows the series.
 */
const FOLLOWS_BETWEEN_PAGES = define(
  "series: a changed date follows its series between two pages, and its title was answered older",
  devices(
    1,
    [
      add(1, changed, withTitle),
      sync(1),
      edit(0, note, event),
      add(0, changed, withHour),
      step(0),
      step(0),
      step(0),
      type(0, "Wide", seriesTitle, series),
      sync(0),
      sync(1),
    ],
    { ...SPREAD, page: 1 },
  ),
  {
    check: every(bothKept, copies(0, "Wide")),
    checkOnServer: bothKept,
  },
)
/**
 * The account took the new title of the date that came back, and its page has not come
 * to device 0. The other device read all of it: its deletion loses nothing.
 */
const SEEN_AND_DELETED = define(
  "series: a changed date brought back follows its series between two pages, and another device that saw it deletes it",
  devices(
    1,
    [
      add(0, changed, withHour),
      sync(0),
      sync(1),
      type(0, "Room 1", place, changed),
      sync(0),
      remove(1, changed),
      sync(1),
      type(0, "Room 2", place, changed),
      sync(0),
      // Another change, for the first page.
      edit(1, note, event),
      sync(1),
      bringBack(0),
      type(0, "Wide", seriesTitle, series),
      step(0),
      step(0),
      step(0),
      sync(1),
      remove(1, changed),
      sync(1),
      sync(0),
    ],
    { ...SPREAD, page: 1 },
  ),
  { check: hasNoLine(0) },
)
/** The first answer was lost: the copy is in the account, and goes again before "Wide". */
const FOLLOWS_SENT_AGAIN = define(
  "series: a changed date follows its series when its copy goes again, and has a title elsewhere",
  devices(1, [
    add(0, changed, withHour),
    step(0, "loseAnswer"),
    sync(1),
    type(1, "Other", title, changed),
    sync(1),
    type(0, "Wide", seriesTitle, series),
    sync(0),
    sync(1),
  ]),
  { check: every(counts(1, 1, 1), copies(0, "Wide"), titled("Other")) },
)
/** Both bring the same date back. Device 0 does not hear of the title before it is sent. */
const FOLLOWS_BROUGHT_BACK = define(
  "series: a changed date brought back on two devices follows its series on one, and has a title on the other",
  devices(
    1,
    [
      add(0, changed, withHour),
      sync(0),
      sync(1),
      type(0, "Room 1", place, changed),
      sync(0),
      remove(1, changed),
      sync(1),
      type(0, "Room 2", place, changed),
      sync(0),
      bringBack(1),
      type(1, "Other", title, changed),
      sync(1),
      bringBack(0),
      type(0, "Wide", seriesTitle, series),
      sync(0),
      sync(1),
    ],
    { page: 1 },
  ),
  { check: every(counts(1, 1, 1), copies(0, "Wide"), titled("Other")) },
)
const REFUSED = define(
  "series: the title of a changed date is refused, and corrected after another device changed it",
  devices(1, [
    add(0, changed, withHour),
    { a: "tooLong", d: 0, n: 1 },
    sync(0),
    add(1, changed, withTitle),
    sync(1),
    type(0, "good", title, changed),
    sync(0),
    sync(1),
  ]),
  { check: every(counts(1, 1, 1), keeps(0, "time"), keeps(0, "title")) },
)

/**
 * The student brought the date back at 10:00, so its title was typed then. The account
 * has that creation, and device 0 does not know it. Its clock goes back one hour, and
 * the date follows its series there: nobody typed "Wide" in it.
 */
const backAndKnown = (name: string, ...sent: readonly Action[]) =>
  define(
    `series: a date that was brought back follows its series, ${name}, and has a title elsewhere`,
    devices(2, [
      remove(0, changed),
      sync(0),
      undo(0),
      ...sent,
      sync(1),
      type(1, "Match", title, changed),
      sync(1),
      { a: "clock", d: 0, minutes: -60 },
      type(0, "Wide", seriesTitle, series),
      sync(0),
      sync(1),
    ]),
    { check: every(counts(1, 1, 1), titled("Match")) },
  )
const FOLLOWS_KNOWN = [
  backAndKnown("its creation has no answer", step(0, "loseAnswer")),
  backAndKnown("a copied phone sent it", clone(0), sync(2)),
]
/**
 * The account refuses the date for its title, and has it from a copied phone with a
 * shorter one. The colour of the date was typed with it, and follows the series since.
 */
const FOLLOWS_REFUSED = define(
  "series: a date follows the colour of its series after a refusal, and comes from a copied phone",
  devices(2, [
    { a: "tooLong", d: 0, n: 1 },
    remove(0, changed),
    sync(0),
    undo(0),
    sync(0),
    clone(0),
    type(2, "short", title, changed),
    sync(2),
    sync(1),
    edit(0, seriesColor, series),
    sync(0),
    sync(1),
    sync(2),
  ]),
  { check: every(counts(1, 1, 1), titled("short"), follows("color")) },
)

/**
 * Device 0 types the same title in the date and in its series, and does not hear that
 * the account has it. The date then follows the series with the time of that title. When
 * a clock went back since, that time looks later than what device 1 typed (D02, 2).
 */
const followsUnheard = (
  name: string,
  actions: readonly Action[],
  more: Partial<Omit<Case, "name" | "script">> = {},
) =>
  define(
    `series: a date follows its series from a title that the account has, ${name}`,
    devices(2, [
      type(0, "Match", title, changed),
      type(0, "Match", seriesTitle, series),
      ...actions,
    ]),
    more,
  )
const DAY_BACK = -24 * 60
const isWide = every(counts(1, 1, 1), titled("Wide"))
const FOLLOWS_UNHEARD = [
  followsUnheard(
    "and a clock went back",
    [
      step(0, "loseAnswer"),
      clock(0, DAY_BACK),
      type(0, "Wide", seriesTitle, series),
      type(1, "Later", title, changed),
      ...last,
    ],
    { check: isWide, accepts: ["clock"] },
  ),
  followsUnheard(
    "and the clock of a copied phone went back",
    [
      clone(0),
      sync(0),
      clock(2, DAY_BACK),
      type(2, "Wide", seriesTitle, series),
      type(1, "Later", title, changed),
      sync(1),
      sync(2),
      sync(1),
    ],
    { check: isWide, accepts: ["clock"] },
  ),
]
/** The judge alone has to see that the last title is lost. */
const FOLLOWS_STEADY = followsUnheard("and no clock changed", [
  step(0, "loseAnswer"),
  type(0, "Wide", seriesTitle, series),
  type(1, "Later", title, changed),
  ...last,
])

/** The rows of this field that device 1 sent, each alone and with this time or none. */
const sendsAlone =
  (kept: string, isTyped: boolean) =>
  (end: End): void => {
    const said = changesOf(end, 1).filter(({ set = {} }) => kept in set)
    demand(
      said.length > 0 &&
        said.every(
          ({ at, set = {} }) =>
            Object.keys(set).length === 1 && (at !== null) === isTyped,
        ),
      `${kept} sent alone, ${isTyped ? "with the time when it was typed" : "without a time"}`,
      said,
    )
  }
/**
 * What an older version could not send has no time either, or the time when a newer one
 * wrote it. The date follows its series right after the update: that is another row.
 */
const AFTER_UPDATE: readonly Case[] = [
  define(
    "series: a changed date follows its series, and still waits to say which date it is",
    devices(
      0,
      [
        ...goneAfter(add(0, series, withTitle), add(0, changed, withHour)),
        // It heard of the restore and compared its data. Its repairs have not left.
        step(1),
        step(1),
        upgrade(1),
        // After its own comparison, which would give back a row that is lost.
        step(1),
        type(1, "Wide", seriesTitle, series),
        sync(1),
        sync(0),
      ],
      { oldApp: true },
    ),
    {
      check: every(
        counts(1, 1, 1),
        titled("Wide"),
        sendsAlone("partOf", false),
        sendsAlone("repeat", false),
      ),
    },
  ),
  define(
    "series: a rule typed before the app was taken back keeps its time, and a later one wins",
    devices(2, [
      edit(1, rule, series),
      downgrade(1),
      sync(1),
      edit(0, rule, series),
      upgrade(1),
      type(1, "Wide", seriesTitle, series),
      sync(1),
      sync(0),
      sync(1),
    ]),
    {
      check: every(
        counts(1, 1, 1),
        follows("title"),
        sendsAlone("repeat", true),
        (end) => {
          const typed = changesOf(end, 0).flatMap(({ set = {} }) =>
            set.repeat ? [toText(set.repeat)] : [],
          )
          const found = getBoth(end).parent.fields.repeat
          demand(
            toText(found) === typed.at(-1),
            `the rule that device 0 typed later, ${typed.at(-1)}`,
            found,
          )
        },
      ),
    },
  ),
]

export const SERIES_REPAIR_CASES: readonly Case[] = [
  ...AFTER_UPDATE,
  ...TWO_CHANGES,
  ...FOLLOWS_LATER,
  ...FOLLOWS_BEFORE_SENT,
  ...FOLLOWS_TYPED,
  HIDDEN,
  TWICE,
  FOLLOWS_BETWEEN_PAGES,
  SEEN_AND_DELETED,
  FOLLOWS_SENT_AGAIN,
  FOLLOWS_BROUGHT_BACK,
  REFUSED,
  ...FOLLOWS_KNOWN,
  FOLLOWS_REFUSED,
  ...FOLLOWS_UNHEARD,
  FOLLOWS_STEADY,
]

/** Another script may find the same bug: these have to find it. */
export const SERIES_REPAIR_SPOTS = [
  { bug: "copyTyped", one: TWO_CHANGES[0] },
  { bug: "typedInCopy", one: TWO_CHANGES[0] },
  { bug: "followTyped", one: FOLLOWS_LATER[1] },
  { bug: "followHides", one: HIDDEN },
  { bug: "followForgets", one: TWICE },
  { bug: "followLeftOut", one: FOLLOWS_BETWEEN_PAGES },
  { bug: "followLeavesOut", one: SEEN_AND_DELETED },
  { bug: "followTakesHeld", one: AFTER_UPDATE[0] },
  { bug: "followLosesTime", one: FOLLOWS_TYPED[0] },
  { bug: "followLosesTime", one: FOLLOWS_TYPED[1] },
  { bug: "followTypedAfterCopy", one: FOLLOWS_SENT_AGAIN },
  { bug: "followTypedAfterCopy", one: FOLLOWS_BROUGHT_BACK },
  { bug: "followTakesCreation", one: FOLLOWS_KNOWN[0] },
  { bug: "followTakesCreation", one: FOLLOWS_KNOWN[1] },
  { bug: "splitLosesTime", one: FOLLOWS_REFUSED },
  { bug: "sentDayBefore", one: FOLLOWS_STEADY },
].flatMap(({ bug, one }) => (one ? [{ bug, one }] : []))
