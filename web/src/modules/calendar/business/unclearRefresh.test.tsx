import { renderHook, waitFor } from "@testing-library/react"
import { QueryClientProvider } from "@tanstack/react-query"
import { http, HttpResponse } from "msw"
import type { ReactNode } from "react"
import { beforeEach, expect, it, vi } from "vitest"
import { server } from "@/test/msw"
import { createTestQueryClient } from "@/test/render"
import { useWorkspaceStore, workspaceActions } from "../store/calendarStore"
import { refreshAnswer } from "../testing/refreshAnswer"
import { pointApiAtTestServer, TEST_API_URL } from "../testing/serverFnStub"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../testing/workspace"
import { useCalendarSync } from "./useCalendarSync"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const TOKENS = ["token-one", "token-two"] as const

const renderSync = () => {
  const queryClient = createTestQueryClient()
  return renderHook(() => useCalendarSync(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  })
}

beforeEach(async () => {
  await openTestWorkspace()
  pointApiAtTestServer()
  for (const token of TOKENS)
    await workspaceActions.addCalendar(
      { token, name: "L3" },
      {
        result: makeSynced(token, "L3", [makeEventData()]),
        syncedAt: "2026-12-01T10:00:00.000Z",
      },
    )
})

it.each([
  ["an error", () => new HttpResponse(null, { status: 500 })],
  ["no network", () => HttpResponse.error()],
  ["the bare list of the previous route", () => HttpResponse.json([])],
  ["another object", () => HttpResponse.json({ calendars: [] })],
  [
    "a status for one of the two only",
    () => HttpResponse.json(refreshAnswer([], [TOKENS[0]])),
  ],
  [
    "an answer that contradicts itself",
    () =>
      HttpResponse.json({
        ...refreshAnswer([], TOKENS),
        calendars: [makeSynced(TOKENS[0], "M1")],
      }),
  ],
])("changes nothing after %s", async (_, answer) => {
  server.use(http.post(`${TEST_API_URL}/v1/calendars/sync`, answer))
  const { calendars, eventCache } = useWorkspaceStore.getState()
  const { result } = renderSync()

  // The request is tried a second time after one second.
  await waitFor(() => expect(result.current.isError).toBe(true), {
    timeout: 4000,
  })
  expect(useWorkspaceStore.getState().calendars).toEqual(calendars)
  expect(useWorkspaceStore.getState().eventCache).toEqual(eventCache)
})
