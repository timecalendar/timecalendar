import { all, bringBack, type Case, sync } from "./cases"
import type { Action } from "./script"
import {
  devices,
  exam,
  first,
  fourth,
  isFull,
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

// One device makes the first date an event of its own, "Match". The other, which has not
// received it, chooses "Jamais" on that date: the day shows both, and the student deletes
// "Match". The mark that hides the date in the series goes with it, or the day would show
// nothing once the series is back.

const syncBoth = [sync(phone), sync(laptop), sync(phone)]
/** On the laptop: the event that "Jamais" kept, then "Match". */
const removeMatch = remove(laptop, 1, 0)
const others = [
  "10-15 18:00 Club",
  "10-22 18:00 Club",
  "10-29 18:00 Club",
  "11-05 18:00 Club",
]
const whole = shows("10-08 18:00 Club", ...others)

type Pair = { before?: readonly Action[]; match?: Action; jamais?: Action }
const match = save(laptop, first, "this", { title: "Match" })
const jamais = save(phone, first, "following", never)
const bothShow = (pair: Pair = {}): readonly Action[] => [
  ...(pair.before ?? []),
  pair.match ?? match,
  pair.jamais ?? jamais,
  sync(phone),
  sync(laptop),
]
const deleted = (
  name: string,
  actions: readonly Action[],
  check: Case["check"],
) =>
  devices(
    `Match shows beside the date that Jamais kept, ${name}`,
    actions,
    check,
  )

const syncAll = [sync(laptop), sync(phone), sync(laptop)]
/** Seed 191001409: the phone gives back the changed dates that it deletes with the series. */
const DELETED_DAY: readonly Case[] = [
  devices(
    "a changed date is deleted, and both delete the series, one without having seen that: it shows again",
    [
      save(laptop, third, "this", { title: "Match" }),
      ...syncAll,
      remove(laptop, third, "this"),
      remove(phone, first, "all"),
      remove(laptop, first, "all"),
      undo(laptop),
      ...syncAll,
    ],
    all(whole, meets("deletedDateBack", "partOfDeletedSeries")),
  ),
  devices(
    "a changed date is deleted, and both delete the series after they have seen that: it stays deleted",
    [
      save(laptop, third, "this", { title: "Match" }),
      ...syncAll,
      remove(laptop, third, "this"),
      ...syncAll,
      remove(laptop, first, "all"),
      undo(laptop),
      remove(phone, first, "all"),
      ...syncAll,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets("partOfDeletedSeries"),
    ),
  ),
]

/** Seed 9113: the laptop deletes a changed date and makes a part, and the phone sees neither. */
const deleteThird = remove(laptop, third, "this")
const deleteAll = remove(phone, first, "all")
const judoSince = save(laptop, second, "following", { title: "Judo" })
const changeThird = [
  save(laptop, third, "this", { title: "Match" }),
  sync(laptop),
  sync(phone),
]
const DELETED_IN_PART: readonly Case[] = [
  ...[
    { name: "laptop", syncs: syncAll },
    { name: "phone", syncs: syncBoth },
  ].map(({ name, syncs }) =>
    devices(
      `a changed date is deleted here before a new part, then all go there, and the ${name} syncs first: the part shows it again`,
      [...changeThird, deleteThird, judoSince, deleteAll, ...syncs],
      all(
        shows(
          "10-15 18:00 Judo",
          "10-22 18:00 Judo",
          "10-29 18:00 Judo",
          "11-05 18:00 Judo",
        ),
        meets("partOfDeletedSeries", "deletedDateInPart"),
      ),
    ),
  ),
  devices(
    "a changed date is deleted here before a new part, then the following ones go there: the part shows it again",
    [
      ...changeThird,
      deleteThird,
      judoSince,
      remove(phone, second, "following"),
      ...syncAll,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Judo",
        "10-22 18:00 Judo",
        "10-29 18:00 Judo",
        "11-05 18:00 Judo",
      ),
      meets("twoCuts", "deletedDateInPart"),
    ),
  ),
  devices(
    "the following ones go there, then a changed date is deleted here after a new part: it stays deleted",
    [
      ...changeThird,
      remove(phone, second, "following"),
      judoSince,
      deleteThird,
      ...syncAll,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Judo",
        "10-29 18:00 Judo",
        "11-05 18:00 Judo",
      ),
      meets("twoCuts"),
    ),
  ),
  devices(
    "a date that never changed is deleted here before a new part, then all go there: it stays deleted",
    [deleteThird, judoSince, deleteAll, ...syncAll],
    all(
      shows("10-15 18:00 Judo", "10-29 18:00 Judo", "11-05 18:00 Judo"),
      meets("partOfDeletedSeries"),
    ),
  ),
  devices(
    "all go there, then a changed date is deleted here after a new part: it stays deleted",
    [...changeThird, deleteAll, judoSince, deleteThird, ...syncAll],
    all(
      shows("10-15 18:00 Judo", "10-29 18:00 Judo", "11-05 18:00 Judo"),
      meets("partOfDeletedSeries"),
    ),
  ),
]

