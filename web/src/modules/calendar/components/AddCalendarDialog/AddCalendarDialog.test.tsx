import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import { server } from "@/test/msw"
import { renderWithProviders } from "@/test/render"
import { useWorkspaceStore } from "../../store/calendarStore"
import { refreshAnswer } from "../../testing/refreshAnswer"
import { pointApiAtTestServer, TEST_API_URL } from "../../testing/serverFnStub"
import { createMemoryBackend } from "../../store/workspaceBackend"
import { openTestWorkspace } from "../../testing/workspace"
import type { AddCalendarTab } from "../../types"
import { AddCalendarDialog } from "./AddCalendarDialog"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const syncedCalendar = (
  token: string,
  name = "L3 Informatique",
  schoolName = "Université X",
) => ({
  calendar: { id: `srv-${token}`, token, name, schoolName },
  events: [
    {
      uid: "algo",
      title: "Algorithmique",
      startsAt: "2026-12-14T08:30:00.000Z",
      endsAt: "2026-12-14T10:00:00.000Z",
      type: "cm",
    },
  ],
})

const renderDialog = (initialTab: AddCalendarTab) => {
  const onAdded = vi.fn()
  const onClose = vi.fn()
  const onNewEvent = vi.fn()
  renderWithProviders(
    <AddCalendarDialog
      open
      initialTab={initialTab}
      onAdded={onAdded}
      onClose={onClose}
      onNewEvent={onNewEvent}
    />,
  )
  return { onAdded, onClose, onNewEvent, user: userEvent.setup() }
}

const openTestAccount = () =>
  openTestWorkspace({
    ...createMemoryBackend(),
    account: { leavesNoTrace: false, check: () => {} },
  })

beforeEach(async () => {
  await openTestWorkspace()
  pointApiAtTestServer()
})

