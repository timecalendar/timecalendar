import { Logger as NestLogger } from "@nestjs/common"
import {
  ErrorCode,
  EvaluationContext,
  JsonValue,
  Logger,
  Provider,
  ProviderMetadata,
  ResolutionDetails,
  StandardResolutionReasons,
} from "@openfeature/server-sdk"

// Booleans, strings and numbers are JSON values too.
type FlagValue = JsonValue
type FlagType = "boolean" | "string" | "number" | "object"

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never

type CacheEntry = {
  /** Until then, the entry is served without asking the inner provider. */
  freshUntil: number
} & (
  | { answer: ResolutionDetails<FlagValue>; failure?: undefined }
  | {
      /** Last answer from the inner provider; absent if it never answered. */
      answer?: ResolutionDetails<FlagValue>
      /** The inner provider is failing for this entry. */
      failure: Error
    }
)

export type CachingProviderOptions = Readonly<{
  /** How long an answer (or a failure) stands before asking again. */
  ttlMs: number
  /** Bound on cached (type, flag, default, context) entries. */
  maxEntries: number
  /**
   * The only flags the inner provider is asked about. Any other key resolves
   * to the caller's default without a request, so callers of the anonymous
   * GET /feature-flags/evaluate cannot make the server query Flipt, or fill
   * the cache, with keys of their choosing.
   */
  knownFlagKeys: ReadonlySet<string>
  now?: () => number
}>

/**
 * An entry still failing is retried, and its failure renewed, every TTL
 * while it is evaluated. One not failing again for this many TTLs no longer
 * counts towards the outage.
 */
const FAILURE_MEMORY_TTLS = 3

/**
 * Error codes that are the flag source's real answer about the flag. Any
 * other code (GENERAL, PROVIDER_NOT_READY, one OFREP adds later...) describes
 * the source failing, and keeps the last known value.
 */
const AUTHORITATIVE_ERROR_CODES: ReadonlySet<string> = new Set([
  ErrorCode.FLAG_NOT_FOUND,
  ErrorCode.TYPE_MISMATCH,
  ErrorCode.PARSE_ERROR,
  ErrorCode.INVALID_CONTEXT,
  ErrorCode.TARGETING_KEY_MISSING,
])

/**
 * Wraps a remote provider (Flipt over OFREP) with a short-lived cache.
 *
 * - Entries are keyed by flag type, key, default value and evaluation
 *   context, so a value targeted at one context is never served to another.
 * - Concurrent evaluations of the same entry share one request.
 * - An answer, including FLAG_NOT_FOUND or TYPE_MISMATCH, is cached for one
 *   TTL like any other. A known flag the source does not define is logged
 *   once, until it is defined again.
 * - A failure (network error, timeout, 5xx, rejected token, rate limiting)
 *   serves the last answer as STALE, or lets OpenFeature fall back to the
 *   caller's default when there is none, then backs off for one TTL before
 *   asking again. The outage and the recovery are each logged once, not per
 *   evaluation.
 */
export class CachingProvider implements Provider {
  readonly runsOn = "server" as const
  readonly metadata: ProviderMetadata

  private readonly logger = new NestLogger(CachingProvider.name)
  private readonly entries = new Map<string, CacheEntry>()
  private readonly inFlight = new Map<
    string,
    Promise<ResolutionDetails<FlagValue>>
  >()
  private readonly undefinedFlags = new Set<string>()
  private readonly now: () => number
  /**
   * Entries (flag and context) whose last evaluation failed, with when: the
   * outage lasts while any of them failed recently.
   */
  private readonly failingEntries = new Map<string, number>()
  private outage = false
  /** An answer arrived since the last failure. */
  private answeredSinceFailure = false
  private closed = false

  constructor(
    private readonly inner: Provider,
    private readonly options: CachingProviderOptions,
  ) {
    this.metadata = { name: `${inner.metadata.name} (cached)` }
    this.now = options.now ?? Date.now
  }

  get hooks() {
    return this.inner.hooks
  }

  async onClose(): Promise<void> {
    // Before closing the inner provider, which aborts its requests: those
    // aborts are not an outage, and must not refill the cache.
    this.closed = true
    this.entries.clear()
    await this.inner.onClose?.()
  }

