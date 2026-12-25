import { expect, it } from "vitest"
import rules from "../examples/rules.json"
import openapi from "../../openapi/openapi.json"
import { CALENDAR_NAME_MAX_LENGTH, getStoredLength } from "../src/limits"

it("limits a calendar name as the server does", () => {
  const { CreateCalendarDto, UpdateCalendarDto } = openapi.components.schemas
  expect(CreateCalendarDto.properties.name.maxLength).toBe(
    CALENDAR_NAME_MAX_LENGTH,
  )
  expect(UpdateCalendarDto.properties.name.maxLength).toBe(
    CALENDAR_NAME_MAX_LENGTH,
  )
})

// The server reads the same examples: `clean-text.test.ts`.
it.each(rules.storedTexts)("counts $value as it is stored", (example) => {
  expect(getStoredLength(example.value)).toBe(example.length)
})
