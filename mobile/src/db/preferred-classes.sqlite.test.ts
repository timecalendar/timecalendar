/** @jest-environment ./jest/node-environment.js */

import {
  and,
  calendarEvents,
  classColumns,
  classEventId,
  db,
  eq,
  examClass,
  gt,
  lt,
  matchClassEventId,
  matchClassEventIds,
  placeLearnedFields,
  preferredClass,
  setAsideRows,
  sql,
  syncState,
  userCalendars,
  writeDeviceData,
  writeStudentEdits,
  writeSyncOperations,
} from "@/db"
import {
  addAgain,
  remove as removeCalendar,
  setVisible,
  upsert as upsertCalendar,
  type UserCalendar,
} from "@/features/calendar-sources/data/user-calendars"
import {
  commitSync,
  replaceAll,
} from "@/features/calendar/data/sync/repository"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"
import { classRow } from "@/test-support/task-database"

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")
jest.mock("expo-crypto", () => ({
  randomUUID: () =>
    jest
      .requireActual<typeof import("node:crypto")>("node:crypto")
      .randomUUID(),
}))

const ORIGINAL_PREFERRED_NOT_EXISTS = `not exists (
  select 1 from calendar_events as candidate
  left join user_calendars as other on other.id = candidate.user_calendar_id
  left join user_calendars as current on current.id = calendar_events.user_calendar_id
  where candidate.uid = calendar_events.uid
    and candidate.display_uid is calendar_events.display_uid
    and candidate.user_calendar_id <> calendar_events.user_calendar_id
    and (-coalesce(other.visible, -1), candidate.source_order, candidate.user_calendar_id)
      < (-coalesce(current.visible, -1), calendar_events.source_order, calendar_events.user_calendar_id)
)`

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
})

const makeCalendar = (id: string, visible = true): UserCalendar => ({
  id,
  token: `tok-${id}`,
  name: `Cal ${id}`,
  schoolName: "School",
  schoolId: undefined,
  lastUpdatedAt: new Date("2026-09-01T00:00:00.000Z"),
  createdAt: new Date("2026-09-01T00:00:00.000Z"),
  visible,
})

const subscriptionOf = (id: string): string =>
  db
    .select({ subscriptionId: userCalendars.subscriptionId })
    .from(userCalendars)
    .where(eq(userCalendars.id, id))
    .get()!.subscriptionId

/**
 * Asserts 100% row-set equality between materialized `is_preferred = 1` and the
 * original correlated `NOT EXISTS` predicate across EVERY row in `calendar_events`.
 */
function expectExactPreferredParity(): void {
  const materialized = database.sqlite
    .prepare(
      `SELECT uid, display_uid, user_calendar_id, is_preferred
       FROM calendar_events
       WHERE is_preferred = 1
       ORDER BY uid, user_calendar_id`,
    )
    .all()
  const reference = database.sqlite
    .prepare(
      `SELECT uid, display_uid, user_calendar_id, 1 AS is_preferred
       FROM calendar_events
       WHERE ${ORIGINAL_PREFERRED_NOT_EXISTS}
       ORDER BY uid, user_calendar_id`,
    )
    .all()
  expect(materialized).toEqual(reference)

  // Also verify every row's exact 0/1 flag (no stale 1s or stale 0s).
  const allMaterialized = database.sqlite
    .prepare(
      `SELECT uid, display_uid, user_calendar_id, is_preferred
       FROM calendar_events
       ORDER BY uid, user_calendar_id`,
    )
    .all()
  const allReference = database.sqlite
    .prepare(
      `SELECT uid, display_uid, user_calendar_id,
              CASE WHEN ${ORIGINAL_PREFERRED_NOT_EXISTS} THEN 1 ELSE 0 END AS is_preferred
       FROM calendar_events
       ORDER BY uid, user_calendar_id`,
    )
    .all()
  expect(allMaterialized).toEqual(allReference)
}

function explain(query: {
  toSQL: () => { sql: string; params: unknown[] }
}): string {
  const { sql: text, params } = query.toSQL()
  return (
    database.sqlite
      .prepare(`EXPLAIN QUERY PLAN ${text}`)
      .all(...(params as never[])) as { detail: string }[]
  )
    .map((row) => row.detail)
    .join(" | ")
}

