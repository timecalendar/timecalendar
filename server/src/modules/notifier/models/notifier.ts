import { EventForChangeDetection } from "modules/calendar-log/models/change-detection/find-event-changes"
import { NotifyOptions } from "modules/firebase/models/notify-options.model"
import { NotificationLocale } from "modules/notification-subscription/models/notification-locale"

export interface FcmNotifierRecipient {
  type: "fcm"
  token: string
}

export type NotifierRecipient = FcmNotifierRecipient

// Wire contract v2: lowercase is canonical.
export type CalendarChangeType = "new" | "edit" | "cancel"

export interface CalendarChangeItem {
  type: CalendarChangeType
  event: EventForChangeDetection
}

// The merged, nbDaysAhead-filtered change set for one subscription — each
// channel implementation formats it its own way.
export interface OnCalendarChangedPayload {
  subscriptionId: string
  calendarIds?: string[]
  changes: CalendarChangeItem[]
  locale: NotificationLocale
  timezone: string
  precomputedPush?: NotifyOptions | null
  /**
   * Contributing `subscriber_calendar_log` row IDs for deterministic BullMQ
   * deduplication across partial bulk-enqueue failures and tx rollbacks.
   */
  outboxRowIds?: string[]
  /**
   * Fixed-width lexicographically sortable ordering key (`outboxUs:logUs`)
   * used to reject stale out-of-order concurrent push deliveries.
   */
  orderingKey?: string
}

export interface OnCalendarChangedData {
  type: "calendar_changed"
  payload: OnCalendarChangedPayload
}

export type NotifiyUserOptionsData = OnCalendarChangedData

export interface NotifyUserOptions {
  recipient: NotifierRecipient
  data: NotifiyUserOptionsData
}
