import {
  all,
  backUpServer,
  bringBack,
  type Case,
  demand,
  offersOf,
  remove as removeTask,
  restoreServer,
  step,
  sync,
} from "./cases"
import type { Action } from "./script"
import {
  club,
  devices,
  exam,
  first,
  fourth,
  inBothOrders,
  laptop,
  last,
  meets,
  never,
  offersPlace,
  phone,
  plain,
  remove,
  save,
  second,
  shows,
  task,
  third,
  undo,
  weekly,
} from "./seriesEditScripts"

// What the random scripts found in the judge of the calendar, each in a short one: a
// server that came back from a backup, two parts of one day, and one change alone.

const tablet = 2
const syncAll = [sync(laptop), sync(phone), sync(laptop)]
const judo = save(laptop, first, 0, { title: "Judo" })

const writtenByTheSeries: readonly Action[] = [
  save(laptop, third, "this", { title: "Match" }),
  sync(laptop),
  sync(phone),
  backUpServer,
  save(phone, third, "this", { place: "Stadium" }),
  sync(phone),
  restoreServer,
  sync(laptop),
  save(laptop, first, "all", { place: "Gym" }),
  sync(laptop),
  sync(phone),
  remove(phone, third, "this"),
  save(laptop, first, "all", { place: "Pool" }),
  ...syncAll,
]
/** The first date shows no "Pool", in one place or the other, and no device offers it. */
const showsCut = (first: string) =>
  all(
    shows(
      first,
      "10-15 18:00 Club, Notes",
      "10-22 18:00 Club, Notes",
      "10-29 18:00 Club, Notes",
      "11-05 18:00 Club, Notes",
    ),
    (end) => {
      const found = [laptop, phone].flatMap((d) => offersOf(end, d))
      demand(found.length === 0, "no device to offer anything", found)
    },
  )
const withoutPool = showsCut("10-08 18:00 Club, [Racket]")
const withPool = showsCut("10-08 18:00 Club, Pool, [Racket]")

