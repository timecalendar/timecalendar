import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import { useTranslation } from "react-i18next"
import { isSignedIn } from "../business/accountState"
import type { Join } from "../business/useJoin"
import { useAccount } from "../data/accountContext"
import { deletedElsewhereKey } from "../business/deletedElsewhere"
import { IdentityLineUI } from "./IdentityLineUI"
import { JoinedPanel } from "./JoinedPanel"
import { JoinProblem } from "./JoinProblem"
import { JoinQuestion } from "./JoinQuestion"
import { JoinRunningUI } from "./JoinRunningUI"
import { type AccountDialog, SignedInPanel } from "./SignedInPanel"
import { SignInPanel } from "./SignInPanel"

export type AccountSheetContentProps = {
  join: Join
  problem: "failed" | "unavailable" | null
  onOpen: (dialog: AccountDialog) => void
  onClose: () => void
}

/** What the sheet shows now: an ending, then joining, then the state. */
export function AccountSheetContent({
  join,
  problem,
  onOpen,
  onClose,
}: AccountSheetContentProps) {
  const { t } = useTranslation("account")
  const { state, session, sheet } = useAccount()
  const { ending } = sheet

  if (ending?.kind === "joined") return <JoinedPanel result={ending.result} />
  if (join.view?.step === "ask")
    return (
      <JoinQuestion sheet={join.view.sheet} join={join} onCancel={onClose} />
    )
  if (join.view?.step === "failed")
    return <JoinProblem reason={join.view.reason} join={join} />
  if (join.view?.step === "running" || state.status === "joining")
    return (
      <Stack spacing={4}>
        {session.identity && <IdentityLineUI identity={session.identity} />}
        <JoinRunningUI />
      </Stack>
    )
  if (isSignedIn(state))
    return (
      <SignedInPanel
        state={state}
        onOpen={onOpen}
        onStartAgain={() => void join.begin()}
      />
    )
  return (
    <Stack spacing={4}>
      {state.status === "accountDeleted" && (
        <Alert severity="info">{t(deletedElsewhereKey(state))}</Alert>
      )}
      <SignInPanel problem={problem} />
    </Stack>
  )
}
