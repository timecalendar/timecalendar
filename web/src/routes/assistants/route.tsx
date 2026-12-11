import { Outlet, createFileRoute } from "@tanstack/react-router"
import { AssistantContextProvider } from "@/modules/assistant/contexts/AssistantContext"

// The import assistant runs inside the mobile app's WebView and keeps its state
// in localStorage, so its pages render in the browser only (the document shell,
// title and runtime env script are still server-rendered).
export const Route = createFileRoute("/assistants")({
  ssr: false,
  head: () => ({
    meta: [{ name: "robots", content: "noindex" }],
  }),
  component: AssistantsLayout,
})

function AssistantsLayout() {
  return (
    <AssistantContextProvider>
      <Outlet />
    </AssistantContextProvider>
  )
}
