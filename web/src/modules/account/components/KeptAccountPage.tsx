import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { useKeptAccount } from "../business/useKeptAccount"
import type { KeptAccountQuestion } from "../data/accountSource"
import { AccountPageUI } from "./AccountPageUI"
import { ChoiceUI } from "./ChoiceUI"
import { IdentityLineUI } from "./IdentityLineUI"

/**
 * Somebody signed in while this browser keeps the account of somebody else: that
 * data goes first, or the new session ends. Says nothing of the other person.
 */
export function KeptAccountPage({
  identity,
  ...question
}: KeptAccountQuestion) {
  const { t } = useTranslation("account")
  const { unsent, problem, isHalfway, answers, running, cancel, remove } =
    useKeptAccount(question)
  const news = useRef<HTMLDivElement>(null)
  // A second press of the same key must not confirm the new number.
  useEffect(() => {
    if (answers > 0) news.current?.focus()
  }, [answers])

  const isUnfinished = problem === "notCleaned"
  const isLosing = unsent !== 0 && !isUnfinished
  const cancelButton = {
    disabled: running === "remove",
    loading: running === "cancel",
    onClick: cancel,
    children: t("cancel"),
  }
  return (
    <AccountPageUI
      title={t("keptAccount.title")}
      action={
        <Stack spacing={3} sx={{ alignSelf: "stretch" }}>
          {isHalfway ? (
            <AppButton fullWidth {...cancelButton} />
          ) : (
            <ChoiceUI hint={t("keptAccount.cancelHint")} {...cancelButton} />
          )}
          <AppButton
            fullWidth
            variant="outlined"
            color={isLosing ? "error" : "primary"}
            disabled={running === "cancel"}
            loading={running === "remove"}
            onClick={remove}
          >
            {isUnfinished
              ? t("signOut.retry")
              : t(isLosing ? "signOut.anyway" : "keptAccount.remove")}
          </AppButton>
        </Stack>
      }
    >
      <Stack spacing={2}>
        <IdentityLineUI identity={identity} />
        <Stack ref={news} tabIndex={-1} spacing={2} sx={{ outline: "none" }}>
          <Typography>{t("keptAccount.body")}</Typography>
          {isLosing && (
            <Alert severity="warning" sx={{ textAlign: "start" }}>
              {unsent === null
                ? t("keptAccount.unknown")
                : t("keptAccount.lost", { count: unsent })}
            </Alert>
          )}
          {problem && (
            <Alert severity="error" sx={{ textAlign: "start" }}>
              {t(isUnfinished ? "signOut.notCleaned" : "keptAccount.failed")}
            </Alert>
          )}
        </Stack>
      </Stack>
    </AccountPageUI>
  )
}
