/**
 * The start of `text`, at most `maxLength` long (`String.length`, as the forms
 * and the API count it), without cutting an emoji or an accented letter.
 */
export function cutText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  let end = 0
  for (const { index, segment } of new Intl.Segmenter().segment(text)) {
    if (index + segment.length > maxLength) break
    end = index + segment.length
  }
  return text.slice(0, end)
}

/** `text` as shown in a limited space: cut with an ellipsis when too long. */
export const ellipsize = (text: string, maxLength: number) =>
  text.length <= maxLength ? text : `${cutText(text, maxLength - 1)}…`
