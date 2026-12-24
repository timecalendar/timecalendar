import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { Platform, StyleSheet, View } from "react-native"

import { ErrorNotice, ThemedText } from "@/design"
import {
  type SignInMethod,
  type SignInResult,
  useAccount,
} from "@/features/account/data"
import { isLegacyMigrationPending } from "@/features/legacy-migration"
import { Spacing } from "@/theme"

import { SignInButton } from "./sign-in-button"

const METHODS: readonly SignInMethod[] =
  Platform.OS === "ios"
    ? ["apple", "google", "email"]
    : ["google", "apple", "email"]

/** The others need no word: the page was closed, or the next screen is open. */
const PROBLEMS = {
  offline: "account.session.problem.offline",
  wrongClock: "account.session.problem.wrongClock",
  unavailable: "account.session.problem.unavailable",
  failed: "account.session.problem.failed",
} as const satisfies Partial<Record<SignInResult, string>>

const isProblem = (
  result: SignInResult | null,
): result is keyof typeof PROBLEMS => result !== null && result in PROBLEMS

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

const styles = StyleSheet.create({ buttons: { gap: Spacing.three } })
