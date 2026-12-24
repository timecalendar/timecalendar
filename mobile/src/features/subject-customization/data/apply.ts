import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"

import { hasCustomization, type SubjectOverride } from "./types"

// The read-side of subject customization: given any event-shaped value and the
// current overrides, what should the student SEE. Pure, so Home, the Calendar
// window, the Agenda and event details can all apply it at their own selection
// step (the feed rows in calendar_events are never rewritten — an override
// survives every drop+replace sync because it is applied at read time).

export type SubjectOverrideMap = ReadonlyMap<string, SubjectOverride>

/** The minimal event shape an override applies to. */
export interface SubjectSource {
  title: string | undefined
  color: string
  /** The feed title an earlier override replaced, when one did. */
  readonly originalTitle?: string | undefined
}

export interface EffectiveSubject {
  /** The custom name, or the feed title when the subject is not renamed. */
  title: string | undefined
  /** The custom color, or the feed color. */
  color: string
  emoji: string | undefined
  note: string | undefined
  /** True when an override with at least one field applies. */
  isCustomized: boolean
  /** The feed title, verbatim — shown muted next to a custom name. */
  originalTitle: string | undefined
  /** The normalized key the override is (or would be) stored under. */
  key: string
}

/**
 * Keyed by normalized title. A stored row whose every field degraded on read
 * (a malformed color, an emoji outside the set) customizes nothing, so it is
 * left out: the course keeps its feed title and color and does not read as
 * "customized".
 */
export function toSubjectOverrideMap(
  overrides: readonly SubjectOverride[],
): SubjectOverrideMap {
  const map = new Map<string, SubjectOverride>()
  for (const override of overrides) {
    if (hasCustomization(override)) map.set(override.normalizedKey, override)
  }
  return map
}

/** A stable string that changes iff any override was added, removed or edited. */
export function subjectOverrideSignature(
  overrides: readonly SubjectOverride[],
): string {
  return overrides
    .map((o) => `${o.normalizedKey}@${o.updatedAt.getTime()}`)
    .sort()
    .join("|")
}

export function applySubjectOverride(
  event: SubjectSource,
  overrides: SubjectOverrideMap,
): EffectiveSubject {
  const key = normalizeSubjectKey(event.title)
  const override = key === "" ? undefined : overrides.get(key)
  return {
    title: override?.customTitle ?? event.title,
    color: override?.customColor ?? event.color,
    emoji: override?.emoji,
    note: override?.note,
    isCustomized: override !== undefined,
    originalTitle: event.title,
    key,
  }
}

/**
 * The event with its title and color swapped for the effective ones — the
 * one-line wiring for a list or grid that renders `title` / `color`. Returns
 * the SAME object when no override applies, so memoized presentations keyed on
 * row identity are not invalidated by subjects the student never customized.
 * The emoji is prefixed to the title, which is where every surface shows it.
 */
export function withSubjectOverride<T extends SubjectSource>(
  event: T,
  overrides: SubjectOverrideMap,
): T {
  if (overrides.size === 0) return event
  const effective = applySubjectOverride(event, overrides)
  if (!effective.isCustomized) return event
  // A fresh object of T's shape with the two SubjectSource fields swapped —
  // TypeScript cannot prove a spread-with-override still satisfies T.
  return {
    ...event,
    title: subjectDisplayTitle(effective),
    color: effective.color,
    // Kept so keyword exam detection still sees the feed title; the first
    // feed title wins if overrides are ever applied twice.
    originalTitle: event.originalTitle ?? effective.originalTitle,
  } as T
}

/** The title as surfaces print it: the emoji, then the effective name. */
export function subjectDisplayTitle(
  subject: Pick<EffectiveSubject, "title" | "emoji">,
): string | undefined {
  if (subject.emoji === undefined) return subject.title
  return subject.title === undefined || subject.title === ""
    ? subject.emoji
    : `${subject.emoji} ${subject.title}`
}

/**
 * The calendar wiring: every SYNCED event of a list with its override applied,
 * personal events untouched (a personal event titled like a course is the
 * student's own and keeps its own color). Returns the same array when nothing
 * applies, so a cache keyed on it survives.
 */
export function withSubjectOverrides<
  T extends SubjectSource & { identity: { source: "synced" | "personal" } },
>(events: readonly T[], overrides: SubjectOverrideMap): readonly T[] {
  if (overrides.size === 0) return events
  let changed = false
  const next = events.map((event) => {
    if (event.identity.source !== "synced") return event
    const applied = withSubjectOverride(event, overrides)
    if (applied !== event) changed = true
    return applied
  })
  return changed ? next : events
}
