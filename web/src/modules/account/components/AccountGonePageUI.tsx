import CheckRounded from "@mui/icons-material/CheckRounded"
import ErrorOutlineRounded from "@mui/icons-material/ErrorOutlineRounded"
import PeopleAltRounded from "@mui/icons-material/PeopleAltRounded"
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
  /** The edits that went without a question. */
  lost: number
  /** Null while the data is being removed, false when that failed. */
  isCleaned: Left["isCleaned"]
  /** Only our server does not know yet that the student left. */
  isRemovedHere: boolean
  /** This browser has no room for the data that comes back. */
  isFull: boolean
  /** The next visit shows the calendar of before the account. */
  hasBefore: boolean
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
  isRemovedHere,
  isFull,
  hasBefore,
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
    if (isDeleted) return t("delete.doneTitle")
    if (isOther) return t("otherAccount.title")
    return t(isCleaned === false ? "signOut.unfinished" : "signOut.done")
  }
  const hint = isRemovedHere ? "signOut.unfinishedHint" : "signOut.notCleaned"
  const deletion = () => {
    if (isRunning) return t("delete.removing")
    if (!isCleaned) return t("delete.removalFailed")
    return t("delete.done")
  }
  return (
    <AccountPageUI
      icon={
        isCleaned === false ? (
          <ErrorOutlineRounded />
        ) : isOther ? (
          <PeopleAltRounded />
        ) : (
          <CheckRounded />
        )
      }
      tone={isCleaned === false ? "danger" : isOther ? "warning" : "success"}
      title={title()}
      action={
        isCleaned === false ? (
          <Stack spacing={2}>
            <AppButton loading={isRunning} onClick={onRetry}>
              {t("signOut.retry")}
            </AppButton>
            {isRemovedHere && (
              <AppButton
                variant="outlined"
                disabled={isRunning}
                onClick={onLoad}
              >
                {t("joining.finish")}
              </AppButton>
            )}
          </Stack>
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
          <PageProblemUI>{t(isFull ? "signOut.noSpace" : hint)}</PageProblemUI>
        )}
        {hasBefore && isCleaned && !isOther && because !== "deleted" && (
          <Typography>{t("signOut.before")}</Typography>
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
