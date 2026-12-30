import { Logger } from "@nestjs/common"
import { DEFAULT_MIN_SYNC_INTERVAL_MINUTES } from "modules/fetch/constants"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import { CalendarSource } from "modules/fetch/models/calendar-source"
import { FetcherCalendarEvent } from "modules/fetch/models/event.model"
import { FetchContext } from "modules/fetch/models/fetch-context"
import { defaultPipes } from "modules/fetch/pipes/pipes"
import { runWithin } from "modules/fetch/readers/run-within"
import {
  applyReadTemplate,
  computeReadTemplate,
  ReadTemplate,
  SchoolReader,
  withoutPrivateLines,
} from "modules/fetch/readers/school-reader"
import { hostOf, matchesHost } from "modules/fetch/strategies/match-host"
import { SchoolStrategyOptions } from "modules/fetch/strategies/school-strategy-options.type"

const defaultOptions: SchoolStrategyOptions = {
  school: "generic",
  urlRenamers: [],
  inheritGenericUrlRenamers: true,
  fetcher: new IcalFetcher(),
  eventPipes: [],
  minSyncIntervalMinutes: DEFAULT_MIN_SYNC_INTERVAL_MINUTES,
}

/**
 * Anybody can give a link, and some texts would keep the rules of a school busy
 * for hours. The largest calendars of our students take less than half a second.
 */
const MAX_READING_TIME_MS = 3000

/**
 * Maximum cumulative synchronous work per event-loop turn shared across all
 * concurrent `transformEventsAsync` calls. Sharing the budget prevents N
 * concurrent syncs from executing N full slices back-to-back inside the same
 * `setImmediate` check phase and starving HTTP requests or timers.
 */
const EVENT_LOOP_SLICE_MS = 4
const ASYNC_YIELD_MIN_EVENTS = 64

// Capture native `setImmediate` and use monotonic `hrtime` so fake timers in
// tests (e.g. `jest.useFakeTimers()`) can never freeze or skew event-loop yields.
const nativeSetImmediate = globalThis.setImmediate
const monotonicNowMs = (): number => Number(process.hrtime.bigint()) / 1e6

let turnStartMs = 0
let turnResetScheduled = false

const ensureTurnStarted = (now: number): number => {
  if (turnStartMs === 0) {
    turnStartMs = now
    if (!turnResetScheduled) {
      turnResetScheduled = true
      nativeSetImmediate(() => {
        turnStartMs = 0
        turnResetScheduled = false
      })
    }
  }
  return turnStartMs + EVENT_LOOP_SLICE_MS
}

const yieldToEventLoop = (): Promise<void> =>
  new Promise((resolve) => nativeSetImmediate(resolve))

