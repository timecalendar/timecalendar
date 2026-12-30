import dns from "node:dns"
import { isIP, LookupFunction } from "node:net"
import meter from "config/observability/meter"
import {
  ADDRESS_NOT_REACHABLE,
  LinkRefusedError,
} from "modules/shared/http/link-refusal"
import { addressRefusal } from "modules/shared/http/public-address"

/** The time a lookup gets before we do something else about the name. */
export const SLOW_LOOKUP_MS = 500
/** Minimum fresh positive cache TTL for c-ares DNS answers with a positive TTL. */
export const MIN_POSITIVE_TTL_MS = 30 * 1000
/** Maximum fresh positive cache TTL for c-ares DNS answers. */
export const MAX_POSITIVE_TTL_MS = 300 * 1000

const MAX_LOOKUPS = 3
const KNOWN_ADDRESS_MAX_AGE_MS = 24 * 60 * 60 * 1000
const MAX_KNOWN_NAMES = 1_000
const RESOLVER_TIMEOUT_MS = 2_000

const TRANSIENT_DNS_CODES = new Set([
  "EAI_AGAIN",
  "ETIMEOUT",
  "ESERVFAIL",
  "EREFUSED",
  "ECONNREFUSED",
  "EFORMERR",
  "ECANCELLED",
])

const NOT_FOUND_DNS_CODES = new Set(["ENOTFOUND", "ENODATA"])

export type PublicDnsResolver = Pick<
  dns.promises.Resolver,
  "resolve4" | "resolve6" | "getServers"
>

let customResolver: PublicDnsResolver | undefined
let defaultResolver: dns.promises.Resolver | undefined

const getResolver = (): PublicDnsResolver => {
  if (customResolver) return customResolver
  defaultResolver ??= new dns.promises.Resolver({
    timeout: RESOLVER_TIMEOUT_MS,
    tries: 1,
  })
  return defaultResolver
}

/** @internal Test hook to inject a deterministic or black-holed c-ares resolver. */
export const setPublicLookupResolverForTests = (
  resolver: PublicDnsResolver | undefined,
) => {
  customResolver = resolver
}

const knownAddressUses = meter.createCounter(
  "calendar_link_known_address_total",
  {
    description:
      "Lookups answered with the last known address of a school, by reason",
    unit: "{lookups}",
  },
)

type Known = {
  addresses: dns.LookupAddress[]
  at: number
  /** Epoch ms until which a TTL-backed c-ares answer is fresh; 0 if stale-only. */
  freshUntil: number
}

// Oldest answer first. Holds only addresses that passed the check.
const known = new Map<string, Known>()

// Monotonic sequence tracking definitive invalidations (NXDOMAIN, empty
// answers, refused addresses) so older in-flight lookups cannot repopulate
// the cache after a newer invalidation.
let generationSeq = 0
const keyInvalidatedAt = new Map<string, number>()
const hostInvalidatedAt = new Map<string, number>()

const recordInvalidation = (map: Map<string, number>, key: string) => {
  const seq = ++generationSeq
  map.delete(key)
  map.set(key, seq)
  const [oldest] = map.keys()
  if (map.size > MAX_KNOWN_NAMES) map.delete(oldest)
}

const invalidateKey = (key: string) => {
  known.delete(key)
  recordInvalidation(keyInvalidatedAt, key)
}

const invalidateHostname = (hostname: string) => {
  const normalized = hostname.toLowerCase()
  known.delete(normalized)
  known.delete(`${normalized}:4`)
  known.delete(`${normalized}:6`)
  recordInvalidation(hostInvalidatedAt, normalized)
}

const isInvalidatedSince = (
  cacheKey: string,
  hostname: string,
  attemptSeq: number,
) => {
  const normalized = hostname.toLowerCase()
  const lastInvalidated = Math.max(
    keyInvalidatedAt.get(cacheKey) ?? 0,
    hostInvalidatedAt.get(normalized) ?? 0,
  )
  return attemptSeq < lastInvalidated
}

/** @internal Test hook to clear the bounded lookup cache between tests. */
export const clearPublicLookupCacheForTests = () => {
  known.clear()
  keyInvalidatedAt.clear()
  hostInvalidatedAt.clear()
  generationSeq = 0
}

const cacheKeyFor = (hostname: string, family?: number | string) => {
  const normalized = hostname.toLowerCase()
  return family === 4 || family === 6 ? `${normalized}:${family}` : normalized
}

const clampPositiveTtlMs = (ttlSeconds?: number): number => {
  if (typeof ttlSeconds !== "number" || !Number.isFinite(ttlSeconds)) return 0
  if (ttlSeconds <= 0) return 0
  return Math.min(
    MAX_POSITIVE_TTL_MS,
    Math.max(MIN_POSITIVE_TTL_MS, ttlSeconds * 1000),
  )
}