// Seed 1008634157. The laptop cut the series, so only its first date is left there. That
// date is an event of its own, with a task. The phone does not know of the cut, and types
// a place for all: the series keeps it, and has no date left to show it.
const cutUnseen: readonly Action[] = [
  task(phone, first, "Racket"),
  sync(phone),
  sync(laptop),
  save(laptop, second, "following", { notes: "Notes" }),
]
const poolForAll = save(phone, third, "all", { place: "Pool" })
const CUT_UNSEEN: readonly Case[] = [
  devices(
    "D02, loss 3: the server comes back from a backup, a place is typed for all, and the laptop, which had cut the series, syncs first: no date shows it",
    [
      ...cutUnseen,
      restoreServer,
      poolForAll,
      sync(laptop),
      sync(phone),
      sync(laptop),
      sync(phone),
    ],
    null,
    { breaks: "CALENDAR" },
  ),
  devices(
    "the server comes back from a backup, a place is typed for all on the phone, which has not seen that the series is cut, and it syncs first: the first date shows the place",
    [
      ...cutUnseen,
      restoreServer,
      poolForAll,
      sync(phone),
      sync(laptop),
      sync(phone),
      sync(laptop),
    ],
    all(withPool, meets("partMadeMeanwhile")),
  ),
  devices(
    "a place typed for all still waits when the server comes back from a backup, and the laptop, which had cut the series, syncs first: no date shows it",
    [
      ...cutUnseen,
      poolForAll,
      restoreServer,
      sync(laptop),
      sync(phone),
      sync(laptop),
      sync(phone),
    ],
    all(withoutPool, meets("serverRestored", "partMadeMeanwhile")),
  ),
  ...inBothOrders(
    "the first date gets a task and the series is cut here, a place is typed for all there, without any restore: no date shows it",
    {
      laptop: [
        task(laptop, first, "Racket"),
        save(laptop, second, "following", { notes: "Notes" }),
      ],
      phone: [poolForAll],
    },
    all(
      withoutPool,
      meets("hiddenMeanwhile", "dateMadeMeanwhile", "partMadeMeanwhile"),
    ),
  ),
]
const RESTORED: readonly Case[] = [
  devices(
    "the server comes back from a backup, and a changed date is given back before all change",
    [
      save(laptop, third, "this", { title: "Match" }),
      sync(laptop),
      sync(phone),
      restoreServer,
      sync(phone),
      save(laptop, first, "all", { place: "Stadium" }),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Club, Stadium",
        "10-15 18:00 Club, Stadium",
        "10-22 18:00 Match",
        "10-29 18:00 Club, Stadium",
        "11-05 18:00 Club, Stadium",
      ),
      meets("restoredMeanwhile"),
    ),
  ),
  devices(
    "the server comes back from a backup of before a changed date was deleted, and all change",
    [
      save(laptop, third, "this", { title: "Match" }),
      sync(laptop),
      sync(phone),
      remove(laptop, third, "this"),
      sync(laptop),
      restoreServer,
      sync(phone),
      save(laptop, first, "all", { place: "Stadium" }),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Club, Stadium",
        "10-15 18:00 Club, Stadium",
        "10-22 18:00 Match",
        "10-29 18:00 Club, Stadium",
        "11-05 18:00 Club, Stadium",
      ),
      meets("serverRestored"),
    ),
    { accepts: ["restoredItem"] },
  ),
  devices(
    "the server comes back from a backup of before a rule, whose first date was changed alone",
    [
      save(laptop, first, 0, weekly),
      sync(laptop),
      save(laptop, first, "this", { title: "Match" }),
      restoreServer,
      sync(phone),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Match",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets(),
    ),
    { start: plain },
  ),
  // The other device gives back that the event does not repeat, before the rule comes.
  devices(
    "the server comes back from a backup of before a second rule, whose first date was changed alone",
    [
      save(laptop, first, 0, weekly),
      save(laptop, first, "following", never),
      sync(laptop),
      sync(phone),
      save(laptop, 0, 0, weekly),
      sync(laptop),
      save(laptop, first, "this", { title: "Match" }),
      restoreServer,
      sync(phone),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows("10-08 18:00 Club", "10-08 18:00 Match"),
      meets("serverRestored"),
    ),
    { start: plain, accepts: ["restore"] },
  ),
  devices(
    "the server comes back from a backup, a new title is given back too late, and the event is deleted",
    [
      judo,
      sync(laptop),
      restoreServer,
      sync(phone),
      remove(phone, first, "this"),
      sync(laptop),
      sync(phone),
      sync(laptop),
    ],
    all(shows(), meets("serverRestored")),
    { start: plain, accepts: ["restore"] },
  ),
  devices(
    "the server comes back from a backup, and the first device made the event repeat without its first date",
    [
      save(phone, first, 0, { title: "Match" }),
      sync(phone),
      save(laptop, first, 0, weekly),
      remove(laptop, first, "this"),
      restoreServer,
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets("serverRestored"),
    ),
    { start: plain, accepts: ["restore"] },
  ),
  // Seed 1850013206: the phone gives back the rule first, and the student sets the day again.
  devices(
    "the server comes back from a backup of before Jamais, whose date then moves to another day and hour: only the hour stays",
    [
      save(laptop, first, "following", never),
      sync(laptop),
      restoreServer,
      save(laptop, 0, 0, { days: 7, hour: ["19:00", 90] }),
      sync(phone),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 19:00 Club",
        "10-15 19:00 Club",
        "10-22 19:00 Club",
        "10-29 19:00 Club",
        "11-05 19:00 Club",
      ),
      meets("serverRestored"),
    ),
    { accepts: ["restore"] },
  ),
  // Seed 7119191: the tablet cut the series there, and the changed date is given back first.
  devices(
    "the server comes back from a backup of before a changed date, and two devices had typed a title there",
    [
      sync(laptop),
      sync(tablet),
      save(tablet, third, "following", { title: "Yoga" }),
      exam(laptop, third),
      sync(laptop),
      sync(phone),
      save(phone, second, "all", { days: 1, title: "Judo" }),
      restoreServer,
      sync(laptop),
      sync(phone),
      sync(tablet),
      sync(laptop),
    ],
    all(
      shows(
        "10-09 18:00 Judo",
        "10-16 18:00 Judo",
        "10-22 18:00 Club",
        "10-29 18:00 Yoga",
        "11-05 18:00 Yoga",
      ),
      meets("dateMadeMeanwhile", "partMadeMeanwhile", "serverRestored"),
    ),
    { devices: 3 },
  ),
  // Seed 1840045615: the student deletes a date that already shows the place of the series.
  devices(
    "the server comes back from a backup, the series writes in a changed date before its own place is given back, and it is deleted",
    writtenByTheSeries,
    all(
      shows(
        "10-08 18:00 Club, Pool",
        "10-15 18:00 Club, Pool",
        "10-29 18:00 Club, Pool",
        "11-05 18:00 Club, Pool",
      ),
      meets("dateDeleted", "serverRestored"),
    ),
    { accepts: ["restore"] },
  ),
  // The same, and the date is deleted before its own place is given back: a line offers it.
  devices(
    "the server comes back from a backup, the series writes in a changed date, and it is deleted before its own place is given back",
    [
      save(laptop, third, "this", { title: "Match" }),
      sync(laptop),
      sync(phone),
      backUpServer,
      save(phone, third, "this", { place: "Stadium" }),
      sync(phone),
      restoreServer,
      sync(laptop),
      save(laptop, first, "all", { place: "Gym" }),
      sync(laptop),
      step(phone),
      step(phone),
      remove(laptop, third, "this"),
      ...syncAll,
    ],
    all(
      shows(
        "10-08 18:00 Club, Gym",
        "10-15 18:00 Club, Gym",
        "10-29 18:00 Club, Gym",
        "11-05 18:00 Club, Gym",
      ),
      offersPlace(phone, "Stadium"),
    ),
  ),
]

