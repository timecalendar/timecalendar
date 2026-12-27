import { useState } from "react"

import {
  calendarSyncV1ControllerSyncCalendarsWithStatuses,
  useCalendarSyncV1ControllerSyncCalendarsWithStatuses,
} from "@/api/generated/calendars/calendars"
import { isScreenshotDemoActive } from "@/config/screenshot-mode"
import { refreshNewestPage } from "@/features/activity"
import {
  findAll as findAllUserCalendars,
  saveRefreshProblems,
  updateNames as updateUserCalendarNames,
} from "@/features/calendar-sources/data/user-calendars"
import { recordUnknownError } from "@/firebase"

import {
  isRefreshDue,
  recordRefreshFailure,
  recordRefreshSuccess,
  resetRefreshHistoryForTests,
} from "./freshness"
import { readRefreshAnswer } from "./refresh-answer"
import { commitSync } from "./repository"
import { tryDtoToRow } from "./types"

export type CalendarSyncOutcome =
  | {
      status: "events-ready"
      metadata: "current" | "stale"
      /** The ids of the calendars whose classes came. The others kept theirs. */
      received: ReadonlySet<string>
    }
  | { status: "no-calendars" }
  | { status: "failed"; reason: "remote-read" | "event-write" }

export interface CalendarSyncOptions {
  freshAfterCurrent?: boolean
}

export interface BackgroundSyncOptions extends CalendarSyncOptions {
  /**
   * For a refresh that the student does not see: the time, in milliseconds since 1970,
   * after which it writes nothing. The server asks no school for it, the 15 minutes of
   * `freshness.ts` do not know it, and the activity page stays as it is.
   */
  backgroundUntil?: number
}

export interface UseSyncCalendars {
  sync: (options?: CalendarSyncOptions) => Promise<CalendarSyncOutcome>
  isSyncing: boolean
  isError: boolean
  reset: () => void
}

interface SyncPass {
  run: () => Promise<CalendarSyncOutcome>
  backgroundUntil: number | undefined
}

interface HeldPass {
  pass: SyncPass
  outcome: Promise<CalendarSyncOutcome>
}

let activePass: HeldPass | null = null
let queuedFreshPass: HeldPass | null = null

const isInBackground = ({ backgroundUntil }: SyncPass): boolean =>
  backgroundUntil !== undefined

function startPass(pass: SyncPass): Promise<CalendarSyncOutcome> {
  const started = { pass, outcome: pass.run() }
  activePass = started
  void started.outcome.finally(() => {
    if (activePass === started) activePass = null
  })
  return started.outcome
}

/** The pass that is enough for both. */
function pickPass(one: SyncPass, other: SyncPass): SyncPass {
  if (!isInBackground(one)) return one
  if (!isInBackground(other)) return other
  return one.backgroundUntil! >= other.backgroundUntil! ? one : other
}

function coordinateSync(
  pass: SyncPass,
  options: CalendarSyncOptions,
): Promise<CalendarSyncOutcome> {
  if (activePass === null) return startPass(pass)
  // A pass in the background is not enough for a normal refresh.
  const canJoin = pickPass(activePass.pass, pass) === activePass.pass
  if (canJoin && !options.freshAfterCurrent) return activePass.outcome
  if (queuedFreshPass !== null) {
    queuedFreshPass.pass = pickPass(queuedFreshPass.pass, pass)
    return queuedFreshPass.outcome
  }

  // The queued slot is released the moment the fresh pass STARTS, not when it
  // settles: a third fresh request arriving while that pass is in flight has
  // state the running pass may already have read, so it must queue another
  // pass behind it instead of joining one that started before it.
  const startQueued = (): Promise<CalendarSyncOutcome> => {
    if (queuedFreshPass === queued) queuedFreshPass = null
    return startPass(queued.pass)
  }
  const queued: HeldPass = {
    pass,
    outcome: activePass.outcome.then(startQueued, startQueued),
  }
  queuedFreshPass = queued
  return queued.outcome
}

/** Test-only reset for the module coordinator; production callers never need it. */
export function resetCalendarSyncCoordinatorForTests(): void {
  activePass = null
  queuedFreshPass = null
  resetRefreshHistoryForTests()
}

/**
 * The calendars a refresh can ask for. One that came from an account has an empty
 * token until the server has given its own.
 */
const findAllWithToken = async () =>
  (await findAllUserCalendars()).filter(({ token }) => token !== "")

/**
 * Whether a return to the app should start a refresh: the timetable is old
 * enough, at least one calendar is held, and no refresh is running or queued.
 */
export async function isPassiveRefreshDue(): Promise<boolean> {
  const calendars = await findAllWithToken()
  // Read after the await: a notification tap can start a refresh meanwhile. One in the
  // background is not the refresh that this return needs.
  const isRunning = [activePass, queuedFreshPass].some(
    (held) => held !== null && !isInBackground(held.pass),
  )
  return !isRunning && isRefreshDue(calendars.map((calendar) => calendar.id))
}

type AskServer = ReturnType<
  typeof useCalendarSyncV1ControllerSyncCalendarsWithStatuses
>["mutateAsync"]

