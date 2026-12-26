import { renderHook } from "@testing-library/react-native"

import { useHiddenEvents } from "@/features/hidden-events/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import i18n from "@/i18n"
import { resolveEventAppearance } from "@/theme"

import type {
  CalendarWindowSnapshot,
  ChunkEntry,
  PageStatus,
} from "./calendar-window-store"
import { epochDayOfKey } from "./epoch-day"
import { pageIndexOfDay, type PageSpace } from "./page-index"
import {
  createPagePresentationCache,
  type PagePresentationEnvironment,
  type PagePresentationV1,
} from "./page-presentation"
import {
  type PagePresenterSource,
  presentPage,
  usePagePresenter,
} from "./page-presenter"
import type { CalendarEvent, TimedCalendarEventV1 } from "./types"
import { chunkOfPage } from "./window-chunks"

jest.mock("@/features/hidden-events/data", () => ({
  useHiddenEvents: jest.fn(),
}))
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(),
}))
// The real pure wiring (withSubjectOverrides) with a controllable snapshot in
// place of the live subject_overrides read.
let mockSubjects = { map: new Map(), ready: true, signature: "" }
jest.mock("@/features/subject-customization/data", () => ({
  ...jest.requireActual("@/features/subject-customization/data/apply"),
  useSubjectOverrideSnapshot: () => mockSubjects,
}))

const mockUseHiddenEvents = useHiddenEvents as jest.Mock
const mockUseColorScheme = useColorScheme as jest.Mock

const SPACE: PageSpace = { mode: "week", firstWeekday: 1 }
const INDEX = pageIndexOfDay(SPACE, epochDayOfKey("2026-10-05"))
const CHUNK = chunkOfPage(SPACE, INDEX)

function event(uid: string, title = `Course ${uid}`): TimedCalendarEventV1 {
  return {
    version: 1,
    kind: "timed",
    allDay: false,
    identity: { source: "synced", uid },
    id: uid,
    title,
    color: "#336699",
    location: undefined,
    description: undefined,
    teachers: [],
    tags: [],
    canceled: false,
    userCalendarId: "cal-1",
    startsAt: new Date("2026-10-05T08:00:00.000Z"),
    endsAt: new Date("2026-10-05T09:00:00.000Z"),
  }
}

const EVENTS = [event("a"), event("b", "Sport")]

function snapshot(
  entry?: Partial<ChunkEntry> & { status: PageStatus },
): CalendarWindowSnapshot {
  const chunks = new Map<number, ChunkEntry>()
  if (entry !== undefined) {
    chunks.set(CHUNK, {
      start: CHUNK,
      stale: false,
      events: EVENTS,
      checklist: new Map(),
      error: undefined,
      revision: 1,
      ...entry,
    })
  }
  return {
    displayZone: "UTC",
    firstWeekday: 1,
    chunks,
    visibleCalendarIds: new Set(["cal-1"]),
    calendarsRevision: 1,
  }
}

const ENVIRONMENT: PagePresentationEnvironment = {
  locale: "en",
  displayZone: "UTC",
  showWeekends: true,
  scheme: "light",
  increasedContrast: false,
  localizedNoTitle: "(No title)",
  t: i18n.t,
}

function source(
  overrides: Partial<PagePresenterSource> = {},
): PagePresenterSource {
  return {
    snapshot: snapshot({ status: "ready" }),
    space: SPACE,
    filter: { hiddenUids: new Set(), hiddenNames: new Set() },
    filterRevision: 0,
    environment: ENVIRONMENT,
    cache: createPagePresentationCache(),
    ...overrides,
  }
}

const uids = (page: PagePresentationV1) =>
  page.accessibilityOrder.map((tile) => tile.identity.uid)

const SUBJECTS = new Map([
  [
    "course a",
    {
      normalizedKey: "course a",
      rawTitle: "Course a",
      customTitle: "Algorithmique",
      customColor: "#1565C0",
      emoji: "💻",
      note: undefined,
      updatedAt: new Date("2026-12-11T08:00:00.000Z"),
    },
  ],
  [
    "sport",
    {
      normalizedKey: "sport",
      rawTitle: "Sport",
      customTitle: "Gym",
      customColor: undefined,
      emoji: undefined,
      note: undefined,
      updatedAt: new Date("2026-12-11T08:00:00.000Z"),
    },
  ],
])

