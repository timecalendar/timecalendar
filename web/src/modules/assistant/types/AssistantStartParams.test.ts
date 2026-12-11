import { describe, expect, it } from "vitest"
import { parseAssistantStartParams } from "./AssistantStartParams"

describe("parseAssistantStartParams", () => {
  it("keeps the parameters the app sends", () => {
    expect(
      parseAssistantStartParams({
        schoolId: "a1b2",
        fallback: "1",
        schoolName: "INSA",
        gradeName: "L3",
        assistant: "ade",
      }),
    ).toEqual({
      schoolId: "a1b2",
      fallback: "1",
      schoolName: "INSA",
      gradeName: "L3",
      assistant: "ade",
    })
  })

  it("drops empty and unknown parameters and stringifies numbers", () => {
    expect(
      parseAssistantStartParams({ schoolId: "", fallback: 1, other: "x" }),
    ).toEqual({ fallback: "1" })
  })
})
