import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"

import { ListRow, ListSection } from "@/design"

/** How many items differ. It opens the list of them. */
export function CompareLine({
  text,
  onCompare,
  testID,
}: {
  text: string
  onCompare: () => void
  /** The row is `<testID>-compare`. */
  testID: string
}) {
  const { t } = useTranslation()
  const label = t("account.joining.compare")
  return (
    <ListSection style={styles.card}>
      <ListRow
        label={label}
        subtitle={text}
        accessibilityLabel={`${label}. ${text}`}
        leading={{
          icon: {
            ios: "arrow.left.arrow.right",
            android: "tune",
            tone: "orange",
          },
        }}
        trailing="chevron"
        onPress={onCompare}
        testID={`${testID}-compare`}
      />
    </ListSection>
  )
}

// The page has its own gap between blocks.
const styles = StyleSheet.create({ card: { marginBottom: 0 } })
