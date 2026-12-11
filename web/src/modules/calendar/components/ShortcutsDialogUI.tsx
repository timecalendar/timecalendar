import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { ResponsiveSheet } from "@timecalendar/design/components"
import { formatShortcutKey, SHORTCUTS } from "../business/useKeyboardShortcuts"

/** The keyboard shortcuts reference (`?`). */
export function ShortcutsDialogUI({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation("calendar")
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={t("shortcuts.title")}
      width={400}
    >
      <Stack component="dl" spacing={2} sx={{ m: 0, pb: 2 }}>
        {SHORTCUTS.map((shortcut) => (
          <Stack
            key={shortcut.action}
            direction="row"
            sx={{ alignItems: "center", justifyContent: "space-between" }}
          >
            <Typography component="dt" variant="body2">
              {t(`shortcuts.${shortcut.action}`)}
            </Typography>
            <Box component="dd" sx={{ m: 0, display: "flex", gap: 1 }}>
              {shortcut.keys.map((key) => (
                <Box
                  key={key}
                  component="kbd"
                  sx={(theme) => {
                    const { palette } = theme.vars ?? theme
                    return {
                      minWidth: 28,
                      textAlign: "center",
                      px: 1.5,
                      py: 0.5,
                      borderRadius: "6px",
                      border: `1px solid ${palette.border.default}`,
                      borderBottomWidth: 2,
                      bgcolor: palette.bg.sunken,
                      fontFamily: theme.typography.code.fontFamily,
                      fontSize: "0.8125rem",
                      fontWeight: 600,
                    }
                  }}
                >
                  {formatShortcutKey(key)}
                </Box>
              ))}
            </Box>
          </Stack>
        ))}
      </Stack>
    </ResponsiveSheet>
  )
}
