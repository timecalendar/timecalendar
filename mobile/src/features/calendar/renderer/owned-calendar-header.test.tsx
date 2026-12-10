import { render, screen } from "@testing-library/react-native"
import { StyleSheet } from "react-native"
import type { SharedValue } from "react-native-reanimated"

import {
  buildPagePresentation,
  pageIndexOfInstant,
  type PagePresentationV1,
} from "@/features/calendar/data"
import i18n from "@/i18n"

import { OwnedCalendarDateHeader } from "./owned-calendar-header"

const ZONE = "UTC"

function shared<T>(value: T): SharedValue<T> {
  return { get: () => value } as unknown as SharedValue<T>
}
const WEEK = { mode: "week", firstWeekday: 1 } as const
const INDEX = pageIndexOfInstant(WEEK, new Date("2026-06-15T00:00:00Z"), ZONE)

function presentation(index: number): PagePresentationV1 {
  return buildPagePresentation({
    space: WEEK,
    index,
    status: "ready",
    events: [],
    checklist: new Map(),
    environment: {
      locale: "en",
      displayZone: ZONE,
      showWeekends: true,
      scheme: "light",
      increasedContrast: false,
      localizedNoTitle: "(No title)",
      t: i18n.t,
    },
  })
}

function header({
  committed,
  registerHeading,
  pageWidth = 350,
}: {
  committed: boolean
  registerHeading: jest.Mock
  pageWidth?: number
}) {
  return (
    <OwnedCalendarDateHeader
      registerHeading={registerHeading}
      pages={[{ presentation: presentation(INDEX), index: INDEX, committed }]}
      slotSource={{
        livePage: shared(INDEX),
        activeGeneration: shared(0),
        generation: 0,
        origin: INDEX,
        pageWidth,
      }}
      heading="Monday, June 15th, 2026"
      controlSymbol="‹ ›"
      previousPageLabel="Previous week"
      nextPageLabel="Next week"
      onAccessiblePageRequest={jest.fn()}
      todayKey="2026-06-17"
      todayLabel="Today"
    />
  )
}

describe("OwnedCalendarDateHeader", () => {
  it("unregisters every committed heading when its page stops being committed", async () => {
    const cleanups: jest.Mock[] = []
    const registerHeading = jest.fn(() => {
      const cleanup = jest.fn()
      cleanups.push(cleanup)
      return cleanup
    })
    const view = await render(header({ committed: true, registerHeading }))
    expect(registerHeading).toHaveBeenCalledTimes(7)

    await view.rerender(header({ committed: false, registerHeading }))
    expect(cleanups).toHaveLength(7)
    for (const cleanup of cleanups) expect(cleanup).toHaveBeenCalledTimes(1)

    await view.unmount()
    expect(registerHeading).toHaveBeenCalledTimes(7)
  })

  it("unregisters the committed headings on unmount", async () => {
    const cleanup = jest.fn()
    const registerHeading = jest.fn(() => cleanup)
    const view = await render(header({ committed: true, registerHeading }))

    await view.unmount()

    expect(cleanup).toHaveBeenCalledTimes(7)
  })

  it("lets Explore-by-Touch reach the headings through the strip", async () => {
    await render(header({ committed: true, registerHeading: jest.fn() }))
    expect(screen.getByTestId("owned-calendar-date-header-strip")).toHaveProp(
      "pointerEvents",
      "box-none",
    )
  })

  it("scales the day numeral with a split-screen badge", async () => {
    await render(
      header({ committed: true, registerHeading: jest.fn(), pageWidth: 182 }),
    )
    // 182 / 7 − 2 = 24pt badge → a 15pt numeral (20pt in the full 32pt badge).
    expect(
      StyleSheet.flatten(screen.getByText("15").props.style).fontSize,
    ).toBe(15)
  })
})
