import CloudOffRounded from "@mui/icons-material/CloudOffRounded"
import EventBusyRounded from "@mui/icons-material/EventBusyRounded"
import RefreshRounded from "@mui/icons-material/RefreshRounded"
import Box from "@mui/material/Box"
import Skeleton from "@mui/material/Skeleton"
import Stack from "@mui/material/Stack"
import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"
import {
  AppButton,
  BrandMark,
  EmptyState,
  ThemeModeToggle,
} from "@/design/components"
import { ButtonLink } from "@/modules/shared/components/RouterLink"

/** A bare header and a centred body, for the states without a timetable. */
function StateShell({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        bgcolor: "calendar.canvas",
      }}
    >
      <Box
        component="header"
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: { xs: 56, md: 64 },
          px: { xs: 3, md: 4 },
          borderBottom: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <Box
          component={Link}
          to="/"
          aria-label="TimeCalendar, accueil"
          sx={{ display: "inline-flex", textDecoration: "none" }}
        >
          <BrandMark size="sm" />
        </Box>
        <ThemeModeToggle />
      </Box>
      <Box
        component="main"
        sx={{ flex: 1, display: "grid", placeItems: "center", px: 4 }}
      >
        {children}
      </Box>
    </Box>
  )
}

/** The link points to no timetable: an invalid, unknown or expired token. */
export function PublicTimetableNotFound() {
  return (
    <StateShell>
      <EmptyState
        icon={<EventBusyRounded />}
        titleComponent="h1"
        title="Emploi du temps introuvable"
        description="Ce lien de partage n’existe pas ou a expiré. Demandez un nouveau lien à la personne qui vous l’a envoyé, ou retrouvez l’emploi du temps de votre école."
        action={
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={2}
            sx={{ alignItems: "center" }}
          >
            <ButtonLink to="/app" forward>
              Ouvrir l’app web
            </ButtonLink>
            <ButtonLink to="/ecoles" variant="outlined">
              Trouver mon école
            </ButtonLink>
          </Stack>
        }
      />
    </StateShell>
  )
}

/** The sync failed: nothing about the cause, a way to try again. */
export function PublicTimetableError({ onRetry }: { onRetry: () => void }) {
  return (
    <StateShell>
      <EmptyState
        icon={<CloudOffRounded />}
        titleComponent="h1"
        title="Impossible de charger cet emploi du temps"
        description="Le service est momentanément indisponible, ou votre connexion est interrompue. Réessayez dans un instant."
        action={
          <AppButton startIcon={<RefreshRounded />} onClick={onRetry}>
            Réessayer
          </AppButton>
        }
      />
    </StateShell>
  )
}

const HOURS = 9
const DAYS = 5

/**
 * The timetable's outline while it loads: header bars, then a week grid with a
 * few course blocks. Rendered on the server too, so nothing flashes.
 */
export function PublicTimetableSkeleton() {
  return (
    <Box
      aria-busy="true"
      aria-label="Chargement de l’emploi du temps"
      role="status"
      sx={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        bgcolor: "calendar.canvas",
      }}
    >
      <Box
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
            gap: 3,
            minHeight: { xs: 56, md: 64 },
            px: { xs: 2, md: 4 },
          }}
        >
          <Skeleton variant="rounded" width={32} height={32} />
          <Box sx={{ flex: 1 }}>
            <Skeleton variant="text" width="min(240px, 50%)" height={22} />
            <Skeleton variant="text" width="min(160px, 35%)" height={16} />
          </Box>
          <Skeleton
            variant="rounded"
            width={180}
            height={34}
            sx={{ display: { xs: "none", md: "block" } }}
          />
        </Box>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 3,
            minHeight: 52,
            px: { xs: 2, md: 4 },
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          <Skeleton variant="text" width={180} height={22} sx={{ flex: 1 }} />
          <Skeleton variant="rounded" width={140} height={34} />
        </Box>
      </Box>
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: {
            xs: "48px 1fr",
            md: `56px repeat(${DAYS}, 1fr)`,
          },
          gridTemplateRows: `40px repeat(${HOURS}, 1fr)`,
          gap: "1px",
          p: { xs: 2, md: 4 },
          overflow: "hidden",
        }}
      >
        <Box />
        {Array.from({ length: DAYS }, (_, day) => (
          <Box
            key={`h${day}`}
            sx={{
              display: { xs: day === 0 ? "grid" : "none", md: "grid" },
              placeItems: "center",
            }}
          >
            <Skeleton variant="text" width={56} height={20} />
          </Box>
        ))}
        {Array.from({ length: HOURS }, (_, hour) => (
          <Box key={`r${hour}`} sx={{ display: "contents" }}>
            <Skeleton variant="text" width={32} height={14} />
            {Array.from({ length: DAYS }, (_, day) => (
              <Box
                key={day}
                sx={{
                  display: { xs: day === 0 ? "block" : "none", md: "block" },
                  px: "3px",
                }}
              >
                {(hour * 3 + day * 2) % 5 < 2 && (
                  <Skeleton
                    variant="rounded"
                    height="100%"
                    sx={{ minHeight: 28, borderRadius: "6px" }}
                  />
                )}
              </Box>
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  )
}
