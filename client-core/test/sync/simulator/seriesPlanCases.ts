import { add, all, type Case, step, sync, type } from "./cases"
import {
  devices,
  first,
  fourth,
  inBothOrders,
  laptop,
  last,
  meets,
  never,
  phone,
  plain,
  remove,
  save,
  second,
  shows,
  third,
  undo,
  weekly,
} from "./seriesEditScripts"
import type { Action } from "./script"

// What one edit of a date writes, and what the other device makes of it. Each script is
// there for a part of an edit that no other script needs: see `seriesEditBugs.ts`.

/** The five dates, but for these. */
const week = (changed: Readonly<Record<string, string>> = {}) =>
  ["10-08", "10-15", "10-22", "10-29", "11-05"].map(
    (day) => changed[day] ?? `${day} 18:00 Club`,
  )
/** Once their hour is another one. */
const evening = (changed: Readonly<Record<string, string>> = {}) =>
  week(changed).map((date) => date.replace("18:00", "19:30"))
const both = [sync(laptop), sync(phone)]
const racket = [add(laptop), type(laptop, "Racket")]
const match = save(laptop, third, "this", { title: "Match" })

const alone = (
  name: string,
  actions: readonly Action[],
  dates: readonly string[],
): Case => devices(name, [...actions, ...both], all(shows(...dates), meets()))

