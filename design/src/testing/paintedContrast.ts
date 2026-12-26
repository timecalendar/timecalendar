import { contrastRatio, toHex } from "../color/contrast"

type Rgb = [number, number, number]

const BYTES = 255

/** Any colour that the browser gives back, `color-mix` too, and its alpha. */
const read = (color: string): { rgb: Rgb; alpha: number } => {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 1
  const context = canvas.getContext("2d")!
  context.fillStyle = color
  context.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data
  return { rgb: [r, g, b], alpha: a / BYTES }
}

const mix = (under: Rgb, over: Rgb, alpha: number) =>
  under.map((value, i) => value + (over[i]! - value) * alpha) as Rgb

const lay = (color: string, under: Rgb) => {
  const { rgb, alpha } = read(color)
  return mix(under, rgb, alpha)
}

/**
 * The contrast of the text of an element as the student sees it, through each
 * ground and each opacity from the page down. The accessibility check of
 * Storybook does not look at a disabled button.
 */
export const paintedContrast = (element: Element) => {
  const styles: CSSStyleDeclaration[] = []
  for (let part: Element | null = element; part; part = part.parentElement)
    styles.unshift(getComputedStyle(part))

  const paint = (
    [style, ...inside]: typeof styles,
    under: Rgb,
    text: boolean,
  ) => {
    if (!style) return under
    const ground = lay(style.backgroundColor, under)
    const isLast = inside.length === 0
    const content: Rgb = isLast
      ? text
        ? lay(style.color, ground)
        : ground
      : paint(inside, ground, text)
    return mix(under, content, Number(style.opacity))
  }
  const white: Rgb = [BYTES, BYTES, BYTES]
  return contrastRatio(
    toHex(paint(styles, white, true)),
    toHex(paint(styles, white, false)),
  )
}
