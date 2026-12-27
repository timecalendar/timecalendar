import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import type { ReactNode } from "react"
import {
  EmptyState,
  type EmptyStateProps,
} from "@timecalendar/design/components"

export type StateHeroUIProps = {
  icon: ReactNode
  tone: EmptyStateProps["tone"]
  title: string
  text?: ReactNode
  /** `alert` for what just went wrong. */
  role?: "status" | "alert"
  action?: ReactNode
}

/** How things are, at the top of the account: a symbol, a few words, a button. */
export function StateHeroUI({
  icon,
  tone,
  title,
  text,
  role = "status",
  action,
}: StateHeroUIProps) {
  return (
    <Stack spacing={4} sx={{ alignItems: "center" }}>
      {/* Read out when it changes, without the button. */}
      <Box role={role}>
        <EmptyState
          size="sheet"
          icon={icon}
          tone={tone}
          title={title}
          titleComponent="h3"
          description={text}
        />
      </Box>
      {action}
    </Stack>
  )
}
