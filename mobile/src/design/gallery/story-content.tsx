import { HeaderHeightContext } from "expo-router/react-navigation"
import { StyleSheet } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { useHeaderOverlapInset } from "@/components/chrome"
import { useTheme } from "@/theme"

import type { GalleryEntry } from "./types"

// A story renders on the theme canvas, below the transparent iOS header and
// above the home indicator. The header inset is paid once, here: the story
// sees a zero header height, so a RootPage inside it does not pad again.
export function GalleryStoryContent({ entry }: { entry: GalleryEntry }) {
  const { story, component: Component } = entry
  const args = story.args ?? {}
  const theme = useTheme()
  const headerInset = useHeaderOverlapInset()
  return (
    <SafeAreaView
      edges={["bottom"]}
      testID="gallery-story-canvas"
      style={[
        styles.fill,
        { backgroundColor: theme.background, paddingTop: headerInset },
      ]}
    >
      <HeaderHeightContext.Provider value={0}>
        {story.render ? story.render(args) : <Component {...args} />}
      </HeaderHeightContext.Provider>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
