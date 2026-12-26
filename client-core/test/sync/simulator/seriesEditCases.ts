import {
  add,
  all,
  backUpServer,
  bringBack,
  canRead,
  lines,
  restoreServer,
  sync,
  type,
  type Case,
} from "./cases"
import {
  club,
  laptop,
  phone,
  first,
  second,
  third,
  fourth,
  last,
  plain,
  save,
  remove,
  task,
  undo,
  isFull,
  never,
  weekly,
  shows,
  offersPlace,
  isThere,
  meets,
  devices,
  inBothOrders,
} from "./seriesEditScripts"
import type { Day } from "../../../src/events"
import type { Action } from "./script"

// Two devices change the dates of one series, each without having seen what the other
// did. Each case that the judge of the calendar accepts has a script here, which names it.

const ACCEPTED: readonly Case[] = [
  ...inBothOrders(
    "Jamais on the first date here, a new title for that date there",
    {
      laptop: [save(laptop, first, "following", never)],
      phone: [save(phone, first, "this", { title: "Match" })],
    },
    all(shows("10-08 18:00 Club", "10-08 18:00 Match"), meets("jamaisTwice")),
  ),
  ...inBothOrders(
    "Jamais on the first date here, that date is deleted there",
    {
      laptop: [save(laptop, first, "following", never)],
      phone: [remove(phone, first, "this")],
    },
    all(shows("10-08 18:00 Club"), meets("jamaisKept")),
  ),
  devices(
    "a date is deleted, then Jamais on the first date here, and all end earlier there later",
    [
      remove(laptop, second, "this"),
      save(laptop, first, "following", never),
      save(phone, first, "all", { repeat: { until: "2026-10-22" } }),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows("10-08 18:00 Club", "10-15 18:00 Club", "10-22 18:00 Club"),
      meets("ruleReplaced"),
    ),
  ),
  ...inBothOrders(
    "both start a part on the same day",
    {
      laptop: [save(laptop, fourth, "following", { title: "Judo" })],
      phone: [save(phone, fourth, "following", { title: "Yoga" })],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Judo",
        "10-29 18:00 Yoga",
        "11-05 18:00 Judo",
        "11-05 18:00 Yoga",
      ),
      meets("sameDayParts"),
    ),
  ),
  ...inBothOrders(
    "one deletes the following dates, and the other cuts the series earlier",
    {
      laptop: [remove(laptop, third, "following")],
      phone: [save(phone, second, "following", { title: "Judo" })],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Judo",
        "10-22 18:00 Judo",
        "10-29 18:00 Judo",
        "11-05 18:00 Judo",
      ),
      meets("twoCuts"),
    ),
  ),
  ...inBothOrders(
    "both cut the series, and one part covers what was left of the other",
    {
      laptop: [
        save(laptop, second, "following", { notes: "Bring shoes" }),
        remove(laptop, second, "this"),
      ],
      phone: [save(phone, third, "following", { title: "Yoga" })],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-22 18:00 Yoga",
        "10-29 18:00 Yoga",
        "11-05 18:00 Yoga",
      ),
      meets("hiddenMeanwhile", "twoCuts"),
    ),
  ),
  ...inBothOrders(
    "a new title for all here, a first task on one date there",
    {
      laptop: [save(laptop, first, "all", { title: "Judo" })],
      phone: [task(phone, third, "Racket")],
    },
    all(
      shows(
        "10-08 18:00 Judo",
        "10-15 18:00 Judo",
        "10-22 18:00 Club, [Racket]",
        "10-29 18:00 Judo",
        "11-05 18:00 Judo",
      ),
      meets("dateMadeMeanwhile"),
    ),
  ),
  ...[
    { by: laptop, other: phone, title: "Club", met: ["copyLost"] as const },
    { by: phone, other: laptop, title: "Judo", met: [] },
  ].map(({ by, other, title, met }) =>
    devices(
      `only one date keeps the new title of a part here, and has new notes there, device ${by} first`,
      [
        save(phone, second, "following", { title: "Judo" }),
        task(phone, second, "Racket"),
        save(phone, second, 0, never),
        save(laptop, second, "this", { notes: "Bring shoes" }),
        sync(by),
        sync(other),
      ],
      all(
        shows(
          "10-08 18:00 Club",
          `10-15 18:00 ${title}, Bring shoes, [Racket]`,
        ),
        meets(...met),
      ),
    ),
  ),
  ...inBothOrders(
    "the series is deleted here, a first task on one date there",
    {
      laptop: [remove(laptop, first, "all")],
      phone: [task(phone, third, "Racket")],
    },
    all(shows("10-22 18:00 Club, [Racket]"), meets("dateKept")),
  ),
  ...inBothOrders(
    "a changed date is deleted with its series here, and changed again there",
    {
      laptop: [
        task(laptop, third, "Racket"),
        sync(laptop),
        sync(phone),
        remove(laptop, first, "all"),
      ],
      phone: [save(phone, third, "this", { place: "Stadium" })],
    },
    all(shows(), meets("dateDeleted"), offersPlace(phone, "Stadium")),
  ),
  devices(
    "a changed date repeats, that is taken back here, and its rule changes there",
    [
      save(laptop, second, "this", { title: "Match" }),
      // No date has its name any more: it is an event like any other.
      save(laptop, first, 0, { repeat: { every: 2 } }),
      save(laptop, second, 0, weekly),
      sync(laptop),
      sync(phone),
      undo(laptop),
      save(phone, second, 0, { repeat: { every: 2 } }),
      sync(laptop),
      sync(phone),
    ],
    all(shows("10-08 18:00 Club", "10-29 18:00 Match"), meets("undoneStart")),
  ),
  ...inBothOrders(
    "the series is deleted here, and has a new title there",
    {
      laptop: [remove(laptop, first, "all")],
      phone: [save(phone, first, "all", { title: "Judo" })],
    },
    all(shows(), meets("seriesDeleted"), lines(phone, "Judo")),
  ),
  devices(
    "the account is full, and one date has a new place on the phone only",
    [
      isFull(true),
      save(phone, third, "this", { place: "Stadium" }),
      sync(phone),
      sync(laptop),
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets("accountFull"),
    ),
  ),
  devices(
    "the server comes back from a backup of before the series was deleted",
    [
      backUpServer,
      remove(laptop, first, "all"),
      sync(laptop),
      restoreServer,
      sync(phone),
      sync(laptop),
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets("serverRestored"),
    ),
    { accepts: ["restoredItem"] },
  ),
  devices(
    "the server forgets a new title for a date, and the other device writes a note on it before it syncs",
    [
      save(laptop, third, "this", { title: "Match" }),
      sync(laptop),
      restoreServer,
      save(phone, third, "this", { notes: "Keep" }),
      sync(phone),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club, Keep",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets("serverRestored"),
    ),
  ),
]

