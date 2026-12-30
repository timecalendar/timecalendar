import { useState, useSyncExternalStore } from "react"

import {
  calendarSyncV1ControllerSyncCalendarsWithStatuses,
  useCalendarSyncV1ControllerSyncCalendarsWithStatuses,
} from "@/api/generated/calendars/calendars"
import type {
  SyncCalendarsDto,
  SyncCalendarsV1Response,
} from "@/api/generated/timeCalendar.schemas"
import {
  ApiError,
  readResponseEtag,
  readResponseRevalidating,
} from "@/api/mutator"
import { isScreenshotDemoActive } from "@/config/screenshot-mode"
import { refreshNewestPage } from "@/features/activity"
import {
  findAll as findAllUserCalendars,
  saveRefreshProblems,
  updateNames as updateUserCalendarNames,
  type UserCalendar,
} from "@/features/calendar-sources/data/user-calendars"
import { recordUnknownError } from "@/firebase"
import {
  getString,
  readCalendarSyncDbGeneration,
  remove,
  setString,
  STORAGE_KEYS,
} from "@/storage"

import {
  isRefreshDue,
  recordRefreshFailure,
  recordRefreshSuccess,
  resetRefreshHistoryForTests,
} from "./freshness"
import { readRefreshAnswer } from "./refresh-answer"
import { commitSync, readPopulatedCalendarIds } from "./repository"
import { tryDtoToRow } from "./types"

export type SyncMode = "sync" | "swr" | "cache-only"

/** Delay before polling the server's cache after an SWR response flagged `X-Sync-Revalidating: 1`. */
export const REVALIDATION_FOLLOWUP_DELAY_MS = 2_500

/** Hard cap on `cache-only` follow-up reads per SWR cycle so polling always terminates. */
export const MAX_REVALIDATION_FOLLOWUP_ATTEMPTS = 2

export type CalendarSyncOutcome =
  | {
      status: "events-ready"
      metadata: "current" | "stale"
      /** The ids of the calendars whose classes came. The others kept theirs. */
      received: ReadonlySet<string>
      /** True when the server answered 304 Not Modified and SQLite was already up to date. */
      notModified?: true
      /** True when the server returned cached data while a background revalidation is running. */
      revalidating?: true
      /**
       * For a refresh in the background only: when it began to write the classes, in
       * milliseconds since 1970.
       */
      savedAt?: number
      /** For a refresh in the background only. The one of a screen reports it. */
      hasNameError?: boolean
    }
  | { status: "no-calendars" }
  | { status: "failed"; reason: "remote-read" | "event-write" }

export interface CalendarSyncOptions {
  freshAfterCurrent?: boolean
  /**
   * Serve the server's saved classes right away when a calendar is due and let
   * the server refresh it in the background. Used for automatic startup and
   * foreground refreshes; manual pull-to-refresh leaves it off.
   */
  staleWhileRevalidate?: boolean
  /**
   * Read-only cache follow-up after an SWR response carried `X-Sync-Revalidating: 1`.
   * Sends `X-Sync-Mode: cache-only` so the server never enqueues another revalidation.
   */
  cacheOnly?: boolean
}

/** When a refresh in the background must stop writing. */
interface BackgroundLimits {
  /** In milliseconds since 1970. */
  until: number
  /** False as soon as something else comes first, such as a removal of the data. */
  isAllowed: () => boolean
}

export interface BackgroundSyncOptions extends CalendarSyncOptions {
  /**
   * For a refresh that the student does not see. The server asks no school for it, the
   * 15 minutes of `freshness.ts` do not know it, and the activity page stays as it is.
   */
  background?: BackgroundLimits | undefined
}

export interface UseSyncCalendars {
  sync: (options?: CalendarSyncOptions) => Promise<CalendarSyncOutcome>
  isSyncing: boolean
  isError: boolean
  reset: () => void
}

interface SyncPass {
  run: () => Promise<CalendarSyncOutcome>
  background: BackgroundLimits | undefined
  syncMode: SyncMode
}

