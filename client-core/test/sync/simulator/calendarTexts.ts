import type { Json } from "../../../src/sync/contract"
import {
  type Calendar,
  namesOf,
  ownerIn,
  type Part,
  readDate,
  type ShownDate,
  textOfTime,
} from "./calendar"
import type { Accepted, Met } from "./calendarEnd"
import { areApart, isHidden, isHiddenOnce } from "./calendarHidden"
import type { Holder, Log, Story } from "./calendarJudge"
import { type Screen, screenOf } from "./calendarStep"
import { datesOnScreen, holdersOnScreen, type Shown } from "./plannedEdits"
import { toText } from "./toText"

// What was typed, for `calendarJudge.ts`: at the end each text is on a date, or in an offer,
// or a student took its place. And all the devices show the same calendar, as the apps
// read it.

/** Every text of a script is another one, so a value says who typed it. */
export type Typed = { field: string; text: string; log: Log }

const NAMES = ["title", "location", "description"] as const

function readTyped(log: Log): Typed[] {
  const { did } = log
  if (did.do !== "edit") return []
  const { edit, task } = did
  if (task !== null) return [{ field: "text", text: task, log }]
  if (edit.do !== "change") return []
  const { opened, saved } = edit.form
  return NAMES.flatMap((field) => {
    const text = saved[field]
    return text && text !== opened[field] ? [{ field, text, log }] : []
  })
}

const holdersOf = ({ records }: Screen, { field, text }: Typed) =>
  [...records].flatMap(([key, { fields }]) =>
    fields[field] === text ? [key] : [],
  )

/** The student reads it on a date. A series without a date to show has it for nobody. */
const datesWith = ({ records, calendar }: Screen, { field, text }: Typed) =>
  calendar.dates.filter(({ fields, tasks }) =>
    field === "text"
      ? tasks.some((id) => records.get(`task/${id}`)?.fields.text === text)
      : fields[field] === text,
  )
const isRead = (screen: Screen, typed: Typed) =>
  datesWith(screen, typed).length > 0

const isSeriesIn = ({ records }: Screen, key: string) =>
  Boolean(records.get(key)?.fields.repeat)

/** The parts after it, or on the same day, have all the dates of its rule. */
const isPartCovered = ({ parts }: Screen, key: string) =>
  parts.some(
    (part) =>
      key === `personalEvent/${part.record}` &&
      part.end !== null &&
      namesOf(part).length === 0,
  )

class Texts {
  readonly logs: readonly Log[]
  readonly #screens: readonly Screen[]
  constructor(
    readonly story: Story,
    readonly devices: readonly Holder[],
    screens: readonly Screen[],
    readonly keyOf: (date: ShownDate) => string,
    readonly met: Met,
  ) {
    this.logs = story.logs
    this.#screens = screens
  }

