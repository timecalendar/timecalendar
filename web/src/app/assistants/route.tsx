import { Outlet, createFileRoute } from "@tanstack/react-router"
import { loadNamespaces } from "@/lib/i18n"

// The import assistant runs inside the mobile app's WebView and keeps its
// session in localStorage (see the assistant store), so its pages render in the
// browser only (the document shell, title and runtime env script are still
// server-rendered).
export const Route = createFileRoute("/assistants")({
  ssr: false,
  staticData: { i18n: [["fr", ["assistant"]]] },
  beforeLoad: () => loadNamespaces("fr", ["assistant"]),
  head: () => ({
    meta: [{ name: "robots", content: "noindex" }],
  }),
  component: Outlet,
})
