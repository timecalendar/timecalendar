import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { ElementType, ReactNode } from "react"

export type PageHeaderProps = {
  title: ReactNode
  description?: ReactNode
  /** A short label above the title, such as the section name. */
  eyebrow?: ReactNode
  /** Buttons or links beside the title (below it on phones). */
  actions?: ReactNode
  align?: "start" | "center"
  titleComponent?: ElementType
  /** `display` for a page hero, `h2` for a section inside a page. */
  size?: "display" | "h1" | "h2"
}

/** The consistent heading block of a page or section. */
export const PageHeader = ({
  title,
  description,
  eyebrow,
  actions,
  align = "start",
  titleComponent = "h1",
  size = "h1",
}: PageHeaderProps) => {
  const centered = align === "center"
  return (
    <Stack
      component="header"
      direction={{ xs: "column", md: centered ? "column" : "row" }}
      spacing={4}
      sx={{
        alignItems: centered ? "center" : { xs: "stretch", md: "flex-end" },
        justifyContent: "space-between",
        textAlign: centered ? "center" : "start",
      }}
    >
      <Box sx={{ minWidth: 0, maxWidth: centered ? 720 : 760 }}>
        {eyebrow && (
          <Typography
            variant="label"
            component="p"
            sx={{ color: "accent.fg", mb: 2 }}
          >
            {eyebrow}
          </Typography>
        )}
        <Typography
          variant={size}
          component={titleComponent}
          sx={{
            overflowWrap: "anywhere",
            ...(size === "display" && {
              fontSize: { xs: "2.25rem", md: "3rem" },
            }),
          }}
        >
          {title}
        </Typography>
        {description && (
          <Typography
            component="div"
            sx={{
              color: "text.secondary",
              mt: 3,
              fontSize: size === "h2" ? undefined : { md: "1.125rem" },
            }}
          >
            {description}
          </Typography>
        )}
      </Box>
      {actions && (
        <Stack
          direction="row"
          spacing={2}
          useFlexGap
          sx={{ flexShrink: 0, flexWrap: "wrap" }}
        >
          {actions}
        </Stack>
      )}
    </Stack>
  )
}
