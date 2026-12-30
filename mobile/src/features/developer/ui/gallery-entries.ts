import { isDevVariant } from "@/config/variant"
import {
  availableGalleryEntries,
  buildGalleryEntries,
  type GalleryEntry,
  type GalleryModule,
} from "@/design/gallery"

let cachedFeatureEntries: readonly GalleryEntry[] | undefined
let cachedUnreleasedEntries: readonly GalleryEntry[] | undefined

export function loadFeatureGalleryEntries(): readonly GalleryEntry[] {
  if (cachedFeatureEntries !== undefined) return cachedFeatureEntries
  /* eslint-disable @typescript-eslint/no-require-imports -- lazy gallery fixtures keep cold start free of dev screens */
  cachedFeatureEntries = buildGalleryEntries([
    require("@/features/tasks-hub/ui/exams-without-class.gallery") as GalleryModule,
    require("@/features/calendar-sources/ui/repair/repair-link.gallery") as GalleryModule,
  ])
  /* eslint-enable @typescript-eslint/no-require-imports */
  return cachedFeatureEntries
}

// Screens that no student may see yet: the gallery of the preview app hides them.
export function loadUnreleasedGalleryEntries(): readonly GalleryEntry[] {
  if (cachedUnreleasedEntries !== undefined) return cachedUnreleasedEntries
  /* eslint-disable @typescript-eslint/no-require-imports -- lazy gallery fixtures keep cold start free of dev screens */
  const unreleasedModules: readonly GalleryModule[] = [
    require("@/features/account/ui/account-content.gallery") as GalleryModule,
    require("@/features/account/ui/joining/joining.gallery") as GalleryModule,
    require("@/features/account/ui/leaving/leaving.gallery") as GalleryModule,
    require("@/features/account/ui/trouble/trouble.gallery") as GalleryModule,
  ]
  /* eslint-enable @typescript-eslint/no-require-imports */
  cachedUnreleasedEntries = buildGalleryEntries(unreleasedModules)
  return cachedUnreleasedEntries
}

export function developerGalleryEntries(): GalleryEntry[] {
  return [
    ...availableGalleryEntries(),
    ...loadFeatureGalleryEntries(),
    ...(isDevVariant() ? loadUnreleasedGalleryEntries() : []),
  ]
}
