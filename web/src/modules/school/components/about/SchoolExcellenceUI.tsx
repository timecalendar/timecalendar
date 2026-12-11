import Grid from "@mui/material/Grid"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { StatusBadge } from "@timecalendar/design/components"

type SchoolExcellenceUIProps = {
  title: string
  description: string
  tags: string[]
}

/** What the school is known for, with its tags. */
export function SchoolExcellenceUI({
  title,
  description,
  tags,
}: SchoolExcellenceUIProps) {
  return (
    <Grid size={{ xs: 12, md: 6 }}>
      <Stack spacing={5}>
        <Typography variant="h3" component="h3">
          {title}
        </Typography>
        <Typography sx={{ color: "text.secondary" }}>{description}</Typography>
        <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
          {tags.map((tag) => (
            <StatusBadge key={tag} tone="accent" size="medium" label={tag} />
          ))}
        </Stack>
      </Stack>
    </Grid>
  )
}
