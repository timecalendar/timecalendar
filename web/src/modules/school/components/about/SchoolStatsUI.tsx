import EmojiEventsRounded from "@mui/icons-material/EmojiEventsRounded"
import GroupsRounded from "@mui/icons-material/GroupsRounded"
import PlaceRounded from "@mui/icons-material/PlaceRounded"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { TFunction } from "i18next"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { SchoolProfile } from "@/modules/school/types/school"
import { IconTile } from "@/modules/shared/components/ui/PageSection"

type Stat = {
  icon: ReactNode
  value: string
  label: string
}

const schoolStats = (
  { studentCount, campuses }: SchoolProfile,
  t: TFunction<"school">,
): Stat[] => [
  ...(studentCount
    ? [
        {
          icon: <GroupsRounded />,
          value: `${Intl.NumberFormat("fr-FR").format(studentCount)}+`,
          label: t("about.stats.students"),
        },
      ]
    : []),
  ...(campuses.length > 0
    ? [
        {
          icon: <PlaceRounded />,
          value: String(campuses.length),
          label: t("about.stats.campuses"),
        },
      ]
    : []),
  {
    icon: <EmojiEventsRounded />,
    value: t("about.stats.excellence"),
    label: t("about.stats.academic"),
  },
]

/** The school's key figures; hidden when only the generic one is known. */
export function SchoolStatsUI({ profile }: { profile: SchoolProfile }) {
  const { t } = useTranslation("school")
  const stats = schoolStats(profile, t)
  if (stats.length <= 1) return null

  return (
    <Grid container spacing={6} sx={{ mb: 14, justifyContent: "center" }}>
      {stats.map((stat) => (
        <Grid key={stat.label} size={{ xs: 6, md: 4 }}>
          <Stack spacing={3} sx={{ alignItems: "center", textAlign: "center" }}>
            <IconTile size={60} tone="solid">
              {stat.icon}
            </IconTile>
            <Typography variant="h2" component="p">
              {stat.value}
            </Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {stat.label}
            </Typography>
          </Stack>
        </Grid>
      ))}
    </Grid>
  )
}
