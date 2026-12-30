import { act, renderHook } from "@testing-library/react-native"

import { buildSearchDocuments, useSearchIndex } from "@/features/search/data"
import { personalRow, sources } from "@/test-support/search-fixtures"
import { BASKET_RULE } from "@/test-support/weekly-series"

import { useSearchScreen } from "./use-search-screen"

jest.mock("expo-router", () => ({
  useNavigation: () => ({
    addListener: () => () => {},
  }),
}))
jest.mock("@/features/search/data", () => ({
  ...jest.requireActual("@/features/search/data"),
  useSearchIndex: jest.fn(),
}))
jest.mock("@/features/settings/prefs", () => ({
  ...jest.requireActual("@/features/settings/prefs"),
  useDisplayZone: () => "Europe/Paris",
}))

const mockUseSearchIndex = jest.mocked(useSearchIndex)

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-10-15T17:59:00.000Z") })
  mockUseSearchIndex.mockReset()
  mockUseSearchIndex.mockImplementation((at) => {
    const isNextWeek = at.getTime() >= Date.parse("2026-10-15T18:00:00.000Z")
    return {
      documents: buildSearchDocuments(
        sources({
          personalRows: [
            personalRow({
              uid: "basket",
              title: "Basketball",
              day: isNextWeek ? "2026-10-22" : "2026-10-15",
              startsAt: isNextWeek
                ? "2026-10-22T16:30:00.000Z"
                : "2026-10-15T16:30:00.000Z",
              endsAt: isNextWeek
                ? "2026-10-22T18:00:00.000Z"
                : "2026-10-15T18:00:00.000Z",
              repeat: JSON.stringify(BASKET_RULE),
            }),
          ],
        }),
      ),
      ready: true,
      error: undefined,
    }
  })
})

afterEach(() => {
  jest.useRealTimers()
})

describe("useSearchScreen", () => {
  it("shows next week's occurrence of a recurring event when typing after the current occurrence ends", async () => {
    const { result } = await renderHook(() => useSearchScreen())

    await act(async () => {
      result.current.changeQuery("basket")
    })
    expect(result.current.sections[0]?.data[0]).toMatchObject({
      kind: "hit",
      hit: {
        document: {
          uid: "basket",
          day: "2026-10-15",
        },
      },
    })

    // Current occurrence ends at 18:00Z; user keeps typing on the open screen
    // without leaving/refocusing it.
    jest.setSystemTime(new Date("2026-10-15T18:01:00.000Z"))
    await act(async () => {
      result.current.changeQuery("basketball")
    })

    expect(mockUseSearchIndex).toHaveBeenLastCalledWith(
      new Date("2026-10-15T18:01:00.000Z"),
    )
    expect(result.current.sections[0]?.data[0]).toMatchObject({
      kind: "hit",
      hit: {
        document: {
          uid: "basket",
          day: "2026-10-22",
        },
      },
    })
  })
})
