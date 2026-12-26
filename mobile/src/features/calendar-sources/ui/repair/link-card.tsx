import type { ReactNode } from "react"
import { StyleSheet, View } from "react-native"

import { Icon, ThemedText } from "@/design"
import { Fonts, IconSize, Radii, Spacing, useTheme } from "@/theme"

import { useRecoveryTexts } from "./use-recovery-texts"

function Card({ children, testID }: { children: ReactNode; testID: string }) {
  const theme = useTheme()
  return (
    <View
      testID={testID}
      style={[styles.card, { backgroundColor: theme.backgroundElement }]}
    >
      {children}
    </View>
  )
}

const LinkText = ({ children }: { children: string }) => (
  <ThemedText type="callout" style={styles.link}>
    {children}
  </ThemedText>
)

/** The link that stays ready while the school does not answer. */
export function PastedLink({ link }: { link: string }) {
  const theme = useTheme()
  return (
    <Card testID="repair-link-pasted">
      <View style={styles.row}>
        <Icon
          ios="link"
          android="link"
          size={IconSize.medium}
          color={theme.textSecondary}
          scaling="text"
        />
        <View style={styles.text}>
          <LinkText>{link}</LinkText>
        </View>
      </View>
    </Card>
  )
}

function Side({
  isRight,
  label,
  children,
}: {
  isRight: boolean
  label: string
  children: ReactNode
}) {
  const theme = useTheme()
  return (
    <View style={styles.row}>
      <View
        style={[
          styles.mark,
          {
            backgroundColor: isRight
              ? theme.positiveSoft
              : theme.destructiveSoft,
          },
        ]}
      >
        <Icon
          ios={isRight ? "checkmark" : "xmark"}
          android={isRight ? "check" : "close"}
          size={IconSize.small}
          color={isRight ? theme.positive : theme.destructive}
          scaling="fixed"
        />
      </View>
      <View accessible style={styles.text}>
        <ThemedText type="footnote" tone="secondary">
          {label}
        </ThemedText>
        {children}
      </View>
    </View>
  )
}

/** What the student pasted, above what the right link looks like. */
export function LinkComparison({
  pasted,
  linkHolds,
}: {
  /** Already shortened. */
  pasted: string
  /** A part of the right link, when we know the site of the school. */
  linkHolds: string | null
}) {
  const { comparison } = useRecoveryTexts()
  return (
    <Card testID="repair-link-comparison">
      <Side isRight={false} label={comparison.pasted}>
        <LinkText>{pasted}</LinkText>
      </Side>
      <Side isRight label={comparison.needed}>
        {linkHolds ? (
          <LinkText>
            {linkHolds.startsWith("/")
              ? `…${linkHolds}…`
              : `https://…${linkHolds}`}
          </LinkText>
        ) : (
          <ThemedText type="headline">{comparison.neededAny}</ThemedText>
        )}
      </Side>
    </Card>
  )
}

const MARK = 24

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radii.large,
    borderCurve: "continuous",
  },
  row: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.twoHalf },
  mark: {
    width: MARK,
    height: MARK,
    borderRadius: Radii.pill,
    alignItems: "center",
    justifyContent: "center",
    marginTop: Spacing.half,
  },
  text: { flex: 1, gap: Spacing.half },
  link: { fontFamily: Fonts.mono },
})
