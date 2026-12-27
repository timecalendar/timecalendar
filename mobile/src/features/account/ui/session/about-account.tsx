import { openBrowserAsync } from "expo-web-browser"
import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import { privacyUrlForLanguage } from "@/features/about/data"

/** What an account keeps and where, for who wants to know before signing in. */
export function AboutAccount() {
  const { t, i18n } = useTranslation()
  return (
    <ListSection testID="account-about">
      <ListRow
        label={t("account.session.saved.title")}
        leading={{
          icon: {
            ios: "checkmark.icloud",
            android: "cloud_done",
            tone: "blue",
          },
        }}
        href="/account/saved"
        trailing="chevron"
        testID="account-saved"
      />
      <ListRow
        label={t("account.session.privacy")}
        leading={{
          icon: { ios: "hand.raised", android: "lock", tone: "gray" },
        }}
        trailing="chevron"
        onPress={() =>
          void openBrowserAsync(privacyUrlForLanguage(i18n.language)).catch(
            () => undefined,
          )
        }
        testID="account-privacy"
      />
    </ListSection>
  )
}