describe("AddCalendarDialog — iCal link", () => {
  it("asks for a link before calling the API", async () => {
    const create = vi.fn()
    server.use(http.post(`${TEST_API_URL}/calendars`, create))
    const { user } = renderDialog("ical")

    await user.click(
      screen.getByRole("button", { name: "Importer le calendrier" }),
    )

    expect(
      await screen.findByText("Collez d’abord votre lien."),
    ).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
  })

  it("imports a valid link and saves it in the workspace", async () => {
    let createdBody: unknown = null
    server.use(
      http.post(`${TEST_API_URL}/calendars`, async ({ request }) => {
        createdBody = await request.json()
        return HttpResponse.json({ token: "newtoken123" })
      }),
      http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
        HttpResponse.json(
          refreshAnswer([syncedCalendar("newtoken123", "Mon L3", "")]),
        ),
      ),
    )
    const { user, onAdded, onClose } = renderDialog("ical")

    await user.type(
      screen.getByRole("textbox", { name: /Lien iCal/ }),
      "webcal://ent.example.com/cal.ics",
    )
    await user.type(
      screen.getByRole("textbox", { name: "Nom du calendrier" }),
      "Mon L3",
    )
    await user.click(screen.getByRole("radio", { name: "Couleur 2" }))
    await user.click(
      screen.getByRole("button", { name: "Importer le calendrier" }),
    )

    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1))
    expect(onClose).toHaveBeenCalled()
    expect(createdBody).toMatchObject({
      url: "https://ent.example.com/cal.ics",
      name: "Mon L3",
      schoolName: "",
    })
    expect(createdBody).not.toHaveProperty("schoolId")
    const { calendars, eventCache } = useWorkspaceStore.getState()
    expect(calendars).toHaveLength(1)
    expect(calendars[0]).toMatchObject({
      token: "newtoken123",
      name: "Mon L3",
      color: "#3B82F6",
    })
    expect(calendars[0]).not.toHaveProperty("schoolName")
    expect(eventCache.newtoken123?.events).toHaveLength(1)
  })

  it("keeps the typed name out of the shared calendar, in an account", async () => {
    await openTestAccount()
    const created = vi.fn()
    server.use(
      http.post(`${TEST_API_URL}/calendars`, async ({ request }) => {
        created(await request.json())
        return HttpResponse.json({ token: "newtoken123" })
      }),
      http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
        HttpResponse.json(refreshAnswer([syncedCalendar("newtoken123")])),
      ),
    )
    const { user, onAdded } = renderDialog("ical")
    await user.type(
      screen.getByRole("textbox", { name: /Lien iCal/ }),
      "https://ent.example.com/cal.ics",
    )
    await user.type(
      screen.getByRole("textbox", { name: "Nom du calendrier" }),
      "Mon L3",
    )
    await user.click(
      screen.getByRole("button", { name: "Importer le calendrier" }),
    )

    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1))
    expect(created).toHaveBeenCalledExactlyOnceWith(
      expect.not.objectContaining({ name: expect.anything() as unknown }),
    )
    expect(useWorkspaceStore.getState().calendars[0]).toMatchObject({
      token: "newtoken123",
      name: "Mon L3",
    })
  })

  it("stays open, with what was typed, when the browser cannot save", async () => {
    vi.spyOn(console, "error").mockReturnValue()
    const backend = createMemoryBackend()
    await openTestWorkspace(backend)
    backend.transaction = () =>
      Promise.reject(new DOMException("full", "QuotaExceededError"))
    server.use(
      http.post(`${TEST_API_URL}/calendars`, () =>
        HttpResponse.json({ token: "newtoken123" }),
      ),
      http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
        HttpResponse.json(refreshAnswer([])),
      ),
    )
    const { user, onAdded, onClose } = renderDialog("ical")
    const link = screen.getByRole("textbox", { name: /Lien iCal/ })
    await user.type(link, "https://ent.example.com/cal.ics")
    await user.click(
      screen.getByRole("button", { name: "Importer le calendrier" }),
    )

    await waitFor(() =>
      expect(useWorkspaceStore.getState().failure).toEqual({ reason: "full" }),
    )
    expect(onAdded).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(link).toHaveValue("https://ent.example.com/cal.ics")
    expect(useWorkspaceStore.getState().calendars).toEqual([])
  })

  it("shows the API failure in an alert", async () => {
    server.use(
      http.post(`${TEST_API_URL}/calendars`, () =>
        HttpResponse.json({ message: "bad" }, { status: 422 }),
      ),
    )
    const { user, onAdded } = renderDialog("ical")

    await user.type(
      screen.getByRole("textbox", { name: /Lien iCal/ }),
      "https://ent.example.com/cal.ics",
    )
    await user.click(
      screen.getByRole("button", { name: "Importer le calendrier" }),
    )

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /n'a pas pu être importé/,
    )
    expect(onAdded).not.toHaveBeenCalled()
    expect(useWorkspaceStore.getState().calendars).toEqual([])
  })
})

describe("AddCalendarDialog tabs", () => {
  it.each(["", "a b", "../calendars"])(
    "saves nothing when the server gives the calendar the token %j",
    async (token) => {
      server.use(
        http.post(`${TEST_API_URL}/calendars`, () =>
          HttpResponse.json({ token }),
        ),
      )
      const { user, onAdded } = renderDialog("ical")
      await user.type(
        screen.getByRole("textbox", { name: /Lien iCal/ }),
        "https://ent.example.com/cal.ics",
      )
      await user.click(
        screen.getByRole("button", { name: "Importer le calendrier" }),
      )

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Impossible d'importer ce calendrier pour le moment.",
      )
      expect(onAdded).not.toHaveBeenCalled()
      expect(useWorkspaceStore.getState().calendars).toEqual([])
    },
  )

  it("offers only school and iCal tabs with no shared link tab", () => {
    renderDialog("school")
    const tabs = screen.getAllByRole("tab")
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "Établissement",
      "Lien iCal",
    ])
    expect(
      screen.queryByRole("tab", { name: /Lien partagé/i }),
    ).not.toBeInTheDocument()
  })
})

