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
    ).toMatchObject([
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

// The raw row as a hand-edit, a future app version or a corrupt write could
// leave it — bypassing the repository's own normalization on purpose.
function insertRawOverride(row: {
  key: string
  rawTitle: string
  customTitle?: string | null
  customColor?: string | null
  emoji?: string | null
  note?: string | null
  updatedAt?: string
}): void {
  mockSqlite.database
    .prepare(
      `INSERT INTO subject_overrides (normalized_key, raw_title, custom_title, custom_color, emoji, note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      row.key,
      row.rawTitle,
      row.customTitle ?? null,
      row.customColor ?? null,
      row.emoji ?? null,
      row.note ?? null,
      row.updatedAt ?? "2026-12-11T08:00:00.000Z",
    )
}

describe("a semester-sized feed (real SQLite)", () => {
  // 80 courses × 7 occurrences = 560 rows. Every course arrives under its
  // canonical code AND drifted spellings a real export produces (lower case,
  // a trailing space, a no-break space), plus one recolored session.
  const SUBJECTS = 80
  const OCCURRENCES = 7
  const code = (n: number) => `UE${n}_TD GR1`

  function seedSemester(order: "forward" | "reverse"): void {
    const rows: { uid: string; title: string; color: string }[] = []
    for (let n = 1; n <= SUBJECTS; n += 1) {
      const spellings = [
        code(n),
        code(n),
        code(n),
        code(n).toLowerCase(),
        `${code(n)} `,
        code(n).replace(" ", " "),
        code(n),
      ]
      spellings.forEach((title, i) =>
        rows.push({
          uid: `ev-${n}-${i}`,
          title,
          color: i === 6 ? "#E53935" : "#1E88E5",
        }),
      )
    }
    replaceCalendarEvents(order === "forward" ? rows : rows.reverse())
  }

  it("folds 560 drifted occurrences into exactly 80 subjects, in a stable order", async () => {
    seedSemester("forward")
    await saveSubjectOverride(
      { rawTitle: code(42), customTitle: "Zoologie" },
      NOW,
    )
    await saveSubjectOverride(
      { rawTitle: code(7), customColor: "#2E7D32" },
      NOW,
    )

    const started = performance.now()
    const occurrences = await listSubjectOccurrences()
    const subjects = buildSubjectList(occurrences, await listSubjectOverrides())
    const elapsedMs = performance.now() - started

    // The GROUP BY returns one row per (title, color) pair, not per event.
    expect(occurrences.length).toBeLessThan(SUBJECTS * OCCURRENCES)
    expect(subjects).toHaveLength(SUBJECTS)
    expect(new Set(subjects.map((s) => s.key)).size).toBe(SUBJECTS)
    for (const subject of subjects) {
      expect(subject.occurrences).toBe(OCCURRENCES)
      // The majority spelling and color win over the drift.
      expect(subject.rawTitle).toMatch(/^UE\d+_TD GR1$/u)
      expect(subject.feedColor).toBe("#1E88E5")
    }

    // Customized first (by effective name), then the rest in NUMERIC order:
    // UE2 sorts before UE10, as a student reads the codes.
    expect(subjects.slice(0, 2).map((s) => s.title)).toEqual([
      code(7),
      "Zoologie",
    ])
    const rest = subjects.slice(2).map((s) => s.rawTitle)
    expect(rest.slice(0, 3)).toEqual([code(1), code(2), code(3)])
    expect(rest.indexOf(code(9))).toBeLessThan(rest.indexOf(code(10)))
    expect(rest.at(-1)).toBe(code(80))

    // A tripwire for an accidental O(n²) fold, far above the expected ~ms.
    expect(elapsedMs).toBeLessThan(1000)
  })

  it("lists the same subjects whatever order the sync wrote and the read returned", async () => {
    seedSemester("forward")
    const forward = buildSubjectList(await listSubjectOccurrences(), [])
    seedSemester("reverse")
    const occurrences = await listSubjectOccurrences()
    expect(buildSubjectList(occurrences, [])).toEqual(forward)
    expect(buildSubjectList([...occurrences].reverse(), [])).toEqual(forward)
  })
})

describe("corrupt stored overrides (real SQLite)", () => {
  it("reads every malformed row without throwing, degrading field by field", async () => {
    insertRawOverride({
      key: "bad_color",
      rawTitle: "BAD_COLOR",
      customColor: "#GGGGGG",
      note: "  ",
      updatedAt: "yesterday",
    })
    insertRawOverride({
      key: "long",
      rawTitle: "LONG",
      note: `${"a".repeat(499)}👨‍💻 et la suite`,
    })
    // A lone high surrogate (a half-cut emoji) in the custom name.
    insertRawOverride({
      key: "split",
      rawTitle: "SPLIT",
      customTitle: "Algo \uD83D",
    })
    insertRawOverride({
      key: "zwj",
      rawTitle: "ZWJ",
      customTitle: "Dev 👨‍💻",
      emoji: "👨‍💻",
    })
    insertRawOverride({ key: "rtl", rawTitle: "RTL", customTitle: "رياضيات ١" })
    insertRawOverride({
      key: "invisible",
      rawTitle: "INVISIBLE",
      customTitle: "​  Réseaux ",
    })

    const overrides = await listSubjectOverrides()
    const byKey = new Map(overrides.map((o) => [o.normalizedKey, o]))
    expect(byKey.size).toBe(6)

    expect(byKey.get("bad_color")).toMatchObject({
      customColor: undefined,
      note: undefined,
      updatedAt: new Date(0),
    })
    // Capped at 500 code points, backed off to before the ZWJ emoji the cap
    // landed in: no "👨" followed by a dangling joiner.
    expect(byKey.get("long")?.note).toBe("a".repeat(499))
    // Whatever the driver made of the lone surrogate, the read is a string.
    expect(byKey.get("split")?.customTitle).toMatch(/^Algo /u)
    // A ZWJ sequence in a name is kept whole; outside the curated set as an
    // emoji, it is dropped rather than half-rendered.
    expect(byKey.get("zwj")).toMatchObject({
      customTitle: "Dev 👨‍💻",
      emoji: undefined,
    })
    expect(byKey.get("rtl")?.customTitle).toBe("رياضيات ١")
    // `trim` strips the NBSP but not U+200B, which is not whitespace.
    expect(byKey.get("invisible")?.customTitle).toBe("​  Réseaux")
  })

  it("treats a row that degraded to nothing as no customization", async () => {
    insertEvent("a", "BAD_COLOR", "#1E88E5")
    insertRawOverride({
      key: "bad_color",
      rawTitle: "BAD_COLOR",
      customColor: "blue",
      emoji: "🦄",
    })

    const overrides = await listSubjectOverrides()
    expect(
      applySubjectOverride(
        { title: "BAD_COLOR", color: "#1E88E5" },
        toSubjectOverrideMap(overrides),
      ),
    ).toMatchObject({
      title: "BAD_COLOR",
      color: "#1E88E5",
      isCustomized: false,
    })
    const [entry] = buildSubjectList(await listSubjectOccurrences(), overrides)
    expect(entry).toMatchObject({
      key: "bad_color",
      customized: false,
      override: undefined,
    })
  })
})

describe("the full lifecycle of one customization", () => {
  const FEED = { title: "INF3042_GR2_TD_S1", color: "#1E88E5" }

  async function effectiveOf(uid: string) {
    const row = mockSqlite.database
      .prepare("SELECT title, color FROM calendar_events WHERE uid = ?")
      .get(uid) as { title: string; color: string }
    return applySubjectOverride(
      row,
      toSubjectOverrideMap(await listSubjectOverrides()),
    )
  }

  it("creates, survives a sync, updates, then deletes back to the exact feed values", async () => {
    insertEvent("sync1", FEED.title, FEED.color)
    await saveSubjectOverride(
      { rawTitle: FEED.title, customTitle: "Algorithmique", emoji: "💻" },
      NOW,
    )
    expect(await effectiveOf("sync1")).toMatchObject({
      title: "Algorithmique",
      color: FEED.color,
      emoji: "💻",
      isCustomized: true,
    })

    replaceCalendarEvents([{ uid: "sync2", ...FEED }])
    expect(await effectiveOf("sync2")).toMatchObject({
      title: "Algorithmique",
      emoji: "💻",
    })

    // An edit from the editor replaces every field (the emoji is cleared).
    await saveSubjectOverride(
      {
        rawTitle: FEED.title,
        customTitle: "Algo avancée",
        customColor: "#6a1b9a",
      },
      new Date("2026-12-12T08:00:00.000Z"),
    )
    expect(await listSubjectOverrides()).toHaveLength(1)
    expect(await effectiveOf("sync2")).toMatchObject({
      title: "Algo avancée",
      color: "#6A1B9A",
      emoji: undefined,
      isCustomized: true,
    })

    await deleteSubjectOverride("inf3042_gr2_td_s1")
    expect(await effectiveOf("sync2")).toEqual({
      title: FEED.title,
      color: FEED.color,
      emoji: undefined,
      note: undefined,
      isCustomized: false,
      originalTitle: FEED.title,
      key: "inf3042_gr2_td_s1",
    })
    expect(
      mockSqlite.database
        .prepare("SELECT COUNT(*) AS n FROM subject_overrides")
        .get(),
    ).toEqual({ n: 0 })
  })

  // Until the write function handles these two (T43).
  describe("a row that also holds marks", () => {
    const mark = (key: string, hidden: number | null, exam: string | null) =>
      mockSqlite.database
        .prepare(
          "UPDATE subject_overrides SET hidden = ?, exam = ? WHERE normalized_key = ?",
        )
        .run(hidden, exam, key)
    const rows = () =>
      mockSqlite.database
        .prepare(
          "SELECT normalized_key, raw_title, custom_title, custom_color, emoji, note, hidden, exam FROM subject_overrides ORDER BY 1",
        )
        .all()
    const emptied = (
      key: string,
      hidden: number | null,
      exam: string | null,
    ) => ({
      normalized_key: key,
      raw_title: "INF3042_GR2_TD_S1",
      custom_title: null,
      custom_color: null,
      emoji: null,
      note: null,
      hidden,
      exam,
    })

    beforeEach(async () => {
      for (const normalizedKey of ["exam", "hidden", "none"])
        await upsertSubjectOverride(override({ normalizedKey }))
      mark("exam", null, "forced")
      mark("hidden", 0, null)
    })

    it("is emptied, and keeps its marks", async () => {
      for (const key of ["exam", "hidden", "none"])
        await deleteSubjectOverride(key)
      expect(rows()).toEqual([
        emptied("exam", null, "forced"),
        emptied("hidden", 0, null),
      ])
      expect(toSubjectOverrideMap(await listSubjectOverrides()).size).toBe(0)
    })

    it("keeps them when every subject is reset", async () => {
      await resetAllSubjectOverrides()
      expect(rows()).toEqual([
        emptied("exam", null, "forced"),
        emptied("hidden", 0, null),
      ])
    })
  })
})
