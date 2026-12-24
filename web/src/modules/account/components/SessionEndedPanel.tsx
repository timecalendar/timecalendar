import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { SignedInState } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { hasUnsent, keepsNothing } from "../business/accountState"
import { dayOf } from "../business/moments"
import { useAccount } from "../data/accountContext"
import { SignInButtonsUI } from "./SignInButtonsUI"

export type SessionEndedPanelProps = {
  state: Extract<SignedInState, { status: "sessionEnded" }>
  onSignOut: () => void
}

/** The session ended by itself: the data stays, and one sign-in resumes. */
export function SessionEndedPanel({
  state,
  onSignOut,
}: SessionEndedPanelProps) {
  const { t, i18n } = useTranslation("account")
  const { session } = useAccount()
  const isUnsaved = keepsNothing(state)
  const hrefOf = (method: Parameters<typeof session.signInHref>[0]) =>
    session.signInHref(method, !isUnsaved)
  return (
    <Stack spacing={4}>
      <Stack spacing={2}>
        <Typography component="h3" variant="h3">
          {t("state.pausedSince", { date: dayOf(state.since, i18n.language) })}
        </Typography>
        {!isUnsaved && <Typography>{t("state.sessionEnded")}</Typography>}
        {isUnsaved && hasUnsent(state) && (
          <Typography>{t("state.sessionEndedUnsaved")}</Typography>
        )}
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
