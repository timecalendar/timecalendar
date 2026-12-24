import type { NextFunction, Request, Response } from "express"
import meter from "./meter"

export const CLIENT_HEADER = "TimeCalendar-Client"

const MAX_HEADER_LENGTH = 256
// How many different platform and version pairs one process keeps apart. A few
// dozen are real; the rest of the room is for the versions of coming releases.
const MAX_SERIES = 100

const UNKNOWN = "unknown"
const OTHER = "other"

// `TimeCalendar/<version> (<platform>; <key>=<value>; ...)`
const HEADER_PATTERN = /^TimeCalendar\/([^\s()]+)(?: \(([^()]*)\))?$/
const VERSION_PATTERN = /^\d{1,3}(?:\.\d{1,3}){1,2}$/
const RELEASE_LINE_PATTERN = /^\d\.\d(?=\.|$)/
const PLATFORMS = ["ios", "android", "web"] as const

type Platform = (typeof PLATFORMS)[number] | typeof UNKNOWN

export interface Client {
  platform: Platform
  version: string
}

/**
 * Reads the platform and the version from the header. It never throws: what is
 * missing or strange is `unknown`, and the `key=value` parts are ignored, so a
 * later app can add some.
 */
export const parseClient = (header: string | undefined): Client => {
  const match =
    header && header.length <= MAX_HEADER_LENGTH
      ? HEADER_PATTERN.exec(header)
      : null
  const version = match?.[1] ?? ""
  const platform = match?.[2]?.split(";")[0].trim()

  return {
    platform: PLATFORMS.find((known) => known === platform) ?? UNKNOWN,
    version: VERSION_PATTERN.test(version) ? version : UNKNOWN,
  }
}

const isHealthProbe = (path: string) => /^\/health(?:\/|$)/i.test(path)

/**
 * The version of a client, as a label. It holds no identifier, and the number of
 * labels is bounded even when a caller invents versions. Past MAX_SERIES pairs,
 * a new version counts by release line (`4.0.x`) until the process restarts, so
 * a real phone that calls after such a flood is still counted. There are 100
 * lines, from `0.0.x` to `9.9.x`, and anything above is `other`: MAX_SERIES +
 * 102 per platform at most. Call it once for each metric.
 */
export const boundVersions = () => {
  const knownPairs = new Set<string>()

  return ({ platform, version }: Client) => {
    if (version === UNKNOWN) return version
    const pair = `${platform} ${version}`
    if (!knownPairs.has(pair)) {
      if (knownPairs.size >= MAX_SERIES) {
        const line = RELEASE_LINE_PATTERN.exec(version)?.[0]
        return line ? `${line}.x` : OTHER
      }
      knownPairs.add(pair)
    }
    return version
  }
}

/**
 * Counts each request by platform and version, except health probes. Browser
 * preflights carry no client header: mount it after CORS, which answers them.
 */
export const countClientRequests = () => {
  const counter = meter.createCounter("client_requests_total", {
    description: "Count of HTTP requests by app platform and version",
    unit: "{requests}",
  })
  const boundedVersion = boundVersions()

  return (req: Request, _res: Response, next: NextFunction) => {
    if (!isHealthProbe(req.path)) {
      try {
        const client = parseClient(req.get(CLIENT_HEADER))
        counter.add(1, {
          platform: client.platform,
          version: boundedVersion(client),
        })
      } catch {
        // A request matters more than its count.
      }
    }
    next()
  }
}
