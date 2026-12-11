import { useState } from "react"

import { useCalendarSyncControllerSyncCalendars } from "@/api/generated/calendars/calendars"
import { isScreenshotDemoActive } from "@/config/screenshot-mode"
import { refreshNewestPage } from "@/features/activity"
import {
  findAll as findAllUserCalendars,
  updateNames as updateUserCalendarNames,
} from "@/features/calendar-sources/data/user-calendars"
import { recordUnknownError } from "@/firebase"

import { commitSync } from "./repository"
import { tryDtoToRow } from "./types"

export type CalendarSyncOutcome =
  | { status: "events-ready"; metadata: "current" | "stale" }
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
}

export function useSyncCalendars(): UseSyncCalendars {
  const { mutateAsync, reset: resetMutation } =
    useCalendarSyncControllerSyncCalendars()
  const [isSyncing, setIsSyncing] = useState(false)
  const [isError, setIsError] = useState(false)

  const runPass = async (): Promise<CalendarSyncOutcome> => {
    if (isScreenshotDemoActive()) {
      return { status: "events-ready", metadata: "current" }
    }
    try {
      const calendars = await findAllUserCalendars()
      const tokens = calendars.map((calendar) => calendar.token)
      if (tokens.length === 0) return { status: "no-calendars" }

      const result = await mutateAsync({ data: { tokens } })
      // Held tokens always come back as calendars. A non-array or an empty list
      // is a broken answer (captive portal, proxy, server fault): replacing the
      // table with it would wipe the offline timetable, so keep last-good rows.
      if (!Array.isArray(result) || result.length === 0)
        return { status: "failed", reason: "remote-read" }

      try {
        const rows: NonNullable<ReturnType<typeof tryDtoToRow>>[] = []
        let skipped = 0
        for (const { calendar, events } of result) {
          for (const event of events) {
            const row = tryDtoToRow(event, calendar.id)
            if (row === null) skipped += 1
            else rows.push(row)
          }
        }
        if (skipped > 0) {
          recordUnknownError(
            new RangeError(`Skipped ${skipped} malformed calendar event(s)`),
            "calendar/sync-rows",
          )
        }
        await commitSync(rows)
      } catch (error) {
        recordUnknownError(error, "calendar/sync")
        return { status: "failed", reason: "event-write" }
      }

      // Event readiness is established by the committed replace. Activity is an
      // isolated fire-and-forget consequence and cannot change this outcome.
      void refreshNewestPage({ force: true })

      try {
        const localNames = new Map(
          calendars.map((calendar) => [calendar.id, calendar.name]),
        )
        // Every changed name in ONE transaction, after (and separate from) the
        // event commit: a failed rename never rolls the user's events back.
        const renamed = result
          .map(({ calendar }) => ({ id: calendar.id, name: calendar.name }))
          .filter(({ id, name }) => localNames.get(id) !== name)
        if (renamed.length > 0) await updateUserCalendarNames(renamed)
      } catch (error) {
        recordUnknownError(error, "calendar/sync-names")
        return { status: "events-ready", metadata: "stale" }
      }

      return { status: "events-ready", metadata: "current" }
    } catch {
      // Token reads and remote fetches are recoverable. They never enter the
      // transactional replacement, so last-good offline rows remain intact.
      return { status: "failed", reason: "remote-read" }
    }
  }

  const sync = async (
    options: CalendarSyncOptions = {},
  ): Promise<CalendarSyncOutcome> => {
    setIsSyncing(true)
    setIsError(false)
    return coordinateSync(runPass, options).then(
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