export const SERIES_PLAN_CASES: readonly Case[] = [
  // --- One date ---
  alone(
    "the first date moves after the second one, with its task",
    [...racket, save(laptop, first, "this", { days: 8 })],
    ["10-15 18:00 Club", "10-16 18:00 Club, [Racket]", ...week().slice(2)],
  ),
  alone(
    "the first date is deleted, and its task with it",
    [...racket, remove(laptop, first, "this")],
    week().slice(1),
  ),
  devices(
    "the phone has a changed date without its mark, deletes it, and changes that date again",
    [
      match,
      step(laptop),
      sync(phone),
      remove(phone, second, "following"),
      sync(phone),
      save(phone, first, "all", { repeat: { until: last } }),
      save(phone, third, "this", { title: "Final" }),
      sync(phone),
      sync(laptop),
    ],
    shows(...week({ "10-22": "10-22 18:00 Final" })),
    { page: 1 },
  ),
  // --- All of them ---
  alone(
    "a new title and a new hour for all, beside two changed dates",
    [
      save(laptop, third, "this", { title: "Match", hour: ["09:15", 120] }),
      save(laptop, fourth, "this", { place: "Pool" }),
      ...both,
      save(laptop, first, "all", { title: "Judo", hour: ["19:30", 60] }),
    ],
    [
      "10-08 19:30 Judo",
      "10-15 19:30 Judo",
      "10-22 09:15 Match",
      "10-29 19:30 Judo, Pool",
      "11-05 19:30 Judo",
    ],
  ),
  ...inBothOrders(
    "a new title for all here, and for a date with another place there",
    {
      phone: [
        save(laptop, fourth, "this", { place: "Pool" }),
        ...both,
        save(phone, fourth, "this", { title: "Final" }),
      ],
      laptop: [save(laptop, first, "all", { title: "Judo" })],
    },
    all(
      shows(
        "10-08 18:00 Judo",
        "10-15 18:00 Judo",
        "10-22 18:00 Judo",
        "10-29 18:00 Final, Pool",
        "11-05 18:00 Judo",
      ),
      meets(),
    ),
    phone,
  ),
  alone(
    "Jamais, then every week again, beside a changed date of before",
    [
      match,
      save(laptop, first, "following", never),
      save(laptop, first, 0, weekly),
    ],
    [...week().slice(0, 3), "10-22 18:00 Match", ...week().slice(3)],
  ),
  // --- The following ones ---
  alone(
    "a part of a part",
    [
      save(laptop, second, "following", { title: "Judo" }),
      save(laptop, fourth, "following", { title: "Karate" }),
    ],
    [
      "10-08 18:00 Club",
      "10-15 18:00 Judo",
      "10-22 18:00 Judo",
      "10-29 18:00 Karate",
      "11-05 18:00 Karate",
    ],
  ),
  alone(
    "a part takes the date that shows the task of the series",
    [
      save(laptop, first, "this", { days: 8 }),
      ...racket,
      save(laptop, second, "following", { title: "Judo" }),
    ],
    [
      "10-15 18:00 Judo, [Racket]",
      "10-16 18:00 Club",
      "10-22 18:00 Judo",
      "10-29 18:00 Judo",
      "11-05 18:00 Judo",
    ],
  ),
  alone(
    "Jamais on a later date",
    [save(laptop, third, "following", never)],
    week().slice(0, 3),
  ),
  alone(
    "Jamais on a part with a deleted date, and the first series ends later",
    [
      save(laptop, third, "following", { title: "Judo" }),
      remove(laptop, fourth, "this"),
      save(laptop, third, "following", never),
      save(laptop, first, "all", { repeat: { until: last } }),
    ],
    week({ "10-22": "10-22 18:00 Judo" }),
  ),
  alone(
    "a changed date goes with the following ones, and the end moves later",
    [
      match,
      ...both,
      remove(laptop, third, "following"),
      save(laptop, first, "all", { repeat: { until: last } }),
    ],
    week(),
  ),
  // The one that is changed leaves its family, and must then say where the next part ends it.
  ...inBothOrders(
    "two parts start on one date, and one gets a new title here, an earlier end there",
    {
      phone: [
        save(laptop, fourth, "following", { title: "Final" }),
        ...both,
        save(laptop, second, "following", {
          title: "Judo",
          hour: ["19:30", 60],
        }),
        save(phone, second, "following", { title: "Karate" }),
        sync(phone),
        ...both,
        save(phone, second, "all", { repeat: { until: second } }),
      ],
      laptop: [save(laptop, second, "all", { title: "Boxing" })],
    },
    shows(
      "10-08 18:00 Club",
      "10-15 18:00 Boxing",
      "10-15 19:30 Judo",
      "10-22 19:30 Judo",
      "10-29 18:00 Final",
      "11-05 18:00 Final",
    ),
    phone,
  ),
  // --- While the question is open ---
  alone(
    "a new place for all arrives before the answer, and is in the part too",
    [
      save(phone, first, "all", { place: "Pool" }),
      sync(phone),
      {
        ...save(laptop, third, "following", { title: "Judo" }),
        asked: [sync(laptop)],
      },
    ],
    [
      "10-08 18:00 Club, Pool",
      "10-15 18:00 Club, Pool",
      "10-22 18:00 Judo, Pool",
      "10-29 18:00 Judo, Pool",
      "11-05 18:00 Judo, Pool",
    ],
  ),
  alone(
    "the open date goes to a new part before the answer, and nothing is written",
    [
      save(phone, second, "following", { place: "Pool" }),
      sync(phone),
      {
        ...save(laptop, third, "this", { title: "Judo" }),
        opened: [sync(laptop)],
      },
    ],
    [
      "10-08 18:00 Club",
      "10-15 18:00 Club, Pool",
      "10-22 18:00 Club, Pool",
      "10-29 18:00 Club, Pool",
      "11-05 18:00 Club, Pool",
    ],
  ),
  // --- What another device changed while the form was open ---
  ...(
    [
      [
        "a title for one date keeps the new hour of the others",
        { hour: ["19:30", 60] },
        third,
        "this",
        { title: "Judo" },
        evening({ "10-22": "10-22 19:30 Judo" }),
      ],
      [
        "Jamais keeps the new hour",
        { hour: ["19:30", 60] },
        third,
        0,
        never,
        evening().slice(0, 3),
      ],
      [
        "another day keeps the new hour",
        { hour: ["19:30", 60] },
        third,
        "this",
        { days: 1 },
        evening({ "10-22": "10-23 19:30 Club" }),
      ],
      [
        "another day with two days of the week shows once",
        { hour: ["19:30", 60] },
        third,
        "following",
        { days: 1, repeat: { weekdays: [2, 5] } },
        [
          "10-08 19:30 Club",
          "10-15 19:30 Club",
          "10-23 19:30 Club",
          "10-27 19:30 Club",
          "10-30 19:30 Club",
          "11-03 19:30 Club",
        ],
      ],
    ] as const
  ).map(([name, elsewhere, on, answer, typed, dates]) =>
    alone(
      name,
      [
        save(phone, first, "all", elsewhere),
        sync(phone),
        { ...save(laptop, on, answer, typed), opened: [sync(laptop)] },
      ],
      dates,
    ),
  ),
  ...(
    [
      [
        "a new interval on a changed date keeps the day where it went elsewhere",
        0,
        { repeat: { every: 2 } },
        [
          "10-08 18:00 Club",
          "10-15 18:00 Club",
          "10-23 18:00 Match",
          "11-05 18:00 Club",
        ],
      ],
      [
        "the day that was typed is that day, also when the date moved elsewhere",
        "this",
        { days: 2 },
        week({ "10-22": "10-24 18:00 Match" }),
      ],
    ] as const
  ).map(([name, answer, typed, dates]) =>
    alone(
      name,
      [
        match,
        ...both,
        save(phone, third, "this", { days: 1 }),
        sync(phone),
        { ...save(laptop, third, answer, typed), opened: [sync(laptop)] },
      ],
      dates,
    ),
  ),
  devices(
    "an event gets another hour while the form makes it repeat",
    [
      save(phone, first, 0, { hour: ["19:30", 60] }),
      sync(phone),
      { ...save(laptop, first, 0, weekly), opened: [sync(laptop)] },
      ...both,
    ],
    all(shows(...evening()), meets()),
    { start: plain },
  ),
  devices(
    "an event moves elsewhere while the form makes it repeat, on the day of the form",
    [
      save(phone, first, 0, { days: 1, hour: ["19:30", 60] }),
      sync(phone),
      { ...save(laptop, first, 0, weekly), opened: [sync(laptop)] },
      ...both,
    ],
    all(shows(...evening()), meets()),
    { start: plain },
  ),
  // --- The undo ---
  alone(
    "the following dates are deleted with a changed one, and taken back",
    [match, sync(laptop), remove(laptop, third, "following"), undo(laptop)],
    week({ "10-22": "10-22 18:00 Match" }),
  ),
  alone(
    "the following dates are deleted and taken back, then the changed one leaves the series",
    [
      save(laptop, fourth, "this", { title: "Match" }),
      sync(laptop),
      remove(laptop, third, "following"),
      undo(laptop),
      save(laptop, first, 0, { repeat: { every: 2 } }),
      save(laptop, fourth, 0, weekly),
      save(laptop, first, 0, { repeat: { every: 1 } }),
    ],
    [...week({ "10-29": "10-29 18:00 Match" }), "11-05 18:00 Match"],
  ),
  alone(
    "a series with a task, a changed date and a part is deleted, and taken back",
    [
      match,
      save(laptop, fourth, "following", { title: "Judo" }),
      ...racket,
      sync(laptop),
      remove(laptop, second, "all"),
      undo(laptop),
    ],
    [
      "10-08 18:00 Club, [Racket]",
      "10-15 18:00 Club",
      "10-22 18:00 Match",
      "10-29 18:00 Judo",
      "11-05 18:00 Judo",
    ],
  ),
  alone(
    "a part is not taken back once one of its dates is deleted elsewhere",
    [
      save(laptop, third, "following", { title: "Judo" }),
      ...both,
      remove(phone, fourth, "this"),
      sync(phone),
      sync(laptop),
      undo(laptop),
    ],
    [
      "10-08 18:00 Club",
      "10-15 18:00 Club",
      "10-22 18:00 Judo",
      "11-05 18:00 Judo",
    ],
  ),
  alone(
    "a new title and a new place are taken back, but not the title of another device",
    [
      save(laptop, first, "all", { title: "Judo", place: "Pool" }),
      ...both,
      save(phone, first, "all", { title: "Karate" }),
      sync(phone),
      sync(laptop),
      undo(laptop),
    ],
    week().map((date) => date.replace("Club", "Karate")),
  ),
]
