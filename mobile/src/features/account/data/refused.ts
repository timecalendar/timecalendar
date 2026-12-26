import type { RefusalReason, RefusedItem } from "@timecalendar/client-core/sync"

import type { MarkedDay } from "@/features/personal-events/data"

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

/**
 * Nothing on this device sends the mark of a deleted or changed date again. To delete
 * the date on another device too is no advice: until that device has the last changes, it
 * can show another week for it. A date that shows again is like any item. See
 * `refusedDate.test.ts` of `client-core`.
 */
function getFullText(
  { kind }: RefusedItem,
  { isHidden, isReplaced }: Pick<MarkedDay, "isHidden" | "isReplaced">,
) {
  if (kind !== "dateMark") return "account.trouble.accountFull"
  if (isReplaced) return "account.trouble.accountFullChangedDate"
  return isHidden
    ? "account.trouble.accountFullDate"
    : "account.trouble.accountFull"
}

/** What the student can do about one item. `marked`: what the mark of a date says. */
export function getRefusedText(
  item: RefusedItem,
  marked: Pick<MarkedDay, "isHidden" | "isReplaced"> = {
    isHidden: true,
    isReplaced: false,
  },
) {
  if (isTooLong(item)) return "account.leaving.refused.tooLong"
  if (isAccountFull(item)) return getFullText(item, marked)
  if (isOneCalendarTooMany(item)) return "account.trouble.tooManyCalendars"
  return "account.trouble.notSynced"
}
