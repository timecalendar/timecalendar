import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"
import type { Left } from "@/modules/sync/session/accountSession"
import type { SignInMethod } from "../data/accountSource"
import { AccountPageUI } from "./AccountPageUI"
import { PageProblemUI } from "./PageProblemUI"

export type AccountGonePageUIProps = {
  /** Why there is nothing of the account on this page any more. */
  because: Left["because"] | "deletedHere"
  /** The edits that only this page had. */
  lost: number
  /** Null while the data is being removed, false when that failed. */
  isCleaned: Left["isCleaned"]
  isRetrying: boolean
  method: SignInMethod | null
  /** The student must still remove the website from their Apple Account. */
  isAppleByHand: boolean
  onLoad: () => void
  /** Tries again to remove the data of this browser. */
  onRetry: () => void
}

/** The last words of the account. */
export function AccountGonePageUI({
  because,
  lost,
  isCleaned,
  isRetrying,
  method,
  isAppleByHand,
  onLoad,
  onRetry,
}: AccountGonePageUIProps) {
  const { t } = useTranslation(["account", "common"])
  const isDeleted = because === "deleted" || because === "deletedHere"
  const isRunning = isRetrying || isCleaned === null
  const isOther = because === "otherAccount"

  const title = () => {
    if (isDeleted) return t("title")
    if (isOther) return t("otherAccount.title")
    return t(isCleaned === false ? "signOut.unfinished" : "signOut.done")
  }
  const deletion = () => {
    if (isRunning) return t("delete.removing")
    if (!isCleaned) return t("delete.removalFailed")
    return t(because === "deleted" ? "delete.elsewhere" : "delete.done")
  }
  return (
    <AccountPageUI
      title={title()}
      action={
        isCleaned === false ? (
          <AppButton loading={isRunning} onClick={onRetry}>
            {t("signOut.retry")}
          </AppButton>
        ) : (
          <AppButton loading={isRunning} onClick={onLoad}>
            {isOther
              ? t("navigation.openCalendar", { ns: "common" })
              : t("joining.finish")}
          </AppButton>
        )
      }
    >
      <Stack spacing={2}>
        {isDeleted && <Typography role="status">{deletion()}</Typography>}
        {isOther && <Typography>{t("otherAccount.body")}</Typography>}
        {because === "sessionOver" && (
          <Typography>{t("signOut.sessionOver")}</Typography>
        )}
        {!isDeleted && isCleaned === false && !isRunning && (
          <PageProblemUI>{t("signOut.notCleaned")}</PageProblemUI>
        )}
        {lost > 0 && (
          <Typography>{t("signOut.lostHere", { count: lost })}</Typography>
        )}
        {!isDeleted && !isOther && method && method !== "email" && (
          <Typography>{t("signOut.provider", { method })}</Typography>
        )}
        {isAppleByHand && <Typography>{t("delete.appleByHand")}</Typography>}
      </Stack>
    </AccountPageUI>
  )
}