/** Seed 1850002793: to delete another date alone says nothing of this one. */
const OTHER_DELETED: readonly Case[] = [
  { name: "laptop", syncs: syncAll },
  { name: "phone", syncs: syncBoth },
].map(({ name, syncs }) =>
  devices(
    `a changed date is deleted here in a new part, then another date and all go there, and the ${name} syncs first: the part shows it again`,
    [
      exam(laptop, second),
      judoSince,
      remove(laptop, second, "this"),
      remove(phone, fourth, "this"),
      task(phone, second, "Racket"),
      deleteAll,
      ...syncs,
    ],
    all(
      shows("10-15 18:00 Judo", "10-22 18:00 Judo", "11-05 18:00 Judo"),
      meets("partOfDeletedSeries", "deletedDateInPart"),
    ),
  ),
)

/**
 * Seed 1850004105: "Jamais" shows the first date again, which was deleted, and the end typed
 * there gives the event its rule back. The task is on the series still: on its first date.
 */
const TASK_ON_FIRST: readonly Case[] = [
  { name: "laptop", syncs: syncAll },
  { name: "phone", syncs: syncBoth },
].map(({ name, syncs }) =>
  devices(
    `the first date is deleted, Jamais and a task come on the next one here, and an end there, and the ${name} syncs first: the task is on the first date`,
    [
      remove(laptop, first, "this"),
      ...syncAll,
      save(laptop, second, "following", never),
      task(laptop, 0, "Racket"),
      save(phone, third, "following", never),
      ...syncs,
    ],
    all(
      shows(
        "10-08 18:00 Club, [Racket]",
        "10-15 18:00 Club",
        "10-22 18:00 Club",
      ),
      meets("ruleReplaced", "dateKept"),
    ),
  ),
)

/**
 * Seed 471010123: the phone keeps the first date with "Jamais", hears that it was deleted, and
 * shows it still. The end typed on the laptop gives the rule back, and the date goes. The task
 * is on the series still: on the first date that is left.
 */
const TASK_ON_NEXT = devices(
  "the first date is deleted here, and Jamais there keeps it with a task, then an end is typed here: the task is on the next date",
  [
    remove(laptop, first, "this"),
    sync(laptop),
    save(phone, first, "following", never),
    sync(phone),
    save(laptop, third, "following", never),
    task(phone, 0, "Racket"),
    ...syncAll,
  ],
  all(
    shows("10-15 18:00 Club, [Racket]", "10-22 18:00 Club"),
    meets("startHidden", "jamaisKept", "dateKept"),
  ),
)

