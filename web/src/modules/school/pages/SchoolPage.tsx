import { SuspenseErrorBoundary } from "@/components/SuspenseErrorBoundary"
import { SchoolContent } from "@/modules/school/components/SchoolContent"
import type { School } from "@/modules/school/types/school"

type SchoolPageProps = {
  school: School
}

/** A school's landing page; the route loader fetched the school for SSR and SEO. */
export function SchoolPage({ school }: SchoolPageProps) {
  return (
    <SuspenseErrorBoundary resetKeys={[school.id]}>
      <SchoolContent school={school} />
    </SuspenseErrorBoundary>
  )
}
