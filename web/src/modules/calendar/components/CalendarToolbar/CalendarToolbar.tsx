import MenuRounded from "@mui/icons-material/MenuRounded"
import TodayRounded from "@mui/icons-material/TodayRounded"
import Badge from "@mui/material/Badge"
import Box from "@mui/material/Box"
import IconButton from "@mui/material/IconButton"
import { useTheme } from "@mui/material/styles"
import Tooltip from "@mui/material/Tooltip"
import useMediaQuery from "@mui/material/useMediaQuery"
import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { BrandMark } from "@timecalendar/design/components"
import type { CalendarViewMode } from "../../types"
import { NewEventButtonUI } from "../PersonalEvents/NewEventButtonUI"
import { SearchButtonUI } from "../SearchButtonUI"
import { ViewSwitcherUI } from "../ViewSwitcherUI"
import { SyncButtonUI } from "./SyncButtonUI"
import { ToolbarMoreMenu } from "./ToolbarMoreMenu"
import { ToolbarNavigationUI } from "./ToolbarNavigationUI"
import { ToolbarTitleUI } from "./ToolbarTitleUI"
import type { ToolbarSyncState } from "./types"

export type CalendarToolbarProps = {
  /** Hides navigation when the workspace is empty. */
  hasTimetable: boolean
  mobile: boolean
  title: string
  view: CalendarViewMode
  sidebarOpen: boolean
  /** The panel says something of a calendar that the student must see. */
  hasMissingCalendar?: boolean
  onToggleSidebar: () => void
  onPrevious: () => void
  onNext: () => void
  onToday: () => void
  onChangeView: (view: CalendarViewMode) => void
  onShowShortcuts: () => void
  /** Opens the course search (⌘K). */
  onSearch: () => void
  onNewEvent: () => void
  onPrint: () => void
  sync: ToolbarSyncState
}

/** The workspace header: brand, navigation, title, views and actions. */
export function CalendarToolbar(props: CalendarToolbarProps) {
  const { t } = useTranslation(["calendar", "common"])
  const { hasTimetable, mobile, sidebarOpen, sync } = props
  // The dates need the room of the name beside them.
  const isNarrow = useMediaQuery(useTheme().breakpoints.down("lg"), {
    noSsr: true,
  })
  const warnsOfPanel = !sidebarOpen && props.hasMissingCalendar === true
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
      {hasTimetable && (
        <Tooltip
          title={sidebarOpen ? t("toolbar.hidePanel") : t("toolbar.showPanel")}
        >
          <IconButton
            aria-label={
              sidebarOpen
                ? t("toolbar.hidePanelLabel")
                : t(
                    warnsOfPanel
                      ? "missingCalendar.showPanelLabel"
                      : "toolbar.showPanelLabel",
                  )
            }
            aria-expanded={sidebarOpen}
            onClick={props.onToggleSidebar}
          >
            <Badge variant="dot" color="warning" invisible={!warnsOfPanel}>
              <MenuRounded />
            </Badge>
          </IconButton>
        </Tooltip>
      )}
      <Box
        component={Link}
        to="/"
        aria-label={t("common:navigation.homeLink")}
        sx={{
          display: {
            xs: hasTimetable ? "none" : "inline-flex",
            sm: "inline-flex",
          },
          textDecoration: "none",
          borderRadius: "8px",
          mr: { xs: 1, md: 3 },
        }}
      >
        <BrandMark size="sm" glyphOnly={mobile || (hasTimetable && isNarrow)} />
      </Box>

      {hasTimetable ? (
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
            <Tooltip title={t("toolbar.todayLabel")}>
              <IconButton
                aria-label={t("toolbar.todayLabel")}
                onClick={props.onToday}
              >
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
          {!mobile && <NewEventButtonUI onClick={props.onNewEvent} />}
        </>
      ) : (
        <Box sx={{ flex: 1 }} />
      )}

      <ToolbarMoreMenu
        hasTimetable={hasTimetable}
        mobile={mobile}
        sync={sync}
        onShowShortcuts={props.onShowShortcuts}
        onPrint={props.onPrint}
      />
    </Box>
  )
}
