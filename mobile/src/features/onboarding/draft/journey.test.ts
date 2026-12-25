import { isDevVariant } from "@/config/variant"
import type {
  ExportGuideCatalogue,
  ExportGuidePinnedSnapshot,
} from "@/features/export-guides/data"
import type { SchoolListItem } from "@/features/school-selection/data"

import { importJourneyReducer } from "./reducer"
import {
  canEnterProtectedRoute,
  earliestLegalRoute,
  nextRouteAfterInstitution,
  nextRouteAfterProgramme,
  recoveryRoute,
} from "./routes"
import { initialImportJourneyState } from "./types"

jest.mock("@/config/variant", () => ({ isDevVariant: jest.fn(() => false) }))
const mockIsDevVariant = isDevVariant as jest.Mock

const school = (overrides: Partial<SchoolListItem> = {}): SchoolListItem => ({
  id: "school",
  name: "School",
  code: "SCH",
  imageUrl: "https://assets.example.com/school.png",
  imageUrlDark: null,
  intranetUrl: "https://example.com/connect",
  exportGuide: {
    providerSlug: "provider",
    requireProgramme: true,
    requireConnect: true,
    catalogueVersion: "v1",
  },
  ...overrides,
})

const snapshot: ExportGuidePinnedSnapshot = {
  locale: "en",
  catalogueVersion: "v1",
  providerSlug: "provider",
  providerLabel: "Provider",
  reason: "exact",
  pages: [
    { title: "One", description: "First" },
    { title: "Two", description: "Second" },
  ],
}

const listed = (value = school()) =>
  importJourneyReducer(initialImportJourneyState(), {
    type: "set-listed",
    school: value,
  })

describe("import journey reducer", () => {
  beforeEach(() => mockIsDevVariant.mockReturnValue(false))

  it("invalidates all snapshot and completion state when the institution changes", () => {
    const started = importJourneyReducer(listed(), {
      type: "start-guide",
      snapshot,
      draftRevision: 1,
    })
    const completed = importJourneyReducer(
      importJourneyReducer(started, { type: "visit-page", pageIndex: 1 }),
      { type: "complete-guide", pageIndex: 1 },
    )
    expect(completed.phase).toBe("completed")

    const changed = importJourneyReducer(completed, {
      type: "set-unlisted",
      schoolName: "Other school",
    })
    expect(changed).toMatchObject({
      phase: "draft",
      draftRevision: 2,
      draft: { calendarName: "" },
    })
    expect("snapshot" in changed).toBe(false)
  })

  it("only visits the next in-bounds page and only completes the visited final page", () => {
    const started = importJourneyReducer(listed(), {
      type: "start-guide",
      snapshot,
      draftRevision: 1,
    })
    expect(
      importJourneyReducer(started, { type: "visit-page", pageIndex: 2 }),
    ).toBe(started)
    expect(
      importJourneyReducer(started, { type: "complete-guide", pageIndex: 0 }),
    ).toBe(started)

    const final = importJourneyReducer(started, {
      type: "visit-page",
      pageIndex: 1,
    })
    expect(
      importJourneyReducer(final, { type: "complete-guide", pageIndex: 1 }),
    ).toMatchObject({ phase: "completed", manualHandoff: "none" })
  })

  describe("a guide that shares its name with another one", () => {
    const variants = ["ade-share", "ade-export"].map((providerSlug) => ({
      ...snapshot,
      providerSlug,
    }))
    const start = (providerSlug: string) =>
      importJourneyReducer(listed(), {
        type: "start-guide",
        snapshot: { ...snapshot, providerSlug },
        variants,
        draftRevision: 1,
      })

    it("asks which screen is theirs, then opens its steps", () => {
      const asked = start("ade")
      expect(asked).toMatchObject({ variants: { asking: true } })
      const chosen = importJourneyReducer(asked, {
        type: "choose-guide-screen",
        providerSlug: "ade-share",
      })
      expect(chosen).toMatchObject({
        phase: "guide",
        snapshot: { providerSlug: "ade-share" },
        variants: { asking: false },
        visitedThrough: 0,
      })
    })

    it("asks nothing when the school is known, until the student says it is wrong", () => {
      const known = start("ade-share")
      expect(known).toMatchObject({ variants: { asking: false } })
      const visited = importJourneyReducer(known, {
        type: "visit-page",
        pageIndex: 1,
      })
      const asked = importJourneyReducer(
        importJourneyReducer(visited, { type: "complete-guide", pageIndex: 1 }),
        { type: "ask-guide-screen" },
      )
      expect(asked).toMatchObject({ variants: { asking: true } })
      expect(
        importJourneyReducer(asked, {
          type: "choose-guide-screen",
          providerSlug: "ade-export",
        }),
      ).toMatchObject({
        phase: "guide",
        snapshot: { providerSlug: "ade-export" },
        visitedThrough: 0,
      })
    })

    it("ignores a screen that is not one of them", () => {
      const asked = start("ade")
      expect(
        importJourneyReducer(asked, {
          type: "choose-guide-screen",
          providerSlug: "celcat-mail",
        }),
      ).toBe(asked)
      const alone = importJourneyReducer(listed(), {
        type: "start-guide",
        snapshot,
        draftRevision: 1,
      })
      expect(importJourneyReducer(alone, { type: "ask-guide-screen" })).toBe(
        alone,
      )
    })
  })

  it("rejects stale catalogue completions captured for an earlier draft", () => {
    const state = listed()
    const catalogue = {
      schemaVersion: 1,
      catalogueVersion: "v1",
      locale: "en",
      providers: [],
      rejectedProviders: {},
    } as const satisfies ExportGuideCatalogue
    expect(
      importJourneyReducer(state, {
        type: "show-provider-selection",
        locale: "en",
        catalogue,
        providers: [],
        draftRevision: 0,
      }),
    ).toBe(state)
  })

  it("returns an abandoned or blocked resolution to draft so the guide reloads (G3-C6)", () => {
    const connected = importJourneyReducer(listed(), {
      type: "complete-connect",
    })
    const resolving = importJourneyReducer(connected, {
      type: "start-resolution",
      locale: "en",
      selector: { kind: "exact", catalogueVersion: "v1" },
      attempt: 1,
    })
    expect(resolving.phase).toBe("resolving")

    // A stale cancel (another attempt or draft) leaves the live request alone.
    expect(
      importJourneyReducer(resolving, {
        type: "cancel-resolution",
        attempt: 2,
        draftRevision: 1,
      }),
    ).toBe(resolving)
    expect(
      importJourneyReducer(resolving, {
        type: "cancel-resolution",
        attempt: 1,
        draftRevision: 0,
      }),
    ).toBe(resolving)
    expect(
      importJourneyReducer(resolving, {
        type: "cancel-resolution",
        attempt: 1,
        draftRevision: 1,
      }),
    ).toEqual({
      phase: "draft",
      draft: connected.phase === "empty" ? undefined : connected.draft,
      draftRevision: 1,
      gateProgress: "connect",
    })

    // Back then Next again without the unmount cancel: Connect still resets.
    expect(
      importJourneyReducer(resolving, { type: "complete-connect" }),
    ).toMatchObject({ phase: "draft", gateProgress: "connect" })
    const blocked = importJourneyReducer(resolving, {
      type: "block",
      locale: "en",
      selector: { kind: "exact", catalogueVersion: "v1" },
      failure: "network",
      attempt: 1,
      draftRevision: 1,
    })
    expect(blocked.phase).toBe("blocked")
    const reconnected = importJourneyReducer(blocked, {
      type: "complete-connect",
    })
    expect(reconnected).toMatchObject({ phase: "draft", draftRevision: 1 })
    expect("failure" in reconnected).toBe(false)
  })

  it("accepts the explicit completion seed only in the runtime development variant", () => {
    const draft = listed()
    if (draft.phase === "empty") throw new Error("fixture")
    const action = {
      type: "seed-development-completion" as const,
      draft: draft.draft,
      snapshot,
    }
    expect(
      importJourneyReducer(initialImportJourneyState(), action).phase,
    ).toBe("empty")
    mockIsDevVariant.mockReturnValue(true)
    expect(
      importJourneyReducer(initialImportJourneyState(), action),
    ).toMatchObject({
      phase: "completed",
      developmentSeeded: true,
    })
  })
})