/** The first date that shows then moves alone, and the task goes with it. */
const TASK_MOVES_ALONG: readonly Case[] = [
  devices(
    "a changed date holds a task of its series, and its form is saved as it was: nothing moves",
    [
      task(laptop, 0, "Racket"),
      save(phone, first, 0, weekly),
      save(phone, first, "this", { title: "Match" }),
      ...syncBoth,
      ...syncBoth,
      save(laptop, first, "this", {}),
      ...syncAll,
    ],
    shows(
      "10-08 18:00 Match, [Racket]",
      "10-15 18:00 Club",
      "10-22 18:00 Club",
      "10-29 18:00 Club",
      "11-05 18:00 Club",
    ),
    { start: plain },
  ),
  ...[
    { name: "laptop", syncs: syncAll },
    { name: "phone", syncs: syncBoth },
  ].map(({ name, syncs }) =>
    devices(
      `two dates move before the first one, each on its device, and become an exam with its task, and the ${name} syncs first: the later one has the task`,
      [
        task(laptop, 0, "Racket"),
        save(phone, first, 0, weekly),
        ...syncAll,
        ...syncAll,
        save(laptop, second, "this", { days: -8 }),
        save(phone, third, "this", { days: -16 }),
        exam(laptop, "2026-10-07"),
        exam(phone, "2026-10-06"),
        ...syncs,
      ],
      shows(
        "10-06 18:00 Club, [Racket]",
        "10-07 18:00 Club",
        "10-08 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      { start: plain },
    ),
  ),
  devices(
    "the first date is deleted, Jamais and a task come on the next one here, and an end there, then the first one moves alone: the task goes along",
    [
      remove(laptop, first, "this"),
      ...syncAll,
      save(laptop, second, "following", never),
      task(laptop, 0, "Racket"),
      save(phone, third, "following", never),
      ...syncAll,
      save(laptop, first, "this", { days: 9 }),
      ...syncAll,
    ],
    shows("10-15 18:00 Club", "10-17 18:00 Club, [Racket]", "10-22 18:00 Club"),
  ),
  devices(
    "a date that holds the task of its series becomes an exam, and an earlier one shows again: the task stays on the exam",
    [
      remove(laptop, first, "this"),
      ...syncAll,
      save(laptop, second, "following", never),
      sync(laptop),
      task(laptop, 0, "Racket"),
      save(phone, fourth, "following", never),
      sync(phone),
      remove(phone, first, "this"),
      sync(phone),
      sync(laptop),
      exam(laptop, second),
      undo(phone),
      ...syncBoth,
    ],
    shows(
      "10-08 18:00 Club",
      "10-15 18:00 Club, [Racket]",
      "10-22 18:00 Club",
      "10-29 18:00 Club",
    ),
  ),
  devices(
    "two deleted dates show again after Jamais on both, and the first one moves alone: the task goes along",
    [
      remove(laptop, first, "this"),
      remove(laptop, second, "this"),
      ...syncAll,
      save(laptop, third, "following", never),
      task(laptop, 0, "Racket"),
      save(phone, fourth, "following", never),
      ...syncAll,
      save(laptop, first, "this", { days: 9 }),
      ...syncAll,
    ],
    shows(
      "10-15 18:00 Club",
      "10-17 18:00 Club, [Racket]",
      "10-22 18:00 Club",
      "10-29 18:00 Club",
    ),
  ),
  devices(
    "the first date is deleted here, and Jamais there keeps it with a task, then the next date moves alone: the task goes along",
    [
      remove(laptop, first, "this"),
      sync(laptop),
      save(phone, first, "following", never),
      sync(phone),
      save(laptop, fourth, "following", never),
      task(phone, 0, "Racket"),
      ...syncBoth,
      save(phone, second, "this", { days: 9 }),
      ...syncBoth,
    ],
    shows("10-22 18:00 Club", "10-24 18:00 Club, [Racket]", "10-29 18:00 Club"),
  ),
]

/** The phone cleared the family of the event. What the account deleted still had it. */
/** The phone makes the changed date repeat, and has a line for it: the laptop had deleted it. */
const leftFamily = [
  save(laptop, third, "this", { title: "Tennis" }),
  save(laptop, first, "following", never),
  ...syncAll,
  save(phone, third, 0, { place: "Court 2" }),
  sync(phone),
  save(phone, third, 0, weekly),
  remove(laptop, third, 0),
  sync(laptop),
  sync(phone),
]
const LEFT_FAMILY = devices(
  "a changed date repeats and leaves its series here, is deleted there, and comes back from its line: it keeps its first date",
  [...leftFamily, bringBack(phone), ...syncBoth],
  shows(
    "10-08 18:00 Club",
    "10-22 18:00 Tennis, Court 2",
    "10-29 18:00 Tennis, Court 2",
    "11-05 18:00 Tennis, Court 2",
  ),
)

// The laptop never had the rule, and its event comes first. The phone offers its own again.
const BACK_WITH_AND_WITHOUT_RULE: readonly Case[] = [
  devices(
    "both devices bring a deleted event back, one of them with a rule, and the one without it syncs first: the rule is in a line",
    [...leftFamily, bringBack(laptop), bringBack(phone), ...syncAll],
    all(
      shows("10-08 18:00 Club", "10-22 18:00 Tennis, Court 2"),
      meets("broughtBackTwice"),
      offersPlace(phone, "Court 2"),
    ),
  ),
  devices(
    "both devices bring a deleted event back, one of them with a rule, and the one without it syncs first: the student brings the rule back too",
    [
      ...leftFamily,
      bringBack(laptop),
      bringBack(phone),
      ...syncAll,
      bringBack(phone),
      ...syncBoth,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-22 18:00 Tennis, Court 2",
        "10-22 18:00 Tennis, Court 2",
        "10-29 18:00 Tennis, Court 2",
        "11-05 18:00 Tennis, Court 2",
      ),
      meets(),
    ),
  ),
]