describe("materialized is_preferred equivalence against correlated NOT EXISTS", () => {
  it("matches on an empty database", () => {
    expectExactPreferredParity()
  })

  it("matches on a single calendar (visible, then hidden, then visible, then deleted)", async () => {
    await upsertCalendar(makeCalendar("cal-1", true))
    await commitSync([
      classRow({ uid: "ev-1", calendarId: "cal-1" }),
      classRow({ uid: "ev-2", calendarId: "cal-1", title: "Physics" }),
    ])
    expectExactPreferredParity()

    await setVisible("cal-1", false)
    expectExactPreferredParity()

    await setVisible("cal-1", true)
    expectExactPreferredParity()

    await removeCalendar("cal-1")
    expectExactPreferredParity()
  })

  it("matches across 2, 3, and 4 overlapping calendars through every visibility toggle and deletion", async () => {
    for (const id of ["cal-a", "cal-b", "cal-c", "cal-d"]) {
      await upsertCalendar(makeCalendar(id, true))
    }
    await commitSync([
      classRow({ uid: "shared-all", calendarId: "cal-c", location: "C" }),
      classRow({ uid: "shared-all", calendarId: "cal-a", location: "A" }),
      classRow({ uid: "shared-all", calendarId: "cal-d", location: "D" }),
      classRow({ uid: "shared-all", calendarId: "cal-b", location: "B" }),
      classRow({ uid: "pair-ab", calendarId: "cal-b", location: "B" }),
      classRow({ uid: "pair-ab", calendarId: "cal-a", location: "A" }),
      classRow({ uid: "triple-bcd", calendarId: "cal-d", location: "D" }),
      classRow({ uid: "triple-bcd", calendarId: "cal-b", location: "B" }),
      classRow({ uid: "triple-bcd", calendarId: "cal-c", location: "C" }),
      classRow({ uid: "solo-d", calendarId: "cal-d", location: "Only D" }),
    ])
    expectExactPreferredParity()

    // Toggle every combination of visibility across all 4 calendars (2^4 = 16 states)
    for (let mask = 0; mask < 16; mask++) {
      await setVisible("cal-a", Boolean(mask & 1))
      await setVisible("cal-b", Boolean(mask & 2))
      await setVisible("cal-c", Boolean(mask & 4))
      await setVisible("cal-d", Boolean(mask & 8))
      expectExactPreferredParity()
    }

    // Delete calendars one by one while some are hidden
    await setVisible("cal-c", false)
    await setVisible("cal-b", true)
    expectExactPreferredParity()

    await removeCalendar("cal-a")
    expectExactPreferredParity()

    await removeCalendar("cal-b")
    expectExactPreferredParity()

    await removeCalendar("cal-c")
    expectExactPreferredParity()

    await removeCalendar("cal-d")
    expectExactPreferredParity()
  })

  it("matches across calendar sync updates, partial syncs, and display_uid remapping", async () => {
    await upsertCalendar(makeCalendar("cal-1", true))
    await upsertCalendar(makeCalendar("cal-2", true))
    await upsertCalendar(makeCalendar("cal-3", false))

    // Initial sync: reused uid with 2 meetings across 3 calendars (meeting A on cal-1 & cal-3, meeting B on cal-2)
    await commitSync([
      classRow({
        uid: "reused",
        title: "Meeting A",
        start: "2026-10-05T08:00:00.000Z",
        calendarId: "cal-3",
      }),
      classRow({
        uid: "reused",
        title: "Meeting A",
        start: "2026-10-05T08:00:00.000Z",
        calendarId: "cal-1",
      }),
      classRow({
        uid: "reused",
        title: "Meeting B",
        start: "2026-10-05T10:00:00.000Z",
        calendarId: "cal-2",
      }),
      classRow({ uid: "common", calendarId: "cal-3", location: "R3" }),
      classRow({ uid: "common", calendarId: "cal-2", location: "R2" }),
      classRow({ uid: "common", calendarId: "cal-1", location: "R1" }),
    ])
    expectExactPreferredParity()

    // Toggle cal-1 hidden -> cal-3 (hidden) becomes fallback for Meeting A; cal-2 wins for common
    await setVisible("cal-1", false)
    expectExactPreferredParity()

    // Show cal-3 -> cal-3 becomes visible winner for Meeting A (and stays after cal-2 on common)
    await setVisible("cal-3", true)
    expectExactPreferredParity()

    // Partial sync: only cal-2 comes back, with Meeting B renamed/moved to match Meeting A
    await commitSync(
      [
        classRow({
          uid: "reused",
          title: "Meeting A",
          start: "2026-10-05T08:00:00.000Z",
          calendarId: "cal-2",
        }),
        classRow({ uid: "new-only-2", calendarId: "cal-2" }),
      ],
      {
        received: new Set(["cal-2"]),
        found: new Set(["tok-cal-2", "tok-cal-1", "tok-cal-3"]),
        missing: new Set(),
      },
    )
    expectExactPreferredParity()

    // Full replaceAll with orphan calendar rows (no matching user_calendars row)
    await replaceAll([
      classRow({ uid: "orphan-test", calendarId: "cal-orphan" }),
      classRow({ uid: "orphan-test", calendarId: "cal-1" }),
    ])
    expectExactPreferredParity()

    // Adding the orphan calendar later promotes its rows according to visibility
    await upsertCalendar(makeCalendar("cal-orphan", true))
    expectExactPreferredParity()
  })

  it("matches across replaceServerCalendar (addAgain) and account sync operations", async () => {
    await upsertCalendar(makeCalendar("cal-1", true))
    await upsertCalendar(makeCalendar("cal-2", true))
    await commitSync([
      classRow({ uid: "shared", calendarId: "cal-1", location: "R1" }),
      classRow({ uid: "shared", calendarId: "cal-2", location: "R2" }),
      classRow({ uid: "only-1", calendarId: "cal-1", location: "R1" }),
    ])
    expectExactPreferredParity()

    // Mark cal-1 unavailable and replace it with cal-1-new behind the same subscription
    writeDeviceData([
      {
        do: "describeCalendar",
        calendarId: "cal-1",
        unavailableSince: "2026-09-02T00:00:00.000Z",
      },
    ])
    await addAgain(subscriptionOf("cal-1"), makeCalendar("cal-1-new", true))
    expectExactPreferredParity()

    // Account sync: hide cal-1-new, then merge cal-1-new into cal-2
    const sub1 = subscriptionOf("cal-1-new")
    const sub2 = subscriptionOf("cal-2")
    writeSyncOperations([
      { do: "put", kind: "calendar", record: sub1, fields: { visible: false } },
    ])
    expectExactPreferredParity()

    writeSyncOperations([{ do: "moveCalendar", from: sub1, to: sub2 }])
    expectExactPreferredParity()

    // Account sync: erase records + re-put a subset of calendars
    await upsertCalendar(makeCalendar("cal-3", true))
    await commitSync([
      classRow({ uid: "keep", calendarId: "cal-2" }),
      classRow({ uid: "keep", calendarId: "cal-3" }),
      classRow({ uid: "drop", calendarId: "cal-3" }),
    ])
    expectExactPreferredParity()

    writeSyncOperations([
      { do: "erase", parts: ["records"] },
      {
        do: "put",
        kind: "calendar",
        record: sub2,
        fields: { name: "Cal 2", visible: false },
        calendar: {
          id: "cal-2",
          token: "tok-cal-2",
          name: "Cal 2",
          schoolName: "School",
          createdAt: "2026-09-01T00:00:00.000Z",
          lastUpdatedAt: "2026-09-01T00:00:00.000Z",
        },
      },
    ])
    expectExactPreferredParity()
  })

  it("handles setAside and putBack including pre-migration snapshots lacking is_preferred", async () => {
    await upsertCalendar(makeCalendar("cal-1", false))
    await upsertCalendar(makeCalendar("cal-2", true))
    await commitSync([
      classRow({ uid: "shared", calendarId: "cal-1", location: "Hidden" }),
      classRow({ uid: "shared", calendarId: "cal-2", location: "Visible" }),
    ])
    expectExactPreferredParity()

    writeSyncOperations([
      { do: "setAside", savedAt: "2026-12-05T00:00:00.000Z" },
    ])
    // Strip `is_preferred` from the set_aside_rows JSON to simulate a snapshot saved before migration 0001.
    const savedRows = db.select().from(setAsideRows).all()
    for (const row of savedRows) {
      if (row.tableName !== "calendar_events") continue
      const parsed = JSON.parse(row.content) as Record<string, unknown>
      delete parsed.is_preferred
      database.sqlite
        .prepare(
          `UPDATE set_aside_rows SET content = ? WHERE table_name = ? AND row_key = ?`,
        )
        .run(JSON.stringify(parsed), row.tableName, row.rowKey)
    }

    // Wipe local data, then restore via putBack
    writeStudentEdits([
      { do: "delete", kind: "calendar", record: subscriptionOf("cal-2") },
    ])
    expectExactPreferredParity()

    expect(db.select().from(syncState).get()?.setAsideAt).toBe(
      "2026-12-05T00:00:00.000Z",
    )
    writeSyncOperations([{ do: "putBack" }])
    expectExactPreferredParity()
  })

  it("recomputes is_preferred when placeLearnedFields applies a deferred calendar visibility change", async () => {
    await upsertCalendar(makeCalendar("cal-1", true))
    await upsertCalendar(makeCalendar("cal-2", true))
    await commitSync([
      classRow({ uid: "shared", calendarId: "cal-1", location: "Room 1" }),
      classRow({ uid: "shared", calendarId: "cal-2", location: "Room 2" }),
    ])
    expectExactPreferredParity()

    const preferredBefore = db
      .select({ calendarId: calendarEvents.userCalendarId })
      .from(calendarEvents)
      .where(and(preferredClass, eq(calendarEvents.uid, "shared")))
      .all()
    expect(preferredBefore).toEqual([{ calendarId: "cal-1" }])

    // Incomplete calendar put (missing required `name`) parks `{ visible: false }`
    // in `sync_unknown` under the target subscription id.
    const sub1 = subscriptionOf("cal-1")
    writeSyncOperations([
      {
        do: "put",
        kind: "calendar",
        record: "sub-deferred",
        fields: { visible: false },
      },
      { do: "moveCalendar", from: sub1, to: "sub-deferred" },
    ])

    // Applying the deferred visibility field via `placeLearnedFields` hides `cal-1`
    // and must promote visible `cal-2` to `is_preferred = 1`.
    placeLearnedFields(new Date("2026-09-03T00:00:00.000Z"))

    expect(
      db
        .select({ visible: userCalendars.visible })
        .from(userCalendars)
        .where(eq(userCalendars.id, "cal-1"))
        .get(),
    ).toEqual({ visible: false })
    expect(
      db
        .select({
          calendarId: calendarEvents.userCalendarId,
          isPreferred: calendarEvents.isPreferred,
        })
        .from(calendarEvents)
        .where(eq(calendarEvents.uid, "shared"))
        .all()
        .sort((a, b) => a.calendarId.localeCompare(b.calendarId)),
    ).toEqual([
      { calendarId: "cal-1", isPreferred: false },
      { calendarId: "cal-2", isPreferred: true },
    ])
    expectExactPreferredParity()
  })
})

