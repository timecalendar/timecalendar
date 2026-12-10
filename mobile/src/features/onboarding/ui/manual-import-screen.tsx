import { router, Stack } from "expo-router"
import { useTranslation } from "react-i18next"
import { ScrollView, StyleSheet } from "react-native"

import { ListRow, ListSection, RootPage } from "@/design"
import {
  useImportDraft,
  useProtectedImportRoute,
} from "@/features/onboarding/draft"
import { Spacing } from "@/theme"

// Only orchestrates: the QR and iCal-URL routes it pushes own camera permission,
// URL validation, pending/error state and failure reporting.
//
// The two import methods are one inset-grouped list of navigation rows (a
// leading symbol, a one-line explanation, a disclosure chevron), as a native
// Settings screen offers a choice between destinations — not two stacked
// buttons competing for primacy.
export default function ManualImportScreen() {
  const { t } = useTranslation()
  const { dispatch } = useImportDraft()
  const legal = useProtectedImportRoute("manual", "/onboarding/import")

  if (!legal) return null

  return (
    <>
      <Stack.Screen options={{ title: t("onboarding.import.title") }} />
      <RootPage
        scrollsUnderHeader
        surface="grouped"
        testID="onboarding-import-content"
        lane="readable"
      >
        {({ laneStyle }) => (
          <ScrollView
            contentInsetAdjustmentBehavior="automatic"
            testID="onboarding-import-scroll"
            contentContainerStyle={[laneStyle, styles.content]}
          >
            <ListSection
              testID="onboarding-import-methods"
              footer={t("onboarding.import.body")}
            >
              <ListRow
                testID="onboarding-import-qr"
                label={t("onboarding.import.qr")}
                subtitle={t("onboarding.import.qrSubtitle")}
                accessibilityLabel={t("onboarding.import.qrLabel")}
                hint={t("onboarding.import.qrHint")}
                leading={{
                  icon: {
                    ios: "qrcode.viewfinder",
                    android: "qr_code_scanner",
                  },
                }}
                trailing="chevron"
                onPress={() => {
                  dispatch({ type: "set-manual-handoff", target: "qr" })
                  router.push("/onboarding/qr-scan")
                }}
              />
              <ListRow
                testID="onboarding-import-url"
                label={t("onboarding.import.url")}
                subtitle={t("onboarding.import.urlSubtitle")}
                accessibilityLabel={t("onboarding.import.urlLabel")}
                hint={t("onboarding.import.urlHint")}
                leading={{ icon: { ios: "link", android: "link" } }}
                trailing="chevron"
                onPress={() => {
                  dispatch({ type: "set-manual-handoff", target: "ical" })
                  router.push("/onboarding/ical-url")
                }}
              />
            </ListSection>
          </ScrollView>
        )}
      </RootPage>
    </>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingTop: Spacing.four,
    paddingBottom: Spacing.four,
  },
})
