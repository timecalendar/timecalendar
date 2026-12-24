import type { ReactNode } from "react"
import { ScrollView, StyleSheet } from "react-native"

import {
  headerScrollProps,
  pageContentInsets,
  RootPage,
  ThemedText,
} from "@/design"
import { useErrorAnnouncement } from "@/hooks/use-error-announcement"
import { Spacing } from "@/theme"

/**
 * A title, then blocks. Everything scrolls together: with large text, fixed
 * buttons would leave no room to read what they do.
 */
export function JoiningPage({
  title,
  children,
  testID,
}: {
  title: string
  children: ReactNode
  testID: string
}) {
  // It takes the place of a waiting screen: a screen reader has to be told.
  useErrorAnnouncement(title, { native: true, key: testID })
  return (
    <RootPage
      surface="grouped"
      lane="readable"
      scrollsUnderHeader
      testID={testID}
    >
      {({ laneStyle }) => (
        <ScrollView
          {...headerScrollProps(true)}
          contentContainerStyle={[
            laneStyle,
            pageContentInsets(),
            styles.content,
          ]}
        >
          <ThemedText type="title2" testID={`${testID}-title`}>
            {title}
          </ThemedText>
          {children}
        </ScrollView>
      )}
    </RootPage>
  )
}

const styles = StyleSheet.create({ content: { gap: Spacing.four } })
