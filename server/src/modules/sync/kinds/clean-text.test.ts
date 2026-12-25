import { cleanText, lengthOf } from "modules/sync/kinds/clean-text"
import { readClientCoreJson } from "test-utils/client-core"

type StoredText = { value: string; stored: string; length: number }

const { storedTexts } = readClientCoreJson<{ storedTexts: StoredText[] }>(
  "examples/rules.json",
)

// The devices count a text as it will be stored: `client-core/src/limits/text.ts`.
it.each(storedTexts)("stores $value", ({ value, stored, length }) => {
  expect(cleanText(value)).toBe(stored)
  expect(lengthOf(cleanText(value))).toBe(length)
})
