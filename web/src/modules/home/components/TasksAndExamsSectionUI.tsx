import ChecklistRounded from "@mui/icons-material/ChecklistRounded"
import Box from "@mui/material/Box"
import Container from "@mui/material/Container"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { SectionIconTile } from "@/components/ui/SectionIconTile"
import enTasksDarkShot from "@/modules/home/assets/screenshots/en-tasks-dark.webp"
import enTasksShot from "@/modules/home/assets/screenshots/en-tasks.webp"
import frTasksDarkShot from "@/modules/home/assets/screenshots/fr-tasks-dark.webp"
import frTasksShot from "@/modules/home/assets/screenshots/fr-tasks.webp"
import { PhoneFrame } from "@/modules/home/components/PhoneFrame"
import { TasksInteractiveCards } from "@/modules/home/components/TasksInteractiveCards"

/** Wide Tasks & Exams section with interactive checklist/exams cards and real Tasks screenshot. */
export function TasksAndExamsSectionUI() {
  const { t, i18n } = useTranslation("home")
  const isEn = i18n.resolvedLanguage?.startsWith("en") ?? false
  const tasksShot = isEn ? enTasksShot : frTasksShot
  const tasksDarkShot = isEn ? enTasksDarkShot : frTasksDarkShot

  return (
    <Box
      component="section"
      sx={{
        py: { xs: 10, md: 14 },
        borderTop: 1,
        borderColor: "border.subtle",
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
            <SectionIconTile icon={<ChecklistRounded />} />
            <Typography
              variant="h2"
              component="h2"
              sx={{
                fontSize: { xs: "1.8rem", md: "2.35rem" },
                lineHeight: 1.1,
                letterSpacing: "-0.03em",
              }}
            >
              {t("features.tasks.title")}
            </Typography>
          </Stack>
          <Typography
            sx={{
              color: "text.secondary",
              fontSize: "1.05rem",
              lineHeight: 1.65,
            }}
          >
            {t("features.tasks.body")}
          </Typography>
        </Box>

        <Box
          sx={(theme) => ({
            borderRadius: "28px",
            backgroundColor: "#FFE15A",
            px: { xs: 3, sm: 6, md: 7 },
            py: { xs: 5, sm: 7 },
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1.22fr 0.78fr" },
            gap: { xs: 5, md: 6 },
            alignItems: "center",
            ...theme.applyStyles("dark", { backgroundColor: "#332A0E" }),
          })}
        >
          <TasksInteractiveCards />
          <Box sx={{ display: "flex", justifyContent: "center" }}>
            <PhoneFrame
              lightSrc={tasksShot}
              darkSrc={tasksDarkShot}
              alt={t("features.tasks.screenshotAlt")}
              sx={{
                width: { xs: "78%", sm: 280, md: "100%" },
                maxWidth: 310,
                transform: { md: "rotate(2deg)" },
              }}
            />
          </Box>
        </Box>
      </Container>
    </Box>
  )
}
