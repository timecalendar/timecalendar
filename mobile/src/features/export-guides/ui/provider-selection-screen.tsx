import { router, Stack } from "expo-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { RefreshControl, ScrollView, StyleSheet } from "react-native"

import {
  haptics,
  headerScrollProps,
  ListRow,
  ListSection,
  pageBlockStyle,
  pageContentInsets,
  PageIntro,
  RootPage,
  StatusView,
} from "@/design"
import {
  type ExportGuideCatalogue,
  type ExportGuideLoadOutcome,
  type ExportGuideProvider,
  GENERIC_EXPORT_GUIDE_PROVIDER_SLUG,
  getSelectableExportGuideProviders,
  resolveExportGuideProvider,
} from "@/features/export-guides/data"
import {
  useImportDraft,
  useJourneyGateRoute,
} from "@/features/onboarding/draft"
import { useTheme } from "@/theme"

import { GuideBlockingError, GuideProgress } from "./guide-status"
import { ProviderPreview } from "./provider-preview"
import { PROVIDER_PREVIEW_SIZE } from "./provider-preview-size"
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
  // The catch-all guide is not a timetable service a student would recognise,
  // so it sits apart, below the named ones, and stays reachable while the
  // search finds nothing.
  const other = list.providers.find(
    ({ slug }) => slug === GENERIC_EXPORT_GUIDE_PROVIDER_SLUG,
  )
  const named = list.providers.filter((provider) => provider !== other)
  const providers =
    needle.length === 0
      ? named
      : named.filter((provider) => labelMatches(provider.label, needle))
  const noResults =
    needle.length > 0 &&
    providers.length === 0 &&
    (other === undefined || !labelMatches(other.label, needle))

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
          <ScrollView
            {...headerScrollProps(true)}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              layout.laneStyle,
              pageContentInsets("largeTitle"),
            ]}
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
          >
            {needle.length === 0 ? <PageIntro caption={instructions} /> : null}
            {providers.length > 0 ? (
              <ListSection testID="export-guide-providers-named">
                {providers.map((provider) => (
                  <ListRow
                    key={provider.slug}
                    testID={`export-guide-provider-${provider.slug}`}
                    label={provider.label}
                    accessibilityLabel={provider.label}
                    hint={providerHint}
                    leading={{
                      element: (
                        <ProviderPreview
                          provider={provider}
                          testID={`export-guide-provider-${provider.slug}-thumbnail`}
                          onThumbnailError={() => {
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
                      width: PROVIDER_PREVIEW_SIZE.width,
                    }}
                    trailing="chevron"
                    onPress={() => select(provider)}
                  />
                ))}
              </ListSection>
            ) : null}
            {noResults ? (
              <StatusView
                kind="empty"
                presentation="section"
                testID="export-guide-providers-no-results"
                symbol={{ ios: "magnifyingglass", android: "search" }}
                title={t("exportGuide.provider.noResults", {
                  query: query.trim(),
                })}
                announcementKey="noResults"
                style={pageBlockStyle}
              />
            ) : null}
            {other === undefined ? null : (
              <ListSection testID="export-guide-providers-other">
                <ListRow
                  key={other.slug}
                  testID={`export-guide-provider-${other.slug}`}
                  label={other.label}
                  subtitle={t("exportGuide.provider.otherSubtitle")}
                  hint={providerHint}
                  leading={{
                    icon: { ios: "questionmark.circle", android: "help" },
                  }}
                  trailing="chevron"
                  onPress={() => select(other)}
                />
              </ListSection>
            )}
          </ScrollView>
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
})
