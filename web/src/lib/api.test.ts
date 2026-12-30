import { CalendarsApi, SchoolsApi } from "@timecalendar/api-client"
import { http, HttpResponse } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test/msw"
import { version } from "../../package.json"
import { createApiInstance } from "./api"
import { PUBLIC_ENV_GLOBAL } from "./env"

const API_URL = "http://api.test"
const INTERNAL_API_URL = "http://timecalendar.internal"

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

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it("names the website and its version in each request", async () => {
    await createApiInstance(SchoolsApi).findSchools()
    await createApiInstance(CalendarsApi).syncCalendars({ tokens: ["token"] })
    await createApiInstance(SchoolsApi, { "X-Other": "1" }).findSchools()

    const header = `TimeCalendar/${version} (web)`
    expect(received).toEqual([header, header, header])
    expect(version).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it("uses BACKEND_INTERNAL_URL on the server when set", async () => {
    const urls: string[] = []
    server.use(
      http.all(`${INTERNAL_API_URL}/*`, ({ request }) => {
        urls.push(request.url)
        return HttpResponse.json([])
      }),
    )
    vi.stubGlobal("window", undefined)
    vi.stubEnv("VITE_BACKEND_URL", API_URL)
    vi.stubEnv("BACKEND_INTERNAL_URL", INTERNAL_API_URL)

    await createApiInstance(SchoolsApi).findSchools()

    expect(urls).toEqual([`${INTERNAL_API_URL}/schools`])
  })

  it("falls back to VITE_BACKEND_URL on the server when BACKEND_INTERNAL_URL is unset or blank", async () => {
    const urls: string[] = []
    server.use(
      http.all(`${API_URL}/*`, ({ request }) => {
        urls.push(request.url)
        return HttpResponse.json([])
      }),
    )
    vi.stubGlobal("window", undefined)
    vi.stubEnv("VITE_BACKEND_URL", API_URL)
    vi.stubEnv("BACKEND_INTERNAL_URL", "   ")

    await createApiInstance(SchoolsApi).findSchools()

    expect(urls).toEqual([`${API_URL}/schools`])
  })

  it("always uses VITE_BACKEND_URL in the browser even when BACKEND_INTERNAL_URL is set", async () => {
    const urls: string[] = []
    server.use(
      http.all(`${API_URL}/*`, ({ request }) => {
        urls.push(request.url)
        return HttpResponse.json([])
      }),
    )
    vi.stubEnv("BACKEND_INTERNAL_URL", INTERNAL_API_URL)

    await createApiInstance(SchoolsApi).findSchools()

    expect(urls).toEqual([`${API_URL}/schools`])
  })
})
