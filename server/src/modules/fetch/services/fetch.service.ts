import { BadRequestException, Injectable } from "@nestjs/common"
import {
  classifyCalendarSource,
  UNSUPPORTED_CALENDAR_URL,
} from "modules/fetch/calendar-source-classifier"
import { InjectStrategies } from "modules/fetch/decorators/inject-strategies"
import { CalendarNotModifiedError } from "modules/fetch/fetchers/ical-fetcher"
import { CalendarSource } from "modules/fetch/models/calendar-source"
import {
  CalendarEventCustomFields,
  EventTag,
  FetcherCalendarEvent,
} from "modules/fetch/models/event.model"
import {
  FetchContext,
  HttpValidators,
} from "modules/fetch/models/fetch-context"
import genericStrategy from "modules/fetch/strategies/generic-strategy"
import { SchoolStrategy } from "modules/fetch/strategies/school-strategy"
import { recordLinkRefusal } from "modules/shared/http/link-refusal"

const DEFAULT_COALESCE_TTL_MS = 30_000
const DEFAULT_COALESCE_MAX_ENTRIES = 128
const DEFAULT_COALESCE_MAX_BYTES = 16 * 1024 * 1024
const DEFAULT_VALIDATOR_MAX_ENTRIES = 4_096
const DEFAULT_VALIDATOR_TTL_MS = 6 * 60 * 60 * 1000
const MAX_NESTED_DEPTH = 8

type CachedPayload = {
  events: FetcherCalendarEvent[]
  validators?: HttpValidators
  degraded: boolean
}

type CachedEntry = CachedPayload & {
  expiresAt: number
  bytes: number
}

type CachedValidatorEntry = {
  validators: HttpValidators
  contentVersion: string
  expiresAt: number
}

type InFlightEntry<T> = {
  controller: AbortController
  waiters: number
  promise: Promise<T>
}

type ConditionalInFlightPayload =
  | { notModified: true; validators?: HttpValidators }
  | {
      notModified: false
      events: FetcherCalendarEvent[]
      validators?: HttpValidators
      degraded: boolean
    }

export type ConditionalFetchResult =
  | {
      notModified: true
      commitValidators: (
        contentVersion?: string | null,
        verifiedPreviousVersion?: string | null,
      ) => void
    }
  | {
      notModified: false
      events: FetcherCalendarEvent[]
      commitValidators: (
        contentVersion?: string | null,
        verifiedPreviousVersion?: string | null,
      ) => void
    }

const noop = () => {}

/**
 * Forces V8 to allocate a fresh flat string decoupled from any parent
 * `SlicedString` (e.g. a multi-MB raw ICS response buffer).
 */
const detachString = (value: string): string =>
  value.length === 0 ? "" : Buffer.from(value).toString()

const detachValidators = (
  validators: HttpValidators | undefined,
): HttpValidators | undefined => {
  if (!validators) return undefined
  const etag =
    validators.etag !== undefined ? detachString(validators.etag) : undefined
  const lastModified =
    validators.lastModified !== undefined
      ? detachString(validators.lastModified)
      : undefined
  if (!etag && !lastModified) return undefined
  return {
    ...(etag ? { etag } : {}),
    ...(lastModified ? { lastModified } : {}),
  }
}

const cloneValue = (value: unknown, detach: boolean, depth = 0): unknown => {
  if (typeof value === "string") return detach ? detachString(value) : value
  if (value === null || typeof value !== "object") return value
  if (value instanceof Date) return new Date(value.getTime())
  if (depth >= MAX_NESTED_DEPTH) return value
  if (Array.isArray(value)) {
    const len = value.length
    const out = new Array<unknown>(len)
    for (let i = 0; i < len; i++) {
      out[i] = cloneValue(value[i], detach, depth + 1)
    }
    return out
  }
  const src = value as Record<string, unknown>
  const keys = Object.keys(src)
  const out: Record<string, unknown> = {}
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]
    out[detach ? detachString(key) : key] = cloneValue(
      src[key],
      detach,
      depth + 1,
    )
  }
  return out
}

