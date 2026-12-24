import AccountCircleOutlined from "@mui/icons-material/AccountCircleOutlined"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { AppButton, EmptyState } from "@timecalendar/design/components"
import type { LeftBecause } from "@/modules/sync/session/accountSession"
import type { Deletion } from "../data/accountContext"
import type { SignInMethod } from "../data/accountSource"

/** Why there is nothing of the account on this page any more. */
export type Gone =
  | {
      kind: Extract<LeftBecause, "signedOut">
      method: SignInMethod | null
    }
  | { kind: Extract<LeftBecause, "otherAccount"> }
  | ({ kind: "deleted" } & Deletion)

export type AccountGonePageUIProps = {
  gone: Gone
  isClosing: boolean
  onClose: () => void
  /** Tries again to remove the data of this browser. */
  onRetry: () => void
}

/** The last words of the account, on a page that needs nothing around it. */
export function AccountGonePageUI({
  gone,
  isClosing,
  onClose,
  onRetry,
}: AccountGonePageUIProps) {
  const { t } = useTranslation(["account", "common"])
  const page = useRef<HTMLElement>(null)
  // The button that led here is gone with its dialog. Not the button of this
  // page: the key pressed twice would close it unread.
  useEffect(() => page.current?.focus(), [])

  const title = {
    deleted: t("title"),
    otherAccount: t("otherAccount.title"),
    signedOut: t("signOut.done"),
  }[gone.kind]
  const removal = gone.kind === "deleted" ? gone.removal : "done"
  const provider =
    gone.kind === "signedOut" && gone.method !== "email" ? gone.method : null
  return (
    <Box
      component="main"
      ref={page}
      tabIndex={-1}
      aria-label={title}
      sx={{
        minHeight: "100dvh",
        outline: "none",
        bgcolor: "background.default",
      }}
    >
      <EmptyState
        icon={<AccountCircleOutlined />}
        title={title}
        titleComponent="h1"
        description={
          <Stack spacing={2}>
            {gone.kind === "otherAccount" && (
              <Typography>{t("otherAccount.body")}</Typography>
            )}
            {provider && (
              <Typography>
                {t("signOut.provider", { method: provider })}
              </Typography>
            )}
            {gone.kind === "deleted" && (
              <Typography role="status">
                {t(
                  removal === "done"
                    ? "delete.done"
                    : removal === "failed"
                      ? "delete.removalFailed"
                      : "delete.removing",
                )}
              </Typography>
            )}
            {gone.kind === "deleted" && gone.apple === "byHand" && (
              <Typography>{t("delete.appleByHand")}</Typography>
            )}
          </Stack>
        }
        action={
          removal === "failed" ? (
            <AppButton onClick={onRetry}>{t("signOut.retry")}</AppButton>
          ) : (
            <AppButton
              loading={isClosing || removal === "running"}
              onClick={onClose}
            >
              {gone.kind === "otherAccount"
                ? t("navigation.openCalendar", { ns: "common" })
                : t("joining.finish")}
            </AppButton>
          )
        }
      />
    </Box>
  )
}
