import NotificationsActiveOutlined from "@mui/icons-material/NotificationsActiveOutlined"
import TodayOutlined from "@mui/icons-material/TodayOutlined"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { SectionIconTile } from "@/components/ui/SectionIconTile"
import enHomeDarkShot from "@/modules/home/assets/screenshots/en-home-dark.webp"
import enHomeShot from "@/modules/home/assets/screenshots/en-home.webp"
import frHomeDarkShot from "@/modules/home/assets/screenshots/fr-home-dark.webp"
import frHomeShot from "@/modules/home/assets/screenshots/fr-home.webp"
import { LockScreenNotifications } from "@/modules/home/components/LockScreenNotifications"
import { ScreenshotCrop } from "@/modules/home/components/ScreenshotCrop"

/** Side-by-side Today card and scroll-triggered Lock-Screen Notifications plates. */
export function TodayAndAlertsSectionUI() {
  const { t, i18n } = useTranslation("home")
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false
  const homeSrc = isEn ? enHomeShot : frHomeShot
  const homeDarkSrc = isEn ? enHomeDarkShot : frHomeDarkShot

  return (
    <Box
      component="section"
      sx={{
        py: { xs: 8, md: 12 },
        borderTop: 1,
        borderColor: "border.subtle",
      }}
    >
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "grid",
            // The title of a notification stays on one line: it must not
            // make the column wider than the screen.
            gridTemplateColumns: {
              xs: "minmax(0, 1fr)",
              md: "repeat(2, minmax(0, 1fr))",
            },
            gap: { xs: 10, md: 8 },
            alignItems: "stretch",
          }}
        >
          <Stack
            spacing={4}
            sx={{ justifyContent: "space-between", height: "100%" }}
          >
            <Stack spacing={2}>
              <SectionIconTile icon={<TodayOutlined />} />
              <Typography
                variant="h2"
                component="h2"
                sx={{
                  fontSize: { xs: "1.65rem", md: "2rem" },
                  lineHeight: 1.15,
                  letterSpacing: "-0.025em",
                }}
              >
                {t("features.today.title")}
              </Typography>
              <Typography
                sx={{
                  color: "text.secondary",
                  fontSize: "1rem",
                  lineHeight: 1.65,
                }}
              >
                {t("features.today.body")}
              </Typography>
            </Stack>

            <Box
              sx={(theme) => ({
                borderRadius: "26px",
                backgroundColor: "#E8A2F1",
                px: { xs: 3, sm: 5 },
                py: { xs: 4, sm: 6 },
                display: "flex",
                alignItems: "center",
                flex: 1,
                ...theme.applyStyles("dark", { backgroundColor: "#331E3E" }),
              })}
            >
              <ScreenshotCrop
                src={homeSrc}
                darkSrc={homeDarkSrc}
                alt={t("features.today.alt")}
                x={24}
                y={485}
                w={1158}
                h={975}
                radius={20}
                sx={{ width: "100%", transform: "rotate(-1deg)" }}
              />
            </Box>
          </Stack>

          <Stack
            spacing={4}
            sx={{ justifyContent: "space-between", height: "100%" }}
          >
            <Stack spacing={2}>
              <SectionIconTile icon={<NotificationsActiveOutlined />} />
              <Typography
                variant="h2"
                component="h2"
                sx={{
                  fontSize: { xs: "1.65rem", md: "2rem" },
                  lineHeight: 1.15,
                  letterSpacing: "-0.025em",
                }}
              >
                {t("features.notifications.title")}
              </Typography>
              <Typography
                sx={{
                  color: "text.secondary",
                  fontSize: "1rem",
                  lineHeight: 1.65,
                }}
              >
                {t("features.notifications.body")}
              </Typography>
            </Stack>

            <Box
              sx={(theme) => ({
                borderRadius: "26px",
                backgroundColor: "#A9EB9C",
                px: { xs: 3, sm: 5 },
                pt: { xs: 4, sm: 5 },
                pb: 0,
                overflow: "hidden",
                display: "flex",
                alignItems: "flex-end",
                flex: 1,
                ...theme.applyStyles("dark", { backgroundColor: "#173320" }),
              })}
            >
              <LockScreenNotifications />
            </Box>
          </Stack>
        </Box>
      </Container>
    </Box>
  )
}
