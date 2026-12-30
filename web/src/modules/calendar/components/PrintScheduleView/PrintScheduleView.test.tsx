import { act, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import type { WorkspaceEvent } from "../../types"
import { PrintScheduleView } from "./PrintScheduleView"

const event: WorkspaceEvent = {
  uid: "ev-1",
  key: "cal:ev-1:2026-10-14T08:00:00.000Z",
  title: "Algorithmique",
  start: "2026-10-14T08:00:00.000Z",
  end: "2026-10-14T09:30:00.000Z",
  allDay: false,
  type: "cm",
  color: "#3B82F6",
  location: "Amphi A",
  description: null,
  teachers: [],
  tags: [],
  canceled: false,
  calendarId: "cal",
  calendarName: "L3",
  calendarColor: "#E91E63",
}

const props = {
  title: "L3",
  events: [event],
  view: "week" as const,
  anchorDate: new Date("2026-10-14T00:00:00.000Z"),
}

const originalMatchMedia = window.matchMedia

afterEach(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: originalMatchMedia,
  })
  vi.restoreAllMocks()
})

describe("PrintScheduleView", () => {
  it("stays unmounted on screen, mounts on beforeprint, and unmounts on afterprint", () => {
    renderWithProviders(<PrintScheduleView {...props} />)
    expect(screen.queryByTestId("print-schedule")).toBeNull()

    act(() => {
      window.dispatchEvent(new Event("beforeprint"))
    })
    expect(screen.getByTestId("print-schedule")).toHaveTextContent(
      "Algorithmique",
    )

    act(() => {
      window.dispatchEvent(new Event("afterprint"))
    })
    expect(screen.queryByTestId("print-schedule")).toBeNull()
  })

  it("mounts and unmounts on matchMedia('print') changes", () => {
    let listener: ((event: MediaQueryListEvent) => void) | null = null
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: (
          _type: string,
          fn: EventListenerOrEventListenerObject,
        ) => {
          if (typeof fn === "function") listener = fn
        },
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })

    renderWithProviders(<PrintScheduleView {...props} />)
    expect(screen.queryByTestId("print-schedule")).toBeNull()

    act(() => {
      listener?.({ matches: true } as MediaQueryListEvent)
    })
    expect(screen.getByTestId("print-schedule")).toHaveTextContent(
      "Algorithmique",
    )

    act(() => {
      listener?.({ matches: false } as MediaQueryListEvent)
    })
    expect(screen.queryByTestId("print-schedule")).toBeNull()
  })
})