const twoDays: Action = {
  ...club,
  repeat: { until: last, weekdays: [4, 6] },
}

/** It ends on a Sunday, three days after its last date. */
const toSunday: Action = {
  a: "addEvent",
  d: laptop,
  title: "Club",
  day: first,
  hour: ["18:00", 90],
  repeat: { until: "2026-10-18" },
}

const ONE_DAY: readonly Case[] = [
  ...inBothOrders(
    "all start later with a new rule here, and a part starts on that same day there",
    {
      laptop: [save(laptop, first, 1, { repeat: { weekdays: [3, 6] } })],
      phone: [save(phone, "2026-10-10", 0, { repeat: { every: 2 } })],
    },
    all(
      shows(
        "10-10 18:00 Club",
        "10-10 18:00 Club",
        "10-14 18:00 Club",
        "10-17 18:00 Club",
        "10-21 18:00 Club",
        "10-22 18:00 Club",
        "10-24 18:00 Club",
        "10-24 18:00 Club",
        "10-28 18:00 Club",
        "10-31 18:00 Club",
        "11-04 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets("sameDayParts", "partMadeMeanwhile"),
    ),
    laptop,
    twoDays,
  ),
  ...inBothOrders(
    "two parts start on one date, one leaves the other here, and is cut there",
    {
      laptop: [
        save(laptop, second, "following", { days: -2, title: "Judo" }),
        save(phone, second, 0, { repeat: { until: "2026-11-12" } }),
        sync(phone),
        sync(laptop),
        task(laptop, second, "Racket"),
      ],
      phone: [save(phone, fourth, 0, { repeat: { until: last } })],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-13 18:00 Judo",
        "10-15 18:00 Club, [Racket]",
        "10-20 18:00 Judo",
        "10-22 18:00 Club",
        "10-27 18:00 Judo",
        "10-29 18:00 Club",
        "10-29 18:00 Club",
        "11-03 18:00 Judo",
        "11-05 18:00 Club",
        "11-05 18:00 Club",
        "11-12 18:00 Club",
      ),
      meets("sameDayParts", "detachedPart"),
    ),
  ),
  ...inBothOrders(
    "two parts start on one date, one is kept once by Jamais, and has a task there",
    {
      laptop: [
        save(laptop, second, "following", { title: "Judo" }),
        save(phone, second, "following", { days: 1, title: "Yoga" }),
        sync(laptop),
        save(laptop, second, "following", never),
        sync(phone),
        sync(laptop),
        save(laptop, first, "all", { title: "Karate" }),
      ],
      phone: [task(phone, fourth, "Racket")],
    },
    all(
      shows(
        "10-08 18:00 Karate",
        "10-15 18:00 Judo",
        "10-16 18:00 Yoga",
        "10-23 18:00 Yoga",
        "10-29 18:00 Judo, [Racket]",
        "10-30 18:00 Yoga",
        "11-06 18:00 Yoga",
      ),
      meets("detachedPart", "twoCuts"),
    ),
  ),
]

