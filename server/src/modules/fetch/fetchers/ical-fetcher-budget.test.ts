jest.mock("modules/calendar-sync/calendar-sync.constants", () => ({
  ...jest.requireActual("modules/calendar-sync/calendar-sync.constants"),
  ICAL_FETCH_BUDGET_MS: 1_500,
}))

import { createServer } from "node:http"
import { AddressInfo } from "node:net"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"

describe("IcalFetcher time budget", () => {
  it("covers all redirects and attempts together", async () => {
    const paths: string[] = []
    // No single answer is slow: only the total is.
    const server = createServer((request, response) => {
      if (request.url === "/warm-up") return response.writeHead(404).end()
      paths.push(request.url!)
      setTimeout(
        () => response.writeHead(302, { location: `/${paths.length}` }).end(),
        600,
      )
    })
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    )
    const { port } = server.address() as AddressInfo

    try {
      // The first request of a process is slow to start, and would use up the
      // short budget of this test on a busy machine.
      await new IcalFetcher()
        .fetch(`http://127.0.0.1:${port}/warm-up`)
        .catch(() => undefined)

      await expect(
        new IcalFetcher({ withRetries: true }).fetch(
          `http://127.0.0.1:${port}/`,
        ),
      ).rejects.toMatchObject({ classification: "timeout" })
      // The redirect was followed before the end, and its time counted.
      expect(paths.slice(0, 2)).toEqual(["/", "/1"])
      expect(paths.length).toBeLessThanOrEqual(3)
    } finally {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
    }
  })
})
