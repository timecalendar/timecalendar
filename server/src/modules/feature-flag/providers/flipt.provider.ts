import { OFREPProvider } from "@openfeature/ofrep-provider"
import { Provider } from "@openfeature/server-sdk"
import { FliptSettings } from "modules/feature-flag/flipt/flipt-settings"
import { CachingProvider } from "modules/feature-flag/providers/caching.provider"

/**
 * Flipt answers in-cluster in a few milliseconds. Past this, an evaluation
 * gives up and falls back (last known value, else the code default) instead
 * of holding the request for OFREP's 10 s default.
 */
export const FLIPT_TIMEOUT_MS = 2_000

/**
 * How long an answer is reused. Matches the 5 s snapshot of the database
 * provider and Flipt's own 5 s poll of the flag repository.
 */
export const FLIPT_CACHE_TTL_MS = 5_000

/** Distinct (flag, default, context) combinations kept in memory. */
export const FLIPT_CACHE_MAX_ENTRIES = 1_000

/**
 * The company Flipt instance over standard OpenFeature OFREP: bearer token
 * and `X-Flipt-Environment` header. Every option is explicit, which overrides
 * the provider's own OFREP_ENDPOINT and OFREP_TIMEOUT_MS; OFREP_HEADERS would
 * still add headers of other names. TimeCalendar sets none of them: FLIPT_*
 * is the only configuration surface.
 *
 * Only `knownFlagKeys` are sent to Flipt; see {@link CachingProvider}.
 */
export const createFliptProvider = (
  settings: FliptSettings,
  knownFlagKeys: ReadonlySet<string>,
  fetchImplementation: typeof fetch = (
    input: string | URL | Request,
    init?: RequestInit,
  ) => globalThis.fetch(input, init),
): Provider =>
  new CachingProvider(
    new OFREPProvider({
      baseUrl: settings.url,
      headers: [
        ["Authorization", `Bearer ${settings.token}`],
        ["X-Flipt-Environment", settings.environment],
      ],
      timeoutMs: FLIPT_TIMEOUT_MS,
      fetchImplementation: fetchWithDeadline(
        fetchImplementation,
        FLIPT_TIMEOUT_MS,
      ),
    }),
    {
      ttlMs: FLIPT_CACHE_TTL_MS,
      maxEntries: FLIPT_CACHE_MAX_ENTRIES,
      knownFlagKeys,
    },
  )

/**
 * fetch under one deadline for the whole exchange, body included: OFREP's own
 * timeout stops once the headers arrive. A 5xx becomes a failure whatever its
 * body says, so it never replaces a known value.
 */
export const fetchWithDeadline =
  (fetchImplementation: typeof fetch, timeoutMs: number): typeof fetch =>
  async (input: string | URL | Request, init?: RequestInit) => {
    const deadline = new AbortController()
    const timer = setTimeout(
      () =>
        deadline.abort(
          new Error(`Flipt did not answer within ${timeoutMs} ms`),
        ),
      timeoutMs,
    )
    const signal = init?.signal
      ? AbortSignal.any([init.signal, deadline.signal])
      : deadline.signal
    try {
      const response = await untilAborted(
        fetchImplementation(input, { ...init, signal }),
        signal,
      )
      if (response.status >= 500) {
        discardBody(response)
        throw new Error(`Flipt answered HTTP ${response.status}`)
      }
      // OFREP reads 401, 403 and 429 (with its Retry-After) from the status
      // and headers: hand them over now rather than wait on a body.
      if (HEADER_ONLY_STATUSES.has(response.status)) {
        discardBody(response)
        return new Response(null, {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        })
      }
      // The deadline is part of the request signal, so on a real fetch it
      // also tears down a body stream that stalls.
      const body = await untilAborted(response.arrayBuffer(), signal)
      return new Response(
        NULL_BODY_STATUSES.has(response.status) ? null : body,
        {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        },
      )
    } finally {
      clearTimeout(timer)
    }
  }

/** Statuses a Response cannot be built with a body for. */
const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([204, 205, 304])

/** Answers OFREP handles from their status and headers alone. */
const HEADER_ONLY_STATUSES: ReadonlySet<number> = new Set([401, 403, 429])

const discardBody = (response: Response) => {
  if (response.body && !response.bodyUsed)
    void response.body.cancel().catch(() => {})
}

/**
 * `work`, or a rejection as soon as `signal` aborts. `work` is subscribed to
 * first, so its own rejection is handled even when the signal has already
 * fired.
 */
const untilAborted = <T>(work: Promise<T>, signal: AbortSignal): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const abort = () =>
      reject(
        signal.reason instanceof Error
          ? signal.reason
          : new Error("Flipt request aborted"),
      )
    void work.then(resolve, reject).finally(() => {
      signal.removeEventListener("abort", abort)
    })
    if (signal.aborted) return abort()
    signal.addEventListener("abort", abort, { once: true })
  })
