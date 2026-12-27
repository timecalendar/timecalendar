import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { PageHero } from "@/design"
import { accountPart } from "@/features/account/ui/account-part"
import { AboutAccount } from "@/features/account/ui/session/about-account"
import { SignInButtons } from "@/features/account/ui/session/sign-in-buttons"
import { PageRhythm } from "@/theme"

// T25. What an account is for and the three buttons. The rest is one tap away.
function SignedOut() {
  const { t } = useTranslation()
  return (
    <View style={styles.part} testID="account-signed-out">
      <PageHero
        icon={{ ios: "macbook.and.iphone", android: "devices" }}
        title={t("account.session.title")}
        caption={t("account.session.optional")}
        testID="account-intro"
      />
      <SignInButtons />
      <AboutAccount />
    </View>
  )
}

const styles = StyleSheet.create({
  part: { gap: PageRhythm.sectionGap },
})

export const signedOutPart = accountPart(
  "signedOut",
  ["signedOut", "accountDeleted"],
  SignedOut,
)
