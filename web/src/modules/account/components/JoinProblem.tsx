import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { JoinStep } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import type { Join } from "../business/useJoin"
import { SignInPanel } from "./SignInPanel"

type Reason = Extract<JoinStep, { step: "failed" }>["reason"]

export type JoinProblemProps = { reason: Reason; join: Join }

/** Joining stopped, and nothing changed on either side. */
export function JoinProblem({ reason, join }: JoinProblemProps) {
  const { t } = useTranslation("account")
  // The session belongs to somebody else now: only a new sign-in can help, and
  // nothing here ends the session of that person.
  if (reason === "otherAccount") return <SignInPanel problem="failed" />
  const isDown = reason === "unavailable" || reason === "newAccountsPaused"
  return (
    <Stack spacing={4} role="alert">
      <Typography>
        {t(isDown ? "signIn.unavailable" : "signIn.failed")}
      </Typography>
      <AppButton onClick={() => void join.begin()}>
        {t("signIn.retry")}
      </AppButton>
    </Stack>
  )
}
