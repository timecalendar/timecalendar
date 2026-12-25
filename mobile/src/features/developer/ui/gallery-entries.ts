import { isDevVariant } from "@/config/variant"
import {
  availableGalleryEntries,
  buildGalleryEntries,
  type GalleryEntry,
  type GalleryModule,
} from "@/design/gallery"
import * as accountScreen from "@/features/account/ui/account-content.gallery"
import * as accountJoining from "@/features/account/ui/joining/joining.gallery"
import * as accountLeaving from "@/features/account/ui/leaving/leaving.gallery"
import * as accountTrouble from "@/features/account/ui/trouble/trouble.gallery"
import * as repairLink from "@/features/calendar-sources/ui/repair/repair-link.gallery"
import * as examsWithoutClass from "@/features/tasks-hub/ui/exams-without-class.gallery"

export const featureGalleryEntries = buildGalleryEntries([
  examsWithoutClass,
  repairLink,
])

// Screens that no student may see yet: the gallery of the preview app hides them.
const unreleasedModules: readonly GalleryModule[] = [
  accountScreen,
  accountJoining,
  accountLeaving,
  accountTrouble,
]

export const unreleasedGalleryEntries = buildGalleryEntries(unreleasedModules)

export function developerGalleryEntries(): GalleryEntry[] {
  return [
    ...availableGalleryEntries(),
    ...featureGalleryEntries,
    ...(isDevVariant() ? unreleasedGalleryEntries : []),
  ]
}