const cloneEvent = (
  ev: FetcherCalendarEvent,
  detach: boolean,
): FetcherCalendarEvent => {
  const str = detach ? detachString : (s: string) => s
  const teachersLen = ev.teachers.length
  const teachers = new Array<string>(teachersLen)
  for (let i = 0; i < teachersLen; i++) teachers[i] = str(ev.teachers[i])

  const tagsLen = ev.tags.length
  const tags = new Array<EventTag>(tagsLen)
  for (let i = 0; i < tagsLen; i++) {
    const tag = ev.tags[i]
    tags[i] = {
      name: str(tag.name),
      color: str(tag.color),
      icon: str(tag.icon),
    }
  }

  const cloned: FetcherCalendarEvent = {
    uid: str(ev.uid),
    title: str(ev.title),
    start: ev.start instanceof Date ? new Date(ev.start.getTime()) : ev.start,
    end: ev.end instanceof Date ? new Date(ev.end.getTime()) : ev.end,
    location: str(ev.location),
    allDay: ev.allDay,
    description: str(ev.description),
    teachers,
    tags,
    type: ev.type,
    fields: cloneValue(ev.fields, detach) as CalendarEventCustomFields,
  }
  if (ev.source) {
    cloned.source = {
      title: str(ev.source.title),
      location: ev.source.location === null ? null : str(ev.source.location),
    }
  }
  return cloned
}

const cloneEvents = (
  events: FetcherCalendarEvent[],
  detach = false,
): FetcherCalendarEvent[] => {
  const len = events.length
  const out = new Array<FetcherCalendarEvent>(len)
  for (let i = 0; i < len; i++) {
    out[i] = cloneEvent(events[i], detach)
  }
  return out
}

const estimateValueBytes = (value: unknown, depth = 0): number => {
  if (value == null) return 8
  const kind = typeof value
  if (kind === "string") return 24 + 2 * (value as string).length
  if (kind === "number" || kind === "boolean") return 8
  if (kind !== "object") return 16
  if (value instanceof Date) return 48
  if (depth >= MAX_NESTED_DEPTH) return 32
  if (Array.isArray(value)) {
    let bytes = 32
    for (let i = 0; i < value.length; i++) {
      bytes += estimateValueBytes(value[i], depth + 1)
    }
    return bytes
  }
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj)
  let bytes = 48
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]
    bytes += 24 + 2 * key.length + estimateValueBytes(obj[key], depth + 1)
  }
  return bytes
}

const estimateEventsBytes = (events: FetcherCalendarEvent[]): number => {
  let bytes = 64
  for (let i = 0; i < events.length; i++) {
    const ev = events[i]
    bytes +=
      256 +
      2 *
        (ev.uid.length +
          ev.title.length +
          ev.location.length +
          ev.description.length +
          ev.type.length)
    for (let t = 0; t < ev.teachers.length; t++)
      bytes += 16 + 2 * ev.teachers[t].length
    for (let g = 0; g < ev.tags.length; g++) {
      const tag = ev.tags[g]
      bytes += 48 + 2 * (tag.name.length + tag.color.length + tag.icon.length)
    }
    if (ev.fields) {
      bytes += estimateValueBytes(ev.fields)
    }
    if (ev.source) {
      bytes +=
        48 + 2 * (ev.source.title.length + (ev.source.location?.length ?? 0))
    }
  }
  return bytes
}

const estimateCacheEntryBytes = (
  key: string,
  payload: CachedPayload,
): number => {
  let bytes = 64 + 2 * key.length + estimateEventsBytes(payload.events)
  if (payload.validators) {
    bytes +=
      48 +
      2 *
        ((payload.validators.etag?.length ?? 0) +
          (payload.validators.lastModified?.length ?? 0))
  }
  return bytes
}

const mergeValidators = (
  saved: HttpValidators | undefined,
  incoming: HttpValidators | undefined,
): HttpValidators | undefined => {
  const etag = incoming?.etag ?? saved?.etag
  const lastModified = incoming?.lastModified ?? saved?.lastModified
  if (!etag && !lastModified) return undefined
  return {
    ...(etag ? { etag } : {}),
    ...(lastModified ? { lastModified } : {}),
  }
}

const validatorsMatch = (
  saved: HttpValidators,
  fresh?: HttpValidators,
): boolean => {
  if (!fresh) return false
  if (saved.etag !== undefined) return fresh.etag === saved.etag
  if (saved.lastModified !== undefined) {
    return fresh.etag === undefined && fresh.lastModified === saved.lastModified
  }
  return false
}

