// The local Expo module is CNG-owned outside src; this is its only application edge.

import { isRemovingData } from "@/config/data-removal"
import { remove, STORAGE_KEYS } from "@/storage"

// eslint-disable-next-line no-restricted-imports
import {
  clearSnapshot as clearNativeSnapshot,
  setSnapshot as setNativeSnapshot,
} from "../../../../modules/schedule-widget"

// eslint-disable-next-line no-restricted-imports
export { reloadWidgets } from "../../../../modules/schedule-widget"

export async function clearSnapshot(): Promise<void> {
  try {
    remove(STORAGE_KEYS.widgetLastPublishedKey)
  } catch {
    // Best-effort clear; never blocks native widget clearing.
  }
  await clearNativeSnapshot()
}

export async function setSnapshot(json: string): Promise<void> {
  // A refresh that ends after the student removed the data.
  if (isRemovingData()) return
  await setNativeSnapshot(json)
}
