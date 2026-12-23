jest.mock("modules/calendar-sync/calendar-sync.constants", () => ({
  ...jest.requireActual("modules/calendar-sync/calendar-sync.constants"),
  ICAL_FETCH_BUDGET_MS: 600,
}))

import { createServer } from "node:http"
import { AddressInfo } from "node:net"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"

describe("IcalFetcher time budget", () => {
  it("covers all redirects and attempts together", async () => {
    let hits = 0
    // No single answer is slow: only the total is.
    const server = createServer((_request, response) => {
      hits++
      setTimeout(
        () => response.writeHead(302, { location: `/${hits}` }).end(),
        250,
      )
    })
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    )
    const { port } = server.address() as AddressInfo

    await expect(
      new IcalFetcher({ withRetries: true }).fetch(`http://127.0.0.1:${port}/`),
    ).rejects.toMatchObject({ classification: "timeout" })
    // The second request proves that a redirect was followed before the end.
    expect(hits).toBeGreaterThanOrEqual(2)
    expect(hits).toBeLessThanOrEqual(3)

    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  })
})