/** Nothing is lost here, but no name of the judge tells these stories: it refuses them. */
const WITHOUT_NAME: readonly Case[] = [
  {
    ...devices(
      "a deletion taken back long before says nothing of a date that a later end gives back",
      [
        remove(phone, second, "following"),
        undo(phone),
        ...syncBoth,
        save(laptop, third, "this", { title: "Match" }),
        ...syncAll,
        remove(laptop, third, "this"),
        remove(phone, third, "following"),
        save(phone, first, 0, { repeat: { until: last } }),
        ...syncAll,
      ],
      null,
    ),
    breaks: "CALENDAR",
  },
  {
    ...devices(
      "a changed date is deleted here, and its event repeats every other week there: nobody chose Jamais",
      [
        save(phone, 0, 0, { ...weekly, days: -2 }),
        sync(phone),
        sync(laptop),
        match,
        undo(phone),
        sync(phone),
        sync(laptop),
        remove(laptop, 0, 0),
        save(phone, 0, 0, {
          repeat: { unit: "week", every: 2, until: last },
          days: -2,
        }),
        ...syncBoth,
      ],
      null,
      { start: { ...plain, day: "2026-10-10" } },
    ),
    breaks: "CALENDAR",
  },
]

const tablet = 2
const match3 = save(laptop, third, "this", { title: "Match" })
const changedThird = [match3, ...syncAll]
/** Seed 966000330: "Jamais" shows the dates again that it hid, and this one was deleted. */
const HELD_DAY: readonly Case[] = [
  devices(
    "a date is deleted here, is an exam then is deleted there, and has a task before Jamais on a third device: it stays deleted",
    [
      sync(tablet),
      task(tablet, third, "Racket"),
      exam(phone, third),
      remove(laptop, third, "this"),
      save(tablet, first, "following", never),
      save(laptop, fourth, "following", never),
      remove(phone, third, "this"),
      sync(laptop),
      sync(phone),
      sync(tablet),
      sync(laptop),
    ],
    all(
      shows("10-08 18:00 Club", "10-15 18:00 Club", "10-29 18:00 Club"),
      meets("jamaisKept", "dateKept", "dateDeleted"),
    ),
    { devices: 3 },
  ),
  devices(
    "a date is changed, Jamais comes on the first one, the changed one is deleted, and the event repeats again: the day shows",
    [
      ...changedThird,
      jamais,
      ...syncBoth,
      removeMatch,
      ...syncBoth,
      save(phone, first, 0, weekly),
      ...syncBoth,
    ],
    all(whole, meets()),
  ),
  ...[
    [undo(laptop), undo(phone)],
    [undo(phone), undo(laptop)],
  ].map((undos, index) =>
    devices(
      `a date is changed here and Jamais comes there, and both are taken back, ${index === 0 ? "the change" : "Jamais"} first: the day shows`,
      [match3, sync(laptop), sync(phone), jamais, ...undos, ...syncBoth],
      all(whole, meets()),
    ),
  ),
]

