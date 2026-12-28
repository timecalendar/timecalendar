import { rebuildDatabaseFile } from "@/db"
import { resetPendingServerCalendarDeletesState } from "@/features/calendar-sources/data"
import { cancelAllClassReminders } from "@/features/class-reminders/data"
import { clearWatch } from "@/features/watch/data"
import { clearWidgetSnapshot } from "@/features/widgets/data"
import { recordUnknownError } from "@/firebase"
import { overwriteRemovedValues } from "@/storage"

// Calendar mutation/sync state is owned by TanStack Query or component-local
// hooks. The root unmounts those hooks while resetting; QueryClient clearing
// removes the durable mutation state. This explicit participant remains the
// registration point if calendar gains module-scoped state later.
export function resetCalendarRuntimeState(): void {
  resetPendingServerCalendarDeletesState()
}

export { resetNotificationRuntimeState } from "@/features/notifications/data"

/**
 * The OS-held copies of the wiped schedule: the home/lock screen widget
 * snapshot and the scheduled `tc-class-reminder:*` local notifications. Both
 * live outside SQLite and MMKV, so without this a switch leaves the previous
 * backend's classes on the home screen and its reminders armed until the new
 * one syncs. Best-effort and never rejects: a widget host or notification
 * failure must not strand the switch on the recovery screen (the runtimes
 * republish and reconcile from the new, empty schedule after the reload).
 */
export async function resetDeviceScheduleSurfaces(): Promise<void> {
  // It does not wait: the watch can be far.
  clearWatch()
  const results = await Promise.allSettled([
    clearWidgetSnapshot(),
    cancelAllClassReminders(),
  ])
  for (const result of results) {
    if (result.status === "rejected") {
      recordUnknownError(result.reason, "environment/reset-device-surfaces")
    }
  }
}

/** Both files keep what was removed until they are written again. */
export function wipeRemovedText(): void {
  for (const wipe of [rebuildDatabaseFile, overwriteRemovedValues]) {
    try {
      wipe()
    } catch (error) {
      recordUnknownError(error, "environment/wipe-removed-text")
    }
  }
}
