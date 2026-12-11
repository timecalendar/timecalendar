// The home feature's data sub-barrel: the pure "what today holds, what is in
// focus, what comes next" selectors, Home's state model and its day labels.
export {
  formatEventStartDay,
  formatHomeDate,
  formatHomeDayParts,
  formatUpdatedAt,
} from "./format"
export {
  type HomeMode,
  homeMode,
  type HomeSyncStatus,
  homeSyncStatus,
  latestCalendarUpdate,
} from "./home-state"
export {
  type AgendaFocus,
  agendaFocus,
  type DayCounts,
  dayCounts,
  eventsForDay,
  type FinishedSplit,
  type NextActiveDay,
  nextActiveDay,
  splitDayEvents,
  splitFinished,
} from "./selectors"
