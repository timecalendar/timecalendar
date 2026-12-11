import { TasksAndExamsSectionUI } from "./TasksAndExamsSectionUI"
import { TodayAndAlertsSectionUI } from "./TodayAndAlertsSectionUI"
import { WeekFeatureSectionUI } from "./WeekFeatureSectionUI"

/**
 * Open paper copy paired with punchy color plates strictly behind the visuals,
 * using a distinct layout at every beat (wide Week -> 2-up Today + Lock-Screen
 * Notifications -> wide 3-part Tasks & Exams).
 */
export function FeatureSectionsUI() {
  return (
    <>
      <WeekFeatureSectionUI />
      <TodayAndAlertsSectionUI />
      <TasksAndExamsSectionUI />
    </>
  )
}
