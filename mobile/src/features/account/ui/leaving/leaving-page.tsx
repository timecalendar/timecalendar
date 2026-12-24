import type { ReactNode } from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import {
  ErrorNotice,
  headerScrollProps,
  pageContentInsets,
  RootPage,
  StatusView,
  ThemedText,
} from "@/design"
import { useErrorAnnouncement } from "@/hooks/use-error-announcement"
import { Spacing } from "@/theme"

/**
 * A title, a text, then the choices. Everything scrolls together: with large text,
 * fixed buttons would leave no room to read what they do.
 */
export function LeavingPage({
  title,
  problem,
  children,
  testID,
}: {
  title: string
  problem?: string | undefined
  children: ReactNode
  testID: string
}) {
  // It takes the place of another step: a screen reader has to be told. The notice
  // of a problem speaks for itself.
  useErrorAnnouncement(problem ? undefined : title, {
    native: true,
    key: testID,
  })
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
          <ThemedText
            type="title2"
            accessibilityRole="header"
            testID={`${testID}-title`}
          >
            {title}
          </ThemedText>
          {problem ? (
            <ErrorNotice message={problem} testID={`${testID}-problem`} />
          ) : null}
          {children}
        </ScrollView>
      )}
    </RootPage>
  )
}

export function LeavingWait({
  title,
  testID,
}: {
  title: string
  testID: string
}) {
  return (
    <RootPage lane="readable" surface="grouped">
      <StatusView
        kind="loading"
        presentation="screen"
        title={title}
        testID={testID}
      />
    </RootPage>
  )
}

export function Choices({ children }: { children: ReactNode }) {
  return <View style={styles.choices}>{children}</View>
}

const styles = StyleSheet.create({
  content: { gap: Spacing.four },
  choices: { gap: Spacing.three },
})
