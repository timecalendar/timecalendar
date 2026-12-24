import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { SignedInState } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { dayOf } from "../business/moments"
import { useAccount } from "../data/accountContext"
import type { SignInMethod } from "../data/accountSource"
import { SignInButtonsUI } from "./SignInButtonsUI"

export type SessionEndedPanelProps = {
  state: Extract<SignedInState, { status: "sessionEnded" }>
  onSignOut: () => void
}

/**
 * The session ended by itself, in a browser that keeps the account: the data
 * stays, and one sign-in resumes. A page that keeps nothing is empty instead.
 */
export function SessionEndedPanel({
  state,
  onSignOut,
}: SessionEndedPanelProps) {
  const { t, i18n } = useTranslation("account")
  const { session } = useAccount()
  const hrefOf = (method: SignInMethod) => session.signInHref(method, true)
  return (
    <Stack spacing={4}>
      <Stack spacing={2}>
        <Typography component="h3" variant="h3">
          {t("state.pausedSince", { date: dayOf(state.since, i18n.language) })}
        </Typography>
        <Typography>{t("state.sessionEnded")}</Typography>
      </Stack>
      {session.identity ? (
        <AppButton href={hrefOf(session.identity.method)}>
          {t("state.signInAgain")}
        </AppButton>
      ) : (
        <SignInButtonsUI hrefOf={hrefOf} />
      )}
      <AppButton variant="outlined" onClick={onSignOut}>
        {t("signOut.open")}
      </AppButton>
    </Stack>
  )
}
