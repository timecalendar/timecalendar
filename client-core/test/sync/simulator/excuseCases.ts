import {
  add,
  all,
  backUpServer,
  bringBack,
  type Case,
  clock,
  clone,
  define,
  demand,
  EVENT,
  remove,
  restoreServer,
  script,
  signIn,
  signOut,
  step,
  sync,
  TASK,
  title,
  type,
} from "./cases"
import type { Day } from "../../../src/events"
import type { Action, Script } from "./script"
import { CHANGED_DATE, DATE_MARK, SERIES } from "./series"
import {
  club,
  devices,
  exam,
  first,
  fourth,
  laptop,
  last,
  meets,
  never,
  phone,
  plain,
  remove as removeDate,
  save,
  second,
  shows,
  task as addTask,
  third,
  undo,
} from "./seriesEditScripts"

// What the judge accepts, where the same excuse would hide a real loss: each of these
// scripts is right, and wrong with the bug beside it. Most have no check of their own. Where
// another rule finds the bug first, `calendarEnd.test.ts` has the condition by itself.

type Spot = { readonly bug: string; readonly one: Case }

// --- A task that moves, a restore and a refusal ----------------------------------

const [event, task] = [0, 1]
const [HERE, THERE] = [0, 1]
const move = (d: number): Action => ({ a: "changeOwner", d, n: 0, to: THERE })
const removeEvent = (d: number, n: number) => remove(d, event, n)

const moved = (
  bug: string,
  name: string,
  actions: readonly Action[],
  accepts: Case["accepts"] = [],
): Spot => ({
  bug,
  one: define(
    `excuse: ${name}`,
    script([EVENT, TASK], 0, [
      add(0, event),
      add(0, event),
      { ...type(0, "Here"), n: HERE },
      { ...type(0, "There"), n: THERE },
      add(0, task, HERE),
      type(0, "old", title, task),
      sync(0),
      sync(1),
      ...actions,
    ]),
    { accepts },
  ),
})

const [series, changed] = [0, 1]
const [seriesTitle, place] = [1, 1]
const dates = (
  bug: string,
  name: string,
  shared: number,
  actions: readonly Action[],
  accepts: Case["accepts"] = [],
): Spot => ({
  bug,
  one: define(
    `excuse: ${name}`,
    script([SERIES, CHANGED_DATE], shared, actions, { devices: 3 }),
    { accepts },
  ),
})

const SYNC: readonly Spot[] = [
  moved(
    "deletesElsewhere",
    "a task left before its event is deleted, and nobody has it any more",
    [move(1), sync(1), removeEvent(0, HERE), sync(0), sync(1)],
  ),
  moved(
    "repairedTextIgnored",
    "a restore takes a text, and the device that gives it back is not the one that deletes its event",
    [
      backUpServer,
      type(1, "Keep", title, task),
      sync(1),
      sync(0),
      move(0),
      sync(0),
      restoreServer,
      removeEvent(1, HERE),
      sync(0),
      sync(1),
    ],
  ),
  moved("moveIgnored", "a task goes to an event that is deleted later", [
    move(1),
    clock(1, 1440),
    sync(1),
    removeEvent(0, THERE),
    sync(0),
    sync(1),
  ]),
  dates(
    "refusedStays",
    "two devices make one changed date, and one of them has a title that is too long",
    1,
    [
      add(1, changed, 0),
      type(1, "Old", place, changed),
      add(0, changed, 0),
      type(0, "Only here", place, changed),
      { a: "tooLong", d: 0, n: 1 },
      sync(0),
      sync(1),
      sync(0),
    ],
    ["refused"],
  ),
  dates(
    "dateNotDiscarded",
    "a title typed on a date that another device deletes, and a third one had its own there",
    2,
    [
      type(1, "Hidden", title, changed),
      sync(1),
      type(0, "Match", title, changed),
      type(0, "Match", seriesTitle, series),
      type(0, "Wide", seriesTitle, series),
      remove(2, changed),
      sync(2),
      sync(0),
      sync(1),
    ],
  ),
]

// --- The dates of a series -------------------------------------------------------

const planned = (
  bug: string,
  name: string,
  actions: readonly Action[],
  start: Action = club,
): Spot => ({ bug, one: devices(`excuse, ${name}`, actions, null, { start }) })

