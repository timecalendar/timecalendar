import { describe, expect, it } from "vitest"
import {
  parseAssistantSearchString,
  parseAssistantStartParams,
} from "./AssistantStartParams"

describe("parseAssistantStartParams", () => {
  it("keeps the parameters the app sends", () => {
    expect(
      parseAssistantStartParams({
        schoolId: "a1b2",
        fallback: "true",
        schoolName: "INSA",
        gradeName: "L3",
        assistant: "ade",
      }),
    ).toEqual({
      schoolId: "a1b2",
      fallback: "true",
      schoolName: "INSA",
      gradeName: "L3",
      assistant: "ade",
    })
  })

  it("drops empty and unknown parameters and stringifies numbers and booleans", () => {
    expect(
      parseAssistantStartParams({
        schoolId: "",
        fallback: true,
        gradeName: 1,
        other: "x",
      }),
    ).toEqual({ fallback: "true", gradeName: "1" })
  })
})

describe("parseAssistantSearchString", () => {
  it("preserves raw query values without JSON coercion", () => {
    expect(
      parseAssistantSearchString(
        "?schoolId=a1b2&fallback=true&gradeName=1.10&schoolName=null&empty=&ignored=1",
      ),
    ).toEqual({
      schoolId: "a1b2",
      fallback: "true",
      gradeName: "1.10",
      schoolName: "null",
    })
  })
})
