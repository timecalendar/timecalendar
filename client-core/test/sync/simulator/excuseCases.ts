import {
  add,
  backUpServer,
  bringBack,
  type Case,
  clock,
  define,
  EVENT,
  remove,
  restoreServer,
  script,
  sync,
  TASK,
  title,
  type,
} from "./cases"
import type { Action } from "./script"
import { CHANGED_DATE, SERIES } from "./series"
import {
  club,
  devices,
  first,
  fourth,
  laptop,
  last,
  phone,
  plain,
  remove as removeDate,
  save,
  second,
  task as addTask,
  third,
  undo,
} from "./seriesEditScripts"

// What the judge accepts, where the same excuse would hide a real loss: each of these
// scripts is right, and wrong with the bug beside it. They have no check of their own.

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

export const EXCUSE_SPOTS: readonly Spot[] = [...SYNC, ...DATES, ...LATER]
export const EXCUSE_CASES: readonly Case[] = EXCUSE_SPOTS.map(({ one }) => one)
