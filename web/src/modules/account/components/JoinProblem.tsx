import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { JoinStep } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { useAction } from "../business/useAction"
import type { Join } from "../business/useJoin"
import { useAccount } from "../data/accountContext"
import { IdentityLineUI } from "./IdentityLineUI"
import { SignInPanel } from "./SignInPanel"

type Reason = Extract<JoinStep, { step: "failed" }>["reason"]

export type JoinProblemProps = { reason: Reason; join: Join }

/** Joining stopped, and nothing changed on either side. */
export function JoinProblem({ reason, join }: JoinProblemProps) {
  const { t } = useTranslation("account")
  const { session, choosing } = useAccount()
  const { isRunning, run } = useAction()
  // The session belongs to somebody else now: only a new sign-in can help, and
  // nothing here ends the session of that person.
  if (reason === "otherAccount")
    return <SignInPanel problem="failed" hasAccount />
  const text = () => {
    if (reason === "unavailable") return t("signIn.unavailable")
    // The engine says so of any write that failed.
    if (reason === "noSpace" && !session.isFull()) return t("signIn.failed")
    return t(`joining.${reason}`)
  }
  return (
    <Stack spacing={4}>
      {session.identity && <IdentityLineUI identity={session.identity} />}
      <Typography role="alert">{text()}</Typography>
      <Stack spacing={2}>
        <AppButton disabled={isRunning} onClick={() => void join.begin()}>
          {t("signIn.retry")}
        </AppButton>
        {reason === "newAccountsPaused" && !join.isJoinedBefore && (
          <AppButton
            variant="outlined"
            disabled={isRunning}
            onClick={() => void run(() => choosing.begin(join.cancel))}
          >
            {t("joining.tryAnother")}
          </AppButton>
        )}
      </Stack>
    </Stack>
  )
}
