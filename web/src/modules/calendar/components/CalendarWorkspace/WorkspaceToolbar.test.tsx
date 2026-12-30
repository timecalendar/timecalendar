import { onlineManager } from "@tanstack/react-query"
import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { delay, http, HttpResponse } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test/msw"
import { renderWithProviders } from "@/test/render"
import type { TimetableNavigation } from "../../business/useTimetableNavigation"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import type { WorkspaceBackend } from "../../store/workspaceBackend"
import { applySyncResults } from "../../store/workspaceEdits"
import { writeWorkspace } from "../../store/workspaceWriter"
import { refreshAnswer } from "../../testing/refreshAnswer"
import { pointApiAtTestServer, TEST_API_URL } from "../../testing/serverFnStub"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../../testing/workspace"
import { WorkspaceToolbar } from "./WorkspaceToolbar"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const START = Date.parse("2026-12-14T07:00:00.000Z")
const TOKEN = "token-one"

const navigation = {
  title: "Décembre 2026",
  previous: vi.fn(),
  next: vi.fn(),
  today: vi.fn(),
} as unknown as TimetableNavigation

/** The bodies of every request the server received. */
let requestBodies: Array<{ tokens: string[] }> = []
/** The X-Sync-Mode header of every request the server received. */
let requestModes: Array<string | null> = []
/** The tokens of every request the server received. */
let requests: string[][] = []
let serverDown = false
let responseDelay = 0
let visibility: DocumentVisibilityState = "visible"

const synced = (token: string) => makeSynced(token, token)

let backend: WorkspaceBackend

function Page({ sidebarOpen = true }) {
  return (
    <WorkspaceToolbar
      hasTimetable
      mobile={false}
      view="week"
      sidebarOpen={sidebarOpen}
      navigation={navigation}
      onToggleSidebar={vi.fn()}
      onChangeView={vi.fn()}
      onShowShortcuts={vi.fn()}
      onSearch={vi.fn()}
      onNewEvent={vi.fn()}
    />
  )
}

const store = () => useWorkspaceStore.getState()
const setMinute = (minute: number) => vi.setSystemTime(START + minute * 60_000)

const setVisibility = (state: DocumentVisibilityState) => {
  visibility = state
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
}

/** Leaves the tab, then shows it again at `minute` and lets requests start. */
const returnAt = async (minute: number) => {
  await act(async () => {
    setVisibility("hidden")
    setMinute(minute)
    setVisibility("visible")
    await delay(50)
  })
}

const settled = () =>
  waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Actualisation…" }),
    ).not.toBeInTheDocument(),
  )

const findFailure = () =>
  // React Query tries a failing request a second time after one second.
  screen.findByRole(
    "button",
    { name: "Échec de l’actualisation. Cliquez pour réessayer." },
    { timeout: 4000 },
  )

/** Opens the page; its first load sends one request. */
const openPage = async () => {
  renderWithProviders(<Page />, { route: "/" })
  await screen.findByRole("banner")
  if (store().calendars.length > 0) {
    await waitFor(() => expect(requests).toHaveLength(1))
  }
  await settled()
}

const importSecondCalendar = () =>
  act(() =>
    workspaceActions.addCalendar(
      { token: "token-two", name: "TD" },
      { result: synced("token-two"), syncedAt: new Date().toISOString() },
    ),
  )

beforeEach(async () => {
  // Only the date is false: a request keeps its real timers, and React Query's
  // 15-minute timer never fires.
  vi.useFakeTimers({ toFake: ["Date"], now: START })
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  )
  backend = await openTestWorkspace()
  pointApiAtTestServer()
  requests = []
  requestBodies = []
  requestModes = []
  serverDown = false
  responseDelay = 0
  visibility = "visible"
  server.use(
    http.post(`${TEST_API_URL}/v1/calendars/sync`, async ({ request }) => {
      const body = (await request.json()) as { tokens: string[] }
      requestBodies.push(body)
      requestModes.push(request.headers.get("x-sync-mode"))
      requests.push(body.tokens)
      await delay(responseDelay)
      if (serverDown) return new HttpResponse(null, { status: 503 })
      return HttpResponse.json(refreshAnswer(body.tokens.map(synced)))
    }),
  )
  await workspaceActions.addCalendar({ token: TOKEN, name: "L3" })
})

