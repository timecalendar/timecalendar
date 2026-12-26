import type { Repeat } from "../../../src/events"
import { getDerivedId } from "../../../src/sync/engine"
import {
  AT,
  EVENT,
  field,
  id,
  LATER,
  MEANWHILE,
  page,
  request,
  server,
  stored,
  SYNC,
  writtenAt,
} from "./data"
import type { Exchange } from "./types"

// An event that repeats, one of its dates changed, and one removed
// (docs/projects/repeating-events/design.md).

const RULE: Repeat = {
  from: "2026-10-15",
  shift: 0,
  every: 1,
  unit: "week",
  weekdays: null,
  until: null,
  zone: "Europe/Paris",
}

const on = (day: string) => ({
  startsAt: `${day}T16:00:00Z`,
  endsAt: `${day}T18:00:00Z`,
})
const BASKET = {
  title: "Basket",
  color: "#C2410C",
  location: "Gymnase A",
} as const
const PRACTICE = { ...BASKET, time: on("2026-10-15"), repeat: RULE } as const

/** The name of a date of the practice: the first series, and the day of its rule. */
const dateOf = (day: string) => ({ event: EVENT, day })
const markOf = (day: string) => getDerivedId("dateMark", EVENT, day)
const changedDateOf = (day: string) => getDerivedId("changedDate", EVENT, day)

const CHANGED = "2026-10-22"
const REMOVED = "2026-10-29"
/** The event that replaces a date starts as a copy of the series, without its rule. */
const copyOn = (day: string) => ({
  ...BASKET,
  time: on(day),
  partOf: dateOf(day),
})

