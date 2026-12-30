// The summary is in the language of the student, and no screen has loaded it yet.
import "@/i18n"

import { isBackendRuntimeReady } from "@/config/backend-runtime"
import { isRemovingData } from "@/config/data-removal"
import { isLeavingUnfinished } from "@/features/account/data/leaving/leaving"
import {
  type CalendarSyncOutcome,
  syncCalendars,
} from "@/features/calendar/data"
import { startClassMarks } from "@/features/class-marks/data"
import { isBackendResetCut } from "@/features/environment/data/reset-cut"
import { isLegacyImportSettled } from "@/features/legacy-migration/data/runtime"
import { updateWatchForMessage } from "@/features/watch/data"
import {
  createSharedTimetableSnapshot,
  readWidgetSnapshot,
  setWidgetSnapshot,
  type SharedTimetableSnapshot,
  type WidgetSnapshotV1,
} from "@/features/widgets/data"
import { initializeSchema } from "@/startup"

import { reportFailure } from "./failures"
import { type MessageResult, recordBackgroundStep } from "./native-bridge"

type Receiver = (
  summary: WidgetSnapshotV1,
  end: number,
  snapshot: SharedTimetableSnapshot,
) => Promise<void>

/** Who gets the next classes after a refresh in the background. None waits for another. */
const RECEIVERS: Readonly<Record<string, Receiver>> = {
  widgets: (summary) => setWidgetSnapshot(JSON.stringify(summary)),
  // It reads its own 14 days, only for a student who has a watch, reusing the
  // timetable/marks/tasks snapshot already read for widgets.
  watch: (_, end, snapshot) => updateWatchForMessage(end, snapshot),
}

async function giveToAll(
  summary: WidgetSnapshotV1,
  end: number,
  snapshot: SharedTimetableSnapshot,
): Promise<void> {
  await Promise.all(
    Object.entries(RECEIVERS).map(async ([name, give]) => {
      try {
        await give(summary, end, snapshot)
        recordBackgroundStep(`${name} done`)
      } catch {
        reportFailure(name)
      }
    }),
  )
}

let lastGiven:
  | { refresh: Promise<CalendarSyncOutcome>; done: Promise<void> }
  | undefined

/**
 * Messages that share a refresh share its summary: iOS counts the reloads of a widget.
 * One whose `end` passed leaves it to the others.
 */
async function giveSummaryOnce(
  refresh: Promise<CalendarSyncOutcome>,
  end: number,
): Promise<"given" | "too late"> {
  if (lastGiven?.refresh !== refresh) {
    if (Date.now() >= end) return "too late"
    const snapshot = createSharedTimetableSnapshot()
    const summary = readWidgetSnapshot(new Date(), snapshot)
    recordBackgroundStep("summary read")
    if (Date.now() >= end) return "too late"
    lastGiven = { refresh, done: giveToAll(summary, end, snapshot) }
  }
  await lastGiven.done
  return "given"
}

/** Something else comes first on this phone. The next opening ends it. */
const isSomethingUnfinished = (): boolean =>
  isRemovingData() ||
  isLeavingUnfinished() ||
  !isBackendRuntimeReady() ||
  isBackendResetCut()

/** Once the database has its tables. */
const canRefresh = (): boolean =>
  !isSomethingUnfinished() && isLegacyImportSettled()

/**
 * Waits for `work`, until a time in milliseconds since 1970. It only ends the wait: the
 * timer stands still while iOS stops the app, so the work compares the clock itself.
 */
async function waitUntil<T>(
  time: number,
  work: Promise<T>,
): Promise<T | "too late"> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const end = new Promise<"too late">((resolve) => {
    timer = setTimeout(() => resolve("too late"), time - Date.now())
  })
  try {
    return await Promise.race([work, end])
  } finally {
    clearTimeout(timer)
  }
}

export interface RefreshTimes {
  /** After it, no class is written. In milliseconds since 1970, as the other one. */
  saveUntil: number
  /** When iOS stops waiting. Until then, classes saved in time go to the widgets. */
  end: number
}

/**
 * Asks the server for the timetable and gives the next classes to the widgets, without a
 * screen. It never rejects, and says what iOS must know.
 */
export async function refreshInBackground({
  saveUntil,
  end,
}: RefreshTimes): Promise<MessageResult> {
  let part = "database"
  const failed = (kind: string): MessageResult => {
    reportFailure(kind)
    return "failed"
  }

  const askServer = async () => {
    // Before the database: its repairs write too.
    if (isSomethingUnfinished()) return "not now"
    await initializeSchema()
    if (!canRefresh()) return "not now"
    if (Date.now() >= saveUntil) return "too late"
    // Before the classes change: it knows them by the ones that are there.
    startClassMarks()
    part = "refresh"
    recordBackgroundStep("refresh asked")
    const refresh = syncCalendars({
      freshAfterCurrent: true,
      background: { until: saveUntil, isAllowed: canRefresh },
    })
    return { refresh, outcome: await refresh }
  }

  try {
    const answer = await waitUntil(saveUntil, askServer())
    if (answer === "too late") return failed("deadline")
    if (answer !== "not now")
      recordBackgroundStep(`refresh ${answer.outcome.status}`)
    if (answer === "not now" || !canRefresh()) {
      recordBackgroundStep("no refresh for now")
      return "noData"
    }
    const { refresh, outcome } = answer
    if (outcome.status === "no-calendars") return "noData"
    if (outcome.status === "failed") return failed(outcome.reason)
    if (outcome.hasNameError) reportFailure("name-write")
    // Every calendar kept its classes.
    if (outcome.received.size === 0) return "noData"
    // The refresh of a later message, or of a screen. They tell the widgets themselves.
    if ((outcome.savedAt ?? Date.now()) >= saveUntil) return failed("deadline")

    part = "summary"
    if ((await waitUntil(end, giveSummaryOnce(refresh, end))) === "too late")
      reportFailure("deadline")
    return "newData"
  } catch {
    return failed(part)
  }
}
