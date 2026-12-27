import Box from "@mui/material/Box"
import type { ReactNode } from "react"
import {
  EmptyState,
  type EmptyStateProps,
} from "@timecalendar/design/components"
import { PageTitleUI } from "./PageTitleUI"

export type AccountPageUIProps = {
  icon: ReactNode
  tone?: EmptyStateProps["tone"]
  title: string
  children: ReactNode
  action: ReactNode
}

/** A page in place of the calendar, that needs nothing around it. */
export function AccountPageUI({
  icon,
  tone,
  title,
  children,
  action,
}: AccountPageUIProps) {
  return (
    <Box
      component="main"
      aria-label={title}
      sx={{ minHeight: "100dvh", bgcolor: "background.default" }}
    >
      <EmptyState
        icon={icon}
        tone={tone}
        title={title}
        titleComponent={PageTitleUI}
        description={children}
        action={action}
      />
    </Box>
  )
}
