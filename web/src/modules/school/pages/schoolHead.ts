import type { SchoolForSeo } from "@timecalendar/api-client"
import { siteUrl } from "@/lib/env"
import { canonicalLinks, seoMeta } from "@/lib/seo"

const BASE_KEYWORDS = [
  "universités France",
  "planning étudiant",
  "calendrier cours",
  "TimeCalendar",
  "ENT université",
  "emploi du temps étudiant",
  "formations supérieures",
  "établissements enseignement supérieur",
]

/** The <head> of a school page, from the school the loader fetched. */
export function schoolHead(school: SchoolForSeo | null | undefined) {
  if (!school) return {}
  const universityName = school.name
  const title = `Emploi du temps ${universityName} - TimeCalendar`
  const description = `Accédez facilement à votre emploi du temps ${universityName} depuis l'application mobile.`
  return {
    meta: seoMeta({
      title,
      description,
      keywords: [
        "emploi du temps",
        universityName.toLocaleLowerCase(),
        "écoles françaises",
        ...(school.profile?.campusLocationContext
          ? [
              "universités " +
                school.profile.campusLocationContext.toLocaleLowerCase(),
            ]
          : []),
        ...BASE_KEYWORDS,
      ],
      locale: "fr_FR",
      url: siteUrl(school.seoUrl ?? ""),
      image: school.imageUrl || null,
    }),
    links: canonicalLinks(siteUrl(school.seoUrl ?? "")),
  }
}