const waitForInFlight = <T>(
  inFlightMap: Map<string, InFlightEntry<T>>,
  key: string,
  entry: InFlightEntry<T>,
  signal?: AbortSignal,
): Promise<T> => {
  if (signal?.aborted) {
    return Promise.reject(signal.reason as Error)
  }
  entry.waiters++
  return new Promise<T>((resolve, reject) => {
    let settled = false
    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort)
    }
    const onAbort = () => {
      if (settled) return
      settled = true
      cleanup()
      entry.waiters--
      if (entry.waiters === 0) {
        if (inFlightMap.get(key) === entry) {
          inFlightMap.delete(key)
        }
        entry.controller.abort(signal?.reason)
      }
      reject(signal?.reason as Error)
    }
    signal?.addEventListener("abort", onAbort, { once: true })
    entry.promise.then(
      (value) => {
        if (settled) return
        settled = true
        cleanup()
        entry.waiters--
        resolve(value)
      },
      (error: Error) => {
        if (settled) return
        settled = true
        cleanup()
        entry.waiters--
        reject(error)
      },
    )
  })
}

@Injectable()
export class FetchService {
  private readonly strategies: SchoolStrategy[]
  private readonly inFlight = new Map<string, InFlightEntry<CachedPayload>>()
  private readonly inFlightConditional = new Map<
    string,
    InFlightEntry<ConditionalInFlightPayload>
  >()
  private readonly responseCache = new Map<string, CachedEntry>()
  private responseCacheBytes = 0
  private readonly validatorCache = new Map<string, CachedValidatorEntry>()

  private coalescingEnabled = process.env.NODE_ENV !== "test"
  private coalescingTtlMs = DEFAULT_COALESCE_TTL_MS
  private coalescingMaxEntries = DEFAULT_COALESCE_MAX_ENTRIES
  private coalescingMaxBytes = DEFAULT_COALESCE_MAX_BYTES

  private conditionalEnabled = process.env.NODE_ENV !== "test"
  private validatorMaxEntries = DEFAULT_VALIDATOR_MAX_ENTRIES
  private validatorTtlMs = DEFAULT_VALIDATOR_TTL_MS

  constructor(@InjectStrategies() strategies: SchoolStrategy[]) {
    this.strategies = [genericStrategy, ...strategies]
  }

  configureCoalescing(options: {
    enabled?: boolean
    ttlMs?: number
    maxEntries?: number
    maxBytes?: number
  }): void {
    if (options.enabled !== undefined) this.coalescingEnabled = options.enabled
    if (options.ttlMs !== undefined) this.coalescingTtlMs = options.ttlMs
    if (options.maxEntries !== undefined)
      this.coalescingMaxEntries = options.maxEntries
    if (options.maxBytes !== undefined)
      this.coalescingMaxBytes = options.maxBytes
    this.evictResponseCache(Date.now())
  }

  configureConditionalRequests(options: {
    enabled?: boolean
    maxEntries?: number
    ttlMs?: number
  }): void {
    if (options.enabled !== undefined) this.conditionalEnabled = options.enabled
    if (options.maxEntries !== undefined)
      this.validatorMaxEntries = options.maxEntries
    if (options.ttlMs !== undefined) this.validatorTtlMs = options.ttlMs
    this.evictValidators(Date.now())
  }

  clearCaches(): void {
    this.responseCache.clear()
    this.responseCacheBytes = 0
    this.validatorCache.clear()
  }

  hasValidator(
    calendarId: string,
    calendarSource: CalendarSource,
    school: string | null,
  ): boolean {
    if (!this.conditionalEnabled || !calendarId) return false
    const validatorKey = this.tryValidatorKey(
      calendarId,
      calendarSource,
      school,
    )
    if (!validatorKey) return false
    return this.getValidator(validatorKey) !== undefined
  }

  invalidateValidators(
    calendarId: string,
    calendarSource: CalendarSource,
    school: string | null,
  ): void {
    if (!calendarId) return
    const validatorKey = this.tryValidatorKey(
      calendarId,
      calendarSource,
      school,
    )
    if (validatorKey) this.validatorCache.delete(validatorKey)
  }

  private tryValidatorKey(
    calendarId: string,
    calendarSource: CalendarSource,
    school: string | null,
  ): string | undefined {
    const classification = classifyCalendarSource(calendarSource.url)
    if (!classification.accepted) return undefined
    const { cacheKey } = this.resolveTarget(calendarSource, school)
    return `${calendarId}\0${cacheKey}`
  }

