import type { DateOf } from "../../../src/events"
import {
  keyOfDate,
  namesOf,
  type Part,
  partOfIn,
  type ShownDate,
} from "./calendar"
import type { Log } from "./calendarJudge"
import type { Screen } from "./calendarStep"
import type { Typed } from "./calendarTexts"
import { toText } from "./toText"

// Accepted by `design.md`, "Two devices that change one series before they sync": one types
// on a series, and the other, which has not seen it, takes away each date that would show
// it. It is accepted only when all of what is said there holds.

/** The record takes a date away: a mark, or an event of its own with another value. */
function isTaking(
  { records }: Screen,
  key: string,
  { field, text }: Typed,
): boolean {
  const { kind, fields } = records.get(key) ?? {}
  if (kind === "dateMark") return fields?.hidden === true
  return (
    kind === "personalEvent" &&
    !fields?.repeat &&
    partOfIn(fields ?? {}) !== null &&
    fields?.[field] !== text
  )
}

const keyOfName = (date: DateOf) => keyOfDate({ event: "", date })

/** The records that take this date away. */
const takersOf = (screen: Screen, name: DateOf, typed: Typed) =>
  [...screen.records].flatMap(([key, { kind, fields }]) => {
    const date =
      kind === "dateMark" ? (fields.date as DateOf) : partOfIn(fields)
    const isName = date !== null && keyOfName(date) === keyOfName(name)
    return isName && isTaking(screen, key, typed) ? [key] : []
  })

/** It makes a series of one date, and D03 does not offer it. */
function isFollowingOnLast({ did, open, before }: Log): boolean {
  if (did.do !== "edit" || did.edit.do !== "change" || !open?.date) return false
  if (did.answer !== "following" || did.edit.repeat !== undefined) return false
  const { day } = open.date
  return !before.calendar.dates.some(
    ({ date, series }) =>
      date !== null &&
      date.day > day &&
      series.some((one) => open.series.includes(one)),
  )
}

/** Neither had seen the other. */
export const areApart = (one: Log, other: Log): boolean =>
  one.id !== other.id && !one.seen.has(other.id) && !other.seen.has(one.id)

const partIn = ({ parts }: Screen, record: string) =>
  parts.find((part) => part.record === record)
const ruleIn = (screen: Screen, record: string) =>
  toText(partIn(screen, record)?.rule ?? null)

/** An event of one date, that no series gives. */
const isOnce = ({ isRepeated, series }: ShownDate) =>
  !isRepeated && series.length === 0

const datesWith = ({ calendar }: Screen, { field, text }: Typed) =>
  calendar.dates.filter(({ fields }) => fields[field] === text)

/**
 * Each date that this rule gives was removed, made an event of its own or covered by a later
 * part, by an edit that had not seen the text.
 */
function isTakenUnseen(
  part: Part,
  typed: Typed,
  logs: readonly Log[],
  now: Screen,
): boolean {
  const others = logs.filter((one) => areApart(one, typed.log))
  const isMadeBy = (
    { before, after }: Log,
    isThere: (one: Screen) => boolean,
  ) => isThere(after) && !isThere(before)
  const covers = now.parts.filter(
    ({ record, family, start }) =>
      family === part.family &&
      start > part.start &&
      others.some((one) =>
        isMadeBy(one, (screen) => partIn(screen, record)?.start === start),
      ),
  )
  return namesOf({ ...part, end: null }).every(
    (day) =>
      covers.some(({ start }) => start <= day) ||
      takersOf(now, { event: part.family, day }, typed).some((key) =>
        others.some((one) =>
          isMadeBy(one, (screen) => isTaking(screen, key, typed)),
        ),
      ),
  )
}

/**
 * A text was typed on an event that shows once, and another device had just given it a rule.
 * Or the same device did so later, and no other one had seen the text.
 * Each date of the rule was deleted, or is an event of its own with another value.
 */
export function isHiddenOnce(
  typed: Typed,
  logs: readonly Log[],
  now: Screen,
): boolean {
  const { field, text, log } = typed
  const [date, ...others] = datesWith(log.after, typed)
  if (field === "text" || !date || others.length > 0 || !isOnce(date))
    return false
  const rulers = logs.filter(
    (one) =>
      ruleIn(one.after, date.event) === ruleIn(now, date.event) &&
      ruleIn(one.before, date.event) !== ruleIn(now, date.event),
  )
  const holders = [...now.records.values()].filter(
    ({ fields }) => fields[field] === text,
  )
  const part = partIn(now, date.event)
  const isOnlyThere = holders.every(({ record }) => record === date.event)
  if (!part || holders.length === 0 || !isOnlyThere) return false
  const isRuledLater = rulers.some(
    (one) => one.device === log.device && one.seen.has(log.id),
  )
  if (
    !rulers.some((one) => areApart(one, log)) &&
    !(isRuledLater && isTakenUnseen(part, typed, logs, now))
  )
    return false

  // Whoever had the text copies it to the event that they make of a date.
  const lostIt = (key: string) =>
    logs.some(
      ({ did, seen, before, after }) =>
        seen.has(log.id) &&
        !before.records.has(key) &&
        after.records.has(key) &&
        !(
          did.do === "edit" &&
          did.edit.do === "change" &&
          did.edit.form.saved[field as "title"] !==
            did.edit.form.opened[field as "title"]
        ),
    )
  const names = namesOf(part)
  return (
    names.length > 0 &&
    names.every((day) => {
      const takers = takersOf(now, { event: part.family, day }, typed)
      const own = takers.filter((key) => key.startsWith("personalEvent/"))
      return takers.length > 0 && !own.some(lostIt)
    })
  )
}

