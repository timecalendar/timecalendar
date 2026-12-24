/** @jest-environment ./jest/node-environment.js */

import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import { db, subjectOverrides, writeSyncOperations } from "@/db"
import {
  clearAppDatabase,
  migrateAppDatabase,
} from "@/test-support/app-database"
import type { NodeExpoDatabase } from "@/test-support/node-expo-sqlite"

import { applySubjectOverride, toSubjectOverrideMap } from "./apply"
import {
  deleteSubjectOverride,
  listSubjectOccurrences,
  listSubjectOverrides,
  resetAllSubjectOverrides,
  saveSubjectOverride,
} from "./repository"
import { buildSubjectList } from "./subjects"
import type { SubjectOverride } from "./types"

// The subject_overrides repository against REAL SQLite. The headline proof is the
// sync story: a customization survives calendar_events being dropped and replaced
// with new rows (new uids) for the same course, and applies to every occurrence.

jest.mock("expo-sqlite", () =>
  jest.requireActual<object>("@/test-support/node-expo-sqlite"),
)
jest.unmock("drizzle-orm/expo-sqlite")
jest.unmock("drizzle-orm/expo-sqlite/migrator")

let database: NodeExpoDatabase

beforeAll(async () => {
  database = await migrateAppDatabase()
})

beforeEach(() => {
  clearAppDatabase(database)
})

const NOW = new Date("2026-12-11T08:00:00.000Z")

