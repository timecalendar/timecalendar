import SchoolOutlined from "@mui/icons-material/SchoolOutlined"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"

/** Separate Upcoming Exams countdown card matching the mobile Tasks screen. */
export function ExamsCardUI() {
  const { t } = useTranslation("home")

  const exams = [
    {
      title: t("features.tasks.exams.oneTitle"),
      when: t("features.tasks.exams.oneWhen"),
      days: t("features.tasks.exams.oneDays"),
    },
    {
      title: t("features.tasks.exams.twoTitle"),
      when: t("features.tasks.exams.twoWhen"),
      days: t("features.tasks.exams.twoDays"),
    },
    {
      title: t("features.tasks.exams.threeTitle"),
      when: t("features.tasks.exams.threeWhen"),
      days: t("features.tasks.exams.threeDays"),
    },
  ]

  return (
    <Box
      sx={(theme) => ({
        borderRadius: "24px",
        backgroundColor: "#FFFFFF",
        color: "#1C1B19",
        border: "1px solid",
        borderColor: (theme.vars ?? theme).palette.border.default,
        p: { xs: 2.5, sm: 3.5 },
        boxShadow:
          "0 2px 4px rgba(28, 27, 25, 0.06), 0 14px 28px -14px rgba(28, 27, 25, 0.18)",
        ...theme.applyStyles("dark", {
          backgroundColor: "#18181B",
          color: "#EDEDEC",
          borderColor: "#2D2D32",
        }),
      })}
    >
      <Typography
        variant="caption"
        component="p"
        sx={{ color: "accent.fg", fontWeight: 750, mb: 1.5, px: 0.5 }}
      >
        {t("features.tasks.examsHeading")}
      </Typography>
      <Box
        sx={(theme) => ({
          borderRadius: "18px",
          backgroundColor: "#FBF0F2",
          px: 2.25,
          ...theme.applyStyles("dark", { backgroundColor: "#271E22" }),
        })}
      >
        <Stack
          component="ul"
          spacing={0}
          sx={{ m: 0, p: 0, listStyle: "none" }}
        >
          {exams.map((exam, index) => (
            <Box
              component="li"
              key={exam.title}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 2,
                py: 1.75,
                borderTop: index === 0 ? 0 : 1,
                borderColor: "border.subtle",
              }}
            >
              <SchoolOutlined
                sx={{ fontSize: 22, color: "text.secondary", flexShrink: 0 }}
                aria-hidden
              />
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: 700, lineHeight: 1.3 }}
                >
                  {exam.title}
                </Typography>
                <Typography
                  variant="caption"
                  component="p"
                  sx={{ color: "text.secondary", mt: 0.25 }}
                >
                  {exam.when}
                </Typography>
              </Box>
              <Box
                component="span"
                sx={{
                  px: 1.75,
                  py: 0.5,
                  borderRadius: "999px",
                  backgroundColor: "accent.subtle",
                  color: "accent.fg",
                  fontSize: "0.75rem",
                  fontWeight: 750,
                  flexShrink: 0,
                }}
              >
                {exam.days}
              </Box>
            </Box>
          ))}
        </Stack>
      </Box>
    </Box>
  )
}
