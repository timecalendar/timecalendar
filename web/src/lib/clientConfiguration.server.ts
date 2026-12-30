import { ClientConfigurationApi } from "@timecalendar/api-client"
import type { ClientConfiguration } from "@timecalendar/client-core/sync"
import {
  getOffer,
  keepConfiguration,
  readConfiguration,
  type Offer,
} from "@timecalendar/client-core/sync/configuration"
import { createApiInstance } from "./api"

const CACHE_TTL_MS = 60_000
const REQUEST_TIMEOUT_MS = 10_000

let configuration: ClientConfiguration | null = null
let freshUntil = 0
let inFlight: Promise<ClientConfiguration | null> | null = null

const fetchConfiguration = (): Promise<ClientConfiguration | null> => {
  const request = createApiInstance(ClientConfigurationApi)
    .getClientConfiguration(undefined, { timeout: REQUEST_TIMEOUT_MS })
    .then(
      ({ data }) => data,
      () => null,
    )
    .then((answer) => {
      configuration = keepConfiguration(configuration, answer)
      if (readConfiguration(answer) !== null) {
        freshUntil = Date.now() + CACHE_TTL_MS
      }
      return configuration
    })
    .finally(() => {
      if (inFlight === request) inFlight = null
    })
  inFlight = request
  return request
}

const waitWithTimeout = <T>(
  promise: Promise<T>,
  timeout: number | undefined,
  fallback: () => T,
): Promise<T> => {
  if (timeout === undefined) return promise
  return new Promise<T>((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      resolve(fallback())
    }, timeout)
    void promise.then((value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    })
  })
}

/**
 * What our API lets the website offer now. Cached for 60s with in-flight
 * deduplication so concurrent requests share one backend call. An answer that
 * is lost changes nothing: before the first one, nothing is offered.
 */
export async function readWebOffer({
  timeout,
}: {
  /** Shorter than the usual ten seconds, for a page that waits for it. */
  timeout?: number
} = {}): Promise<Offer> {
  if (configuration !== null && Date.now() < freshUntil) {
    return getOffer(configuration, { platform: "web" })
  }
  const pending = inFlight ?? fetchConfiguration()
  const resolved = await waitWithTimeout(pending, timeout, () => configuration)
  return getOffer(resolved, { platform: "web" })
}