interface HeldPass {
  pass: SyncPass
  outcome: Promise<CalendarSyncOutcome>
}

let activePass: HeldPass | null = null
let queuedFreshPass: HeldPass | null = null
let revalidationFollowupTimer: ReturnType<typeof setTimeout> | null = null
let revalidationFollowupAttempt = 0
let revalidationGeneration = 0

const isInBackground = ({ background }: SyncPass): boolean =>
  background !== undefined

const resolveSyncMode = (
  options: Pick<CalendarSyncOptions, "staleWhileRevalidate" | "cacheOnly">,
  background?: BackgroundLimits,
): SyncMode => {
  if (background !== undefined) return "sync"
  if (options.cacheOnly) return "cache-only"
  if (options.staleWhileRevalidate) return "swr"
  return "sync"
}

const buildSyncHeaders = (
  ifNoneMatch?: string,
  syncMode?: SyncMode,
): Record<string, string> | undefined => {
  const headers: Record<string, string> = {}
  if (ifNoneMatch) headers["If-None-Match"] = ifNoneMatch
  if (syncMode === "swr" || syncMode === "cache-only") {
    headers["X-Sync-Mode"] = syncMode
  }
  return Object.keys(headers).length > 0 ? headers : undefined
}

/** Cancels any pending `cache-only` follow-up poll scheduled after an SWR response. */
export function cancelRevalidationFollowup(): void {
  revalidationGeneration += 1
  revalidationFollowupAttempt = 0
  if (revalidationFollowupTimer !== null) {
    clearTimeout(revalidationFollowupTimer)
    revalidationFollowupTimer = null
  }
}

function scheduleRevalidationFollowup(
  generation: number,
  nextAttempt: number,
): void {
  if (nextAttempt > MAX_REVALIDATION_FOLLOWUP_ATTEMPTS) return
  if (generation !== revalidationGeneration) return
  if (revalidationFollowupTimer !== null) {
    clearTimeout(revalidationFollowupTimer)
    revalidationFollowupTimer = null
  }
  revalidationFollowupAttempt = nextAttempt
  const timer = setTimeout(() => {
    if (
      revalidationFollowupTimer !== timer ||
      generation !== revalidationGeneration
    ) {
      return
    }
    revalidationFollowupTimer = null
    if (activePass !== null || queuedFreshPass !== null) return
    void syncCalendars({ cacheOnly: true }).catch(() => undefined)
  }, REVALIDATION_FOLLOWUP_DELAY_MS)
  revalidationFollowupTimer = timer
}

// Startup and manual refreshes use different hook instances. Only the first
// download needs to show progress across screens.
// A screen's failed retry expires when another caller stores a timetable,
// including a successful empty one. Failed passive refreshes stay silent.
let downloadCount = 0
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const running = () => activePass !== null
export const useCalendarSyncRunning = () =>
  useSyncExternalStore(subscribe, running)

function startPass(pass: SyncPass): Promise<CalendarSyncOutcome> {
  if (!isInBackground(pass) && pass.syncMode !== "cache-only") {
    cancelRevalidationFollowup()
  }
  const started = { pass, outcome: pass.run() }
  activePass = started
  for (const listener of listeners) listener()
  void started.outcome.finally(() => {
    if (activePass !== started) return
    activePass = null
    for (const listener of listeners) listener()
  })
  return started.outcome
}

const passStrength = (pass: SyncPass): number => {
  if (pass.background !== undefined) return 0
  if (pass.syncMode === "cache-only") return 1
  if (pass.syncMode === "swr") return 2
  return 3
}

/** The pass that is enough for both. */
function pickPass(one: SyncPass, other: SyncPass): SyncPass {
  const oneStrength = passStrength(one)
  const otherStrength = passStrength(other)
  if (oneStrength !== otherStrength) {
    return oneStrength > otherStrength ? one : other
  }
  if (one.background && other.background) {
    return one.background.until >= other.background.until ? one : other
  }
  return one
}