  private async transformWithMetaAsync(
    readingStrategy: SchoolStrategy,
    rawEvents: FetcherCalendarEvent[],
  ): Promise<{ events: FetcherCalendarEvent[]; degraded: boolean }> {
    if (typeof readingStrategy.transformEventsWithMetaAsync === "function") {
      return readingStrategy.transformEventsWithMetaAsync(rawEvents)
    }
    if (typeof readingStrategy.transformEventsWithMeta === "function") {
      return readingStrategy.transformEventsWithMeta(rawEvents)
    }
    if (typeof readingStrategy.transformEventsAsync === "function") {
      return {
        events: await readingStrategy.transformEventsAsync(rawEvents),
        degraded: false,
      }
    }
    return {
      events: readingStrategy.transformEvents(rawEvents),
      degraded: false,
    }
  }

  /**
   * The address says who wrote the calendar. The school chosen by the student
   * is only used when no school has this address, because it is often another
   * one.
   */
  private getStrategy(school: string | null, calendarSource: CalendarSource) {
    return (
      this.strategies.find((strategy) =>
        strategy.isMatchingUrl(calendarSource),
      ) ?? this.strategies.find((strategy) => strategy.isMatchingSchool(school))
    )
  }

  private transformUrl(
    url: string,
    school: string | null,
    schoolStrategy: SchoolStrategy | undefined,
  ) {
    // A calendar that matched no school strategy runs through every registered
    // school's renamers after the generic strategy. Registering a strategy for a
    // school therefore turns the other school renamers off for it — see
    // univlyon1-strategy.ts, where that was a real behaviour change.
    const strategiesUsedToTransformUrl = !schoolStrategy
      ? this.strategies
      : schoolStrategy === genericStrategy ||
          schoolStrategy.options.inheritGenericUrlRenamers === false
        ? [schoolStrategy]
        : [genericStrategy, schoolStrategy]

    return strategiesUsedToTransformUrl.reduce(
      (acc, strategy) => strategy.transformUrl(acc, school),
      url,
    )
  }

  private resolveTarget(
    calendarSource: CalendarSource,
    school: string | null,
    debugObject?: Record<string, any>,
  ) {
    const { url } = calendarSource

    const classification = classifyCalendarSource(url)
    if (!classification.accepted) {
      if (classification.reason === "unsupported-scheme")
        recordLinkRefusal("unsupported_scheme")
      if (classification.reason === "login-code")
        recordLinkRefusal("login_code")
      throw new BadRequestException(UNSUPPORTED_CALENDAR_URL)
    }

    const schoolStrategy = this.getStrategy(school, calendarSource)
    const transformedUrl = this.transformUrl(url, school, schoolStrategy)
    const strategy = schoolStrategy || genericStrategy

    if (debugObject) {
      debugObject.transformedUrl = transformedUrl
      debugObject.strategy = schoolStrategy?.options.school || null
    }

    // A student can choose a school and give the link of another server. The
    // rules of the school, its time zone included, would misread it.
    const isElsewhere =
      strategy.options.match !== undefined &&
      !strategy.isMatchingUrl(calendarSource)
    const readingStrategy = isElsewhere ? genericStrategy : strategy
    const cacheKey = `${readingStrategy.options.school ?? "generic"}\0${transformedUrl}`

    return { transformedUrl, readingStrategy, cacheKey }
  }

  /**
   * Minimum number of minutes between two upstream fetches of this calendar,
   * as declared by the strategy the calendar resolves to.
   */
  getMinSyncIntervalMinutes(
    calendarSource: CalendarSource,
    school: string | null,
  ) {
    const strategy = this.getStrategy(school, calendarSource) ?? genericStrategy
    return strategy.options.minSyncIntervalMinutes
  }

  async fetchEvents(
    calendarSource: CalendarSource,
    school: string | null,
    debugObject?: Record<string, any>,
    context: FetchContext = {},
  ): Promise<FetcherCalendarEvent[]> {
    const { transformedUrl, readingStrategy, cacheKey } = this.resolveTarget(
      calendarSource,
      school,
      debugObject,
    )

    if (!this.coalescingEnabled || debugObject || context.importEffort) {
      const rawEvents = await readingStrategy.fetchEvents(
        transformedUrl,
        context,
      )
      const { events } = await this.transformWithMetaAsync(
        readingStrategy,
        rawEvents,
      )
      return events
    }

    const payload = await this.fetchCoalesced(
      readingStrategy,
      transformedUrl,
      cacheKey,
      context,
      this.conditionalEnabled,
    )
    return cloneEvents(payload.events)
  }

