import Box from "@mui/material/Box"
import Container, { type ContainerProps } from "@mui/material/Container"
import type { ReactNode } from "react"
import {
  PageHeader,
  type PageHeaderProps,
} from "@timecalendar/design/components"

export { IconTile, type IconTileProps } from "./IconTile"

type PageSectionProps = {
  children: ReactNode
  /** `sunken` alternates sections on long pages. */
  tone?: "default" | "sunken"
  maxWidth?: ContainerProps["maxWidth"]
  /** A centred section heading (h2) above the content. */
  header?: Pick<PageHeaderProps, "title" | "description" | "eyebrow">
  /** An icon tile above the heading. */
  icon?: ReactNode
}

/** A full-width band of a marketing page with its centred h2 heading. */
export function PageSection({
  children,
  tone = "default",
  maxWidth = "lg",
  header,
  icon,
}: PageSectionProps) {
  return (
    <Box
      component="section"
      sx={{
        py: { xs: 16, md: 22 },
        ...(tone === "sunken" && {
          backgroundColor: "bg.sunken",
          borderBlock: 1,
          borderColor: "border.subtle",
        }),
      }}
    >
      <Container maxWidth={maxWidth}>
        {(header || icon) && (
          <Box
            sx={{
              mb: { xs: 10, md: 14 },
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
            }}
          >
            {icon && (
              <Box
                aria-hidden
                sx={(theme) => ({
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 56,
                  height: 56,
                  borderRadius: `${theme.design.radius.lg}px`,
                  backgroundColor: (theme.vars ?? theme).palette.accent.subtle,
                  color: (theme.vars ?? theme).palette.accent.fg,
                  "& > svg": { fontSize: 28 },
                })}
              >
                {icon}
              </Box>
            )}
            {header && (
              <PageHeader
                size="h2"
                titleComponent="h2"
                align="center"
                {...header}
              />
            )}
          </Box>
        )}
        {children}
      </Container>
    </Box>
  )
}
