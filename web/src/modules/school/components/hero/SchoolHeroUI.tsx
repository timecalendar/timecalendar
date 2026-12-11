import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import { formatUniversityName } from "@/modules/school/business/school"
import type { School } from "@/modules/school/types/school"
import { PhonePreviewUI } from "./PhonePreviewUI"
import { SchoolHeroLogoUI } from "./SchoolHeroLogoUI"

type SchoolHeroUIProps = {
  school: Pick<School, "name" | "imageUrl">
}

export function SchoolHeroUI({ school }: SchoolHeroUIProps) {
  return (
    <Box component="section" sx={{ py: { xs: 12, md: 20 } }}>
      <Container maxWidth="lg">
        <Grid
          container
          spacing={{ xs: 10, md: 12 }}
          sx={{ alignItems: "center" }}
          id="school-hero-container"
        >
          <Grid size={{ xs: 12, md: 7 }}>
            <Stack
              spacing={7}
              sx={{
                alignItems: { xs: "center", md: "flex-start" },
                textAlign: { xs: "center", md: "start" },
              }}
            >
              <SchoolHeroLogoUI name={school.name} imageUrl={school.imageUrl} />
              <Stack spacing={4}>
                <Typography
                  variant="h1"
                  component="h1"
                  sx={{ fontSize: { xs: "2.25rem", md: "2.75rem" } }}
                >
                  Consultez votre emploi du temps
                  <br />à{" "}
                  <Box component="span" sx={{ color: "accent.fg" }}>
                    {formatUniversityName(school.name)}
                  </Box>
                </Typography>
                <Typography
                  sx={{ color: "text.secondary", fontSize: "1.125rem" }}
                >
                  Accédez facilement à vos cours et soyez averti des changements
                  en temps réel.
                </Typography>
              </Stack>
              <Stack
                direction="row"
                spacing={2}
                useFlexGap
                sx={{
                  flexWrap: "wrap",
                  justifyContent: { xs: "center", md: "flex-start" },
                }}
              >
                <AppCTAs />
              </Stack>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, md: 5 }}>
            <PhonePreviewUI schoolName={school.name} />
          </Grid>
        </Grid>
      </Container>
    </Box>
  )
}
