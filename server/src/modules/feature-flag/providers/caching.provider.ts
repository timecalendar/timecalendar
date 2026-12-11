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
  /** Bound on cached (type, flag, default, context) entries, oldest evicted. */
  maxEntries: number
  now?: () => number
}>

/**
 * Error codes that describe the flag source failing rather than the flag:
 * OFREP turns a Flipt 500 into GENERAL instead of throwing. Every other code
 * (FLAG_NOT_FOUND, TYPE_MISMATCH, PARSE_ERROR, ...) is Flipt's real answer.
 */
const TRANSIENT_ERROR_CODES: ReadonlySet<string> = new Set([
  ErrorCode.GENERAL,
  ErrorCode.PROVIDER_NOT_READY,
  ErrorCode.PROVIDER_FATAL,
])

/**
 * Wraps a remote provider (Flipt over OFREP) with a short-lived cache.
 *
 * - Entries are keyed by flag type, key, default value and evaluation
 *   context, so a value targeted at one context is never served to another.
 * - Concurrent evaluations of the same entry share one request.
 * - An answer, including FLAG_NOT_FOUND or TYPE_MISMATCH, is cached for one
 *   TTL like any other, so unknown keys cannot bypass the cache.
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
  private readonly now: () => number
  private failing = false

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
    const key = cacheKey(type, flagKey, defaultValue, context)

    const entry = this.entries.get(key)
    if (entry && this.now() < entry.freshUntil)
      return serve(entry) as ResolutionDetails<T>

    let pending = this.inFlight.get(key)
    if (!pending) {
      pending = this.refresh(key, entry?.answer, evaluate).finally(() =>
        this.inFlight.delete(key),
      )
      this.inFlight.set(key, pending)
    }
    return (await pending) as ResolutionDetails<T>
  }

  private async refresh(
    key: string,
    previousAnswer: ResolutionDetails<FlagValue> | undefined,
    evaluate: () => Promise<ResolutionDetails<FlagValue>>,
  ): Promise<ResolutionDetails<FlagValue>> {
    const freshUntil = this.now() + this.options.ttlMs
    let failure: Error
    try {
      const answer = await evaluate()
      if (!answer.errorCode || !TRANSIENT_ERROR_CODES.has(answer.errorCode)) {
        this.recovered()
        return serve(this.store(key, { answer, freshUntil }))
      }
      failure = new Error(answer.errorMessage ?? answer.errorCode)
    } catch (error) {
      failure = error instanceof Error ? error : new Error(String(error))
    }

    this.failed(failure)
    return serve(
      this.store(key, { answer: previousAnswer, failure, freshUntil }),
    )
  }

  private store(key: string, entry: CacheEntry): CacheEntry {
    // Re-inserting moves the key to the end: the Map's first key is always the
    // least recently refreshed one.
    this.entries.delete(key)
    this.entries.set(key, entry)
    while (this.entries.size > this.options.maxEntries) {
      const oldest = this.entries.keys().next()
      if (oldest.done) break
      this.entries.delete(oldest.value)
    }
    return entry
  }

  private failed(failure: Error) {
    if (this.failing) return
    this.failing = true
    this.logger.warn(
      `${this.inner.metadata.name} cannot evaluate flags (${failure.message}): serving last known values, or defaults, until it recovers`,
    )
  }

  private recovered() {
    if (!this.failing) return
    this.failing = false
    this.logger.log(`${this.inner.metadata.name} evaluates flags again`)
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
