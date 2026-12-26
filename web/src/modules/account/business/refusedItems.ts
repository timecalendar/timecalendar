import type { RefusedItem, Refusal } from "@timecalendar/client-core/sync"
import type { MarkedDates } from "./markedDates"

const hasReason = (
  { refused }: RefusedItem,
  ...reasons: readonly Refusal["reason"][]
) => refused.some(({ reason }) => reasons.includes(reason))

/** The only reason that shortening the text solves. */
export const isTooLong = (item: RefusedItem) =>
  hasReason(item, "too_long", "record_too_large")

/**
 * Nothing in this browser sends the mark of a deleted or changed date again. To delete
 * the date on another device too is no advice: until that device has the last changes, it
 * can show another week for it. A date that shows again is like any item. See
 * `refusedDate.test.ts` of `client-core`.
 */
const fullAccount = ({ kind, record }: RefusedItem, dates: MarkedDates) => {
  const { isHidden = true, isReplaced = false } = dates.get(record) ?? {}
  if (kind !== "dateMark") return "refused.accountFull"
  if (isReplaced) return "refused.accountFullChangedDate"
  return isHidden ? "refused.accountFullDate" : "refused.accountFull"
}

/**
 * The key of what to say about it. The account can lack a calendar that this
 * browser still refreshes: it is no longer available only if it `isMissing` here.
 */
export const refusalOf = (
  item: RefusedItem,
  { isMissing, dates }: { isMissing: boolean; dates: MarkedDates },
) => {
  if (isTooLong(item)) return "tooLong.hint"
  if (hasReason(item, "account_full")) return fullAccount(item, dates)
  if (hasReason(item, "too_many_calendars")) return "refused.tooManyCalendars"
  if (hasReason(item, "calendar_not_found") && isMissing)
    return "calendar:missingCalendar.message"
  return "refused.other"
}

/** The key of how many there are. */
export const refusedTitle = (items: readonly RefusedItem[]) =>
  items.every(isTooLong) ? "state.itemsRefused" : "state.itemsNotSynced"
