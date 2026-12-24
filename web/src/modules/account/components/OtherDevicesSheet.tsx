import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { AppButton, ResponsiveSheet } from "@timecalendar/design/components"
import { useToast } from "@/lib/useToast"
import { useAction } from "../business/useAction"
import { useAccount } from "../data/accountContext"

export type OtherDevicesSheetProps = { open: boolean; onClose: () => void }

/** Signs out every device but this browser. */
export function OtherDevicesSheet({ open, onClose }: OtherDevicesSheetProps) {
  const { t } = useTranslation("account")
  const toast = useToast()
  const { session } = useAccount()
  const { isRunning, run } = useAction()
  const confirm = () =>
    void run(async () => {
      await session.signOutOthers()
      toast.success(t("otherDevices.body"))
      onClose()
    })
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={t("otherDevices.open")}
      width={420}
      actions={
        <>
          <AppButton variant="text" onClick={onClose}>
            {t("cancel")}
          </AppButton>
          <AppButton loading={isRunning} onClick={confirm}>
            {t("otherDevices.open")}
          </AppButton>
        </>
      }
    >
      <Typography>{t("otherDevices.body")}</Typography>
    </ResponsiveSheet>
  )
}
