import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook } from "@testing-library/react-native"
import { request as httpRequest } from "node:http"
import { createElement, type PropsWithChildren } from "react"

import {
  calendarControllerFindCalendarByToken,
  calendarSyncControllerSyncCalendars,
  calendarV1ControllerDeleteCalendar,
  calendarV1ControllerRenameCalendar,
} from "@/api/generated/calendars/calendars"
import { contactControllerSendMessage } from "@/api/generated/contact/contact"
import { migrationReportControllerAccept } from "@/api/generated/migration-reports/migration-reports"
import {
  schoolControllerFindSchools,
  schoolGroupControllerFindSchoolGroups,
} from "@/api/generated/schools/schools"
import { ApiError } from "@/api/mutator"
import {
  ACTIVITY_PAGE_LIMIT,
  fetchActivityPage,
} from "@/features/activity/data/request"
import {
  type CalendarImportFields,
  useCreateCalendar,
} from "@/features/calendar-sources/data/create"
import { createExportGuideRepository } from "@/features/export-guides/data/repository"
import { formatDeviceInfo } from "@/features/feedback/data/device-info"
import { buildFeedbackDto } from "@/features/feedback/data/use-send-feedback"
import { buildReport } from "@/features/legacy-migration/data/report"
import {
  newCounters,
  newDiagnostics,
} from "@/features/legacy-migration/data/types"
import {
  putNotificationSubscription,
  unsubscribeNotificationSubscription,
} from "@/features/notifications/data/transport"

// It is outside src/, so it has no `@/` path.
// oxlint-disable-next-line no-restricted-imports
import config from "../../app.config"

/**
 * `pnpm run record:installed-version`: the app's own code sends each request it
 * can send to the recorder of the server. It is not a test, and the normal run
 * does not match this file. See server/README.md.
 *
 * The ids and tokens below are those of the invented data of the server
 * (`server/src/installed-versions/world.ts`).
 */
const RECORDER = process.env.RECORDER_URL ?? "http://localhost:4010"
const SCHOOL_ID = "11111111-1111-4111-8111-111111111111"
const CALENDAR_ID = "22222222-2222-4222-8222-222222222222"
const TOKEN = "invented-token-of-a-school"
const TOKEN_WITHOUT_SCHOOL = "invented-token-without-school"
const FCM_TOKEN = "invented-fcm-token"

const mockVersion = String(config({ config: {} } as never).version)
const mockBuild = "1"

// The app talks to production unless a build says otherwise. Here it can only
// talk to the recorder.
jest.mock("@/api/config", () => ({
  getApiBaseUrl: () => process.env.RECORDER_URL ?? "http://localhost:4010",
}))
jest.mock("expo-application", () => ({
  get nativeApplicationVersion() {
    return mockVersion
  },
  get nativeBuildVersion() {
    return mockBuild
  },
}))
jest.mock("expo-updates", () => ({ isEnabled: true, channel: "production" }))

/**
 * The `fetch` of Expo is native code, and the one of Node adds headers of its
 * own. This one sends what the app gives it and nothing more.
 */
const sendWithNode = (url: string, init: RequestInit = {}) =>
  new Promise<Response>((resolve, reject) => {
    const body = Buffer.from((init.body as string | undefined) ?? "")
    const outgoing = httpRequest(
      url,
      {
        method: init.method ?? "GET",
        headers: {
          ...(init.headers as Record<string, string>),
          "Content-Length": body.length,
        },
      },
      (incoming) => {
        const chunks: Buffer[] = []
        incoming.on("data", (chunk: Buffer) => chunks.push(chunk))
        incoming.on("error", reject)
        incoming.on("end", () =>
          resolve({
            status: incoming.statusCode,
            headers: {
              get: (name: string) =>
                incoming.headers[name.toLowerCase()] ?? null,
            },
            text: () => Promise.resolve(Buffer.concat(chunks).toString("utf8")),
          } as unknown as Response),
        )
      },
    )
    outgoing.on("error", reject)
    outgoing.end(body)
  })

beforeAll(() => {
  jest.spyOn(global, "fetch").mockImplementation(sendWithNode as never)
  jest.spyOn(console, "log").mockImplementation(() => undefined)
})

afterAll(() => sendWithNode(`${RECORDER}/__done`, { method: "POST" }))

/** The next request goes to `<name>.json`, on fresh data. */
const startRecording = async (name: string) => {
  const answer = await sendWithNode(`${RECORDER}/__record/${name}`, {
    method: "POST",
  })
  if (answer.status !== 204) throw new Error(await answer.text())
}

const record = async <T>(name: string, send: () => Promise<T>): Promise<T> => {
  await startRecording(name)
  return send()
}

const createCalendar = async (url: string, fields: CalendarImportFields) => {
  const client = new QueryClient()
  const { result } = await renderHook(() => useCreateCalendar(), {
    wrapper: ({ children }: PropsWithChildren) =>
      createElement(QueryClientProvider, { client }, children),
  })
  await act(() => result.current.createCalendar(url, fields))
}

const deviceInfo = formatDeviceInfo({
  model: "Invented phone",
  osName: "iOS",
  osVersion: "26.0",
  appName: "TimeCalendar",
  appVersion: mockVersion,
  buildVersion: mockBuild,
  appVariant: "production",
  backendEnvironment: "production",
})