const HP_SUFFIX = "-Index-Education"
const HP_UID_KIND = /(?:^|#)(Cours|COURSANNULE|Ferie)-/
const TIMEEDIT_SUFFIX = "@timeedit.com"
const TIMEEDIT_SCHOOL = /^\d+-(-?\d+)-\d+@timeedit\.com$/

const uidDiscriminator = (uid: string): string => {
  if (uid.endsWith(HP_SUFFIX)) {
    const match = HP_UID_KIND.exec(uid)
    return match ? `hp:${match[1]}` : "hp:"
  }
  if (uid.endsWith(TIMEEDIT_SUFFIX)) {
    const match = TIMEEDIT_SCHOOL.exec(uid)
    return match ? `te:${match[1]}` : "te:"
  }
  return ""
}
const logger = new Logger("SchoolStrategy")

export class SchoolStrategy {
  private _options: SchoolStrategyOptions
  private readonly compiledPipes: SchoolStrategyOptions["eventPipes"]
  private readonly reader: SchoolReader | undefined

  public get options() {
    return this._options
  }

  constructor(options: Partial<SchoolStrategyOptions>) {
    this._options = {
      ...defaultOptions,
      ...options,
    }
    this.compiledPipes = [...defaultPipes, ...this._options.eventPipes]
    this.reader = this._options.reader
  }

  isMatchingSchool(school: string | null) {
    return this.options.school === school
  }

  isMatchingUrl(calendarSource: CalendarSource) {
    const host = hostOf(calendarSource.url)
    if (host === undefined) return false

    return (this.options.match ?? []).some((matcher) =>
      typeof matcher === "string"
        ? matchesHost(host, matcher)
        : matcher.test(host),
    )
  }

  transformUrl(url: string, school: string | null) {
    return this.options.urlRenamers.reduce((acc, renamer) => {
      // Extract renamer object
      const onlyThisSchool =
        "onlyThisSchool" in renamer && renamer.onlyThisSchool
      const renamerObj = "renamer" in renamer ? renamer.renamer : renamer

      return onlyThisSchool && school !== this.options.school
        ? acc
        : renamerObj.rename(acc, school)
    }, url)
  }

  transformEvents(events: FetcherCalendarEvent[]) {
    return this.transformEventsWithMeta(events).events
  }

  transformEventsWithMeta(events: FetcherCalendarEvent[]): {
    events: FetcherCalendarEvent[]
    degraded: boolean
  } {
    const pipes = this.compiledPipes
    const pipeLen = pipes.length
    const len = events.length
    const out = new Array<FetcherCalendarEvent>(len)
    for (let i = 0; i < len; i++) {
      let ev = events[i]
      for (let p = 0; p < pipeLen; p++) {
        ev = pipes[p](ev)
      }
      out[i] = ev
    }
    const { reader } = this
    if (!reader) return { events: out, degraded: false }

    const memoKey = reader.memoKey
    const templateMemo = new Map<string, ReadTemplate>()
    let count = 0
    let degraded = false
    const isDone = runWithin(MAX_READING_TIME_MS, () => {
      for (; count < len; count++) {
        const ev = out[count]
        const extra = memoKey ? memoKey(ev) : ""
        if (extra === null) {
          const computed = computeReadTemplate(reader, ev)
          if (!computed.cacheable) degraded = true
          out[count] = applyReadTemplate(ev, computed.template)
          continue
        }
        const teachersKey =
          ev.teachers.length === 0 ? "" : ev.teachers.join("\x1f")
        const key = `${ev.title}\0${ev.location}\0${ev.description}\0${ev.allDay ? 1 : 0}\0${ev.end.getTime() - ev.start.getTime()}\0${uidDiscriminator(ev.uid)}\0${ev.type}\0${teachersKey}\0${extra}`
        const cached = templateMemo.get(key)
        if (cached !== undefined) {
          out[count] = applyReadTemplate(ev, cached)
        } else {
          const computed = computeReadTemplate(reader, ev)
          if (computed.cacheable) templateMemo.set(key, computed.template)
          else degraded = true
          out[count] = applyReadTemplate(ev, computed.template)
        }
      }
    })
    if (!isDone) {
      degraded = true
      logger.warn(
        `Read ${count} of ${len} classes of ${this.options.school} in time, the others stay as written`,
      )
      for (; count < len; count++)
        out[count] = {
          ...out[count],
          description: withoutPrivateLines(out[count].description),
        }
    }
    return { events: out, degraded }
  }

  /**
   * Async variant of `transformEventsWithMeta` used on the server sync path.
   * Combines per-batch template memoization with time-bounded event-loop yields
   * so concurrent large-calendar syncs never stall HTTP requests, health checks,
   * or queue heartbeats, while keeping the same cumulative `MAX_READING_TIME_MS`
   * timeout protection and `degraded` reporting.
   */
  async transformEventsWithMetaAsync(events: FetcherCalendarEvent[]): Promise<{
    events: FetcherCalendarEvent[]
    degraded: boolean
  }> {
    const len = events.length
    if (len <= ASYNC_YIELD_MIN_EVENTS) {
      return this.transformEventsWithMeta(events)
    }

    const pipes = this.compiledPipes
    const pipeLen = pipes.length
    const out = new Array<FetcherCalendarEvent>(len)

    let sliceDeadline = ensureTurnStarted(monotonicNowMs())
    for (let i = 0; i < len; i++) {
      let ev = events[i]
      for (let p = 0; p < pipeLen; p++) {
        ev = pipes[p](ev)
      }
      out[i] = ev
      if ((i & 63) === 63 && i + 1 < len && monotonicNowMs() >= sliceDeadline) {
        await yieldToEventLoop()
        sliceDeadline = ensureTurnStarted(monotonicNowMs())
      }
    }

    const { reader } = this
    if (!reader) return { events: out, degraded: false }

    const memoKey = reader.memoKey
    const templateMemo = new Map<string, ReadTemplate>()
    let count = 0
    let degraded = false
    let elapsedMs = 0
    let isDone = true

    while (count < len) {
      const remaining = Math.ceil(MAX_READING_TIME_MS - elapsedMs)
      if (remaining <= 0) {
        isDone = false
        break
      }

      const now = monotonicNowMs()
      const readDeadline = ensureTurnStarted(now)
      if (now >= readDeadline) {
        await yieldToEventLoop()
        continue
      }

      const chunkStart = now
      isDone = runWithin(remaining, () => {
        while (count < len) {
          const ev = out[count]
          const extra = memoKey ? memoKey(ev) : ""
          if (extra === null) {
            const computed = computeReadTemplate(reader, ev)
            if (!computed.cacheable) degraded = true
            out[count] = applyReadTemplate(ev, computed.template)
          } else {
            const teachersKey =
              ev.teachers.length === 0 ? "" : ev.teachers.join("\x1f")
            const key = `${ev.title}\0${ev.location}\0${ev.description}\0${ev.allDay ? 1 : 0}\0${ev.end.getTime() - ev.start.getTime()}\0${uidDiscriminator(ev.uid)}\0${ev.type}\0${teachersKey}\0${extra}`
            const cached = templateMemo.get(key)
            if (cached !== undefined) {
              out[count] = applyReadTemplate(ev, cached)
            } else {
              const computed = computeReadTemplate(reader, ev)
              if (computed.cacheable) templateMemo.set(key, computed.template)
              else degraded = true
              out[count] = applyReadTemplate(ev, computed.template)
            }
          }
          count++
          if ((count & 15) === 0 && monotonicNowMs() >= readDeadline) {
            break
          }
        }
      })
      elapsedMs += monotonicNowMs() - chunkStart

      if (!isDone) break
      if (count < len) {
        await yieldToEventLoop()
      }
    }

    if (!isDone) {
      degraded = true
      logger.warn(
        `Read ${count} of ${len} classes of ${this.options.school} in time, the others stay as written`,
      )
      for (; count < len; count++)
        out[count] = {
          ...out[count],
          description: withoutPrivateLines(out[count].description),
        }
    }
    return { events: out, degraded }
  }

  /**
   * Async variant of `transformEvents` used on the server sync path.
   */
  async transformEventsAsync(
    events: FetcherCalendarEvent[],
  ): Promise<FetcherCalendarEvent[]> {
    const { events: transformed } =
      await this.transformEventsWithMetaAsync(events)
    return transformed
  }

  fetchEvents(url: string, context: FetchContext = {}) {
    return this.options.fetcher.fetch(url, context)
  }
}
