import { legacyMigrationRepository } from "@/db"
import { runMigrations } from "@/db/migrate"
import { startClassMarks } from "@/features/class-marks/data"
import { saveTaskOwnersAtStart } from "@/features/event-checklists/data"
import { createBootstrapStage } from "@/features/legacy-migration/data/bootstrap"
import { runLegacyMigration } from "@/features/legacy-migration/data/runtime"
import {
  prepareNotificationUpgrade,
  finishNotificationUpgrade,
} from "@/features/notifications/data/upgrade"

// The first steps of the app. The root screen and a message that comes in the background
// share them: each step runs once, whoever asks first.

export const initializeSchema = createBootstrapStage(async () => {
  await runMigrations()
  // Before anything can replace the timetable: a task of the old app takes a copy of
  // its class as soon as that class is there.
  saveTaskOwnersAtStart()
})

/** For the screens only: it waits until the student opens the app. */
export const importStudentData = createBootstrapStage(async () => {
  // Inspect the old store before Flutter can write its hidden default.
  prepareNotificationUpgrade(legacyMigrationRepository.getRun)
  const run = await runLegacyMigration()
  finishNotificationUpgrade(run)
  // After the old app, whose hidden classes arrive as a text, and before the first
  // screen: it never shows a hidden class.
  startClassMarks()
})
