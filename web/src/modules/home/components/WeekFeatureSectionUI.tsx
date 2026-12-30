import CalendarMonthOutlined from "@mui/icons-material/CalendarMonthOutlined"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { SectionIconTile } from "@/components/ui/SectionIconTile"
import enCalendarDarkShot from "@/modules/home/assets/screenshots/en-calendar-dark.webp"
import enCalendarShot from "@/modules/home/assets/screenshots/en-calendar.webp"
import frCalendarDarkShot from "@/modules/home/assets/screenshots/fr-calendar-dark.webp"
import frCalendarShot from "@/modules/home/assets/screenshots/fr-calendar.webp"
import { ScreenshotCrop } from "@/modules/home/components/ScreenshotCrop"

/** Open-paper split header paired with a full-width sky-blue plate behind the vertical week grid. */
export function WeekFeatureSectionUI() {
  const { t, i18n } = useTranslation("home")
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false
  const calendarSrc = isEn ? enCalendarShot : frCalendarShot
  const calendarDarkSrc = isEn ? enCalendarDarkShot : frCalendarDarkShot

  return (
    <Box
      component="section"
      sx={{
        borderTop: 1,
        borderColor: "border.subtle",
        py: { xs: 10, md: 14 },
      }}
    >
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
            gap: { xs: 3, md: 8 },
            alignItems: "end",
            mb: { xs: 5, md: 7 },
          }}
        >
          <Stack spacing={2.5}>
            <SectionIconTile icon={<CalendarMonthOutlined />} />
            <Typography
              variant="h2"
              component="h2"
              sx={{
                fontSize: { xs: "1.8rem", md: "2.35rem" },
                lineHeight: 1.1,
                letterSpacing: "-0.03em",
              }}
            >
              {t("features.week.title")}
            </Typography>
          </Stack>
          <Typography
            sx={{
              color: "text.secondary",
              fontSize: "1.05rem",
              lineHeight: 1.65,
            }}
          >
            {t("features.week.body")}
          </Typography>
        </Box>

        <Box
          sx={(theme) => ({
            borderRadius: "28px",
            backgroundColor: "#8DC8FF",
            px: { xs: 3, sm: 8 },
            pt: { xs: 5, sm: 7 },
            pb: 0,
            overflow: "hidden",
            ...theme.applyStyles("dark", { backgroundColor: "#162E4A" }),
          })}
        >
          <ScreenshotCrop
            src={calendarSrc}
            darkSrc={calendarDarkSrc}
            alt={t("features.week.alt")}
            y={330}
            h={1650}
            radius={22}
            sx={{
              width: { xs: "94%", sm: "54%" },
              mx: "auto",
              borderBottomLeftRadius: 0,
              borderBottomRightRadius: 0,
              borderBottom: 0,
            }}
          />
        </Box>
      </Container>
    </Box>
  )
}
