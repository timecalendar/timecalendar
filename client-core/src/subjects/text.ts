const HEX_COLOR = /^#?([0-9a-f]{6})$/iu

/** `#RRGGBB` (upper-case) for a valid 6-digit hex, otherwise undefined. */
export function normalizeHexColor(
  value: string | null | undefined,
): string | undefined {
  const match =
    value === null || value === undefined ? null : HEX_COLOR.exec(value.trim())
  return match?.[1] === undefined ? undefined : `#${match[1].toUpperCase()}`
}

const ZERO_WIDTH_JOINER = 0x200d

/** Joiner, emoji presentation selector, skin tones and combining accents. */
function extendsPrevious(code: number | undefined): boolean {
  if (code === undefined) return false
  return (
    code === ZERO_WIDTH_JOINER ||
    code === 0xfe0f ||
    (code >= 0x1f3fb && code <= 0x1f3ff) ||
    (code >= 0x0300 && code <= 0x036f)
  )
}

/**
 * Trimmed text of at most `maxLength` code points, undefined when blank. A cut
 * that lands inside a joined emoji ("👨‍💻", "⚖️") drops the whole emoji.
 */
export function cleanText(
  value: string | null | undefined,
  maxLength: number,
): string | undefined {
  const trimmed = value?.trim() ?? ""
  if (trimmed === "") return undefined
  const codePoints = Array.from(trimmed)
  if (codePoints.length <= maxLength) return trimmed
  let end = maxLength
  while (
    end > 0 &&
    (extendsPrevious(codePoints[end]?.codePointAt(0)) ||
      codePoints[end - 1]?.codePointAt(0) === ZERO_WIDTH_JOINER)
  ) {
    end -= 1
  }
  const cut = codePoints.slice(0, end).join("").trimEnd()
  return cut === "" ? undefined : cut
}
