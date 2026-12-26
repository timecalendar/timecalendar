import { calendarOf, faultsBetween } from "../../seriesEdits"
import {
  add,
  type Case,
  define,
  demand,
  script,
  step,
  sync,
  TASK,
  type,
} from "./cases"
import type { LocalRecord } from "../../../src/sync/contract"
import { contentOf } from "./plannedEdits"
import type { Action } from "./script"
import {
  club,
  first,
  fourth,
  isFull,
  laptop,
  never,
  phone,
  plain,
  remove,
  save,
  second,
  task,
  third,
  undo,
  weekly,
} from "./seriesEditScripts"
import type { End, Synced } from "./world"

// Each edit of a series, sent in as many messages as it has records. The laptop loses its
// network after each one, or the account is full from there, and the phone syncs: it shows
// a calendar that `design.md` of the repeating events describes, with no date missing and
// none twice. The same for the undo of each edit.

type Cut = {
  name: string
  start?: Action
  /** Typed and synced before the edit. */
  before?: readonly Action[]
  edit: Action
  /**
   * The task goes to a new event with a message of its own. Until then, it shows on the
   * first date that is left to the series.
   */
  isMovingTasks?: boolean
}

const RANGE = { from: new Date("2026-08-01"), to: new Date("2027-08-01") }
const MOST_MESSAGES = 12
const racket = [add(laptop), type(laptop, "Racket")]
const match = save(laptop, third, "this", { title: "Match" })
const final = save(laptop, fourth, "this", { title: "Final" })
const pool = { place: "Pool" }

const CUTS: readonly Cut[] = [
  { name: "a new title for one date", edit: match },
  {
    name: "the first date moves after the second one",
    before: racket,
    edit: save(laptop, first, "this", { days: 8 }),
    isMovingTasks: true,
  },
  { name: "a task on one date", edit: task(laptop, second, "Racket") },
  {
    name: "a new title for all",
    before: [match, final],
    edit: save(laptop, first, "all", { title: "Judo", ...pool }),
  },
  {
    name: "a new day and hour for all",
    before: [match, final],
    edit: save(laptop, first, "all", { days: 1, hour: ["19:30", 60] }),
  },
  {
    name: "a new title for the following ones",
    before: [...racket, match, final],
    edit: save(laptop, second, "following", { title: "Judo" }),
  },
  {
    name: "a new day for the following ones, from a changed date",
    before: [match, final],
    edit: save(laptop, third, "following", { days: 1 }),
  },
  {
    name: "a new title for one of two parts that start on one date",
    before: [
      final,
      save(laptop, second, "following", { title: "Judo", hour: ["19:30", 60] }),
      save(phone, second, "following", { title: "Karate" }),
      sync(laptop),
      sync(phone),
    ],
    edit: save(laptop, second, "all", { title: "Boxing" }),
  },
  {
    name: "Jamais on a later date",
    before: [...racket, final],
    edit: save(laptop, second, "following", never),
  },
  {
    name: "Jamais on the first date",
    before: [...racket, final],
    edit: save(laptop, first, "following", never),
  },
  {
    name: "one date is deleted",
    edit: remove(laptop, second, "this"),
  },
  {
    name: "a changed date is deleted",
    before: [match, task(laptop, third, "Racket")],
    edit: remove(laptop, third, "this"),
  },
  {
    name: "the following ones are deleted",
    before: [match, final],
    edit: remove(laptop, second, "following"),
  },
  {
    name: "all of them are deleted",
    before: [...racket, match, final],
    edit: remove(laptop, second, "all"),
  },
  {
    name: "a part is deleted",
    before: [
      ...racket,
      save(laptop, second, "following", { title: "Judo" }),
      final,
      task(laptop, second, "Ball"),
    ],
    edit: remove(laptop, second, "all"),
  },
  {
    name: "an event starts to repeat",
    start: plain,
    before: racket,
    edit: save(laptop, first, 0, weekly),
  },
  {
    name: "a changed date starts to repeat",
    before: [match, task(laptop, third, "Racket")],
    edit: save(laptop, third, "this", weekly),
  },
]

// --- What the phone shows ----------------------------------------------------------

type Compared = Parameters<typeof faultsBetween>
type Rows = ReturnType<typeof calendarOf>
const rowsOf = ({ records }: Synced) => calendarOf(contentOf(records), RANGE)

const demandNone = (faults: readonly string[], when: string) =>
  demand(faults.length === 0, `no fault ${when}`, faults)

/**
 * Each date reads as it did before, or as it does after. A changed date has no name for a
 * moment when its series goes first, but it has its hour.
 */
function misreadIn(now: Rows, known: Rows): string[] {
  const read = ({ date: { day, startsAt, event } }: Rows[number]) =>
    [day, startsAt.toISOString()]
      .filter((name) => name !== null)
      .map((name) => JSON.stringify([name, event.title, event.location]))
  const texts = new Set(known.flatMap(read))
  return now
    .map(read)
    .filter((names) => !names.some((name) => texts.has(name)))
    .map((names) => `reads ${names.join(" or ")}`)
}