  async fetchEventsConditional(
    calendarSource: CalendarSource,
    school: string | null,
    context: FetchContext = {},
    calendarId?: string,
    contentVersion?: string | null,
  ): Promise<ConditionalFetchResult> {
    const { transformedUrl, readingStrategy, cacheKey } = this.resolveTarget(
      calendarSource,
      school,
    )

    if (!this.conditionalEnabled || !calendarId || context.importEffort) {
      if (!this.coalescingEnabled || context.importEffort) {
        const rawEvents = await readingStrategy.fetchEvents(
          transformedUrl,
          context,
        )
        const { events } = await this.transformWithMetaAsync(
          readingStrategy,
          rawEvents,
        )
        return {
          notModified: false,
          events,
          commitValidators: noop,
        }
      }
      const payload = await this.fetchCoalesced(
        readingStrategy,
        transformedUrl,
        cacheKey,
        context,
        false,
      )
      return {
        notModified: false,
        events: cloneEvents(payload.events),
        commitValidators: noop,
      }
    }

    if (context.signal?.aborted) {
      throw context.signal.reason
    }

    const validatorKey = `${calendarId}\0${cacheKey}`
    let savedEntry = this.getValidator(validatorKey)
    if (
      savedEntry &&
      (!contentVersion || savedEntry.contentVersion !== contentVersion)
    ) {
      this.validatorCache.delete(validatorKey)
      savedEntry = undefined
    }

    if (this.coalescingEnabled) {
      const cached = this.getResponseCache(cacheKey)
      if (cached) {
        if (
          savedEntry &&
          validatorsMatch(savedEntry.validators, cached.validators)
        ) {
          const boundEntry = savedEntry
          return {
            notModified: true,
            commitValidators: (committedVersion, verifiedPreviousVersion) => {
              const verified = verifiedPreviousVersion ?? committedVersion
              if (
                committedVersion &&
                verified &&
                verified === boundEntry.contentVersion
              ) {
                this.setValidator(
                  validatorKey,
                  mergeValidators(boundEntry.validators, cached.validators),
                  committedVersion,
                  boundEntry.expiresAt,
                )
              } else {
                this.validatorCache.delete(validatorKey)
              }
            },
          }
        }
        return {
          notModified: false,
          events: cloneEvents(cached.events),
          commitValidators: (committedVersion) =>
            this.setValidator(
              validatorKey,
              cached.validators,
              committedVersion,
            ),
        }
      }
    }

    if (!savedEntry) {
      if (this.coalescingEnabled) {
        const payload = await this.fetchCoalesced(
          readingStrategy,
          transformedUrl,
          cacheKey,
          context,
          true,
        )
        return {
          notModified: false,
          events: cloneEvents(payload.events),
          commitValidators: payload.degraded
            ? () => this.validatorCache.delete(validatorKey)
            : (committedVersion) =>
                this.setValidator(
                  validatorKey,
                  payload.validators,
                  committedVersion,
                ),
        }
      }
      let capturedValidators: HttpValidators | undefined
      const rawEvents = await readingStrategy.fetchEvents(transformedUrl, {
        ...context,
        conditional: {
          onResponseValidators: (validators) => {
            capturedValidators = validators
          },
        },
      })
      const { events, degraded } = await this.transformWithMetaAsync(
        readingStrategy,
        rawEvents,
      )
      return {
        notModified: false,
        events,
        commitValidators: degraded
          ? () => this.validatorCache.delete(validatorKey)
          : (committedVersion) =>
              this.setValidator(
                validatorKey,
                capturedValidators,
                committedVersion,
              ),
      }
    }

    const boundEntry = savedEntry
    const conditionalPayload = await this.fetchConditionalUpstream(
      readingStrategy,
      transformedUrl,
      cacheKey,
      boundEntry.validators,
      context,
    )
    if (conditionalPayload.notModified) {
      return {
        notModified: true,
        commitValidators: (committedVersion, verifiedPreviousVersion) => {
          const verified = verifiedPreviousVersion ?? committedVersion
          if (
            committedVersion &&
            verified &&
            verified === boundEntry.contentVersion
          ) {
            this.setValidator(
              validatorKey,
              mergeValidators(
                boundEntry.validators,
                conditionalPayload.validators,
              ),
              committedVersion,
              boundEntry.expiresAt,
            )
          } else {
            this.validatorCache.delete(validatorKey)
          }
        },
      }
    }
    return {
      notModified: false,
      events: cloneEvents(conditionalPayload.events),
      commitValidators: conditionalPayload.degraded
        ? () => this.validatorCache.delete(validatorKey)
        : (committedVersion) =>
            this.setValidator(
              validatorKey,
              conditionalPayload.validators,
              committedVersion,
            ),
    }
  }

