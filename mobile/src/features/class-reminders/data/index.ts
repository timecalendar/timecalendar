// The class-reminders data sub-barrel: the opt-in prefs (MMKV, total parser),
// the pure planner, the namespaced scheduler, and the two root-layout runtime
// hooks (reconciliation + tap routing). Only this sublayer touches @/storage,
// @/db and expo-notifications (B-1).
export { isExamEvent, looksLikeExam } from "./exam"
export {
  CLASS_REMINDER_CHANNEL_ID,
  clearNotificationTray,
  isClassReminderId,
  parseClassReminderPayload,
} from "./native"
export {
  CHECKLIST_LEAD_MINUTES,
  type ChecklistItemSummary,
  CLASS_REMINDER_HORIZON_DAYS,
  CLASS_REMINDER_ID_PREFIX,
  CLASS_REMINDER_MAX_NOTIFICATIONS,
  type ClassReminderKind,
  type ClassReminderTarget,
  EVERY_CLASS_LEAD_MINUTES,
  EXAM_LEAD_MINUTES,
  formatReminderDuration,
  type PlanClassRemindersInput,
  planClassReminders,
  type PlannedClassReminder,
  POST_GAP_LEAD_MINUTES,
  POST_GAP_MIN_BREAK_MINUTES,
} from "./planner"
export {
  getClassReminderPrefs,
  updateClassReminderPrefs,
  useClassReminderPrefs,
} from "./prefs"
export {
  cancelAllClassReminders,
  resetClassReminderRuntimeState,
  settleClassReminderRuntime,
  useClassReminderTapRouting,
  useClassRemindersDisabledSync,
  useClassRemindersSync,
} from "./runtime"
export {
  type ClassReminderPort,
  reconcileClassReminders,
  type ReconcileResult,
} from "./scheduler"
export {
  CLASS_REMINDER_DEFAULTS,
  CLASS_REMINDER_LEAD_MINUTES,
  CLASS_REMINDER_PREFS_KEY,
  type ClassReminderLeadMinutes,
  type ClassReminderPrefs,
  type ClassReminderToggle,
  parseClassReminderPrefs,
} from "./types"
