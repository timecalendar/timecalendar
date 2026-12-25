import LinkRounded from "@mui/icons-material/LinkRounded"
import Stack from "@mui/material/Stack"
import { SurfaceCard } from "@timecalendar/design/components"
import { LinkTextUI } from "./LinkTextUI"

/** The link that stays ready while the school does not answer. */
export function PastedLinkUI({ link }: { link: string }) {
  return (
    <SurfaceCard tone="sunken" sx={{ px: 4, py: 3 }}>
      <Stack direction="row" spacing={3} sx={{ alignItems: "center" }}>
        <LinkRounded aria-hidden sx={{ color: "text.secondary" }} />
        <LinkTextUI>{link}</LinkTextUI>
      </Stack>
    </SurfaceCard>
  )
}