const remember = (
  key: string,
  addresses: dns.LookupAddress[],
  ttlSeconds?: number,
) => {
  const now = Date.now()
  const ttlMs = clampPositiveTtlMs(ttlSeconds)
  known.delete(key)
  known.set(key, {
    addresses,
    at: now,
    freshUntil: ttlMs > 0 ? now + ttlMs : 0,
  })
  const [oldest] = known.keys()
  if (known.size > MAX_KNOWN_NAMES) known.delete(oldest)
}

const recallFresh = (key: string) => {
  const entry = known.get(key)
  return entry && entry.freshUntil > Date.now() ? entry.addresses : undefined
}

const recallStale = (key: string) => {
  const entry = known.get(key)
  return entry && Date.now() - entry.at < KNOWN_ADDRESS_MAX_AGE_MS
    ? entry.addresses
    : undefined
}

// The resolver's own message holds the name, and would tell a missing name from
// a refused one. The code is enough to classify the failure.
const unresolved = (code?: string) =>
  Object.assign(new Error(ADDRESS_NOT_REACHABLE), { code })

const isLocalOrReservedHost = (hostname: string) => {
  const lower = hostname.toLowerCase().replace(/\.$/, "")
  return (
    !lower.includes(".") ||
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower.endsWith(".test") ||
    lower.endsWith(".example") ||
    lower.endsWith(".invalid")
  )
}

const shouldUseOsLookupDirectly = (hostname: string) => {
  if (customResolver) return false
  return process.env.NODE_ENV === "test" || isLocalOrReservedHost(hostname)
}

type CaresOutcome =
  | {
      kind: "ok"
      addresses: dns.LookupAddress[]
      ttlSeconds?: number
      cacheable: boolean
    }
  | { kind: "error"; code: string; nxdomain?: boolean }
  | { kind: "fallback" }

const errorCodeOf = (error: unknown): string | undefined =>
  error && typeof error === "object" && "code" in error
    ? String((error as { code?: unknown }).code)
    : undefined

const resolveViaCares = async (
  hostname: string,
  family?: number | string,
): Promise<CaresOutcome> => {
  if (shouldUseOsLookupDirectly(hostname)) return { kind: "fallback" }
  const resolver = getResolver()
  if (resolver.getServers().length === 0) return { kind: "fallback" }

  const queries: Promise<{ family: 4 | 6; records: dns.RecordWithTtl[] }>[] = []
  if (family !== 6) {
    queries.push(
      resolver
        .resolve4(hostname, { ttl: true })
        .then((records) => ({ family: 4 as const, records })),
    )
  }
  if (family !== 4) {
    queries.push(
      resolver
        .resolve6(hostname, { ttl: true })
        .then((records) => ({ family: 6 as const, records })),
    )
  }

  const settled = await Promise.allSettled(queries)
  const addresses: dns.LookupAddress[] = []
  let minTtl: number | undefined
  const errorCodes: string[] = []
  let hasUnknownError = false

  for (const result of settled) {
    if (result.status === "fulfilled") {
      for (const record of result.value.records) {
        addresses.push({ address: record.address, family: result.value.family })
        if (typeof record.ttl === "number" && Number.isFinite(record.ttl)) {
          minTtl =
            minTtl === undefined ? record.ttl : Math.min(minTtl, record.ttl)
        }
      }
    } else {
      const code = errorCodeOf(result.reason)
      if (code) errorCodes.push(code)
      else hasUnknownError = true
    }
  }

  // Only genuine ENODATA / ENOTFOUND on the sibling family counts as a clean
  // single-family result; transient failures (ETIMEOUT, ESERVFAIL, EREFUSED,
  // etc.) still return usable addresses for this attempt without caching them.
  const hasNonNotFoundError =
    hasUnknownError || errorCodes.some((code) => !NOT_FOUND_DNS_CODES.has(code))

  if (addresses.length > 0) {
    return {
      kind: "ok",
      addresses,
      ttlSeconds: hasNonNotFoundError ? undefined : minTtl,
      cacheable: !hasNonNotFoundError,
    }
  }
  // Definitive NXDOMAIN takes precedence over transient errors from the sibling
  // family so stale cached addresses are not returned for deleted domains.
  if (errorCodes.includes("ENOTFOUND")) {
    return isLocalOrReservedHost(hostname)
      ? { kind: "fallback" }
      : { kind: "error", code: "ENOTFOUND", nxdomain: true }
  }
  if (errorCodes.some((code) => TRANSIENT_DNS_CODES.has(code))) {
    return { kind: "error", code: "EAI_AGAIN" }
  }
  if (
    !hasUnknownError &&
    errorCodes.every((code) => NOT_FOUND_DNS_CODES.has(code))
  ) {
    return isLocalOrReservedHost(hostname)
      ? { kind: "fallback" }
      : { kind: "error", code: "ENOTFOUND", nxdomain: false }
  }
  return { kind: "error", code: errorCodes[0] ?? "EAI_AGAIN" }
}

