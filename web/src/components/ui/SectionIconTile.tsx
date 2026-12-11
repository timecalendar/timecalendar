import Box from "@mui/material/Box"
import type { ReactNode } from "react"

type SectionIconTileProps = {
  icon: ReactNode
  variant?: "accent" | "dark" | "paper"
  size?: "md" | "lg"
}

/** Flat rounded icon badge used across public landing and info sections. */
export function SectionIconTile({
  icon,
  variant = "accent",
  size = "lg",
}: SectionIconTileProps) {
  const boxSize = size === "md" ? 44 : 52
  const iconSize = size === "md" ? 22 : 26
  const radius = size === "md" ? "12px" : "14px"

  return (
    <Box
      aria-hidden
      sx={(theme) => {
        const base = {
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          width: boxSize,
          height: boxSize,
          borderRadius: radius,
          flexShrink: 0,
          "& > svg": { fontSize: iconSize },
        }

        if (variant === "dark") {
          return {
            ...base,
            backgroundColor: "rgba(255, 255, 255, 0.1)",
            border: "1px solid rgba(255, 255, 255, 0.14)",
            color: "#FFFFFF",
          }
        }
        if (variant === "paper") {
          return {
            ...base,
            backgroundColor: "bg.surface",
            border: 1,
            borderColor: "border.default",
            color: "accent.fg",
          }
        }
        return {
          ...base,
          backgroundColor: "accent.subtle",
          color: "accent.fg",
          ...theme.applyStyles("dark", {
            backgroundColor: "accent.subtle",
            color: "accent.fg",
          }),
        }
      }}
    >
      {icon}
    </Box>
  )
}
