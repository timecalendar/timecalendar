// The widgets feature's data sub-barrel: the pure snapshot builder, the
// debounced publisher and the app-lifetime sync hook that feeds the native
// home/lock screen widgets (modules/schedule-widget).
export { useExamEventUids } from "./exam-uids"
export {
  createWidgetSnapshotPublisher,
  WIDGET_PUBLISH_DEBOUNCE_MS,
  type WidgetSnapshotPublisher,
  type WidgetSnapshotSink,
} from "./publisher"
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
