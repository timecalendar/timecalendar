import { createFileRoute } from "@tanstack/react-router"
import { HomePage } from "@/modules/home/pages/HomePage"
import { HomeLayout } from "@/modules/shared/components/layouts/HomeLayout"

// The landing page keeps the root route's title, description and cards.
export const Route = createFileRoute("/")({
  component: Home,
})

function Home() {
  return (
    <HomeLayout transparentNavbar>
      <HomePage />
    </HomeLayout>
  )
}