describe("journey gates and protected routes", () => {
  it.each([
    [true, true, "/onboarding/programme"],
    [true, false, "/onboarding/programme"],
    [false, true, "/onboarding/connect"],
    [false, false, "/onboarding/export-guide/0"],
  ] as const)(
    "resolves listed Programme=%s Connect=%s",
    (requireProgramme, requireConnect, route) => {
      const state = listed(
        school({
          exportGuide: {
            ...school().exportGuide,
            requireProgramme,
            requireConnect,
          },
        }),
      )
      expect(nextRouteAfterInstitution(state).route).toBe(route)
    },
  )

  it("always sends an unlisted draft through Programme then provider selection", () => {
    const state = importJourneyReducer(initialImportJourneyState(), {
      type: "set-unlisted",
      schoolName: "Unlisted",
    })
    expect(nextRouteAfterInstitution(state).route).toBe("/onboarding/programme")
    expect(nextRouteAfterProgramme(state).route).toBe(
      "/onboarding/export-guide/providers",
    )
  })

  it.each([
    [null, "missing_url"],
    ["javascript:alert(1)", "unsafe_url"],
  ] as const)(
    "skips an unusable Connect URL without exposing it",
    (url, reason) => {
      const decision = nextRouteAfterProgramme(
        listed(school({ intranetUrl: url })),
      )
      expect(decision).toEqual({
        route: "/onboarding/export-guide/0",
        selector: { kind: "exact", catalogueVersion: "v1" },
        connectSkipped: { reason, providerSlug: "provider" },
      })
    },
  )

  it("requires completion for manual and the matching guarded handoff for QR/iCal", () => {
    const guide = importJourneyReducer(listed(), {
      type: "start-guide",
      snapshot: { ...snapshot, pages: [snapshot.pages[0]!] },
      draftRevision: 1,
    })
    const completed = importJourneyReducer(guide, {
      type: "complete-guide",
      pageIndex: 0,
    })
    expect(canEnterProtectedRoute(completed, "manual")).toBe(true)
    expect(canEnterProtectedRoute(completed, "qr")).toBe(false)
    expect(recoveryRoute(completed, "/onboarding/qr-scan")).toBe(
      "/onboarding/import",
    )
    const qr = importJourneyReducer(completed, {
      type: "set-manual-handoff",
      target: "qr",
    })
    expect(canEnterProtectedRoute(qr, "qr")).toBe(true)
    expect(canEnterProtectedRoute(qr, "ical")).toBe(false)
    expect(recoveryRoute(qr, "/onboarding/ical-url")).toBe(
      "/onboarding/qr-scan",
    )
    expect(recoveryRoute(qr, "/onboarding/qr-scan")).toBeNull()
  })

  it("recovers process-death state to School and never replaces a route with itself", () => {
    const state = initialImportJourneyState()
    expect(earliestLegalRoute(state)).toBe("/onboarding/school")
    expect(recoveryRoute(state, "/onboarding/school")).toBeNull()
    expect(recoveryRoute(state, "/onboarding/ical-url")).toBe(
      "/onboarding/school",
    )
  })
})
