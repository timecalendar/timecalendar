import Box from "@mui/material/Box"
import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { parseSchoolSeoUrl } from "@/modules/school/business/school"

const linkSx = {
  display: "block",
  height: "100%",
  color: "inherit",
  textDecoration: "none",
  borderRadius: "20px",
} as const

/** Links a school card to its page, client-side when the URL is a known route. */
export function SchoolCardLinkUI({
  seoUrl,
  label,
  children,
}: {
  seoUrl: string | undefined
  label: string
  children: ReactNode
}) {
  const route = parseSchoolSeoUrl(seoUrl)
  if (route?.section === "ecoles")
    return (
      <Box
        component={Link}
        to="/ecoles/$seoSlug"
        params={{ seoSlug: route.seoSlug }}
        aria-label={label}
        sx={linkSx}
      >
        {children}
      </Box>
    )
  if (route?.section === "universites")
    return (
      <Box
        component={Link}
        to="/universites/$seoSlug"
        params={{ seoSlug: route.seoSlug }}
        aria-label={label}
        sx={linkSx}
      >
        {children}
      </Box>
    )
  return (
    <Box component="a" href={seoUrl ?? ""} aria-label={label} sx={linkSx}>
      {children}
    </Box>
  )
}
