// The local Expo module is CNG-owned outside src; this is its only application edge.

import { isRemovingData } from "@/config/data-removal"

// eslint-disable-next-line no-restricted-imports
import { setSnapshot as setNativeSnapshot } from "../../../../modules/schedule-widget"

// eslint-disable-next-line no-restricted-imports
export {
  clearSnapshot,
  reloadWidgets,
} from "../../../../modules/schedule-widget"

export async function setSnapshot(json: string): Promise<void> {
  // A refresh that ends after the student removed the data.
  if (isRemovingData()) return
  await setNativeSnapshot(json)
}
