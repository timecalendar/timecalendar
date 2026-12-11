import LanguageRounded from "@mui/icons-material/LanguageRounded"
import StarRounded from "@mui/icons-material/StarRounded"
import Box from "@mui/material/Box"
import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { AppCTAs } from "@/modules/home/components/AppCTAs"
import { BrandBand } from "@/modules/shared/components/ui/BrandBand"

type Testimonial = {
  quote: string
  author: string
}

const testimonials: Testimonial[] = [
  {
    quote:
      "Enfin fini les galères avec l'ENT ! Mon emploi du temps est toujours à jour sur mon téléphone.",
    author: "Julie, Licence Droit",
  },
  {
    quote:
      "Super pratique pour organiser ma semaine. Les notifications me sauvent la vie !",
    author: "Thomas, Master Économie",
  },
  {
    quote:
      "Interface claire et moderne. Exactement ce qu'il fallait pour mes études !",
    author: "Sarah, Licence Lettres",
  },
]

const glass = {
  backgroundColor: "rgba(255, 255, 255, 0.12)",
  border: "1px solid rgba(255, 255, 255, 0.24)",
} as const

function Stars({ size }: { size: number }) {
  return (
    <Stack
      direction="row"
      spacing={0.5}
      aria-label="5 étoiles sur 5"
      role="img"
    >
      {Array.from({ length: 5 }, (_, i) => (
        <StarRounded
          key={i}
          aria-hidden
          sx={{ fontSize: size, color: "#FFE082" }}
        />
      ))}
    </Stack>
  )
}

type SchoolCTAProps = {
  schoolName: string
}

export function SchoolCTA({ schoolName }: SchoolCTAProps) {
  return (
    <BrandBand>
      <Stack spacing={8} sx={{ alignItems: "center", textAlign: "center" }}>
        <Stars size={28} />
        <Stack spacing={4} sx={{ alignItems: "center" }}>
          <Typography
            variant="display"
            component="h2"
            sx={{ fontSize: { xs: "2rem", md: "3rem" } }}
          >
            Accédez à vos cours en toute simplicité
          </Typography>
          <Typography
            sx={{
              fontSize: { xs: "1.125rem", md: "1.375rem" },
              fontWeight: 500,
              opacity: 0.92,
            }}
          >
            Accédez dès aujourd&apos;hui à votre emploi du temps {schoolName}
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
          <Typography sx={{ fontWeight: 600 }}>
            💻 Disponible bientôt aussi sur le web !
          </Typography>
        </Stack>

        <Typography sx={{ fontSize: "1.125rem", opacity: 0.92 }}>
          Rejoignez les{" "}
          <Box component="strong" sx={{ fontWeight: 800 }}>
            milliers d&apos;étudiants
          </Box>{" "}
          qui utilisent déjà TimeCalendar
        </Typography>

        <Grid container spacing={5} sx={{ maxWidth: 1040, width: "100%" }}>
          {testimonials.map((testimonial) => (
            <Grid key={testimonial.author} size={{ xs: 12, md: 4 }}>
              <Box
                component="figure"
                sx={{
                  ...glass,
                  m: 0,
                  p: 6,
                  borderRadius: "20px",
                  textAlign: "start",
                  height: "100%",
                }}
              >
                <Stars size={16} />
                <Typography
                  component="blockquote"
                  sx={{
                    m: 0,
                    mt: 3,
                    fontStyle: "italic",
                    fontSize: "0.9375rem",
                  }}
                >
                  &quot;{testimonial.quote}&quot;
                </Typography>
                <Typography
                  component="figcaption"
                  variant="body2"
                  sx={{ mt: 3, opacity: 0.9 }}
                >
                  — {testimonial.author}
                </Typography>
              </Box>
            </Grid>
          ))}
        </Grid>
      </Stack>
    </BrandBand>
  )
}
