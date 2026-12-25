import type { RefusedItem, Refusal } from "@timecalendar/client-core/sync"

const hasReason = (
  { refused }: RefusedItem,
  ...reasons: readonly Refusal["reason"][]
) => refused.some(({ reason }) => reasons.includes(reason))

/** The only reason that shortening the text solves. */
export const isTooLong = (item: RefusedItem) =>
  hasReason(item, "too_long", "record_too_large")

/**
 * The key of what to say about it. The account can lack a calendar that this
 * browser still refreshes: it is no longer available only if it `isMissing` here.
 */
export const refusalOf = (item: RefusedItem, isMissing: boolean) => {
  if (isTooLong(item)) return "tooLong.hint"
  if (hasReason(item, "account_full")) return "refused.accountFull"
  if (hasReason(item, "too_many_calendars")) return "refused.tooManyCalendars"
  if (hasReason(item, "calendar_not_found") && isMissing)
    return "calendar:missingCalendar.message"
  return "refused.other"
}

/** The key of how many there are. */
export const refusedTitle = (items: readonly RefusedItem[]) =>
  items.every(isTooLong) ? "state.itemsRefused" : "state.itemsNotSynced"
