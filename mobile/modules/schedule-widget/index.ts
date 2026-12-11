import { requireOptionalNativeModule } from "expo-modules-core"

// The home/lock screen schedule widgets' native store. iOS writes the snapshot
// to the shared App Group's UserDefaults and reloads every WidgetKit timeline;
// Android writes it to SharedPreferences and redraws every Glance widget. The
// module is optional so Jest (and any runtime without it) degrades to a no-op.
type ScheduleWidgetNativeModule = {
  setSnapshot(json: string): Promise<void>
  clearSnapshot(): Promise<void>
  reloadWidgets(): Promise<void>
}

const nativeModule = (): ScheduleWidgetNativeModule | null =>
  requireOptionalNativeModule<ScheduleWidgetNativeModule>("ScheduleWidget")

/** Stores the serialized widget snapshot and reloads the widgets. */
export async function setSnapshot(json: string): Promise<void> {
  await nativeModule()?.setSnapshot(json)
}

/** Removes the snapshot; the widgets show their "open TimeCalendar" state. */
export async function clearSnapshot(): Promise<void> {
  await nativeModule()?.clearSnapshot()
}

/** Asks the OS to redraw every widget from the stored snapshot. */
export async function reloadWidgets(): Promise<void> {
  await nativeModule()?.reloadWidgets()
}
