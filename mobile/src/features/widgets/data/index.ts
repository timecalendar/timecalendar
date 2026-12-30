// The widgets feature's data sub-barrel: the pure snapshot builder, the
// debounced publisher and the app-lifetime sync hook that feeds the native
// home/lock screen widgets (modules/schedule-widget).
export { readExamEventUids, useExamEventUids } from "./exam-uids"
// The reset path (environment switch): drops the stored snapshot so no home or
// lock screen widget keeps drawing the previous backend's classes.
export {
  clearSnapshot as clearWidgetSnapshot,
  setSnapshot as setWidgetSnapshot,
} from "./native-bridge"
export {
  createWidgetSnapshotPublisher,
  WIDGET_PUBLISH_DEBOUNCE_MS,
  type WidgetSnapshotPublisher,
  type WidgetSnapshotSink,
} from "./publisher"
export { readWidgetSnapshot } from "./read-snapshot"
export {
  createSharedTimetableSnapshot,
  describeEvent,
  type EventDescription,
  type EventMarks,
  readShownEvents,
  type SharedTimetableSnapshot,
} from "./shown-events"
export {
  buildWidgetSnapshot,
  type BuildWidgetSnapshotInput,
  selectWidgetEvents,
  WIDGET_SNAPSHOT_EVENT_LIMIT,
  WIDGET_SNAPSHOT_HORIZON_DAYS,
  WIDGET_SNAPSHOT_VERSION,
  widgetSnapshotContentKey,
  type WidgetEventKind,
  type WidgetSnapshotEventV1,
  type WidgetSnapshotV1,
} from "./snapshot"
export {
  useWidgetSnapshotSync,
  widgetEventPath,
} from "./use-widget-snapshot-sync"
