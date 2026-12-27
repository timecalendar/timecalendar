// The calendar-sync data sub-module barrel (ADR 021). No cycle (B-2): this
// sub-module imports the sibling sublayer files by their @/features/calendar/data
// alias path (the ../ ban) — the specific files (types/events), never this barrel
// nor the feature barrel.
export {
  selectSyncedDateOnlyRowsInRange,
  selectSyncedTimedRowsInRange,
  selectSyncedWrongRowsInRange,
  type SyncedEventRowRange,
  useSyncedEventRowsInRange,
  useSyncedEvents,
} from "./hooks"
export { commitSync, replaceAll } from "./repository"
export { useStartupSync } from "./startup"
export {
  type CalendarSyncOptions,
  type CalendarSyncOutcome,
  syncCalendars,
  type UseSyncCalendars,
  useSyncCalendars,
} from "./sync"
export { dtoToRow, rowToCalendarEvent, tryDtoToRow } from "./types"
