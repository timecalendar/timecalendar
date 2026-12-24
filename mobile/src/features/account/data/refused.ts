import type { RefusedItem } from "@timecalendar/client-core/sync"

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
