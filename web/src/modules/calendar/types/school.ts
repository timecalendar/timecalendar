/** A school the add-calendar dialog lists. */
export type SchoolOption = {
  id: string
  name: string
  code: string
  imageUrl: string
  /** The export tool the school uses (`ade`, `celcat`…), for the assistant. */
  assistantSlug: string
  /** The guide to its calendar link: more precise than the assistant. */
  guideSlug: string
}

/** A node of a school's group tree (formation › year › group). */
export type SchoolGroup = {
  text: string
  value: string
  children: SchoolGroup[]
}

/** A selectable leaf group with its full path. */
export type FlatSchoolGroup = {
  value: string
  text: string
  path: string
  depth: number
}
