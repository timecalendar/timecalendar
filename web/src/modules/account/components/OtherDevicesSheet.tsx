import DevicesRounded from "@mui/icons-material/DevicesRounded"
import Alert from "@mui/material/Alert"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  AppButton,
  ResponsiveSheet,
  SheetAnswers,
} from "@timecalendar/design/components"
import { useToast } from "@/lib/useToast"
import { useAction } from "../business/useAction"
import { useAccount } from "../data/accountContext"

export type OtherDevicesSheetProps = { open: boolean; onClose: () => void }

/** Signs out every device but this browser. It stays open until that is asked. */
export function OtherDevicesSheet({ open, onClose }: OtherDevicesSheetProps) {
  const { t } = useTranslation("account")
  const toast = useToast()
  const { session } = useAccount()
  const { isRunning, run } = useAction()
  const [hasFailed, setHasFailed] = useState(false)
  const close = () => {
    setHasFailed(false)
    onClose()
  }
  const confirm = () =>
    void run(async () => {
      setHasFailed(false)
      try {
        await session.signOutOthers()
      } catch {
        setHasFailed(true)
        return
      }
      toast.success(t("otherDevices.done"))
      close()
    })
  return (
    <ResponsiveSheet
      open={open}
      onClose={close}
      dismissDisabled={isRunning}
      title={t("otherDevices.title")}
      symbol={{ icon: <DevicesRounded /> }}
      width={420}
    >
      <Stack spacing={4}>
        <Typography sx={{ color: "text.secondary", textAlign: "center" }}>
          {t("otherDevices.body")}
        </Typography>
        {hasFailed && (
          <Alert severity="error">{t("otherDevices.failed")}</Alert>
        )}
        <SheetAnswers
          stacked
          cancel={
            <AppButton variant="text" disabled={isRunning} onClick={close}>
              {t("cancel")}
            </AppButton>
          }
        >
          <AppButton loading={isRunning} onClick={confirm}>
            {t("otherDevices.open")}
          </AppButton>
        </SheetAnswers>
      </Stack>
    </ResponsiveSheet>
  )
}