/**
 * Seed 730400519: "Match" hides its date on the laptop. The phone then deletes that date and
 * chooses "Jamais", which shows it. "Match" is deleted last: its date is hidden again.
 */
const matchHere = [
  save(laptop, second, "following", { title: "Judo" }),
  save(laptop, second, "this", { title: "Match" }),
]
const shownThere = [remove(phone, second, "this"), jamais]
const removeSecond = remove(laptop, second, "this")
const lastJamais = [jamais, ...syncAll]
const judo = ["10-22 18:00 Judo", "10-29 18:00 Judo", "11-05 18:00 Judo"]
const DELETED_LAST: readonly Case[] = [
  ...[
    { name: "the laptop syncs first", syncs: syncAll },
    { name: "the phone syncs first", syncs: syncBoth },
    { name: "the account is full", syncs: syncAll, isFullThen: true },
  ].map(({ name, syncs, isFullThen = false }) =>
    devices(
      `a date is shown again there, then its changed one is deleted here, and ${name}: it stays deleted`,
      [
        ...matchHere,
        ...(isFullThen ? [sync(laptop), isFull(true)] : []),
        ...shownThere,
        removeSecond,
        ...syncs,
      ],
      all(shows("10-08 18:00 Club", ...judo), meets("twoCuts")),
    ),
  ),
  devices(
    "a date is shown again there, then its changed one is deleted here and taken back: it shows once",
    [...matchHere, ...shownThere, removeSecond, undo(laptop), ...syncAll],
    all(
      shows("10-08 18:00 Club", "10-15 18:00 Match", ...judo),
      meets("partMadeMeanwhile", "twoCuts"),
    ),
  ),
  devices(
    "a date of a new part is deleted here, and Jamais, which has not seen that, shows it there",
    [...matchHere, remove(phone, second, "this"), removeSecond, ...lastJamais],
    all(
      shows("10-08 18:00 Club", "10-15 18:00 Judo", ...judo),
      meets("twoCuts", "hiddenDateBack"),
    ),
  ),
  devices(
    "a date of a new part is deleted here, and Jamais, which has seen that, leaves it deleted",
    [...matchHere, removeSecond, ...syncAll, ...lastJamais],
    all(shows("10-08 18:00 Club", ...judo), meets()),
  ),
  devices(
    "the first date is shown again there, then its changed one is deleted here: it stays deleted",
    [
      match,
      remove(phone, first, "this"),
      save(phone, second, "following", never),
      remove(laptop, first, "this"),
      undo(phone),
      ...syncAll,
    ],
    all(shows(...others), meets()),
  ),
  devices(
    "a date that no mark hides is deleted, and Jamais comes there: it stays deleted",
    [removeSecond, jamais, ...syncAll],
    all(shows("10-08 18:00 Club"), meets()),
  ),
]

/**
 * Nothing here says what must show: the judge alone refuses a deletion that does not say
 * that its date is hidden.
 */
export const FREED_DAY_SPOTS = [
  {
    bug: "deletedDateNotSaid",
    one: devices(
      "a date is shown again there, then its changed one is deleted here, for the judge alone",
      [...matchHere, ...shownThere, removeSecond, ...syncAll],
      () => undefined,
    ),
  },
  {
    bug: "deletedDateNotSaid",
    one: devices(
      "all go there, then a changed date is deleted here, for the judge alone",
      [...changeThird, deleteAll, judoSince, deleteThird, ...syncAll],
      () => undefined,
    ),
  },
]

