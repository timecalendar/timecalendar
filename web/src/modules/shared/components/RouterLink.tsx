import MuiLink, { type LinkProps as MuiLinkProps } from "@mui/material/Link"
import { createLink } from "@tanstack/react-router"
import { AppButton, type AppButtonProps } from "@/design/components"

// TanStack Router links dressed as the design system's link and button, so
// internal navigation stays client-side and type-checked against the routes.

const MuiAnchor = (props: MuiLinkProps<"a">) => <MuiLink {...props} />

/** An inline text link to an app route. */
export const TextLink = createLink(MuiAnchor)

// With an `href`, MUI's Button renders an <a>: the router supplies it.
const AnchorButton = (props: AppButtonProps) => <AppButton {...props} />

/** A button that navigates to an app route. */
export const ButtonLink = createLink(AnchorButton)