function coordinateSync(
  pass: SyncPass,
  options: CalendarSyncOptions,
): Promise<CalendarSyncOutcome> {
  if (activePass === null) return startPass(pass)
  // A weaker pass (background, cache-only, or automatic SWR) is not enough for
  // a stronger refresh (such as a manual synchronous refresh).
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

interface StoredSyncEtag {
  version: 2
  tokenKey: string
  etag: string
  dbGeneration: number
  receivedIds: string[]
  /** Calendar ids that had at least one event row committed; legitimate empty calendars are omitted. */
  nonEmptyCalendarIds: string[]
}

const isStringArrayValue = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string")

const buildSyncTokenKey = (calendars: readonly UserCalendar[]): string =>
  calendars
    .map(({ id, token }) => `${id}:${token}`)
    .sort()
    .join(",")

const clearSyncEtag = (): void => {
  try {
    remove(STORAGE_KEYS.calendarSyncEtag)
  } catch {
    // Best-effort cache clear; never breaks a sync.
  }
}

const saveSyncEtag = (entry: StoredSyncEtag): void => {
  try {
    setString(STORAGE_KEYS.calendarSyncEtag, JSON.stringify(entry))
  } catch {
    // On a full phone the timetable is already committed; skip caching the ETag.
  }
}

const readReusableSyncEtag = (
  calendars: readonly UserCalendar[],
  dbGeneration: number,
): StoredSyncEtag | null => {
  // A freshly added calendar still awaiting its first classes must run a full sync.
  if (calendars.some((calendar) => calendar.awaitingClasses)) return null
  const raw = getString(STORAGE_KEYS.calendarSyncEtag)
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      (parsed as StoredSyncEtag).version !== 2 ||
      typeof (parsed as StoredSyncEtag).tokenKey !== "string" ||
      typeof (parsed as StoredSyncEtag).etag !== "string" ||
      typeof (parsed as StoredSyncEtag).dbGeneration !== "number" ||
      !isStringArrayValue((parsed as StoredSyncEtag).receivedIds) ||
      !isStringArrayValue((parsed as StoredSyncEtag).nonEmptyCalendarIds)
    ) {
      return null
    }
    const entry = parsed as StoredSyncEtag
    if (entry.tokenKey !== buildSyncTokenKey(calendars)) return null
    if (entry.dbGeneration !== dbGeneration) return null
    if (entry.nonEmptyCalendarIds.length > 0) {
      const populated = readPopulatedCalendarIds()
      if (
        populated !== null &&
        entry.nonEmptyCalendarIds.some((id) => !populated.has(id))
      ) {
        return null
      }
    }
    return entry
  } catch {
    return null
  }
}

