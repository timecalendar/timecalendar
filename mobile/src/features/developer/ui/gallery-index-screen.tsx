import { Redirect, Stack } from "expo-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import {
  NativeList,
  NativeListRow,
  NativeListSection,
} from "@/components/chrome"
import { RootPage, StatusView } from "@/design"
import type { GalleryEntry } from "@/design/gallery"
import { isDeveloperSurfaceEnabled } from "@/features/developer/access"

import { developerGalleryEntries } from "./gallery-entries"

type Fixture = Pick<GalleryEntry, "metaId" | "title"> & {
  entries: GalleryEntry[]
}

function groupByFixture(entries: readonly GalleryEntry[]): Fixture[] {
  const fixtures = new Map<string, Fixture>()
  for (const entry of entries) {
    const fixture = fixtures.get(entry.metaId) ?? {
      metaId: entry.metaId,
      title: entry.title,
      entries: [],
    }
    fixture.entries.push(entry)
    fixtures.set(entry.metaId, fixture)
  }
  return [...fixtures.values()]
}

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .trim()
}

export function GalleryIndexScreen() {
  const { t } = useTranslation()
  const [query, setQuery] = useState("")

  if (!isDeveloperSurfaceEnabled()) return <Redirect href="/settings" />

  // A story matches on its own name or its component's title, so "dialog"
  // finds every dialog story and "button" a whole component.
  const needle = normalize(query)
  const matches = (entry: GalleryEntry) =>
    needle === "" ||
    normalize(`${t(entry.title)} ${t(entry.name)}`).includes(needle)
  const galleryFixtures = groupByFixture(
    developerGalleryEntries().filter(matches),
  )

  return (
    <>
      <Stack.Screen options={{ title: t("gallery.title") }} />
      <Stack.SearchBar
        autoCapitalize="none"
        hideWhenScrolling={false}
        placeholder={t("gallery.searchPlaceholder")}
        onChangeText={(event) => setQuery(event.nativeEvent.text)}
        onCancelButtonPress={() => setQuery("")}
        onClose={() => setQuery("")}
      />
      {galleryFixtures.length === 0 ? (
        <RootPage surface="grouped" lane="readable">
          <StatusView
            kind="empty"
            presentation="screen"
            symbol={{ ios: "magnifyingglass", android: "search" }}
            title={t("gallery.noResults")}
            testID="gallery-no-results"
          />
        </RootPage>
      ) : (
        <NativeList>
          {galleryFixtures.map((fixture) => (
            <NativeListSection
              key={fixture.metaId}
              title={t(fixture.title)}
              testID={`gallery-section-${fixture.metaId}`}
            >
              {fixture.entries.map((entry) => (
                <NativeListRow
                  key={entry.id}
                  kind="navigation"
                  label={t(entry.name)}
                  hint={t("gallery.openStory.hint")}
                  href={{
                    pathname: "/developer/gallery/[story]",
                    params: { story: entry.id },
                  }}
                  testID={`gallery-story-${entry.id}`}
                />
              ))}
            </NativeListSection>
          ))}
        </NativeList>
      )}
    </>
  )
}