/** One refresh: the same steps for a screen and without one. */
function passThatAsks(
  askServer: AskServer,
  backgroundUntil?: number,
): SyncPass {
  const isSeen = backgroundUntil === undefined
  const isLate = (): boolean =>
    backgroundUntil !== undefined && Date.now() >= backgroundUntil
  // Whoever asked in the background reads the outcome and reports it once.
  const report: typeof recordUnknownError = isSeen
    ? recordUnknownError
    : () => undefined
  const failed = (
    reason: Extract<CalendarSyncOutcome, { status: "failed" }>["reason"],
  ): CalendarSyncOutcome => {
    if (isSeen) recordRefreshFailure()
    return { status: "failed", reason }
  }

  const run = async (): Promise<CalendarSyncOutcome> => {
    if (isScreenshotDemoActive()) {
      return {
        status: "events-ready",
        metadata: "current",
        received: new Set(),
      }
    }
    // It waited too long behind the refresh of a screen.
    if (isLate()) return failed("remote-read")
    try {
      const calendars = await findAllWithToken()
      const tokens = calendars.map((calendar) => calendar.token)
      if (tokens.length === 0) return { status: "no-calendars" }

      const answer = readRefreshAnswer(
        await askServer({ data: { tokens } }),
        new Map(calendars.map(({ id, token }) => [token, id])),
      )

      let received: ReadonlySet<string>
      try {
        const rows: NonNullable<ReturnType<typeof tryDtoToRow>>[] = []
        // Those whose classes can replace the ones of the phone.
        const readable = new Set<string>()
        let skipped = 0
        for (const { calendar, events } of answer.calendars) {
          const before = rows.length
          for (const event of events) {
            const row = tryDtoToRow(event, calendar.id)
            if (row === null) skipped += 1
            else rows.push(row)
          }
          // Classes that are all unreadable are not an empty timetable.
          if (rows.length > before || events.length === 0)
            readable.add(calendar.id)
        }
        if (skipped > 0) {
          report(
            new RangeError(`Skipped ${skipped} malformed calendar event(s)`),
            "calendar/sync-rows",
          )
        }
        if (isLate()) return failed("remote-read")
        const commit = await commitSync(rows, { ...answer, received: readable })
        received = commit.received
      } catch (error) {
        report(error, "calendar/sync")
        return failed("event-write")
      }

      saveRefreshProblems(answer.problems)

      // Event readiness is established by the committed replace. Activity is an
      // isolated fire-and-forget consequence and cannot change this outcome.
      if (isSeen) void refreshNewestPage({ force: true })
      if (isLate())
        return { status: "events-ready", metadata: "stale", received }

      try {
        const held = new Map(
          calendars.map((calendar) => [calendar.id, calendar]),
        )
        // Every name and date in ONE transaction, after (and separate from) the event
        // commit: a failed rename never rolls the user's events back. Only the
        // changed ones are written.
        await updateUserCalendarNames(
          answer.calendars.map(({ calendar: { id, name, lastUpdatedAt } }) => ({
            id,
            name,
            // The date of the classes on this phone: it stays when they stay.
            lastUpdatedAt: received.has(id) ? lastUpdatedAt : undefined,
            subscriptionId: held.get(id)?.subscriptionId,
          })),
        )
      } catch (error) {
        report(error, "calendar/sync-names")
        // The events are stored but a new name is not: retried like a failure.
        if (isSeen) recordRefreshFailure()
        return { status: "events-ready", metadata: "stale", received }
      }

      if (isSeen) recordRefreshSuccess(calendars.map((calendar) => calendar.id))
      return { status: "events-ready", metadata: "current", received }
    } catch {
      // Token reads, remote fetches and unclear answers are recoverable. They never
      // enter the transactional replacement, so last-good offline rows remain intact.
      return failed("remote-read")
    }
  }
  return { run, backgroundUntil }
}

/** In the background, the message that started the app leaves little time. */
const BACKGROUND_REQUEST_MS = 10_000

const askInBackground =
  (until: number): AskServer =>
  async ({ data }) => {
    const controller = new AbortController()
    const timer = setTimeout(
      () => controller.abort(),
      Math.min(BACKGROUND_REQUEST_MS, until - Date.now()),
    )
    try {
      return await calendarSyncV1ControllerSyncCalendarsWithStatuses(
        { ...data, background: true },
        { signal: controller.signal },
      )
    } finally {
      clearTimeout(timer)
    }
  }

/**
 * The refresh of `useSyncCalendars` without React. It never waits for the network: the
 * one of a screen does, when the phone is offline.
 */
export const syncCalendars = ({
  backgroundUntil,
  ...options
}: BackgroundSyncOptions = {}): Promise<CalendarSyncOutcome> =>
  coordinateSync(
    backgroundUntil === undefined
      ? passThatAsks(({ data }) =>
          calendarSyncV1ControllerSyncCalendarsWithStatuses(data),
        )
      : passThatAsks(askInBackground(backgroundUntil), backgroundUntil),
    options,
  )

export function useSyncCalendars(): UseSyncCalendars {
  const { mutateAsync, reset: resetMutation } =
    useCalendarSyncV1ControllerSyncCalendarsWithStatuses()
  const [isSyncing, setIsSyncing] = useState(false)
  const [isError, setIsError] = useState(false)

  const sync = async (
    options: CalendarSyncOptions = {},
  ): Promise<CalendarSyncOutcome> => {
    setIsSyncing(true)
    setIsError(false)
    return coordinateSync(passThatAsks(mutateAsync), options).then(
      (outcome) => {
        setIsError(
          outcome.status === "failed" ||
            (outcome.status === "events-ready" && outcome.metadata === "stale"),
        )
        setIsSyncing(false)
        return outcome
      },
      (error: unknown) => {
        setIsSyncing(false)
        throw error
      },
    )
  }

  const reset = (): void => {
    resetMutation()
    setIsError(false)
    setIsSyncing(false)
  }

  return { sync, isSyncing, isError, reset }
}
