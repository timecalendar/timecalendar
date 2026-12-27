import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { PageHero, type PageHeroProps } from "@/design"
import { PageRhythm, Spacing } from "@/theme"

/** What the account screen opens with once signed in: the sync, and what to do. */
export function StatusHero({
  children,
  ...hero
}: Omit<PageHeroProps, "children"> & {
  /** A problem and the button, under the words. */
  children?: ReactNode
}) {
  return (
    <View style={styles.block}>
      <PageHero {...hero} />
      {children}
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: Spacing.four, marginBottom: PageRhythm.sectionGap },
})
