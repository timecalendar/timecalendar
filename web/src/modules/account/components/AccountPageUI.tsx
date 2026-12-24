import AccountCircleOutlined from "@mui/icons-material/AccountCircleOutlined"
import Box from "@mui/material/Box"
import type { ReactNode } from "react"
import { EmptyState } from "@timecalendar/design/components"
import { PageTitleUI } from "./PageTitleUI"

export type AccountPageUIProps = {
  title: string
  children: ReactNode
  action: ReactNode
}

/** A page in place of the calendar, that needs nothing around it. */
export function AccountPageUI({ title, children, action }: AccountPageUIProps) {
  return (
    <Box
      component="main"
      aria-label={title}
      sx={{ minHeight: "100dvh", bgcolor: "background.default" }}
    >
      <EmptyState
        icon={<AccountCircleOutlined />}
        title={title}
        titleComponent={PageTitleUI}
        description={children}
        action={action}
      />
    </Box>
  )
}
