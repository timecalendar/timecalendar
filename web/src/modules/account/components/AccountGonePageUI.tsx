import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import type { Left } from "@/modules/sync/session/accountSession"
import type { Deletion } from "../data/accountContext"
import type { SignInMethod } from "../data/accountSource"
import { AccountPageUI } from "./AccountPageUI"
import { PageProblemUI } from "./PageProblemUI"

/** Why there is nothing of the account on this page any more. */
export type Gone =
  | (Extract<Left, { because: "signedOut" }> & {
      method: SignInMethod | null
    })
  | Extract<Left, { because: "otherAccount" }>
  | ({ because: "deleted" } & Deletion)

export type AccountGonePageUIProps = {
  gone: Gone
  isRunning: boolean
  /** The last try to close the page left it empty. */
  isStuck: boolean
  onClose: () => void
  /** Tries again to remove the data of this browser. */
  onRetry: () => void
}

/** The last words of the account. */
export function AccountGonePageUI({
  gone,
  isRunning,
  isStuck,
  onClose,
  onRetry,
}: AccountGonePageUIProps) {
  const { t } = useTranslation(["account", "common"])

  if (gone.because === "deleted") {
    const { removal, apple } = gone
    const text = {
      done: t("delete.done"),
      failed: t("delete.removalFailed"),
      running: t("delete.removing"),
    }[removal]
    return (
      <AccountPageUI
        title={t("title")}
        action={
          removal === "failed" ? (
            <AppButton onClick={onRetry}>{t("signOut.retry")}</AppButton>
          ) : (
            <AppButton
              loading={isRunning || removal === "running"}
              onClick={onClose}
            >
              {t("joining.finish")}
            </AppButton>
          )
        }
      >
        <Stack spacing={2}>
          <Typography role="status">{text}</Typography>
          {apple === "byHand" && (
            <Typography>{t("delete.appleByHand")}</Typography>
          )}
        </Stack>
      </AccountPageUI>
    )
  }

  const lostHere = gone.lost > 0 && (
    <Typography>{t("signOut.lostHere", { count: gone.lost })}</Typography>
  )
  const stuck = isStuck && !isRunning && (
    <PageProblemUI>{t("keptAccount.failed")}</PageProblemUI>
  )
  if (gone.because === "otherAccount")
    return (
      <AccountPageUI
        title={t("otherAccount.title")}
        action={
          <AppButton loading={isRunning} onClick={onClose}>
            {t("navigation.openCalendar", { ns: "common" })}
          </AppButton>
        }
      >
        <Stack spacing={2}>
          <Typography>{t("otherAccount.body")}</Typography>
          {lostHere}
          {stuck}
        </Stack>
      </AccountPageUI>
    )

  const { method, isCleaned } = gone
  return (
    <AccountPageUI
      title={t(isCleaned ? "signOut.done" : "signOut.unfinished")}
      action={
        // Until the data is gone, the calendar cannot come back.
        <AppButton loading={isRunning} onClick={isCleaned ? onClose : onRetry}>
          {t(isCleaned ? "joining.finish" : "signOut.retry")}
        </AppButton>
      }
    >
      <Stack spacing={2}>
        {!isCleaned && !isRunning && (
          <PageProblemUI>{t("signOut.notCleaned")}</PageProblemUI>
        )}
        {lostHere}
        {method && method !== "email" && (
          <Typography>{t("signOut.provider", { method })}</Typography>
        )}
        {isCleaned && stuck}
      </Stack>
    </AccountPageUI>
  )
}
