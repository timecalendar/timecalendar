import MuiLink from "@mui/material/Link"
import type { ReactNode } from "react"

export type ExternalLinkUIProps = { href: string; children: ReactNode }

/** A link to another site, opened in a new tab. */
export function ExternalLinkUI({ href, children }: ExternalLinkUIProps) {
  return (
    <MuiLink href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </MuiLink>
  )
}