const syncBoth = [sync(laptop), sync(phone)]
const racket = addTask(laptop, third, "Racket")

const [handball, swimming] = [{ title: "Handball" }, { title: "Swimming" }]
const match = save(laptop, last, "this", { title: "Match" })
/** Two parts of one day, and `mine` has the smaller id or the larger one. */
const twoOwners = (
  name: string,
  isFirst: boolean,
  actions: readonly Action[],
): Spot =>
  planned(
    "otherPartGoes",
    `${name}, and the other one has the ${isFirst ? "larger" : "smaller"} id`,
    [
      match,
      sync(laptop),
      sync(phone),
      ...(isFirst
        ? [
            save(laptop, second, "following", handball),
            save(phone, second, "following", swimming),
          ]
        : [
            save(phone, second, "following", swimming),
            save(laptop, second, "following", handball),
          ]),
      ...syncBoth,
      sync(laptop),
      ...actions,
      ...syncBoth,
    ],
  )
const deleteHandball = (isFirst: boolean) =>
  removeDate(laptop, isFirst ? 1 : 2, "all")

const DATES: readonly Spot[] = [
  ...[true, false].map((isFirst) =>
    twoOwners("one of two parts of one day is deleted", isFirst, [
      deleteHandball(isFirst),
    ]),
  ),
  planned("weekBefore", "a task on the third date", [racket, ...syncBoth]),
  planned("weekBeforeFound", "a task and nothing else on the third date", [
    racket,
    ...syncBoth,
  ]),
  planned(
    "weekBefore",
    "a task on the third date here, and a title for all there",
    [racket, save(phone, first, "all", { title: "Judo" }), ...syncBoth],
  ),
  planned(
    "weekBefore",
    "a task on the third date and a part from the second one here, and a place for all there",
    [
      racket,
      save(laptop, second, "following", { title: "Judo" }),
      save(phone, first, "all", { place: "Pool" }),
      ...syncBoth,
    ],
  ),
  planned("weekBefore", "a task on the third date, and both cut the series", [
    racket,
    save(laptop, second, "following", { title: "Judo" }),
    save(phone, fourth, "following", { title: "Yoga" }),
    ...syncBoth,
  ]),
  planned(
    "weekBefore",
    "an event repeats here and has a task on the third date, and moves there",
    [
      save(laptop, first, "this", { repeat: { unit: "week", until: fourth } }),
      racket,
      save(phone, first, "this", { days: 1 }),
      ...syncBoth,
    ],
    plain,
  ),
  planned(
    "weekBefore",
    "a task on the third date and a title for all here, and the series is deleted there",
    [
      racket,
      save(laptop, first, "all", { title: "Judo" }),
      removeDate(phone, first, "all"),
      ...syncBoth,
    ],
  ),
  planned(
    "familyOfAnother",
    "a series is deleted here and has a new place there, which brings it back",
    [
      removeDate(laptop, first, "all"),
      sync(laptop),
      save(phone, first, "all", { place: "Pool" }),
      sync(phone),
      bringBack(phone),
      ...syncBoth,
    ],
  ),
  planned("datesTwice", "a task, and each event of one date shows once", [
    racket,
    ...syncBoth,
  ]),
  planned("taskTwice", "one task for one tap", [racket, ...syncBoth]),
  planned(
    "placeTakesTask",
    "two devices gave the series two ends, and it has a task and a new place later",
    [
      save(laptop, first, "all", { repeat: { until: third } }),
      save(phone, first, "all", { repeat: { until: fourth } }),
      sync(laptop),
      sync(phone),
      sync(laptop),
      racket,
      ...syncBoth,
      save(laptop, first, "all", { place: "Pool" }),
      ...syncBoth,
    ],
  ),
  planned(
    "changedNotFound",
    "notes on a date with a task, and the series ends on it in the same save",
    [
      racket,
      ...syncBoth,
      save(laptop, third, 0, { notes: "Shoes", repeat: { until: third } }),
      ...syncBoth,
    ],
  ),
  planned(
    "changedNotFound",
    "a date with a task moves to a day that was deleted, and the series ends there in the same save",
    [
      removeDate(laptop, fourth, "this"),
      racket,
      ...syncBoth,
      save(laptop, third, 0, {
        days: 7,
        notes: "Shoes",
        repeat: { until: fourth },
      }),
      ...syncBoth,
    ],
  ),
  planned(
    "changedNotFound",
    "a date had moved to a day that was deleted, and the series ends there",
    [
      removeDate(laptop, fourth, "this"),
      save(laptop, third, "this", { title: "Match", days: 7 }),
      ...syncBoth,
      save(laptop, 2, 0, { notes: "Shoes", repeat: { until: fourth } }),
      ...syncBoth,
    ],
  ),
  planned(
    "earlierDatesFreed",
    "a date is deleted alone here, and later dates are deleted there and taken back",
    [
      save(laptop, second, "this", { title: "Match" }),
      ...syncBoth,
      removeDate(laptop, second, "this"),
      removeDate(phone, fourth, "following"),
      undo(phone),
      ...syncBoth,
      sync(laptop),
    ],
  ),
  planned(
    "undoneStaysHidden",
    "a deleted date is taken back here, and there the series ends later than that date",
    [
      removeDate(phone, second, "this"),
      sync(phone),
      sync(laptop),
      undo(phone),
      save(laptop, first, 0, { repeat: { until: fourth } }),
      sync(phone),
      sync(laptop),
    ],
  ),
  planned(
    "partTakesEnd",
    "a part with a title of its own is deleted and taken back here, and there the series ends before it",
    [
      save(phone, fourth, "following", { title: "Judo" }),
      removeDate(phone, fourth, "all"),
      undo(phone),
      save(laptop, first, 0, { repeat: { until: third } }),
      ...syncBoth,
    ],
  ),
]

