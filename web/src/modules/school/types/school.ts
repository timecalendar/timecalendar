/** A campus of a school, as its landing page lists it. */
export type SchoolCampus = {
  name: string
  location: string
}

/** The editorial profile behind a school's landing page. */
export type SchoolProfile = {
  campuses: SchoolCampus[]
  formations: string[]
  domains: string[]
  tags: string[]
  description: string | undefined
  studentCount: number | undefined
  excellenceTitle: string | undefined
  excellenceDescription: string | undefined
  campusLocationContext: string | undefined
}

/** A school in the directory: enough to show its card and link to its page. */
export type SchoolSummary = {
  id: string
  name: string
  /** The landing page path (`/ecoles/…` or `/universites/…`). */
  seoUrl: string | undefined
  imageUrl: string
}

/** A school with everything its landing page shows. */
export type School = SchoolSummary & {
  profile: SchoolProfile
}
