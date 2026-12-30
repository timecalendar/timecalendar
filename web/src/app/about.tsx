import { createFileRoute } from "@tanstack/react-router"
import { loadNamespaces } from "@/lib/i18n"
import { AboutPage } from "@/modules/about/pages/AboutPage"
import { HomeLayout } from "@/components/layouts/HomeLayout"

export const Route = createFileRoute("/about")({
  staticData: { i18n: [["fr", ["about", "home"]]] },
  beforeLoad: () => loadNamespaces("fr", ["about", "home"]),
  head: () => ({
    meta: [
      { title: "À propos - TimeCalendar" },
      {
        name: "description",
        content:
          "Découvrez TimeCalendar, votre interface simple et intuitive pour vos emplois du temps universitaires.",
      },
    ],
  }),
  component: About,
})

function About() {
  return (
    <HomeLayout>
      <AboutPage />
    </HomeLayout>
  )
}
