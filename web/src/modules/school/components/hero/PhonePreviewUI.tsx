import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { PhoneScheduleUI } from "./PhoneScheduleUI"

/** A phone showing today's courses at the school. */
export function PhonePreviewUI({ schoolName }: { schoolName: string }) {
  const { t } = useTranslation("school")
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
            {t("hero.phone.appName")}
          </Typography>
          <Typography
            noWrap
            sx={{ fontSize: "0.8125rem", color: "text.secondary" }}
          >
            {schoolName}
          </Typography>
          <Typography sx={{ fontSize: "0.8125rem", fontWeight: 700, mb: 3 }}>
            {t("hero.phone.today")}
          </Typography>
          <PhoneScheduleUI />
        </Box>
      </Box>
    </Box>
  )
}