afterEach(() => {
  onlineManager.setOnline(true)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

// A failed request waits for its real second try, which a busy machine slows.
vi.setConfig({ testTimeout: 20_000 })

describe("WorkspaceToolbar: coming back to the tab", () => {
  it("sends nothing after 14 minutes and one request after 15", async () => {
    await openPage()
    await returnAt(14)
    expect(requests).toHaveLength(1)
    await returnAt(15)
    expect(requests).toHaveLength(2)
    expect(
      await screen.findByRole("button", { name: /^Actualisé à / }),
    ).toBeVisible()
  })

  it("retries a failure 5 minutes later, and keeps the timetable", async () => {
    await openPage()
    serverDown = true
    await returnAt(15)
    expect(await findFailure()).toBeVisible()
    expect(requests).toHaveLength(3)
    expect(store().calendars).toHaveLength(1)
    expect(store().eventCache[TOKEN]).toBeDefined()

    serverDown = false
    await returnAt(19)
    expect(requests).toHaveLength(3)
    await returnAt(20)
    expect(requests).toHaveLength(4)
  })

  it("counts a manual refresh", async () => {
    await openPage()
    setMinute(14)
    await userEvent.click(screen.getByRole("button", { name: /^Actualisé à / }))
    await waitFor(() => expect(requests).toHaveLength(2))
    await settled()
    await returnAt(28)
    expect(requests).toHaveLength(2)
    await returnAt(29)
    expect(requests).toHaveLength(3)
    expect(requestBodies).toEqual([
      { tokens: [TOKEN] },
      { tokens: [TOKEN] },
      { tokens: [TOKEN] },
    ])
    expect(requestModes).toEqual(["swr", null, "swr"])
  })

  it("forgets a failure after a success, even when the clock went back", async () => {
    await openPage()
    serverDown = true
    await returnAt(60)
    await findFailure()
    serverDown = false
    const sent = requests.length
    // The clock is put right: the success is dated one minute before the failure.
    setMinute(59)
    await userEvent.click(screen.getByRole("button", { name: /^Échec/ }))
    await waitFor(() => expect(requests).toHaveLength(sent + 1))
    await settled()
    await returnAt(66)
    expect(requests).toHaveLength(sent + 1)
  })

  it("counts an import, which refreshes every calendar", async () => {
    await openPage()
    setMinute(20)
    await importSecondCalendar()
    await waitFor(() =>
      expect(requests).toEqual([[TOKEN], [TOKEN, "token-two"]]),
    )
    await settled()
    await returnAt(21)
    expect(requests).toHaveLength(2)
  })

  it("does not take the import of one calendar for a success of the others", async () => {
    await openPage()
    serverDown = true
    setMinute(20)
    await importSecondCalendar()
    await findFailure()
    const sent = requests.length
    serverDown = false
    await returnAt(25)
    expect(requests).toHaveLength(sent + 1)
  })

  it("does not send a second request while one is running", async () => {
    await openPage()
    responseDelay = 200
    await returnAt(15)
    await returnAt(16)
    expect(requests).toHaveLength(2)
    await settled()
    expect(requests).toHaveLength(2)
  })

  it("counts a success of another tab", async () => {
    await openPage()
    setMinute(16)
    await act(async () => {
      setVisibility("hidden")
      await writeWorkspace(
        backend,
        applySyncResults([synced(TOKEN)], new Date().toISOString()),
      )
    })
    await returnAt(17)
    expect(requests).toHaveLength(1)
    await returnAt(31)
    expect(requests).toHaveLength(2)
  })

  it("asks again when the page is opened again", async () => {
    await workspaceActions.applySyncResults(
      [synced(TOKEN)],
      new Date().toISOString(),
    )
    setMinute(1)
    await openPage()
    expect(requests).toHaveLength(1)
  })

  it("sends nothing without a calendar", async () => {
    await openTestWorkspace()
    await openPage()
    await returnAt(60)
    expect(requests).toHaveLength(0)
  })

  it("waits for the network when the student comes back offline", async () => {
    await openPage()
    onlineManager.setOnline(false)
    await returnAt(15)
    await returnAt(17)
    expect(requests).toHaveLength(1)
    // No error: the saved timetable and its time stay.
    expect(screen.getByRole("button", { name: /^Actualisé à / })).toBeVisible()
    act(() => onlineManager.setOnline(true))
    await waitFor(() => expect(requests).toHaveLength(2))
    await settled()
    expect(requests).toHaveLength(2)
  })

  it.each([
    [4, 1],
    [6, 2],
  ])(
    "network back %i minutes after a success: %i request(s) in all",
    async (minute, expected) => {
      await openPage()
      setMinute(minute)
      await act(async () => {
        onlineManager.setOnline(false)
        onlineManager.setOnline(true)
        await delay(50)
      })
      expect(requests).toHaveLength(expected)
    },
  )
})

it("says that a calendar is missing while the panel that tells it is closed", async () => {
  await workspaceActions.applySyncResults([], new Date().toISOString(), [TOKEN])
  server.use(
    http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
      HttpResponse.json(refreshAnswer([], [TOKEN])),
    ),
  )
  const label = /^Afficher le panneau latéral \(un calendrier/
  renderWithProviders(<Page sidebarOpen={false} />, { route: "/" })
  expect(await screen.findByRole("button", { name: label })).toBeVisible()
  await settled()
})

describe("WorkspaceToolbar: its menu", () => {
  it("has only items a student can choose", async () => {
    await openPage()
    await userEvent.click(screen.getByRole("button", { name: "Menu" }))
    const menu = within(await screen.findByRole("menu"))
    expect(menu.getAllByRole("menuitemradio")).toHaveLength(3)
    expect(menu.queryAllByRole("listitem")).toEqual([])
  })
})

describe("WorkspaceToolbar: conditional ETag 304 sync", () => {
  it("skips IndexedDB rewrite on 304 and fetches full payload when ETag changes or local cache is missing", async () => {
    let currentEtag = '"etag-v1"'
    let currentTitle = "Algo v1"
    const seenHeaders: (string | null)[] = []

    server.use(
      http.post(`${TEST_API_URL}/v1/calendars/sync`, async ({ request }) => {
        const { tokens } = (await request.json()) as { tokens: string[] }
        requests.push(tokens)
        const inm = request.headers.get("if-none-match")
        seenHeaders.push(inm)
        if (inm === currentEtag) {
          return new HttpResponse(null, {
            status: 304,
            headers: { ETag: currentEtag, "Cache-Control": "no-store" },
          })
        }
        return HttpResponse.json(
          {
            calendars: tokens.map((token) => ({
              calendar: {
                id: `cal-${token}`,
                token,
                name: currentTitle,
                schoolId: null,
                schoolName: null,
                lastUpdatedAt: "2026-12-14T07:00:00.000Z",
              },
              events: [
                {
                  uid: `ev-${currentEtag}`,
                  title: currentTitle,
                  startsAt: "2026-12-14T08:00:00.000Z",
                  endsAt: "2026-12-14T09:30:00.000Z",
                  allDay: false,
                  type: "class",
                  color: "#42A5F5",
                  groupColor: "#9C27B0",
                  location: null,
                  description: null,
                  teachers: [],
                  tags: [],
                  fields: {},
                },
              ],
            })),
            statuses: tokens.map((token) => ({ token, status: "found" })),
          },
          { headers: { ETag: currentEtag, "Cache-Control": "no-store" } },
        )
      }),
    )

    const applySpy = vi.spyOn(workspaceActions, "applySyncResults")
    await openPage()
    expect(applySpy).toHaveBeenCalledTimes(1)
    expect(store().eventCache[TOKEN]?.events[0]?.title).toBe("Algo v1")

    // 1. Unchanged reload -> sends If-None-Match, gets 304, skips applySyncResults (0 IDB writes)!
    setMinute(15)
    await userEvent.click(screen.getByRole("button", { name: /^Actualisé à / }))
    await waitFor(() => expect(requests).toHaveLength(2))
    await settled()
    expect(seenHeaders).toEqual([null, '"etag-v1"'])
    expect(applySpy).toHaveBeenCalledTimes(1)

    // 2. Server event edited -> ETag changes -> full 200 arrives and writes to store!
    currentEtag = '"etag-v2"'
    currentTitle = "Algo v2 (Edited)"
    setMinute(30)
    await userEvent.click(screen.getByRole("button", { name: /^Actualisé à / }))
    await waitFor(() => expect(requests).toHaveLength(3))
    await settled()
    expect(seenHeaders[2]).toBe('"etag-v1"')
    expect(applySpy).toHaveBeenCalledTimes(2)
    await waitFor(() =>
      expect(store().eventCache[TOKEN]?.events[0]?.title).toBe(
        "Algo v2 (Edited)",
      ),
    )

    // 3. Stale/missing local eventCache -> omits If-None-Match so full 200 always runs!
    useWorkspaceStore.setState({ eventCache: {} })
    setMinute(45)
    await userEvent.click(screen.getByRole("button", { name: /^Actualisé à / }))
    await waitFor(() => expect(requests).toHaveLength(4))
    await settled()
    expect(seenHeaders[3]).toBeNull()
    expect(applySpy).toHaveBeenCalledTimes(3)
  })

  it("does not store an unapplied ETag when a multi-tab stale-timestamp write is rejected", async () => {
    let releaseFirstResponse!: () => void
    const firstInFlight = new Promise<void>((resolve) => {
      releaseFirstResponse = resolve
    })
    const seenHeaders: (string | null)[] = []

    server.use(
      http.post(`${TEST_API_URL}/v1/calendars/sync`, async ({ request }) => {
        const { tokens } = (await request.json()) as { tokens: string[] }
        requests.push(tokens)
        const inm = request.headers.get("if-none-match")
        seenHeaders.push(inm)
        if (requests.length === 1) {
          await firstInFlight
        }
        if (inm === '"etag-v2"') {
          return new HttpResponse(null, {
            status: 304,
            headers: { ETag: '"etag-v2"', "Cache-Control": "no-store" },
          })
        }
        return HttpResponse.json(
          {
            calendars: tokens.map((token) => ({
              calendar: {
                id: `cal-${token}`,
                token,
                name: "Algo v2",
                schoolId: null,
                schoolName: null,
                lastUpdatedAt: "2026-12-14T07:05:00.000Z",
              },
              events: [
                {
                  uid: "ev-v2",
                  title: "Algo v2",
                  startsAt: "2026-12-14T08:00:00.000Z",
                  endsAt: "2026-12-14T09:30:00.000Z",
                  allDay: false,
                  type: "class",
                  color: "#42A5F5",
                  groupColor: "#9C27B0",
                  location: null,
                  description: null,
                  teachers: [],
                  tags: [],
                  fields: {},
                },
              ],
            })),
            statuses: tokens.map((token) => ({ token, status: "found" })),
          },
          { headers: { ETag: '"etag-v2"', "Cache-Control": "no-store" } },
        )
      }),
    )

    // Tab A opens at minute 0 and starts fetching V2 ("etag-v2").
    renderWithProviders(<Page />, { route: "/" })
    await screen.findByRole("banner")
    await waitFor(() => expect(requests).toHaveLength(1))

    // Before Tab A's response resolves, Tab B writes older V1 with a newer timestamp (minute 5).
    setMinute(5)
    await act(async () => {
      await writeWorkspace(
        backend,
        applySyncResults(
          [
            makeSynced(TOKEN, "Algo v1 (stale)", [
              makeEventData({
                uid: "ev-v1",
                title: "Algo v1 (stale)",
              }),
            ]),
          ],
          new Date().toISOString(),
        ),
      )
    })

    // Tab A's response with V2 ("etag-v2") now lands with syncedAt = minute 0.
    // Workspace rejects the write because minute 0 < minute 5, so V1 remains displayed.
    releaseFirstResponse()
    await settled()
    expect(store().eventCache[TOKEN]?.events[0]?.title).toBe("Algo v1 (stale)")

    // Next refresh at minute 20 MUST omit If-None-Match (unapplied "etag-v2" was not stored)
    // and apply the fresh 200 V2 payload to the workspace.
    setMinute(20)
    await userEvent.click(screen.getByRole("button", { name: /^Actualisé à / }))
    await waitFor(() => expect(requests).toHaveLength(2))
    await settled()
    expect(seenHeaders).toEqual([null, null])
    await waitFor(() =>
      expect(store().eventCache[TOKEN]?.events[0]?.title).toBe("Algo v2"),
    )

    // Subsequent refresh at minute 35 now reuses the applied "etag-v2" and gets 304.
    setMinute(35)
    await userEvent.click(screen.getByRole("button", { name: /^Actualisé à / }))
    await waitFor(() => expect(requests).toHaveLength(3))
    await settled()
    expect(seenHeaders[2]).toBe('"etag-v2"')
  })
})
