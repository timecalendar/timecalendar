import type { SchoolForList } from "@timecalendar/api-client"
import { SchoolsGrid } from "@/modules/school/components/SchoolsGrid"
import { SchoolsHero } from "@/modules/school/components/SchoolsHero"

type SchoolsListingPageProps = {
  schools: SchoolForList[]
}

export function SchoolsListingPage({ schools }: SchoolsListingPageProps) {
  return (
    <>
      <SchoolsHero />
      <SchoolsGrid schools={schools} />
    </>
  )
}
