import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { SchoolForSeo } from "@timecalendar/api-client"
import { EventTilePreview } from "@/design/components"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import { formatUniversityName } from "@/modules/school/helpers/school"

type SchoolHeroProps = {
  school: SchoolForSeo
}

const courses = [
  {
    title: "Mathématiques",
    time: "8h – 10h",
    location: "Salle A201",
    color: "#2196F3",
    top: 0,
  },
  {
    title: "Physique",
    time: "10h – 12h",
    location: "Labo B105",
    color: "#4CAF50",
    top: 64,
  },
  {
    title: "TD Chimie",
    time: "13h – 15h",
    location: "C302",
    color: "#FF9800",
    top: 160,
  },
]

/** A phone showing today's courses, drawn with the calendar's own tiles. */
function PhonePreview({ schoolName }: { schoolName: string }) {
  return (
    <Box
      aria-hidden
      sx={(theme) => ({
        width: "100%",
        maxWidth: 400,
        mx: "auto",
        aspectRatio: "1",
        borderRadius: `${theme.design.radius.xl * 1.5}px`,
        backgroundColor: (theme.vars ?? theme).palette.accent.subtle,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        overflow: "hidden",
      })}
    >
      <Box
        sx={{
          width: "80%",
          height: "88%",
          borderRadius: "32px 32px 0 0",
          border: "6px solid #2A2A2E",
          borderBottom: 0,
          backgroundColor: "calendar.canvas",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            position: "absolute",
            top: 0,
            left: "50%",
            transform: "translateX(-50%)",
            width: 112,
            height: 22,
            borderRadius: "0 0 14px 14px",
            backgroundColor: "#2A2A2E",
          }}
        />
        <Stack
          direction="row"
          sx={{
            justifyContent: "space-between",
            px: 5,
            pt: 2,
            fontSize: 11,
            fontWeight: 700,
            color: "text.primary",
          }}
        >
          <span>9:41</span>
          <Box
            sx={{
              width: 18,
              height: 9,
              borderRadius: "2px",
              backgroundColor: "feedback.success.solid",
            }}
          />
        </Stack>
        <Box sx={{ px: 3.5, pt: 4 }}>
          <Typography
            sx={{ fontWeight: 800, color: "accent.fg", fontSize: "1rem" }}
          >
            TimeCalendar
          </Typography>
          <Typography
            noWrap
            sx={{ fontSize: "0.8125rem", color: "text.secondary" }}
          >
            {schoolName}
          </Typography>
          <Typography sx={{ fontSize: "0.8125rem", fontWeight: 700, mb: 3 }}>
            3 cours aujourd&apos;hui
          </Typography>
          <Stack direction="row" spacing={2}>
            <Box sx={{ position: "relative", width: 22, flexShrink: 0 }}>
              {["8h", "10h", "12h", "14h"].map((hour, index) => (
                <Box
                  key={hour}
                  component="span"
                  sx={{
                    position: "absolute",
                    top: index * 64,
                    fontSize: 10,
                    color: "text.secondary",
                  }}
                >
                  {hour}
                </Box>
              ))}
            </Box>
            <Box sx={{ position: "relative", flex: 1 }}>
              {courses.map((course) => (
                <Box
                  key={course.title}
                  sx={{
                    position: "absolute",
                    top: course.top,
                    left: 0,
                    right: 0,
                  }}
                >
                  <EventTilePreview {...course} height={58} />
                </Box>
              ))}
            </Box>
          </Stack>
        </Box>
      </Box>
    </Box>
  )
}

export function SchoolHero({ school }: SchoolHeroProps) {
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
              <Box
                sx={{
                  width: 96,
                  height: 96,
                  borderRadius: "20px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                  backgroundColor: "#FFFFFF",
                  border: 1,
                  borderColor: "border.default",
                }}
              >
                {school.imageUrl && (
                  <img
                    src={school.imageUrl}
                    alt={`Logo ${school.name}`}
                    width={96}
                    height={96}
                    style={{ objectFit: "contain" }}
                  />
                )}
              </Box>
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
            <PhonePreview schoolName={school.name} />
          </Grid>
        </Grid>
      </Container>
    </Box>
  )
}
