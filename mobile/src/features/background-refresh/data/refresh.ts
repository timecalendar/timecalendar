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
  widgetSnapshotContentKey,
  type WidgetSnapshotV1,
} from "@/features/widgets/data"
import { initializeSchema } from "@/startup"
import { getString, setString, STORAGE_KEYS } from "@/storage"

import { reportFailure } from "./failures"
import { type MessageResult, recordBackgroundStep } from "./native-bridge"

type Receiver = (
  summary: WidgetSnapshotV1,
  end: number,
  snapshot: SharedTimetableSnapshot,
) => Promise<boolean>

async function publishWidgetSnapshotIfChanged(
  summary: WidgetSnapshotV1,
): Promise<boolean> {
  const key = widgetSnapshotContentKey(summary)
  if (getString(STORAGE_KEYS.widgetLastPublishedKey) === key) {
    return false
  }
  await setWidgetSnapshot(JSON.stringify(summary))
  try {
    setString(STORAGE_KEYS.widgetLastPublishedKey, key)
  } catch {
    // Best-effort dedupe key; never fails snapshot publication.
  }
  return true
}

/** Who gets the next classes after a refresh in the background. None waits for another. */
const RECEIVERS: Readonly<Record<string, Receiver>> = {
  widgets: (summary) => publishWidgetSnapshotIfChanged(summary),
  // It reads its own 14 days, only for a student who has a watch, reusing the
  // timetable/marks/tasks snapshot already read for widgets.
  watch: async (_, end, snapshot) => {
    const before = getString(STORAGE_KEYS.watchLastSent)
    await updateWatchForMessage(end, snapshot)
    return getString(STORAGE_KEYS.watchLastSent) !== before
  },
}

async function giveToAll(
  summary: WidgetSnapshotV1,
  end: number,
  snapshot: SharedTimetableSnapshot,
): Promise<boolean> {
  let publishedAny = false
  await Promise.all(
    Object.entries(RECEIVERS).map(async ([name, give]) => {
      try {
        const published = await give(summary, end, snapshot)
        if (published) publishedAny = true
        recordBackgroundStep(`${name} done`)
      } catch {
        reportFailure(name)
      }
    }),
  )
  return publishedAny
}

let lastGiven:
  | { refresh: Promise<CalendarSyncOutcome>; done: Promise<boolean> }
  | undefined

/**
 * Messages that share a refresh share its summary: iOS counts the reloads of a widget.
 * One whose `end` passed leaves it to the others.
 */
async function giveSummaryOnce(
  refresh: Promise<CalendarSyncOutcome>,
  end: number,
): Promise<"published" | "unchanged" | "too late"> {
  if (lastGiven?.refresh !== refresh) {
    if (Date.now() >= end) return "too late"
    const snapshot = createSharedTimetableSnapshot()
    const summary = readWidgetSnapshot(new Date(), snapshot)
    recordBackgroundStep("summary read")
    if (Date.now() >= end) return "too late"
    lastGiven = { refresh, done: giveToAll(summary, end, snapshot) }
  }
  return (await lastGiven.done) ? "published" : "unchanged"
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
    const summaryResult = await waitUntil(end, giveSummaryOnce(refresh, end))
    if (summaryResult === "too late") reportFailure("deadline")
    if (outcome.notModified && summaryResult === "unchanged") return "noData"
    return "newData"
  } catch {
    return failed(part)
  }
}