/**
 * Nobody reads this text on a series, because each date that would show it was taken away,
 * or is no longer given by the series, and another device did one of these unseen.
 */
export function isHidden(
  typed: Typed,
  logs: readonly Log[],
  now: Screen,
): boolean {
  const { field, text, log } = typed
  if (field === "text" || isFollowingOnLast(log)) return false
  const holders = [...now.records.values()].flatMap(({ record, fields }) =>
    fields[field] === text ? [record] : [],
  )
  const parts = now.parts.filter(({ record }) => holders.includes(record))
  if (parts.length === 0 || parts.length < holders.length) return false

  const givenBy = (part: Part) =>
    namesOf(part).map((day): DateOf => ({ event: part.family, day }))
  const given = new Set(parts.flatMap(givenBy).map(keyOfName))
  const read = datesWith(log.after, typed)
  // `isHiddenOnce` says it. Else the series has it, and a changed date only a copy.
  if (read.length > 0 && read.every(isOnce)) return false
  /** A part that left its family since gives the date another name. */
  const nameOf = ({ event, date }: ShownDate): DateOf | null =>
    date && { event: partIn(now, event)?.family ?? date.event, day: date.day }
  const isReadIn = ({ calendar }: Screen, name: DateOf) =>
    calendar.dates.some((one) => {
      const date = nameOf(one)
      return (
        date !== null &&
        keyOfName(date) === keyOfName(name) &&
        one.fields[field] === text
      )
    })

  /** The edits that took this date away, among those that still count. */
  const takersIn = (name: DateOf) => {
    const keys = takersOf(now, name, typed)
    const valueIn = ({ records }: Screen, key: string) =>
      records.get(key)?.fields[field]
    // The event of this date was there, with another text already.
    const isTypedOver = ({ before, after }: Log, key: string) =>
      valueIn(after, key) === valueIn(now, key) &&
      valueIn(before, key) !== valueIn(now, key)
    return {
      // A date with an event of its own has a mark too, and can still show the text.
      wasTaken:
        !isReadIn(log.after, name) &&
        keys.some((key) => isTaking(log.after, key, typed)),
      by: logs.filter(
        (one) =>
          (isReadIn(one.before, name) && !isReadIn(one.after, name)) ||
          keys.some(
            (key) =>
              isTaking(one.after, key, typed) &&
              (!isTaking(one.before, key, typed) || isTypedOver(one, key)),
          ),
      ),
    }
  }
  /** The rule of now is of another edit. */
  const rulers = logs.filter(
    (one) =>
      one.id !== log.id &&
      parts.some(
        ({ record }) =>
          ruleIn(one.after, record) === ruleIn(now, record) &&
          ruleIn(one.before, record) !== ruleIn(now, record),
      ),
  )
  /**
   * A later part than this one starts there or before, and another edit made it, or moved
   * its start.
   */
  const makersOf = ({ event, day }: DateOf) => {
    const later = now.parts.filter(
      ({ record, family, start }) =>
        family === event &&
        start <= day &&
        !holders.includes(record) &&
        parts.some((one) => one.family === family && one.start < start),
    )
    return logs.filter(
      (one) =>
        one.id !== log.id &&
        later.some(
          ({ record, start }) =>
            partIn(one.before, record)?.start !== start &&
            partIn(one.after, record)?.start === start,
        ),
    )
  }
  const howBy = (edits: readonly Log[]): "apart" | "known" | null => {
    if (edits.some((one) => areApart(one, log))) return "apart"
    return edits.some(({ seen }) => seen.has(log.id)) ? "known" : null
  }
  /** Null when nothing says why nobody reads it there. */
  const howAway = (name: DateOf) => {
    const { wasTaken, by } = takersIn(name)
    if (wasTaken) return "known"
    const isGiven = given.has(keyOfName(name))
    return howBy(isGiven ? by : [...by, ...rulers, ...makersOf(name)])
  }
  const ways = [
    ...parts.flatMap(givenBy).map(howAway),
    ...read.map((one) => {
      const name = nameOf(one)
      return name && howAway(name)
    }),
  ]
  return !ways.includes(null) && ways.includes("apart")
}
