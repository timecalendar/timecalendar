import type { ReactNode } from "react"
import { ScrollView, StyleSheet, View } from "react-native"

import {
  ErrorNotice,
  headerScrollProps,
  pageContentInsets,
  PageHero,
  type PageHeroProps,
  RootPage,
} from "@/design"
import { useErrorAnnouncement } from "@/hooks/use-error-announcement"
import { Spacing } from "@/theme"

/**
 * One step of joining or leaving: what is asked, then the choices. Everything scrolls
 * together: with large text, fixed buttons would leave no room to read what they do.
 */
export function StepPage({
  hero,
  problem,
  children,
  testID,
  ...opening
}: Omit<PageHeroProps, "children"> & {
  /** In place of the caption, such as who is signed in. */
  hero?: ReactNode
  problem?: string | undefined
  children: ReactNode
}) {
  // It takes the place of another step: a screen reader has to be told. The notice
  // of a problem speaks for itself.
  useErrorAnnouncement(problem ? undefined : opening.title, {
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
          <PageHero {...opening} testID={`${testID}-hero`}>
            {hero}
          </PageHero>
          {problem ? (
            <ErrorNotice message={problem} testID={`${testID}-problem`} />
          ) : null}
          {children}
        </ScrollView>
      )}
    </RootPage>
  )
}

export function Choices({ children }: { children: ReactNode }) {
  return <View style={styles.choices}>{children}</View>
}

const styles = StyleSheet.create({
  content: { gap: Spacing.four },
  choices: { gap: Spacing.twoHalf },
})
