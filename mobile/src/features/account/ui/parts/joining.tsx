import { router } from "expo-router"
import { useTranslation } from "react-i18next"

import { ListCell, ListRow, ListSection } from "@/design"
import { useAccount } from "@/features/account/data"
import { getJoining, useJoiningState } from "@/features/account/data/joining"
import { accountPart, SIGNED_IN } from "@/features/account/ui/account-part"
import { getDifferencesText } from "@/features/account/ui/joining/differences-text"
import { FailureMessage } from "@/features/account/ui/joining/failure"
import { DEVICE_KIND, useDeviceName } from "@/features/account/ui/shared/device"

/** The sheet was closed after the answer, or the app was killed: the row opens it again. */
function Joining() {
  const { t } = useTranslation()
  const { client } = useAccount()
  const state = useJoiningState(getJoining(client))
  const device = useDeviceName()
  // Said below, with the way to try again.
  if (state.step === "failed") return null
  return (
    <ListSection>
      <ListRow
        label={
          // The question changed after the answer: the student has to read it.
          state.step !== "ask"
            ? t("account.joining.onItsWay")
            : t("account.joining.title.add", { device })
        }
        href="/account/joining"
        trailing="chevron"
        testID="account-joining"
      />
    </ListSection>
  )
}

/** The sheet shows its own failures. This one came after it was closed. */
function JoiningFailedAfterClose() {
  const { client } = useAccount()
  const joining = getJoining(client)
  const state = useJoiningState(joining)
  if (state.step !== "failed" || !state.isAfterClose) return null
  return (
    <ListSection>
      <ListCell testID="account-joining-failed">
        <FailureMessage
          presentation="inline"
          reason={state.reason}
          device={DEVICE_KIND}
          onRetry={() => {
            joining.retry()
            router.push("/account/joining")
          }}
          onClose={joining.leave}
        />
      </ListCell>
    </ListSection>
  )
}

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

export const joiningPart = accountPart("joining", ["joining"], Joining)

export const joiningFailedPart = accountPart(
  "joiningFailed",
  // Where a failed joining leaves the phone.
  ["joining", "signedOut", "accountDeleted", "sessionEnded", "notStarted"],
  JoiningFailedAfterClose,
)

export const joiningDifferencesPart = accountPart(
  "joiningDifferences",
  SIGNED_IN,
  JoiningDifferencesAfterClose,
)
