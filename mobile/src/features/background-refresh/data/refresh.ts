// The summary is in the language of the student, and no screen has loaded it yet.
import "@/i18n"

import { isBackendRuntimeReady } from "@/config/backend-runtime"
import { isRemovingData } from "@/config/data-removal"
import { isErasingCut } from "@/features/account/data/leaving/leaving"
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
import { recordBackgroundStep } from "./native-bridge"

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

/** False while something else comes first on this phone. The next opening ends it. */
const canRefresh = (): boolean =>
  !isRemovingData() &&
  !isErasingCut() &&
  isBackendRuntimeReady() &&
  !isBackendResetCut() &&
  isLegacyImportSettled()

async function refresh(until: number): Promise<void> {
  const isLate = (): boolean => Date.now() >= until
  let part = "database"
  try {
    if (isLate()) return
    await initializeSchema()
    if (!canRefresh()) {
      recordBackgroundStep("no refresh for now")
      return
    }
    if (isLate()) return
    // Before the classes change: it knows them by the ones that are there.
    startClassMarks()
    part = "refresh"
    recordBackgroundStep("refresh asked")
    const asked = syncCalendars({
      freshAfterCurrent: true,
      backgroundUntil: until,
    })
    const outcome = await asked
    recordBackgroundStep(`refresh ${outcome.status}`)
    if (outcome.status === "failed" && !isLate()) reportFailure(outcome.reason)
    if (outcome.status !== "events-ready" || !canRefresh()) return
    part = "summary"
    await giveSummaryOnce(asked)
  } catch {
    reportFailure(part)
  }
}

/**
 * Asks the server for the timetable and gives the next classes to the widgets, without a
 * screen. It ends at `until` at the latest, in milliseconds since 1970, and never
 * rejects.
 */
export async function refreshInBackground(until: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      reportFailure("deadline")
      resolve()
    }, until - Date.now())
  })
  await Promise.race([refresh(until), deadline])
  clearTimeout(timer)
}
