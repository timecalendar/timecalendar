import "fake-indexeddb/auto"
import { queueEdit } from "@timecalendar/client-core/sync/engine"
import { QueryClientProvider } from "@tanstack/react-query"
import { act, renderHook, waitFor } from "@testing-library/react"
import { http, HttpResponse } from "msw"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { openAccountDatabase } from "@/modules/sync/store/accountDatabase"
import { createAccountStore } from "@/modules/sync/store/accountStore"
import { join } from "@/modules/sync/testing/memory"
import { server } from "@/test/msw"
import { createTestQueryClient } from "@/test/render"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "../store/calendarStore"
import { LEGACY_STORAGE_KEY } from "../store/legacyWorkspace"
import { createMemoryBackend } from "../store/workspaceBackend"
import { pointApiAtTestServer, TEST_API_URL } from "../testing/serverFnStub"
import { makeSynced, openTestWorkspace } from "../testing/workspace"
import { useCalendarId } from "./useCalendarId"
import { useCalendarSync } from "./useCalendarSync"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

/** The `calendar.id` of the server, for each calendar that it has. */
const SERVER_IDS: Record<string, string> = {
  "token-one": "3b0c6f52-8a1d-4e97-b2c4-5d7e9f016a38",
  "token-two": "91d4a7be-2f60-4c3b-8e15-a0c6d2f7b849",
}

const calendars = () => useWorkspaceStore.getState().calendars

const openAccount = async () => {
  const fail = () => {
    throw new Error("Not expected")
  }
  const { storage, workspace, begin } = createAccountStore(
    await openAccountDatabase(`test-${crypto.randomUUID()}`, fail, fail),
    { keeps: "device", queueEdit },
  )
  await begin(new Map())
  await join(storage)
  await openTestWorkspace({
    ...workspace,
    account: { leavesNoTrace: false, check: () => {} },
  })
}

/** A calendar that the server lost, then a new one in its place. */
const addThenReplace = async () => {
  await workspaceActions.addCalendar({ token: "token-gone", name: "L3" })
  await workspaceActions.applySyncResults([], "2026-12-14T06:00:00.000Z", [
    "token-gone",
  ])
  await waitFor(() => expect(calendars()[0]?.missingAt).toBeDefined())
  await workspaceActions.replaceCalendar(calendars()[0]!, {
    token: "token-two",
    name: "L3",
  })
}

const renderIds = () => {
  const queryClient = createTestQueryClient()
  return renderHook(
    () => {
      useCalendarSync()
      return useCalendarId(useWorkspaceStore((state) => state.calendars))
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    },
  )
}

beforeEach(async () => {
  await openTestWorkspace()
  pointApiAtTestServer()
  server.use(
    http.post(`${TEST_API_URL}/v1/calendars/sync`, async ({ request }) => {
      const { tokens } = (await request.json()) as { tokens: string[] }
      return HttpResponse.json({
        calendars: tokens.flatMap((token) => {
          const id = SERVER_IDS[token]
          const { calendar, events } = makeSynced(token, "L3")
          return id ? [{ calendar: { ...calendar, id }, events }] : []
        }),
        statuses: tokens.map((token) => ({
          token,
          status: token in SERVER_IDS ? "found" : "not_found",
        })),
      })
    }),
  )
})

describe("the id of a calendar", () => {
  it.each([
    [
      "added without an account",
      "token-one",
      () => workspaceActions.addCalendar({ token: "token-one", name: "L3" }),
    ],
    [
      "added in an account",
      "token-one",
      async () => {
        await openAccount()
        await workspaceActions.addCalendar({ token: "token-one", name: "L3" })
      },
    ],
    [
      "brought over from the old site",
      "token-one",
      async () => {
        await closeWorkspace()
        const old = { id: "cal-old", token: "token-one", name: "L3" }
        localStorage.setItem(
          LEGACY_STORAGE_KEY,
          JSON.stringify({
            calendars: [{ ...old, color: "#3B82F6", visible: true }],
          }),
        )
        await openWorkspace(() => Promise.resolve(createMemoryBackend()))
      },
    ],
    ["replaced after it stopped", "token-two", addThenReplace],
    [
      "replaced after it stopped, in an account",
      "token-two",
      async () => {
        await openAccount()
        await addThenReplace()
      },
    ],
  ])("is the server's one when it was %s", async (_, token, prepare) => {
    await prepare()
    // An account shows an edit a moment after it is saved.
    await waitFor(() => expect(calendars()).toMatchObject([{ token }]))
    const calendar = calendars()[0]!
    // The one of this browser, or of the subscription in an account.
    expect(calendar.id).not.toBe(SERVER_IDS[token])

    const { result } = renderIds()
    expect(result.current.idShowerOf(calendar)).toBeUndefined()
    await waitFor(() =>
      expect(result.current.idShowerOf(calendar)).toBeDefined(),
    )
    act(() => result.current.idShowerOf(calendar)!())
    expect(result.current.sheet.calendar).toEqual({
      name: "L3",
      serverId: SERVER_IDS[token],
    })
  })

  it("is not there for one that the server no longer has", async () => {
    await workspaceActions.addCalendar({ token: "token-gone", name: "L3" })
    const { result } = renderIds()
    await waitFor(() => expect(calendars()[0]?.missingAt).toBeDefined())
    expect(result.current.idShowerOf(calendars()[0]!)).toBeUndefined()
  })
})
