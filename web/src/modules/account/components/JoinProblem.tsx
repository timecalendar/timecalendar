import CloudOffRounded from "@mui/icons-material/CloudOffRounded"
import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded"
import Stack from "@mui/material/Stack"
import type { JoinStep } from "@timecalendar/client-core/sync"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { useAction } from "../business/useAction"
import type { Join } from "../business/useJoin"
import { useAccount } from "../data/accountContext"
import { IdentityLineUI } from "./IdentityLineUI"
import { SignInPanel } from "./SignInPanel"
import { StateHeroUI } from "./StateHeroUI"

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
  // The engine says "no space" of any write that failed.
  const why = reason === "noSpace" && !session.isFull() ? "failed" : reason
  return (
    <Stack spacing={5}>
      <StateHeroUI
        role="alert"
        icon={
          reason === "offline" ? <CloudOffRounded /> : <ErrorOutlineRounded />
        }
        tone="warning"
        title={t(`joining.failed.${why}.title`)}
        text={t(`joining.failed.${why}.body`)}
      />
      {session.identity && <IdentityLineUI identity={session.identity} />}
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
