import { NestExpressApplication } from "@nestjs/platform-express"
import { ClientConfigurationModule } from "modules/client-configuration/client-configuration.module"
import request from "supertest"
import createTestApp from "test-utils/create-test-app"

describe("GET /v1/client-configuration", () => {
  let app: NestExpressApplication

  beforeAll(async () => {
    app = await createTestApp({ imports: [ClientConfigurationModule] })
  })

  it.each([undefined, "TimeCalendar/4.0.0 (ios)", "nonsense"])(
    "offers nothing to %s",
    async (client) => {
      const sent = request(app.getHttpServer()).get("/v1/client-configuration")
      if (client) void sent.set("TimeCalendar-Client", client)
      const { body, headers } = await sent.expect(200)

      expect(body).toEqual({
        sync: { enabled: false, minimumVersion: null },
        signIn: { offered: false, minimumVersion: null },
        newAccounts: { enabled: false },
      })
      expect(headers["cache-control"]).toBe("max-age=60")
    },
  )
})