/** Two parts give the changed date, and it is of neither. */
const OF_TWO_PARTS: readonly Case[] = [
  [laptop, phone],
  [phone, laptop],
].map((order) =>
  devices(
    `two parts give a changed date, which is deleted: it stays hidden in both, and the ${order[0] === laptop ? "laptop" : "phone"} syncs first`,
    [
      save(laptop, second, "following", { title: "Judo" }),
      match3,
      save(phone, second, "following", { title: "Karate" }),
      ...order.map((one) => sync(one)),
      ...syncAll,
      remove(laptop, third, 0),
      ...syncAll,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Judo",
        "10-15 18:00 Karate",
        "10-29 18:00 Judo",
        "10-29 18:00 Karate",
        "11-05 18:00 Judo",
        "11-05 18:00 Karate",
      ),
      meets("sameDayParts"),
    ),
  ),
)

/** On a device that has neither part, "Jamais" shows the date again before "Match" goes. */
const SHOWN_IN_TWO_PARTS = [
  {
    name: "is deleted here: it stays deleted",
    leaves: remove(laptop, third, 0),
    met: ["sameDayParts", "twoCuts"] as const,
  },
  {
    name: "repeats here: the date of the two stays hidden",
    leaves: save(laptop, third, 0, {
      repeat: { unit: "week", until: "2026-10-29" },
    }),
    own: ["10-22 18:00 Match", "10-29 18:00 Match"],
    // The third device deleted that date without a word of its new series.
    met: ["sameDayParts", "twoCuts", "partMadeMeanwhile"] as const,
  },
].map(({ name, leaves, own = [], met }) =>
  devices(
    `a third device shows a date again that two parts give, then its changed one ${name}`,
    [
      sync(tablet),
      save(laptop, second, "following", { title: "Judo" }),
      save(phone, second, "following", { title: "Karate" }),
      match3,
      sync(laptop),
      sync(phone),
      sync(laptop),
      remove(tablet, third, "this"),
      save(tablet, first, "following", never),
      leaves,
      sync(laptop),
      sync(tablet),
      sync(phone),
      sync(laptop),
      sync(tablet),
    ],
    all(
      shows(
        ...[
          "10-08 18:00 Club",
          "10-15 18:00 Judo",
          "10-15 18:00 Karate",
          "10-29 18:00 Judo",
          "10-29 18:00 Karate",
          "11-05 18:00 Judo",
          "11-05 18:00 Karate",
          ...own,
        ].toSorted(),
      ),
      meets(...met),
    ),
    { devices: 3 },
  ),
)

/** One of them leaves the other, and only that one gives the changed date: it goes along. */
const LEAVES_WITH_DATE = devices(
  "two parts start on one day, and one leaves with a changed date, which follows it since",
  [
    match3,
    sync(laptop),
    sync(phone),
    save(laptop, second, "following", { title: "Judo", hour: ["19:30", 60] }),
    save(phone, second, "following", {
      title: "Karate",
      repeat: { until: second },
    }),
    ...syncAll,
    save(laptop, fourth, "all", { title: "Sport" }),
    ...syncAll,
    save(laptop, fourth, "all", { place: "Pool" }),
    ...syncAll,
  ],
  all(
    shows(
      "10-08 18:00 Club",
      "10-15 18:00 Karate",
      "10-15 19:30 Sport, Pool",
      "10-22 19:30 Match, Pool",
      "10-29 19:30 Sport, Pool",
      "11-05 19:30 Sport, Pool",
    ),
    meets("sameDayParts", "twoCuts"),
  ),
)

