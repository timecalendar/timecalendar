import type { ReactNode } from "react"
import { SurfaceCard } from "../SurfaceCard/SurfaceCard"

export type RowCardProps = { children: ReactNode }

/** Rows that belong together, one thing on each. */
export const RowCard = ({ children }: RowCardProps) => (
  <SurfaceCard
    padding="none"
    component="ul"
    sx={{
      listStyle: "none",
      m: 0,
      overflow: "hidden",
      borderRadius: (theme) => `${theme.design.radius.lg}px`,
      "& > li + li": { borderTop: "1px solid", borderColor: "divider" },
    }}
  >
    {children}
  </SurfaceCard>
)
