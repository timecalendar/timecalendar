import type { SchoolForSeo } from "@timecalendar/api-client"
import { describe, expect, it } from "vitest"
import { toSchool, toSchoolSummary } from "./schools"

const dto: SchoolForSeo = {
  id: "school-1",
  code: "insa-lyon",
  name: "INSA Lyon",
  seoUrl: "/ecoles/insa-lyon",
  siteUrl: "https://example.com",
  imageUrl: "https://example.com/logo.png",
  imageUrlDark: null,
  intranetUrl: null,
  visible: true,
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: "2024-01-01T00:00:00.000Z",
  assistant: {
    slug: "ade",
    requireIntranetAccess: false,
    requireCalendarName: false,
    isNative: false,
  },
  exportGuide: {
    providerSlug: "ade",
    requireProgramme: false,
    requireConnect: false,
    catalogueVersion: "2026-09-07.1",
  },
}

describe("school mappers", () => {
  it("keeps what a directory card needs", () => {
    expect(toSchoolSummary(dto)).toEqual({
      id: "school-1",
      name: "INSA Lyon",
      seoUrl: "/ecoles/insa-lyon",
      imageUrl: "https://example.com/logo.png",
    })
  })

  it("gives a school without a profile empty lists", () => {
    expect(toSchool(dto).profile).toEqual({
      campuses: [],
      formations: [],
      domains: [],
      tags: [],
      description: undefined,
      studentCount: undefined,
      excellenceTitle: undefined,
      excellenceDescription: undefined,
      campusLocationContext: undefined,
    })
  })

  it("maps the profile of a school landing page", () => {
    const school = toSchool({
      ...dto,
      profile: {
        campuses: [{ name: "La Doua", location: "Villeurbanne" }],
        formations: ["Informatique"],
        studentCount: 6000,
        campusLocationContext: "Lyon",
      },
    })

    expect(school.profile).toMatchObject({
      campuses: [{ name: "La Doua", location: "Villeurbanne" }],
      formations: ["Informatique"],
      studentCount: 6000,
      campusLocationContext: "Lyon",
    })
  })
})
