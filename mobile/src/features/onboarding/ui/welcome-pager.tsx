import { forwardRef } from "react"
import { StyleSheet } from "react-native"
import PagerView, {
  type PageScrollStateChangedNativeEvent,
  type PagerViewOnPageSelectedEvent,
} from "react-native-pager-view"

import { WELCOME_PAGES } from "./welcome-page-catalog"
import { WelcomePage } from "./welcome-pages"

type WelcomePagerProps = {
  illustrationHeight: number
  onPageSelected: (event: PagerViewOnPageSelectedEvent) => void
  onPageScrollStateChanged: (event: PageScrollStateChangedNativeEvent) => void
}

export const WelcomePager = forwardRef<PagerView, WelcomePagerProps>(
  function WelcomePager(
    { illustrationHeight, onPageSelected, onPageScrollStateChanged },
    ref,
  ) {
    return (
      <PagerView
        ref={ref}
        testID="onboarding-pager"
        initialPage={0}
        onPageSelected={onPageSelected}
        onPageScrollStateChanged={onPageScrollStateChanged}
        style={styles.pager}
      >
        {WELCOME_PAGES.map((page) => (
          <WelcomePage
            key={page.id}
            page={page}
            illustrationHeight={illustrationHeight}
          />
        ))}
      </PagerView>
    )
  },
)

const styles = StyleSheet.create({
  pager: {
    flex: 1,
  },
})