describe("presentPage", () => {
  it("presents a ready page's filtered tiles", () => {
    const page = presentPage(
      source({
        filter: { hiddenUids: new Set(), hiddenNames: new Set(["Sport"]) },
      }),
      INDEX,
    )
    expect(page.status).toBe("ready")
    expect(page.columns).toHaveLength(7)
    expect(uids(page)).toEqual(["a"])
  })

  it("returns the cached presentation for the same chunk revision", () => {
    const input = source()
    const first = presentPage(input, INDEX)
    expect(presentPage(input, INDEX)).toBe(first)
    expect(
      presentPage(
        { ...input, snapshot: snapshot({ status: "ready", events: [] }) },
        INDEX,
      ),
    ).toBe(first)
  })

  it.each([
    ["missing", undefined],
    ["loading", { status: "loading" as const, revision: 4 }],
  ])("draws a loading page when the chunk is %s", (_name, entry) => {
    const page = presentPage(source({ snapshot: snapshot(entry) }), INDEX)
    expect(page.status).toBe("loading")
    expect(page.columns).toHaveLength(7)
    expect(page.columns.every((column) => column.tiles.length === 0)).toBe(true)
  })

  it("draws an error page without tiles", () => {
    const page = presentPage(
      source({
        snapshot: snapshot({ status: "error", error: new Error("read") }),
      }),
      INDEX,
    )
    expect(page.status).toBe("error")
    expect(page.accessibilityOrder).toEqual([])
  })

  it("rebuilds when the chunk's revision changes", () => {
    const input = source()
    const first = presentPage(input, INDEX)
    const next = presentPage(
      {
        ...input,
        snapshot: snapshot({
          status: "ready",
          revision: 2,
          events: [event("c")],
        }),
      },
      INDEX,
    )
    expect(next).not.toBe(first)
    expect(uids(next)).toEqual(["c"])
  })

  it("applies subject overrides after hiding by the FEED title", () => {
    const page = presentPage(
      source({
        filter: {
          hiddenUids: new Set(),
          // Hidden by its feed title, so renaming the subject keeps it hidden.
          hiddenNames: new Set(["Sport"]),
          subjects: SUBJECTS,
        },
      }),
      INDEX,
    )
    expect(uids(page)).toEqual(["a"])
    const tile = page.accessibilityOrder[0]
    expect(tile?.title).toBe("💻 Algorithmique")
    // The custom color goes through the regular event appearance.
    expect(tile?.appearance).toEqual(
      resolveEventAppearance({
        color: "#1565C0",
        scheme: "light",
        increasedContrast: false,
      }),
    )
  })

  it("leaves a personal event titled like a course untouched", () => {
    const personal = {
      ...event("p", "Course a"),
      identity: { source: "personal" as const, uid: "p" },
      userCalendarId: undefined,
    }
    const page = presentPage(
      source({
        snapshot: snapshot({ status: "ready", events: [personal] }),
        filter: {
          hiddenUids: new Set(),
          hiddenNames: new Set(),
          subjects: SUBJECTS,
        },
      }),
      INDEX,
    )
    expect(page.accessibilityOrder[0]?.title).toBe("Course a")
  })

  it("holds every page as loading while the subjects are unread", () => {
    const input = source({ subjectsReady: false })
    const page = presentPage(input, INDEX)
    expect(page.status).toBe("loading")
    expect(page.accessibilityOrder).toEqual([])
    // Not the ready page from the same cache once subjects arrive.
    const ready = presentPage({ ...input, subjectsReady: true }, INDEX)
    expect(ready.status).toBe("ready")
    expect(uids(ready)).toEqual(["a", "b"])
  })

  it("rebuilds when the filter revision changes", () => {
    const input = source()
    const first = presentPage(input, INDEX)
    const next = presentPage(
      {
        ...input,
        filter: { hiddenUids: new Set(["a"]), hiddenNames: new Set() },
        filterRevision: 1,
      },
      INDEX,
    )
    expect(next).not.toBe(first)
    expect(uids(next)).toEqual(["b"])
  })
})

