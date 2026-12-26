import { AA_NON_TEXT, contrastRatio, parseHex } from "../../color/contrast"

const WHITE = "#FFFFFF"
const INK = "#1C1B19"

/**
 * The colour of the check mark on a disc: white, or ink when the disc is too
 * light for white. A school may send a colour that is no hexadecimal value.
 */
export const markOn = (color: string) =>
  parseHex(color) && contrastRatio(WHITE, color) < AA_NON_TEXT ? INK : WHITE
