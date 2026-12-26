import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import { AppButton } from "@timecalendar/design/components"
import { useId } from "react"
import { useTranslation } from "react-i18next"

export type UndoNoticeUIProps = {
  message: string
  onUndo: () => void
}

/**
 * What was just done to a task, with its undo, at the foot of the list, where
 * the focus already is.
 */
export function UndoNoticeUI({ message, onUndo }: UndoNoticeUIProps) {
  const { t } = useTranslation("calendar")
  const messageId = useId()
  return (
    <Box
      sx={(theme) => {
        const { palette } = theme.vars ?? theme
        return {
          position: "sticky",
          // Over the answers of the sheet, which stay in view under it.
          bottom: "var(--sheet-foot, 0px)",
          zIndex: 1,
          display: "flex",
          alignItems: "center",
          gap: 2,
          mt: 2,
          px: 3,
          py: 1,
          borderRadius: `${theme.design.radius.md}px`,
          border: `1px solid ${palette.border.default}`,
          bgcolor: palette.bg.sunken,
        }
      }}
    >
      <Typography
        id={messageId}
        variant="body2"
        sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}
      >
        {message}
      </Typography>
      {/* What had the focus is gone. */}
      <AppButton
        autoFocus
        size="small"
        variant="text"
        aria-describedby={messageId}
        onClick={onUndo}
        sx={{ flexShrink: 0 }}
      >
        {t("tasks.undo")}
      </AppButton>
    </Box>
  )
}
