import { Stack } from "expo-router"
import { useTranslation } from "react-i18next"
import { ScrollView } from "react-native"

import { headerScrollProps, pageContentInsets, RootPage } from "@/design"
import { useAccount } from "@/features/account/data"

import type { AccountPart } from "./account-part"
import { ACCOUNT_PARTS } from "./account-parts"

export function AccountContent({
  parts = ACCOUNT_PARTS,
}: {
  parts?: readonly AccountPart[]
}) {
  const { t } = useTranslation()

  return (
    <>
      <Stack.Screen options={{ title: t("account.title") }} />
      <RootPage surface="grouped" scrollsUnderHeader testID="account-screen">
        {({ laneStyle }) => (
          <ScrollView
            {...headerScrollProps(true)}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[laneStyle, pageContentInsets()]}
            testID="account-parts"
          >
            <ShownParts parts={parts} />
          </ScrollView>
        )}
      </RootPage>
    </>
  )
}

function ShownParts({ parts }: { parts: readonly AccountPart[] }) {
  const { state } = useAccount()
  return parts.map(({ id, states, Component }) =>
    states.includes(state.status) ? <Component key={id} state={state} /> : null,
  )
}
