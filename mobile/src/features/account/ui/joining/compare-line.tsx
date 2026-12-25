import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { Button, ThemedText } from "@/design"
import { Spacing } from "@/theme"

/** How many items differ, then [Compare], which says it again to a screen reader. */
export function CompareLine({
  text,
  onCompare,
  testID,
}: {
  text: string
  onCompare: () => void
  /** The line is `<testID>-differences`, and the button `<testID>-compare`. */
  testID: string
}) {
  const { t } = useTranslation()
  const label = t("account.joining.compare")
  return (
    <View style={styles.line}>
      <ThemedText testID={`${testID}-differences`}>{text}</ThemedText>
      <Button
        variant="outlined"
        label={label}
        accessibilityLabel={`${label}. ${text}`}
        onPress={onCompare}
        testID={`${testID}-compare`}
        style={styles.compare}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  line: { gap: Spacing.two },
  compare: { alignSelf: "flex-start" },
})