  private fetchCoalesced(
    readingStrategy: SchoolStrategy,
    transformedUrl: string,
    cacheKey: string,
    context: FetchContext,
    captureValidators: boolean,
  ): Promise<CachedPayload> {
    if (context.signal?.aborted) {
      return Promise.reject(context.signal.reason as Error)
    }

    const cached = this.getResponseCache(cacheKey)
    if (cached) {
      return Promise.resolve(cached)
    }

    const existing = this.inFlight.get(cacheKey)
    if (existing) {
      return waitForInFlight(this.inFlight, cacheKey, existing, context.signal)
    }

    const controller = new AbortController()
    let capturedValidators: HttpValidators | undefined
    const sharedContext: FetchContext = {
      ...context,
      signal: controller.signal,
      ...(captureValidators
        ? {
            conditional: {
              onResponseValidators: (validators) => {
                capturedValidators = validators
              },
            },
          }
        : {}),
    }

    const entry: InFlightEntry<CachedPayload> = {
      controller,
      waiters: 0,
      promise: undefined!,
    }
    entry.promise = (async () => {
      const rawEvents = await readingStrategy.fetchEvents(
        transformedUrl,
        sharedContext,
      )
      const { events, degraded } = await this.transformWithMetaAsync(
        readingStrategy,
        rawEvents,
      )
      const payload: CachedPayload = {
        events,
        validators: degraded ? undefined : capturedValidators,
        degraded,
      }
      if (!degraded) {
        this.putResponseCache(cacheKey, payload)
      }
      return payload
    })().finally(() => {
      if (this.inFlight.get(cacheKey) === entry) {
        this.inFlight.delete(cacheKey)
      }
    })
    entry.promise.catch(noop)

    this.inFlight.set(cacheKey, entry)
    return waitForInFlight(this.inFlight, cacheKey, entry, context.signal)
  }

  private async fetchConditionalUpstream(
    readingStrategy: SchoolStrategy,
    transformedUrl: string,
    cacheKey: string,
    savedValidators: HttpValidators,
    context: FetchContext,
  ): Promise<ConditionalInFlightPayload> {
    const run = async (
      signal?: AbortSignal,
    ): Promise<ConditionalInFlightPayload> => {
      let capturedValidators: HttpValidators | undefined
      const sharedContext: FetchContext = {
        ...context,
        signal,
        conditional: {
          validators: savedValidators,
          onResponseValidators: (validators) => {
            capturedValidators = validators
          },
        },
      }
      try {
        const rawEvents = await readingStrategy.fetchEvents(
          transformedUrl,
          sharedContext,
        )
        const { events, degraded } = await this.transformWithMetaAsync(
          readingStrategy,
          rawEvents,
        )
        const payload: CachedPayload = {
          events,
          validators: degraded ? undefined : capturedValidators,
          degraded,
        }
        if (this.coalescingEnabled && !degraded) {
          this.putResponseCache(cacheKey, payload)
        }
        return {
          notModified: false,
          events,
          validators: payload.validators,
          degraded,
        }
      } catch (error) {
        if (error instanceof CalendarNotModifiedError) {
          return {
            notModified: true,
            validators: mergeValidators(
              savedValidators,
              error.validators ?? capturedValidators,
            ),
          }
        }
        throw error
      }
    }

    if (!this.coalescingEnabled) {
      return run(context.signal)
    }

    const condKey = `${cacheKey}\0${savedValidators.etag ?? ""}\0${savedValidators.lastModified ?? ""}`
    const existing = this.inFlightConditional.get(condKey)
    if (existing) {
      return waitForInFlight(
        this.inFlightConditional,
        condKey,
        existing,
        context.signal,
      )
    }

    const controller = new AbortController()
    const entry: InFlightEntry<ConditionalInFlightPayload> = {
      controller,
      waiters: 0,
      promise: undefined!,
    }
    entry.promise = run(controller.signal).finally(() => {
      if (this.inFlightConditional.get(condKey) === entry) {
        this.inFlightConditional.delete(condKey)
      }
    })
    entry.promise.catch(noop)

    this.inFlightConditional.set(condKey, entry)
    return waitForInFlight(
      this.inFlightConditional,
      condKey,
      entry,
      context.signal,
    )
  }

