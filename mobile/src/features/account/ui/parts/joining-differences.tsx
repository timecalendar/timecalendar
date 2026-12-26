import { useTranslation } from "react-i18next"

import { ListRow, ListSection } from "@/design"
import { useAccount } from "@/features/account/data"
import { getJoining, useJoiningState } from "@/features/account/data/joining"
import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"
import { getDifferencesText } from "@/features/account/ui/joining/differences-text"

/**
 * The joining ended after the sheet was closed. This device keeps those values nowhere
 * else, so the row stays until the page was opened, or the app closed.
 */
function JoiningDifferencesAfterClose() {
  const { t } = useTranslation()
  const state = useJoiningState(getJoining(useAccount().client))
  if (state.step !== "done" || !state.isAfterClose) return null
  return (
    <ListSection>
      <ListRow
        label={getDifferencesText(state.result.differences, t)}
        testID="account-joining-differences"
      />
      <ListRow
        label={t("account.joining.compare")}
        href="/account/differences"
        trailing="chevron"
        testID="account-joining-compare"
      />
    </ListSection>
  )
}

export const joiningDifferencesPart = accountPart(
  "joiningDifferences",
  SIGNED_IN,
  JoiningDifferencesAfterClose,
)