  resolveBooleanEvaluation(
    flagKey: string,
    defaultValue: boolean,
    context: EvaluationContext,
    logger: Logger,
  ): Promise<ResolutionDetails<boolean>> {
    return this.resolve("boolean", flagKey, defaultValue, context, () =>
      this.inner.resolveBooleanEvaluation(
        flagKey,
        defaultValue,
        context,
        logger,
      ),
    )
  }

  resolveStringEvaluation(
    flagKey: string,
    defaultValue: string,
    context: EvaluationContext,
    logger: Logger,
  ): Promise<ResolutionDetails<string>> {
    return this.resolve("string", flagKey, defaultValue, context, () =>
      this.inner.resolveStringEvaluation(
        flagKey,
        defaultValue,
        context,
        logger,
      ),
    )
  }

  resolveNumberEvaluation(
    flagKey: string,
    defaultValue: number,
    context: EvaluationContext,
    logger: Logger,
  ): Promise<ResolutionDetails<number>> {
    return this.resolve("number", flagKey, defaultValue, context, () =>
      this.inner.resolveNumberEvaluation(
        flagKey,
        defaultValue,
        context,
        logger,
      ),
    )
  }

  resolveObjectEvaluation<T extends JsonValue>(
    flagKey: string,
    defaultValue: T,
    context: EvaluationContext,
    logger: Logger,
  ): Promise<ResolutionDetails<T>> {
    return this.resolve("object", flagKey, defaultValue, context, () =>
      this.inner.resolveObjectEvaluation(
        flagKey,
        defaultValue,
        context,
        logger,
      ),
    )
  }

  private async resolve<T extends FlagValue>(
    type: FlagType,
    flagKey: string,
    defaultValue: T,
    context: EvaluationContext,
    evaluate: () => Promise<ResolutionDetails<T>>,
  ): Promise<ResolutionDetails<T>> {
    if (!this.options.knownFlagKeys.has(flagKey))
      return {
        value: defaultValue,
        reason: StandardResolutionReasons.DEFAULT,
        errorCode: ErrorCode.FLAG_NOT_FOUND,
        errorMessage: `${flagKey} is not a registered feature flag`,
      }

    const key = cacheKey(type, flagKey, defaultValue, context)

    const entry = this.entries.get(key)
    if (entry && this.now() < entry.freshUntil)
      return serve(entry) as ResolutionDetails<T>

    let pending = this.inFlight.get(key)
    if (!pending) {
      pending = this.refresh(flagKey, key, entry?.answer, evaluate).finally(
        () => this.inFlight.delete(key),
      )
      this.inFlight.set(key, pending)
    }
    return (await pending) as ResolutionDetails<T>
  }

  private async refresh(
    flagKey: string,
    key: string,
    previousAnswer: ResolutionDetails<FlagValue> | undefined,
    evaluate: () => Promise<ResolutionDetails<FlagValue>>,
  ): Promise<ResolutionDetails<FlagValue>> {
    let failure: Error
    try {
      const answer = await evaluate()
      if (
        answer.errorCode === undefined ||
        AUTHORITATIVE_ERROR_CODES.has(answer.errorCode)
      ) {
        if (this.closed) return answer
        this.recovered(key)
        this.noteDefinition(flagKey, answer)
        return serve(this.store(key, { answer }))
      }
      failure = new Error(answer.errorMessage || answer.errorCode || "error")
    } catch (error) {
      failure = error instanceof Error ? error : new Error(String(error))
    }
    if (this.closed) {
      if (previousAnswer)
        return { ...previousAnswer, reason: StandardResolutionReasons.STALE }
      throw failure
    }

    this.failed(key, failure)
    return serve(this.store(key, { answer: previousAnswer, failure }))
  }

  /**
   * Stores an entry fresh for one TTL from now: a slow failure still backs
   * off for a full TTL. Re-inserting moves the key to the end, so the Map's
   * first key is the least recently refreshed one. Past the bound, other
   * entries with no known answer go first, so failures never evict a value
   * that would be served while the source is down; the entry just stored is
   * never the one evicted, so its backoff holds.
   */
  private store(
    key: string,
    entry: DistributiveOmit<CacheEntry, "freshUntil">,
  ): CacheEntry {
    const stored: CacheEntry = {
      ...entry,
      freshUntil: this.now() + this.options.ttlMs,
    }
    this.entries.delete(key)
    this.entries.set(key, stored)
    while (this.entries.size > this.options.maxEntries) {
      let victim: string | undefined
      for (const [candidate, { answer }] of this.entries) {
        if (!answer && candidate !== key) {
          victim = candidate
          break
        }
      }
      if (victim === undefined) {
        const oldest = this.entries.keys().next()
        if (oldest.done) break
        victim = oldest.value
      }
      this.entries.delete(victim)
      // Failure markers only exist for cached entries, so they share the bound.
      this.failingEntries.delete(victim)
    }
    return stored
  }

