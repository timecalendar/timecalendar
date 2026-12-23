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
      /**
       * A newer version is open in another tab and this one cannot save, or
       * what the previous version saved could not all be brought in.
       */
      problem: "outdated" | "importFailed"
      onReload: () => void
    }

/** Says above the timetable why edits are not kept, or are missing. */
export function WorkspaceBannerUI(props: WorkspaceBannerUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <Alert
      severity="warning"
      sx={{ flexShrink: 0, borderRadius: 0 }}
      {...("onReload" in props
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