// --- An undo, a restore and a rule that come later -----------------------------------

const pool = { place: "Pool" }
const onSecond = addTask(laptop, second, "Racket")
const twoEnds = [
  save(laptop, first, "all", { repeat: { until: third } }),
  save(phone, first, "all", { repeat: { until: fourth } }),
]

const LATER: readonly Spot[] = [
  planned(
    "undoDeletesTask",
    "a task is there before a new place for all, which is taken back",
    [
      onSecond,
      ...syncBoth,
      save(laptop, first, "all", pool),
      undo(laptop),
      ...syncBoth,
    ],
  ),
  planned(
    "undoDeletesTask",
    "a task of the other device arrives before the undo of a new place for all",
    [
      save(laptop, second, "this", { place: "Court" }),
      ...syncBoth,
      save(laptop, first, "all", pool),
      addTask(phone, second, "Racket"),
      sync(phone),
      sync(laptop),
      undo(laptop),
      ...syncBoth,
    ],
  ),
  planned(
    "undoClearsNote",
    "a note of the other device arrives before the undo of a new place for all",
    [
      save(laptop, first, "all", pool),
      save(phone, first, "all", { notes: "Keep" }),
      sync(phone),
      sync(laptop),
      undo(laptop),
      ...syncBoth,
    ],
  ),
  ...[[], [save(laptop, first, "all", { place: "Stadium" })]].map((actions) =>
    planned(
      "restoredTitleLost",
      `both devices have a title that the restored account forgot${actions.length > 0 ? ", and a new place for all" : ""}`,
      [
        save(laptop, third, "this", { title: "Match" }),
        ...syncBoth,
        restoreServer,
        sync(phone),
        ...actions,
        ...syncBoth,
      ],
    ),
  ),
  planned(
    "restoredTitleLost",
    "both devices have a title that the restored account forgot, and not the same place",
    [
      save(laptop, third, "this", { title: "Match" }),
      ...syncBoth,
      save(laptop, third, "this", { place: "Court" }),
      restoreServer,
      sync(phone),
      ...syncBoth,
    ],
  ),
  planned(
    "undoDeletesPart",
    "a note of the other device arrives on a new part before its undo",
    [
      save(laptop, third, "following", { title: "Judo" }),
      ...syncBoth,
      save(phone, third, "all", { notes: "Keep" }),
      sync(phone),
      sync(laptop),
      undo(laptop),
      ...syncBoth,
    ],
  ),
  ...[[], twoEnds].map((actions) =>
    planned(
      "undoMovesTask",
      `a task is there before an undo${actions.length > 0 ? ", and two later ends keep its date" : ""}`,
      [
        onSecond,
        save(laptop, third, "this", { place: "Training" }),
        ...syncBoth,
        save(laptop, first, "all", pool),
        save(phone, first, "all", { title: "Swimming" }),
        sync(phone),
        sync(laptop),
        undo(laptop),
        ...syncBoth,
        ...actions,
        ...syncBoth,
      ],
    ),
  ),
  planned("taskOnFirstToo", "a task on the third date, and one tap", [
    racket,
    ...syncBoth,
  ]),
  planned("dateNamedAsAnother", "a task on the date that the student opens", [
    racket,
    ...syncBoth,
  ]),
  planned("dateNamedAsAnother", "a note on the date that the student opens", [
    save(laptop, third, "this", { notes: "Keep" }),
    ...syncBoth,
  ]),
]

