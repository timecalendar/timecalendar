import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { SurfaceCard } from "@timecalendar/design/components"

/** The school's fields of excellence; hidden when it lists none. */
export function SchoolDomainsUI({ domains }: { domains: string[] }) {
  const { t } = useTranslation("school")
  if (domains.length === 0) return null

  return (
    <SurfaceCard padding="lg" sx={{ mb: 14 }}>
      <Typography
        variant="h3"
        component="h3"
        sx={{ textAlign: "center", mb: 8 }}
      >
        {t("about.domains")}
      </Typography>
      <Box
        sx={{
          display: "grid",
          gap: 4,
          gridTemplateColumns: {
            xs: "repeat(2, 1fr)",
            md: "repeat(3, 1fr)",
            lg: "repeat(5, 1fr)",
          },
        }}
      >
        {domains.map((domain) => (
          <SurfaceCard key={domain} tone="sunken" padding="md">
            <Stack
              spacing={2}
              sx={{ alignItems: "center", textAlign: "center" }}
            >
              <Box aria-hidden sx={{ fontSize: "1.5rem" }}>
                📚
              </Box>
              <Typography variant="label" component="p">
                {domain}
              </Typography>
            </Stack>
          </SurfaceCard>
        ))}
      </Box>
    </SurfaceCard>
  )
}
