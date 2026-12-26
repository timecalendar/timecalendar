import SearchRounded from "@mui/icons-material/SearchRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import IconButton from "@mui/material/IconButton"
import Tooltip from "@mui/material/Tooltip"
import { useTranslation } from "react-i18next"
import { formatShortcutKey, MOD_KEY } from "../business/useKeyboardShortcuts"

/** From this width, the pill leaves the dates of the toolbar their room. */
const WIDE = "@media (min-width: 1400px)"

/**
 * Opens the course search: an icon on phones and narrow toolbars, a field-like
 * pill with its ⌘K hint on wide screens.
 */
export function SearchButtonUI({
  compact = false,
  onClick,
}: {
  compact?: boolean
  onClick: () => void
}) {
  const { t } = useTranslation("calendar")
  const shortcut = formatShortcutKey(`${MOD_KEY} K`)
  const icon = (
    <Tooltip title={t("search.tooltip", { shortcut })}>
      <IconButton
        aria-label={t("search.label")}
        aria-keyshortcuts="Control+K Meta+K /"
        aria-haspopup="dialog"
        onClick={onClick}
      >
        <SearchRounded />
      </IconButton>
    </Tooltip>
  )
  if (compact) return icon
  return (
    <>
      <Box sx={{ display: "inline-flex", [WIDE]: { display: "none" } }}>
        {icon}
      </Box>
      <ButtonBase
        onClick={onClick}
        aria-label={t("search.label")}
        aria-keyshortcuts="Control+K Meta+K /"
        aria-haspopup="dialog"
        sx={(theme) => {
          const { palette } = theme.vars ?? theme
          return {
            display: "none",
            [WIDE]: { display: "inline-flex" },
            alignItems: "center",
            gap: 2,
            height: 36,
            pl: 2.5,
            pr: 1.5,
            minWidth: 180,
            borderRadius: "10px",
            border: `1px solid ${palette.border.default}`,
            bgcolor: palette.bg.sunken,
            color: palette.fg.muted,
            fontFamily: theme.typography.fontFamily,
            fontSize: "0.8125rem",
            fontWeight: 600,
            "&:hover": { borderColor: palette.border.strong },
            "&.Mui-focusVisible": {
              outline: `2px solid ${palette.border.focus}`,
              outlineOffset: 2,
            },
            "& kbd": {
              ml: "auto",
              px: 1.5,
              borderRadius: "6px",
              border: `1px solid ${palette.border.default}`,
              bgcolor: palette.bg.surface,
              fontFamily: theme.typography.code.fontFamily,
              fontSize: "0.75rem",
              lineHeight: "20px",
            },
          }
        }}
      >
        <SearchRounded sx={{ fontSize: 18 }} aria-hidden />
        {t("search.button")}
        <kbd aria-hidden>{shortcut}</kbd>
      </ButtonBase>
    </>
  )
}
