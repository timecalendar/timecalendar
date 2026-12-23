import { http, HttpResponse } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test/msw"
import { pointApiAtTestServer, TEST_API_URL } from "../testing/serverFnStub"
import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import {
  CALENDAR_NOT_FOUND_MESSAGE,
  renameCalendarFn,
} from "./calendarServerFns"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const TOKEN = "token-rename-123"

beforeEach(() => {
  pointApiAtTestServer()
})

describe("renameCalendarFn", () => {
  it("calls PATCH /v1/calendars/:token with the trimmed name and returns the server-normalized name", async () => {
    let requestBody: unknown = null
    server.use(
      http.patch(
        `${TEST_API_URL}/v1/calendars/${TOKEN}`,
        async ({ request }) => {
          requestBody = await request.json()
          return HttpResponse.json({
            id: "cal-1",
            token: TOKEN,
            name: "Master 1 (Serveur)",
            schoolName: null,
            lastUpdatedAt: "2026-12-11T10:00:00.000Z",
            createdAt: "2026-09-01T00:00:00.000Z",
          })
        },
      ),
    )

    const result = await renameCalendarFn({
      data: { token: TOKEN, name: "  Master 1  " },
    })

    expect(requestBody).toEqual({ name: "Master 1" })
    expect(result).toEqual({ name: "Master 1 (Serveur)" })
  })

  it("accepts a max-length name surrounded by whitespace", async () => {
    const maxName = "a".repeat(CALENDAR_NAME_MAX_LENGTH)
    let requestBody: unknown = null
    server.use(
      http.patch(
        `${TEST_API_URL}/v1/calendars/${TOKEN}`,
        async ({ request }) => {
          requestBody = await request.json()
          return HttpResponse.json({
            id: "cal-1",
            token: TOKEN,
            name: maxName,
          })
        },
      ),
    )

    const result = await renameCalendarFn({
      data: { token: TOKEN, name: `  ${maxName}  ` },
    })

    expect(requestBody).toEqual({ name: maxName })
    expect(result).toEqual({ name: maxName })
  })

  it("rejects invalid tokens or names without calling the backend or echoing the token", async () => {
    const handler = vi.fn()
    server.use(http.patch(`${TEST_API_URL}/v1/calendars/*`, handler))

    const badToken = "../secret-token!"
    await expect(
      renameCalendarFn({ data: { token: badToken, name: "L3 Info" } }),
    ).rejects.toThrow("Invalid calendar rename")
    await expect(
      renameCalendarFn({ data: { token: badToken, name: "L3 Info" } }),
    ).rejects.not.toThrow(badToken)

    await expect(
      renameCalendarFn({ data: { token: TOKEN, name: "   " } }),
    ).rejects.toThrow("Invalid calendar rename")
    await expect(
      renameCalendarFn({
        data: { token: TOKEN, name: "a".repeat(CALENDAR_NAME_MAX_LENGTH + 1) },
      }),
    ).rejects.toThrow("Invalid calendar rename")

    expect(handler).not.toHaveBeenCalled()
  })

  it("maps 404, 400, 422, 429 and 500 backend errors to French user-facing messages", async () => {
    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.json({ message: "raw not found" }, { status: 404 }),
      ),
    )
    await expect(
      renameCalendarFn({ data: { token: TOKEN, name: "L3" } }),
    ).rejects.toThrow(CALENDAR_NOT_FOUND_MESSAGE)

    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.json({ message: "name too long" }, { status: 400 }),
      ),
    )
    await expect(
      renameCalendarFn({ data: { token: TOKEN, name: "L3" } }),
    ).rejects.toThrow("Ce nom de calendrier n'est pas valide.")

    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.json({ message: "unprocessable" }, { status: 422 }),
      ),
    )
    await expect(
      renameCalendarFn({ data: { token: TOKEN, name: "L3" } }),
    ).rejects.toThrow("Ce nom de calendrier n'est pas valide.")

    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.json({ message: "rate limit" }, { status: 429 }),
      ),
    )
    await expect(
      renameCalendarFn({ data: { token: TOKEN, name: "L3" } }),
    ).rejects.toThrow("Trop de requêtes. Réessayez dans un instant.")

    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.json({ message: "db exploded" }, { status: 500 }),
      ),
    )
    await expect(
      renameCalendarFn({ data: { token: TOKEN, name: "L3" } }),
    ).rejects.toThrow(
      "Impossible de renommer ce calendrier pour le moment. Réessayez plus tard.",
    )
  })

  it("rejects malformed or blank-name 200 responses with the fallback message", async () => {
    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.json({ id: "cal-1", token: TOKEN, name: "   " }),
      ),
    )
    await expect(
      renameCalendarFn({ data: { token: TOKEN, name: "L3" } }),
    ).rejects.toThrow(
      "Impossible de renommer ce calendrier pour le moment. Réessayez plus tard.",
    )

    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.json({}),
      ),
    )
    await expect(
      renameCalendarFn({ data: { token: TOKEN, name: "L3" } }),
    ).rejects.toThrow(
      "Impossible de renommer ce calendrier pour le moment. Réessayez plus tard.",
    )
  })
})