const NEW_RISKS: readonly Case[] = [
  ...inBothOrders(
    "a new title from the third date here, a new place for all there",
    {
      laptop: [save(laptop, third, "following", { title: "Judo" })],
      phone: [save(phone, first, "all", { place: "Stadium" })],
    },
    all(
      shows(
        "10-08 18:00 Club, Stadium",
        "10-15 18:00 Club, Stadium",
        "10-22 18:00 Judo",
        "10-29 18:00 Judo",
        "11-05 18:00 Judo",
      ),
      meets("partMadeMeanwhile"),
    ),
  ),
  ...inBothOrders(
    "the series is deleted here, a new title from the third date there",
    {
      laptop: [remove(laptop, first, "all")],
      phone: [save(phone, third, "following", { title: "Judo" })],
    },
    all(
      shows("10-22 18:00 Judo", "10-29 18:00 Judo", "11-05 18:00 Judo"),
      meets("partOfDeletedSeries"),
    ),
  ),
  ...inBothOrders(
    "all move by a day here, and to another hour there",
    {
      laptop: [save(laptop, first, "all", { days: 1 })],
      phone: [save(phone, first, "all", { hour: ["19:30", 60] })],
    },
    all(
      shows(
        "10-09 19:30 Club",
        "10-16 19:30 Club",
        "10-23 19:30 Club",
        "10-30 19:30 Club",
        "11-06 19:30 Club",
      ),
      meets(),
    ),
  ),
  ...inBothOrders(
    "every Friday there, and Jamais on the first date here is later",
    {
      phone: [save(phone, first, 0, { repeat: { weekdays: [5] } })],
      laptop: [save(laptop, first, "following", never)],
    },
    all(
      shows("10-09 18:00 Club"),
      meets("jamaisMoved", "jamaisKept", "ruleReplaced"),
    ),
    phone,
  ),
  ...inBothOrders(
    "Jamais on the first date here, and all move by a day there later",
    {
      laptop: [save(laptop, first, "following", never)],
      phone: [save(phone, first, "all", { days: 1 })],
    },
    all(
      shows(
        "10-09 18:00 Club",
        "10-16 18:00 Club",
        "10-23 18:00 Club",
        "10-30 18:00 Club",
        "11-06 18:00 Club",
      ),
      meets("ruleReplaced"),
    ),
  ),
  ...[
    [laptop, phone],
    [phone, laptop],
  ].map(([one = 0, other = 0]) =>
    devices(
      `an event starts to repeat here, and moves by a day there, ${one === laptop ? "and the laptop syncs first" : "and the phone syncs first"}`,
      [
        save(laptop, first, 0, weekly),
        save(phone, first, 0, { days: 1 }),
        sync(one),
        sync(other),
      ],
      all(
        shows(
          "10-08 18:00 Club",
          "10-15 18:00 Club",
          "10-22 18:00 Club",
          "10-29 18:00 Club",
          "11-05 18:00 Club",
        ),
        meets("dayOfRule"),
      ),
      { start: plain },
    ),
  ),
  ...inBothOrders(
    "the end moves earlier here, and a deletion of one later date is taken back there",
    {
      laptop: [
        remove(phone, fourth, "this"),
        sync(phone),
        sync(laptop),
        save(laptop, first, 0, { repeat: { until: third } }),
      ],
      phone: [undo(phone)],
    },
    all(
      shows("10-08 18:00 Club", "10-15 18:00 Club", "10-22 18:00 Club"),
      meets("endedMeanwhile"),
    ),
  ),
  ...inBothOrders(
    "both delete one date, and one takes it back",
    {
      laptop: [remove(phone, third, "this"), remove(laptop, third, "this")],
      phone: [undo(phone)],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets("undoneMeanwhile"),
    ),
  ),
  ...inBothOrders(
    "both delete a changed date and take it back",
    {
      laptop: [
        save(laptop, third, "this", { title: "Match" }),
        sync(laptop),
        sync(phone),
        remove(laptop, third, "this"),
        undo(laptop),
      ],
      phone: [remove(phone, third, "this"), undo(phone)],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Match",
        "10-22 18:00 Match",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets("twoEvents"),
    ),
  ),
]

