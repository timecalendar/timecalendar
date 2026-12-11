import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ReactNode } from "react"
import { glassTile } from "./glassTile"

type HeroStatUIProps = {
  icon: ReactNode
  value: string
  label: string
}

/** A headline figure of the directory, e.g. "100+ Établissements". */
export function HeroStatUI({ icon, value, label }: HeroStatUIProps) {
  return (
    <Stack direction="row" spacing={3} sx={{ alignItems: "center" }}>
      <Box
        aria-hidden
        sx={{ ...glassTile, width: 48, height: 48, borderRadius: "12px" }}
      >
        {icon}
      </Box>
      <Box sx={{ textAlign: "start" }}>
        <Typography
          sx={{ fontSize: "1.5rem", fontWeight: 800, lineHeight: 1.1 }}
        >
          {value}
        </Typography>
        <Typography variant="body2" sx={{ opacity: 0.9 }}>
          {label}
        </Typography>
      </Box>
    </Stack>
  )
}
