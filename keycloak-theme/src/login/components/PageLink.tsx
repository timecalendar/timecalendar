import Link from "@mui/material/Link"
import type { ReactNode } from "react"
import { useOnce } from "../lib/useOnce"

type PageLinkProps = {
  href: string
  /** Beside the label of a field. */
  small?: boolean
  onClick?: () => void
  children: ReactNode
}

/** A link of its own line, high enough for a thumb. */
export const PageLink = ({ href, small, onClick, children }: PageLinkProps) => {
  const once = useOnce()
  return (
    <Link
      href={href}
      onClick={(event) => {
        once(event)
        onClick?.()
      }}
      sx={{
        display: "inline-flex",
        alignItems: "center",
        alignSelf: "center",
        minHeight: 44,
        typography: small ? "body2" : "body1",
        fontWeight: 600,
      }}
    >
      {children}
    </Link>
  )
}