export const SERIES: Exchange[] = [
  {
    ...SYNC,
    name: "a series, with one date changed and one removed",
    about:
      "The changed date is an event of its own. Its copy of the series is a repair, which only fills, and the place that was typed comes after. A mark hides each of the two dates in the series.",
    before: server(20, []),
    request: request(20, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 20,
        set: PRACTICE,
      },
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: changedDateOf(CHANGED),
        at: null,
        seen: 20,
        set: copyOn(CHANGED),
      },
      {
        id: id("c", 3),
        kind: "personalEvent",
        record: changedDateOf(CHANGED),
        at: MEANWHILE,
        seen: 20,
        set: { location: "Gymnase B" },
      },
      {
        id: id("c", 4),
        kind: "dateMark",
        record: markOf(CHANGED),
        at: MEANWHILE,
        seen: 20,
        set: { date: dateOf(CHANGED), hidden: true },
      },
      {
        id: id("c", 5),
        kind: "dateMark",
        record: markOf(REMOVED),
        at: LATER,
        seen: 20,
        set: { date: dateOf(REMOVED), hidden: true },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 21 },
        { id: id("c", 2), status: "ok", version: 22 },
        { id: id("c", 3), status: "ok", version: 23 },
        { id: id("c", 4), status: "ok", version: 24 },
        { id: id("c", 5), status: "ok", version: 25 },
      ],
      records: [
        { kind: "personalEvent", record: EVENT, version: 21, fields: PRACTICE },
        {
          kind: "personalEvent",
          record: changedDateOf(CHANGED),
          version: 23,
          fields: { ...copyOn(CHANGED), location: "Gymnase B" },
        },
        {
          kind: "dateMark",
          record: markOf(CHANGED),
          version: 24,
          fields: { date: dateOf(CHANGED), hidden: true },
        },
        {
          kind: "dateMark",
          record: markOf(REMOVED),
          version: 25,
          fields: { date: dateOf(REMOVED), hidden: true },
        },
      ],
      position: 25,
      count: 4,
    },
  },
  {
    ...SYNC,
    name: "the same date changed on two devices",
    about:
      "Both wrote the same event and the same mark, because both ids come from the name of the date. The copy of the second one fills nothing, and the title typed there joins the place typed on the first one.",
    before: server(24, [
      stored("personalEvent", EVENT, 21, PRACTICE),
      stored(
        "personalEvent",
        changedDateOf(CHANGED),
        22,
        copyOn(CHANGED),
        { location: field("Gymnase B", 23, AT) },
        "1970-01-01T00:00:00Z",
      ),
      stored(
        "dateMark",
        markOf(CHANGED),
        24,
        { date: dateOf(CHANGED), hidden: true },
        {},
        AT,
      ),
    ]),
    request: request(21, [
      {
        id: id("c", 6),
        kind: "personalEvent",
        record: changedDateOf(CHANGED),
        at: null,
        seen: 21,
        set: copyOn(CHANGED),
      },
      {
        id: id("c", 7),
        kind: "personalEvent",
        record: changedDateOf(CHANGED),
        at: LATER,
        seen: 21,
        set: { title: "Match" },
      },
      {
        id: id("c", 8),
        kind: "dateMark",
        record: markOf(CHANGED),
        at: LATER,
        seen: 21,
        set: { date: dateOf(CHANGED), hidden: true },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 6), status: "older", version: 23 },
        { id: id("c", 7), status: "ok", version: 25 },
        { id: id("c", 8), status: "ok", version: 26, older: ["date"] },
      ],
      records: [
        {
          kind: "personalEvent",
          record: changedDateOf(CHANGED),
          version: 25,
          fields: {
            ...copyOn(CHANGED),
            title: "Match",
            location: "Gymnase B",
          },
        },
        {
          kind: "dateMark",
          record: markOf(CHANGED),
          version: 26,
          fields: { date: dateOf(CHANGED), hidden: true },
        },
      ],
      position: 26,
      count: 3,
    },
  },
  {
    ...SYNC,
    name: "a place that follows the series",
    about:
      "The place changed for all the dates, so it goes to the two changed dates as repairs. On the first one, somebody else had typed a place meanwhile, which stays. On the second one, the place typed elsewhere arrives after the repair, and wins too.",
    before: server(43, [
      stored("personalEvent", EVENT, 40, PRACTICE),
      stored("personalEvent", changedDateOf(CHANGED), 41, copyOn(CHANGED), {
        location: field("Gymnase B", 43, AT),
      }),
      stored("personalEvent", changedDateOf(REMOVED), 42, copyOn(REMOVED)),
    ]),
    request: request(42, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: changedDateOf(CHANGED),
        at: null,
        seen: 42,
        set: { location: "Gymnase C" },
      },
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: changedDateOf(REMOVED),
        at: null,
        seen: 42,
        set: { location: "Gymnase C" },
      },
      {
        id: id("c", 3),
        kind: "personalEvent",
        record: changedDateOf(REMOVED),
        at: AT,
        seen: 41,
        set: { location: "Gymnase D" },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "older", version: 43 },
        { id: id("c", 2), status: "ok", version: 44 },
        { id: id("c", 3), status: "ok", version: 45 },
      ],
      records: [
        {
          kind: "personalEvent",
          record: changedDateOf(CHANGED),
          version: 43,
          fields: { ...copyOn(CHANGED), location: "Gymnase B" },
        },
        {
          kind: "personalEvent",
          record: changedDateOf(REMOVED),
          version: 45,
          fields: { ...copyOn(REMOVED), location: "Gymnase D" },
        },
      ],
      position: 45,
      count: 3,
    },
  },
  {
    ...SYNC,
    name: "a date shown again, and a series that stops",
    about:
      "A mark is never deleted: it says false. A rule is emptied, and the event keeps its first date.",
    before: server(41, [
      stored("personalEvent", EVENT, 40, PRACTICE),
      stored("dateMark", markOf(REMOVED), 41, {
        date: dateOf(REMOVED),
        hidden: true,
      }),
    ]),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "dateMark",
        record: markOf(REMOVED),
        at: AT,
        seen: 41,
        set: { hidden: false },
      },
      {
        id: id("c", 2),
        kind: "personalEvent",
        record: EVENT,
        at: AT,
        seen: 41,
        set: { repeat: null },
      },
    ]),
    answer: {
      ...page,
      results: [
        { id: id("c", 1), status: "ok", version: 42 },
        { id: id("c", 2), status: "ok", version: 43 },
      ],
      records: [
        {
          kind: "dateMark",
          record: markOf(REMOVED),
          version: 42,
          fields: { date: dateOf(REMOVED), hidden: false },
        },
        {
          kind: "personalEvent",
          record: EVENT,
          version: 43,
          fields: { ...PRACTICE, repeat: null },
        },
      ],
      position: 43,
      count: 2,
    },
  },
  {
    ...SYNC,
    name: "a series deleted while its rule changed elsewhere",
    about:
      "The deletion had not seen the new rule, so it carries the whole series, which the devices offer back. The marks of its dates stay.",
    before: server(42, [
      stored("personalEvent", EVENT, 40, PRACTICE, {
        repeat: field({ ...RULE, every: 2 }, 42, AT),
      }),
      stored("dateMark", markOf(REMOVED), 41, {
        date: dateOf(REMOVED),
        hidden: true,
      }),
    ]),
    request: request(41, [
      {
        id: id("c", 1),
        kind: "personalEvent",
        record: EVENT,
        at: LATER,
        seen: 41,
        delete: true,
        tasks: [],
      },
    ]),
    answer: {
      ...page,
      results: [{ id: id("c", 1), status: "ok", version: 43 }],
      records: [
        {
          kind: "personalEvent",
          record: EVENT,
          version: 43,
          deleted: true,
          discarded: { ...PRACTICE, repeat: { ...RULE, every: 2 } },
          discardedVersions: writtenAt(40, PRACTICE, { repeat: 42 }),
        },
      ],
      position: 43,
      count: 1,
    },
  },
  {
    ...SYNC,
    newer: true,
    name: "a rule this server does not understand",
    about:
      "A newer app adds a part to a rule, to the name of a date and to a mark. Each is refused whole: without its new part it would mean something else. An event keeps its other fields. A zone that the server does not know is accepted, because it never computes a date. A mark is never deleted.",
    before: server(41, [
      stored("personalEvent", EVENT, 40, PRACTICE),
      stored("dateMark", markOf(REMOVED), 41, {
        date: dateOf(REMOVED),
        hidden: true,
      }),
    ]),
    request: {
      ...request(41),
      format: 3,
      changes: [
        {
          id: id("c", 1),
          kind: "personalEvent",
          record: EVENT,
          at: AT,
          seen: 41,
          set: { repeat: { ...RULE, unit: "month", position: 3 } },
        },
        {
          id: id("c", 2),
          kind: "personalEvent",
          record: changedDateOf(CHANGED),
          at: AT,
          seen: 41,
          set: {
            ...copyOn(CHANGED),
            partOf: { ...dateOf(CHANGED), time: "morning" },
          },
        },
        {
          id: id("c", 3),
          kind: "dateMark",
          record: markOf(CHANGED),
          at: AT,
          seen: 41,
          set: { date: { ...dateOf(CHANGED), time: "morning" }, hidden: true },
        },
        {
          id: id("c", 4),
          kind: "personalEvent",
          record: EVENT,
          at: AT,
          seen: 41,
          set: { repeat: { ...RULE, zone: "Europe/Atlantis" } },
        },
        {
          id: id("c", 5),
          kind: "dateMark",
          record: markOf(REMOVED),
          at: AT,
          seen: 41,
          delete: true,
        },
      ],
    },
    answer: {
      ...page,
      results: [
        {
          id: id("c", 1),
          status: "refused",
          refused: [{ field: "repeat", reason: "invalid" }],
        },
        {
          id: id("c", 2),
          status: "ok",
          version: 42,
          refused: [{ field: "partOf", reason: "invalid" }],
        },
        {
          id: id("c", 3),
          status: "refused",
          refused: [{ field: "date", reason: "invalid" }],
        },
        { id: id("c", 4), status: "ok", version: 43 },
        {
          id: id("c", 5),
          status: "refused",
          refused: [{ field: null, reason: "not_deletable" }],
        },
      ],
      records: [
        {
          kind: "personalEvent",
          record: changedDateOf(CHANGED),
          version: 42,
          fields: { ...BASKET, time: on(CHANGED) },
        },
        {
          kind: "personalEvent",
          record: EVENT,
          version: 43,
          fields: { ...PRACTICE, repeat: { ...RULE, zone: "Europe/Atlantis" } },
        },
      ],
      position: 43,
      count: 3,
    },
  },
]
