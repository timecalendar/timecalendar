export function formatUniversityName(name: string) {
  if (name.startsWith("Université")) {
    return "l'" + name
  }
  return name
}

export type SchoolRoute =
  | { section: "ecoles"; seoSlug: string }
  | { section: "universites"; seoSlug: string }

/** The app route of a school's `seoUrl` (`/ecoles/…` or `/universites/…`). */
export function parseSchoolSeoUrl(
  seoUrl: string | undefined,
): SchoolRoute | null {
  const match = /^\/(ecoles|universites)\/([^/?#]+)\/?$/.exec(seoUrl ?? "")
  if (!match?.[2]) return null
  return match[1] === "ecoles"
    ? { section: "ecoles", seoSlug: match[2] }
    : { section: "universites", seoSlug: match[2] }
}