/** Test-only reset for the module coordinator; production callers never need it. */
export function resetCalendarSyncCoordinatorForTests(): void {
  cancelRevalidationFollowup()
  activePass = null
  queuedFreshPass = null
  downloadCount = 0
  clearSyncEtag()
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

type AskServer = (input: {
  data: SyncCalendarsDto
  ifNoneMatch?: string
  syncMode?: SyncMode
}) => Promise<SyncCalendarsV1Response>

/** One refresh: the same steps for a screen and without one. */
function passThatAsks(
  askServer: AskServer,
  background?: BackgroundLimits,
  syncMode: SyncMode = "sync",
): SyncPass {
  const isSeen = background === undefined
  const effectiveSyncMode: SyncMode = isSeen ? syncMode : "sync"
  // The clock last: the other check reads the database, and iOS can stop the app in it.
  const mustStop = (): boolean =>
    background !== undefined &&
    (!background.isAllowed() || Date.now() >= background.until)
  // Whoever asked in the background reads the outcome and reports it once.
  const report: typeof recordUnknownError = isSeen
    ? recordUnknownError
    : () => undefined
  const failed = (
    reason: Extract<CalendarSyncOutcome, { status: "failed" }>["reason"],
  ): CalendarSyncOutcome => {
    if (isSeen) {
      revalidationFollowupAttempt = 0
      recordRefreshFailure()
    }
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
    const passGeneration = revalidationGeneration
    const finalizeForegroundFreshness = (
      isRevalidating: boolean,
      calendarIds: readonly string[],
    ): boolean => {
      if (!isSeen) return false
      if (isRevalidating && effectiveSyncMode !== "sync") {
        const nextAttempt =
          effectiveSyncMode === "cache-only"
            ? revalidationFollowupAttempt + 1
            : 1
        if (nextAttempt <= MAX_REVALIDATION_FOLLOWUP_ATTEMPTS) {
          scheduleRevalidationFollowup(passGeneration, nextAttempt)
        } else {
          // Stop bounded polling after max attempts, but do NOT mark fresh for
          // 15 minutes while the server still reports an in-progress refresh.
          revalidationFollowupAttempt = 0
        }
        return true
      }
      revalidationFollowupAttempt = 0
      recordRefreshSuccess(calendarIds)
      return false
    }

    try {
      // It may have waited behind another refresh.
      if (mustStop()) return failed("remote-read")
      let calendars = await findAllWithToken()
      let tokens = calendars.map((calendar) => calendar.token)
      if (tokens.length === 0) return { status: "no-calendars" }

      let dbGenerationBefore = readCalendarSyncDbGeneration()
      const reusableEtag = readReusableSyncEtag(calendars, dbGenerationBefore)
      let rawResponse: SyncCalendarsV1Response
      try {
        rawResponse = await askServer({
          data: { tokens },
          ...(reusableEtag ? { ifNoneMatch: reusableEtag.etag } : {}),
          ...(effectiveSyncMode !== "sync"
            ? { syncMode: effectiveSyncMode }
            : {}),
        })
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status === 304 &&
          reusableEtag !== null
        ) {
          if (mustStop()) return failed("remote-read")
          if (readCalendarSyncDbGeneration() !== dbGenerationBefore) {
            // Local calendar state changed (e.g. putBack or remove+re-add) while
            // the conditional request was in flight: re-fetch unconditionally.
            clearSyncEtag()
            calendars = await findAllWithToken()
            tokens = calendars.map((calendar) => calendar.token)
            if (tokens.length === 0) return { status: "no-calendars" }
            dbGenerationBefore = readCalendarSyncDbGeneration()
            rawResponse = await askServer({
              data: { tokens },
              ...(effectiveSyncMode !== "sync"
                ? { syncMode: effectiveSyncMode }
                : {}),
            })
          } else {
            if (error.etag && error.etag !== reusableEtag.etag) {
              saveSyncEtag({ ...reusableEtag, etag: error.etag })
            }
            downloadCount += 1
            if (isSeen && effectiveSyncMode !== "cache-only") {
              void refreshNewestPage({ force: true })
            }
            const stillRevalidating = finalizeForegroundFreshness(
              error.revalidating === true,
              calendars.map((calendar) => calendar.id),
            )
            return {
              status: "events-ready",
              metadata: "current",
              received: new Set(reusableEtag.receivedIds),
              notModified: true,
              ...(stillRevalidating ? { revalidating: true } : {}),
              ...(!isSeen && { savedAt: Date.now(), hasNameError: false }),
            }
          }
        } else {
          throw error
        }
      }

      const responseEtag = readResponseEtag(rawResponse)
      const responseRevalidating = readResponseRevalidating(rawResponse)
      const answer = readRefreshAnswer(
        rawResponse,
        new Map(calendars.map(({ id, token }) => [token, id])),
      )

      let received: ReadonlySet<string>
      let nonEmptyCalendarIds: string[] = []
      let savedAt: number
      const ready = (
        metadata: "current" | "stale",
        hasNameError = false,
        stillRevalidating = false,
      ): CalendarSyncOutcome => ({
        status: "events-ready",
        metadata,
        received,
        ...(stillRevalidating ? { revalidating: true } : {}),
        ...(!isSeen && { savedAt, hasNameError }),
      })
      try {
        const rows: NonNullable<ReturnType<typeof tryDtoToRow>>[] = []
        // Those whose classes can replace the ones of the phone.
        const readable = new Set<string>()
        const updatedAt = new Map<string, string>()
        const waiting = new Set(
          calendars.flatMap(({ id, awaitingClasses }) =>
            awaitingClasses ? [id] : [],
          ),
        )
        let skipped = 0
        for (const { calendar, events } of answer.calendars) {
          const before = rows.length
          for (const event of events) {
            const row = tryDtoToRow(event, calendar.id)
            if (row === null) skipped += 1
            else rows.push(row)
          }
          // Classes that are all unreadable are not an empty timetable.
          if (rows.length === before && events.length > 0) continue
          if (waiting.has(calendar.id)) {
            // A stopped link with no classes is not a successful empty download.
            if (!events.length && answer.problems.has(calendar.id)) continue
            updatedAt.set(calendar.id, calendar.lastUpdatedAt)
          }
          readable.add(calendar.id)
        }
        if (skipped > 0) {
          report(
            new RangeError(`Skipped ${skipped} malformed calendar event(s)`),
            "calendar/sync-rows",
          )
        }
        if (mustStop()) return failed("remote-read")
        savedAt = Date.now()
        const commit = await commitSync(rows, {
          ...answer,
          received: readable,
          updatedAt,
        })
        received = commit.received
        const nonEmpty = new Set<string>()
        for (const row of rows) {
          if (received.has(row.userCalendarId)) nonEmpty.add(row.userCalendarId)
        }
        nonEmptyCalendarIds = [...nonEmpty].sort()
        if (received.size > 0) downloadCount += 1
      } catch (error) {
        report(error, "calendar/sync")
        return failed("event-write")
      }

      if (mustStop()) return ready("stale")
      saveRefreshProblems(answer.problems)

      try {
        const held = new Map(
          calendars.map((calendar) => [calendar.id, calendar]),
        )
        const names = answer.calendars.map(
          ({ calendar: { id, name, lastUpdatedAt } }) => ({
            id,
            name,
            // The date of the classes on this phone: it stays when they stay.
            lastUpdatedAt: received.has(id) ? lastUpdatedAt : undefined,
            subscriptionId: held.get(id)?.subscriptionId,
          }),
        )
        if (mustStop()) return ready("stale")
        // Every name and date in ONE transaction, immediately after the event
        // commit so table-changes coalesces both writes into a single reactive
        // wave, while a failed rename still never rolls the user's events back.
        // Only the changed ones are written.
        await updateUserCalendarNames(names)
      } catch (error) {
        clearSyncEtag()
        report(error, "calendar/sync-names")
        // The events are stored but a new name is not: retried like a failure.
        if (isSeen) {
          revalidationFollowupAttempt = 0
          recordRefreshFailure()
        }
        // Event readiness is established by the committed replace. Activity is an
        // isolated fire-and-forget consequence and still runs even when name
        // convergence fails.
        if (isSeen) void refreshNewestPage({ force: true })
        return ready("stale", true)
      }

      if (
        responseEtag &&
        readCalendarSyncDbGeneration() === dbGenerationBefore
      ) {
        saveSyncEtag({
          version: 2,
          tokenKey: buildSyncTokenKey(calendars),
          etag: responseEtag,
          dbGeneration: dbGenerationBefore,
          receivedIds: [...received],
          nonEmptyCalendarIds,
        })
      } else {
        clearSyncEtag()
      }

      // Event readiness is established by the committed replace. Activity is an
      // isolated fire-and-forget consequence and cannot change this outcome.
      if (isSeen) void refreshNewestPage({ force: true })

      const stillRevalidating = finalizeForegroundFreshness(
        responseRevalidating,
        calendars.map((calendar) => calendar.id),
      )
      return ready("current", false, stillRevalidating)
    } catch {
      // Token reads, remote fetches and unclear answers are recoverable. They never
      // enter the transactional replacement, so last-good offline rows remain intact.
      return failed("remote-read")
    }
  }
  return { run, background, syncMode: effectiveSyncMode }
}