  #accept(name: Accepted): true {
    this.met.set(name, (this.met.get(name) ?? 0) + 1)
    return true
  }

  #isOffered({ field, text }: Typed): boolean {
    const isIn = ({ fields }: { fields: { readonly [name: string]: Json } }) =>
      fields[field] === text
    return this.devices.some(({ offers }) =>
      offers.some((one) => isIn(one) || one.tasks.some(isIn)),
    )
  }

  /** A cut made this part with a copy of the text, and its undo takes the part away. */
  #isCopyUncut(typed: Typed, key: string): boolean {
    return this.logs.some(
      (cut) =>
        cut.did.do === "edit" &&
        cut.did.answer === "following" &&
        !cut.before.records.has(key) &&
        holdersOf(cut.before, typed).length > 0 &&
        holdersOf(cut.after, typed).includes(key) &&
        this.logs.some(
          ({ did, device, seen, before, after }) =>
            did.do === "undo" &&
            device === cut.device &&
            seen.has(cut.id) &&
            before.records.has(key) &&
            !after.records.has(key),
        ),
    )
  }

  /** Students who read this text took it away, or typed another one, on each date. */
  #isReplaced(typed: Typed): boolean {
    // It is nowhere, and one of them saw the last of it go.
    const isGone = (screen: Screen) => holdersOf(screen, typed).length === 0
    const isRemoved = this.logs.some(
      ({ before, after }) => isRead(before, typed) && isGone(after),
    )
    // Or each of them saw it go from another event.
    const isSeenGoing = (key: string) =>
      this.logs.some(
        ({ did, before, after }) =>
          did.do === "edit" &&
          datesWith(before, typed).some(
            ({ event }) => key === `personalEvent/${event}`,
          ) &&
          !holdersOf(after, typed).includes(key),
      )
    const holders = this.logs.flatMap(({ after }) => holdersOf(after, typed))
    const areTaken =
      holders.some(isSeenGoing) &&
      holders.every((key) => isSeenGoing(key) || this.#isCopyUncut(typed, key))
    if ((isRemoved || areTaken) && this.#screens.every(isGone)) return true
    const datesIn = (screen: Screen) =>
      new Set(datesWith(screen, typed).map(this.keyOf))
    const logs = this.logs.map(({ before, after }) => {
      const is = datesIn(after)
      return { is, gone: [...datesIn(before)].filter((date) => !is.has(date)) }
    })
    const gone = new Set(logs.flatMap((log) => log.gone))
    return (
      gone.size > 0 &&
      logs.every(({ is }) => [...is].every((date) => gone.has(date)))
    )
  }

  /** The series where the student typed it, not the changed dates. */
  #seriesWith(typed: Typed): string[] {
    const { before, after } = typed.log
    const old = holdersOf(before, typed)
    return holdersOf(after, typed).filter(
      (key) => !old.includes(key) && isSeriesIn(after, key),
    )
  }

  /** Typed on a series, or on the event that "Jamais" kept, which repeats again later. */
  #isOnDates(typed: Typed): boolean {
    const { id, before, after } = typed.log
    return (
      this.#seriesWith(typed).length > 0 ||
      holdersOf(after, typed).some(
        (key) =>
          isSeriesIn(before, key) &&
          this.logs.some(
            (one) =>
              one.seen.has(id) &&
              isSeriesIn(one.after, key) &&
              holdersOf(one.after, typed).includes(key),
          ),
      )
    )
  }

  /**
   * It was typed with a new rule, which alone gave this date. Another device changed the rule
   * unseen, and its own won: no screen that has both shows the date.
   */
  #isOfLostRule(typed: Typed, key: string): boolean {
    const { id, before, after } = typed.log
    const isOn = ({ calendar }: Screen) =>
      calendar.dates.some((date) => this.keyOf(date) === key)
    const date = datesWith(after, typed).find((one) => this.keyOf(one) === key)
    if (!date || isOn(before)) return false
    const ruleIn = ({ records }: Screen) =>
      toText(records.get(`personalEvent/${date.event}`)?.fields.repeat ?? null)
    if (this.#screens.some((one) => ruleIn(one) === ruleIn(after))) return false
    return this.logs.some((one) => {
      const isRuler =
        one.did.do === "edit" &&
        areApart(one, typed.log) &&
        ruleIn(one.before) !== ruleIn(one.after) &&
        !isOn(one.before) &&
        !isOn(one.after)
      const later = this.logs.filter(
        ({ seen }) => seen.has(id) && seen.has(one.id),
      )
      return (
        isRuler &&
        ![...later.map((log) => log.before), ...this.#screens].some(isOn)
      )
    })
  }

  /**
   * Students who read it took it away, or typed another text, on some of its dates. Another
   * device had changed or deleted each of the others, unseen, alone or with the next ones:
   * those stay as they were.
   */
  #isGoneOnEach(typed: Typed): boolean {
    const linesIn = ({ calendar }: Screen) =>
      new Map(
        calendar.dates.map((date) => [
          this.keyOf(date),
          toText([date.event, date.fields[typed.field] ?? null]),
        ]),
      )
    const others = this.logs.flatMap((one) => {
      const { did } = one
      if (did.do !== "edit" || !areApart(one, typed.log)) return []
      const [was, is] = [linesIn(one.before), linesIn(one.after)]
      // An edit of the whole series can end it earlier, or leave one date on its own.
      const isAlone = (key: string) =>
        did.answer !== "all" ||
        !is.has(key) ||
        one.after.calendar.dates.some(
          (date) => this.keyOf(date) === key && date.series.length === 0,
        )
      return [...was.keys()].filter(
        (key) => is.get(key) !== was.get(key) && isAlone(key),
      )
    })
    const read = this.logs.flatMap(({ before, after }) => {
      const is = datesWith(after, typed).map(this.keyOf)
      const was = datesWith(before, typed).map(this.keyOf)
      return [...is, ...was].map((key) => ({ key, isGone: !is.includes(key) }))
    })
    const gone = read.filter(({ isGone }) => isGone).map(({ key }) => key)
    return (
      typed.field !== "text" &&
      this.#isOnDates(typed) &&
      gone.length > 0 &&
      read.every(
        ({ key }) =>
          gone.includes(key) ||
          others.includes(key) ||
          this.#isOfLostRule(typed, key),
      )
    )
  }

  /**
   * It was typed on a series, and this changed date had it as a copy. Another device made
   * that date too: the account keeps the first copy.
   */
  #isInOtherCopy(typed: Typed, key: string): boolean {
    const makers = this.logs.filter(
      ({ before, after }) => !before.records.has(key) && after.records.has(key),
    )
    const isMadeTwice = makers.some(
      (one) =>
        areApart(one, typed.log) &&
        makers.some((other) => areApart(one, other)),
    )
    // Not on the changed date itself. An edit of the others can write a copy in it.
    const { open, after } = typed.log
    const isOnSeries =
      open !== null &&
      key !== `personalEvent/${open.event}` &&
      this.#seriesWith(typed).length > 0
    return isOnSeries && isMadeTwice && !isSeriesIn(after, key)
  }

  /** An edit took it away, and only such copies still had it. */
  #isCopyLost(typed: Typed): boolean {
    return this.logs.some((edit) => {
      const is = holdersOf(edit.after, typed)
      return (
        is.length > 0 &&
        is.every(
          (key) =>
            !isSeriesIn(edit.after, key) && this.#isInOtherCopy(typed, key),
        ) &&
        holdersOf(edit.before, typed).some((key) => !is.includes(key))
      )
    })
  }

  /** It was hidden already when a student took away, or typed over, the date that showed. */
  #isHiddenThenGone(typed: Typed): boolean {
    if (this.#screens.some((screen) => holdersOf(screen, typed).length > 0))
      return false
    return this.logs.some(({ id, did, open, before, after }) => {
      const isGone =
        holdersOf(before, typed).length > 0 &&
        holdersOf(after, typed).length === 0
      if (!isGone || did.do !== "edit") return false
      const isShown = ({ series, date }: ShownDate) =>
        open !== null &&
        (series.some((one) => open.series.includes(one)) ||
          (date !== null && date.event === open.date?.event))
      const { edit, answer } = did
      const isWhole =
        edit.do === "delete"
          ? answer !== "this" ||
            before.calendar.dates.filter(isShown).length === 1
          : edit.do === "change" &&
            (NAMES.some(
              (field) =>
                field === typed.field &&
                edit.form.saved[field] !== edit.form.opened[field],
            ) ||
              // "Jamais" on the first date that shows removes the series.
              (edit.repeat === null &&
                holdersOf(before, typed).every(
                  (key) => !after.records.has(key),
                )))
      return (
        isWhole &&
        isHidden(
          typed,
          // Also one that arrived in part: "seen" is all of it.
          this.logs.filter((one) => one.id < id),
          before,
        )
      )
    })
  }

  /** It had arrived there, under a value that waited: no student read it (D02, `seen`). */
  #isUnderWaiting(typed: Typed, { seen, waits }: Log, key: string): boolean {
    return seen.has(typed.log.id) && waits.has(`${key}.${typed.field}`)
  }

  /** Two students typed in one field of one event: the last one stays (D02 of the sync). */
  #isTypedOver(typed: Typed, other: Typed, key: string): boolean {
    const isIn = ({ records }: Screen) =>
      records.get(key)?.fields[typed.field] === other.text
    return (
      other.field === typed.field &&
      (areApart(other.log, typed.log) ||
        this.#isUnderWaiting(typed, other.log, key)) &&
      !isIn(other.log.before) &&
      isIn(other.log.after)
    )
  }

  /**
   * An undo is a change like another one, with its own time (D02 of the sync): the text of
   * before is back over the one that this device had not seen.
   */
  #isUndoneOver(typed: Typed, key: string): boolean {
    const valueIn = ({ records }: Screen) =>
      toText(records.get(key)?.fields[typed.field] ?? null)
    return this.logs.some((undo) => {
      const back = valueIn(undo.after)
      return (
        undo.did.do === "undo" &&
        areApart(undo, typed.log) &&
        undo.after.records.has(key) &&
        valueIn(undo.before) !== back &&
        this.#screens.every((one) =>
          one.records.has(key)
            ? valueIn(one) === back
            : // A third device deleted the event, with the later one of the two.
              undo.id > typed.log.id,
        )
      )
    })
  }

  /** Each date of this series was an event of its own on every device. */
  #isOnNoDate(key: string): boolean {
    const screens = [...this.logs.map(({ after }) => after), ...this.#screens]
    return screens.every(
      (screen) =>
        !screen.calendar.dates.some(
          ({ event }) => key === `personalEvent/${event}`,
        ),
    )
  }

  /** One of these took its place, and a student who had it took it from the others. */
  #isBeatenBy(typed: Typed, kept: ReadonlySet<Typed>): boolean {
    const keys = holdersOf(typed.log.after, typed)
    const isBeaten = (key: string) =>
      this.#isUndoneOver(typed, key) ||
      [...kept].some((other) => this.#isTypedOver(typed, other, key))
    const isTaken = (key: string) =>
      this.logs.some(
        ({ before, after }) =>
          holdersOf(before, typed).includes(key) &&
          !holdersOf(after, typed).includes(key),
      )
    const others = keys.filter((key) => !isBeaten(key) && !isTaken(key))
    if (!keys.some(isBeaten)) return false
    return (
      others.length === 0 ||
      (others.every((key) => this.#isOnNoDate(key)) &&
        this.#accept("hiddenMeanwhile")) ||
      (others.every((key) => this.#isInOtherCopy(typed, key)) &&
        this.#accept("copyLost"))
    )
  }

  /** A student who read it typed another one there. */
  #isTypedAgain(typed: Typed, { field, text, log }: Typed): boolean {
    const { seen, before, after } = log
    return (
      field === typed.field &&
      seen.has(typed.log.id) &&
      holdersOf(before, typed).length > 0 &&
      holdersOf(before, typed).every(
        (key) => after.records.get(key)?.fields[field] === text,
      )
    )
  }

  /** With those whose place one of these took: it can be replaced too. */
  #withTypedOver(kept: Set<Typed>, all: readonly Typed[]): Set<Typed> {
    for (;;) {
      const more = all.filter(
        (typed) => !kept.has(typed) && this.#isBeatenBy(typed, kept),
      )
      if (more.length === 0) return kept
      for (const typed of more) kept.add(typed)
    }
  }

  #isKept(typed: Typed): boolean {
    return (
      this.#screens.some((screen) => isRead(screen, typed)) ||
      this.#isOffered(typed) ||
      this.#isReplaced(typed)
    )
  }

  /** Nobody reads it, and `design.md` says so. */
  #isAccepted(typed: Typed): boolean {
    if (this.#isCovered(typed)) return this.#accept("coveredPart")
    if (this.#isHiddenOnce(typed)) return this.#accept("typedOnce")
    if (this.#isHidden(typed) || this.#isHiddenThenGone(typed))
      return this.#accept("hiddenMeanwhile")
    if (this.#isCopyLost(typed)) return this.#accept("copyLost")
    if (this.#isGoneOnEach(typed)) return this.#accept("hiddenMeanwhile")
    if (typed.field === "text") {
      const taskIn = (screen: Screen) =>
        holdersOf(screen, typed)[0]?.replace("task/", "") ?? ""
      const isHiddenIn = (one: Screen) => this.#isTaskHidden(one, taskIn(one))
      if (this.#screens.every(isHiddenIn)) return this.#accept("taskHidden")
    }
    return this.#isContested(typed) && this.#accept("serverRestored")
  }

  /** A restore can have given its place to the value of another device. */
  #isContested({ field, text, log }: Typed): boolean {
    const old = holdersOf(log.before, { field, text, log })
    const written = holdersOf(log.after, { field, text, log }).filter(
      (key) => !old.includes(key),
    )
    const contested = this.story.contested.get(log.id) ?? []
    return (
      written.length > 0 &&
      written.every((key) =>
        contested.some((one) => one.key === key && one.name === field),
      )
    )
  }

  /** All the dates of these parts belong to another part, and show once that one is gone. */
  #isCovered(typed: Typed): boolean {
    const [now] = this.#screens
    const holders = now ? holdersOf(now, typed) : []
    return (
      holders.length > 0 &&
      holders.every((key) => now && isPartCovered(now, key))
    )
  }

  /** The devices show another calendar only when the account was full. */
  #isHidden(typed: Typed): boolean {
    const there = this.#screens.filter(
      (screen) => holdersOf(screen, typed).length > 0,
    )
    return (
      there.length > 0 &&
      there.every((screen) => isHidden(typed, this.logs, screen))
    )
  }

  /** On the devices that have it. Or it was so just before an edit removed the last of it. */
  #isHiddenOnce(typed: Typed): boolean {
    const isThere = (screen: Screen) => holdersOf(screen, typed).length > 0
    const there = this.#screens.filter(isThere)
    if (there.length > 0)
      return there.every((one) => isHiddenOnce(typed, this.logs, one))
    const removal = this.logs.findLast(
      ({ before, after }) => isThere(before) && !isThere(after),
    )
    if (!removal) return false
    const earlier = this.logs.filter(({ id }) => id < removal.id)
    return isHiddenOnce(typed, earlier, removal.before)
  }

  check(): { faults: string[]; accepted: ReadonlySet<number> } {
    const all = this.logs.flatMap(readTyped)
    const read = new Set(all.filter((typed) => this.#isKept(typed)))
    const accepted = new Set(
      all.filter((typed) => !read.has(typed) && this.#isAccepted(typed)),
    )
    const kept = this.#withTypedOver(new Set([...read, ...accepted]), all)
    const missing = all.filter((typed) => !kept.has(typed))
    // Accepted, or another text took its place there.
    const gone = new Set(
      all.filter(
        (typed) =>
          kept.has(typed) && (!read.has(typed) || this.#isHidden(typed)),
      ),
    )
    for (const other of gone)
      for (const typed of read)
        if (this.#isTypedAgain(typed, other)) gone.add(typed)
    const ids = [...gone].map(({ log }) => log.id)
    return {
      faults: missing.map((typed) => {
        const { field, text, log } = typed
        const isThere = this.#screens.some(
          (one) => holdersOf(one, typed).length > 0,
        )
        const end = isThere ? "shows nowhere" : "is lost"
        return `"${text}", typed by ${log.id} in ${field}, ${end}`
      }),
      accepted: new Set(
        ids.filter((id) => !missing.some(({ log }) => log.id === id)),
      ),
    }
  }

  /** The tasks that are there and show on no date. */
  checkTasks(): string[] {
    return this.#screens.flatMap((screen) =>
      screen.calendar.unseen
        .filter((id) => !this.#isTaskAccepted(screen, id))
        .map((id) => {
          const owner = ownerIn(screen.records.get(`task/${id}`)?.fields ?? {})
          return `task/${id} shows nowhere, on ${owner}`
        }),
    )
  }
  #isTaskAccepted(screen: Screen, id: string): boolean {
    // Its event was refused, and the task was not: the device where it was made shows it.
    const isShownOn = (one: Screen) =>
      one.records.has(`task/${id}`) && !one.calendar.unseen.includes(id)
    // Or it waits there on an event that was deleted.
    const isOnAll = this.#screens.every((one) => one.records.has(`task/${id}`))
    if (this.story.wasFull && (!isOnAll || this.#screens.some(isShownOn)))
      return this.#accept("accountFull")
    const owner = ownerIn(screen.records.get(`task/${id}`)?.fields ?? {})
    if (isPartCovered(screen, `personalEvent/${owner}`))
      return this.#accept("coveredPart")
    return this.#isTaskHidden(screen, id) && this.#accept("taskHidden")
  }

  /** The device that typed it on an event of one date cut the series after that date since. */
  #isCutByTypist(typing: Log, part: Part): boolean {
    const isMadeIn = ({ parts }: Screen) =>
      parts.some(
        ({ family, start }) => family === part.family && start === part.end,
      )
    const event = typing.after.records.get(`personalEvent/${part.record}`)
    return (
      event !== undefined &&
      !event.fields.repeat &&
      this.logs.some(
        ({ did, device, seen, before, after }) =>
          did.do === "edit" &&
          did.answer === "following" &&
          device === typing.device &&
          seen.has(typing.id) &&
          !isMadeIn(before) &&
          isMadeIn(after),
      )
    )
  }

  /**
   * One device typed it on the date that "Jamais" kept, another deleted that date, and a
   * third one, which had seen neither, gave the event its rule again. Two devices are enough
   * when the first one cut the series after that date.
   */
  #isTaskHidden(screen: Screen, id: string): boolean {
    const { fields = {} } = screen.records.get(`task/${id}`) ?? {}
    const typing = this.logs.find(
      ({ did }) => did.do === "edit" && did.task === fields.text,
    )
    const part = screen.parts.find(({ record }) => record === ownerIn(fields))
    if (!typing || !part) return false
    const marksIn = ({ records }: Screen) =>
      new Set(
        [...records.values()].flatMap(({ kind, fields: mark }) =>
          kind === "dateMark" && mark.hidden ? [toText(mark.date)] : [],
        ),
      )
    const names = namesOf(part).map((day) =>
      toText({ event: part.family, day }),
    )
    const apart = this.logs.filter((one) => areApart(one, typing))
    const markers = apart.filter(({ before, after }) =>
      names.some((one) => !marksIn(before).has(one) && marksIn(after).has(one)),
    )
    const ruleIn = ({ records }: Screen) =>
      toText(records.get(`personalEvent/${part.record}`)?.fields.repeat ?? null)
    const rulers = apart.filter(
      ({ before, after }) =>
        ruleIn(after) === ruleIn(screen) && ruleIn(before) !== ruleIn(screen),
    )
    const isCut = this.#isCutByTypist(typing, part)
    return (
      names.length > 0 &&
      names.every((one) => marksIn(screen).has(one)) &&
      markers.some(({ device }) =>
        rulers.some((one) => isCut || one.device !== device),
      )
    )
  }
}

const linesOf = ({ dates }: Calendar) =>
  dates.map((date) =>
    JSON.stringify([
      date.event,
      date.date?.day ?? null,
      readDate(date),
      date.tasks,
    ]),
  )

/** One of these can be there twice, and the other list has it once. */
function without(all: readonly string[], others: readonly string[]): string[] {
  const left = [...others]
  return all.filter((one) => {
    const index = left.indexOf(one)
    if (index >= 0) left.splice(index, 1)
    return index < 0
  })
}

/** The apps read the same dates, and the same tasks on them. */
function checkReading({ id, records }: Holder, { calendar }: Screen): string[] {
  const all = [...records.values()]
  const first = holdersOnScreen(all)
  const read = calendar.dates.map(({ event, date, series, tasks, ...time }) => {
    // An event of its own keeps its name, and it counts while a series gives it.
    const day = series.length > 0 ? date?.day : null
    return `${event} ${day} ${textOfTime(time)} ${tasks.join()}`
  })
  const nameOf = ({ event, day, startsAt, endsAt }: Shown) => {
    const time = { startsAt: startsAt.getTime(), endsAt: endsAt.getTime() }
    return `${event.id} ${day} ${textOfTime(time)}`
  }
  const tasksOn = new Map<string, string[]>()
  for (const { kind, record, fields } of all) {
    const holder = kind === "task" ? first.get(ownerIn(fields) ?? "") : null
    if (!holder) continue
    const name = nameOf(holder)
    tasksOn.set(name, [...(tasksOn.get(name) ?? []), record])
  }
  const shown = datesOnScreen(all).map((date) => {
    const name = nameOf(date)
    return `${name} ${(tasksOn.get(name) ?? []).toSorted().join()}`
  })
  const odd = [...without(shown, read), ...without(read, shown)]
  return odd.map((one) => `the app of device ${id} reads ${one} otherwise`)
}

export function checkTexts(
  story: Story,
  devices: readonly Holder[],
  keyOf: (date: ShownDate) => string,
  met: Met,
): { faults: readonly string[]; accepted: ReadonlySet<number> } {
  const screens = devices.map(({ records }) => screenOf(records))
  const [now] = screens
  if (!now) return { faults: [], accepted: new Set() }
  const calendars = screens.map(({ calendar }) => linesOf(calendar).join("\n"))
  const areSame = new Set(calendars).size === 1
  if (story.wasFull && !areSame) met.set("accountFull", 1)
  const texts = new Texts(story, devices, screens, keyOf, met)
  const { faults, accepted } = texts.check()
  const others = devices.flatMap((device, index) => {
    const screen = screens[index] ?? now
    const isSame = story.wasFull || calendars[index] === calendars[0]
    return [
      ...(isSame ? [] : [`device ${device.id} shows another calendar`]),
      ...checkReading(device, screen),
    ]
  })
  return { faults: [...faults, ...texts.checkTasks(), ...others], accepted }
}
