import {
  cancelClassReminder,
  ensureClassReminderChannel,
  listScheduledClassReminderIds,
  scheduleClassReminder,
} from "./native"
import type { PlannedClassReminder } from "./planner"

// Applies a plan to the OS. The plan ids are content-addressed (fire time +
// title/body fingerprint), so reconciling is a set difference: every pending
// `tc-class-reminder:*` id the plan no longer holds is cancelled (a class that
// moved, was cancelled or hidden, a checklist item that got checked, the
// master switch turned off…), and only the new ids are scheduled. Nothing
// outside the namespace is ever read or touched (FCM, other features).

export interface ClassReminderPort {
  listScheduledIds(): Promise<string[]>
  cancel(identifier: string): Promise<void>
  schedule(reminder: PlannedClassReminder): Promise<void>
  ensureChannel(): Promise<void>
}

export function createNativeClassReminderPort(channelCopy: {
  name: string
  description: string
}): ClassReminderPort {
  return {
    listScheduledIds: listScheduledClassReminderIds,
    cancel: cancelClassReminder,
    schedule: scheduleClassReminder,
    ensureChannel: () => ensureClassReminderChannel(channelCopy),
  }
}

export interface ReconcileResult {
  cancelled: number
  scheduled: number
}

export async function reconcileClassReminders(
  plan: readonly PlannedClassReminder[],
  port: ClassReminderPort,
  now: () => number = Date.now,
): Promise<ReconcileResult> {
  // A plan can be built from a clock that has since moved on (the app stayed
  // open across a reminder). A past date would fire at once on Android and is
  // rejected on iOS, so whatever is due by now is dropped before the diff.
  const cutoff = now()
  const future = plan.filter((reminder) => reminder.fireAt.getTime() > cutoff)
  const wanted = new Set(future.map((reminder) => reminder.id))
  const pending = new Set(await port.listScheduledIds())

  // Cancel the stale ones first so the OS never holds old + new together
  // (iOS's 64-pending limit); the calls inside each phase are independent.
  const stale = [...pending].filter((id) => !wanted.has(id))
  await Promise.all(stale.map((id) => port.cancel(id)))

  const missing = future.filter((reminder) => !pending.has(reminder.id))
  if (missing.length > 0) await port.ensureChannel()
  await Promise.all(missing.map((reminder) => port.schedule(reminder)))
  return { cancelled: stale.length, scheduled: missing.length }
}
