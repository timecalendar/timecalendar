import {
  normalizeTimedViewportGeometry,
  replaceCalendarViewportGeometry,
  sameViewportSize,
  type TimedViewportGeometry,
} from "./owned-calendar-resize"

const presentation = {
  dateIdentity: "2026-09-17",
  mode: "week" as const,
  pixelsPerHour: 90,
  rawOffset: 12 * 90 - 240,
}

const geometry = (
  width: number,
  height: number,
  topInset = 0,
  bottomInset = 0,
): TimedViewportGeometry => ({ width, height, topInset, bottomInset })

describe("owned Calendar resize model", () => {
  it("keeps an offset inside the scrollable space below 24:00", () => {
    // 1440 pt of day in a 500 pt viewport ends at 940; Android's 96 pt FAB
    // clearance lets the native content (and the re-anchor) reach 1036.
    const late = { ...presentation, pixelsPerHour: 60, rawOffset: 1036 }
    expect(
      replaceCalendarViewportGeometry(null, geometry(390, 500), late).rawOffset,
    ).toBe(940)
    const kept = replaceCalendarViewportGeometry(null, geometry(390, 500), {
      ...late,
      contentBottomClearance: 96,
    })
    expect(kept.rawOffset).toBe(1036)
    expect(kept).not.toHaveProperty("contentBottomClearance")
    // A shorter viewport keeps the same clock time at its centre (1286 - 200),
    // past the 1040 the day alone would allow.
    expect(
      replaceCalendarViewportGeometry(kept, geometry(390, 400), {
        ...late,
        contentBottomClearance: 96,
      }).rawOffset,
    ).toBe(1086)
  })

  it("treats sub-point measurement noise as the same geometry", () => {
    const first = replaceCalendarViewportGeometry(
      null,
      geometry(390, 480, 20, 40),
      presentation,
    )
    expect(
      replaceCalendarViewportGeometry(
        first,
        geometry(390.33, 479.67, 20.4, 39.6),
        presentation,
      ),
    ).toBe(first)
    expect(
      replaceCalendarViewportGeometry(
        first,
        geometry(390, 481, 20, 40),
        presentation,
      ),
    ).not.toBe(first)
    expect(
      sameViewportSize(geometry(390, 480, 0, 0), geometry(390.2, 480, 0, 83)),
    ).toBe(true)
    expect(sameViewportSize(geometry(390, 480), geometry(390, 400))).toBe(false)
  })

  it("normalizes finite complete measurements and returns the same snapshot for equality", () => {
    expect(
      normalizeTimedViewportGeometry(
        geometry(Number.NaN, -1, Infinity, Number.NaN),
      ),
    ).toEqual(geometry(0, 0))

    const first = replaceCalendarViewportGeometry(
      null,
      geometry(390, 480, 20, 40),
      presentation,
    )
    expect(
      replaceCalendarViewportGeometry(first, geometry(390, 480, 20, 40), {
        ...presentation,
        rawOffset: 999,
      }),
    ).toBe(first)
  })

  it.each([
    ["width-only compact", geometry(320, 480, 20, 40)],
    ["width-only medium", geometry(700, 480, 20, 40)],
    ["width-only expanded", geometry(1100, 480, 20, 40)],
    ["height-only", geometry(390, 720, 20, 40)],
    ["combined", geometry(1024, 620, 0, 80)],
  ])("preserves the clock anchor for %s replacement", (_name, next) => {
    const first = replaceCalendarViewportGeometry(
      null,
      geometry(390, 480, 20, 40),
      presentation,
    )
    const replaced = replaceCalendarViewportGeometry(first, next, {
      ...presentation,
      rawOffset: first.rawOffset,
    })

    expect(replaced.geometryRevision).toBe(2)
    expect(replaced.dateIdentity).toBe(first.dateIdentity)
    expect(replaced.mode).toBe(first.mode)
    expect(replaced.mode).toBe(first.mode)
    expect(replaced.pixelsPerHour).toBe(first.pixelsPerHour)
    expect(replaced.clockAnchor).toBeCloseTo(first.clockAnchor)
  })

  it("recovers non-finite presentation input and clamps both day boundaries", () => {
    const top = replaceCalendarViewportGeometry(null, geometry(320, 900), {
      ...presentation,
      pixelsPerHour: Number.NaN,
      rawOffset: Number.NaN,
    })
    expect(top.pixelsPerHour).toBe(60)
    expect(top.rawOffset).toBe(0)
    expect(top.clockAnchor).toBe(7.5)

    const bottom = replaceCalendarViewportGeometry(
      top,
      geometry(320, 300, 10, 50),
      { ...presentation, pixelsPerHour: 120, rawOffset: 10_000 },
    )
    expect(bottom.rawOffset).toBe(2630)
    expect(bottom.geometry.bottomInset).toBe(50)
  })

  it("keeps the closing boundary reachable when height and bottom inset change", () => {
    const initial = replaceCalendarViewportGeometry(
      null,
      geometry(768, 700, 24, 80),
      { ...presentation, rawOffset: 1_540 },
    )
    const resized = replaceCalendarViewportGeometry(
      initial,
      geometry(768, 420, 24, 120),
      { ...presentation, rawOffset: initial.rawOffset },
    )
    expect(resized.rawOffset).toBeLessThanOrEqual(2_160 - 420 + 120)
    expect(resized.rawOffset).toBeGreaterThanOrEqual(-24)
  })

  it("lands on the same offset across repeated rotations from an authoritative anchor", () => {
    const late = { ...presentation, pixelsPerHour: 60, rawOffset: 1300 }
    const portrait = geometry(390, 700, 0, 34)
    const landscape = geometry(844, 300, 0, 21)
    let snapshot = replaceCalendarViewportGeometry(null, portrait, late)
    const first = snapshot
    for (let turn = 0; turn < 4; turn += 1) {
      for (const next of [landscape, portrait]) {
        snapshot = replaceCalendarViewportGeometry(snapshot, next, {
          ...late,
          rawOffset: snapshot.rawOffset,
          clockAnchor: snapshot.clockAnchor,
        })
      }
    }
    expect(snapshot.rawOffset).toBe(first.rawOffset)
    expect(snapshot.clockAnchor).toBe(first.clockAnchor)
  })

  it("keeps an authoritative anchor unclamped while the offset is clamped", () => {
    const start = replaceCalendarViewportGeometry(
      null,
      geometry(390, 700),
      presentation,
    )
    const anchor = 23.5
    const clamped = replaceCalendarViewportGeometry(start, geometry(844, 300), {
      ...presentation,
      clockAnchor: anchor,
    })
    expect(clamped.clockAnchor).toBe(anchor)
    // 24 h at 90 pt in a 300 pt viewport ends at 1860.
    expect(clamped.rawOffset).toBe(24 * 90 - 300)
    const back = replaceCalendarViewportGeometry(clamped, geometry(390, 700), {
      ...presentation,
      rawOffset: clamped.rawOffset,
      clockAnchor: clamped.clockAnchor,
    })
    expect(back.rawOffset).toBe(24 * 90 - 700)
    expect(back.clockAnchor).toBe(anchor)
  })
})
