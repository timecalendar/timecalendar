import { QueryClient } from "@tanstack/react-query"
import { waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { downloadKey } from "../../data/queries/download"
import { readIsRepeatOffered } from "../../data/repeatServerFns"
import { preloadRepeatOffer, REPEAT_SCREENS_MODULE } from "./repeatPreload"

vi.mock("../../data/repeatServerFns", () => ({
  readIsRepeatOffered: vi.fn(),
}))

afterEach(() => vi.restoreAllMocks())

describe("preloadRepeatOffer", () => {
  it("retries transient failures for both the repeat flag and screens chunk", async () => {
    const offerMock = vi
      .mocked(readIsRepeatOffered)
      .mockRejectedValueOnce(new Error("transient network error"))
      .mockResolvedValueOnce(true)

    const stubScreens = {
      RepeatSummary: () => null,
    } as unknown as Awaited<ReturnType<typeof REPEAT_SCREENS_MODULE.load>>
    const loadSpy = vi
      .spyOn(REPEAT_SCREENS_MODULE, "load")
      .mockRejectedValueOnce(new Error("transient chunk error"))
      .mockResolvedValueOnce(stubScreens)

    // Production QueryClient does not set defaultOptions.queries.retry.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retryDelay: 0 } },
    })

    preloadRepeatOffer(queryClient)

    await waitFor(() =>
      expect(queryClient.getQueryData(downloadKey(REPEAT_SCREENS_MODULE))).toBe(
        stubScreens,
      ),
    )
    expect(queryClient.getQueryData(["repeat-offer"])).toBe(true)
    expect(offerMock).toHaveBeenCalledTimes(2)
    expect(loadSpy).toHaveBeenCalledTimes(2)
  })
})