describe("when the chunk is read again", () => {
  const NEXT = INDEX + 1
  const NEXT_WEEK = {
    ...event("next"),
    startsAt: new Date("2026-10-12T08:00:00.000Z"),
    endsAt: new Date("2026-10-12T09:00:00.000Z"),
  }
  const PROGRESS = new Map([
    ["a", { completed: 0, total: 1, isComplete: false }],
  ])
  const HOLIDAY: CalendarEvent = {
    ...event("holiday"),
    kind: "date-only",
    allDay: true,
    startDay: "2026-10-06",
    endDay: "2026-10-07",
  }
  const before = {
    status: "ready" as const,
    events: [...EVENTS, HOLIDAY, NEXT_WEEK],
    checklist: PROGRESS,
  }

  /** The two weeks before and after a read that gives fresh rows with these changes. */
  function readAgain(
    change: Partial<ChunkEntry>,
    after: Partial<PagePresenterSource> = {},
  ) {
    const input = source({ snapshot: snapshot(before) })
    const pages = (from: PagePresenterSource) => [
      presentPage(from, INDEX),
      presentPage(from, NEXT),
    ]
    const old = pages(input)
    const next = pages({
      ...input,
      snapshot: snapshot({
        ...structuredClone(before),
        revision: 2,
        ...change,
      }),
      ...after,
    })
    return {
      page: next[0]!,
      isSame: next.map((page, index) => page === old[index]),
    }
  }

  const changed = (values: Partial<CalendarEvent>) => ({
    events: before.events.map((one) =>
      one.id === "a" ? ({ ...one, ...values } as CalendarEvent) : one,
    ),
  })

  it("holds both weeks in one chunk", () => {
    expect(chunkOfPage(SPACE, NEXT)).toBe(CHUNK)
  })

  it("keeps each page whose rows are the same", () => {
    expect(readAgain({}).isSame).toEqual([true, true])
  })

  it("follows the state of an empty week that loads, fails, then answers", () => {
    const input = source()
    const states: PageStatus[] = ["loading", "error", "ready"]
    expect(
      states.map(
        (status) =>
          presentPage(
            { ...input, snapshot: snapshot({ status, events: [] }) },
            INDEX,
          ).status,
      ),
    ).toEqual(states)
  })

  it.each<[string, Partial<ChunkEntry>]>([
    ["a title", changed({ title: "Algèbre" })],
    ["no title", changed({ title: undefined })],
    ["a feed title", changed({ originalTitle: "Partiel" })],
    ["a colour", changed({ color: "#aa0000" })],
    ["a place", changed({ location: "B12" })],
    ["a description", changed({ description: "Salle 2" })],
    ["a teacher", changed({ teachers: ["Curie"] })],
    ["a tag", changed({ tags: ["TD"] })],
    ["a cancelled class", changed({ canceled: true })],
    ["a start", changed({ startsAt: new Date("2026-10-05T08:15:00.000Z") })],
    ["an end", changed({ endsAt: new Date("2026-10-05T09:15:00.000Z") })],
    [
      "a rule",
      changed({
        series: { rule: null, isOwn: false, isChanged: false, family: "a" },
      }),
    ],
    ["a new class", { events: [...before.events, event("c")] }],
    ["a class less", { events: before.events.slice(1) }],
    [
      "an all-day event",
      {
        events: before.events.map((one) =>
          one.id === "holiday" && one.kind === "date-only"
            ? { ...one, endDay: "2026-10-08" }
            : one,
        ),
      },
    ],
    [
      "a task done",
      {
        checklist: new Map([
          ["a", { completed: 1, total: 1, isComplete: true }],
        ]),
      },
    ],
    ["a task less", { checklist: new Map() }],
    [
      "a first task",
      {
        checklist: new Map([
          ...PROGRESS,
          ["b", { completed: 0, total: 1, isComplete: false }],
        ]),
      },
    ],
  ])("builds this week alone after %s", (_name, change) => {
    expect(readAgain(change).isSame).toEqual([false, true])
  })

  it("draws what the last read says", () => {
    expect(
      readAgain(changed({ title: "Algèbre" })).page.accessibilityOrder[0],
    ).toMatchObject({ title: "Algèbre", checklist: { completed: 0, total: 1 } })
    // And again after a page that was kept.
    const input = source({ snapshot: snapshot(before) })
    presentPage(input, INDEX)
    const read = (revision: number, change: Partial<ChunkEntry>) =>
      presentPage(
        { ...input, snapshot: snapshot({ ...before, revision, ...change }) },
        INDEX,
      ).accessibilityOrder[0]?.title
    expect(read(2, {})).toBe("Course a")
    expect(read(3, changed({ title: "Algèbre" }))).toBe("Algèbre")
    expect(read(4, {})).toBe("Course a")
  })

  it("leaves both weeks when a class moves to the other one", () => {
    const moved = changed({
      startsAt: new Date("2026-10-13T08:00:00.000Z"),
      endsAt: new Date("2026-10-13T09:00:00.000Z"),
    })
    expect(readAgain(moved).isSame).toEqual([false, false])
  })

  it.each<[string, Partial<PagePresentationEnvironment>]>([
    ["the language", { locale: "fr" }],
    ["the zone", { displayZone: "Europe/Paris" }],
    ["the days of the week", { showWeekends: false }],
    ["the theme", { scheme: "dark" }],
    ["the contrast", { increasedContrast: true }],
    ["the words for no title", { localizedNoTitle: "(Sans titre)" }],
    ["the clock of 12 hours", { uses24HourClock: false }],
  ])("builds every page after a change of %s", (_name, values) => {
    const environment = { ...ENVIRONMENT, ...values }
    expect(readAgain({}, { environment }).isSame).toEqual([false, false])
  })

  it("builds every page after a change of the names, colours or hidden classes", () => {
    const filter = {
      hiddenUids: new Set<string>(),
      hiddenNames: new Set<string>(),
      subjects: SUBJECTS,
    }
    const { isSame, page } = readAgain({}, { filter, filterRevision: 1 })
    expect(isSame).toEqual([false, false])
    expect(page.accessibilityOrder[0]?.title).toBe("💻 Algorithmique")
  })

  it("builds every page after a calendar was hidden", () => {
    const hidden = {
      // The rows were not read again: the list of calendars alone changed.
      ...snapshot(before),
      visibleCalendarIds: new Set<string>(),
      calendarsRevision: 2,
    }
    const { isSame, page } = readAgain({}, { snapshot: hidden })
    expect(isSame).toEqual([false, false])
    expect(uids(page)).toEqual([])
  })
})

