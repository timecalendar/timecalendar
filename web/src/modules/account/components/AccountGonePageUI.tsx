import AccountCircleOutlined from "@mui/icons-material/AccountCircleOutlined"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { AppButton, EmptyState } from "@timecalendar/design/components"
import type { LeftBecause } from "@/modules/sync/session/accountSession"
import type { Ending } from "../data/accountContext"
import type { SignInMethod } from "../data/accountSource"

/** Why there is nothing of the account on this page any more. */
export type Gone =
  | {
      kind: Extract<LeftBecause, "signedOut">
      method: SignInMethod | null
    }
  | { kind: Extract<LeftBecause, "otherAccount"> }
  | Extract<Ending, { kind: "deleted" }>

export type AccountGonePageUIProps = {
  gone: Gone
  isClosing: boolean
  onClose: () => void
}

/** The last words of the account, on a page that needs nothing around it. */
export function AccountGonePageUI({
  gone,
  isClosing,
  onClose,
}: AccountGonePageUIProps) {
  const { t } = useTranslation("account")
  const page = useRef<HTMLElement>(null)
  // The button that led here is gone with its dialog. Not the button of this
  // page: the key pressed twice would close it unread.
  useEffect(() => page.current?.focus(), [])

  const title = gone.kind === "deleted" ? t("title") : t("signOut.done")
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
            {provider && (
              <Typography>
                {t("signOut.provider", { method: provider })}
              </Typography>
            )}
            {gone.kind === "deleted" && (
              <Typography>{t("delete.done")}</Typography>
            )}
            {gone.kind === "deleted" &&
              gone.apple !== null &&
              gone.apple !== "withdrawn" && (
                <Typography>{t("delete.appleByHand")}</Typography>
              )}
          </Stack>
        }
        action={
          <AppButton loading={isClosing} onClick={onClose}>
            {t("joining.finish")}
          </AppButton>
        }
      />
    </Box>
  )
}
