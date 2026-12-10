import { router, Stack } from "expo-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { FlatList, RefreshControl, StyleSheet } from "react-native"

import {
  haptics,
  ListRow,
  listRowPosition,
  PageIntro,
  RootPage,
  StatusView,
  Thumbnail,
} from "@/design"
import {
  type ExportGuideCatalogue,
  type ExportGuideLoadOutcome,
  type ExportGuideProvider,
  getSelectableExportGuideProviders,
  resolveExportGuideProvider,
} from "@/features/export-guides/data"
import {
  useImportDraft,
  useJourneyGateRoute,
} from "@/features/onboarding/draft"
import { Spacing, ThumbnailSize, useTheme } from "@/theme"

import { GuideBlockingError, GuideProgress } from "./guide-status"
import { emitExportGuideEvent } from "./telemetry"
import { useExportGuideLoad } from "./use-export-guide-load"

// Accent- and case-insensitive, so "ecole" finds "École Directe".
const fold = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()

// A substring match on the folded label (a string search, not a list lookup).
const labelMatches = (label: string, needle: string): boolean =>
  fold(label).includes(needle)

type ProviderList = Readonly<{
  catalogue: ExportGuideCatalogue
  providers: readonly ExportGuideProvider[]
}>

export default function ProviderSelectionScreen() {
  const { t } = useTranslation()
  const theme = useTheme()
  const { state, dispatch } = useImportDraft()
  const legal = useJourneyGateRoute(state, "providers")
  const [query, setQuery] = useState("")
  // The list on screen while a pull-to-refresh reloads the catalogue: the
  // journey is "resolving" meanwhile, and the student keeps the rows they had.
  const [refreshing, setRefreshing] = useState<ProviderList | null>(null)

  const onCatalogue = (
    outcome: Exclude<ExportGuideLoadOutcome, { source: "none" }>,
  ) => {
    dispatch({
      type: "show-provider-selection",
      locale: outcome.catalogue.locale,
      catalogue: outcome.catalogue,
      providers: getSelectableExportGuideProviders(outcome.catalogue),
      draftRevision: state.draftRevision,
    })
  }
  const { busy, load, retry } = useExportGuideLoad({
    state,
    dispatch,
    selector: { kind: "active" },
    onCatalogue,
  })

  useEffect(() => {
    if (state.phase === "draft" && state.draft.institution.kind === "unlisted")
      load()
  }, [load, state])

  if (!legal) return null
  const header = (
    <Stack.Screen options={{ title: t("exportGuide.provider.headerTitle") }} />
  )
  if (state.phase === "blocked") {
    return (
      <>
        {header}
        <GuideBlockingError retry={retry} busy={busy} />
      </>
    )
  }
  const live: ProviderList | null =
    state.phase === "selecting-provider"
      ? { catalogue: state.catalogue, providers: state.providers }
      : (state.phase === "guide" || state.phase === "completed") &&
          state.selectionCatalogue !== undefined &&
          state.selectionProviders !== undefined
        ? {
            catalogue: state.selectionCatalogue,
            providers: state.selectionProviders,
          }
        : null
  const list = live ?? refreshing
  if (list === null)
    return (
      <>
        {header}
        <GuideProgress />
      </>
    )

  const { catalogue } = list
  const instructions = t("exportGuide.provider.instructions")
  const providerHint = t("exportGuide.provider.hint")
  const needle = fold(query)
  const providers =
    needle.length === 0
      ? list.providers
      : list.providers.filter((provider) =>
          labelMatches(provider.label, needle),
        )

  const refresh = () => {
    haptics.selection()
    setRefreshing(list)
    void Promise.resolve(load()).finally(() => setRefreshing(null))
  }

  const select = (provider: ExportGuideProvider) => {
    // A row tapped mid-refresh would race the reload's own provider list.
    if (refreshing !== null) return
    const resolution = resolveExportGuideProvider(catalogue, provider.slug)
    emitExportGuideEvent({
      name: "export_guide_provider_resolved",
      params: {
        requested_provider: provider.slug,
        resolved_provider: resolution.snapshot.providerSlug,
        reason: resolution.reason,
        catalogue_version: resolution.snapshot.catalogueVersion,
      },
    })
    dispatch({
      type: "start-guide",
      snapshot: resolution.snapshot,
      draftRevision: state.draftRevision,
    })
    router.push("/onboarding/export-guide/0")
  }

  return (
    <>
      {header}
      <Stack.SearchBar
        autoCapitalize="none"
        hideWhenScrolling={false}
        placeholder={t("exportGuide.provider.searchPlaceholder")}
        onChangeText={(event) => setQuery(event.nativeEvent.text)}
        onCancelButtonPress={() => setQuery("")}
        onClose={() => setQuery("")}
      />
      <RootPage
        surface="grouped"
        scrollsUnderHeader
        lane="readable"
        testID="export-guide-providers"
        style={styles.fill}
      >
        {(layout) => (
          <FlatList
            contentInsetAdjustmentBehavior="automatic"
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            data={providers}
            keyExtractor={(provider) => provider.slug}
            contentContainerStyle={[layout.laneStyle, styles.content]}
            accessibilityLabel={instructions}
            refreshControl={
              <RefreshControl
                testID="export-guide-providers-refresh"
                refreshing={refreshing !== null}
                onRefresh={refresh}
                tintColor={theme.primary}
                colors={[theme.primary]}
                accessibilityLabel={t("exportGuide.provider.refreshLabel")}
              />
            }
            ListHeaderComponent={
              needle.length === 0 ? (
                <PageIntro caption={instructions} style={styles.intro} />
              ) : undefined
            }
            ListEmptyComponent={
              <StatusView
                kind="empty"
                presentation="section"
                testID="export-guide-providers-no-results"
                symbol={{ ios: "magnifyingglass", android: "search" }}
                title={t("exportGuide.provider.noResults", {
                  query: query.trim(),
                })}
                announcementKey="noResults"
              />
            }
            renderItem={({ item: provider, index }) => (
              <ListRow
                testID={`export-guide-provider-${provider.slug}`}
                label={provider.label}
                accessibilityLabel={provider.label}
                hint={providerHint}
                leading={{
                  element: (
                    // A missing or broken logo falls back to the provider's
                    // monogram inside the same tile, never to a text notice.
                    <Thumbnail
                      source={{ light: provider.thumbnail?.url }}
                      size="large"
                      monogram={provider.label.trim().charAt(0).toUpperCase()}
                      testID={`export-guide-provider-${provider.slug}-thumbnail`}
                      onError={() => {
                        emitExportGuideEvent({
                          name: "export_guide_image_failed",
                          params: {
                            provider_slug: provider.slug,
                            image_role: "thumbnail",
                            failure: "load",
                          },
                        })
                      }}
                    />
                  ),
                  width: ThumbnailSize.large,
                }}
                position={listRowPosition(index, providers.length)}
                trailing="chevron"
                onPress={() => select(provider)}
              />
            )}
          />
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingVertical: Spacing.four },
  intro: { marginBottom: Spacing.three },
})
