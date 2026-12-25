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
    expect(headers["access-control-expose-headers"]).toBe("Retry-After")
  })
})