/** The device that writes on the first date does not know that the other one took it away. */
const FIRST_TAKEN: readonly Case[] = [
  ...inBothOrders(
    "an event starts to repeat here and its first date moves, and has a task there",
    {
      laptop: [
        save(laptop, first, 0, weekly),
        save(laptop, first, "this", { days: 10 }),
      ],
      phone: [task(phone, first, "Racket")],
    },
    all(
      shows(
        "10-15 18:00 Club, [Racket]",
        "10-18 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets("startHidden"),
    ),
    laptop,
    plain,
  ),
  ...inBothOrders(
    "Jamais on the first date here, and it has a task, and there Jamais later and the first date goes",
    {
      laptop: [
        save(laptop, first, "following", never),
        task(laptop, first, "Racket"),
      ],
      phone: [
        save(phone, third, "following", never),
        remove(phone, first, "this"),
      ],
    },
    all(
      shows("10-15 18:00 Club, [Racket]", "10-22 18:00 Club"),
      meets("startHidden", "jamaisKept", "dateKept"),
    ),
  ),
]

const OTHERS: readonly Case[] = [
  // The part that covered them is gone: the dates of the series that came back show (D03).
  devices(
    "a deleted series is brought back there, and the part that covered it is kept once here",
    [
      save(laptop, second, 1, {
        repeat: { unit: "day", every: 6 },
        place: "Pool",
      }),
      remove(laptop, first, "all"),
      sync(laptop),
      save(phone, first, "all", { place: "Stadium" }),
      sync(phone),
      save(laptop, second, 0, never),
      bringBack(phone),
      sync(laptop),
      sync(phone),
      sync(laptop),
    ],
    all(
      shows(
        "10-08 18:00 Club, Stadium",
        "10-15 18:00 Club, Pool",
        "10-22 18:00 Club, Stadium",
        "10-29 18:00 Club, Stadium",
        "11-05 18:00 Club, Stadium",
      ),
      meets("coveredPart"),
    ),
  ),
  ...inBothOrders(
    "an event has new notes and is deleted here, others are typed and taken back there",
    {
      laptop: [
        save(laptop, first, 0, { notes: "Bring shoes" }),
        remove(laptop, first, "this"),
      ],
      phone: [save(phone, first, 0, { notes: "Bring water" }), undo(phone)],
    },
    all(shows(), meets()),
    laptop,
    plain,
  ),
  devices(
    "a date is kept with notes here, all move to another day there, and the first date is deleted on a third device",
    [
      sync(tablet),
      save(tablet, first, 0, never),
      save(phone, first, "all", {
        days: 3,
        repeat: { weekdays: [7] },
      }),
      save(tablet, first, 0, { notes: "Bring water" }),
      remove(laptop, first, "this"),
      sync(laptop),
      sync(phone),
      sync(tablet),
    ],
    all(
      shows(
        "10-11 18:00 Club, Bring water",
        "10-18 18:00 Club, Bring water",
        "10-25 18:00 Club, Bring water",
        "11-01 18:00 Club, Bring water",
      ),
      meets("startHidden"),
    ),
    { devices: 3 },
  ),
  ...inBothOrders(
    "a kept date repeats again on other days, with a task, and all move by a day there later",
    {
      phone: [
        save(phone, second, "this", { days: 1 }),
        save(phone, first, 0, never),
        task(phone, first, "Racket"),
        save(phone, first, 0, {
          repeat: { unit: "week", weekdays: [2, 3, 6] },
        }),
      ],
      laptop: [save(laptop, first, "all", { days: 1 })],
    },
    all(
      shows(
        "10-16 18:00 Club, [Racket]",
        "10-16 18:00 Club",
        "10-23 18:00 Club",
        "10-30 18:00 Club",
        "11-06 18:00 Club",
      ),
      meets("ruleReplaced"),
    ),
    phone,
  ),
  // The part gave none of the last dates when it was deleted.
  devices(
    "a part is deleted here, and there an undo removes the one that came after it",
    [
      save(phone, fourth, "following", { title: "Judo" }),
      save(laptop, second, "following", { days: -1 }),
      sync(phone),
      sync(laptop),
      remove(laptop, 2, "all"),
      undo(phone),
      sync(laptop),
      sync(phone),
    ],
    all(shows("10-08 18:00 Club"), meets("coveredPart", "endedMeanwhile")),
  ),
  devices(
    "two parts start on one date before a third one, and a new rule for one of them",
    [
      save(laptop, second, 1, {
        repeat: { unit: "day", every: 5 },
        place: "Stadium",
      }),
      sync(laptop),
      save(phone, second, 1, { repeat: { unit: "day", every: 2 } }),
      save(phone, "2026-10-23", 1, { days: 1 }),
      sync(phone),
      save(phone, 4, 0, { repeat: { every: 1 } }),
      sync(phone),
      sync(laptop),
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club, Stadium",
        "10-15 18:00 Club",
        "10-17 18:00 Club",
        "10-19 18:00 Club",
        "10-20 18:00 Club, Stadium",
        "10-20 18:00 Club",
        "10-21 18:00 Club",
        "10-22 18:00 Club",
        "10-24 18:00 Club",
        "10-26 18:00 Club",
        "10-28 18:00 Club",
        "10-30 18:00 Club",
        "11-01 18:00 Club",
        "11-03 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets("sameDayParts", "twoCuts", "coveredPart"),
    ),
  ),
  ...inBothOrders(
    "the series is deleted and taken back here, its first date kept by Jamais there too",
    {
      laptop: [remove(laptop, first, "all"), undo(laptop)],
      phone: [
        save(phone, first, "following", never),
        remove(phone, first, "this"),
        undo(phone),
      ],
    },
    all(
      shows(
        "10-08 18:00 Club",
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets("undoneMeanwhile", "partMadeMeanwhile"),
    ),
  ),
  // The date moved by hand stays there, also when the new rule gives that day (D03).
  devices(
    "a moved date is open, and the new rule of all gives the day where it goes",
    [
      remove(phone, first, "this"),
      save(phone, third, "this", { days: -2 }),
      save(phone, 1, "all", {
        repeat: { unit: "week", weekdays: [5] },
        place: "Stadium",
      }),
      sync(phone),
      sync(laptop),
    ],
    all(
      shows(
        "10-09 18:00 Club, Stadium",
        "10-16 18:00 Club, Stadium",
        "10-23 18:00 Club, Stadium",
        "10-23 18:00 Club, Stadium",
        "10-30 18:00 Club, Stadium",
      ),
      meets(),
    ),
  ),
]

const yoga = { title: "Yoga" }
/** An undo is a change with its own time, and the last one stays (D02 of the sync). */
const UNDONE: readonly Case[] = [
  ...inBothOrders(
    "a new title is taken back here, and typed over there just before",
    {
      laptop: [judo, sync(laptop), sync(phone)],
      phone: [save(phone, first, 0, yoga), undo(laptop)],
    },
    all(shows("10-08 18:00 Club"), meets()),
    laptop,
    plain,
  ),
  ...inBothOrders(
    "a new title is taken back here, and typed over there just after",
    {
      laptop: [judo, sync(laptop), sync(phone)],
      phone: [undo(laptop), save(phone, first, 0, yoga)],
    },
    all(shows("10-08 18:00 Yoga"), meets()),
    laptop,
    plain,
  ),
]

/** The copy that a changed date has of its series wins over no text. */
const COPIED: readonly Case[] = [
  devices(
    "all get a title that another one replaces, and a date where another title was typed is deleted",
    [
      save(laptop, first, "this", { title: "Chess" }),
      sync(laptop),
      {
        a: "editDate",
        d: phone,
        on: first,
        edit: { do: "exam", exam: "yes" },
      },
      save(phone, third, "all", yoga),
      remove(laptop, first, "this"),
      save(laptop, third, "all", { title: "Judo" }),
      sync(phone),
      sync(laptop),
    ],
    all(
      shows(
        "10-15 18:00 Judo",
        "10-22 18:00 Judo",
        "10-29 18:00 Judo",
        "11-05 18:00 Judo",
      ),
      meets("dateDeleted"),
    ),
  ),
  devices(
    "all get a place here and another one there after it, and both had changed one date alone",
    [
      task(laptop, second, "Racket"),
      save(laptop, first, "all", { place: "Pool" }),
      save(phone, first, "all", { place: "Stadium" }),
      task(phone, second, "Shoes"),
      sync(phone),
      sync(laptop),
    ],
    all(
      shows(
        "10-08 18:00 Club, Stadium",
        "10-15 18:00 Club, Stadium, [Racket, Shoes]",
        "10-22 18:00 Club, Stadium",
        "10-29 18:00 Club, Stadium",
        "11-05 18:00 Club, Stadium",
      ),
      meets("copyLost"),
    ),
  ),
  devices(
    "all get a title here and another one there after it, and a third device had made the copy",
    [
      sync(tablet),
      save(laptop, second, "this", { notes: "Bring water" }),
      save(laptop, first, "all", { title: "Judo" }),
      save(phone, first, "all", yoga),
      task(tablet, second, "Racket"),
      sync(tablet),
      sync(laptop),
      sync(phone),
      sync(tablet),
    ],
    all(
      shows(
        "10-08 18:00 Yoga",
        "10-15 18:00 Club, Bring water, [Racket]",
        "10-22 18:00 Yoga",
        "10-29 18:00 Yoga",
        "11-05 18:00 Yoga",
      ),
      meets("copyLost", "dateMadeMeanwhile"),
    ),
    { devices: 3 },
  ),
  devices(
    "the first date, which has a task, gets a title with the others here, and alone there",
    [
      task(laptop, first, "Racket"),
      sync(laptop),
      save(laptop, second, "following", { place: "Pool" }),
      sync(phone),
      save(laptop, first, "all", { title: "Judo" }),
      save(phone, first, "this", yoga),
    ],
    all(
      shows(
        "10-08 18:00 Yoga, [Racket]",
        "10-15 18:00 Club, Pool",
        "10-22 18:00 Club, Pool",
        "10-29 18:00 Club, Pool",
        "11-05 18:00 Club, Pool",
      ),
      meets("hiddenMeanwhile"),
    ),
  ),
]

/** What was typed on the series while a device had cut it, and took that back. */
const BACK_ON_SERIES: readonly Case[] = [
  devices(
    "a cut is taken back after a title for all there, which stays on the date that is kept alone",
    [
      save(laptop, second, "following", yoga),
      save(phone, third, "all", { title: "Chess" }),
      undo(laptop),
      sync(phone),
      save(phone, first, "all", { title: "Judo" }),
      sync(laptop),
      save(laptop, second, "following", { repeat: null }),
    ],
    all(
      shows("10-08 18:00 Judo", "10-15 18:00 Chess"),
      meets("dateMadeMeanwhile"),
    ),
  ),
]

/** Nothing is lost in these, and the judge had refused them. */
const REFUSED: readonly Case[] = [
  devices(
    "Jamais here and an exam there keep the first date twice, and the changed one repeats again",
    [
      save(laptop, first, "following", never),
      {
        a: "editDate",
        d: phone,
        on: first,
        answer: "this",
        edit: { do: "exam", exam: "yes" },
      },
      save(laptop, first, 0, { days: 7 }),
      sync(phone),
      sync(laptop),
      save(laptop, first, 0, {
        repeat: { unit: "day", every: 3, until: second },
      }),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-11 18:00 Club",
        "10-14 18:00 Club",
        "10-15 18:00 Club",
      ),
      meets("jamaisTwice"),
    ),
  ),
  devices(
    "a task is typed and taken away on the date that Jamais keeps, and there that date goes",
    [
      sync(tablet),
      save(laptop, second, "following", never),
      save(tablet, first, "following", never),
      task(tablet, first, "Racket"),
      removeTask(tablet),
      save(laptop, first, "all", {
        place: "Pool",
        repeat: { unit: "week", weekdays: [1, 2, 3, 4] },
      }),
      remove(phone, first, "this"),
      undo(laptop),
    ],
    all(shows("10-15 18:00 Club"), meets("dateKept")),
    { devices: 3 },
  ),
  devices(
    "an event has a task here and repeats there, and the second date moves before the first one",
    [
      task(laptop, first, "Racket"),
      save(phone, first, 0, { repeat: { unit: "day", until: "2026-10-10" } }),
      save(phone, "2026-10-10", "this", { days: -2, hour: ["09:00", 60] }),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows(
        "10-08 09:00 Club, [Racket]",
        "10-08 18:00 Club",
        "10-09 18:00 Club",
      ),
      meets(),
    ),
    { start: plain },
  ),
  devices(
    "notes are typed over those of an undo that comes later, and a third device deletes the event",
    [
      sync(tablet),
      save(laptop, first, 0, { notes: "Bring water" }),
      sync(laptop),
      sync(phone),
      save(phone, first, 0, { notes: "Bring shoes" }),
      remove(tablet, first, 0),
      undo(laptop),
      sync(laptop),
      sync(phone),
      sync(tablet),
    ],
    all(shows(), meets("dateDeleted")),
    { devices: 3, start: plain },
  ),
  devices(
    "an event is deleted and undone here, and there an exam mark is put on it: it repeats on both",
    [
      remove(phone, first, "this"),
      undo(phone),
      save(laptop, first, 0, {
        place: "Pool",
        repeat: { unit: "day", every: 3, until: "2026-10-11" },
      }),
      {
        a: "editDate",
        d: laptop,
        on: first,
        answer: "this",
        edit: { do: "exam", exam: "no" },
      },
      save(phone, first, 0, {
        repeat: { unit: "day", every: 2, until: "2026-10-10" },
      }),
      sync(laptop),
      sync(phone),
    ],
    all(
      shows("10-08 18:00 Club", "10-08 18:00 Club, Pool", "10-10 18:00 Club"),
      meets("undoneMeanwhile", "seriesDeleted"),
    ),
    { start: plain },
  ),
  devices(
    "the first date is deleted here, Jamais there, and an undo gives the rule back to a cut series",
    [
      sync(tablet),
      remove(laptop, first, "this"),
      save(tablet, second, "following", {
        repeat: { unit: "week", weekdays: [7] },
      }),
      save(phone, first, "following", never),
      save(laptop, second, "following", never),
      undo(laptop),
    ],
    all(shows("10-18 18:00 Club"), meets("ruleReplaced")),
    { devices: 3, start: toSunday },
  ),
]

// Seed 471988427. The phone moved the series unseen, so no date shows the first part any more.
const LOST_RULE: readonly Case[] = [
  devices(
    "a place typed with a new rule, which loses to the rule of the other device, and is typed over since",
    [
      save(phone, first, "this", { place: "Pool" }),
      save(laptop, third, "all", {
        place: "Gym",
        repeat: { unit: "day", every: 2 },
      }),
      save(phone, first, "all", { days: 1 }),
      save(laptop, "2026-10-12", "following", {
        title: "Judo",
        repeat: { until: "2026-10-15" },
      }),
      ...syncAll,
      save(laptop, 0, "following", never),
      save(phone, 1, "all", { place: "Stadium" }),
      ...syncAll,
    ],
    all(
      shows(
        "10-09 18:00 Club, Pool",
        "10-12 18:00 Judo, Stadium",
        "10-14 18:00 Judo, Stadium",
      ),
      meets("coveredPart", "hiddenMeanwhile", "seriesDeleted"),
    ),
  ),
]

/** The place of the series may stay there only when the phone did give its own back. */
export const SERIES_SEED_SPOTS = [
  {
    bug: "noRepair",
    one: devices(
      "the server comes back from a backup, and the series writes in a changed date, for the judge alone",
      writtenByTheSeries,
      () => undefined,
      { accepts: ["restore"] },
    ),
  },
]

export const SERIES_SEED_CASES: readonly Case[] = [
  ...REFUSED,
  ...RESTORED,
  ...CUT_UNSEEN,
  ...ONE_DAY,
  ...FIRST_TAKEN,
  ...OTHERS,
  ...UNDONE,
  ...COPIED,
  ...BACK_ON_SERIES,
  ...LOST_RULE,
  ...SERIES_SEED_SPOTS.map(({ one }) => one),
]