  private getResponseCache(key: string): CachedPayload | undefined {
    const entry = this.responseCache.get(key)
    if (!entry) return undefined
    if (Date.now() >= entry.expiresAt) {
      this.responseCache.delete(key)
      this.responseCacheBytes -= entry.bytes
      return undefined
    }
    // Refresh LRU order.
    this.responseCache.delete(key)
    this.responseCache.set(key, entry)
    return entry
  }

  private putResponseCache(key: string, payload: CachedPayload): void {
    if (
      payload.degraded ||
      this.coalescingTtlMs <= 0 ||
      this.coalescingMaxEntries <= 0 ||
      this.coalescingMaxBytes <= 0
    ) {
      return
    }
    const bytes = estimateCacheEntryBytes(key, payload)
    if (bytes > this.coalescingMaxBytes) return

    const existing = this.responseCache.get(key)
    if (existing) {
      this.responseCache.delete(key)
      this.responseCacheBytes -= existing.bytes
    }

    const now = Date.now()
    const detachedKey = detachString(key)
    this.responseCache.set(detachedKey, {
      events: cloneEvents(payload.events, true),
      validators: detachValidators(payload.validators),
      degraded: false,
      expiresAt: now + this.coalescingTtlMs,
      bytes,
    })
    this.responseCacheBytes += bytes
    this.evictResponseCache(now)
  }

  private evictResponseCache(now: number): void {
    for (const [key, entry] of this.responseCache) {
      if (now >= entry.expiresAt) {
        this.responseCache.delete(key)
        this.responseCacheBytes -= entry.bytes
      }
    }
    while (
      this.responseCache.size > this.coalescingMaxEntries ||
      this.responseCacheBytes > this.coalescingMaxBytes
    ) {
      const oldest = this.responseCache.entries().next()
      if (oldest.done) break
      const [key, entry] = oldest.value
      this.responseCache.delete(key)
      this.responseCacheBytes -= entry.bytes
    }
  }

  private getValidator(
    key: string,
    now = Date.now(),
  ): CachedValidatorEntry | undefined {
    const entry = this.validatorCache.get(key)
    if (!entry) return undefined
    if (now >= entry.expiresAt) {
      this.validatorCache.delete(key)
      return undefined
    }
    this.validatorCache.delete(key)
    this.validatorCache.set(key, entry)
    return entry
  }

  private setValidator(
    key: string,
    validators: HttpValidators | undefined,
    contentVersion: string | null | undefined,
    expiresAt?: number,
  ): void {
    this.validatorCache.delete(key)
    if (
      !validators ||
      (!validators.etag && !validators.lastModified) ||
      !contentVersion ||
      this.validatorMaxEntries <= 0 ||
      this.validatorTtlMs <= 0
    ) {
      return
    }
    const now = Date.now()
    const effectiveExpiresAt = expiresAt ?? now + this.validatorTtlMs
    if (now >= effectiveExpiresAt) return
    const detachedValidators = detachValidators(validators)
    if (!detachedValidators) return
    this.validatorCache.set(detachString(key), {
      validators: detachedValidators,
      contentVersion: detachString(contentVersion),
      expiresAt: effectiveExpiresAt,
    })
    this.evictValidators(now)
  }

  private evictValidators(now = Date.now()): void {
    for (const [key, entry] of this.validatorCache) {
      if (now >= entry.expiresAt) {
        this.validatorCache.delete(key)
      }
    }
    while (this.validatorCache.size > this.validatorMaxEntries) {
      const oldest = this.validatorCache.keys().next()
      if (oldest.done) break
      this.validatorCache.delete(oldest.value)
    }
  }
}
