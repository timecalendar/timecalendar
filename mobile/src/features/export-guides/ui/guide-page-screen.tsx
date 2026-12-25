import { router, Stack, useIsFocused, useLocalSearchParams } from "expo-router"
import {
  type ComponentRef,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react"
import { useTranslation } from "react-i18next"
import {
  AccessibilityInfo,
  findNodeHandle,
  ScrollView,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"
import PagerView from "react-native-pager-view"

import { Button, haptics, RootPage, ThemedText } from "@/design"
import {
  type ExportGuideLoadOutcome,
  type ExportGuidePage,
  type ExportGuideSelector,
  exportGuideVariants,
  resolveExportGuideProvider,
} from "@/features/export-guides/data"
import {
  earliestLegalRoute,
  type ImportJourneyAction,
  type ImportJourneyState,
  useImportDraft,
} from "@/features/onboarding/draft"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import { Motion, Radii, Spacing, useTheme } from "@/theme"

import { ExportGuideImage } from "./export-guide-image"
import { GuideScreenChoice } from "./guide-screen-choice"
import { GuideBlockingError, GuideProgress } from "./guide-status"
import { exportGuideLocale, useExportGuideLoad } from "./use-export-guide-load"

type FocusTargets = (ComponentRef<typeof View> | null)[]

const parsePageIndex = (
  value: string | string[] | undefined,
): number | null => {
  const raw = Array.isArray(value) ? value[0] : value
  if (raw === undefined || !/^(0|[1-9]\d*)$/.test(raw)) return null
  const parsed = Number(raw)
  return Number.isSafeInteger(parsed) ? parsed : null
}

type ActiveGuideState = Extract<
  ImportJourneyState,
  { phase: "guide" | "completed" }
>

function guideRequest(state: ImportJourneyState): {
  selector: ExportGuideSelector | null
  requestedProvider: string | null
} {
  if (state.phase === "empty" || state.draft.institution.kind !== "listed") {
    return { selector: null, requestedProvider: null }
  }
  const { exportGuide } = state.draft.institution.school
  return {
    selector: { kind: "exact", catalogueVersion: exportGuide.catalogueVersion },
    requestedProvider: exportGuide.providerSlug,
  }
}

function validGuidePage(
  state: ActiveGuideState | null,
  pageIndex: number | null,
): GuidePlace | null {
  return state !== null &&
    pageIndex !== null &&
    pageIndex < state.snapshot.pages.length &&
    pageIndex <= state.visitedThrough
    ? { state, pageIndex }
    : null
}

type GuidePlace = { state: ActiveGuideState; pageIndex: number }

/**
 * One screen owns the whole guide: the route's `[pageIndex]` is only the entry
 * page (a deep link or a restored stack still opens on it), and Next or a swipe
 * pages the pager in place instead of pushing a screen per step. The place is
 * keyed on the pinned snapshot, so a new snapshot (another provider, or another
 * language, which revises the draft) starts again from the entry page.
 */
function useGuidePaging(
  entryPage: GuidePlace | null,
  dispatch: (action: ImportJourneyAction) => void,
) {
  const [paged, setPaged] = useState<{ key: string; index: number } | null>(
    null,
  )
  const snapshotKey =
    entryPage === null
      ? null
      : `${entryPage.state.draftRevision}:${entryPage.state.snapshot.providerSlug}`
  const shownPage =
    entryPage === null || paged === null || paged.key !== snapshotKey
      ? entryPage
      : {
          state: entryPage.state,
          pageIndex: Math.min(
            paged.index,
            entryPage.state.snapshot.pages.length - 1,
          ),
        }

  const selectPage = (position: number) => {
    if (shownPage === null || snapshotKey === null) return
    if (position === shownPage.pageIndex) return
    const current = shownPage.state
    // A forward swipe is a visit, exactly like Next: the journey only unlocks
    // the page after the furthest one seen, one page at a time.
    if (current.phase === "guide") {
      for (
        let index = current.visitedThrough + 1;
        index <= position;
        index += 1
      ) {
        dispatch({ type: "visit-page", pageIndex: index })
      }
    }
    haptics.selection()
    setPaged({ key: snapshotKey, index: position })
  }

  // The guide picked next starts at its first page, even the same one.
  const askOtherScreen = () => {
    setPaged(null)
    dispatch({ type: "ask-guide-screen" })
  }

  return { snapshotKey, shownPage, selectPage, askOtherScreen }
}

/**
 * The view event and the accessibility-focus move are keyed on stable
 * primitives, gated on focus and deduplicated: one of each per page shown,
 * never re-fired by a journey-state change on the same page nor while a pushed
 * screen (manual import) covers the guide (G3-M17). Losing focus re-arms it, and
 * so does the question of which screen it is: returning to the guide is a new
 * view.
 */
function useGuidePageFocus(
  snapshotKey: string | null,
  viewedPageIndex: number | undefined,
) {
  const focusTargets = useRef<FocusTargets>([])
  const isFocused = useIsFocused()
  const lastViewedKey = useRef<string | null>(null)
  useEffect(() => {
    if (!isFocused || snapshotKey === null || viewedPageIndex === undefined) {
      lastViewedKey.current = null
      return
    }
    const key = `${snapshotKey}:${viewedPageIndex}`
    if (lastViewedKey.current === key) return
    lastViewedKey.current = key
    const handle = findNodeHandle(focusTargets.current[viewedPageIndex] ?? null)
    if (handle != null) AccessibilityInfo.setAccessibilityFocus(handle)
  }, [isFocused, snapshotKey, viewedPageIndex])
  return focusTargets
}

/**
 * The guide of the journey and the page the route opens. It loads the guide of
 * a listed school, and leaves for the right screen when there is none to show.
 */
function useGuideEntry() {
  const { i18n } = useTranslation()
  const params = useLocalSearchParams<{ pageIndex?: string | string[] }>()
  const pageIndex = parsePageIndex(params.pageIndex)
  const { state, dispatch } = useImportDraft()

  const { selector, requestedProvider } = guideRequest(state)
  const loadsPageZero =
    pageIndex === 0 &&
    state.phase === "draft" &&
    requestedProvider !== null &&
    earliestLegalRoute(state) === "/onboarding/export-guide/0"

  const onCatalogue = (
    outcome: Exclude<ExportGuideLoadOutcome, { source: "none" }>,
  ) => {
    if (requestedProvider === null) return
    const resolution = resolveExportGuideProvider(
      outcome.catalogue,
      requestedProvider,
    )
    dispatch({
      type: "start-guide",
      snapshot: resolution.snapshot,
      variants: exportGuideVariants(
        outcome.catalogue,
        resolution.snapshot.providerSlug,
      ),
      draftRevision: state.draftRevision,
    })
  }
  const { busy, load, retry } = useExportGuideLoad({
    state,
    dispatch,
    selector,
    onCatalogue,
  })

  useEffect(() => {
    if (loadsPageZero) load()
  }, [load, loadsPageZero])

  const snapshotState =
    state.phase === "guide" || state.phase === "completed" ? state : null
  const validPage = validGuidePage(snapshotState, pageIndex)
  const onValidPage = validPage !== null

  useEffect(() => {
    if (
      snapshotState !== null &&
      snapshotState.snapshot.locale !==
        exportGuideLocale(i18n.resolvedLanguage ?? i18n.language)
    ) {
      dispatch({ type: "invalidate-guide" })
    }
  }, [dispatch, i18n.language, i18n.resolvedLanguage, snapshotState])

  useEffect(() => {
    if (state.phase === "resolving" || state.phase === "blocked") return
    if (loadsPageZero || onValidPage) return
    const target = earliestLegalRoute(state)
    if (target !== `/onboarding/export-guide/${pageIndex ?? "invalid"}`) {
      router.replace(target)
    }
  }, [loadsPageZero, onValidPage, pageIndex, state])

  return {
    validPage,
    isBlocked: state.phase === "blocked",
    dispatch,
    busy,
    retry,
  }
}

export default function GuidePageScreen() {
  const { t } = useTranslation()
  const { validPage, isBlocked, dispatch, busy, retry } = useGuideEntry()
  const { snapshotKey, shownPage, selectPage, askOtherScreen } = useGuidePaging(
    validPage,
    dispatch,
  )
  const asking = shownPage?.state.variants?.asking === true
  const focusTargets = useGuidePageFocus(
    snapshotKey,
    asking ? undefined : shownPage?.pageIndex,
  )

  return (
    <>
      <Stack.Screen
        options={
          shownPage === null || asking
            ? { title: t("exportGuide.page.title") }
            : {
                title:
                  shownPage.state.snapshot.pages[shownPage.pageIndex]!.title,
              }
        }
      />
      {isBlocked ? (
        <GuideBlockingError retry={retry} busy={busy} />
      ) : shownPage === null ? (
        <GuideProgress />
      ) : asking ? (
        <GuideScreenChoice
          providerSlug={shownPage.state.snapshot.providerSlug}
          onChoose={(providerSlug) =>
            dispatch({ type: "choose-guide-screen", providerSlug })
          }
        />
      ) : (
        <GuidePager
          key={snapshotKey}
          state={shownPage.state}
          pageIndex={shownPage.pageIndex}
          focusTargets={focusTargets}
          dispatch={dispatch}
          onPageSelected={selectPage}
          onOtherScreen={shownPage.state.variants ? askOtherScreen : undefined}
        />
      )}
    </>
  )
}

function GuidePager({
  state,
  pageIndex,
  focusTargets,
  dispatch,
  onPageSelected,
  onOtherScreen,
}: {
  state: ActiveGuideState
  pageIndex: number
  focusTargets: RefObject<FocusTargets>
  dispatch: (action: ImportJourneyAction) => void
  onPageSelected: (position: number) => void
  /** Set when another guide has the same name. */
  onOtherScreen: (() => void) | undefined
}) {
  const { t } = useTranslation()
  const pager = useRef<PagerView>(null)
  const reduceMotion = useReducedMotion()
  // The page the pager opened on: every later change moves the native pager
  // itself (a swipe or setPage), so a new prop must not jump it back.
  const [initialPage] = useState(pageIndex)
  const { pages } = state.snapshot
  const total = pages.length
  const last = pageIndex === total - 1

  const next = () => {
    if (!last) {
      if (reduceMotion === true) {
        pager.current?.setPageWithoutAnimation(pageIndex + 1)
      } else {
        pager.current?.setPage(pageIndex + 1)
      }
      return
    }
    if (state.phase === "guide") {
      dispatch({ type: "complete-guide", pageIndex })
    }
    haptics.success()
    router.push("/onboarding/import")
  }

  return (
    <RootPage testID="export-guide-page" lane="readable" style={styles.fill}>
      {({ laneStyle }) => (
        <>
          <PagerView
            ref={pager}
            testID="export-guide-pager"
            style={styles.fill}
            initialPage={initialPage}
            offscreenPageLimit={1}
            onPageSelected={(event) =>
              onPageSelected(event.nativeEvent.position)
            }
          >
            {pages.map((page, index) => (
              <View
                // Pages have no id; their own text names them within one
                // pinned snapshot, which never reorders.
                key={`${page.title}\n${page.description}`}
                collapsable={false}
                style={styles.fill}
              >
                <GuidePageBody
                  state={state}
                  page={page}
                  index={index}
                  current={index === pageIndex}
                  laneStyle={laneStyle}
                  onOtherScreen={onOtherScreen}
                  focusTarget={(node) => {
                    focusTargets.current[index] = node
                  }}
                />
              </View>
            ))}
          </PagerView>
          <View testID="export-guide-footer" style={[laneStyle, styles.footer]}>
            {total > 1 ? <PageDots current={pageIndex} total={total} /> : null}
            <Button
              variant="filled"
              size="large"
              testID="export-guide-next"
              label={last ? t("exportGuide.finish") : t("exportGuide.next")}
              onPress={next}
            />
          </View>
        </>
      )}
    </RootPage>
  )
}

// The canonical test IDs belong to the page on screen; the neighbours the
// pager keeps mounted carry their index.
const pageTestID = (name: string, index: number, current: boolean) =>
  current ? `export-guide-${name}` : `export-guide-${name}-${index}`

function GuidePageBody({
  state,
  page,
  index,
  current,
  laneStyle,
  onOtherScreen,
  focusTarget,
}: {
  state: ActiveGuideState
  page: ExportGuidePage
  index: number
  current: boolean
  laneStyle: StyleProp<ViewStyle>
  onOtherScreen: (() => void) | undefined
  focusTarget: (node: ComponentRef<typeof View> | null) => void
}) {
  const { t } = useTranslation()
  const progress = t("exportGuide.progress", {
    current: index + 1,
    total: state.snapshot.pages.length,
  })
  return (
    <ScrollView
      testID={pageTestID("page-scroll", index, current)}
      contentContainerStyle={[laneStyle, styles.content]}
    >
      <View
        ref={focusTarget}
        accessible
        accessibilityLabel={`${page.title}, ${progress}`}
      >
        <ThemedText
          testID={pageTestID("progress", index, current)}
          type="footnote"
          tone="secondary"
        >
          {progress}
        </ThemedText>
      </View>
      <ThemedText>{page.description}</ThemedText>
      {page.image === undefined ? null : (
        <ExportGuideImage
          image={page.image}
          testID={pageTestID("page-image", index, current)}
        />
      )}
      {onOtherScreen === undefined ? null : (
        <Button
          variant="text"
          testID={pageTestID("other-screen", index, current)}
          label={t("exportGuide.otherScreen")}
          onPress={onOtherScreen}
          style={styles.otherScreen}
        />
      )}
    </ScrollView>
  )
}

// The step indicator above the pinned CTA: a native page control's dots, the
// current one stretched into a pill. Decorative: each page announces its own
// "Page n of m" when it takes accessibility focus.
function PageDots({ current, total }: { current: number; total: number }) {
  const theme = useTheme()
  return (
    <View
      testID="export-guide-page-dots"
      style={styles.dots}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {Array.from({ length: total }, (_, index) => (
        <View
          key={index}
          testID={`export-guide-page-dot-${index}`}
          style={[
            styles.dot,
            index === current
              ? [styles.dotActive, { backgroundColor: theme.primary }]
              : { backgroundColor: theme.separator },
          ]}
        />
      ))}
    </View>
  )
}

const DOT = 8

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { gap: Spacing.three, paddingVertical: Spacing.four },
  // The words start where those above do.
  otherScreen: { alignSelf: "flex-start", marginStart: -Spacing.twoHalf },
  footer: { gap: Spacing.three, paddingVertical: Spacing.three },
  dots: { flexDirection: "row", alignSelf: "center", gap: Spacing.two },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: Radii.pill,
    transitionProperty: "width",
    transitionDuration: Motion.fast,
  },
  dotActive: { width: DOT * 3 },
})
