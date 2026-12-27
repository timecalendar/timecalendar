import { openBrowserAsync } from "expo-web-browser"
import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import { privacyUrlForLanguage } from "@/features/about/data"

/** Opens the list of what an account keeps, and where. */
export function SavedRow() {
  const { t } = useTranslation()
  return (
    <ListRow
      label={t("account.session.saved.title")}
      href="/account/saved"
      trailing="chevron"
      testID="account-saved"
    />
  )
}

/** What an account keeps and where, for who wants to know before signing in. */
export function AboutAccount() {
  const { t, i18n } = useTranslation()
  return (
    <ListSection testID="account-about">
      <SavedRow />
      <ListRow
        label={t("account.session.privacy")}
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