describe("usePagePresenter", () => {
  const props = {
    snapshot: snapshot({ status: "ready" }),
    space: SPACE,
    locale: "en" as const,
    displayZone: "UTC",
    showWeekends: true,
  }

  beforeEach(() => {
    mockSubjects = { map: new Map(), ready: true, signature: "" }
    mockUseColorScheme.mockReturnValue("light")
    mockUseHiddenEvents.mockReturnValue({
      uidHiddenEvents: [],
      namedHiddenEvents: [],
    })
  })

  it("presents pages through one cache and advances the filter when hidden events change", async () => {
    const { result, rerender } = await renderHook(() => usePagePresenter(props))
    const first = result.current(INDEX)
    expect(uids(first)).toEqual(["a", "b"])
    expect(first.accessibilityOrder[0]?.appearance).toEqual(
      resolveEventAppearance({
        color: "#336699",
        scheme: "light",
        increasedContrast: false,
      }),
    )

    mockUseHiddenEvents.mockReturnValue({
      uidHiddenEvents: [],
      namedHiddenEvents: [],
    })
    await rerender({})
    expect(result.current(INDEX)).toBe(first)

    mockUseHiddenEvents.mockReturnValue({
      uidHiddenEvents: ["a"],
      namedHiddenEvents: [],
    })
    await rerender({})
    const hidden = result.current(INDEX)
    expect(hidden).not.toBe(first)
    expect(uids(hidden)).toEqual(["b"])

    mockUseHiddenEvents.mockReturnValue({
      uidHiddenEvents: [],
      namedHiddenEvents: [],
    })
    await rerender({})
    const shown = result.current(INDEX)
    expect(shown).not.toBe(first)
    expect(uids(shown)).toEqual(["a", "b"])
  })

  it("re-presents cached pages when a subject override changes", async () => {
    const { result, rerender } = await renderHook(() => usePagePresenter(props))
    const first = result.current(INDEX)
    expect(first.accessibilityOrder[0]?.title).toBe("Course a")

    mockSubjects = { map: SUBJECTS, ready: true, signature: "course a@1" }
    await rerender({})
    const renamed = result.current(INDEX)
    expect(renamed).not.toBe(first)
    expect(renamed.accessibilityOrder[0]?.title).toBe("💻 Algorithmique")

    await rerender({})
    expect(result.current(INDEX)).toBe(renamed)
  })

  it("presents loading pages until the subject overrides are read", async () => {
    mockSubjects = { map: new Map(), ready: false, signature: "" }
    const { result, rerender } = await renderHook(() => usePagePresenter(props))
    const held = result.current(INDEX)
    expect(held.status).toBe("loading")
    expect(held.accessibilityOrder).toEqual([])

    mockSubjects = { map: SUBJECTS, ready: true, signature: "course a@1" }
    await rerender({})
    const ready = result.current(INDEX)
    expect(ready.status).toBe("ready")
    // The feed title never reached a ready page: the first one is custom.
    expect(ready.accessibilityOrder[0]?.title).toBe("💻 Algorithmique")
  })

  it("presents tiles in the dark scheme", async () => {
    mockUseColorScheme.mockReturnValue("dark")
    const { result } = await renderHook(() => usePagePresenter(props))
    const appearance = result.current(INDEX).accessibilityOrder[0]?.appearance
    expect(appearance).toEqual(
      resolveEventAppearance({
        color: "#336699",
        scheme: "dark",
        increasedContrast: false,
      }),
    )
    expect(appearance).not.toEqual(
      resolveEventAppearance({
        color: "#336699",
        scheme: "light",
        increasedContrast: false,
      }),
    )
  })
})
