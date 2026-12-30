import { createFileRoute } from "@tanstack/react-router"
import { siteUrl } from "@/lib/env"
import { loadNamespaces } from "@/lib/i18n"
import { LOGO_PATH, SITE_NAME, canonicalLinks, seoMeta } from "@/lib/seo"
import { getSchoolDirectory } from "@/modules/school/data/queries/schools"
import { SchoolsListingPage } from "@/modules/school/pages/SchoolsListingPage"
import { HomeLayout } from "@/components/layouts/HomeLayout"

const DESCRIPTION =
  "Découvrez toutes les universités et écoles françaises compatibles avec TimeCalendar. Accédez facilement à votre emploi du temps universitaire depuis l'application mobile."

export const Route = createFileRoute("/ecoles/")({
  staticData: { i18n: [["fr", ["school", "home"]]] },
  beforeLoad: () => loadNamespaces("fr", ["school", "home"]),
  loader: async () => ({ schools: await getSchoolDirectory() }),
  head: ({ loaderData }) => {
    const schools = loaderData?.schools ?? []
    const url = siteUrl("/ecoles")
    return {
      meta: [
        ...seoMeta({
          title:
            "Universités et écoles - TimeCalendar | Emploi du temps étudiant",
          ogTitle: "Universités et écoles - TimeCalendar",
          description: DESCRIPTION,
          keywords: [
            "emploi du temps",
            "écoles françaises",
            "universités France",
            "planning étudiant",
            "calendrier cours",
            "TimeCalendar",
            "ENT université",
            "emploi du temps étudiant",
            "formations supérieures",
            "établissements enseignement supérieur",
          ],
          locale: "fr_FR",
          url,
          image: siteUrl(LOGO_PATH),
          imageSize: { width: 600, height: 600 },
          imageAlt: "TimeCalendar - Emploi du temps universitaire",
        }),
        {
          "script:ld+json": {
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: "Écoles et Universités - TimeCalendar",
            description:
              "Découvrez toutes les universités et écoles françaises compatibles avec TimeCalendar",
            url,
            mainEntity: {
              "@type": "ItemList",
              numberOfItems: schools.length,
              itemListElement: schools.map((school, index) => ({
                "@type": "ListItem",
                position: index + 1,
                item: {
                  "@type": "EducationalOrganization",
                  name: school.name,
                  url: siteUrl(school.seoUrl ?? ""),
                  image: school.imageUrl,
                  description: `Emploi du temps ${school.name} disponible sur TimeCalendar. Accédez facilement à votre planning universitaire.`,
                },
              })),
            },
            provider: {
              "@type": "Organization",
              name: SITE_NAME,
              url: siteUrl(),
            },
          },
        },
      ],
      links: canonicalLinks(url),
    }
  },
  component: EcolesPage,
})

function EcolesPage() {
  const { schools } = Route.useLoaderData()
  return (
    <HomeLayout>
      <SchoolsListingPage schools={schools} />
    </HomeLayout>
  )
}