/**
 * One event for the device that writes on it, and the first date of a series for the one
 * that deletes that date. Both write on one id.
 */
const onDeletedStart = (
  name: string,
  { start, day, before = [] }: { start: Action; day: Day; before?: Action[] },
  left: readonly [before: readonly string[], after: readonly string[]],
): readonly Case[] => {
  const laptopEdits = [
    ...before,
    save(laptop, day, 0, weekly),
    remove(laptop, day, "this"),
  ]
  const [[...earlier], [next = "", ...others]] = left
  const played = (
    what: string,
    edit: Action,
    check: NonNullable<Case["check"]>,
    from: number,
  ) =>
    inBothOrders(
      `${name}, ${what}`,
      { laptop: laptopEdits, phone: [edit] },
      all(check, meets("startHidden")),
      from,
      start,
    )
  const withTask = shows(
    ...earlier,
    `${next} 18:00 Club, [Racket]`,
    ...others.map((one) => `${one} 18:00 Club`),
  )
  const withTitle = shows(
    ...earlier,
    ...[next, ...others].map((one) => `${one} 18:00 Match`),
  )
  const match = save(phone, day, 0, { title: "Match" })
  return [
    ...played(
      "and has a task there",
      task(phone, day, "Racket"),
      withTask,
      laptop,
    ),
    ...played("and had a new title there before", match, withTitle, phone),
  ]
}

