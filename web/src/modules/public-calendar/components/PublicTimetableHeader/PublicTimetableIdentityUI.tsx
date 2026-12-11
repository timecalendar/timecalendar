import SchoolRounded from "@mui/icons-material/SchoolRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { Link } from "@tanstack/react-router"
import { useTranslation } from "react-i18next"
import { BrandMark, StatusBadge } from "@timecalendar/design/components"

const ellipsis = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
} as const

/** The brand, then the timetable's name, school and freshness. */
export function PublicTimetableIdentityUI({
  mobile,
  name,
  schoolName,
  updated,
}: {
  mobile: boolean
  name: string
  schoolName: string | null
  /** "Mis à jour il y a…", or null when unknown. */
  updated: string | null
}) {
  const { t } = useTranslation()
  return (
    <>
      <Box
        component={Link}
        to="/"
        aria-label={t("navigation.homeLink")}
        sx={{
          display: "inline-flex",
          textDecoration: "none",
          borderRadius: "8px",
          mr: { xs: 1, md: 2 },
          flexShrink: 0,
        }}
      >
        <BrandMark size="sm" glyphOnly={mobile} />
      </Box>
      {!mobile && (
        <Box
          aria-hidden
          sx={{ width: "1px", height: 28, bgcolor: "divider", mr: 2 }}
        />
      )}
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          component="h1"
          sx={{
            fontSize: { xs: "0.9375rem", md: "1.0625rem" },
            fontWeight: 750,
            letterSpacing: "-0.01em",
            lineHeight: 1.3,
            ...ellipsis,
          }}
        >
          {name}
        </Typography>
        <Stack
          direction="row"
          spacing={2}
          sx={{ alignItems: "center", minWidth: 0, overflow: "hidden" }}
        >
          {schoolName && !mobile && (
            <StatusBadge
              tone="accent"
              icon={<SchoolRounded aria-hidden />}
              label={
                <Box
                  component="span"
                  sx={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    maxWidth: 280,
                  }}
                >
                  {schoolName}
                </Box>
              }
            />
          )}
          {(updated || (mobile && schoolName)) && (
            <Typography
              variant="caption"
              sx={{ color: "text.secondary", ...ellipsis }}
            >
              {mobile ? (schoolName ?? updated) : updated}
            </Typography>
          )}
        </Stack>
      </Box>
    </>
  )
}
