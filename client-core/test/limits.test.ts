import { expect, it } from "vitest"
import openapi from "../../openapi/openapi.json"
import { CALENDAR_NAME_MAX_LENGTH } from "../src/limits"

it("limits a calendar name as the server does", () => {
  const { CreateCalendarDto, UpdateCalendarDto } = openapi.components.schemas
  expect(CreateCalendarDto.properties.name.maxLength).toBe(
    CALENDAR_NAME_MAX_LENGTH,
  )
  expect(UpdateCalendarDto.properties.name.maxLength).toBe(
    CALENDAR_NAME_MAX_LENGTH,
  )
})
