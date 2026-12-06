import { DEFAULT_MIN_SYNC_INTERVAL_MINUTES } from "modules/fetch/constants"
import { IcalFetcher } from "modules/fetch/fetchers/ical-fetcher"
import { CalendarSource } from "modules/fetch/models/calendar-source"
import { FetcherCalendarEvent } from "modules/fetch/models/event.model"
import { FetchContext } from "modules/fetch/models/fetch-context"
import { defaultPipes } from "modules/fetch/pipes/pipes"
import { SchoolStrategyOptions } from "modules/fetch/strategies/school-strategy-options.type"

const defaultOptions: SchoolStrategyOptions = {
  school: "generic",
  urlRenamers: [],
  inheritGenericUrlRenamers: true,
  fetcher: new IcalFetcher(),
  eventPipes: [],
  minSyncIntervalMinutes: DEFAULT_MIN_SYNC_INTERVAL_MINUTES,
}

export class SchoolStrategy {
  private _options: SchoolStrategyOptions
  private readonly compiledPipes: SchoolStrategyOptions["eventPipes"]

  public get options() {
    return this._options
  }

  constructor(options: Partial<SchoolStrategyOptions>) {
    this._options = {
      ...defaultOptions,
      ...options,
    }
    this.compiledPipes = [...defaultPipes, ...this._options.eventPipes]
  }

  isMatchingCalendarSource(
    school: string | null,
    calendarSource: CalendarSource,
  ) {
    if (this.options.school === school) {
      return true
    }

    if (this.options.match !== undefined) {
      return this.options.match.some((matcher) => {
        if (typeof matcher === "string") {
          return calendarSource.url.includes(matcher)
        }
        if (typeof matcher === "function") {
          return matcher({ source: calendarSource })
        }
        if (matcher instanceof RegExp) {
          return matcher.test(calendarSource.url)
        }

        throw new Error("Invalid matcher")
      })
    }

    return false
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
    return out
  }

  fetchEvents(url: string, context: FetchContext = {}) {
    return this.options.fetcher.fetch(url, context)
  }
}
