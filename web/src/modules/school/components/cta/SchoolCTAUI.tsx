import LanguageRounded from "@mui/icons-material/LanguageRounded"
import Box from "@mui/material/Box"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { Trans, useTranslation } from "react-i18next"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import { BrandBand } from "@/modules/shared/components/ui/BrandBand"
import { glass } from "./glass"
import { StarsUI } from "./StarsUI"
import { TestimonialUI } from "./TestimonialUI"

const TESTIMONIALS = ["julie", "thomas", "sarah"] as const

type SchoolCTAUIProps = {
  schoolName: string
}

export function SchoolCTAUI({ schoolName }: SchoolCTAUIProps) {
  const { t } = useTranslation("school")
  return (
    <BrandBand>
      <Stack spacing={8} sx={{ alignItems: "center", textAlign: "center" }}>
        <StarsUI size={28} />
        <Stack spacing={4} sx={{ alignItems: "center" }}>
          <Typography
            variant="display"
            component="h2"
            sx={{ fontSize: { xs: "2rem", md: "3rem" } }}
          >
            {t("cta.title")}
          </Typography>
          <Typography
            sx={{
              fontSize: { xs: "1.125rem", md: "1.375rem" },
              fontWeight: 500,
              opacity: 0.92,
            }}
          >
            {t("cta.subtitle", { school: schoolName })}
          </Typography>
        </Stack>

        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={3}
          sx={{ alignItems: "center" }}
        >
          <AppCTAs />
        </Stack>

        <Stack
          direction="row"
          spacing={3}
          sx={{
            ...glass,
            alignItems: "center",
            px: 6,
            py: 3,
            borderRadius: 999,
          }}
        >
          <LanguageRounded aria-hidden />
          <Typography sx={{ fontWeight: 600 }}>{t("cta.web")}</Typography>
        </Stack>

        <Typography sx={{ fontSize: "1.125rem", opacity: 0.92 }}>
          <Trans
            t={t}
            i18nKey="cta.join"
            components={{
              highlight: <Box component="strong" sx={{ fontWeight: 800 }} />,
            }}
          />
        </Typography>

        <Grid container spacing={5} sx={{ maxWidth: 1040, width: "100%" }}>
          {TESTIMONIALS.map((testimonial) => (
            <Grid key={testimonial} size={{ xs: 12, md: 4 }}>
              <TestimonialUI
                quote={t(`cta.testimonials.${testimonial}.quote`)}
                author={t(`cta.testimonials.${testimonial}.author`)}
              />
            </Grid>
          ))}
        </Grid>
      </Stack>
    </BrandBand>
  )
}