// --- "Jamais" on a series that came back -------------------------------------------

const [moved3, hidden5] = ["2026-10-10", "2026-10-12"] as const
const everyDay = (until: Day) => ({ unit: "day", until }) as const
const sixDays: Action = {
  a: "addEvent",
  d: laptop,
  title: "Club",
  day: first,
  hour: ["18:00", 90],
  repeat: everyDay("2026-10-13"),
}
const comeBack = [
  removeDate(phone, first, "all"),
  sync(phone),
  save(laptop, first, "all", { place: "Pool" }),
  sync(laptop),
  bringBack(laptop),
  ...syncBoth,
]
/** It names its old family, so a changed date still takes the place of its own day. */
const JAMAIS: readonly Spot[] = [
  {
    bug: "jamaisLeavesFamily",
    one: devices(
      "excuse, a series came back, then Jamais here, and there it ends a day later",
      [
        ...comeBack,
        save(laptop, moved3, "this", { hour: ["20:00", 90] }),
        removeDate(laptop, hidden5, "this"),
        ...syncBoth,
        save(laptop, first, 0, never),
        save(phone, first, "all", { repeat: everyDay("2026-10-14") }),
        ...syncBoth,
        sync(laptop),
      ],
      all(
        shows(
          "10-08 18:00 Club, Pool",
          "10-09 18:00 Club, Pool",
          "10-10 20:00 Club, Pool",
          "10-11 18:00 Club, Pool",
          // "Jamais" sets the hidden dates back to visible (D03).
          "10-12 18:00 Club, Pool",
          "10-13 18:00 Club, Pool",
          "10-14 18:00 Club, Pool",
        ),
        meets("ruleReplaced"),
      ),
      { start: sixDays },
    ),
  },
  {
    bug: "backLosesRule",
    one: devices(
      "excuse, a series came back, then Jamais",
      [...comeBack, save(laptop, first, 0, never), ...syncBoth],
      all(shows("10-08 18:00 Club, Pool"), meets()),
      { start: sixDays },
    ),
  },
]

// --- What the first random runs found -------------------------------------------------

const mark = 2
const REPEATS = [SERIES, CHANGED_DATE, DATE_MARK]
/** The number of the title, when the script says which of the items it is. */
const byNumber = 9
const typeOn = (d: number, text: string, n = 0): Action => ({
  ...type(d, text, byNumber, series),
  n,
})
/** The student types while the messages are on their way. */
const typeDuring = (
  d: number,
  text: string,
  n: number,
  before: number,
): Action => ({
  a: "sync",
  d,
  fates: [],
  busy: { before, kind: series, n, field: byNumber, value: text },
})
const seed = (
  bug: string,
  name: string,
  script: Script,
  accepts: Case["accepts"] = [],
): Spot => ({ bug, one: define(`excuse: ${name}`, script, { accepts }) })
const lostSession = (d: number): Action => ({ a: "signOut", d, mode: "ended" })
const removeData = (d: number): Action => ({ a: "signOut", d, mode: "remove" })

