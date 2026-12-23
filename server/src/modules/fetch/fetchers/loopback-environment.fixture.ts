import { createServer } from "node:http"
import { AddressInfo } from "node:net"
import { buildE2eIcalFixture } from "e2e/e2e-ical-fixture.controller"
import { CalendarFetchFailure } from "modules/fetch/models/calendar-fetch-failure"
import { FetchService } from "modules/fetch/services/fetch.service"

// Runs in a process of its own: see loopback-environment.test.ts.
async function run() {
  let hits = 0
  const server = createServer((_request, response) => {
    hits++
    response.end(buildE2eIcalFixture())
  })
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  )
  const { port } = server.address() as AddressInfo
  const outcome = await new FetchService([])
    .fetchEvents({ url: `http://127.0.0.1:${port}/import.ics` }, null)
    .then(
      (events) => `${events.length} event`,
      (error) =>
        error instanceof CalendarFetchFailure
          ? error.classification
          : String(error),
    )
  server.close()
  process.send?.({ outcome, hits })
}

void run()
