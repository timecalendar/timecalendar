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
 * The date shows no more in this browser, so nothing here can send it again. The account
 * gets it from another device, where it still shows. See `refusedDate.test.ts` of
 * `client-core`.
 */
const isRemovedDate = ({ kind, record }: RefusedItem, dates: MarkedDates) => {
  const { isHidden = true, isReplaced = false } = dates.get(record) ?? {}
  return kind === "dateMark" && isHidden && !isReplaced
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
  if (hasReason(item, "account_full"))
    return isRemovedDate(item, dates)
      ? "refused.accountFullDate"
      : "refused.accountFull"
  if (hasReason(item, "too_many_calendars")) return "refused.tooManyCalendars"
  if (hasReason(item, "calendar_not_found") && isMissing)
    return "calendar:missingCalendar.message"
  return "refused.other"
}

/** The key of how many there are. */
export const refusedTitle = (items: readonly RefusedItem[]) =>
  items.every(isTooLong) ? "state.itemsRefused" : "state.itemsNotSynced"
