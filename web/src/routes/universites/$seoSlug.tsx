import { createFileRoute, notFound } from "@tanstack/react-router"
import { getSchool } from "@/modules/school/data/requests/schools"
import { SchoolPage } from "@/modules/school/pages/SchoolPage"
import { schoolHead } from "@/modules/school/pages/schoolHead"
import { HomeLayout } from "@/modules/shared/components/layouts/HomeLayout"

export const Route = createFileRoute("/universites/$seoSlug")({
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
