import { Stack } from "expo-router"
import { useTranslation } from "react-i18next"
import { ScrollView } from "react-native"

import {
  headerScrollProps,
  ListRow,
  ListSection,
  pageContentInsets,
  RootPage,
} from "@/design"

/** What an account keeps, where, and how to end it. */
export function SavedContent() {
  const { t } = useTranslation()
  return (
    <>
      <Stack.Screen options={{ title: t("account.session.saved.title") }} />
      <RootPage
        surface="grouped"
        lane="readable"
        scrollsUnderHeader
        testID="account-saved-page"
      >
        {({ laneStyle }) => (
          <ScrollView
            {...headerScrollProps(true)}
            contentContainerStyle={[laneStyle, pageContentInsets()]}
          >
            <ListSection>
              <ListRow
                label={t("account.session.saved.account")}
                subtitle={t("account.session.saved")}
                leading={{
                  icon: {
                    ios: "checkmark.icloud",
                    android: "cloud_done",
                    tone: "blue",
                  },
                }}
                testID="account-saved-account"
              />
              <ListRow
                label={t("account.session.own.title")}
                subtitle={t("account.session.own")}
                leading={{
                  icon: { ios: "iphone", android: "smartphone", tone: "gray" },
                }}
                testID="account-saved-device"
              />
            </ListSection>
            <ListSection>
              <ListRow
                label={t("account.session.servers.title")}
                subtitle={t("account.session.servers")}
                leading={{
                  icon: { ios: "server.rack", android: "dns", tone: "indigo" },
                }}
                testID="account-saved-servers"
              />
              <ListRow
                label={t("account.session.noAds")}
                leading={{
                  icon: { ios: "nosign", android: "block", tone: "green" },
                }}
                testID="account-saved-no-ads"
              />
              <ListRow
                label={t("account.session.deletable.title")}
                subtitle={t("account.session.deletable")}
                leading={{
                  icon: { ios: "trash", android: "delete", tone: "red" },
                }}
                testID="account-saved-deletable"
              />
            </ListSection>
          </ScrollView>
        )}
      </RootPage>
    </>
  )
}
