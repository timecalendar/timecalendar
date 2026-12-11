import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { SurfaceCard } from "@timecalendar/design/components"
import { AppCTAs } from "@/modules/home/components/AppCTAs"

/** Reassures students whose school is missing: any iCal export works. */
export function SchoolNotListedUI() {
  const { t } = useTranslation("school")
  return (
    <Box component="aside" sx={{ mt: { xs: 14, md: 20 } }}>
      <SurfaceCard tone="sunken" padding="lg">
        <Stack spacing={5} sx={{ alignItems: "center", textAlign: "center" }}>
          <Typography variant="h2" component="h3">
            {t("directory.notListed.title")}
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 640 }}>
            {t("directory.notListed.description")}
          </Typography>
          <Stack
            direction="row"
            spacing={2}
            useFlexGap
            sx={{ flexWrap: "wrap", justifyContent: "center" }}
          >
            <AppCTAs />
          </Stack>
        </Stack>
      </SurfaceCard>
    </Box>
  )
}
