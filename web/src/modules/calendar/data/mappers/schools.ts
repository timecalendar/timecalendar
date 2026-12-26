import type { SchoolForList } from "@timecalendar/api-client"
import type { FlatSchoolGroup, SchoolGroup, SchoolOption } from "../../types"

// School DTOs → the add-calendar dialog's domain types. The group tree comes
// from school systems: it is bounded in depth and size before it is rendered.

const MAX_GROUP_DEPTH = 6
const MAX_GROUPS_PER_LEVEL = 2000
const MAX_GROUP_TEXT = 200

type UnknownRecord = Record<string, unknown>

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** The visible schools, as the dialog lists them. */
export const mapSchoolOptions = (
  schools: readonly SchoolForList[],
): SchoolOption[] =>
  schools
    .filter((school) => school.visible)
    .map((school) => ({
      id: school.id,
      name: school.name,
      code: school.code,
      imageUrl: school.imageUrl,
      assistantSlug: school.assistant.slug,
      guideSlug: school.exportGuide.providerSlug,
    }))

/** An untrusted group tree; malformed nodes are dropped. */
export const mapSchoolGroups = (value: unknown, depth = 0): SchoolGroup[] =>
  Array.isArray(value) && depth < MAX_GROUP_DEPTH
    ? value
        .filter(isRecord)
        .filter(
          (group) =>
            typeof group.text === "string" && typeof group.value === "string",
        )
        .slice(0, MAX_GROUPS_PER_LEVEL)
        .map((group) => ({
          text: (group.text as string).slice(0, MAX_GROUP_TEXT),
          value: (group.value as string).slice(0, MAX_GROUP_TEXT),
          children: mapSchoolGroups(group.children, depth + 1),
        }))
    : []

/** The leaf groups of a tree, each with its `Parent › Child` path. */
export const flattenSchoolGroups = (
  groups: readonly SchoolGroup[],
  depth = 0,
  parent = "",
): FlatSchoolGroup[] =>
  groups.flatMap((group) => {
    const path = parent ? `${parent} › ${group.text}` : group.text
    return group.children.length > 0
      ? flattenSchoolGroups(group.children, depth + 1, path)
      : [{ value: group.value, text: group.text, path, depth }]
  })
