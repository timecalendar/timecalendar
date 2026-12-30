import { Controller, Get, Header } from "@nestjs/common"
import type { NestExpressApplication } from "@nestjs/platform-express"
import request from "supertest"
import createTestApp from "test-utils/create-test-app"

@Controller("probe")
class ProbeController {
  @Get()
  @Header("Retry-After", "12")
  get() {
    return {}
  }
}

describe("a request from a page of another origin", () => {
  let app: NestExpressApplication

  beforeAll(async () => {
    app = await createTestApp({ controllers: [ProbeController] })
  })

  it("may read how long to wait", async () => {
    const { headers } = await request(app.getHttpServer())
      .get("/probe")
      .set("Origin", "https://timecalendar.example.test")
    expect(headers["access-control-allow-origin"]).toBe("*")
    expect(headers["retry-after"]).toBe("12")
    expect(headers["access-control-expose-headers"]).toBe(
      "Retry-After,ETag,X-Sync-Revalidating",
    )
  })
})

describe("an answer about one student", () => {
  let app: NestExpressApplication

  beforeAll(async () => {
    app = await createTestApp({ controllers: [ProbeController] })
  })

  it.each([
    "/calendars",
    "/calendars/sync",
    "/calendars/by-token/abc",
    "/v1/calendars/sync",
    "/v1/calendars/abc",
    "/calendar-logs/search",
    "/v1/calendar-logs/search",
    "/notification-subscription/unsubscribe",
    "/schools/abc/school-group/ical",
    "/v1/sync",
    "/v1/account",
    "/v1/closed-accounts",
  ])("is kept by no cache, errors included: %s", async (path) => {
    const { headers } = await request(app.getHttpServer()).post(path)
    expect(headers["cache-control"]).toBe("no-store")
    expect(headers["cdn-cache-control"]).toBe("no-store")
  })

  it("is the only one: the list of schools can be kept", async () => {
    const { headers } = await request(app.getHttpServer()).get("/schools")
    expect(headers["cache-control"]).toBeUndefined()
  })
})