const TITLES: readonly Spot[] = [
  // Seed 22005295.
  seed(
    "lateEditLost",
    "a title typed after a restore, and the one before it had been sent to the server of before",
    script([...REPEATS, EVENT], 4, [
      typeOn(1, "Match", 2),
      typeDuring(1, "Pool", 2, 2),
      sync(0),
      restoreServer,
      sync(1),
      typeOn(0, "Judo", 1),
      typeDuring(0, "Yoga", 3, 3),
    ]),
  ),
  // Seed 811001256.
  seed(
    "titleNotRepaired",
    "a title typed again since a restore, and it is the one of before",
    script([SERIES], 1, [
      typeOn(0, "Large"),
      sync(0),
      typeOn(0, "Match"),
      sync(0),
      typeOn(0, "Large"),
      sync(0),
      restoreServer,
      sync(0),
      sync(1),
    ]),
  ),
  // Seed 911003332.
  seed(
    "dateTitleKept",
    "a changed date follows its series, and the only device that knows it signs out after a restore",
    script(REPEATS, 2, [
      typeOn(0, "Match"),
      sync(0),
      restoreServer,
      sync(0),
      removeData(0),
      sync(1),
    ]),
  ),
]

// --- The hidden dates that join an account ---------------------------------------

const signedOut = { signedIn: false }
/** A date is deleted, then the whole series, and both can still be taken back. */
const deleteAll = [
  club,
  removeDate(laptop, second, "this"),
  removeDate(laptop, first, "all"),
]
const undoLate = (
  name: string,
  actions: readonly Action[],
  kinds: readonly string[],
) =>
  define(`excuse: ${name}`, script([EVENT], 0, actions, signedOut), {
    check: ({ accounts: [account = []] }) => {
      const found = account.map(({ kind }) => kind)
      const isRight = found.toSorted().join() === kinds.join()
      demand(isRight, `the account to have ${kinds.join() || "nothing"}`, found)
    },
  })
/**
 * The same Club on two devices. The laptop adds a task to the 15th and deletes the series:
 * its mark of that date hides nothing. It joins an empty account, then the phone joins.
 */
const beside = (
  name: string,
  onPhone: readonly Action[],
  onLaptop: readonly Action[],
  dates: readonly string[],
): Spot => ({
  bug: "lostMarkGoes",
  one: define(
    `excuse: ${name}, and the first device had a task and deleted the series`,
    script(
      [TASK],
      0,
      [
        { ...club, d: phone },
        clone(phone),
        addTask(laptop, second, "Books"),
        removeDate(laptop, first, "all"),
        ...onLaptop,
        ...onPhone,
        sync(phone),
        sync(laptop),
        sync(phone),
      ],
      { ...signedOut, devices: 1, page: 1 },
    ),
    { check: all(shows(...dates), meets()) },
  ),
})
const joins = (d: number) => [signIn(d), sync(d)]
const WEEKS = ["10-08", "10-15", "10-22", "10-29", "11-05"]
const deleteNoted = [
  save(phone, first, "all", { notes: "Keep me" }),
  removeDate(phone, first, "all"),
]
const allNoted = WEEKS.map((day) => `${day} 18:00 Club, Keep me`)
const MARKS: readonly Spot[] = [
  beside(
    "the other signs in and takes its own deletion back",
    [...deleteNoted, signIn(phone), undo(phone)],
    joins(laptop),
    allNoted,
  ),
  beside(
    "the other had sent its own deletion, and takes it back",
    [sync(phone), undo(phone)],
    [...joins(phone), ...deleteNoted, sync(phone), ...joins(laptop)],
    allNoted,
  ),
  beside(
    "the same series is typed again, and the other brings its own",
    [signIn(phone)],
    [club, ...joins(laptop)],
    WEEKS.map((day) => `${day} 18:00 Club`),
  ),
  {
    bug: "undoneInPart",
    one: undoLate(
      "a deleted series is taken back after a joining, which left its hidden date out",
      [...deleteAll, signIn(laptop), undo(laptop), sync(laptop)],
      [],
    ),
  },
  {
    bug: "markOfDeviceLost",
    one: undoLate(
      "a deleted series is taken back before a joining, with its hidden date",
      [...deleteAll, undo(laptop), signIn(laptop), sync(laptop)],
      ["dateMark", "personalEvent"],
    ),
  },
  seed(
    "lostMarkGoes",
    "a hidden date whose series is nowhere stays out of the account",
    script(
      REPEATS,
      0,
      [
        signIn(0),
        add(1, series),
        add(1, mark),
        remove(1, series),
        signIn(1),
        sync(0),
      ],
      signedOut,
    ),
  ),
  seed(
    "markOfDeviceLost",
    "a hidden date goes to the account with its series",
    script(
      REPEATS,
      0,
      [signIn(0), add(1, series), add(1, mark), signIn(1), sync(0)],
      signedOut,
    ),
  ),
  // Seed 916004109.
  seed(
    "markOfAccountLost",
    "a hidden date goes to an account that has its series, and the device has it no more",
    script(
      REPEATS,
      1,
      [
        signOut(1),
        signIn(1, 1),
        sync(1),
        signOut(0),
        add(0, mark),
        remove(0, series),
        signIn(0, 1),
        sync(0),
      ],
      { accounts: 2 },
    ),
  ),
]

