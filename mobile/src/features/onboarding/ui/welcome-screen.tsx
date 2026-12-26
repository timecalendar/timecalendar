import { router, Stack } from "expo-router"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { StyleSheet, useWindowDimensions, View } from "react-native"
import PagerView, {
  type PageScrollStateChangedNativeEvent,
  type PagerViewOnPageSelectedEvent,
} from "react-native-pager-view"

import { useHeaderActions } from "@/components/chrome"
import { haptics, RootPage } from "@/design"
import { useReducedMotion } from "@/hooks/use-reduced-motion"
import { useIsAccessibilityTextSize } from "@/theme"

import { WelcomeFooter } from "./welcome-controls"
import { WELCOME_PAGES } from "./welcome-page-catalog"
import { WelcomePageIndicator } from "./welcome-page-indicator"
import { WelcomePager } from "./welcome-pager"

const ILLUSTRATION_HEIGHT_RATIO = 0.25
const MAX_ILLUSTRATION_HEIGHT = 260

// The welcome carousel under a real native bar: the Stack draws a title-less
// (transparent on iOS) header whose only item is Skip, so the action sits where
// every platform puts a bar action instead of in a hand-drawn top row. The page
// paints at first frame (no entrance fade) and the footer keeps one height on
// every page, so the pager never jumps when the last page swaps Next for the
// call to action.
export default function WelcomeScreen() {
  const { t } = useTranslation()
  const { height: windowHeight } = useWindowDimensions()
  const pagerRef = useRef<PagerView>(null)
  const [currentPage, setCurrentPage] = useState(0)
  // The pager says that it moved only later: on Android once the page has
  // settled, on a slow iPhone after more than a second. A second press on Next
  // before that counts from the page already asked for.
  const askedPage = useRef(0)
  const reduceMotion = useReducedMotion()
  const isLastPage = currentPage === WELCOME_PAGES.length - 1
  const isAccessibilityTextSize = useIsAccessibilityTextSize()
  const illustrationHeight =
    Math.min(
      windowHeight * ILLUSTRATION_HEIGHT_RATIO,
      MAX_ILLUSTRATION_HEIGHT,
    ) / (isAccessibilityTextSize ? 2 : 1)

  const openSchoolSelection = () => router.push("/onboarding/school")

  const headerActions = useHeaderActions({
    right: isLastPage
      ? []
      : [
          {
            label: t("onboarding.skip"),
            accessibilityLabel: t("onboarding.skipLabel"),
            testID: "onboarding-skip",
            onPress: openSchoolSelection,
          },
        ],
  })

  const handlePageSelected = (event: PagerViewOnPageSelectedEvent) => {
    const position = event.nativeEvent.position
    askedPage.current = position
    if (position === currentPage) return
    haptics.selection()
    setCurrentPage(position)
  }

  // Held back on the page where it was, Android's pager selects nothing.
  const handleScrollState = (event: PageScrollStateChangedNativeEvent) => {
    if (event.nativeEvent.pageScrollState === "dragging")
      askedPage.current = currentPage
  }

  const goToNextPage = () => {
    const nextPage = Math.min(askedPage.current + 1, WELCOME_PAGES.length - 1)
    askedPage.current = nextPage
    if (reduceMotion) {
      pagerRef.current?.setPageWithoutAnimation(nextPage)
      return
    }
    pagerRef.current?.setPage(nextPage)
  }

  return (
    <>
      <Stack.Screen options={headerActions} />
      <RootPage testID="onboarding-welcome" lane="fullBleed">
        {() => (
          <View style={styles.fill}>
            <WelcomePager
              ref={pagerRef}
              illustrationHeight={illustrationHeight}
              onPageSelected={handlePageSelected}
              onPageScrollStateChanged={handleScrollState}
            />
            <WelcomePageIndicator
              currentPage={currentPage}
              reduceMotion={reduceMotion}
            />
            <WelcomeFooter
              isLastPage={isLastPage}
              onFinish={openSchoolSelection}
              onNext={goToNextPage}
            />
          </View>
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
})
