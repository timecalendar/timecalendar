import { Redirect, Stack, useLocalSearchParams } from "expo-router"
import { useTranslation } from "react-i18next"

import { findGalleryEntry, GalleryStoryContent } from "@/design/gallery"
import { isDeveloperSurfaceEnabled } from "@/features/developer/access"

import { useGalleryIndexAnchor } from "./gallery-anchor"
import { developerGalleryEntries } from "./gallery-entries"

export function GalleryStoryScreen() {
  const { t } = useTranslation()
  const { story } = useLocalSearchParams<{ story: string }>()

  const enabled = isDeveloperSurfaceEnabled()
  const entry = enabled
    ? findGalleryEntry(developerGalleryEntries(), story)
    : undefined
  useGalleryIndexAnchor(entry !== undefined)

  if (!enabled) return <Redirect href="/settings" />
  if (!entry) return <Redirect href="/developer/gallery" />

  return (
    <>
      <Stack.Screen options={{ title: t(entry.name) }} />
      <GalleryStoryContent entry={entry} />
    </>
  )
}