/**
 * Finds the addresses of a name and refuses the ones that are not public. The
 * socket connects to the addresses given here and never resolves the name
 * again, so a name that changes after the check changes nothing.
 *
 * Uses c-ares (`dns.promises.Resolver` over async UDP) so slow university name
 * servers never occupy libuv's 4-thread worker pool shared with `zlib.gzip`.
 * Positive answers are cached up to their bounded DNS TTL (30 s–300 s). Falls
 * back to `dns.lookup` only for local/hosts-file names when c-ares finds no
 * record or has no configured servers.
 *
 * The last good answer replaces a slow lookup, or one that failed for the
 * moment. A name that no longer exists, or now leads to a refused address,
 * still fails.
 */
export const lookupPublicAddress = (
  hostname: string,
  options: dns.LookupOptions,
  callback: Parameters<LookupFunction>[2],
  signal?: AbortSignal,
) => {
  const family = typeof options.family === "number" ? options.family : undefined
  const ipFamily = isIP(hostname)
  if (ipFamily) {
    const reason = addressRefusal(hostname)
    if (reason) return callback(new LinkRefusedError(reason), "")
    if (family && family !== ipFamily)
      return callback(unresolved("ENOTFOUND"), "")
    if (options.all)
      return callback(null, [{ address: hostname, family: ipFamily }])
    return callback(null, hostname, ipFamily)
  }

  const cacheKey = cacheKeyFor(hostname, family)
  const fresh = recallFresh(cacheKey)
  if (fresh) {
    let refused: ReturnType<typeof addressRefusal>
    for (const { address } of fresh) {
      refused = addressRefusal(address)
      if (refused) break
    }
    if (!refused) {
      if (options.all) return callback(null, fresh)
      return callback(null, fresh[0].address, fresh[0].family)
    }
    invalidateHostname(hostname)
  }

  let isAnswered = false
  let started = 0
  let pending = 0

  const onAbort = () => clearInterval(timer)

  const answer = (error: Error | null, addresses: dns.LookupAddress[] = []) => {
    if (isAnswered) return
    isAnswered = true
    clearInterval(timer)
    signal?.removeEventListener("abort", onAbort)
    if (error) callback(error, "")
    else if (options.all) callback(null, addresses)
    else callback(null, addresses[0].address, addresses[0].family)
  }

  const answerWithKnown = (reason: "slow" | "failed") => {
    const addresses = recallStale(cacheKey)
    if (isAnswered || !addresses) return
    knownAddressUses.add(1, { reason })
    answer(null, addresses)
  }

  const handleResult = (
    errorCode: string | undefined,
    addresses: dns.LookupAddress[],
    ttlSeconds: number | undefined,
    meta: {
      cacheable: boolean
      attemptSeq: number
      invalidateHost?: boolean
    },
  ) => {
    pending--
    // The name server had a problem: this says nothing about the name.
    if (errorCode && TRANSIENT_DNS_CODES.has(errorCode)) {
      answerWithKnown("failed")
      if (pending > 0) return
      return answer(unresolved("EAI_AGAIN"))
    }
    if (errorCode) {
      if (meta.invalidateHost) invalidateHostname(hostname)
      else invalidateKey(cacheKey)
      return answer(unresolved(errorCode))
    }
    if (addresses.length === 0) {
      if (family === undefined) invalidateHostname(hostname)
      else invalidateKey(cacheKey)
      return answer(unresolved("ENOTFOUND"))
    }
    for (const { address } of addresses) {
      const reason = addressRefusal(address)
      if (reason) {
        invalidateHostname(hostname)
        return answer(new LinkRefusedError(reason))
      }
    }
    if (
      meta.cacheable &&
      !isInvalidatedSince(cacheKey, hostname, meta.attemptSeq)
    ) {
      remember(cacheKey, addresses, ttlSeconds)
    }
    answer(null, addresses)
  }

  const ask = () => {
    started++
    pending++
    const attemptSeq = ++generationSeq
    void resolveViaCares(hostname, family).then((outcome) => {
      if (outcome.kind === "ok") {
        handleResult(undefined, outcome.addresses, outcome.ttlSeconds, {
          cacheable: outcome.cacheable,
          attemptSeq,
        })
        return
      }
      if (outcome.kind === "error") {
        handleResult(outcome.code, [], undefined, {
          cacheable: false,
          attemptSeq,
          invalidateHost: outcome.nxdomain || family === undefined,
        })
        return
      }
      // Fallback to OS dns.lookup for local/hosts-file names or when no
      // c-ares servers are configured. No positive TTL cache is populated.
      dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
        if (error) {
          const code = error.code ?? "ENOTFOUND"
          handleResult(code, [], undefined, {
            cacheable: false,
            attemptSeq,
            invalidateHost: code === "ENOTFOUND" && family === undefined,
          })
        } else {
          handleResult(undefined, addresses ?? [], undefined, {
            cacheable: true,
            attemptSeq,
          })
        }
      })
    })
  }

  const timer = setInterval(() => {
    // Nobody waits any more: the lookup under way is enough.
    if (signal?.aborted) return clearInterval(timer)
    answerWithKnown("slow")
    if (!isAnswered && started < MAX_LOOKUPS) ask()
  }, SLOW_LOOKUP_MS)
  signal?.addEventListener("abort", onAbort, { once: true })
  ask()
}
