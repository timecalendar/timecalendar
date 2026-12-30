import { createFileRoute } from "@tanstack/react-router"
import { loadNamespaces } from "@/lib/i18n"
import { HomeLayout } from "@/components/layouts/HomeLayout"
import { HomePage } from "@/modules/home/pages/HomePage"

// The landing page keeps the root route's title, description and cards.
export const Route = createFileRoute("/")({
  staticData: { i18n: [["fr", ["home"]]] },
  beforeLoad: () => loadNamespaces("fr", ["home"]),
  component: Home,
})

function Home() {
  return (
    <HomeLayout transparentNavbar>
      <HomePage />
    </HomeLayout>
  )
}
