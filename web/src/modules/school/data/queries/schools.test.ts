import { http, HttpResponse } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  pointApiAtTestServer,
  TEST_API_URL,
} from "@/modules/calendar/testing/serverFnStub"
import { server } from "@/test/msw"
import { schoolSeoUrlSchema } from "./schoolSchemas"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const rawSchool = {
  id: "s1",
  code: "insa-lyon",
  name: "INSA Lyon",
  siteUrl: "https://www.insa-lyon.fr",
  imageUrl: "",
  intranetUrl: null,
  visible: true,
  seoUrl: "/ecoles/insa-lyon",
  cities: [{ name: "Villeurbanne" }],
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: "2024-01-01T00:00:00.000Z",
}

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

describe("school server query caching", () => {
  let schoolsMod: typeof import("./schools")

  beforeEach(async () => {
    vi.resetModules()
    pointApiAtTestServer()
    schoolsMod = await import("./schools")
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("coalesces concurrent directory calls and caches for 60s", async () => {
    let hits = 0
    server.use(
      http.get(`${TEST_API_URL}/schools`, () => {
        hits += 1
        return HttpResponse.json({ schools: [rawSchool] })
      }),
    )

    const [dirA, dirB, list] = await Promise.all([
      schoolsMod.getSchoolDirectory(),
      schoolsMod.getSchoolDirectory(),
      schoolsMod.getSchools(),
    ])
    expect(dirA).toHaveLength(1)
    expect(dirB).toHaveLength(1)
    expect(list).toHaveLength(1)
    expect(hits).toBe(1)

    // Still cached on subsequent calls within TTL.
    await schoolsMod.getSchoolDirectory()
    expect(hits).toBe(1)
  })

  it("caches found schools by seoUrl and skips caching missing schools", async () => {
    let hits = 0
    server.use(
      http.post(`${TEST_API_URL}/schools/search`, async ({ request }) => {
        hits += 1
        const body = (await request.json()) as { seoUrl?: string }
        return HttpResponse.json(
          body.seoUrl === "/ecoles/insa-lyon" ? [rawSchool] : [],
        )
      }),
    )

    const [a, b] = await Promise.all([
      schoolsMod.getSchool({ data: "/ecoles/insa-lyon" }),
      schoolsMod.getSchool({ data: "/ecoles/insa-lyon" }),
    ])
    expect(a?.name).toBe("INSA Lyon")
    expect(b?.name).toBe("INSA Lyon")
    expect(hits).toBe(1)

    expect(
      (await schoolsMod.getSchool({ data: "/ecoles/insa-lyon" }))?.name,
    ).toBe("INSA Lyon")
    expect(hits).toBe(1)

    // Missing schools are not cached so probes cannot fill the map.
    expect(await schoolsMod.getSchool({ data: "/ecoles/unknown" })).toBeNull()
    expect(await schoolsMod.getSchool({ data: "/ecoles/unknown" })).toBeNull()
    expect(hits).toBe(3)
  })
})
