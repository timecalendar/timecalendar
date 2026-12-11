import { StyleSheet } from "react-native"

import { PageRhythm, Spacing } from "@/theme"

// The shared frame of the Connect and manual-import steps, which are seen back
// to back in one sitting: a padding that drifts on one of them reads as a layout
// bug rather than as a variation.
//
// Both steps scroll (G3-Mi6): landscape, Split View and large Dynamic Type would
// otherwise clip the footer buttons. `scroll` grows the content to the viewport
// so the centred layout holds whenever everything fits.
export const stepStyles = StyleSheet.create({
  scroll: {
    flexGrow: 1,
    paddingTop: PageRhythm.contentTop,
    paddingBottom: PageRhythm.contentBottom,
  },
  content: {
    justifyContent: "center",
    gap: Spacing.three,
  },
})
