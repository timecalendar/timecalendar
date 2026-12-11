/** @jest-environment ./jest/node-environment.js */

import { openDrizzleTestDatabase } from "@/test-support/drizzle-sqlite"

import type { SubjectOverride } from "./types"

// The subject_overrides repository against REAL SQLite (the committed
// migrations on node:sqlite, through Drizzle's sqlite-proxy driver): the
// upsert's conflict target, the delete, the `1 = 1` reset and the GROUP BY
// occurrence read all execute as SQL. The headline proof is the sync story: a
// customization survives calendar_events being dropped and replaced with new
// rows (new uids) for the same course, and applies to every occurrence.

const mockSqlite = openDrizzleTestDatabase()

jest.mock("@/db", () => ({
  ...jest.requireActual<object>("@/db/schema"),
  ...jest.requireActual<object>("drizzle-orm"),
  ...jest.requireActual<object>("@/db/mappers"),
  db: mockSqlite.db,
}))

// Required lazily so the hoisted @/db mock sees `mockSqlite` assigned.
const {
  deleteSubjectOverride,
  listSubjectOccurrences,
  listSubjectOverrides,
  resetAllSubjectOverrides,
  saveSubjectOverride,
  upsertSubjectOverride,
} =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./repository") as typeof import("./repository")
const { applySubjectOverride, toSubjectOverrideMap } =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./apply") as typeof import("./apply")
const { buildSubjectList } =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./subjects") as typeof import("./subjects")

const NOW = new Date("2026-12-11T08:00:00.000Z")

function insertEvent(uid: string, title: string, color = "#1E88E5"): void {
  mockSqlite.database
    .prepare(
      `INSERT INTO calendar_events (uid, title, color, group_color, starts_at, ends_at, exported_at, location, description, all_day, teachers, tags, fields, type, user_calendar_id)
       VALUES (?, ?, ?, '#0D47A1', '2026-12-14T08:00:00.000Z', '2026-12-14T10:00:00.000Z', '2026-12-11T07:00:00.000Z', NULL, NULL, 0, '[]', '[]', NULL, 'td', 'cal-1')`,
    )
    .run(uid, title, color)
}

// The sync's drop+replace (ADR 021), reduced to its SQL effect.
function replaceCalendarEvents(
  events: readonly { uid: string; title: string; color?: string }[],
): void {
  mockSqlite.database.exec("DELETE FROM calendar_events WHERE 1 = 1")
  for (const event of events) insertEvent(event.uid, event.title, event.color)
}

function override(partial: Partial<SubjectOverride> = {}): SubjectOverride {
  return {
    normalizedKey: "inf3042_gr2_td_s1",
    rawTitle: "INF3042_GR2_TD_S1",
    customTitle: "Algorithmique",
    customColor: "#1565C0",
    emoji: "💻",
    note: "Bât. Nautibus, apporter PC",
    updatedAt: NOW,
    ...partial,
  }
}

beforeEach(() => {
  mockSqlite.database.exec("DELETE FROM subject_overrides WHERE 1 = 1")
  mockSqlite.database.exec("DELETE FROM calendar_events WHERE 1 = 1")
})

afterAll(() => {
  mockSqlite.database.close()
})

