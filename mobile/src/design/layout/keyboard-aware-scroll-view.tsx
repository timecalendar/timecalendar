import type { ComponentProps } from "react"
import { Platform } from "react-native"
// oxlint-disable-next-line no-restricted-imports
import { KeyboardAwareScrollView as LibraryScrollView } from "react-native-keyboard-controller"

// iOS says "the keyboard hides" each time the app comes back, even without a keyboard. In
// its "insets" mode the library then scrolls away the empty room it finds below the page.
// It does not know the room of a transparent header, nor that of the home indicator: a
// short page stopped under its header, and a page left at its end moved. In "layout" mode
// a view at the end of the page makes the room of the keyboard, and nothing is scrolled
// back. Upstream: react-native-keyboard-controller #1665 (repaired in 1.23.1) and #856.
const mode = () => (Platform.OS === "ios" ? "layout" : "insets")

/** The scroller of a page with fields: the focused field stays above the keyboard. */
export function KeyboardAwareScrollView(
  props: Omit<ComponentProps<typeof LibraryScrollView>, "mode">,
) {
  return <LibraryScrollView {...props} mode={mode()} />
}
