import { isDevVariant } from "@/config/variant"
import {
  availableGalleryEntries,
  buildGalleryEntries,
  type GalleryEntry,
  type GalleryModule,
} from "@/design/gallery"
import * as accountScreen from "@/features/account/ui/account-content.gallery"
import * as accountJoining from "@/features/account/ui/joining/joining.gallery"

// Screens that no student may see yet: the gallery of the preview app hides them.
const unreleasedModules: readonly GalleryModule[] = [
  accountScreen,
  accountJoining,
]

export const unreleasedGalleryEntries = buildGalleryEntries(unreleasedModules)

export function developerGalleryEntries(): GalleryEntry[] {
  return [
    ...availableGalleryEntries(),
    ...(isDevVariant() ? unreleasedGalleryEntries : []),
  ]
}
