import Box from "@mui/material/Box"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { Trans, useTranslation } from "react-i18next"
import { BrandBand } from "@/components/ui/BrandBand"
import { ButtonLink } from "@/components/RouterLink"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import { StarsUI } from "./StarsUI"
import { TestimonialUI } from "./TestimonialUI"

const TESTIMONIALS = ["first", "second", "third"] as const

type SchoolCTAUIProps = {
  schoolName: string
}

export function SchoolCTAUI({ schoolName }: SchoolCTAUIProps) {
  const { t, i18n } = useTranslation("school")
  const lang = i18n.language.startsWith("en") ? "en" : "fr"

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

        <Stack spacing={3} sx={{ alignItems: "center" }}>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={3}
            sx={{ alignItems: "center" }}
          >
            <AppCTAs lang={lang} />
          </Stack>
          <ButtonLink
            to="/app"
            size="large"
            forward
            sx={{
              backgroundColor: "#FFFFFF",
              color: "#141416",
              "&:hover": { backgroundColor: "#F2F2EE" },
            }}
          >
            {t("cta.openWeb")}
          </ButtonLink>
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