/**
 * Accepted by the design of the sync, and the judge keeps refusing it (seed 1311005416): the
 * phone gives back the title of before, so its screen does not show the new one yet. The
 * account takes the later title, but "Jamais" has left the old one on a date of its own.
 */
const STILL_REFUSED = devices(
  "a title shows nowhere, and Jamais comes from a device that had received it under a repair",
  [
    restoreServer,
    step(phone),
    save(laptop, first, "all", { title: "Judo" }),
    save(laptop, first, "this", { title: "Match" }),
    sync(laptop),
    step(phone),
    save(phone, second, "following", never),
    ...syncBoth,
  ],
  null,
)

/**
 * Accepted by `design.md` of the repeating events, and the judge keeps refusing it: an event
 * made to repeat again keeps the last rule typed, the end of the phone, and has no date at
 * all. The notes that "Jamais" got here are on it, and show nowhere. Seed 191000599 led to
 * this, and passes: a student read its notes on another date, and typed others there.
 */
const RULE_WITHOUT_DATE = devices(
  "notes with Jamais on an event that repeats again on other days here, and Jamais on the second date there",
  [
    save(laptop, fourth, "this", { notes: "Own" }),
    save(laptop, first, "following", { ...never, notes: "Keep" }),
    save(laptop, first, 0, { repeat: { unit: "week", weekdays: [1, 5] } }),
    save(phone, second, "following", never),
    ...syncBoth,
  ],
  null,
)

/** No text is lost in these, and to know them the judge would have to excuse too much. */
const SEEDS_REFUSED: readonly Case[] = [
  {
    ...devices(
      "seed 322007115: a date of a new part moves here, is deleted alone, and shows again when all go there",
      [
        addTask(laptop, second, "Racket"),
        save(phone, second, "following", { repeat: { unit: "day", every: 5 } }),
        save(phone, second, "this", { days: 7 }),
        removeDate(phone, third, "this"),
        removeDate(laptop, first, "all"),
        ...syncBoth,
      ],
      null,
    ),
    breaks: "CALENDAR",
  },
  {
    ...devices(
      "seed 986000865: a changed first date repeats here, and moves with the series there: the first date is missing",
      [
        exam(laptop, first),
        save(laptop, first, "following", never),
        save(laptop, first, 0, { repeat: { unit: "day", every: 5 } }),
        exam(phone, first),
        save(phone, first, "all", { repeat: { weekdays: [1, 5] } }),
        ...syncBoth,
      ],
      null,
    ),
    breaks: "CALENDAR",
  },
]

/** The judge refused these, and nothing is lost in them but what the design accepts. */
const ALLOWED: readonly Case[] = [
  { ...STILL_REFUSED, breaks: "CALENDAR" },
  { ...RULE_WITHOUT_DATE, breaks: "CALENDAR" },
  ...SEEDS_REFUSED,
  devices(
    "seed 322013516: notes are taken back here before a restore, and those of the other device stay",
    [
      backUpServer,
      save(phone, first, 0, { notes: "Bring water" }),
      save(laptop, first, 0, { notes: "Bring shoes" }),
      undo(laptop),
      step(laptop),
      restoreServer,
    ],
    null,
    { start: plain, accepts: ["restore"] },
  ),
  define(
    "seed 811001256: a title typed again, and the restore takes one that another device typed between",
    script(
      [SERIES],
      1,
      [
        typeOn(0, "Match"),
        typeOn(0, "Large"),
        typeOn(1, "Wide"),
        { a: "signOut", d: 1, mode: "remove", online: true },
        sync(0),
        typeOn(0, "Match"),
        typeOn(0, "Large"),
        lostSession(0),
        restoreServer,
      ],
      { devices: 3 },
    ),
    { accepts: ["notSentYet", "restore"] },
  ),
  define(
    "seed 911003332: a changed date follows its series over a title typed there before, and its device signs out",
    script(
      REPEATS,
      2,
      [
        restoreServer,
        { a: "sync", d: 2, fates: ["ok", "loseAnswer"] },
        sync(1),
        { a: "sync", d: 0, fates: ["ok", "loseAnswer"] },
        sync(1),
        { a: "edit", d: 1, kind: 4, n: 2, field: 6 },
        {
          a: "sync",
          d: 0,
          fates: [],
          busy: { before: 3, kind: 1, n: 2, field: 3 },
        },
        {
          a: "tabs",
          d: 0,
          fates: [],
          busy: { before: 2, kind: 3, n: 4, field: 5 },
        },
        sync(1),
        removeData(0),
      ],
      { devices: 3 },
    ),
  ),
]

