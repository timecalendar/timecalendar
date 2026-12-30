import { describe, expect, it } from "vitest"
import { schoolSeoUrlSchema } from "./schoolSchemas"

describe("schoolSeoUrlSchema", () => {
  it.each(["/ecoles/insa-lyon", "/universites/lyon-1"])("accepts %s", (url) => {
    expect(schoolSeoUrlSchema.safeParse(url).success).toBe(true)
  })

  it.each([
    "/about",
    "/ecoles/",
    "/ecoles/a/b",
    "/ecoles/with space",
    `/ecoles/${"a".repeat(181)}`,
    42,
  ])("rejects %s", (url) => {
    expect(schoolSeoUrlSchema.safeParse(url).success).toBe(false)
  })
})
