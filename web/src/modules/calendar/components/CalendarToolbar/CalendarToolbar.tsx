import MenuRounded from "@mui/icons-material/MenuRounded"
import TodayRounded from "@mui/icons-material/TodayRounded"
import Box from "@mui/material/Box"
import IconButton from "@mui/material/IconButton"
import Tooltip from "@mui/material/Tooltip"
import { Link } from "@tanstack/react-router"
import { BrandMark } from "@/design/components"
import type { CalendarViewMode } from "../../types"
import { SearchButtonUI } from "../SearchButtonUI"
import { ViewSwitcherUI } from "../ViewSwitcherUI"
import { SyncButtonUI } from "./SyncButtonUI"
import { ToolbarMoreMenu } from "./ToolbarMoreMenu"
import { ToolbarNavigationUI } from "./ToolbarNavigationUI"
import { ToolbarTitleUI } from "./ToolbarTitleUI"
import type { ToolbarSyncState } from "./types"

export type CalendarToolbarProps = {
  /** Hides navigation when the workspace is empty. */
  hasCalendars: boolean
  mobile: boolean
  title: string
  view: CalendarViewMode
  sidebarOpen: boolean
  onToggleSidebar: () => void
  onPrevious: () => void
  onNext: () => void
  onToday: () => void
  onChangeView: (view: CalendarViewMode) => void
  onShowShortcuts: () => void
  /** Opens the course search (⌘K). */
  onSearch: () => void
  onPrint: () => void
  sync: ToolbarSyncState
}

/** The workspace header: brand, navigation, title, views and actions. */
export function CalendarToolbar(props: CalendarToolbarProps) {
  const { hasCalendars, mobile, sidebarOpen, sync } = props
  return (
    <Box
      component="header"
      sx={{
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        gap: { xs: 1, md: 2 },
        minHeight: { xs: 56, md: 64 },
        px: { xs: 2, md: 4 },
        borderBottom: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
        // Phones: tighter icon buttons leave the title its room.
        "& .MuiIconButton-root": { padding: { xs: "6px", md: "8px" } },
      }}
    >
      {hasCalendars && (
        <Tooltip
          title={sidebarOpen ? "Masquer le panneau" : "Afficher le panneau"}
        >
          <IconButton
            aria-label={
              sidebarOpen
                ? "Masquer le panneau latéral"
                : "Afficher le panneau latéral"
            }
            aria-expanded={sidebarOpen}
            onClick={props.onToggleSidebar}
          >
            <MenuRounded />
          </IconButton>
        </Tooltip>
      )}
      <Box
        component={Link}
        to="/"
        aria-label="TimeCalendar, accueil"
        sx={{
          display: {
            xs: hasCalendars ? "none" : "inline-flex",
            sm: "inline-flex",
          },
          textDecoration: "none",
          borderRadius: "8px",
          mr: { xs: 1, md: 3 },
        }}
      >
        <BrandMark size="sm" glyphOnly={mobile} />
      </Box>

      {hasCalendars ? (
        <>
          {!mobile && (
            <ToolbarNavigationUI
              onPrevious={props.onPrevious}
              onNext={props.onNext}
              onToday={props.onToday}
            />
          )}
          <ToolbarTitleUI title={props.title} />
          {mobile && (
            <Tooltip title="Aujourd'hui">
              <IconButton aria-label="Aujourd'hui" onClick={props.onToday}>
                <TodayRounded />
              </IconButton>
            </Tooltip>
          )}
          <ViewSwitcherUI
            mobile={mobile}
            view={props.view}
            onChange={props.onChangeView}
          />
          {sync.visible && !mobile && <SyncButtonUI sync={sync} />}
          <SearchButtonUI compact={mobile} onClick={props.onSearch} />
        </>
      ) : (
        <Box sx={{ flex: 1 }} />
      )}

      <ToolbarMoreMenu
        hasCalendars={hasCalendars}
        mobile={mobile}
        sync={sync}
        onShowShortcuts={props.onShowShortcuts}
        onPrint={props.onPrint}
      />
    </Box>
  )
}
