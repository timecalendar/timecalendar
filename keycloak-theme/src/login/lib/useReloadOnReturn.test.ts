import { renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useReloadOnReturn } from "./useReloadOnReturn"

const becomes = (state: DocumentVisibilityState) => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state)
  document.dispatchEvent(new Event("visibilitychange"))
}

describe("the page that waits for the email", () => {
  afterEach(() => vi.restoreAllMocks())

  it("reloads when the student comes back", () => {
    const reload = vi.fn()
    renderHook(() => useReloadOnReturn(reload))
    becomes("hidden")
    expect(reload).not.toHaveBeenCalled()
    becomes("visible")
    expect(reload).toHaveBeenCalledOnce()
  })

  it("does not reload when it was never left", () => {
    const reload = vi.fn()
    renderHook(() => useReloadOnReturn(reload))
    becomes("visible")
    expect(reload).not.toHaveBeenCalled()
  })

  it("waits for the network", () => {
    const reload = vi.fn()
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)
    renderHook(() => useReloadOnReturn(reload))
    becomes("hidden")
    becomes("visible")
    expect(reload).not.toHaveBeenCalled()
    online.mockReturnValue(true)
    window.dispatchEvent(new Event("online"))
    expect(reload).toHaveBeenCalledOnce()
  })
})
