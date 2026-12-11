import MuiLink, { type LinkProps as MuiLinkProps } from "@mui/material/Link"
import { createLink } from "@tanstack/react-router"

// A TanStack Router link dressed as the design system's link, so internal
// navigation stays client-side and type-checked against the routes.

const MuiAnchor = (props: MuiLinkProps<"a">) => <MuiLink {...props} />

/** An inline text link to an app route. */
export const TextLink = createLink(MuiAnchor)
