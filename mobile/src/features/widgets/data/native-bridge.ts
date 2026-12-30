// The local Expo module is CNG-owned outside src; this is its only application edge.

import { isRemovingData } from "@/config/data-removal"
import { remove, setString, STORAGE_KEYS } from "@/storage"

// eslint-disable-next-line no-restricted-imports
import {
  clearSnapshot as clearNativeSnapshot,
  setSnapshot as setNativeSnapshot,
} from "../../../../modules/schedule-widget"
import { type WidgetSnapshotV1, widgetSnapshotContentKey } from "./snapshot"

// eslint-disable-next-line no-restricted-imports
export { reloadWidgets } from "../../../../modules/schedule-widget"

const contentKeyOfJson = (json: string): string | null => {
  try {
    const parsed: unknown = JSON.parse(json)
    if (typeof parsed !== "object" || parsed === null) return null
    return widgetSnapshotContentKey(parsed as WidgetSnapshotV1)
  } catch {
    return null
  }
}

export async function clearSnapshot(): Promise<void> {
  try {
    remove(STORAGE_KEYS.widgetLastPublishedKey)
  } catch {
    // Best-effort clear; never blocks native widget clearing.
  }
  await clearNativeSnapshot()
}

export async function setSnapshot(
  json: string,
  contentKey?: string,
): Promise<void> {
  // A refresh that ends after the student removed the data.
  if (isRemovingData()) return
  await setNativeSnapshot(json)
  const key = contentKey ?? contentKeyOfJson(json)
  if (key !== null) {
    try {
      setString(STORAGE_KEYS.widgetLastPublishedKey, key)
    } catch {
      // Best-effort dedupe key; never fails snapshot publication.
    }
  }
}
