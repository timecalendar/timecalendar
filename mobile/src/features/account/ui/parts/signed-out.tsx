import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { ThemedText } from "@/design"
import { accountPart } from "@/features/account/ui/account-part"
import { SavedData } from "@/features/account/ui/session/saved-data"
import { SignInButtons } from "@/features/account/ui/session/sign-in-buttons"
import { PageRhythm, Spacing } from "@/theme"

// T25. What an account is, the three buttons, what is saved and where.
function SignedOut() {
  const { t } = useTranslation()
  return (
    <View style={styles.part} testID="account-signed-out">
      <View style={styles.intro}>
        <ThemedText type="headline">
          {t("account.session.worksWithout")}
        </ThemedText>
        <ThemedText>{t("account.session.whatItDoes")}</ThemedText>
      </View>
      <SignInButtons />
      <SavedData />
    </View>
  )
}

const styles = StyleSheet.create({
  part: { gap: PageRhythm.sectionGap },
  intro: { gap: Spacing.two },
})

export const signedOutPart = accountPart(
  "signedOut",
  ["signedOut", "accountDeleted"],
  SignedOut,
)
