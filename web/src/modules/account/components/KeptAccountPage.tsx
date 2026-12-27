import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import PeopleAltRounded from "@mui/icons-material/PeopleAltRounded"
import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import { useKeptAccount } from "../business/useKeptAccount"
import { useNews } from "../business/useNews"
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
  const { unsent, problem, answers, running, cancel, remove } =
    useKeptAccount(question)
  const news = useNews(answers)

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
      icon={<PeopleAltRounded />}
      tone="warning"
      title={t("keptAccount.title")}
      action={
        <Stack spacing={3} sx={{ alignSelf: "stretch" }}>
          {isUnfinished ? (
            <AppButton fullWidth {...cancelButton} />
          ) : (
            <ChoiceUI hint={t("keptAccount.cancelHint")} {...cancelButton} />
          )}
          <AppButton
            fullWidth
            variant="outlined"
            color={isLosing ? "error" : "primary"}
            startIcon={isLosing && <DeleteOutlineRounded />}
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
        {identity && <IdentityLineUI identity={identity} />}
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
