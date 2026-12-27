import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { Platform, StyleSheet, View } from "react-native"

import { ErrorNotice, ThemedText } from "@/design"
import { type SignInMethod, useAccount } from "@/features/account/data"
import { isLegacyMigrationPending } from "@/features/legacy-migration"
import { Spacing } from "@/theme"

import { SignInButton } from "./sign-in-button"
import { isProblem, PROBLEMS } from "./sign-in-problem"

const METHODS: readonly SignInMethod[] =
  Platform.OS === "ios"
    ? ["apple", "google", "email"]
    : ["google", "apple", "email"]

export function SignInButtons() {
  const { t } = useTranslation()
  const { signIn, signInStatus, clearSignInResult } = useAccount()
  const { method: running, result } = signInStatus
  // Data of the old app still on its way would miss the first copy to the account.
  const isImporting = isLegacyMigrationPending()

  useEffect(() => clearSignInResult, [clearSignInResult])

  return (
    <View style={styles.buttons}>
      {isImporting ? (
        <ThemedText testID="account-import-pending">
          {t("account.session.importPending")}
        </ThemedText>
      ) : null}
      {isProblem(result) ? (
        <ErrorNotice
          compact
          message={t(PROBLEMS[result])}
          testID="account-sign-in-problem"
        />
      ) : null}
      {METHODS.map((method) => (
        <SignInButton
          key={method}
          method={method}
          busy={running === method}
          disabled={isImporting || running !== null}
          onPress={() => void signIn(method)}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({ buttons: { gap: Spacing.twoHalf } })
