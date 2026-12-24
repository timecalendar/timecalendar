import type { RefusedItem } from "@timecalendar/client-core/sync"

/** The only reason that shortening the text solves. */
export const isTooLong = ({ refused }: RefusedItem) =>
  refused.some(
    ({ reason }) => reason === "too_long" || reason === "record_too_large",
  )
