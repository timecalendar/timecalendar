import type { TFunction } from "i18next"

import type { ListRowHighlights, ListRowOverline } from "@/design"
import {
  type AppLocale,
  displayEventTitle,
  formatTimeRange,
  repeatText,
} from "@/features/calendar/data"
import {
  dayLabel,
  type HighlightedText,
  type SearchHit,
  snippetAround,
  type TextRange,
} from "@/features/search/data"

// Turns one engine hit into the text a native ListRow draws: the title, the
// time, a metadata line (room, teachers), the matched tags / description
// excerpt / checklist items, and the relative day as the trailing value. Every
// line carries its highlight ranges re-based onto the final string.

export interface ResultRowModel {
  label: string
  subtitle: string
  details: string[]
  value: string
  overline: ListRowOverline | undefined
  highlights: ListRowHighlights
}

export interface ResultRowContext {
  t: TFunction
  locale: AppLocale
  zone: string
  now: Date
  uses24HourClock: boolean | null
}

const SEPARATOR = ", "

/** Join highlighted parts with a separator, shifting each part's ranges. */
export function joinHighlighted(
  parts: readonly HighlightedText[],
  separator = SEPARATOR,
): HighlightedText {
  let text = ""
  const ranges: TextRange[] = []
  for (const part of parts) {
    if (text.length > 0) text += separator
    const offset = text.length
    text += part.text
    for (const range of part.ranges) {
      ranges.push({ start: range.start + offset, end: range.end + offset })
    }
  }
  return { text, ranges }
}

/** Embed `inner` inside a translated template, shifting its ranges. */
function embed(template: string, inner: HighlightedText): HighlightedText {
  const offset = template.lastIndexOf(inner.text)
  if (offset === -1) return { text: template, ranges: [] }
  return {
    text: template,
    ranges: inner.ranges.map((range) => ({
      start: range.start + offset,
      end: range.end + offset,
    })),
  }
}

function field(
  hit: SearchHit,
  name: "originalTitle" | "location" | "teachers" | "tags" | "note",
): HighlightedText | undefined {
  const text = hit.document.fields[name]
  return text === undefined
    ? undefined
    : { text, ranges: hit.highlights[name] ?? [] }
}

function dayValue(hit: SearchHit, context: ResultRowContext): string {
  const label = dayLabel(
    hit.document.startsAt,
    hit.document.allDay,
    context.now,
    context.locale,
    context.zone,
  )
  return label.kind === "date"
    ? label.text
    : context.t(`search.day.${label.kind}`)
}

export function resultRowModel(
  hit: SearchHit,
  context: ResultRowContext,
): ResultRowModel {
  const { t } = context
  const { document } = hit
  const title = displayEventTitle(document.title, t("calendar.event.noTitle"))
  const time = document.allDay
    ? t("search.result.allDay")
    : formatTimeRange(
        document.startsAt,
        document.endsAt,
        context.locale,
        context.zone,
        context.uses24HourClock,
      )

  const lines: HighlightedText[] = []
  if (document.series) {
    const text = repeatText(t, context.locale, document.series.rule, {
      hasShortDays: true,
    })
    lines.push({ text, ranges: [] })
  }
  // A renamed subject found by its feed title ("INF3042") shows that title, so
  // the match is visible under the custom name.
  const original = field(hit, "originalTitle")
  if (original !== undefined && original.ranges.length > 0) lines.push(original)
  const meta = [field(hit, "location"), field(hit, "teachers")].filter(
    (part): part is HighlightedText => part !== undefined,
  )
  if (meta.length > 0) lines.push(joinHighlighted(meta))
  const tags = field(hit, "tags")
  if (tags !== undefined && tags.ranges.length > 0) lines.push(tags)
  if (hit.descriptionSnippet !== undefined) lines.push(hit.descriptionSnippet)
  const note = field(hit, "note")
  if (note !== undefined && note.ranges.length > 0) {
    lines.push(snippetAround(note.text, note.ranges))
  }
  for (const match of hit.checklistMatches) {
    const key = match.checked
      ? "search.result.taskDone"
      : "search.result.taskOpen"
    lines.push(embed(t(key, { content: match.text }), match))
  }
  if (hit.checklistMatches.length === 0 && document.openTaskCount > 0) {
    lines.push({
      text: t("search.result.openTasks", { count: document.openTaskCount }),
      ranges: [],
    })
  }

  return {
    label: title,
    // The fallback title is not the stored text: nothing to highlight in it.
    subtitle: time,
    details: lines.map((line) => line.text),
    value: dayValue(hit, context),
    overline: document.isExam
      ? { text: t("search.result.exam"), tone: "informational" }
      : undefined,
    highlights: {
      label: document.title === title ? hit.highlights.title : undefined,
      details: lines.map((line) => line.ranges),
    },
  }
}
