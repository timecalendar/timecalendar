import { openBrowserAsync } from "expo-web-browser"
import { useTranslation } from "react-i18next"
import { StyleSheet, View } from "react-native"

import { Button, ThemedText } from "@/design"
import { privacyUrlForLanguage } from "@/features/about/data"
import { Spacing } from "@/theme"

function Named({ name, children }: { name: string; children: string }) {
  return (
    <ThemedText>
      <ThemedText type="headline">{name}</ThemedText>
      {` ${children}`}
    </ThemedText>
  )
}

/** What an account keeps, where, and how to end it, before anybody signs in. */
export function SavedData() {
  const { t, i18n } = useTranslation()
  return (
    <View style={styles.texts} testID="account-saved-data">
      <Named name={t("account.session.saved.title")}>
        {t("account.session.saved")}
      </Named>
      <Named name={t("account.session.own.title")}>
        {t("account.session.own")}
      </Named>
      <ThemedText>{t("account.session.servers")}</ThemedText>
      <ThemedText>{t("account.session.deletable")}</ThemedText>
      <Button
        variant="text"
        label={t("account.session.privacy")}
        accessibilityRole="link"
        testID="account-privacy"
        onPress={() =>
          void openBrowserAsync(privacyUrlForLanguage(i18n.language)).catch(
            () => undefined,
          )
        }
      />
    </View>
  )
}

const styles = StyleSheet.create({ texts: { gap: Spacing.three } })
