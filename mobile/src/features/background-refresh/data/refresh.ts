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
import {
  readWidgetSnapshot,
  setWidgetSnapshot,
  type WidgetSnapshotV1,
} from "@/features/widgets/data"
import { initializeSchema } from "@/startup"

import { reportFailure } from "./failures"
import { type MessageResult, recordBackgroundStep } from "./native-bridge"

type Receiver = (summary: WidgetSnapshotV1) => Promise<void>

/** Who gets the next classes after a refresh in the background. None waits for another. */
const RECEIVERS: Readonly<Record<string, Receiver>> = {
  widgets: (summary) => setWidgetSnapshot(JSON.stringify(summary)),
}

async function giveSummary(): Promise<void> {
  const summary = readWidgetSnapshot()
  recordBackgroundStep("summary read")
  await Promise.all(
    Object.entries(RECEIVERS).map(async ([name, give]) => {
      try {
        await give(summary)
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

/** Messages that share a refresh share its summary: iOS counts the reloads of a widget. */
function giveSummaryOnce(refresh: Promise<CalendarSyncOutcome>): Promise<void> {
  if (lastGiven?.refresh !== refresh)
    lastGiven = { refresh, done: giveSummary() }
  return lastGiven.done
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

/** Waits for `work`, until a time in milliseconds since 1970. */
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
    // The refresh of a later message, or of a screen. They tell the widgets themselves.
    if ((outcome.savedAt ?? Date.now()) >= saveUntil) return failed("deadline")

    part = "summary"
    if ((await waitUntil(end, giveSummaryOnce(refresh))) === "too late")
      reportFailure("deadline")
    return "newData"
  } catch {
    return failed(part)
  }
}
