import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded"
import Box from "@mui/material/Box"
import Checkbox from "@mui/material/Checkbox"
import IconButton from "@mui/material/IconButton"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { SavedCalendar } from "../../types"

export type CalendarListItemUIProps = {
  calendar: SavedCalendar
  menuOpen: boolean
  onToggle: () => void
  onOpenMenu: (anchor: HTMLElement) => void
  /** Shown under the calendar. */
  notice?: ReactNode
}

const ellipsis = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const

/** One saved calendar: its visibility checkbox, name, school and menu. */
export function CalendarListItemUI({
  calendar,
  menuOpen,
  onToggle,
  onOpenMenu,
  notice,
}: CalendarListItemUIProps) {
  const { t } = useTranslation("calendar")
  return (
    <Box
      component="li"
      sx={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 0.5,
        borderRadius: "8px",
        pr: 0.5,
        "&:hover": { bgcolor: "bg.sunken" },
        "&:hover .tc-calendar-menu, & .tc-calendar-menu:focus-visible, & .tc-calendar-menu[aria-expanded='true']":
          { opacity: 1 },
      }}
    >
      <Checkbox
        checked={calendar.visible}
        onChange={onToggle}
        size="small"
        slotProps={{
          input: {
            "aria-label": t("calendarList.show", { name: calendar.name }),
          },
        }}
        sx={{
          color: calendar.color,
          "&.Mui-checked": { color: calendar.color },
        }}
      />
      <Box sx={{ flex: 1, minWidth: 0, py: 1 }}>
        <Typography
          variant="body2"
          sx={{
            ...ellipsis,
            fontWeight: 600,
            lineHeight: 1.3,
            color: calendar.visible ? "text.primary" : "text.secondary",
          }}
        >
          {calendar.name}
        </Typography>
        {calendar.schoolName && (
          <Typography
            variant="caption"
            component="p"
            sx={{ ...ellipsis, color: "text.secondary" }}
          >
            {calendar.schoolName}
          </Typography>
        )}
      </Box>
      <IconButton
        className="tc-calendar-menu"
        size="small"
        aria-label={t("calendarList.options", { name: calendar.name })}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={(event) => onOpenMenu(event.currentTarget)}
        sx={{ opacity: { xs: 1, md: 0.55 } }}
      >
        <MoreHorizRounded fontSize="small" />
      </IconButton>
      {notice}
    </Box>
  )
}
