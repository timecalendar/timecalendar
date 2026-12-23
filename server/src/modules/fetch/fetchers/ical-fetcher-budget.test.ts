import { createServer } from "node:http"
import { AddressInfo } from "node:net"
import { ICAL_FETCH_BUDGET_MS } from "modules/calendar-sync/calendar-sync.constants"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"

const THIRD_OF_BUDGET = ICAL_FETCH_BUDGET_MS / 3

describe("IcalFetcher time budget", () => {
  afterEach(() => jest.useRealTimers())

  it("covers all redirects and attempts together", async () => {
    // Real connections, but only this test moves the clock.
    jest.useFakeTimers({
      doNotFake: ["nextTick", "setImmediate", "queueMicrotask"],
    })
    const paths: string[] = []
    let reachRedirectTarget = () => {}
    const redirectTargetReached = new Promise<void>((resolve) => {
      reachRedirectTarget = resolve
    })
    const server = createServer((request, response) => {
      paths.push(request.url!)
      // The target of the redirect never answers.
      if (request.url === "/target") return reachRedirectTarget()
      jest.advanceTimersByTime(THIRD_OF_BUDGET)
      // The first attempt fails, the second one is redirected.
      if (paths.length === 1) return response.writeHead(503).end()
      response.writeHead(302, { location: "/target" }).end()
    })
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    )
    const { port } = server.address() as AddressInfo

    try {
      let failure: unknown
      const fetching = new IcalFetcher({ withRetries: true })
        .fetch(`http://127.0.0.1:${port}/start`)
        .catch((error: unknown) => {
          failure = error
        })
      await redirectTargetReached

      jest.advanceTimersByTime(THIRD_OF_BUDGET - 1)
      await new Promise((resolve) => setImmediate(resolve))
      expect(failure).toBeUndefined()

      jest.advanceTimersByTime(1)
      await fetching
      expect(failure).toMatchObject({ classification: "timeout" })
      expect(paths).toEqual(["/start", "/start", "/target"])
    } finally {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  })
})