const ON_DELETED_START: readonly Case[] = [
  ...onDeletedStart(
    "an event starts to repeat here and loses its first date",
    { start: plain, day: first },
    [[], ["10-15", "10-22", "10-29", "11-05"]],
  ),
  ...onDeletedStart(
    "a date kept by Jamais repeats again here and is deleted",
    {
      start: club,
      day: third,
      before: [save(laptop, third, "following", never)],
    },
    [
      ["10-08 18:00 Club", "10-15 18:00 Club"],
      ["10-29", "11-05"],
    ],
  ),
  // The date stays, and its task with it.
  ...inBothOrders(
    "an event starts to repeat here, with a new title for its first date, and has a task there",
    {
      laptop: [
        save(laptop, first, 0, weekly),
        save(laptop, first, "this", { title: "Final" }),
      ],
      phone: [task(phone, first, "Racket")],
    },
    all(
      shows(
        "10-08 18:00 Final, [Racket]",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets(),
    ),
    laptop,
    plain,
  ),
]

const PARTS: readonly Case[] = [
  ...inBothOrders(
    "two parts start on one date, one gets a new title here, and one of its dates there",
    {
      laptop: [
        save(laptop, second, "following", { days: 7, title: "Judo" }),
        save(phone, second, 0, { repeat: { unit: "day", every: 5 } }),
        sync(phone),
        sync(laptop),
        save(laptop, 6, "all", { title: "Karate" }),
      ],
      phone: [save(phone, "2026-10-25", "this", { title: "Final" })],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Karate",
        "10-20 18:00 Karate",
        "10-22 18:00 Judo",
        "10-25 18:00 Karate",
        "10-25 18:00 Final",
        "10-29 18:00 Judo",
        "10-30 18:00 Karate",
        "11-04 18:00 Karate",
        "11-05 18:00 Judo",
        "11-12 18:00 Judo",
      ),
      meets("sameDayParts", "twoCuts", "detachedPart"),
    ),
  ),
]

/**
 * The laptop and the phone each cut the series on the second date. Both parts give the
 * match, which was there before: it is an ordinary event, in both orders of their ids.
 */
const givenByTwo = (
  name: string,
  edits: readonly Action[],
  dates: readonly string[],
): Case[] => {
  const judo = save(laptop, second, "following", {
    title: "Judo",
    hour: ["19:30", 60],
  })
  const karate = save(phone, second, "following", { title: "Karate" })
  return [
    { cuts: [judo, karate], first: "Judo" },
    { cuts: [karate, judo], first: "Karate" },
  ].map((order) =>
    devices(
      `both parts give a changed date, ${name}, and the id of ${order.first} comes first`,
      [
        save(laptop, fourth, "this", { title: "Match" }),
        sync(laptop),
        sync(phone),
        ...order.cuts,
        sync(laptop),
        sync(phone),
        sync(laptop),
        ...edits,
        sync(laptop),
        sync(phone),
      ],
      shows("10-08 18:00 Club", ...dates),
    ),
  )
}
const [ofJudo, ofKarate] = [2, 1]

const GIVEN_BY_TWO: readonly Case[] = [
  ...givenByTwo(
    "a new place for all of one part",
    [save(laptop, ofJudo, "all", { place: "Pool" })],
    [
      "10-15 18:00 Karate",
      "10-15 19:30 Judo, Pool",
      "10-22 18:00 Karate",
      "10-22 19:30 Judo, Pool",
      "10-29 19:30 Match",
      "11-05 18:00 Karate",
      "11-05 19:30 Judo, Pool",
    ],
  ),
  ...givenByTwo(
    "one part is deleted, then the other one gets a new place",
    [
      task(laptop, fourth, "Racket"),
      remove(laptop, ofKarate, "all"),
      save(laptop, second, "all", { place: "Pool" }),
    ],
    [
      "10-15 19:30 Judo, Pool",
      "10-22 19:30 Judo, Pool",
      "10-29 19:30 Match, [Racket]",
      "11-05 19:30 Judo, Pool",
    ],
  ),
  ...givenByTwo(
    "it is deleted, and shows in neither",
    [remove(laptop, fourth, "this")],
    [
      "10-15 18:00 Karate",
      "10-15 19:30 Judo",
      "10-22 18:00 Karate",
      "10-22 19:30 Judo",
      "11-05 18:00 Karate",
      "11-05 19:30 Judo",
    ],
  ),
  ...givenByTwo(
    "it repeats, and neither shows a date of its own there",
    [
      save(laptop, fourth, "this", {
        repeat: { unit: "day", every: 1, until: "2026-10-31" },
      }),
    ],
    [
      "10-15 18:00 Karate",
      "10-15 19:30 Judo",
      "10-22 18:00 Karate",
      "10-22 19:30 Judo",
      "10-29 19:30 Match",
      "10-30 19:30 Match",
      "10-31 19:30 Match",
      "11-05 18:00 Karate",
      "11-05 19:30 Judo",
    ],
  ),
]

