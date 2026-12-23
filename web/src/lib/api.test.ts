import { CalendarsApi, SchoolsApi } from "@timecalendar/api-client"
import { http, HttpResponse } from "msw"
import { beforeEach, describe, expect, it } from "vitest"
import { server } from "@/test/msw"
import { version } from "../../package.json"
import { createApiInstance } from "./api"
import { PUBLIC_ENV_GLOBAL } from "./env"

const API_URL = "http://api.test"

describe("createApiInstance", () => {
  const received: (string | null)[] = []

  beforeEach(() => {
    received.length = 0
    window[PUBLIC_ENV_GLOBAL] = { VITE_BACKEND_URL: API_URL }
    server.use(
      http.all(`${API_URL}/*`, ({ request }) => {
        received.push(request.headers.get("TimeCalendar-Client"))
        return HttpResponse.json({})
      }),
    )
  })

  it("names the website and its version in each request", async () => {
    await createApiInstance(SchoolsApi).findSchools()
    await createApiInstance(CalendarsApi).syncCalendars({ tokens: ["token"] })
    await createApiInstance(SchoolsApi, { "X-Other": "1" }).findSchools()

    const header = `TimeCalendar/${version} (web)`
    expect(received).toEqual([header, header, header])
    expect(version).toMatch(/^\d+\.\d+\.\d+$/)
  })
})
