import CalendarMonthRounded from "@mui/icons-material/CalendarMonthRounded"
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import LinkRounded from "@mui/icons-material/LinkRounded"
import MoreVertRounded from "@mui/icons-material/MoreVertRounded"
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded"
import PrintRounded from "@mui/icons-material/PrintRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import TodayRounded from "@mui/icons-material/TodayRounded"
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
import { formatDistanceToNowStrict } from "date-fns"
import { fr } from "date-fns/locale"
import { useState, type ReactNode } from "react"
import {
  AppButton,
  BrandMark,
  StatusBadge,
  ThemeModeToggle,
} from "@/design/components"
import { SearchButton } from "@/modules/calendar/components/SearchButton"
import { ViewSwitcher } from "@/modules/calendar/components/ViewSwitcher"
import type { CalendarViewMode } from "@/modules/calendar/types"

export type PublicTimetableHeaderProps = {
  mobile: boolean
  name: string
  schoolName: string | null
  /** ISO instant of the timetable's last update. */
  updatedAt: string | null
  now: Date
  /** The visible period, e.g. "14 – 18 déc. 2026". */
  title: string
  view: CalendarViewMode
  onChangeView: (view: CalendarViewMode) => void
  onPrevious: () => void
  onNext: () => void
  onToday: () => void
  onOpenInWebApp: () => void
  onSearch: () => void
  onDownload: () => void
  onPrint: () => void
  onCopyLink: () => void
}

const formatUpdatedAt = (updatedAt: string, now: Date) => {
  const date = new Date(updatedAt)
  if (Number.isNaN(date.getTime())) return null
  if (now.getTime() - date.getTime() < 60_000) return "Mis à jour à l’instant"
  return `Mis à jour il y a ${formatDistanceToNowStrict(date, { locale: fr })}`
}

function ActionIcon({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip title={label}>
      <IconButton aria-label={label} onClick={onClick}>
        {children}
      </IconButton>
    </Tooltip>
  )
}

/** The chrome of the public timetable: identity, navigation, views, actions. */
export function PublicTimetableHeader({
  mobile,
  name,
  schoolName,
  updatedAt,
  now,
  title,
  view,
  onChangeView,
  onPrevious,
  onNext,
  onToday,
  onOpenInWebApp,
  onSearch,
  onDownload,
  onPrint,
  onCopyLink,
}: PublicTimetableHeaderProps) {
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
  const updated = updatedAt ? formatUpdatedAt(updatedAt, now) : null
  const closeMenu = () => setMenuAnchor(null)
  const menuAction = (action: () => void) => () => {
    closeMenu()
    action()
  }

  return (
    <Box
      component="header"
      sx={{
        flexShrink: 0,
        borderBottom: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: { xs: 1, md: 2 },
          minHeight: { xs: 56, md: 64 },
          px: { xs: 2, md: 4 },
        }}
      >
        <Box
          component={Link}
          to="/"
          aria-label="TimeCalendar, accueil"
          sx={{
            display: "inline-flex",
            textDecoration: "none",
            borderRadius: "8px",
            mr: { xs: 1, md: 2 },
            flexShrink: 0,
          }}
        >
          <BrandMark size="sm" glyphOnly={mobile} />
        </Box>
        {!mobile && (
          <Box
            aria-hidden
            sx={{ width: "1px", height: 28, bgcolor: "divider", mr: 2 }}
          />
        )}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            component="h1"
            sx={{
              fontSize: { xs: "0.9375rem", md: "1.0625rem" },
              fontWeight: 750,
              letterSpacing: "-0.01em",
              lineHeight: 1.3,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {name}
          </Typography>
          <Stack
            direction="row"
            spacing={2}
            sx={{ alignItems: "center", minWidth: 0, overflow: "hidden" }}
          >
            {schoolName && !mobile && (
              <StatusBadge
                tone="accent"
                icon={<SchoolRounded aria-hidden />}
                label={
                  <Box
                    component="span"
                    sx={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      maxWidth: 280,
                    }}
                  >
                    {schoolName}
                  </Box>
                }
              />
            )}
            {(updated || (mobile && schoolName)) && (
              <Typography
                variant="caption"
                sx={{
                  color: "text.secondary",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {mobile
                  ? [schoolName, updated].filter(Boolean).join(" · ")
                  : updated}
              </Typography>
            )}
          </Stack>
        </Box>

        <SearchButton compact={mobile} onClick={onSearch} />
        {!mobile && (
          <>
            <ActionIcon label="Télécharger .ics" onClick={onDownload}>
              <CalendarMonthRounded />
            </ActionIcon>
            <ActionIcon label="Imprimer" onClick={onPrint}>
              <PrintRounded />
            </ActionIcon>
            <ActionIcon label="Copier le lien" onClick={onCopyLink}>
              <LinkRounded />
            </ActionIcon>
          </>
        )}
        <ThemeModeToggle />
        {mobile ? (
          <>
            <Tooltip title="Plus d’actions">
              <IconButton
                aria-label="Plus d’actions"
                aria-haspopup="menu"
                aria-expanded={menuAnchor !== null}
                onClick={(event) => setMenuAnchor(event.currentTarget)}
              >
                <MoreVertRounded />
              </IconButton>
            </Tooltip>
            <Menu
              anchorEl={menuAnchor}
              open={menuAnchor !== null}
              onClose={closeMenu}
              anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
              transformOrigin={{ vertical: "top", horizontal: "right" }}
            >
              <MenuItem onClick={menuAction(onOpenInWebApp)}>
                <ListItemIcon>
                  <OpenInNewRounded fontSize="small" />
                </ListItemIcon>
                <ListItemText>Ouvrir dans l’app web</ListItemText>
              </MenuItem>
              <MenuItem onClick={menuAction(onDownload)}>
                <ListItemIcon>
                  <CalendarMonthRounded fontSize="small" />
                </ListItemIcon>
                <ListItemText>Télécharger .ics</ListItemText>
              </MenuItem>
              <MenuItem onClick={menuAction(onPrint)}>
                <ListItemIcon>
                  <PrintRounded fontSize="small" />
                </ListItemIcon>
                <ListItemText>Imprimer</ListItemText>
              </MenuItem>
              <MenuItem onClick={menuAction(onCopyLink)}>
                <ListItemIcon>
                  <LinkRounded fontSize="small" />
                </ListItemIcon>
                <ListItemText>Copier le lien</ListItemText>
              </MenuItem>
            </Menu>
          </>
        ) : (
          <AppButton
            size="small"
            startIcon={<OpenInNewRounded />}
            onClick={onOpenInWebApp}
            sx={{ ml: 1, flexShrink: 0 }}
          >
            Ouvrir dans l’app web
          </AppButton>
        )}
      </Box>

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: { xs: 1, md: 2 },
          minHeight: 52,
          px: { xs: 2, md: 4 },
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        {!mobile && (
          <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
            <Tooltip title="Période précédente (←)">
              <IconButton aria-label="Période précédente" onClick={onPrevious}>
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
          component="h2"
          aria-live="polite"
          sx={{
            flex: 1,
            minWidth: 0,
            ml: { xs: 2, md: 2 },
            fontSize: { xs: "0.9375rem", md: "1rem" },
            fontWeight: 700,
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
      </Box>
    </Box>
  )
}