describe("subject overrides repository (real SQLite)", () => {
  it("round-trips an override through the row mappers", async () => {
    await upsertSubjectOverride(override())

    await expect(listSubjectOverrides()).resolves.toEqual([override()])
    expect(
      mockSqlite.database.prepare("SELECT * FROM subject_overrides").all(),
    ).toEqual([
      {
        normalized_key: "inf3042_gr2_td_s1",
        raw_title: "INF3042_GR2_TD_S1",
        custom_title: "Algorithmique",
        custom_color: "#1565C0",
        emoji: "💻",
        note: "Bât. Nautibus, apporter PC",
        updated_at: "2026-12-11T08:00:00.000Z",
      },
    ])
  })

  it("upserts on the normalized key instead of inserting a duplicate", async () => {
    await upsertSubjectOverride(override())
    await upsertSubjectOverride(
      override({
        customTitle: "Algo avancée",
        customColor: undefined,
        emoji: undefined,
        updatedAt: new Date("2026-12-12T08:00:00.000Z"),
      }),
    )

    const rows = await listSubjectOverrides()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      customTitle: "Algo avancée",
      customColor: undefined,
      emoji: undefined,
      note: "Bât. Nautibus, apporter PC",
    })
    expect(rows[0]?.updatedAt.toISOString()).toBe("2026-12-12T08:00:00.000Z")
  })

  it("deletes one override and resets all of them", async () => {
    await upsertSubjectOverride(override())
    await upsertSubjectOverride(
      override({ normalizedKey: "mat101", rawTitle: "MAT101" }),
    )

    await deleteSubjectOverride("mat101")
    expect((await listSubjectOverrides()).map((o) => o.normalizedKey)).toEqual([
      "inf3042_gr2_td_s1",
    ])

    await resetAllSubjectOverrides()
    await expect(listSubjectOverrides()).resolves.toEqual([])
  })

  it("saveSubjectOverride writes a customization and clears an empty one", async () => {
    await expect(
      saveSubjectOverride(
        { rawTitle: "  INF3042_GR2_TD_S1 ", customTitle: " Algorithmique " },
        NOW,
      ),
    ).resolves.toBe("saved")
    expect(await listSubjectOverrides()).toEqual([
      {
        normalizedKey: "inf3042_gr2_td_s1",
        rawTitle: "INF3042_GR2_TD_S1",
        customTitle: "Algorithmique",
        customColor: undefined,
        emoji: undefined,
        note: undefined,
        updatedAt: NOW,
      },
    ])

    await expect(
      saveSubjectOverride(
        { rawTitle: "INF3042_GR2_TD_S1", customTitle: "  ", note: "" },
        NOW,
      ),
    ).resolves.toBe("cleared")
    await expect(listSubjectOverrides()).resolves.toEqual([])
  })

  it("counts occurrences per (title, color) with one GROUP BY read", async () => {
    insertEvent("a", "INF3042_GR2_TD_S1")
    insertEvent("b", "INF3042_GR2_TD_S1")
    insertEvent("c", "INF3042_GR2_TD_S1", "#E53935")
    insertEvent("d", "MAT101")

    const rows = await listSubjectOccurrences()
    expect(
      [...rows].sort((x, y) =>
        `${x.title}${x.color}`.localeCompare(`${y.title}${y.color}`),
      ),
    ).toEqual([
      { title: "INF3042_GR2_TD_S1", color: "#1E88E5", occurrences: 2 },
      { title: "INF3042_GR2_TD_S1", color: "#E53935", occurrences: 1 },
      { title: "MAT101", color: "#1E88E5", occurrences: 1 },
    ])
  })
})

describe("survival across a calendar_events drop+replace sync", () => {
  it("keeps the override and applies it to every new occurrence", async () => {
    insertEvent("sync1-a", "INF3042_GR2_TD_S1")
    insertEvent("sync1-b", "INF3042_GR2_TD_S1")
    await saveSubjectOverride(
      {
        rawTitle: "INF3042_GR2_TD_S1",
        customTitle: "Algorithmique",
        customColor: "#1565C0",
        emoji: "💻",
        note: "Bât. Nautibus, apporter PC",
      },
      NOW,
    )

    // The next sync: every row dropped, the course re-delivered under NEW uids,
    // with the cosmetic drift feeds produce (case, spacing) and a new feed color.
    replaceCalendarEvents([
      { uid: "sync2-a", title: "INF3042_GR2_TD_S1", color: "#43A047" },
      { uid: "sync2-b", title: "inf3042_gr2_td_s1 ", color: "#43A047" },
      { uid: "sync2-c", title: "INF3042_GR2_TD_S1", color: "#43A047" },
      { uid: "sync2-d", title: "MAT101" },
    ])

    const overrides = await listSubjectOverrides()
    expect(overrides).toHaveLength(1)
    const map = toSubjectOverrideMap(overrides)

    const events = mockSqlite.database
      .prepare("SELECT uid, title, color FROM calendar_events ORDER BY uid")
      .all() as { uid: string; title: string; color: string }[]
    const effective = events.map((event) => ({
      uid: event.uid,
      ...applySubjectOverride(event, map),
    }))

    for (const uid of ["sync2-a", "sync2-b", "sync2-c"]) {
      expect(effective.find((e) => e.uid === uid)).toMatchObject({
        title: "Algorithmique",
        color: "#1565C0",
        emoji: "💻",
        note: "Bât. Nautibus, apporter PC",
        isCustomized: true,
      })
    }
    expect(effective.find((e) => e.uid === "sync2-d")).toMatchObject({
      title: "MAT101",
      color: "#1E88E5",
      isCustomized: false,
    })

    // The manager folds the drifted spellings into ONE subject.
    const subjects = buildSubjectList(await listSubjectOccurrences(), overrides)
    expect(subjects.map((s) => [s.key, s.occurrences, s.customized])).toEqual([
      ["inf3042_gr2_td_s1", 3, true],
      ["mat101", 1, false],
    ])
  })

  it("keeps an override whose course left the feed, listed so it can be reset", async () => {
    insertEvent("a", "INF3042_GR2_TD_S1")
    await saveSubjectOverride(
      { rawTitle: "INF3042_GR2_TD_S1", customTitle: "Algorithmique" },
      NOW,
    )

    replaceCalendarEvents([{ uid: "b", title: "MAT101" }])

    const subjects = buildSubjectList(
      await listSubjectOccurrences(),
      await listSubjectOverrides(),
    )
    expect(subjects[0]).toMatchObject({
      key: "inf3042_gr2_td_s1",
      rawTitle: "INF3042_GR2_TD_S1",
      title: "Algorithmique",
      occurrences: 0,
      feedColor: undefined,
      customized: true,
    })
  })
})
