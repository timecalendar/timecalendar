// The calendar feature's data sub-barrel: the salvaged pure primitives (the
// overlap engine + the time-grid math), the agenda day-grouping + locale-aware
// display formatter, the domain CalendarEvent, the single events-source seam
// (useCalendarEvents), and the calendar-sync surface (the orchestrator + startup
// trigger).
export {
  type CalendarAccessibilityEntryV1,
  projectCalendarAccessibilityEntries,
} from "./accessibility-projection"
export { type AgendaDay, groupEventsByDay } from "./agenda"
export {
  type CalendarWindowRead,
  type CalendarWindowReader,
  type CalendarWindowSnapshot,
  type CalendarWindowStore,
  type ChunkEntry,
  type ChunkRead,
  createCalendarWindowStore,
  MAX_RESIDENT_CHUNKS,
  type PageEventFilter,
  type PageEvents,
  type PageStatus,
  selectPageEvents,
} from "./calendar-window-store"
export { useCalendarClock } from "./clock"
export {
  addDaysInZone,
  atHourInZone,
  dayKey,
  dayKeyToDate,
  minuteOfDayInZone,
  startOfDayInZone,
  utcDayKey,
  zoneOffsetMinutes,
} from "./day-key"
export {
  type EpochDay,
  epochDayKey,
  epochDayOfInstant,
  epochDayOfKey,
  epochDayStart,
  weekdayOfEpochDay,
  weekStartEpochDay,
} from "./epoch-day"
export {
  CALENDAR_EVENT_REJECTION_REASONS,
  type CalendarEventDecodeResult,
  type CalendarEventRejectionCounts,
  type CalendarEventRejectionReason,
  decodePersonalEventRows,
  decodeSyncedEventRows,
} from "./event-decoder"
export {
  type EventDetails,
  type EventDetailsTag,
  personalRowToEventDetails,
  rowToEventDetails,
  type UseEventDetails,
  useEventDetails,
  useSubjectOccurrenceCount,
} from "./event-details"
export { displayEventTitle } from "./event-title"
export {
  type CalendarEventsSnapshot,
  type CalendarVisibilityFilter,
  type DateRange,
  isShownByUser,
  isVisibleCalendarEvent,
  useCalendarEvents,
  useCalendarEventsSnapshot,
} from "./events"
export {
  EXAM_EVENT_TYPE,
  type ExamOverridesInput,
  type ExamResolution,
  type ExamResolutionSource,
  type ExamSignals,
  findExamKeyword,
  foldExamText,
  hasExamKeyword,
  isExamCalendarEvent,
  isExamEvent,
  isExamType,
  resolveExamCalendarEvent,
  resolveExamStatus,
} from "./exam-detection"
export {
  EMPTY_EXAM_OVERRIDES,
  emptyExamOverrides,
  encodeExamOverrides,
  EXAM_OVERRIDES_KEYS,
  type ExamOverridesLookup,
  type ExamOverridesSet,
  getSubjectExamOverride,
  normalizeExamSubjectKey,
  parseExamOverrides,
  type SubjectExamOverride,
  toExamOverridesLookup,
  withClearedExamSubject,
  withClearedExamUid,
  withDismissedExamSubject,
  withDismissedExamUid,
  withForcedExamSubject,
  withForcedExamUid,
} from "./exam-overrides"
export {
  type ExamOverrideActions,
  useExamOverrideActions,
  useExamOverrides,
} from "./exam-overrides-hooks"
export {
  clearExamBySubject,
  clearExamByUid,
  dismissExamBySubject,
  dismissExamByUid,
  getExamOverrides,
  markExamBySubject,
  markExamByUid,
  restoreExamOverrides,
} from "./exam-overrides-store"
export {
  type AppLocale,
  formatClockTime,
  formatCompactMonthYear,
  formatDayHeaderParts,
  formatDayMonth,
  formatEventDateRange,
  formatFullDateTime,
  formatFullDay,
  formatHourStartLabel,
  formatMonthYear,
  formatNarrowWeekday,
  formatShortDateTime,
  formatTime,
  formatTimeRange,
  resolveLocale,
} from "./format"
export { type HiddenEventFilter, isHiddenByUser } from "./hidden-filter"
export {
  type Interval,
  layoutOverlaps,
  type OverlapIdentity,
  overlapIdentityKey,
  type Placed,
} from "./overlap-layout"
export {
  convertPageIndex,
  pageAnchor,
  pageColumns,
  pageDays,
  type PageIndex,
  pageIndexOfDay,
  pageIndexOfInstant,
  type PageKey,
  pageKey,
  type PageSpace,
  pageStartDay,
} from "./page-index"
export {
  buildPagePresentation,
  createPagePresentationCache,
  type DayHeaderLabelsV1,
  PAGE_PRESENTATION_CACHE_SIZE,
  type PageAllDayTileV1,
  type PageColumnV1,
  type PagePresentationCache,
  pagePresentationCacheKey,
  type PagePresentationEnvironment,
  type PagePresentationV1,
  type PageTileV1,
} from "./page-presentation"
export {
  type PagePresenter,
  type PagePresenterSource,
  presentPage,
  usePagePresenter,
} from "./page-presenter"
export { MOUNTED_PAGE_RADIUS } from "./page-window"
export {
  decodeRouteUid,
  encodeRouteUid,
  eventRoute,
  eventUidFromParam,
  personalEventFormRoute,
} from "./routes"
export {
  type CalendarSyncOptions,
  type CalendarSyncOutcome,
  useStartupSync,
  type UseSyncCalendars,
  useSyncCalendars,
  useSyncedEventRowsInRange,
  useSyncedEvents,
  useSyncedEventsByUids,
} from "./sync"
export {
  planTargetConflicts,
  type TargetConflictComponent,
  type TargetConflictItem,
  type TargetRectangle,
} from "./target-conflicts"
export {
  clampRawOffset,
  clampVerticalOffset,
  clockHourAtFocalPoint,
  DEFAULT_PIXELS_PER_HOUR,
  eventHeight,
  focalPreservingRawOffset,
  FULL_DAY_END_MINUTE,
  FULL_DAY_START_MINUTE,
  fullDayContentHeight,
  fullDayMajorMinutes,
  fullDayMinorMinutes,
  GRID_END_MINUTE,
  GRID_START_MINUTE,
  gridContentHeight,
  hourLabels,
  HOURS_COLUMN_WIDTH,
  isValidPixelsPerHour,
  MAX_PIXELS_PER_HOUR,
  maxVerticalOffset,
  MIN_PIXELS_PER_HOUR,
  MIN_TILE_WIDTH,
  minutePositionTop,
  minuteToPixel,
  type NativeVerticalGeometry,
  NOW_VIEWPORT_FRACTION,
  nowAnchoredRawOffset,
  type NowIndicator,
  nowIndicatorPosition,
  type RawOffsetBounds,
  rawOffsetBounds,
  resolvePixelsPerHour,
  roundToDevicePixel,
  stepPixelsPerHour,
  type TimedViewportBounds,
  usableViewportCenterY,
  usableViewportY,
  ZOOM_PIXELS_PER_HOUR_STEP,
} from "./time-grid"
export {
  classifyTimedEventSupport,
  type TimedEventPlacement,
  type TimedEventSupport,
} from "./timed-support"
export {
  ANDROID_MINIMUM_EVENT_TARGET,
  eventInteractionGeometry,
  eventVisualGeometry,
  IOS_MINIMUM_EVENT_TARGET,
  POINT_MARKER_SIZE,
  type VerticalGeometry,
} from "./timeline-geometry"
export {
  type CalendarTimelineColumnV1,
  type CalendarTimelinePageV1,
  type TimedTileV1,
  type TimelineChecklistProgressV1,
} from "./timeline-presentation"
export {
  type CalendarEvent,
  type CalendarEventIdentityV1,
  type CalendarEventSource,
  type DateOnlyCalendarEventV1,
  type TimedCalendarEventV1,
} from "./types"
export { useCalendarWindow } from "./use-calendar-window"
export {
  type FirstWeekday,
  shiftWeekInZone,
  startOfWeekInZone,
  type WeekColumn,
  weekColumns,
  type WeekDirection,
} from "./week"
export {
  type CalendarTimelineMode,
  normalizeTimelineAnchor,
} from "./week-transition"
export {
  CHUNK_DAYS,
  CHUNK_PREFETCH,
  chunkOfPage,
  type ChunkRange,
  chunkRange,
  type ChunkStart,
  chunkStartOfDay,
  requiredChunks,
} from "./window-chunks"
