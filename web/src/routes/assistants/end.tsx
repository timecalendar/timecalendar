import { createFileRoute } from "@tanstack/react-router"
import PageCircularProgress from "@/modules/shared/components/PageCircularProgress"

// The app closes the WebView when it sees this route; the spinner covers the gap.
export const Route = createFileRoute("/assistants/end")({
  component: PageCircularProgress,
})
