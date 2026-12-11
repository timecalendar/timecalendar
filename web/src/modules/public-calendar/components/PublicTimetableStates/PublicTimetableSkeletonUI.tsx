import Box from "@mui/material/Box"
import Skeleton from "@mui/material/Skeleton"
import { useTranslation } from "react-i18next"

const HOURS = 9
const DAYS = 5

/**
 * The timetable's outline while it loads: header bars, then a week grid with a
 * few course blocks. Rendered on the server too, so nothing flashes.
 */
export function PublicTimetableSkeletonUI() {
  const { t } = useTranslation("publicCalendar")
  return (
    <Box
      aria-busy="true"
      aria-label={t("loading")}
      role="status"
      sx={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        bgcolor: "calendar.canvas",
      }}
    >
      <Box
        sx={{
          flexShrink: 0,
          borderBottom: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 3,
            minHeight: { xs: 56, md: 64 },
            px: { xs: 2, md: 4 },
          }}
        >
          <Skeleton variant="rounded" width={32} height={32} />
          <Box sx={{ flex: 1 }}>
            <Skeleton variant="text" width="min(240px, 50%)" height={22} />
            <Skeleton variant="text" width="min(160px, 35%)" height={16} />
          </Box>
          <Skeleton
            variant="rounded"
            width={180}
            height={34}
            sx={{ display: { xs: "none", md: "block" } }}
          />
        </Box>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 3,
            minHeight: 52,
            px: { xs: 2, md: 4 },
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          <Skeleton variant="text" width={180} height={22} sx={{ flex: 1 }} />
          <Skeleton variant="rounded" width={140} height={34} />
        </Box>
      </Box>
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: "grid",
          gridTemplateColumns: {
            xs: "48px 1fr",
            md: `56px repeat(${DAYS}, 1fr)`,
          },
          gridTemplateRows: `40px repeat(${HOURS}, 1fr)`,
          gap: "1px",
          p: { xs: 2, md: 4 },
          overflow: "hidden",
        }}
      >
        <Box />
        {Array.from({ length: DAYS }, (_, day) => (
          <Box
            key={`h${day}`}
            sx={{
              display: { xs: day === 0 ? "grid" : "none", md: "grid" },
              placeItems: "center",
            }}
          >
            <Skeleton variant="text" width={56} height={20} />
          </Box>
        ))}
        {Array.from({ length: HOURS }, (_, hour) => (
          <Box key={`r${hour}`} sx={{ display: "contents" }}>
            <Skeleton variant="text" width={32} height={14} />
            {Array.from({ length: DAYS }, (_, day) => (
              <Box
                key={day}
                sx={{
                  display: { xs: day === 0 ? "block" : "none", md: "block" },
                  px: "3px",
                }}
              >
                {(hour * 3 + day * 2) % 5 < 2 && (
                  <Skeleton
                    variant="rounded"
                    height="100%"
                    sx={{ minHeight: 28, borderRadius: "6px" }}
                  />
                )}
              </Box>
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  )
}