/** It never shows less than before and after, nor anything else. */
function checkMessages(
  shown: readonly Synced[],
  options: Compared[1],
  when: string,
): void {
  const screens = shown.map(rowsOf)
  const [before, after] = [screens.at(0) ?? [], screens.at(-1) ?? []]
  screens.forEach((now, rank) =>
    demandNone(
      [
        ...faultsBetween({ before, now, after }, options),
        ...misreadIn(now, [...before, ...after]),
      ],
      `after ${rank} messages of ${when}`,
    ),
  )
}

const seenBy = ({ synced }: End, one: number) =>
  synced.filter(({ device }) => device === one)

const oneByOne = Array.from({ length: MOST_MESSAGES }, () => [
  step(laptop),
  sync(phone),
]).flat()
const both = [sync(laptop), sync(phone)]

const movingIn = ({ isMovingTasks = false }: Cut) => ({
  moving: new Set(isMovingTasks ? ["Racket"] : []),
})

const defineCut = (
  { start = club, before = [] }: Cut,
  name: string,
  actions: readonly Action[],
  expected: Pick<Case, "check"> & Pick<Partial<Case>, "accepts">,
): Case =>
  define(
    `dates: ${name}`,
    script([TASK], 0, [start, ...both, ...before, ...both, ...actions], {
      page: 1,
    }),
    expected,
  )

/** The edit, then its undo, each one message at a time. */
function cutEverywhere(cut: Cut): Case {
  const sent = [...oneByOne, ...both]
  // Before, after each message, and once all is sent.
  const count = MOST_MESSAGES + 1
  return defineCut(
    cut,
    `${cut.name}, cut after each message, and its undo`,
    [cut.edit, ...sent, undo(laptop), ...sent],
    {
      check: (end) => {
        const shown = seenBy(end, phone).slice(-2 * count - 1)
        checkMessages(shown.slice(0, count + 1), movingIn(cut), "the edit")
        checkMessages(shown.slice(count), movingIn(cut), "the undo")
      },
    },
  )
}

/** What the laptop alone has. */
function refusedOf({ devices }: End) {
  const { queue = [], records = [] } = devices[laptop] ?? {}
  const isRefused = ({ kind, record }: LocalRecord) =>
    queue.some(
      (row) =>
        row.kind === kind &&
        row.record === record &&
        row.action === "create" &&
        row.refused.length > 0,
    )
  const all = records.filter(isRefused)
  const events = all.filter(({ kind }) => kind === "personalEvent")
  return {
    ids: new Set(all.map(({ record }) => record)),
    dates: events.filter(({ fields }) => !fields.repeat).length,
    series: events.filter(({ fields }) => fields.repeat).length,
    tasks: all.filter(({ kind }) => kind === "task").length,
    marks: all.filter(({ kind }) => kind === "dateMark").length,
  }
}

/**
 * The new items that come after some messages are refused, and only the laptop has them:
 * a changed date can be missing, with its tasks, and nothing else that was typed.
 */
function refuseAfter(cut: Cut, messages: number): Case {
  const isTaskAlone = cut.isMovingTasks === true && messages === 0
  return defineCut(
    cut,
    `${cut.name}, and the account is full after ${messages} messages`,
    [
      cut.edit,
      ...Array.from({ length: messages }, () => step(laptop)),
      isFull(true),
      ...both,
    ],
    {
      // The task of the first date names an event that only the laptop has.
      ...(isTaskAlone && { accepts: ["refused"] }),
      check: (end) => {
        const refused = refusedOf(end)
        const [before = [], now = []] = seenBy(end, phone)
          .slice(-2)
          .map(({ records }) =>
            calendarOf(contentOf(records), RANGE, refused.ids),
          )
        const after = calendarOf(
          contentOf(end.devices[laptop]?.records ?? []),
          RANGE,
        )
        const { dates, series, tasks, marks } = refused
        const lost = dates > 0 ? Number.POSITIVE_INFINITY : tasks
        const faults = faultsBetween(
          { before, now, after },
          {
            ...movingIn(cut),
            missing: dates,
            missingTasks: series > 0 && cut.isMovingTasks ? 1 : lost,
          },
        )
        demandNone(
          // Without its mark, a date shows once more: the student can delete it.
          faults.filter((fault) => marks === 0 || fault.endsWith("missing")),
          `once the account refuses ${JSON.stringify([...refused.ids])}`,
        )
      },
    },
  )
}

export const SERIES_CUT_CASES: readonly Case[] = [
  ...CUTS.map(cutEverywhere),
  ...CUTS.flatMap((cut) =>
    [0, 1, 2, 3].map((after) => refuseAfter(cut, after)),
  ),
]