describe("EXPLAIN QUERY PLAN verification for new partial indexes and sargable lookups", () => {
  it("uses MULTI-INDEX OR for single and batch event lookups, exam partial index for exams, and covering index for titles", () => {
    const detailsPlan = explain(
      db
        .select(classColumns)
        .from(calendarEvents)
        .where(and(preferredClass, matchClassEventId("ev-1"))),
    )
    expect(detailsPlan).toContain("MULTI-INDEX OR")
    expect(detailsPlan).toContain("calendar_events_display_uid_idx")
    expect(detailsPlan).not.toMatch(/SCAN calendar_events|CORRELATED/)

    const batchPlan = explain(
      db
        .select(classColumns)
        .from(calendarEvents)
        .where(and(preferredClass, matchClassEventIds(["ev-1", "ev-2"]))),
    )
    expect(batchPlan).toContain("MULTI-INDEX OR")
    expect(batchPlan).toContain("calendar_events_display_uid_idx")
    expect(batchPlan).not.toMatch(/SCAN calendar_events|CORRELATED/)

    const examPlan = explain(
      db
        .select({ uid: classEventId })
        .from(calendarEvents)
        .where(
          and(
            preferredClass,
            examClass,
            gt(calendarEvents.endsAt, "2026-10-01T00:00:00.000Z"),
            lt(calendarEvents.startsAt, "2026-11-01T00:00:00.000Z"),
          ),
        ),
    )
    expect(examPlan).toContain("calendar_events_exam_idx")
    expect(examPlan).not.toMatch(/SCAN calendar_events|CORRELATED/)

    const countPlan = explain(
      db
        .select({ count: sql<number>`count(*)` })
        .from(calendarEvents)
        .where(and(preferredClass, eq(calendarEvents.title, "Algebra"))),
    )
    expect(countPlan).toContain(
      "COVERING INDEX calendar_events_preferred_title_idx",
    )
    expect(countPlan).not.toMatch(/CORRELATED/)

    const groupPlan = explain(
      db
        .select({
          title: calendarEvents.title,
          color: calendarEvents.color,
          occurrences: sql<number>`count(*)`,
        })
        .from(calendarEvents)
        .where(preferredClass)
        .groupBy(calendarEvents.title, calendarEvents.color),
    )
    expect(groupPlan).toContain(
      "COVERING INDEX calendar_events_preferred_title_idx",
    )
    expect(groupPlan).not.toMatch(/TEMP B-TREE|CORRELATED/)
  })
})
