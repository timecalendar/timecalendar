import type { SFSymbol } from "expo-symbols"

import type { MaterialGlyph } from "@/design"

export type TagIconSpec = Readonly<{
  ios: SFSymbol
  android: MaterialGlyph
}>

const GROUP_ICON: TagIconSpec = { ios: "person.2.fill", android: "group" }
const PAINT_ICON: TagIconSpec = {
  ios: "paintbrush.pointed",
  android: "palette",
}
const GRADUATE_ICON: TagIconSpec = { ios: "graduationcap", android: "school" }
const SHAPES_ICON: TagIconSpec = {
  ios: "square.on.circle",
  android: "checklist",
}
const SIGNATURE_ICON: TagIconSpec = {
  ios: "square.and.pencil",
  android: "edit",
}
const LECTURE_ICON: TagIconSpec = {
  ios: "person.crop.rectangle",
  android: "school",
}
const BOOK_ICON: TagIconSpec = { ios: "book.closed", android: "notes" }
const EDIT_ICON: TagIconSpec = { ios: "pencil", android: "edit" }
const NOTES_ICON: TagIconSpec = { ios: "doc.text", android: "notes" }
const CALENDAR_ICON: TagIconSpec = { ios: "calendar", android: "event" }
const CLOCK_ICON: TagIconSpec = { ios: "clock", android: "alarm" }
const LOCATION_ICON: TagIconSpec = {
  ios: "mappin.and.ellipse",
  android: "location_on",
}
const LINK_ICON: TagIconSpec = { ios: "link", android: "link" }
const CHECKLIST_ICON: TagIconSpec = { ios: "checklist", android: "checklist" }
const CHECK_ICON: TagIconSpec = {
  ios: "checkmark.circle",
  android: "check_circle",
}
const BELL_ICON: TagIconSpec = { ios: "bell", android: "notifications" }
const BOLT_ICON: TagIconSpec = { ios: "bolt", android: "bolt" }
const HELP_ICON: TagIconSpec = { ios: "questionmark.circle", android: "help" }
const SEARCH_ICON: TagIconSpec = { ios: "magnifyingglass", android: "search" }

// Maps backend FontAwesome / Material icon slugs (see server/src/modules/fetch/data/tags.ts
// and Flutter's EventTag) to native SF Symbols (iOS) and Material Symbols (Android).
const TAG_ICONS: Readonly<Record<string, TagIconSpec>> = {
  // Backend eventTags slugs
  "users-class": GROUP_ICON,
  "pencil-paintbrush": PAINT_ICON,
  "user-graduate": GRADUATE_ICON,
  shapes: SHAPES_ICON,
  "file-signature": SIGNATURE_ICON,
  "chalkboard-teacher": LECTURE_ICON,
  // Common Material / FontAwesome aliases
  book: BOOK_ICON,
  "book-open": BOOK_ICON,
  "import-contacts": BOOK_ICON,
  "library-books": BOOK_ICON,
  school: GRADUATE_ICON,
  "graduation-cap": GRADUATE_ICON,
  users: GROUP_ICON,
  group: GROUP_ICON,
  people: GROUP_ICON,
  edit: EDIT_ICON,
  pencil: EDIT_ICON,
  pen: EDIT_ICON,
  create: EDIT_ICON,
  "mode-edit": EDIT_ICON,
  palette: PAINT_ICON,
  "paint-brush": PAINT_ICON,
  brush: PAINT_ICON,
  file: NOTES_ICON,
  "file-alt": NOTES_ICON,
  "file-text": NOTES_ICON,
  notes: NOTES_ICON,
  description: NOTES_ICON,
  assignment: NOTES_ICON,
  calendar: CALENDAR_ICON,
  "calendar-alt": CALENDAR_ICON,
  "calendar-today": CALENDAR_ICON,
  event: CALENDAR_ICON,
  clock: CLOCK_ICON,
  alarm: CLOCK_ICON,
  schedule: CLOCK_ICON,
  "access-time": CLOCK_ICON,
  "map-marker": LOCATION_ICON,
  "map-marker-alt": LOCATION_ICON,
  location: LOCATION_ICON,
  "location-on": LOCATION_ICON,
  place: LOCATION_ICON,
  link: LINK_ICON,
  tasks: CHECKLIST_ICON,
  checklist: CHECKLIST_ICON,
  list: CHECKLIST_ICON,
  check: CHECK_ICON,
  "check-circle": CHECK_ICON,
  done: CHECK_ICON,
  bell: BELL_ICON,
  notifications: BELL_ICON,
  bolt: BOLT_ICON,
  "flash-on": BOLT_ICON,
  help: HELP_ICON,
  "question-circle": HELP_ICON,
  search: SEARCH_ICON,
}

function normalizeTagIconSlug(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return ""
  const withoutPrefix = trimmed.replace(/^(?:fa|fontawesome)\./i, "")
  return withoutPrefix
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[_\s]+/g, "-")
    .toLowerCase()
}

export function resolveTagIcon(
  icon: string | undefined,
): TagIconSpec | undefined {
  if (icon === undefined) return undefined
  const slug = normalizeTagIconSlug(icon)
  if (slug.length === 0) return undefined
  return TAG_ICONS[slug]
}
