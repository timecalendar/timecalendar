import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined"
import { useTranslation } from "react-i18next"
import { AppButton } from "@timecalendar/design/components"

export type HiddenClassesButtonUIProps = {
  /** Hidden names and classes that the list shows. */
  count: number
  onOpen: () => void
}

/** Opens the list of hidden events, and says how many it has. */
export function HiddenClassesButtonUI({
  count,
  onOpen,
}: HiddenClassesButtonUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <AppButton
      variant="soft"
      size="small"
      fullWidth
      startIcon={<VisibilityOffOutlined />}
      onClick={onOpen}
      sx={{ justifyContent: "flex-start" }}
    >
      {t("hiddenClasses.button", { count })}
    </AppButton>
  )
}
