import Stack from "@mui/material/Stack"
import type { PropsWithChildren } from "react"
import { SurfaceCard } from "@timecalendar/design/components"

/** What the student can do now, set apart from the explanations. */
export const DeletionCardUI = ({ children }: PropsWithChildren) => (
  <SurfaceCard>
    <Stack spacing={5} sx={{ alignItems: { sm: "flex-start" } }}>
      {children}
    </Stack>
  </SurfaceCard>
)
