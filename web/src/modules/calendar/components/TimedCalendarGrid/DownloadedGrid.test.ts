import { QueryClient } from "@tanstack/react-query"
import { waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { GRID_KEY, GRID_MODULE, preloadGridForDesktop } from "./DownloadedGrid"

afterEach(() => vi.restoreAllMocks())

describe("preloadGridForDesktop", () => {
  it("retries transient chunk failures during preload instead of disabling retries", async () => {
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true }))
    const stubModule = {
      TimedCalendarGrid: () => null,
    } as unknown as Awaited<ReturnType<typeof GRID_MODULE.load>>
    const loadSpy = vi
      .spyOn(GRID_MODULE, "load")
      .mockRejectedValueOnce(new Error("transient chunk error"))
      .mockResolvedValueOnce(stubModule)

    // Production QueryClient does not set defaultOptions.queries.retry.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retryDelay: 0 } },
    })

    preloadGridForDesktop(queryClient)

    await waitFor(() =>
      expect(queryClient.getQueryData(GRID_KEY)).toBe(stubModule),
    )
    expect(loadSpy).toHaveBeenCalledTimes(2)
    vi.unstubAllGlobals()
  })
})
