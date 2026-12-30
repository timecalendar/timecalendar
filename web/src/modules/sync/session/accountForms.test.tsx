import "fake-indexeddb/auto"
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { server } from "@/test/msw"
import { renderWithProvidersAsync } from "@/test/render"
import { CalendarWorkspacePage } from "../../calendar/pages/CalendarWorkspacePage"
import { answerNothingOffered } from "../../calendar/testing/clientConfiguration"
import {
  closeWorkspace,
  openWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "../../calendar/store/calendarStore"
import { refreshAnswer } from "../../calendar/testing/refreshAnswer"
import {
  pointApiAtTestServer,
  TEST_API_URL,
} from "../../calendar/testing/serverFnStub"
import { makeEventData, makeSynced } from "../../calendar/testing/workspace"
import { installBrowserLocks } from "../testing/browserLocks"
import { join } from "../testing/memory"
import { emptyBrowser, openTab, signInBrowser, tellTabs } from "../testing/tabs"
import { useAccountSession } from "./accountSession"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)
// Only the calendar is on this page. The tests share its memory, and `openTab`
// loads the code again: an account that one test opened would come back in the
// next one, with screens that read another copy of its context.
vi.mock("@/modules/account/data/accountSource", () => ({
  openAccount: () => Promise.resolve(null),
}))

// They open the complete page, which is slow on a busy computer.
vi.setConfig({ testTimeout: 60_000 })

const TOKEN = "token-one-abc"
const user = userEvent.setup()
const state = () => useWorkspaceStore.getState()
/** The first one: the timetable is also in the side panel. */
const click = async (name: string | RegExp, role = "button") =>
  user.click((await screen.findAllByRole(role, { name }))[0]!)

async function openAccount() {
  signInBrowser("A")
  await openWorkspace()
  const { storage } = useAccountSession.getState().account!
  await join(storage)
  return storage
}

const addEvent = () =>
  workspaceActions.addPersonalEvent({
    title: "Dentiste",
    color: "#E91E63",
    time: {
      startsAt: new Date("2026-12-14T08:30:00.000Z"),
      endsAt: new Date("2026-12-14T09:00:00.000Z"),
    },
    location: "Centre-ville",
    description: null,
  })

/** What the calendar on the screens holds, without what changes by itself. */
const shownItems = () => {
  const { calendars, subjects, personalEvents, tasks } = state()
  return JSON.stringify({
    calendars: calendars.map(({ name }) => name),
    subjects,
    personalEvents,
    tasks,
  })
}

beforeEach(() => {
  installBrowserLocks()
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date("2026-12-14T08:00:00.000Z"),
  })
  pointApiAtTestServer()
  answerNothingOffered()
  window.__TIMECALENDAR_ENV__ = {
    ...window.__TIMECALENDAR_ENV__,
    VITE_ACCOUNT_SIGN_IN: "on",
  }
  server.use(
    http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
      HttpResponse.json(refreshAnswer([])),
    ),
  )
})
afterEach(async () => {
  cleanup()
  vi.useRealTimers()
  await closeWorkspace()
  await emptyBrowser()
})

it("keeps what is typed in the form of an event when the account sends another version", async () => {
  const storage = await openAccount()
  const event = await addEvent()
  await renderWithProvidersAsync(<CalendarWorkspacePage />, { route: "/app" })
  await click(/Dentiste/)
  await click("Modifier")
  const title = await screen.findByLabelText("Titre")
  fireEvent.change(title, { target: { value: "Orthodontiste" } })

  const { revision } = await storage.read([])
  await act(async () => {
    await storage.apply(
      [
        {
          do: "put",
          kind: "personalEvent",
          record: event!.value,
          fields: { title: "Médecin", location: "Hôpital" },
        },
      ],
      revision,
    )
    await vi.waitFor(() =>
      expect(state().personalEvents).toMatchObject([{ title: "Médecin" }]),
    )
  })
  expect(title).toHaveValue("Orthodontiste")

  await click("Enregistrer")
  await waitFor(() =>
    expect(state().personalEvents).toMatchObject([
      { title: "Orthodontiste", location: "Hôpital" },
    ]),
  )
  // Only what was typed is sent: the place stays as the account has it.
  expect((await storage.read([])).queue.at(-1)).toMatchObject({
    record: event!.value,
    action: "set",
    fields: ["title"],
  })
})

/** What opens each form, the field that is typed in, and its button. */
const FORMS: [string, () => Promise<void>, string, string][] = [
  ["of a new event", () => click("Nouvel événement"), "Titre", "Enregistrer"],
  [
    "of a calendar",
    async () => {
      await click("Options de Master MIAGE")
      await click("Renommer", "menuitem")
    },
    "Nom",
    "Enregistrer",
  ],
  [
    "of a subject",
    async () => {
      await click(/Couleurs & matières/)
      await screen.findByRole("dialog")
      await click(/^Réseaux/)
    },
    "Nom affiché",
    "Enregistrer",
  ],
  [
    "of a new task",
    async () => {
      await click(/Réseaux/)
      await click("Ajouter une tâche")
    },
    "Nouvelle tâche",
    "Ajouter la tâche",
  ],
]

it.each(FORMS)(
  "keeps the form %s open when its calendar goes to an account, and saves it nowhere",
  async (_name, openForm, label, submit) => {
    await openWorkspace()
    await workspaceActions.addCalendar(
      { token: TOKEN, name: "Master MIAGE" },
      {
        result: makeSynced(TOKEN, "Master MIAGE", [makeEventData()]),
        syncedAt: "2026-12-14T08:00:00.000Z",
      },
    )
    await renderWithProvidersAsync(<CalendarWorkspacePage />, { route: "/app" })
    await openForm()
    const field = await screen.findByLabelText(label)
    fireEvent.change(field, { target: { value: "Révisions" } })

    const before = shownItems()
    const other = await openTab()
    await other.signIn("A")
    await act(async () => {
      tellTabs()
      await vi.waitFor(() => expect(state().outdated).toBe(true))
    })
    await click(submit)

    await vi.waitFor(() =>
      expect(state().failure).toEqual({ reason: "outdated" }),
    )
    expect(field).toBeInTheDocument()
    expect(field).toHaveValue("Révisions")
    expect(shownItems()).toBe(before)
    await other.close()
  },
)
