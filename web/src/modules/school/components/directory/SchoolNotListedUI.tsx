import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { SurfaceCard } from "@/design/components"
import { AppCTAs } from "@/modules/home/components/AppCTAs"

/** Reassures students whose school is missing: any iCal export works. */
export function SchoolNotListedUI() {
  return (
    <Box component="aside" sx={{ mt: { xs: 14, md: 20 } }}>
      <SurfaceCard tone="sunken" padding="lg">
        <Stack spacing={5} sx={{ alignItems: "center", textAlign: "center" }}>
          <Typography variant="h2" component="h3">
            Votre établissement n&apos;est pas listé ?
          </Typography>
          <Typography sx={{ color: "text.secondary", maxWidth: 640 }}>
            Pas de problème ! TimeCalendar fonctionne avec la plupart des
            établissements qui permettent l&apos;export iCal. Vous pouvez
            importer votre emploi du temps directement depuis votre système
            scolaire.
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
