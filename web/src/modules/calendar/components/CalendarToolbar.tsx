import AddRounded from "@mui/icons-material/AddRounded"
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import KeyboardRounded from "@mui/icons-material/KeyboardRounded"
import MenuRounded from "@mui/icons-material/MenuRounded"
import SyncRounded from "@mui/icons-material/SyncRounded"
import TodayRounded from "@mui/icons-material/TodayRounded"
import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import IconButton from "@mui/material/IconButton"
import Stack from "@mui/material/Stack"
import ToggleButton from "@mui/material/ToggleButton"
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup"
import Tooltip from "@mui/material/Tooltip"
import Typography from "@mui/material/Typography"
import { Link } from "@tanstack/react-router"
import { format } from "date-fns"
import { fr } from "date-fns/locale"
import { AppButton, BrandMark, ThemeModeToggle } from "@/design/components"
import type { CalendarViewMode } from "../types"

const VIEW_OPTIONS: readonly {
  value: CalendarViewMode
  label: string
  shortcut: string
}[] = [
  { value: "workWeek", label: "5 jours", shortcut: "5" },
  { value: "week", label: "Semaine", shortcut: "W" },
  { value: "day", label: "Jour", shortcut: "D" },
  { value: "agenda", label: "Agenda", shortcut: "A" },
]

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
  sync,
}: CalendarToolbarProps) {
  const options = mobile
    ? VIEW_OPTIONS.filter(
        (option) => option.value === "day" || option.value === "agenda",
      )
    : VIEW_OPTIONS
  const selectedView = mobile && view !== "agenda" ? "day" : view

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
          <ToggleButtonGroup
            exclusive
            size="small"
            value={selectedView}
            onChange={(_, value: CalendarViewMode | null) => {
              if (value) onChangeView(value)
            }}
            aria-label="Vue du calendrier"
            sx={(theme) => {
              const { palette } = theme.vars ?? theme
              return {
                bgcolor: palette.bg.sunken,
                borderRadius: "10px",
                p: "3px",
                gap: "2px",
                "& .MuiToggleButton-root": {
                  border: 0,
                  borderRadius: "8px !important",
                  px: { xs: 2, md: 3 },
                  py: 1,
                  fontSize: "0.8125rem",
                  fontWeight: 650,
                  lineHeight: 1.4,
                  color: palette.fg.muted,
                  textTransform: "none",
                  "&.Mui-selected": {
                    color: palette.fg.default,
                    bgcolor: palette.bg.surface,
                    boxShadow: palette.elevation.sm,
                  },
                  "&.Mui-selected:hover": { bgcolor: palette.bg.surface },
                },
              }
            }}
          >
            {options.map((option) => (
              <ToggleButton
                key={option.value}
                value={option.value}
                aria-keyshortcuts={option.shortcut}
              >
                {option.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          {sync.visible && (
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

      {hasCalendars &&
        (mobile ? (
          <Tooltip title="Ajouter un calendrier">
            <IconButton
              aria-label="Ajouter un calendrier"
              onClick={onAddCalendar}
            >
              <AddRounded />
            </IconButton>
          </Tooltip>
        ) : (
          <AppButton
            size="small"
            startIcon={<AddRounded />}
            onClick={onAddCalendar}
          >
            Ajouter
          </AppButton>
        ))}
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
