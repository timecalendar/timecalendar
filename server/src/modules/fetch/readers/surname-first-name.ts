import { CAPITALS, SMALLS, squeeze } from "modules/fetch/readers/text"

const SURNAME = new RegExp(`^[${CAPITALS}][${CAPITALS}'’-]*$`)
// "Marie", "Jean-Paul", "N'Guessan"
const FIRST_NAME = new RegExp(
  `^(?:[NM]['’](?=[${CAPITALS}]))?[${CAPITALS}][${SMALLS}]+(?:['’-][${CAPITALS}${SMALLS}][${SMALLS}]*)*$`,
)

/**
 * Splits a line written "SURNAME First name", capitals then small letters.
 * Nothing else is a proof here: a line all in capitals can be a course, and
 * "First Last" a group.
 */
export const splitName = (
  line: string,
): { surnames: string[]; firstNames: string[] } | null => {
  if (line.length < 5 || line.length > 45) return null
  const words = squeeze(line)
    .replace(/^(?:M\.|Mme) (?=[A-Z])/, "")
    .replace(/ -(?=[A-Z])/, "-")
    .split(" ")
  const start = words[0] === "Mc" ? 1 : 0
  let end = start
  while (end < words.length && SURNAME.test(words[end])) end++
  const surnames = words.slice(0, end)
  const firstNames = words.slice(end)
  const isName =
    end > start &&
    words[start].length > 1 &&
    surnames.length <= 5 &&
    firstNames.length > 0 &&
    firstNames.length <= 3 &&
    firstNames.every((word) => FIRST_NAME.test(word))
  return isName ? { surnames, firstNames } : null
}
