import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import { SchoolsHeroUI } from "@/modules/school/components/directory/SchoolsHeroUI"
import { SchoolsGrid } from "@/modules/school/components/directory/SchoolsGrid"
import type { SchoolSummary } from "@/modules/school/types/school"

type SchoolsListingPageProps = {
  schools: SchoolSummary[]
}

/** The school directory; the route loader fetched the schools for SSR and SEO. */
export function SchoolsListingPage({ schools }: SchoolsListingPageProps) {
  return (
    <SuspenseErrorBoundary>
      <SchoolsHeroUI />
      <SchoolsGrid schools={schools} />
    </SuspenseErrorBoundary>
  )
}
