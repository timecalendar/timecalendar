import AddRounded from "@mui/icons-material/AddRounded"
import CalendarMonthRounded from "@mui/icons-material/CalendarMonthRounded"
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import KeyboardRounded from "@mui/icons-material/KeyboardRounded"
import MenuRounded from "@mui/icons-material/MenuRounded"
import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded"
import PrintRounded from "@mui/icons-material/PrintRounded"
import SyncRounded from "@mui/icons-material/SyncRounded"
import TodayRounded from "@mui/icons-material/TodayRounded"
import Badge from "@mui/material/Badge"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import IconButton from "@mui/material/IconButton"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import Stack from "@mui/material/Stack"
import Tooltip from "@mui/material/Tooltip"
import Typography from "@mui/material/Typography"
import { Link } from "@tanstack/react-router"
import { format } from "date-fns"
import { fr } from "date-fns/locale"
import { useState } from "react"
import { AppButton, BrandMark, ThemeModeToggle } from "@/design/components"
import type { CalendarViewMode } from "../types"
import { SearchButton } from "./SearchButton"
import { ViewSwitcher } from "./ViewSwitcher"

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
  onAddCalendar: () => void
  onShowShortcuts: () => void
  /** Opens the course search (⌘K). */
  onSearch: () => void
  /** Downloads the visible calendars as one `.ics` file. */
  onExport: () => void
  onPrint: () => void
  sync: {
    visible: boolean
    fetching: boolean
    error: boolean
    lastSyncedAt: string | null
    onRefresh: () => void
  }
}

/** The workspace header: brand, navigation, title, views and actions. */
export function CalendarToolbar({
  hasCalendars,
  mobile,
  title,
  view,
  sidebarOpen,
  onToggleSidebar,
  onPrevious,
  onNext,
  onToday,
  onChangeView,
  onAddCalendar,
  onShowShortcuts,
  onSearch,
  onExport,
  onPrint,
  sync,
}: CalendarToolbarProps) {
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null)
  const closeMore = () => setMoreAnchor(null)
  const syncLabel = sync.fetching
    ? "Synchronisation…"
    : sync.error
      ? "Synchronisation échouée — cliquez pour réessayer"
      : sync.lastSyncedAt
        ? `Synchronisé à ${format(new Date(sync.lastSyncedAt), "HH:mm", { locale: fr })}`
        : "Synchroniser"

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
            onClick={onToggleSidebar}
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

      {hasCalendars && (
        <>
          {!mobile && (
            <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
              <Tooltip title="Période précédente (←)">
                <IconButton
                  aria-label="Période précédente"
                  onClick={onPrevious}
                >
                  <ChevronLeftRounded />
                </IconButton>
              </Tooltip>
              <Button variant="outlined" size="small" onClick={onToday}>
                Aujourd’hui
              </Button>
              <Tooltip title="Période suivante (→)">
                <IconButton aria-label="Période suivante" onClick={onNext}>
                  <ChevronRightRounded />
                </IconButton>
              </Tooltip>
            </Stack>
          )}
          <Typography
            component="h1"
            aria-live="polite"
            sx={{
              flex: 1,
              minWidth: 0,
              ml: { md: 2 },
              fontSize: { xs: "1rem", md: "1.125rem" },
              fontWeight: 750,
              letterSpacing: "-0.01em",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {title}
          </Typography>
          {mobile && (
            <Tooltip title="Aujourd'hui">
              <IconButton aria-label="Aujourd'hui" onClick={onToday}>
                <TodayRounded />
              </IconButton>
            </Tooltip>
          )}
          <ViewSwitcher mobile={mobile} view={view} onChange={onChangeView} />
          {sync.visible && !mobile && (
            <Tooltip title={syncLabel}>
              <IconButton
                aria-label={syncLabel}
                aria-disabled={sync.fetching}
                color={sync.error && !sync.fetching ? "error" : "default"}
                onClick={() => {
                  if (!sync.fetching) sync.onRefresh()
                }}
                sx={{
                  "@keyframes tcSpin": {
                    to: { transform: "rotate(-360deg)" },
                  },
                  "& svg": sync.fetching
                    ? { animation: "tcSpin 900ms linear infinite" }
                    : {},
                  "@media (prefers-reduced-motion: reduce)": {
                    "& svg": { animation: "none" },
                  },
                }}
              >
                <SyncRounded />
              </IconButton>
            </Tooltip>
          )}
        </>
      )}

      {!hasCalendars && <Box sx={{ flex: 1 }} />}

      {hasCalendars && <SearchButton compact={mobile} onClick={onSearch} />}
      {hasCalendars && !mobile && (
        <AppButton
          size="small"
          startIcon={<AddRounded />}
          onClick={onAddCalendar}
        >
          Ajouter
        </AppButton>
      )}
      {hasCalendars && (
        <>
          <Tooltip title="Plus d’actions">
            <IconButton
              aria-label={
                mobile && sync.visible && sync.error
                  ? "Plus d’actions (synchronisation échouée)"
                  : "Plus d’actions"
              }
              aria-haspopup="menu"
              aria-expanded={moreAnchor !== null}
              onClick={(event) => setMoreAnchor(event.currentTarget)}
            >
              <Badge
                variant="dot"
                color="error"
                invisible={!(mobile && sync.visible && sync.error)}
              >
                <MoreHorizRounded />
              </Badge>
            </IconButton>
          </Tooltip>
          <Menu
            anchorEl={moreAnchor}
            open={moreAnchor !== null}
            onClose={closeMore}
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            transformOrigin={{ vertical: "top", horizontal: "right" }}
          >
            {mobile && (
              <MenuItem
                onClick={() => {
                  closeMore()
                  onAddCalendar()
                }}
              >
                <ListItemIcon>
                  <AddRounded fontSize="small" />
                </ListItemIcon>
                <ListItemText>Ajouter un calendrier</ListItemText>
              </MenuItem>
            )}
            {mobile && sync.visible && (
              <MenuItem
                disabled={sync.fetching}
                onClick={() => {
                  closeMore()
                  sync.onRefresh()
                }}
              >
                <ListItemIcon
                  sx={{ color: sync.error ? "error.main" : undefined }}
                >
                  <SyncRounded fontSize="small" />
                </ListItemIcon>
                <ListItemText
                  primary="Synchroniser"
                  secondary={
                    sync.error ? "Échec de la synchronisation" : syncLabel
                  }
                />
              </MenuItem>
            )}
            <MenuItem
              onClick={() => {
                closeMore()
                onExport()
              }}
            >
              <ListItemIcon>
                <CalendarMonthRounded fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary="Exporter (.ics)"
                secondary="Calendriers affichés"
              />
            </MenuItem>
            <MenuItem
              onClick={() => {
                closeMore()
                onPrint()
              }}
            >
              <ListItemIcon>
                <PrintRounded fontSize="small" />
              </ListItemIcon>
              <ListItemText>Imprimer</ListItemText>
            </MenuItem>
          </Menu>
        </>
      )}
      {!mobile && (
        <>
          {hasCalendars && (
            <Tooltip title="Raccourcis clavier (?)">
              <IconButton
                aria-label="Raccourcis clavier"
                onClick={onShowShortcuts}
              >
                <KeyboardRounded />
              </IconButton>
            </Tooltip>
          )}
          <ThemeModeToggle />
        </>
      )}
      {mobile && !hasCalendars && <ThemeModeToggle />}
    </Box>
  )
}
