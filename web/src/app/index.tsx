import { createFileRoute } from "@tanstack/react-router"
import { HomeLayout } from "@/components/layouts/HomeLayout"
import { HomePage } from "@/modules/home/pages/HomePage"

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