it("records the schools and their guides", async () => {
  const { schools } = await record("list-schools", () =>
    schoolControllerFindSchools(),
  )
  await record("list-school-groups", () =>
    schoolGroupControllerFindSchoolGroups(SCHOOL_ID),
  )

  const guides = createExportGuideRepository()
  const { catalogueVersion } = schools[0]!.exportGuide
  const active = { locale: "fr", selector: { kind: "active" } } as const
  const exact = {
    locale: "en",
    selector: { kind: "exact", catalogueVersion },
  } as const
  const sources = [
    await record("export-guides", () => guides.load(active)),
    await record("export-guides-exact-version", () => guides.load(exact)),
    await record("export-guides-unchanged", () => guides.load(active)),
  ].map(({ source }) => source)
  expect(sources).toEqual(["network", "network", "not_modified"])
})

it("records the life of a calendar", async () => {
  await record("create-calendar", () =>
    createCalendar("https://nuages.example.org/ical/pluie.ics", {
      name: "Licence Pluie",
      schoolId: SCHOOL_ID,
    }),
  )
  await record("create-calendar-of-another-school", () =>
    createCalendar("https://vent.example.org/ical/matin.ics", {
      name: "Atelier du matin",
      schoolName: "Ecole du Vent",
    }),
  )
  await record("find-calendar", () =>
    calendarControllerFindCalendarByToken(TOKEN),
  )
  await record("find-calendar-of-another-school", () =>
    calendarControllerFindCalendarByToken(TOKEN_WITHOUT_SCHOOL),
  )
  await record("rename-calendar", () =>
    calendarV1ControllerRenameCalendar(TOKEN, { name: "Mes cours" }),
  )
  await record("delete-calendar", () =>
    calendarV1ControllerDeleteCalendar({ token: TOKEN }),
  )
  await record("delete-calendar-already-deleted", () =>
    calendarV1ControllerDeleteCalendar({ token: "invented-token-of-nothing" }),
  )
  const synced = await record("sync-calendars", () =>
    calendarSyncControllerSyncCalendars({
      tokens: [TOKEN, TOKEN_WITHOUT_SCHOOL],
    }),
  )
  expect(synced).toHaveLength(2)
})

it("records the activity", async () => {
  const tokens = [TOKEN]
  const limit = ACTIVITY_PAGE_LIMIT
  const newest = await record("search-activity", () =>
    fetchActivityPage({
      tokens,
      limit,
      unreadSince: "2025-08-01T00:00:00.000Z",
    }),
  )
  const cursor = newest!.nextCursor!
  await record("search-activity-next-page", () =>
    fetchActivityPage({ tokens, limit, cursor }),
  )
  const refused = await record("search-activity-refused-cursor", () =>
    fetchActivityPage({ tokens, limit, cursor: "not-a-cursor" }).catch(
      (error: unknown) => error,
    ),
  )
  expect((refused as ApiError).status).toBe(400)
})

it("records the messages and the notifications", async () => {
  const message = { email: "someone@example.com", message: "Bonjour" }
  await record("send-message", () =>
    contactControllerSendMessage(
      buildFeedbackDto(message, [CALENDAR_ID], deviceInfo),
    ),
  )
  await record("send-message-after-a-failed-import", () =>
    contactControllerSendMessage(
      buildFeedbackDto(
        {
          ...message,
          calendarUrl: "https://nuages.example.org/ical/orage.ics",
          schoolId: SCHOOL_ID,
          schoolName: "Institut des Nuages",
          calendarName: "Licence Orage",
        },
        [],
        deviceInfo,
      ),
    ),
  )

  const { signal } = new AbortController()
  await record("subscribe", () =>
    putNotificationSubscription(
      {
        fcmToken: FCM_TOKEN,
        calendarIds: [CALENDAR_ID],
        frequency: "immediately",
        nbDaysAhead: 7,
        isActive: true,
        locale: "fr",
        timezone: "Europe/Paris",
        clientGeneration: 1,
      },
      signal,
    ),
  )
  await record("unsubscribe", () =>
    unsubscribeNotificationSubscription(FCM_TOKEN, signal, 2),
  )
})

it("records the report of the move from the old app", async () => {
  const report = buildReport(
    {
      state: "SETTLED_PARTIAL",
      outcome: "partial",
      reportId: "55555555-5555-4555-8555-555555555555",
      attemptCount: 1,
      startedAt: "2026-10-04T00:00:00.000Z",
      completedAt: "2026-10-04T00:00:02.000Z",
      sourceVersion: 3,
      sourceSizeBytes: 100,
      sourceFingerprint: "invented",
      sqliteCommitted: true,
      progress: { version: 1, participants: {} },
      counters: newCounters(),
      diagnostics: {
        ...newDiagnostics(),
        counts: [{ stage: "parse", code: "INVALID_RECORD", count: 1 }],
      },
    },
    {
      platform: "ios",
      targetAppVersion: mockVersion,
      targetBuild: mockBuild,
      osMajorVersion: 26,
    },
    "completed",
    [CALENDAR_ID],
  )
  await record("migration-report", () =>
    migrationReportControllerAccept(report),
  )
})
