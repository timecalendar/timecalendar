import Alert from "@mui/material/Alert"
import Button from "@mui/material/Button"
import { useTranslation } from "react-i18next"

export type WorkspaceBannerUIProps =
  | {
      /** The browser cannot save: edits last for this visit. */
      problem: "blocked" | "full"
      onDismiss: () => void
    }
  | {
      /** A newer version is open in another tab: this one cannot save. */
      problem: "outdated"
      onReload: () => void
    }

/** Says above the timetable why edits are not kept. */
export function WorkspaceBannerUI(props: WorkspaceBannerUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <Alert
      severity="warning"
      sx={{ flexShrink: 0, borderRadius: 0 }}
      {...(props.problem === "outdated"
        ? {
            action: (
              <Button color="inherit" size="small" onClick={props.onReload}>
                {t("storage.reload")}
              </Button>
            ),
          }
        : { onClose: props.onDismiss, closeText: t("storage.dismiss") })}
    >
      {t(`storage.${props.problem}`)}
    </Alert>
  )
}
