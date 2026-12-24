import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { BrandGlyph } from "@timecalendar/design/components"

const NAME = "TimeCalendar"

export const Brand = () => (
  <Stack direction="row" spacing={2.5} sx={{ alignItems: "center" }}>
    <BrandGlyph size={32} />
    <Typography
      component="span"
      variant="title"
      sx={{ fontWeight: 800, letterSpacing: "-0.03em" }}
    >
      {NAME}
    </Typography>
  </Stack>
)
