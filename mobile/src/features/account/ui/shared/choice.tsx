import { StyleSheet, View } from "react-native"

import { Button, type ButtonVariant, ThemedText } from "@/design"
import { Spacing } from "@/theme"

/** A button and its consequence, read together by a screen reader. */
export function Choice({
  variant,
  losesData,
  label,
  consequence,
  onPress,
  testID,
}: {
  variant: ButtonVariant
  losesData?: boolean | undefined
  label: string
  consequence?: string | undefined
  onPress: () => void
  testID: string
}) {
  return (
    <View style={styles.choice}>
      <Button
        variant={variant}
        losesData={losesData}
        size="large"
        label={label}
        accessibilityLabel={consequence ? `${label}. ${consequence}` : label}
        onPress={onPress}
        testID={testID}
      />
      {consequence ? (
        <ThemedText
          type="footnote"
          tone="secondary"
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={styles.consequence}
        >
          {consequence}
        </ThemedText>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  choice: { gap: Spacing.one },
  consequence: { textAlign: "center", paddingHorizontal: Spacing.two },
})
