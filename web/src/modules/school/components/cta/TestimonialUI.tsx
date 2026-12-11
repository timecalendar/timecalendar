import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import { useTranslation } from "react-i18next"
import { glass } from "./glass"
import { StarsUI } from "./StarsUI"

export type Testimonial = {
  quote: string
  author: string
}

/** A student's quote with its five stars. */
export function TestimonialUI({ quote, author }: Testimonial) {
  const { t } = useTranslation("school")
  return (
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
      <StarsUI size={16} />
      <Typography
        component="blockquote"
        sx={{ m: 0, mt: 3, fontStyle: "italic", fontSize: "0.9375rem" }}
      >
        {t("cta.quote", { quote })}
      </Typography>
      <Typography
        component="figcaption"
        variant="body2"
        sx={{ mt: 3, opacity: 0.9 }}
      >
        {t("cta.author", { author })}
      </Typography>
    </Box>
  )
}
