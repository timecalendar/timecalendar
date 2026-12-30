import { createFileRoute, notFound } from "@tanstack/react-router"
import { loadNamespaces } from "@/lib/i18n"
import { getSchool } from "@/modules/school/data/queries/schools"
import { SchoolPage } from "@/modules/school/pages/SchoolPage"
import { schoolHead } from "@/modules/school/pages/schoolHead"
import { HomeLayout } from "@/components/layouts/HomeLayout"

export const Route = createFileRoute("/universites/$seoSlug")({
  staticData: { i18n: [["fr", ["school", "home"]]] },
  beforeLoad: () => loadNamespaces("fr", ["school", "home"]),
  loader: async ({ params: { seoSlug } }) => {
    const school = await getSchool({ data: `/universites/${seoSlug}` })
    if (!school) throw notFound()
    return { school }
  },
  head: ({ loaderData }) => schoolHead(loaderData?.school),
  component: SchoolRoute,
})

function SchoolRoute() {
  const { school } = Route.useLoaderData()
  return (
    <HomeLayout>
      <SchoolPage school={school} />
    </HomeLayout>
  )
}
