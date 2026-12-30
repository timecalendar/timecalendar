import { act, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import {
  ensureToasterMounted,
  resetToasterMountForTest,
} from "@/lib/toastMount"
import { DeferredToaster } from "./DeferredToaster"

afterEach(() => {
  resetToasterMountForTest()
  vi.restoreAllMocks()
})

describe("DeferredToaster", () => {
  it("isolates a failed offline chunk download without crashing the page and retries later", async () => {
    let shouldFail = true
    const load = vi.fn(() => {
      if (shouldFail) {
        return Promise.reject(new TypeError("Failed to fetch chunk"))
      }
      return Promise.resolve({
        Toaster: () => <div role="region" aria-label="Notifications" />,
      })
    })

    render(
      <>
        <main>Workspace content</main>
        <DeferredToaster load={load} />
      </>,
    )

    act(() => {
      ensureToasterMounted()
    })

    await waitFor(() => expect(load).toHaveBeenCalledTimes(1))
    expect(screen.getByText("Workspace content")).toBeVisible()
    expect(
      screen.queryByRole("region", { name: "Notifications" }),
    ).not.toBeInTheDocument()

    // Back online: retries cleanly and mounts the toaster.
    shouldFail = false
    act(() => {
      window.dispatchEvent(new Event("online"))
    })

    expect(
      await screen.findByRole("region", { name: "Notifications" }),
    ).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it("isolates a render error thrown inside the toaster so sibling UI stays mounted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const BrokenToaster = () => {
      throw new Error("Toaster render failure")
    }
    const load = vi.fn(() => Promise.resolve({ Toaster: BrokenToaster }))

    render(
      <>
        <main>Still alive</main>
        <DeferredToaster load={load} />
      </>,
    )

    act(() => {
      ensureToasterMounted()
    })

    await waitFor(() => expect(load).toHaveBeenCalledTimes(1))
    expect(screen.getByText("Still alive")).toBeVisible()
  })
})
