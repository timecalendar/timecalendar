import { Platform } from "react-native"

import { loadGalleryModules } from "./registry"
import { buildGalleryEntries, isGalleryEntryAvailable } from "./stories"
import type { GalleryEntry } from "./types"

export { buildGalleryEntries, findGalleryEntry } from "./stories"
export { GalleryStoryContent } from "./story-content"
export type {
  GalleryEntry,
  GalleryKey,
  GalleryMeta,
  GalleryModule,
  GalleryPlatform,
  GalleryStory,
} from "./types"

let cachedEntries: readonly GalleryEntry[] | undefined

export function getGalleryEntries(): readonly GalleryEntry[] {
  cachedEntries ??= buildGalleryEntries(loadGalleryModules())
  return cachedEntries
}

export function availableGalleryEntries(): GalleryEntry[] {
  return getGalleryEntries().filter((entry) =>
    isGalleryEntryAvailable(entry, Platform.OS),
  )
}