function insertEvent(uid: string, title: string, color = "#1E88E5"): void {
  database.sqlite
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
  database.sqlite.exec("DELETE FROM calendar_events WHERE 1 = 1")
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

const LATER = new Date("2026-12-12T08:00:00.000Z")

const rows = () =>
  db
    .select()
    .from(subjectOverrides)
    .orderBy(subjectOverrides.normalizedKey)
    .all()

function seedOverride(
  partial: Partial<SubjectOverride> = {},
  marks: { hidden?: boolean; exam?: string } = {},
): void {
  const { updatedAt, ...fields } = override(partial)
  db.insert(subjectOverrides)
    .values({ ...fields, ...marks, updatedAt: updatedAt.toISOString() })
    .run()
}

describe("subject overrides repository (real SQLite)", () => {
  it("saves an edit, cleaned, and reads it back", async () => {
    await saveSubjectOverride(
      {
        key: "inf3042_gr2_td_s1",
        rawTitle: "  INF3042_GR2_TD_S1 ",
        customTitle: " Algorithmique ",
        customColor: "#1565c0",
        emoji: "💻",
        note: "Bât. Nautibus, apporter PC",
      },
      NOW,
    )
    expect(await listSubjectOverrides()).toEqual([override()])
    expect(rows()).toMatchObject([
      {
        normalizedKey: "inf3042_gr2_td_s1",
        rawTitle: "INF3042_GR2_TD_S1",
        customColor: "#1565C0",
        updatedAt: NOW.toISOString(),
      },
    ])
  })

  it("saves only the fields an edit names", async () => {
    seedOverride()
    await saveSubjectOverride(
      {
        key: "inf3042_gr2_td_s1",
        rawTitle: "INF3042_GR2_TD_S1 ",
        customTitle: "Algo avancée",
        emoji: undefined,
      },
      LATER,
    )
    expect(await listSubjectOverrides()).toEqual([
      override({
        customTitle: "Algo avancée",
        emoji: undefined,
        updatedAt: LATER,
      }),
    ])
  })

  it("saves an edit on the row it opened, when the title now gives another key", async () => {
    seedOverride({ normalizedKey: "old key" })
    await saveSubjectOverride({
      key: "old key",
      rawTitle: "INF3042_GR2_TD_S1",
      note: "Salle 4",
    })
    expect(rows()).toMatchObject([
      { normalizedKey: "old key", note: "Salle 4" },
    ])
  })

  it("does not start a row for an edit that fills nothing", async () => {
    await saveSubjectOverride({ key: "mat101", rawTitle: "MAT101", note: " " })
    expect(toSubjectOverrideMap(await listSubjectOverrides()).size).toBe(0)
  })

  it("resets one subject, then all of them", async () => {
    seedOverride()
    seedOverride({ normalizedKey: "mat101", rawTitle: "MAT101" })

    await deleteSubjectOverride("mat101")
    expect([
      ...toSubjectOverrideMap(await listSubjectOverrides()).keys(),
    ]).toEqual(["inf3042_gr2_td_s1"])

    await resetAllSubjectOverrides()
    expect(toSubjectOverrideMap(await listSubjectOverrides()).size).toBe(0)
  })

  it("case 40: resets only the subjects known here, while another device adds one", async () => {
    seedOverride()
    seedOverride({ normalizedKey: "mat101", rawTitle: "MAT101" })
    const added = { title: "Chimie", color: "#2E7D32", note: "Blouse" }
    const reset = resetAllSubjectOverrides()
    writeSyncOperations([
      { do: "put", kind: "subject", record: "chi201", fields: added },
    ])
    await reset

    const known = { customTitle: null, customColor: null, emoji: null }
    expect(rows()).toMatchObject([
      {
        normalizedKey: "chi201",
        customTitle: "Chimie",
        customColor: "#2E7D32",
        note: "Blouse",
      },
      { normalizedKey: "inf3042_gr2_td_s1", ...known, note: null },
      { normalizedKey: "mat101", ...known, note: null },
    ])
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
        key: "inf3042_gr2_td_s1",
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

    const events = database.sqlite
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
      {
        key: "inf3042_gr2_td_s1",
        rawTitle: "INF3042_GR2_TD_S1",
        customTitle: "Algorithmique",
      },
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
  database.sqlite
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
      {
        key: normalizeSubjectKey(code(42)),
        rawTitle: code(42),
        customTitle: "Zoologie",
      },
      NOW,
    )
    await saveSubjectOverride(
      {
        key: normalizeSubjectKey(code(7)),
        rawTitle: code(7),
        customColor: "#2E7D32",
      },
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
  const FEED = {
    key: "inf3042_gr2_td_s1",
    title: "INF3042_GR2_TD_S1",
    color: "#1E88E5",
  }

  async function effectiveOf(uid: string) {
    const row = database.sqlite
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
      {
        key: FEED.key,
        rawTitle: FEED.title,
        customTitle: "Algorithmique",
        emoji: "💻",
      },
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

    // An edit that names three fields: the emoji is cleared.
    await saveSubjectOverride(
      {
        key: FEED.key,
        rawTitle: FEED.title,
        emoji: undefined,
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
  })

  describe("a row that also holds marks", () => {
    const emptied = (
      normalizedKey: string,
      hidden: boolean | null,
      exam: string | null,
    ) => ({
      normalizedKey,
      rawTitle: "INF3042_GR2_TD_S1",
      customTitle: null,
      customColor: null,
      emoji: null,
      note: null,
      hidden,
      exam,
    })
    const reset = [
      emptied("exam", null, "forced"),
      emptied("hidden", false, null),
    ]

    beforeEach(() => {
      seedOverride({ normalizedKey: "exam" }, { exam: "forced" })
      seedOverride({ normalizedKey: "hidden" }, { hidden: false })
    })

    it("is emptied, and keeps its marks", async () => {
      for (const key of ["exam", "hidden"]) await deleteSubjectOverride(key)
      expect(rows()).toMatchObject(reset)
      expect(toSubjectOverrideMap(await listSubjectOverrides()).size).toBe(0)
    })

    it("keeps them when every subject is reset", async () => {
      await resetAllSubjectOverrides()
      expect(rows()).toMatchObject(reset)
    })

    it("keeps them when a field is saved", async () => {
      await saveSubjectOverride({
        key: "exam",
        rawTitle: "INF3042_GR2_TD_S1",
        note: undefined,
      })
      expect(rows()).toMatchObject([
        { normalizedKey: "exam", note: null, exam: "forced" },
        { normalizedKey: "hidden", hidden: false },
      ])
    })
  })
})
