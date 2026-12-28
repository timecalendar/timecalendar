import type { ReactNode } from "react"
import {
  Platform,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import {
  type PageSurface,
  PageSurfaceContext,
  useFloatingTabBarCover,
  useHeaderOverlapInset,
  useListPalette,
} from "@/components/chrome"
import { ThemedText } from "@/design/text/themed-text"
import { PageRhythm, type ResponsiveLane } from "@/theme"

import { type AdaptiveLayout, useAdaptiveLayout } from "./adaptive-content"
import { useIsPane } from "./pane-context"

type RootPageProps = {
  children: ReactNode | ((layout: AdaptiveLayout) => ReactNode)
  lane?: ResponsiveLane
  testID?: string
  style?: StyleProp<ViewStyle>
  contentContainerStyle?: StyleProp<ViewStyle>
  // The page's root is a scroll view with contentInsetAdjustmentBehavior
  // "automatic": it insets itself under the header, so the page must not pad.
  scrollsUnderHeader?: boolean
  // `grouped` paints the inset-grouped canvas (iOS systemGroupedBackground)
  // and turns every ListRow / ListCell card below it white (#1C1C1E in dark),
  // matching the SwiftUI Form in Settings. `plain` keeps the white / black
  // canvas of a form or a detail page. `sheet` is for a form that an iPhone
  // shows in a sheet: the greys, the rows and the corners of a sheet of the
  // system. It is not for a page that fills the screen.
  surface?: PageSurface
}

export function RootPage({
  children,
  lane = "standard",
  testID,
  style,
  contentContainerStyle,
  scrollsUnderHeader = false,
  surface = "plain",
}: RootPageProps) {
  return (
    <PageSurfaceContext.Provider value={surface}>
      <RootPageCanvas
        lane={lane}
        testID={testID}
        style={style}
        contentContainerStyle={contentContainerStyle}
        scrollsUnderHeader={scrollsUnderHeader}
      >
        {children}
      </RootPageCanvas>
    </PageSurfaceContext.Provider>
  )
}

function RootPageCanvas({
  children,
  lane,
  testID,
  style,
  contentContainerStyle,
  scrollsUnderHeader,
}: {
  children: RootPageProps["children"]
  lane: ResponsiveLane
  testID?: string | undefined
  style: StyleProp<ViewStyle>
  contentContainerStyle: StyleProp<ViewStyle>
  scrollsUnderHeader: boolean
}) {
  const palette = useListPalette()
  const isPane = useIsPane()
  const headerInset = useHeaderOverlapInset()
  const underTabBar = useFloatingTabBarCover() > 0
  const layout = useAdaptiveLayout(lane)
  const content =
    typeof children === "function" ? (
      children(layout)
    ) : (
      <View
        testID={testID === undefined ? undefined : `${testID}-lane`}
        style={[styles.lane, layout.laneStyle, contentContainerStyle]}
      >
        {children}
      </View>
    )

  if (isPane) {
    return (
      <View
        testID={testID}
        onLayout={layout.onLayout}
        style={[styles.page, { backgroundColor: palette.canvas }, style]}
      >
        {content}
      </View>
    )
  }

  // On iOS, a self-insetting scroll view (`contentInsetAdjustmentBehavior="automatic"`)
  // runs under both the header and the floating Liquid Glass tab bar while
  // insetting its own bottom content natively; padding the bottom edge here
  // would hard-clip scrolled cards above the tab bar. Android's floating tab bar
  // covers the page the same way, and there the page leaves the room itself.
  const edges =
    (Platform.OS === "ios" && scrollsUnderHeader) || underTabBar
      ? (["left", "right"] as const)
      : (["bottom", "left", "right"] as const)

  return (
    <SafeAreaView
      testID={testID}
      edges={edges}
      onLayout={layout.onLayout}
      style={[
        styles.page,
        { backgroundColor: palette.canvas },
        !scrollsUnderHeader && headerInset > 0 && { paddingTop: headerInset },
        style,
      ]}
    >
      {content}
    </SafeAreaView>
  )
}

type PageIntroProps = {
  caption: string
  testID?: string
  style?: StyleProp<ViewStyle>
}

export function PageIntro({ caption, testID, style }: PageIntroProps) {
  return (
    <View testID={testID} style={[styles.intro, style]}>
      <ThemedText tone="secondary">{caption}</ThemedText>
    </View>
  )
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
  },
  lane: {
    flex: 1,
    paddingTop: PageRhythm.contentTop,
  },
  // An intro is a block of its own: the first card stands a section gap below.
  intro: {
    marginBottom: PageRhythm.sectionGap,
  },
})