/** In the background, the message that started the app leaves little time. */
const BACKGROUND_REQUEST_MS = 10_000

const askInBackground =
  ({ until }: BackgroundLimits): AskServer =>
  async ({ data, ifNoneMatch }) => {
    const last = Math.min(Date.now() + BACKGROUND_REQUEST_MS, until)
    // Timers stand still while iOS stops the app. The clock decides, and the timer only
    // ends the wait.
    const checkTime = () => {
      if (Date.now() >= last) throw new Error("The server took too long")
    }
    checkTime()
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    // It ends here even when the request does not hear the end of its signal: every
    // later refresh waits for this one.
    const end = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(new Error("The server took too long"))
      }, last - Date.now())
    })
    try {
      const answer = await Promise.race([
        calendarSyncV1ControllerSyncCalendarsWithStatuses(
          { ...data, background: true },
          {
            signal: controller.signal,
            ...(ifNoneMatch
              ? { headers: { "If-None-Match": ifNoneMatch } }
              : {}),
          },
        ),
        end,
      ])
      checkTime()
      return answer
    } finally {
      clearTimeout(timer)
    }
  }

/**
 * The refresh of `useSyncCalendars` without React. It never waits for the network: the
 * one of a screen does, when the phone is offline.
 */
export const syncCalendars = ({
  background,
  ...options
}: BackgroundSyncOptions = {}): Promise<CalendarSyncOutcome> => {
  const syncMode = resolveSyncMode(options, background)
  return coordinateSync(
    background === undefined
      ? passThatAsks(
          ({ data, ifNoneMatch, syncMode: mode }) => {
            const headers = buildSyncHeaders(ifNoneMatch, mode)
            return calendarSyncV1ControllerSyncCalendarsWithStatuses(
              data,
              headers ? { headers } : undefined,
            )
          },
          undefined,
          syncMode,
        )
      : passThatAsks(askInBackground(background), background),
    options,
  )
}

