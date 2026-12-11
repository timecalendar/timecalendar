import { act, renderHook } from "@testing-library/react-native"
import { AppState, type AppStateStatus } from "react-native"

import { useAppActive } from "./use-app-active"

describe("useAppActive", () => {
  const initialState = AppState.currentState
  let listener: ((state: AppStateStatus) => void) | undefined
  let remove: jest.Mock

  beforeEach(() => {
    AppState.currentState = "active"
    listener = undefined
    remove = jest.fn()
    jest.spyOn(AppState, "addEventListener").mockImplementation((_, fn) => {
      listener = fn as (state: AppStateStatus) => void
      return { remove }
    })
  })

  afterEach(() => {
    AppState.currentState = initialState
    jest.restoreAllMocks()
  })

  it("shares one AppState listener across multiple subscribers and cleans up on last unmount", async () => {
    const first = await renderHook(() => useAppActive())
    const second = await renderHook(() => useAppActive())

    expect(AppState.addEventListener).toHaveBeenCalledTimes(1)
    expect(first.result.current).toBe(true)
    expect(second.result.current).toBe(true)

    await act(() => listener?.("background"))
    expect(first.result.current).toBe(false)
    expect(second.result.current).toBe(false)

    await act(() => listener?.("active"))
    expect(first.result.current).toBe(true)
    expect(second.result.current).toBe(true)

    await first.unmount()
    expect(remove).not.toHaveBeenCalled()

    await second.unmount()
    expect(remove).toHaveBeenCalledTimes(1)
  })
})
