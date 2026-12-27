import PauseRounded from "@mui/icons-material/PauseRounded"
import Stack from "@mui/material/Stack"
import type { SignedInState } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { dayOf } from "../business/moments"
import { SignInAgain } from "./SignInAgain"
import { StateHeroUI } from "./StateHeroUI"

export type SessionEndedPanelProps = {
  state: Extract<SignedInState, { status: "sessionEnded" }>
}

/**
 * The session ended by itself, in a browser that keeps the account: the data
 * stays, and one sign-in resumes. A page that keeps nothing is empty instead.
 */
export function SessionEndedPanel({ state }: SessionEndedPanelProps) {
  const { t, i18n } = useTranslation("account")
  return (
    <Stack spacing={4}>
      <StateHeroUI
        icon={<PauseRounded />}
        tone="warning"
        title={t("state.pausedSince", {
          date: dayOf(state.since, i18n.language),
        })}
        text={t("state.sessionEnded")}
      />
      <SignInAgain />
    </Stack>
  )
}
