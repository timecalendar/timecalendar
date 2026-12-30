import { http, HttpResponse } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test/msw"
import { pointApiAtTestServer, TEST_API_URL } from "../testing/serverFnStub"
import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import {
  CALENDAR_NOT_FOUND_MESSAGE,
  findSchoolGroupsFn,
  findSchoolGroupsRawFn,
  INVALID_TOKENS_MESSAGE,
  refreshCalendarsFn,
  refreshCalendarsRawFn,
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

describe("refreshCalendarsFn (legacy)", () => {
  it("returns the parsed CalendarRefresh JSON contract for already-open tabs", async () => {
    server.use(
      http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
        HttpResponse.json({
          calendars: [
            {
              calendar: {
                id: "cal-1",
                token: TOKEN,
                name: "L3 Info",
                schoolId: null,
                schoolName: null,
                lastUpdatedAt: "2026-12-11T10:00:00.000Z",
              },
              events: [],
            },
          ],
          statuses: [{ token: TOKEN, status: "found" }],
        }),
      ),
    )

    const result = await refreshCalendarsFn({ data: { tokens: [TOKEN] } })
    expect(result).not.toBeInstanceOf(Response)
    expect(result).toEqual({
      calendars: [
        {
          calendar: {
            id: "cal-1",
            token: TOKEN,
            name: "L3 Info",
            schoolId: null,
            schoolName: null,
            lastUpdatedAt: "2026-12-11T10:00:00.000Z",
          },
          events: [],
        },
      ],
      missing: [],
    })
  })
})

describe("refreshCalendarsRawFn", () => {
  it("passes through raw JSON and ETag, and forwards If-None-Match for 304 responses", async () => {
    const ETAG = '"abc123def456"'
    const seenIfNoneMatch: (string | null)[] = []
    server.use(
      http.post(`${TEST_API_URL}/v1/calendars/sync`, ({ request }) => {
        const header = request.headers.get("if-none-match")
        seenIfNoneMatch.push(header)
        if (header === ETAG) {
          return new HttpResponse(null, {
            status: 304,
            headers: { ETag: ETAG, "Cache-Control": "no-store" },
          })
        }
        return HttpResponse.json(
          {
            calendars: [],
            statuses: [{ token: TOKEN, status: "found" }],
          },
          { headers: { ETag: ETAG, "Cache-Control": "no-store" } },
        )
      }),
    )

    const first = await refreshCalendarsRawFn({ data: { tokens: [TOKEN] } })
    expect(first).toBeInstanceOf(Response)
    expect(first.status).toBe(200)
    expect(first.headers.get("etag")).toBe(ETAG)
    expect(first.headers.get("cache-control")).toBe("no-store")
    expect(await first.json()).toEqual({
      calendars: [],
      statuses: [{ token: TOKEN, status: "found" }],
    })

    const second = await refreshCalendarsRawFn({
      data: { tokens: [TOKEN], etag: ETAG },
    })
    expect(second).toBeInstanceOf(Response)
    expect(second.status).toBe(200)
    expect(second.headers.get("etag")).toBe(ETAG)
    expect(second.headers.get("cache-control")).toBe("no-store")
    expect(await second.json()).toEqual({ unchanged: true })
    expect(seenIfNoneMatch).toEqual([null, ETAG])
  })

  it("forwards X-Sync-Mode header without adding unknown body fields and passes through X-Sync-Revalidating on 200 and 304", async () => {
    const ETAG = '"swr-etag-1"'
    const seen: Array<{
      body: unknown
      syncMode: string | null
      ifNoneMatch: string | null
    }> = []
    server.use(
      http.post(`${TEST_API_URL}/v1/calendars/sync`, async ({ request }) => {
        const body = await request.json()
        const syncMode = request.headers.get("x-sync-mode")
        const ifNoneMatch = request.headers.get("if-none-match")
        seen.push({ body, syncMode, ifNoneMatch })
        if (ifNoneMatch === ETAG) {
          return new HttpResponse(null, {
            status: 304,
            headers: {
              ETag: ETAG,
              "Cache-Control": "no-store",
              "X-Sync-Revalidating": "1",
            },
          })
        }
        return HttpResponse.json(
          {
            calendars: [],
            statuses: [{ token: TOKEN, status: "found" }],
          },
          {
            headers: {
              ETag: ETAG,
              "Cache-Control": "no-store",
              "X-Sync-Revalidating": "1",
            },
          },
        )
      }),
    )

    const swrRes = await refreshCalendarsRawFn({
      data: { tokens: [TOKEN], mode: "swr" },
    })
    expect(swrRes.headers.get("x-sync-revalidating")).toBe("1")

    const followupRes = await refreshCalendarsRawFn({
      data: { tokens: [TOKEN], etag: ETAG, mode: "cache-only" },
    })
    expect(followupRes.headers.get("x-sync-revalidating")).toBe("1")
    expect(await followupRes.json()).toEqual({ unchanged: true })

    expect(seen).toEqual([
      { body: { tokens: [TOKEN] }, syncMode: "swr", ifNoneMatch: null },
      { body: { tokens: [TOKEN] }, syncMode: "cache-only", ifNoneMatch: ETAG },
    ])
  })

  it("rejects header-injection characters in etag without calling the backend", async () => {
    const handler = vi.fn()
    server.use(http.post(`${TEST_API_URL}/v1/calendars/sync`, handler))

    await expect(
      refreshCalendarsRawFn({
        data: { tokens: [TOKEN], etag: '"abc"\r\nX-Injected: 1' },
      }),
    ).rejects.toThrow(INVALID_TOKENS_MESSAGE)
    expect(handler).not.toHaveBeenCalled()
  })
})

describe("findSchoolGroupsFn (legacy)", () => {
  it("returns mapped SchoolGroup[] and falls back to [] on backend error for already-open tabs", async () => {
    server.use(
      http.get(`${TEST_API_URL}/schools/school-1/school-group`, () =>
        HttpResponse.json({
          groups: [{ text: "L3", value: "l3", children: [] }],
        }),
      ),
    )

    const ok = await findSchoolGroupsFn({ data: { schoolId: "school-1" } })
    expect(ok).not.toBeInstanceOf(Response)
    expect(ok).toEqual([{ text: "L3", value: "l3", children: [] }])

    server.use(
      http.get(
        `${TEST_API_URL}/schools/school-1/school-group`,
        () => new HttpResponse(null, { status: 404 }),
      ),
    )

    const fallback = await findSchoolGroupsFn({
      data: { schoolId: "school-1" },
    })
    expect(fallback).toEqual([])
  })
})

describe("findSchoolGroupsRawFn", () => {
  it("passes through raw JSON and falls back to an empty group list on backend error", async () => {
    server.use(
      http.get(`${TEST_API_URL}/schools/school-1/school-group`, () =>
        HttpResponse.json({
          groups: [{ text: "L3", value: "l3", children: [] }],
        }),
      ),
    )

    const ok = await findSchoolGroupsRawFn({ data: { schoolId: "school-1" } })
    expect(ok).toBeInstanceOf(Response)
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({
      groups: [{ text: "L3", value: "l3", children: [] }],
    })

    server.use(
      http.get(
        `${TEST_API_URL}/schools/school-1/school-group`,
        () => new HttpResponse(null, { status: 404 }),
      ),
    )

    const fallback = await findSchoolGroupsRawFn({
      data: { schoolId: "school-1" },
    })
    expect(fallback).toBeInstanceOf(Response)
    expect(fallback.status).toBe(200)
    expect(await fallback.json()).toEqual({ groups: [] })
  })
})