describe("AddCalendarDialog — school", () => {
  const pickGroup = async (text: string) => {
    const sent = { ical: null as unknown, calendar: null as unknown }
    server.use(
      http.get(`${TEST_API_URL}/schools`, () =>
        HttpResponse.json({
          schools: [
            {
              id: "univ-x",
              code: "UX",
              name: "Université X",
              imageUrl: "",
              visible: true,
              assistant: { slug: "ade" },
              exportGuide: { providerSlug: "ade" },
            },
          ],
        }),
      ),
      http.get(`${TEST_API_URL}/schools/univ-x/school-group`, () =>
        HttpResponse.json({
          groups: [
            {
              text: "L3",
              value: "l3",
              children: [{ text, value: "td1", children: [] }],
            },
          ],
        }),
      ),
      http.post(
        `${TEST_API_URL}/schools/univ-x/school-group/ical`,
        async ({ request }) => {
          sent.ical = await request.json()
          return HttpResponse.json({ url: "https://ent.example.com/td1.ics" })
        },
      ),
      http.post(`${TEST_API_URL}/calendars`, async ({ request }) => {
        sent.calendar = await request.json()
        return HttpResponse.json({ token: "grouptoken1" })
      }),
      http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
        HttpResponse.json(
          refreshAnswer([syncedCalendar("grouptoken1", "TD 1")]),
        ),
      ),
    )
    const { user, onAdded } = renderDialog("school")

    await user.click(
      await screen.findByRole("button", { name: /Université X/ }),
    )
    const groups = await screen.findByRole("list", { name: "Groupes" })
    await user.click(
      within(groups).getByRole("checkbox", { name: new RegExp(text, "u") }),
    )
    return { user, onAdded, sent }
  }

  const importGroup = async (text: string) => {
    const { user, onAdded, sent } = await pickGroup(text)
    await user.click(screen.getByRole("button", { name: "Importer ce groupe" }))
    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1))
    return sent
  }

  it("imports the groups picked in a school's list", async () => {
    const sent = await importGroup("TD 1")
    expect(sent.ical).toEqual({ groups: ["td1"] })
    expect(useWorkspaceStore.getState().calendars[0]).toMatchObject({
      token: "grouptoken1",
      name: "TD 1",
      schoolId: "univ-x",
      schoolName: "Université X",
    })
  })

  it("offers other groups when the picked ones have no classes", async () => {
    const { user, onAdded } = await pickGroup("TD 1")
    server.use(
      http.post(
        `${TEST_API_URL}/calendars`,
        () =>
          HttpResponse.json(
            {
              message: "failed",
              importFailure: {
                reason: "no_classes",
                software: "ade",
                linkPage: null,
              },
            },
            { status: 422 },
          ),
        { once: true },
      ),
    )
    await user.click(screen.getByRole("button", { name: "Importer ce groupe" }))
    await screen.findByRole("dialog", {
      name: "Nous n’avons trouvé aucun cours pour ce choix",
    })
    expect(screen.queryByText("Vous avez collé")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Changer de groupes" }))
    expect(screen.getByRole("checkbox", { name: /TD 1/ })).toBeChecked()
    await user.click(screen.getByRole("button", { name: "Importer ce groupe" }))
    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1))
  })

  it("keeps the name out of the shared calendar, in an account", async () => {
    await openTestAccount()
    const sent = await importGroup("TD 1")
    expect(sent.calendar).toMatchObject({ schoolId: "univ-x" })
    expect(sent.calendar).not.toHaveProperty("name")
    expect(useWorkspaceStore.getState().calendars[0]).toMatchObject({
      token: "grouptoken1",
      name: "TD 1",
    })
  })

  it("names the calendar after its groups without cutting an emoji", async () => {
    const start = "a".repeat(CALENDAR_NAME_MAX_LENGTH - 1)
    const sent = await importGroup(`${start}🧪 TD`)
    expect(sent.calendar).toMatchObject({ name: start })
  })
})
