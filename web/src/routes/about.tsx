import { createFileRoute } from "@tanstack/react-router"
import { AboutPage } from "@/modules/about/pages/AboutPage"
import { HomeLayout } from "@/modules/shared/components/layouts/HomeLayout"

export const Route = createFileRoute("/about")({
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
