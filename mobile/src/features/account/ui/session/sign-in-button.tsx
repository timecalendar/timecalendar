import { useTranslation } from "react-i18next"

import { Button } from "@/design"
import type { SignInMethod } from "@/features/account/data"
import { MethodLogo } from "@/features/account/ui/shared/method-logo"
import { useColorScheme } from "@/hooks/use-color-scheme"
import { IconSize, SignInBrands, useTheme } from "@/theme"

function useBrand(method: SignInMethod) {
  const theme = useTheme()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const colors =
    method === "email"
      ? {
          background: theme.backgroundElement,
          border: theme.outline,
          text: theme.text,
        }
      : SignInBrands[method][scheme]
  return {
    ...colors,
    logo: (
      <MethodLogo method={method} size={IconSize.large} color={colors.text} />
    ),
  }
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
