/** Every reason of today. The same list as `REFUSAL_REASONS` of client-core. */
export type RefusalReason =
  | "too_long"
  | "invalid"
  | "unknown_field"
  | "unknown_kind"
  | "not_deletable"
  | "incomplete"
  | "calendar_not_found"
  | "too_many_calendars"
  | "account_full"
  | "record_too_large"
