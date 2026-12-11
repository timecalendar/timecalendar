import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"

type FeatureProps = {
  icon: ReactNode
  title: string
  children: ReactNode
}

/** An icon tile, a title and a short paragraph: one benefit of the app. */
export function Feature({ icon, title, children }: FeatureProps) {
  return (
    <Stack spacing={4} sx={{ alignItems: "flex-start" }}>
      <Box
        aria-hidden
        sx={(theme) => ({
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 48,
          height: 48,
          borderRadius: `${theme.design.radius.lg}px`,
          backgroundColor: (theme.vars ?? theme).palette.accent.subtle,
          color: (theme.vars ?? theme).palette.accent.fg,
          "& > svg": { fontSize: 24 },
        })}
      >
        {icon}
      </Box>
      <Stack spacing={2}>
        <Typography variant="title" component="h3">
          {title}
        </Typography>
        <Typography component="div" sx={{ color: "text.secondary" }}>
          {children}
        </Typography>
      </Stack>
    </Stack>
  )
}