const TICKET: readonly Case[] = [
  ...inBothOrders(
    "the laptop moves the series, and the phone hides one date",
    {
      laptop: [save(laptop, first, "all", { days: 1 })],
      phone: [remove(phone, third, "this")],
    },
    all(
      shows(
        "10-09 18:00 Club",
        "10-16 18:00 Club",
        "10-30 18:00 Club",
        "11-06 18:00 Club",
      ),
      meets(),
    ),
  ),
  devices(
    "a date that holds only a task takes the new place of all",
    [
      task(phone, third, "Racket"),
      sync(phone),
      sync(laptop),
      save(laptop, first, "all", { place: "Stadium" }),
    ],
    all(
      shows(
        "10-08 18:00 Club, Stadium",
        "10-15 18:00 Club, Stadium",
        "10-22 18:00 Club, Stadium, [Racket]",
        "10-29 18:00 Club, Stadium",
        "11-05 18:00 Club, Stadium",
      ),
      meets(),
    ),
  ),
  ...inBothOrders(
    "a new place for all here, and for the date with a task there",
    {
      laptop: [
        task(phone, third, "Racket"),
        sync(phone),
        sync(laptop),
        save(laptop, first, "all", { place: "Stadium" }),
      ],
      phone: [save(phone, third, "this", { place: "Pool" })],
    },
    all(
      shows(
        "10-08 18:00 Club, Stadium",
        "10-15 18:00 Club, Stadium",
        "10-22 18:00 Club, Pool, [Racket]",
        "10-29 18:00 Club, Stadium",
        "11-05 18:00 Club, Stadium",
      ),
      meets(),
    ),
  ),
  devices(
    "a changed date goes with the following ones, the end moves later, and it changes again",
    [
      save(laptop, third, "this", { title: "Match" }),
      sync(laptop),
      sync(phone),
      remove(laptop, third, "following"),
      save(laptop, first, 0, { repeat: { until: last } }),
      save(laptop, third, "this", { title: "Final" }),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Final",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets(),
    ),
  ),
]

/**
 * The first date is an event of its own, and the phone deletes it. The laptop has put a
 * task on the series meanwhile, which shows on its first date: so any edit there moves the
 * task to this date, which the account has deleted.
 */
const onDeletedDate = (
  name: string,
  edits: readonly Action[],
  rest: readonly Action[] = [remove(phone, second, "all")],
): Case[] =>
  [
    {
      next: "the rest is deleted too",
      actions: [...rest, sync(phone), sync(laptop)],
      check: all(shows(), canRead(laptop, "Racket")),
    },
    {
      next: "the laptop brings the date back",
      actions: [bringBack(laptop), sync(laptop), sync(phone)],
      check: isThere,
    },
  ].map(({ next, actions, check }) =>
    devices(
      `${name}, on a deleted first date that a task moves to, and ${next}`,
      [
        save(laptop, first, "this", { title: "Match" }),
        sync(laptop),
        sync(phone),
        add(laptop),
        type(laptop, "Racket"),
        remove(phone, first, "this"),
        sync(phone),
        ...edits,
        sync(laptop),
        sync(phone),
        ...actions,
      ],
      check,
    ),
  )

const ON_DELETED_DATE: readonly Case[] = [
  ...onDeletedDate("a new title for this date", [
    save(laptop, first, "this", { title: "Final" }),
  ]),
  ...onDeletedDate("a new title for another date", [
    save(laptop, third, "this", { title: "Final" }),
  ]),
  ...onDeletedDate("a new title for all", [
    save(laptop, second, "all", { title: "Final" }),
  ]),
  ...onDeletedDate("Jamais", [save(laptop, first, "following", never)], []),
]

export const SERIES_EDIT_CASES: readonly Case[] = [
  ...ACCEPTED,
  ...NEW_RISKS,
  ...ON_DELETED_START,
  ...PARTS,
  ...GIVEN_BY_TWO,
  ...TICKET,
  ...ON_DELETED_DATE,
]
