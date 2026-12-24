import { Image, type ImageSource } from "expo-image"
import { useTranslation } from "react-i18next"
import { StyleSheet } from "react-native"

import { Button, Icon } from "@/design"
import type { SignInMethod } from "@/features/account/data"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { IconSize, SignInBrands, useTheme } from "@/theme"

const APPLE_LOGO = require("@/assets/brand/sign-in/apple.svg") as ImageSource
const GOOGLE_LOGO = require("@/assets/brand/sign-in/google.svg") as ImageSource

function useBrand(method: SignInMethod) {
  const theme = useTheme()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  if (method === "email") {
    return {
      background: theme.backgroundElement,
      border: theme.outline,
      text: theme.text,
      logo: (
        <Icon
          ios="envelope"
          android="mail"
          size={IconSize.large}
          color={theme.text}
          scaling="text"
        />
      ),
    }
  }
  const colors = SignInBrands[method][scheme]
  const logo =
    method === "apple" ? (
      <Image source={APPLE_LOGO} style={styles.logo} tintColor={colors.text} />
    ) : (
      <Image source={GOOGLE_LOGO} style={styles.logo} />
    )
  return { ...colors, logo }
}

/** The three have the same size, as Apple asks. */
export function SignInButton({
  method,
  busy,
  disabled,
  onPress,
}: {
  method: SignInMethod
  busy: boolean
  disabled: boolean
  onPress: () => void
}) {
  const { t } = useTranslation()
  return (
    <Button
      variant="outlined"
      size="large"
      brand={useBrand(method)}
      label={t(`account.session.${method}`)}
      busy={busy}
      disabled={disabled}
      onPress={onPress}
      testID={`account-sign-in-${method}`}
    />
  )
}

const styles = StyleSheet.create({
  logo: { width: IconSize.large, height: IconSize.large },
})
