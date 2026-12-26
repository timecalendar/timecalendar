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

export interface UseSyncCalendars {
  sync: (options?: CalendarSyncOptions) => Promise<CalendarSyncOutcome>
  isSyncing: boolean
  isError: boolean
  reset: () => void
}

type SyncPass = () => Promise<CalendarSyncOutcome>

let activePass: Promise<CalendarSyncOutcome> | null = null
let queuedFreshPass: Promise<CalendarSyncOutcome> | null = null

function startPass(run: SyncPass): Promise<CalendarSyncOutcome> {
  const pass = run()
  activePass = pass
  void pass.finally(() => {
    if (activePass === pass) activePass = null
  })
  return pass
}

function coordinateSync(
  run: SyncPass,
  options: CalendarSyncOptions,
): Promise<CalendarSyncOutcome> {
  if (activePass === null) return startPass(run)
  if (!options.freshAfterCurrent) return activePass
  if (queuedFreshPass !== null) return queuedFreshPass

  // The queued slot is released the moment the fresh pass STARTS, not when it
  // settles: a third fresh request arriving while that pass is in flight has
  // state the running pass may already have read, so it must queue another
  // pass behind it instead of joining one that started before it.
  const startQueued = (): Promise<CalendarSyncOutcome> => {
    if (queuedFreshPass === queued) queuedFreshPass = null
    return startPass(run)
  }
  const queued: Promise<CalendarSyncOutcome> = activePass.then(
    startQueued,
    startQueued,
  )
  queuedFreshPass = queued
  return queued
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
  // Read after the await: a notification tap can start a refresh meanwhile.
  const isRunning = activePass !== null || queuedFreshPass !== null
  return !isRunning && isRefreshDue(calendars.map((calendar) => calendar.id))
}

function failed(
  reason: Extract<CalendarSyncOutcome, { status: "failed" }>["reason"],
): CalendarSyncOutcome {
  recordRefreshFailure()
  return { status: "failed", reason }
}

type AskServer = ReturnType<
  typeof useCalendarSyncV1ControllerSyncCalendarsWithStatuses
>["mutateAsync"]

/** One refresh: the same steps for a screen and without one. */
const passThatAsks =
  (askServer: AskServer): SyncPass =>
  async () => {
    if (isScreenshotDemoActive()) {
      return {
        status: "events-ready",
        metadata: "current",
        received: new Set(),
      }
    }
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
          recordUnknownError(
            new RangeError(`Skipped ${skipped} malformed calendar event(s)`),
            "calendar/sync-rows",
          )
        }
        const commit = await commitSync(rows, { ...answer, received: readable })
        received = commit.received
      } catch (error) {
        recordUnknownError(error, "calendar/sync")
        return failed("event-write")
      }

      saveRefreshProblems(answer.problems)

      // Event readiness is established by the committed replace. Activity is an
      // isolated fire-and-forget consequence and cannot change this outcome.
      void refreshNewestPage({ force: true })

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
        recordUnknownError(error, "calendar/sync-names")
        // The events are stored but a new name is not: retried like a failure.
        recordRefreshFailure()
        return { status: "events-ready", metadata: "stale", received }
      }

      recordRefreshSuccess(calendars.map((calendar) => calendar.id))
      return { status: "events-ready", metadata: "current", received }
    } catch {
      // Token reads, remote fetches and unclear answers are recoverable. They never
      // enter the transactional replacement, so last-good offline rows remain intact.
      return failed("remote-read")
    }
  }

/**
 * The refresh of `useSyncCalendars` without React. It never waits for the network: the
 * one of a screen does, when the phone is offline.
 */
export const syncCalendars = (
  options: CalendarSyncOptions = {},
): Promise<CalendarSyncOutcome> =>
  coordinateSync(
    passThatAsks(({ data }) =>
      calendarSyncV1ControllerSyncCalendarsWithStatuses(data),
    ),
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
