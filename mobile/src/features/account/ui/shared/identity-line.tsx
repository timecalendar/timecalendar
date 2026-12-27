import type { SignInIdentity } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { ThemedText } from "@/design"
import { IconSize, Spacing, useTheme } from "@/theme"

import { getAddressText, getMethodText } from "./identity-text"
import { MethodLogo } from "./method-logo"

/** Which account it is: the mark of the sign-in, and the address. */
export function IdentityLine({
  identity,
  testID,
}: {
  identity: SignInIdentity
  testID: string
}) {
  const { t } = useTranslation()
  const theme = useTheme()
  const address = getAddressText(identity, t)
  return (
    <View
      accessible
      accessibilityLabel={`${getMethodText(identity, t)}. ${address}`}
      style={styles.line}
      testID={testID}
    >
      <MethodLogo
        method={identity.method}
        size={IconSize.medium}
        color={theme.textSecondary}
      />
      <ThemedText tone="secondary" style={styles.address}>
        {address}
      </ThemedText>
    </View>
  )
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: Spacing.two },
  address: { flexShrink: 1 },
})
