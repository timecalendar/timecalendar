import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { BrandBand } from "@/modules/shared/components/ui/BrandBand"

export function AboutHeroUI() {
  const { t } = useTranslation("about")
  return (
    <BrandBand>
      <Stack spacing={4} sx={{ alignItems: "center", textAlign: "center" }}>
        <Typography
          variant="display"
          component="h1"
          sx={{ fontSize: { xs: "2.5rem", md: "3.25rem" } }}
        >
          {t("hero.title")}
        </Typography>
        <Typography
          sx={{
            fontSize: { xs: "1.125rem", md: "1.375rem" },
            maxWidth: 720,
            opacity: 0.92,
          }}
        >
          {t("hero.subtitle")}
        </Typography>
      </Stack>
    </BrandBand>
  )
}
