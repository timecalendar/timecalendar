import { describe, expect, it } from "vitest"
import { formatUniversityName, parseSchoolSeoUrl } from "./school"

describe("formatUniversityName", () => {
  it("adds the elided article before a university", () => {
    expect(formatUniversityName("Université de Lille")).toBe(
      "l'Université de Lille",
    )
  })

  it("leaves other schools untouched", () => {
    expect(formatUniversityName("INSA Lyon")).toBe("INSA Lyon")
  })
})

describe("parseSchoolSeoUrl", () => {
  it("maps both school sections to their route", () => {
    expect(parseSchoolSeoUrl("/ecoles/insa-lyon")).toEqual({
      section: "ecoles",
      seoSlug: "insa-lyon",
    })
    expect(parseSchoolSeoUrl("/universites/universite-de-lille")).toEqual({
      section: "universites",
      seoSlug: "universite-de-lille",
    })
  })

  it("rejects anything else", () => {
    expect(parseSchoolSeoUrl(undefined)).toBeNull()
    expect(parseSchoolSeoUrl("/about")).toBeNull()
    expect(parseSchoolSeoUrl("/ecoles/a/b")).toBeNull()
  })
})
