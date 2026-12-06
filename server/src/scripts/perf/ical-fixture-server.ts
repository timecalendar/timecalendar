import { createServer, Server } from "node:http"
import { AddressInfo } from "node:net"
import {
  buildMonsterIcalFixture,
  MonsterIcalOptions,
  MonsterIcalVariant,
} from "./ical-fixture-generator"

export type IcalFixtureServerHandle = {
  baseUrl: string
  feedUrl: (calendarIndex: number, variant: MonsterIcalVariant) => string
  close: () => Promise<void>
}

/**
 * Lightweight local HTTP server serving pre-generated monster ICS feeds from
 * memory so upstream network latency is sub-millisecond and load tests isolate
 * TimeCalendar server bottlenecks cleanly.
 */
export const startIcalFixtureServer = async (
  calendarCount: number,
  options: Omit<MonsterIcalOptions, "calendarIndex" | "variant"> = {},
): Promise<IcalFixtureServerHandle> => {
  const feeds = new Map<string, Buffer>()
  const variants: MonsterIcalVariant[] = ["v1", "v2", "unstable-uids"]

  for (let i = 0; i < calendarCount; i++) {
    for (const variant of variants) {
      const content = buildMonsterIcalFixture({
        ...options,
        calendarIndex: i,
        variant,
      })
      feeds.set(`/monster/${i}/${variant}.ics`, Buffer.from(content, "utf8"))
    }
  }

  const server: Server = createServer((req, res) => {
    const path = (req.url ?? "").split("?")[0]
    const payload = feeds.get(path)
    if (!payload) {
      res.writeHead(404, { "content-type": "text/plain" })
      res.end("Not found")
      return
    }
    res.writeHead(200, {
      "content-type": "text/calendar; charset=utf-8",
      "content-length": payload.byteLength,
    })
    res.end(payload)
  })

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => resolve())
  })

  const { port } = server.address() as AddressInfo
  const baseUrl = `http://127.0.0.1:${port}`

  return {
    baseUrl,
    feedUrl: (calendarIndex: number, variant: MonsterIcalVariant) =>
      `${baseUrl}/monster/${calendarIndex}/${variant}.ics`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()))
      }),
  }
}