export const FREED_DAY_CASES: readonly Case[] = [
  deleted(
    "and is deleted",
    [...bothShow(), removeMatch, ...syncBoth],
    all(shows("10-08 18:00 Club"), meets()),
  ),
  deleted(
    "is deleted, and Jamais is taken back",
    [...bothShow(), removeMatch, undo(phone), ...syncBoth],
    all(whole, meets()),
  ),
  deleted(
    "is deleted, and the event repeats again on the phone",
    [...bothShow(), removeMatch, save(phone, first, 0, weekly), ...syncBoth],
    all(whole, meets()),
  ),
  deleted(
    "two days later, is deleted, and Jamais is taken back",
    [
      ...bothShow({
        match: save(laptop, first, "this", { title: "Match", days: 2 }),
      }),
      removeMatch,
      undo(phone),
      ...syncBoth,
    ],
    all(whole, meets()),
  ),
  devices(
    "a task on a date here, and there Jamais on it, then every week again on other days: the task is on the first of them",
    [
      task(laptop, second, "Books"),
      save(phone, second, "following", never),
      save(phone, second, 0, weekly),
      save(phone, second, "all", { repeat: { weekdays: [1, 2] } }),
      ...syncAll,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-19 18:00 Club, [Books]",
        "10-20 18:00 Club",
        "10-26 18:00 Club",
        "10-27 18:00 Club",
        "11-02 18:00 Club",
        "11-03 18:00 Club",
      ),
      meets("ownDateRuled"),
    ),
  ),
  devices(
    "a date is changed here, and kept two days later by Jamais there: it is deleted, Jamais is taken back, and its day stays empty",
    [
      ...bothShow({
        jamais: save(phone, first, "following", { ...never, days: 2 }),
      }),
      remove(laptop, 0, 0),
      undo(phone),
      ...syncBoth,
    ],
    all(shows(...others), meets("keptThenMoved")),
  ),
  devices(
    "a date is moved two days here, and one day with Jamais there: it is deleted, Jamais is taken back, and its day stays empty",
    [
      ...bothShow({
        match: save(laptop, first, "this", { title: "Match", days: 2 }),
        jamais: save(phone, first, "following", { ...never, days: 1 }),
      }),
      removeMatch,
      undo(phone),
      ...syncBoth,
    ],
    all(shows(...others), meets("keptThenMoved")),
  ),
  deleted(
    "in a series that moved by a day, is deleted, and Jamais is taken back",
    [
      ...bothShow({
        before: [
          save(laptop, first, "all", { days: 1 }),
          sync(laptop),
          sync(phone),
        ],
        match: save(laptop, 0, "this", { title: "Match" }),
        jamais: save(phone, 0, "following", never),
      }),
      removeMatch,
      undo(phone),
      ...syncBoth,
    ],
    all(
      shows(
        "10-09 18:00 Club",
        "10-16 18:00 Club",
        "10-23 18:00 Club",
        "10-30 18:00 Club",
        "11-06 18:00 Club",
      ),
      meets(),
    ),
  ),
  deleted(
    "on the first date of a later part, is deleted, and Jamais is taken back",
    [
      ...bothShow({
        before: [
          save(laptop, third, "following", { title: "Judo" }),
          sync(laptop),
          sync(phone),
        ],
        match: save(laptop, third, "this", { title: "Match" }),
        jamais: save(phone, third, "following", never),
      }),
      remove(laptop, 3, 0),
      undo(phone),
      ...syncBoth,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-22 18:00 Judo",
        "10-29 18:00 Judo",
        "11-05 18:00 Judo",
      ),
      meets(),
    ),
  ),
  deleted(
    "is deleted, and both are taken back",
    [
      ...bothShow(),
      removeMatch,
      undo(laptop),
      sync(laptop),
      undo(phone),
      ...syncBoth,
    ],
    all(shows("10-08 18:00 Match", ...others), meets()),
  ),
  devices(
    "a date that is not the one of Jamais is changed and deleted, and Jamais is taken back",
    [
      save(laptop, third, "this", { title: "Match" }),
      jamais,
      sync(phone),
      sync(laptop),
      removeMatch,
      undo(phone),
      ...syncBoth,
    ],
    all(
      shows(
        "10-08 18:00 Club",
        "10-15 18:00 Club",
        "10-29 18:00 Club",
        "11-05 18:00 Club",
      ),
      meets(),
    ),
  ),
  ...DELETED_DAY,
  ...DELETED_IN_PART,
  ...OTHER_DELETED,
  ...TASK_ON_FIRST,
  TASK_ON_NEXT,
  ...TASK_MOVES_ALONG,
  LEFT_FAMILY,
  ...BACK_WITH_AND_WITHOUT_RULE,
  ...WITHOUT_NAME,
  ...HELD_DAY,
  ...DELETED_LAST,
  ...FREED_DAY_SPOTS.map(({ one }) => one),
  ...OF_TWO_PARTS,
  ...SHOWN_IN_TWO_PARTS,
  LEAVES_WITH_DATE,
]
