import PowerRounded from "@mui/icons-material/PowerRounded"
import SyncRounded from "@mui/icons-material/SyncRounded"
import TuneRounded from "@mui/icons-material/TuneRounded"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import { SectionIconTile } from "@/components/ui/SectionIconTile"

export function AboutProcessUI() {
  const { t } = useTranslation("about")
  const headingId = useId()

  const steps = [
    {
      key: "connection",
      icon: <PowerRounded />,
      title: t("process.connection.title"),
      body: t("process.connection.body"),
    },
    {
      key: "processing",
      icon: <TuneRounded />,
      title: t("process.processing.title"),
      body: t("process.processing.body"),
    },
    {
      key: "sync",
      icon: <SyncRounded />,
      title: t("process.sync.title"),
      body: t("process.sync.body"),
    },
  ]

  return (
    <Box
      component="section"
      aria-labelledby={headingId}
      sx={{
        py: { xs: 12, md: 16 },
        backgroundColor: "bg.sunken",
        borderBlock: 1,
        borderColor: "border.subtle",
      }}
    >
      <Container maxWidth="lg">
        <Grid container spacing={{ xs: 8, md: 12 }}>
          <Grid size={{ xs: 12, md: 5 }}>
            <Stack spacing={3}>
              <Typography
                id={headingId}
                variant="h2"
                component="h2"
                sx={{
                  fontSize: { xs: "1.85rem", md: "2.35rem" },
                  lineHeight: 1.12,
                  letterSpacing: "-0.03em",
                }}
              >
                {t("process.title")}
              </Typography>
              <Typography
                sx={{
                  color: "text.secondary",
                  fontSize: "1.025rem",
                  lineHeight: 1.65,
                }}
              >
                {t("process.subtitle")}
              </Typography>
            </Stack>
          </Grid>

          <Grid size={{ xs: 12, md: 7 }}>
            <Stack component="ul" sx={{ m: 0, p: 0, listStyle: "none" }}>
              {steps.map((step, index) => (
                <Box
                  component="li"
                  key={step.key}
                  sx={{
                    py: index === 0 ? 0 : 5,
                    pb: index === steps.length - 1 ? 0 : 5,
                    borderTop: index === 0 ? 0 : 1,
                    borderColor: "border.default",
                  }}
                >
                  <Stack
                    direction="row"
                    spacing={3}
                    sx={{ alignItems: "flex-start" }}
                  >
                    <SectionIconTile
                      icon={step.icon}
                      variant="paper"
                      size="md"
                    />
                    <Box>
                      <Typography
                        variant="h3"
                        component="h3"
                        sx={{
                          fontSize:
                            index === 0
                              ? { xs: "1.25rem", md: "1.4rem" }
                              : "1.2rem",
                        }}
                      >
                        {step.title}
                      </Typography>
                      <Typography
                        variant="body2"
                        sx={{
                          color: "text.secondary",
                          mt: 1.25,
                          lineHeight: 1.6,
                        }}
                      >
                        {step.body}
                      </Typography>
                    </Box>
                  </Stack>
                </Box>
              ))}
            </Stack>
          </Grid>
        </Grid>
      </Container>
    </Box>
  )
}
