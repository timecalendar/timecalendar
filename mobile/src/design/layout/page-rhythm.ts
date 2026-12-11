import { Platform, StyleSheet, type ViewStyle } from "react-native"

import { PageRhythm } from "@/theme"

// The navigation bar a page's scroll content starts below.
export type PageHeader = "compact" | "largeTitle"

const styles = StyleSheet.create({
  compact: {
    paddingTop: PageRhythm.contentTop,
    paddingBottom: PageRhythm.contentBottom,
  },
  largeTitle: {
    paddingTop: PageRhythm.contentTopLargeTitle,
    paddingBottom: PageRhythm.contentBottom,
  },
  block: { marginBottom: PageRhythm.sectionGap },
})

// The top and bottom padding of a page's own scroller (the FlatList,
// SectionList or ScrollView a RootPage render prop returns). Pair it with the
// lane style: `[laneStyle, pageContentInsets()]`.
export function pageContentInsets(header: PageHeader = "compact"): ViewStyle {
  // Only iOS draws a large title; Android's top app bar is always compact.
  return header === "largeTitle" && Platform.OS === "ios"
    ? styles.largeTitle
    : styles.compact
}

// A block that opens a page above its first card or section, such as a notice
// or a status line. It stands one section gap from what follows. PageIntro
// already carries it.
export const pageBlockStyle: ViewStyle = styles.block
