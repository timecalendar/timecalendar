import Box from "@mui/material/Box"
import Typography from "@mui/material/Typography"
import { glass } from "./glass"
import { StarsUI } from "./StarsUI"

export type Testimonial = {
  quote: string
  author: string
}

/** A student's quote with its five stars. */
export function TestimonialUI({ quote, author }: Testimonial) {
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
        &quot;{quote}&quot;
      </Typography>
      <Typography
        component="figcaption"
        variant="body2"
        sx={{ mt: 3, opacity: 0.9 }}
      >
        — {author}
      </Typography>
    </Box>
  )
}
