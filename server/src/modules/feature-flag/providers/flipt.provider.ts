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
 * The company Flipt over OFREP, configured like lyrochat: bearer token and
 * `X-Flipt-Environment` header. Every option is explicit and takes precedence
 * over the provider's own OFREP_* environment variables, which TimeCalendar
 * never sets: FLIPT_* is the only configuration surface.
 */
export const createFliptProvider = (
  settings: FliptSettings,
  fetchImplementation?: typeof fetch,
): Provider =>
  new CachingProvider(
    new OFREPProvider({
      baseUrl: settings.url,
      headers: [
        ["Authorization", `Bearer ${settings.token}`],
        ["X-Flipt-Environment", settings.environment],
      ],
      timeoutMs: FLIPT_TIMEOUT_MS,
      ...(fetchImplementation ? { fetchImplementation } : {}),
    }),
    { ttlMs: FLIPT_CACHE_TTL_MS, maxEntries: FLIPT_CACHE_MAX_ENTRIES },
  )
