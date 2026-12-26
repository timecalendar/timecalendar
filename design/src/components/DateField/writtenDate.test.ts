import { expect, it } from "vitest"
import { writtenDate } from "./writtenDate"

it.each([
  ["2026-10-15", "fr", "jeu. 15 oct. 2026"],
  ["2026-10-15", "en", "Thu, Oct 15, 2026"],
  ["2026-10-15", "en-GB", "Thu, Oct 15, 2026"],
  // Before the language is known, as in a test of another package.
  ["2028-02-29", undefined, "mar. 29 févr. 2028"],
  ["", "fr", null],
  // A year being typed.
  ["0202-10-15", "fr", null],
])("writes %j in %s as %j", (value, language, written) => {
  expect(writtenDate(value, language)).toBe(written)
})