// --- A date taken back, and a deletion that a backup forgot ------------------------

const tablet = 2
const BACK: readonly Spot[] = [
  {
    bug: "seriesTitleIgnored",
    one: devices(
      "a title for all does not reach a part made there, and an end typed here is taken back",
      [
        save(phone, third, "following", { title: "Yoga" }),
        undo(phone),
        sync(phone),
        save(phone, last, "following", { days: -1 }),
        save(laptop, first, "all", { title: "Judo" }),
        save(laptop, last, "following", {
          place: "Pool",
          repeat: { until: "2026-11-15" },
        }),
        sync(laptop),
        undo(laptop),
      ],
      all(
        shows(
          "10-08 18:00 Judo",
          "10-15 18:00 Judo",
          "10-22 18:00 Judo",
          "10-29 18:00 Judo",
          "11-04 18:00 Club",
          "11-11 18:00 Club",
          "11-18 18:00 Club",
        ),
        meets("partMadeMeanwhile"),
      ),
      { start: { ...club, repeat: { until: "2026-11-20" } } },
    ),
  },
  {
    bug: "seriesHourIgnored",
    one: devices(
      "a backup forgets a deletion, and an hour is taken back while another day starts the series",
      [
        sync(tablet),
        removeDate(laptop, first, "this"),
        sync(laptop),
        save(tablet, first, 0, {
          repeat: { unit: "day", every: 5, until: last },
        }),
        save(phone, first, 0, { hour: ["20:00", 90] }),
        restoreServer,
        sync(phone),
        save(tablet, first, "all", {
          place: "Pool",
          repeat: {
            unit: "week",
            weekdays: [1, 2, 3, 5, 7],
            until: "2026-10-12",
          },
        }),
        sync(tablet),
        undo(phone),
      ],
      all(
        shows("10-09 18:00 Club, Pool", "10-11 18:00 Club, Pool"),
        meets("serverRestored"),
      ),
      { devices: 3, start: plain, accepts: ["restoredItem"] },
    ),
  },
  {
    bug: "partForgetsRule",
    one: devices(
      "two parts start on one date, and one goes to another weekday while the other leaves",
      [
        save(phone, third, "following", { days: 1, title: "Yoga" }),
        save(laptop, third, "following", { title: "Judo" }),
        sync(laptop),
        sync(phone),
        save(laptop, third, 0, {
          place: "Pool",
          repeat: { unit: "week", weekdays: [1] },
        }),
        save(phone, 7, "all", { notes: "Bring water" }),
        sync(phone),
      ],
      all(
        shows(
          "10-08 18:00 Club",
          "10-15 18:00 Club",
          "10-23 18:00 Yoga, Bring water",
          "10-26 18:00 Judo, Pool",
          "10-30 18:00 Yoga, Bring water",
          "11-02 18:00 Judo, Pool",
          "11-06 18:00 Yoga, Bring water",
          "11-09 18:00 Judo, Pool",
          "11-13 18:00 Yoga, Bring water",
        ),
        meets("partMadeMeanwhile", "detachedPart"),
      ),
      { start: { ...club, repeat: { until: "2026-11-12" } } },
    ),
  },
]

export const EXCUSE_SPOTS: readonly Spot[] = [
  ...BACK,
  ...SYNC,
  ...DATES,
  ...LATER,
  ...JAMAIS,
  ...TITLES,
  ...MARKS,
]
export const EXCUSE_CASES: readonly Case[] = [
  ...EXCUSE_SPOTS.map(({ one }) => one),
  ...ALLOWED,
]
