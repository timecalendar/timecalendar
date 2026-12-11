// The home feature's data sub-barrel: the pure "what today holds, what is in
// focus, what comes next" selectors, Home's state model and its day labels.
export {
  formatGapDuration,
  formatHomeDate,
  formatHomeDayHeading,
  formatHomeDayName,
  formatHomeDayParts,
  formatHomeFullDate,
  formatUpdatedAt,
  type HomeGreetingPhase,
  homeGreetingPhase,
  isInLaterWeek,
  isTomorrow,
} from "./format"
export {
  classesRemain,
  type HomeMode,
  homeMode,
  type HomeSyncStatus,
  homeSyncStatus,
  homeUpdatedAt,
  lastTimedEnd,
  latestCalendarUpdate,
  singleSchoolName,
} from "./home-state"
export {
  type AgendaFocus,
  agendaFocus,
  type DayCounts,
  dayCounts,
  eventsForDay,
  FREE_GAP_MIN_MINUTES,
  freeGaps,
  type FinishedSplit,
  NEXT_DAY_PREVIEW_MAX,
  type NextActiveDay,
  nextActiveDay,
  type NextDayPreview,
  nextDayPreview,
  splitDayEvents,
  splitFinished,
} from "./selectors"
export {
  buildHomeTimelineLayout,
  formatEventDuration,
  HOME_TIMELINE_MAX_HOURS,
  HOME_TIMELINE_MIN_TILE_HEIGHT,
  HOME_TIMELINE_PX_PER_HOUR,
  type HomeTimelineLayout,
  type HomeTimelineTile,
} from "./timeline-layout"
export { useExamTypeUids } from "./use-exam-type-uids"
