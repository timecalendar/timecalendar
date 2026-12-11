import { createLink } from "@tanstack/react-router"
import { AppButton, type AppButtonProps } from "@timecalendar/design/components"

// A TanStack Router link dressed as the design system's button. With an
// `href`, MUI's Button renders an <a>: the router supplies it.

const AnchorButton = (props: AppButtonProps) => <AppButton {...props} />

/** A button that navigates to an app route. */
export const ButtonLink = createLink(AnchorButton)