/**
 * Request options shared with the generated screen mutation hook. Safe because
 * `coordinateSync` serializes passes so at most one screen request runs at once.
 */
const screenSyncRequestOptions: RequestInit = {}

type ScreenMutateAsync = ReturnType<
  typeof useCalendarSyncV1ControllerSyncCalendarsWithStatuses
>["mutateAsync"]

const makeScreenAsker =
  (mutateAsync: ScreenMutateAsync): AskServer =>
  async ({ data, ifNoneMatch, syncMode }) => {
    const headers = buildSyncHeaders(ifNoneMatch, syncMode)
    if (headers) {
      screenSyncRequestOptions.headers = headers
    } else {
      delete screenSyncRequestOptions.headers
    }
    try {
      return await mutateAsync({ data })
    } finally {
      delete screenSyncRequestOptions.headers
    }
  }

export function useSyncCalendars(): UseSyncCalendars {
  const { mutateAsync, reset: resetMutation } =
    useCalendarSyncV1ControllerSyncCalendarsWithStatuses({
      request: screenSyncRequestOptions,
    })
  const [isSyncing, setIsSyncing] = useState(false)
  const [failedAt, setFailedAt] = useState<number | null>(null)
  const isError = useSyncExternalStore(
    subscribe,
    () => failedAt === downloadCount,
  )

  const sync = async (
    options: CalendarSyncOptions = {},
  ): Promise<CalendarSyncOutcome> => {
    setIsSyncing(true)
    setFailedAt(null)
    const syncMode = resolveSyncMode(options)
    return coordinateSync(
      passThatAsks(makeScreenAsker(mutateAsync), undefined, syncMode),
      options,
    ).then(
      (outcome) => {
        const failed =
          outcome.status === "failed" ||
          (outcome.status === "events-ready" && outcome.metadata === "stale")
        setFailedAt(failed ? downloadCount : null)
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
    setFailedAt(null)
    setIsSyncing(false)
  }

  return { sync, isSyncing, isError, reset }
}
