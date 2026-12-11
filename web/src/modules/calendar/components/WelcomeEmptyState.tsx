import AutoAwesomeRounded from "@mui/icons-material/AutoAwesomeRounded"
import LinkRounded from "@mui/icons-material/LinkRounded"
import SchoolRounded from "@mui/icons-material/SchoolRounded"
import ShareRounded from "@mui/icons-material/ShareRounded"
import Box from "@mui/material/Box"
import ButtonBase from "@mui/material/ButtonBase"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { EventTilePreview } from "@/design/components"
import type { AddCalendarTab } from "./AddCalendarDialog"

export type WelcomeEmptyStateProps = {
  onAdd: (tab: AddCalendarTab) => void
  onTryDemo: () => void
}

function ActionCard({
  icon,
  title,
  description,
  onClick,
  primary = false,
}: {
  icon: ReactNode
  title: string
  description: string
  onClick: () => void
  primary?: boolean
}) {
  return (
    <ButtonBase
      onClick={onClick}
      sx={(theme) => {
        const { palette } = theme.vars ?? theme
        return {
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "flex-start",
          gap: 3,
          width: "100%",
          textAlign: "start",
          p: 4,
          borderRadius: `${theme.design.radius.lg}px`,
          border: "1px solid",
          borderColor: primary
            ? palette.accent.default
            : palette.border.default,
          backgroundColor: primary ? palette.accent.subtle : palette.bg.surface,
          transition: "border-color 120ms, box-shadow 120ms",
          "&:hover": {
            borderColor: primary ? palette.accent.hover : palette.border.strong,
            boxShadow: palette.elevation.sm,
          },
          "&.Mui-focusVisible": {
            outline: `2px solid ${palette.border.focus}`,
            outlineOffset: 2,
          },
        }
      }}
    >
      <Box
        aria-hidden
        sx={(theme) => {
          const { palette } = theme.vars ?? theme
          return {
            display: "flex",
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            width: 36,
            height: 36,
            borderRadius: `${theme.design.radius.md}px`,
            backgroundColor: primary
              ? palette.accent.default
              : palette.bg.sunken,
            color: primary ? palette.fg.onAccent : palette.fg.muted,
            "& > svg": { fontSize: 20 },
          }
        }}
      >
        {icon}
      </Box>
      <Box>
        <Typography sx={{ fontWeight: 700, lineHeight: 1.35 }}>
          {title}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
          {description}
        </Typography>
      </Box>
    </ButtonBase>
  )
}

/** The first visit: how to bring a timetable in, or try the demo in one click. */
export function WelcomeEmptyState({
  onAdd,
  onTryDemo,
}: WelcomeEmptyStateProps) {
  return (
    <Box sx={{ height: "100%", overflowY: "auto" }}>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            md: "minmax(0, 1.1fr) minmax(0, 0.9fr)",
          },
          gap: { xs: 8, md: 12 },
          alignItems: "center",
          maxWidth: 1080,
          mx: "auto",
          px: { xs: 4, md: 8 },
          py: { xs: 8, md: 16 },
        }}
      >
        <Stack spacing={6}>
          <Stack spacing={3}>
            <Typography
              variant="h1"
              component="h1"
              sx={{ fontSize: { xs: "2rem", md: "2.5rem" } }}
            >
              Votre emploi du temps, enfin lisible.
            </Typography>
            <Typography sx={{ color: "text.secondary", maxWidth: 520 }}>
              Ajoutez le calendrier de votre formation : il reste dans ce
              navigateur, s’ouvre instantanément et se met à jour tout seul.
            </Typography>
          </Stack>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 3,
            }}
          >
            <ActionCard
              primary
              icon={<SchoolRounded />}
              title="Choisir mon établissement"
              description="Retrouvez votre université et vos groupes."
              onClick={() => onAdd("school")}
            />
            <ActionCard
              icon={<LinkRounded />}
              title="Importer un lien iCal"
              description="Collez le lien .ics exporté depuis votre ENT."
              onClick={() => onAdd("ical")}
            />
            <ActionCard
              icon={<ShareRounded />}
              title="Ouvrir un lien partagé"
              description="Un camarade vous a envoyé son calendrier."
              onClick={() => onAdd("shared")}
            />
            <ActionCard
              icon={<AutoAwesomeRounded />}
              title="Essayer la démo"
              description="Une semaine de licence, prête en un clic."
              onClick={onTryDemo}
            />
          </Box>
        </Stack>
        <Box
          aria-hidden
          sx={(theme) => {
            const { palette } = theme.vars ?? theme
            return {
              display: { xs: "none", md: "grid" },
              gap: 3,
              p: 6,
              borderRadius: `${theme.design.radius.xl}px`,
              border: `1px solid ${palette.border.default}`,
              backgroundColor: palette.calendar.canvas,
              boxShadow: palette.elevation.md,
              transform: "rotate(-1.5deg)",
            }
          }}
        >
          <EventTilePreview
            title="Algorithmique avancée"
            time="08:30 – 10:30"
            location="Amphi A"
            color="#3B82F6"
            height={84}
          />
          <EventTilePreview
            title="Bases de données · TD"
            time="10:45 – 12:15"
            location="Salle B204"
            color="#10B981"
            height={72}
          />
          <EventTilePreview
            title="Développement web · TP"
            time="14:00 – 17:00"
            location="Labo info 3"
            color="#F59E0B"
            height={104}
          />
        </Box>
      </Box>
    </Box>
  )
}
