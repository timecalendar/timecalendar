/** A half-open `[start, end)` range of UTF-16 offsets into a row's text. */
export type ListRowTextRange = { start: number; end: number }

// Splits `text` into plain runs and highlighted spans. Ranges are clamped,
// sorted and may not overlap; an empty or missing list renders the text as is.
export function highlightSegments(
  text: string,
  ranges: readonly ListRowTextRange[] | undefined,
): { text: string; start: number; highlighted: boolean }[] {
  const segments: { text: string; start: number; highlighted: boolean }[] = []
  let cursor = 0
  const sorted = [...(ranges ?? [])].sort((a, b) => a.start - b.start)
  for (const range of sorted) {
    const start = Math.max(cursor, Math.min(range.start, text.length))
    const end = Math.max(start, Math.min(range.end, text.length))
    if (end === start) continue
    if (start > cursor) {
      segments.push({
        text: text.slice(cursor, start),
        start: cursor,
        highlighted: false,
      })
    }
    segments.push({ text: text.slice(start, end), start, highlighted: true })
    cursor = end
  }
  if (cursor < text.length || segments.length === 0) {
    segments.push({
      text: text.slice(cursor),
      start: cursor,
      highlighted: false,
    })
  }
  return segments
}
