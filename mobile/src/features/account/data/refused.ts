import type { RefusalReason, RefusedItem } from "@timecalendar/client-core/sync"

/** Shortening the item is enough. */
export const isTooLong = ({ refused }: RefusedItem) =>
  refused.length > 0 &&
  refused.every(
    ({ reason }) => reason === "too_long" || reason === "record_too_large",
  )

/**
 * The student can do nothing about a kind that our server does not take yet: it
 * is sent again once the server knows it.
 */
export const isForStudent = ({ refused }: RefusedItem) =>
  refused.some(({ reason }) => reason !== "unknown_kind")

const hasReason =
  (wanted: RefusalReason) =>
  ({ refused }: RefusedItem) =>
    refused.some(({ reason }) => reason === wanted)
const isAccountFull = hasReason("account_full")
const isOneCalendarTooMany = hasReason("too_many_calendars")

/** What the student can do about one item. */
export function getRefusedText(item: RefusedItem) {
  if (isTooLong(item)) return "account.leaving.refused.tooLong"
  if (isAccountFull(item)) return "account.trouble.accountFull"
  if (isOneCalendarTooMany(item)) return "account.trouble.tooManyCalendars"
  return "account.trouble.notSynced"
}
