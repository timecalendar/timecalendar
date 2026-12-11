import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"

const RING_RADIUS = 7
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

type TasksCourseHeaderUIProps = {
  doneCount: number
  totalCount: number
}

/** Mobile-faithful class card header with live checklist completion ring. */
export function TasksCourseHeaderUI({
  doneCount,
  totalCount,
}: TasksCourseHeaderUIProps) {
  const { t } = useTranslation("home")
  const progress = totalCount > 0 ? doneCount / totalCount : 0

  return (
    <Box
      sx={(theme) => ({
        display: "flex",
        alignItems: "flex-start",
        gap: 2.25,
        p: 2.5,
        borderRadius: "18px",
        backgroundColor: "#FBF0F2",
        ...theme.applyStyles("dark", { backgroundColor: "#271E22" }),
      })}
    >
      <Stack
        spacing={0.25}
        sx={{
          width: 48,
          flexShrink: 0,
          fontVariantNumeric: "tabular-nums",
          pt: 0.25,
        }}
      >
        <Typography
          sx={{ fontSize: "0.875rem", fontWeight: 700, lineHeight: 1.2 }}
        >
          {t("features.tasks.startTime")}
        </Typography>
        <Typography
          sx={{
            fontSize: "0.75rem",
            color: "text.secondary",
            lineHeight: 1.2,
          }}
        >
          {t("features.tasks.endTime")}
        </Typography>
      </Stack>

      <Box
        aria-hidden
        sx={{
          width: 4,
          alignSelf: "stretch",
          minHeight: 42,
          borderRadius: "999px",
          backgroundColor: "#8A7420",
          flexShrink: 0,
        }}
      />

      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography
          sx={{ fontSize: "1rem", fontWeight: 700, lineHeight: 1.25 }}
        >
          {t("features.tasks.courseTitle")}
        </Typography>
        <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
          {t("features.tasks.courseRoom")}
        </Typography>
      </Box>

      <Stack
        direction="row"
        spacing={0.75}
        sx={(theme) => ({
          alignItems: "center",
          px: 1.5,
          py: 0.4,
          borderRadius: "999px",
          border: "1.5px solid #1D5BC6",
          color: "#1D5BC6",
          fontSize: "0.75rem",
          fontWeight: 700,
          flexShrink: 0,
          ...theme.applyStyles("dark", {
            borderColor: "#8AB6FF",
            color: "#8AB6FF",
          }),
        })}
      >
        <Box
          component="svg"
          viewBox="0 0 20 20"
          aria-hidden
          sx={{
            width: 15,
            height: 15,
            transform: "rotate(-90deg)",
            display: "block",
          }}
        >
          <circle
            cx="10"
            cy="10"
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            opacity={0.25}
          />
          <circle
            cx="10"
            cy="10"
            r={RING_RADIUS}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={RING_CIRCUMFERENCE * (1 - progress)}
            style={{ transition: "stroke-dashoffset 200ms ease" }}
          />
        </Box>
        <span>
          {doneCount}/{totalCount}
        </span>
      </Stack>
    </Box>
  )
}