  private noteDefinition(
    flagKey: string,
    answer: ResolutionDetails<FlagValue>,
  ) {
    if (answer.errorCode !== ErrorCode.FLAG_NOT_FOUND) {
      this.undefinedFlags.delete(flagKey)
      return
    }
    if (this.undefinedFlags.has(flagKey)) return
    this.undefinedFlags.add(flagKey)
    this.logger.warn(
      `${this.inner.metadata.name} does not define ${flagKey} (${
        answer.errorMessage ?? answer.errorCode
      }): serving its default`,
    )
  }

  /**
   * Logs the outage when a first entry starts failing, and the recovery once
   * no entry has failed recently, so one flag or context failing while
   * another answers does not log every TTL. A failing entry that stops being
   * evaluated is forgotten after a few TTLs, so it cannot hide the recovery,
   * or the next outage, of the entries still in use; the price is a
   * recovery line, then a new warning, when a rarely evaluated entry that
   * still fails comes back.
   */
  private failed(key: string, failure: Error) {
    this.forgetQuietFailures()
    // Only forgotten entries kept the outage open while something answered:
    // that outage is over, and this failure starts a new one.
    if (
      this.outage &&
      this.failingEntries.size === 0 &&
      this.answeredSinceFailure
    )
      this.endOutage()
    this.answeredSinceFailure = false
    this.failingEntries.set(key, this.now())
    if (this.outage) return
    this.outage = true
    this.logger.warn(
      `${this.inner.metadata.name} cannot evaluate flags (${describeFailure(
        failure,
      )}): serving last known values, or defaults, until it recovers`,
    )
  }

  private recovered(key: string) {
    this.answeredSinceFailure = true
    this.failingEntries.delete(key)
    this.forgetQuietFailures()
    if (this.outage && this.failingEntries.size === 0) this.endOutage()
  }

  private endOutage() {
    this.outage = false
    this.logger.log(`${this.inner.metadata.name} evaluates flags again`)
  }

  private forgetQuietFailures() {
    const since = this.now() - FAILURE_MEMORY_TTLS * this.options.ttlMs
    for (const [key, failedAt] of this.failingEntries)
      if (failedAt < since) this.failingEntries.delete(key)
  }
}

/**
 * The answer an entry stands for: the cached answer, the last answer marked
 * STALE while failing, or the failure itself (OpenFeature then returns the
 * caller's default with an error code).
 */
const serve = (entry: CacheEntry): ResolutionDetails<FlagValue> => {
  if (!entry.failure) return entry.answer
  if (entry.answer)
    return { ...entry.answer, reason: StandardResolutionReasons.STALE }
  throw entry.failure
}

/**
 * The failure with its causes and HTTP status, e.g. "The OFREP request
 * failed., fetch failed, connect ECONNREFUSED ..." or "OFREP request failed:
 * unauthorized, HTTP 401". A 404 here usually means FLIPT_ENVIRONMENT names
 * an environment Flipt does not have.
 */
const describeFailure = (failure: Error): string => {
  const parts: string[] = []
  let current: unknown = failure
  for (let depth = 0; current instanceof Error && depth < 3; depth++) {
    parts.push(current.message)
    current = (current as { cause?: unknown }).cause
  }
  const status = (failure as { response?: { status?: unknown } }).response
    ?.status
  if (typeof status === "number") parts.push(`HTTP ${status}`)
  return parts.join(", ")
}

const cacheKey = (
  type: FlagType,
  flagKey: string,
  defaultValue: FlagValue,
  context: EvaluationContext,
) => stableStringify([type, flagKey, defaultValue, context])

/** JSON with object keys sorted, so equal contexts always share a key. */
const stableStringify = (value: unknown): string =>
  JSON.stringify(value, (_key, nested: unknown) => {
    if (nested === null || typeof nested !== "object" || Array.isArray(nested))
      return nested
    const record = nested as Record<string, unknown>
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, record[key]]),
    )
  })
