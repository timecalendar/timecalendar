import { isExamCalendarEvent } from "@/features/calendar/data"

import {
  applySubjectOverride,
  type SubjectSource,
  subjectDisplayTitle,
  subjectOverrideSignature,
  toSubjectOverrideMap,
  withSubjectOverride,
  withSubjectOverrides,
} from "./apply"
import type { SubjectOverride } from "./types"

const override: SubjectOverride = {
  normalizedKey: "inf3042_gr2_td_s1",
  rawTitle: "INF3042_GR2_TD_S1",
  customTitle: "Algorithmique",
  customColor: "#1565C0",
  emoji: "💻",
  note: "Bât. Nautibus",
  updatedAt: new Date("2026-12-11T08:00:00.000Z"),
}
const map = toSubjectOverrideMap([override])

describe("applySubjectOverride", () => {
  it("applies the override to any spelling of the course", () => {
    expect(
      applySubjectOverride(
        { title: " inf3042_GR2_td_s1", color: "#E53935" },
        map,
      ),
    ).toEqual({
      title: "Algorithmique",
      color: "#1565C0",
      emoji: "💻",
      note: "Bât. Nautibus",
      isCustomized: true,
      originalTitle: " inf3042_GR2_td_s1",
      key: "inf3042_gr2_td_s1",
    })
  })

  it("keeps the feed values a partial override leaves unset", () => {
    const partial = toSubjectOverrideMap([
      { ...override, customTitle: undefined, customColor: undefined },
    ])
    expect(
      applySubjectOverride(
        { title: "INF3042_GR2_TD_S1", color: "#E53935" },
        partial,
      ),
    ).toMatchObject({
      title: "INF3042_GR2_TD_S1",
      color: "#E53935",
      emoji: "💻",
      isCustomized: true,
    })
  })

  it("passes an uncustomized or untitled event through", () => {
    expect(
      applySubjectOverride({ title: "MAT101", color: "#E53935" }, map),
    ).toEqual({
      title: "MAT101",
      color: "#E53935",
      emoji: undefined,
      note: undefined,
      isCustomized: false,
      originalTitle: "MAT101",
      key: "mat101",
    })
    expect(
      applySubjectOverride({ title: undefined, color: "#E53935" }, map),
    ).toMatchObject({ title: undefined, isCustomized: false, key: "" })
  })
})

describe("withSubjectOverride", () => {
  it("swaps title (emoji first) and color, keeping every other field", () => {
    const event = {
      id: "ev-1",
      title: "INF3042_GR2_TD_S1",
      color: "#E53935",
      location: "A1",
    }
    expect(withSubjectOverride(event, map)).toEqual({
      id: "ev-1",
      title: "💻 Algorithmique",
      color: "#1565C0",
      location: "A1",
      originalTitle: "INF3042_GR2_TD_S1",
    })
  })

  it("keeps a renamed exam detectable through its feed title", () => {
    const exam: SubjectOverride = {
      ...override,
      normalizedKey: "partiel inf3042",
      rawTitle: "Partiel INF3042",
      emoji: undefined,
    }
    const examMap = toSubjectOverrideMap([exam])
    const event: SubjectSource & {
      identity: { source: "synced"; uid: string }
      tags: string[]
    } = {
      identity: { source: "synced", uid: "ev-exam" },
      title: "Partiel INF3042",
      color: "#E53935",
      tags: [],
    }
    const renamed = withSubjectOverride(event, examMap)
    expect(renamed.title).toBe("Algorithmique")
    expect(renamed.originalTitle).toBe("Partiel INF3042")
    expect(isExamCalendarEvent(renamed, new Set())).toBe(true)
    // Applied twice, the first feed title wins.
    expect(withSubjectOverride(renamed, examMap).originalTitle).toBe(
      "Partiel INF3042",
    )
  })

  it("returns the same object when nothing applies", () => {
    const event = { title: "MAT101", color: "#E53935" }
    expect(withSubjectOverride(event, map)).toBe(event)
    expect(withSubjectOverride(event, new Map())).toBe(event)
  })
})

describe("subjectDisplayTitle", () => {
  it("prefixes the emoji when there is one", () => {
    expect(subjectDisplayTitle({ title: "Algo", emoji: "💻" })).toBe("💻 Algo")
    expect(subjectDisplayTitle({ title: "Algo", emoji: undefined })).toBe(
      "Algo",
    )
    expect(subjectDisplayTitle({ title: undefined, emoji: "💻" })).toBe("💻")
    expect(subjectDisplayTitle({ title: "", emoji: "💻" })).toBe("💻")
  })
})

describe("withSubjectOverrides", () => {
  const synced = (uid: string, title: string) => ({
    identity: { source: "synced" as const, uid },
    title,
    color: "#E53935",
  })

  it("applies to synced events only", () => {
    const personal = {
      identity: { source: "personal" as const, uid: "p" },
      title: "INF3042_GR2_TD_S1",
      color: "#334455",
    }
    const result = withSubjectOverrides(
      [synced("a", "INF3042_GR2_TD_S1"), personal],
      map,
    )
    expect(result.map((e) => [e.title, e.color])).toEqual([
      ["💻 Algorithmique", "#1565C0"],
      ["INF3042_GR2_TD_S1", "#334455"],
    ])
    expect(result[1]).toBe(personal)
  })

  it("returns the same array when nothing applies", () => {
    const events = [synced("a", "MAT101")]
    expect(withSubjectOverrides(events, map)).toBe(events)
    expect(withSubjectOverrides(events, new Map())).toBe(events)
  })
})

describe("subjectOverrideSignature", () => {
  it("changes with an edit and ignores order", () => {
    const other = { ...override, normalizedKey: "mat101" }
    const base = subjectOverrideSignature([override, other])
    expect(subjectOverrideSignature([other, override])).toBe(base)
    expect(
      subjectOverrideSignature([
        { ...override, updatedAt: new Date("2026-12-12T08:00:00.000Z") },
        other,
      ]),
    ).not.toBe(base)
    expect(subjectOverrideSignature([])).toBe("")
  })
})
