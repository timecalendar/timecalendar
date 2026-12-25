import { onlineManager, type QueryClient } from "@tanstack/react-query"
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { toast } from "sonner"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { i18n } from "@/lib/i18n"
import { server } from "@/test/msw"
import { createTestQueryClient, renderWithProviders } from "@/test/render"
import { CALENDAR_NAME_MAX_LENGTH } from "@timecalendar/client-core/limits"
import { calendarKeys } from "../../data/queries/calendars"
import {
  emptyWorkspace,
  useWorkspaceStore,
  workspaceActions,
} from "../../store/calendarStore"
import { createMemoryBackend } from "../../store/workspaceBackend"
import { pointApiAtTestServer, TEST_API_URL } from "../../testing/serverFnStub"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../../testing/workspace"
import { CalendarList } from "./CalendarList"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const TOKEN = "token-one"

const addCalendar = async (name = "L3 Info") => {
  const saved = await workspaceActions.addCalendar({ token: TOKEN, name })
  return saved!.value
}

function SavedCalendarList() {
  const calendars = useWorkspaceStore((state) => state.calendars)
  return (
    <CalendarList calendars={calendars} onAdd={vi.fn()} onAddAgain={vi.fn()} />
  )
}

const renderList = (queryClient = createTestQueryClient()) => {
  renderWithProviders(<SavedCalendarList />, { queryClient })
  return { user: userEvent.setup(), queryClient }
}

const openRenameSheet = async (
  user: ReturnType<typeof userEvent.setup>,
  calendarName = "L3 Info",
) => {
  await user.click(
    screen.getByRole("button", { name: `Options de ${calendarName}` }),
  )
  await user.click(screen.getByRole("menuitem", { name: "Renommer" }))
  return screen.findByRole("textbox", { name: "Nom" })
}

beforeEach(async () => {
  await openTestWorkspace()
  pointApiAtTestServer()
  vi.restoreAllMocks()
})

afterEach(() => {
  onlineManager.setOnline(true)
})

describe("CalendarList — renaming", () => {
  it("refuses a blank or over-long name without calling the backend", async () => {
    const patchSpy = vi.fn()
    server.use(http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, patchSpy))
    const overlong = "a".repeat(CALENDAR_NAME_MAX_LENGTH + 5)
    await addCalendar(overlong)
    const { user } = renderList()

    const field = await openRenameSheet(user, overlong)
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))
    expect(
      await screen.findByText(
        `${CALENDAR_NAME_MAX_LENGTH} caractères au maximum.`,
      ),
    ).toBeInTheDocument()

    await user.clear(field)
    await user.type(field, "   ")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))
    expect(
      await screen.findByText("Donnez un nom à ce calendrier."),
    ).toBeInTheDocument()

    expect(patchSpy).not.toHaveBeenCalled()
  })

  it("keeps what is typed when the calendar changes elsewhere", async () => {
    const { id } = await addCalendar()
    const { user } = renderList()
    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "My ye")
    await act(async () => {
      await workspaceActions.renameCalendar(id, "Elsewhere")
      await workspaceActions.removeCalendar(id)
    })
    expect(field).toBeInTheDocument()
    await user.type(field, "ar")
    expect(field).toHaveValue("My year")
  })

  it("shows pending state while saving, then persists the server-normalized name, updates sync cache and shows a toast", async () => {
    const toastSpy = vi.spyOn(toast, "success")
    let requestBody: unknown = null
    let resolvePatch: () => void = () => {}
    const patchReady = new Promise<void>((resolve) => {
      resolvePatch = resolve
    })

    server.use(
      http.patch(
        `${TEST_API_URL}/v1/calendars/${TOKEN}`,
        async ({ request }) => {
          requestBody = await request.json()
          await patchReady
          return HttpResponse.json({
            id: "srv-1",
            token: TOKEN,
            name: "Master 1 · Serveur",
          })
        },
      ),
    )

    const calendar = await addCalendar()
    const queryClient = createTestQueryClient()
    queryClient.setQueryData(calendarKeys.sync([TOKEN]), {
      calendars: [
        {
          calendar: {
            id: "srv-1",
            token: TOKEN,
            name: "L3 Info",
            schoolId: null,
            schoolName: null,
            lastUpdatedAt: null,
          },
          events: [],
        },
      ],
      missing: [],
      syncedAt: "2026-12-11T10:00:00.000Z",
    })
    const { user } = renderList(queryClient)

    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "  Master 1  ")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled()
      expect(screen.getByRole("button", { name: "Annuler" })).toBeDisabled()
      expect(field).toBeDisabled()
    })
    expect(
      screen.queryByRole("button", { name: "Fermer" }),
    ).not.toBeInTheDocument()
    // Store is not updated before the server confirms.
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("L3 Info")

    resolvePatch()

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Renommer le calendrier" }),
      ).not.toBeInTheDocument(),
    )
    expect(requestBody).toEqual({ name: "Master 1" })
    expect(useWorkspaceStore.getState().calendars[0]).toMatchObject({
      id: calendar.id,
      name: "Master 1 · Serveur",
    })
    expect(toastSpy).toHaveBeenCalledWith(
      "Calendrier renommé en « Master 1 · Serveur »",
    )
    expect(
      queryClient.getQueryData<{
        calendars: Array<{ calendar: { name: string } }>
      }>(calendarKeys.sync([TOKEN]))?.calendars[0]?.calendar.name,
    ).toBe("Master 1 · Serveur")
  })
})

describe("CalendarList — rename errors", () => {
  it("keeps the sheet open with an inline alert on failure, leaves the store unchanged, and succeeds on retry", async () => {
    let attempts = 0
    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () => {
        attempts += 1
        if (attempts === 1) {
          return HttpResponse.json({ message: "boom" }, { status: 500 })
        }
        return HttpResponse.json({
          id: "srv-1",
          token: TOKEN,
          name: "Master 1",
        })
      }),
    )

    const calendar = await addCalendar()
    const { user } = renderList()

    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "Master 1")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de renommer ce calendrier pour le moment. Réessayez plus tard.",
    )
    expect(
      screen.getByRole("dialog", { name: "Renommer le calendrier" }),
    ).toBeVisible()
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("L3 Info")
    expect(field).toHaveValue("Master 1")

    // Retry succeeds without re-typing.
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Renommer le calendrier" }),
      ).not.toBeInTheDocument(),
    )
    expect(attempts).toBe(2)
    expect(useWorkspaceStore.getState().calendars[0]).toMatchObject({
      id: calendar.id,
      name: "Master 1",
    })
  })

  it("clears a previous error when the sheet is cancelled and reopened", async () => {
    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.json({ message: "missing" }, { status: 404 }),
      ),
    )

    await addCalendar()
    const { user } = renderList()

    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "Master 1")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Calendrier introuvable.",
    )
    await user.click(screen.getByRole("button", { name: "Annuler" }))
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Renommer le calendrier" }),
      ).not.toBeInTheDocument(),
    )

    await openRenameSheet(user)
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("surfaces an inline error instead of trapping the user when saving offline", async () => {
    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () =>
        HttpResponse.error(),
      ),
    )

    await addCalendar()
    onlineManager.setOnline(false)
    const { user } = renderList()

    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "Master 1")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de renommer ce calendrier pour le moment. Réessayez plus tard.",
    )
    expect(screen.getByRole("button", { name: "Annuler" })).toBeEnabled()
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("L3 Info")
  })

  it("sends only one PATCH when two submit events fire back-to-back", async () => {
    let patchCount = 0
    let resolvePatch: () => void = () => {}
    const patchReady = new Promise<void>((resolve) => {
      resolvePatch = resolve
    })
    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, async () => {
        patchCount += 1
        await patchReady
        return HttpResponse.json({
          id: "srv-1",
          token: TOKEN,
          name: "Master 1",
        })
      }),
    )

    await addCalendar()
    const { user } = renderList()

    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "Master 1")

    const form = field.closest("form")
    expect(form).not.toBeNull()
    fireEvent.submit(form!)
    fireEvent.submit(form!)

    await waitFor(() => expect(patchCount).toBe(1))
    resolvePatch()

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Renommer le calendrier" }),
      ).not.toBeInTheDocument(),
    )
    expect(patchCount).toBe(1)
  })
})

describe("CalendarList: renaming on a page that cannot save", () => {
  it.each([
    ["blocked", { storage: "blocked" as const }, 1],
    ["out of date", { outdated: true }, 0],
  ])("says what the server knows when it is %s", async (_, page, sent) => {
    const success = vi.spyOn(toast, "success")
    const patched = vi.fn()
    server.use(
      http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () => {
        patched()
        return HttpResponse.json({ id: "srv-1", token: TOKEN, name: "M1" })
      }),
    )
    await addCalendar()
    const { user } = renderList()
    const field = await openRenameSheet(user)
    // It can happen while the name is typed.
    act(() => useWorkspaceStore.setState(page))
    await user.clear(field)
    await user.type(field, "M1")
    await user.click(screen.getByRole("button", { name: "Enregistrer" }))
    await waitFor(() =>
      expect(
        success.mock.calls.length +
          Number(useWorkspaceStore.getState().failure !== null),
      ).toBe(1),
    )
    expect(patched).toHaveBeenCalledTimes(sent)
    expect(success.mock.calls).toEqual(
      sent ? [["Calendrier renommé en « M1 »"]] : [],
    )
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe(
      sent ? "M1" : "L3 Info",
    )
  })
})

describe("CalendarList: renaming in an account", () => {
  it.each([
    ["online", true, false],
    ["offline", false, false],
    ["in a temporary session", true, true],
  ])(
    "keeps the name for the student and never tells the shared calendar, %s",
    async (_, isOnline, leavesNoTrace) => {
      const success = vi.spyOn(toast, "success")
      const patched = vi.fn()
      server.use(http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, patched))
      const backend = createMemoryBackend()
      const write = vi.spyOn(backend, "transaction")
      await openTestWorkspace({
        ...backend,
        account: { leavesNoTrace, check: () => {} },
      })
      await addCalendar()
      onlineManager.setOnline(isOnline)
      const { user } = renderList()
      const field = await openRenameSheet(user)
      write.mockClear()
      await user.clear(field)
      await user.type(field, "Mon année")
      await user.click(screen.getByRole("button", { name: "Enregistrer" }))

      await waitFor(() =>
        expect(success).toHaveBeenCalledWith(
          "Calendrier renommé en « Mon année »",
        ),
      )
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("Mon année")
      expect(write).toHaveBeenCalledOnce()
      expect(patched).not.toHaveBeenCalled()
    },
  )
})

describe("CalendarList: when an account refuses the name", () => {
  it("keeps the sheet open with its text, to save it again", async () => {
    const backend = createMemoryBackend()
    const write = vi.spyOn(backend, "transaction")
    await openTestWorkspace({
      ...backend,
      account: { leavesNoTrace: false, check: () => {} },
    })
    await addCalendar()
    const { user } = renderList()
    const field = await openRenameSheet(user)
    await user.clear(field)
    await user.type(field, "Mon année")
    const save = screen.getByRole("button", { name: "Enregistrer" })
    write.mockRejectedValue(new DOMException("Full", "QuotaExceededError"))
    await user.click(save)
    await waitFor(() =>
      expect(useWorkspaceStore.getState().failure?.reason).toBe("full"),
    )
    expect(field).toBeVisible()
    expect(field).toHaveValue("Mon année")
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("L3 Info")

    write.mockReset()
    await user.click(save)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(useWorkspaceStore.getState().calendars[0]?.name).toBe("Mon année")
  })
})

describe("CalendarList: when the page is emptied", () => {
  it.each(["form", "menu"])(
    "sends and saves no name, from the %s",
    async (from) => {
      const success = vi.spyOn(toast, "success")
      const patched = vi.fn()
      server.use(
        http.patch(`${TEST_API_URL}/v1/calendars/${TOKEN}`, () => {
          patched()
          return HttpResponse.json({ id: "srv-1", token: TOKEN, name: "M1" })
        }),
      )
      await addCalendar()
      const { user } = renderList()
      await user.click(
        screen.getByRole("button", { name: "Options de L3 Info" }),
      )
      if (from === "menu") act(emptyWorkspace)
      await user.click(screen.getByRole("menuitem", { name: "Renommer" }))
      const field = await screen.findByRole("textbox", { name: "Nom" })
      await user.clear(field)
      await user.type(field, "M1")
      if (from === "form") act(emptyWorkspace)
      await user.click(screen.getByRole("button", { name: "Enregistrer" }))

      await waitFor(() =>
        expect(useWorkspaceStore.getState().failure).toEqual({
          reason: "outdated",
        }),
      )
      expect(field).toHaveValue("M1")
      expect(patched).not.toHaveBeenCalled()
      expect(success).not.toHaveBeenCalled()
      expect(useWorkspaceStore.getState().calendars).toEqual([])
    },
  )
})

describe("CalendarList: visibility and menu", () => {
  it("toggles a calendar's visibility", async () => {
    await addCalendar()
    const { user } = renderList()

    await user.click(screen.getByRole("checkbox", { name: "Afficher L3 Info" }))

    expect(useWorkspaceStore.getState().calendars[0]?.visible).toBe(false)
  })

  it("changes a calendar's colour with the keyboard, and gives the focus back", async () => {
    await addCalendar()
    const { user } = renderList()

    const options = screen.getByRole("button", { name: "Options de L3 Info" })
    options.focus()
    await user.keyboard("{Enter}{ArrowDown}{Enter}")
    const sheet = await screen.findByRole("dialog", {
      name: "Couleur de « L3 Info »",
    })
    const colors = within(sheet).getByRole("radiogroup", { name: "Couleur" })
    const second = within(colors).getByRole("radio", { name: "Couleur 2" })
    within(colors).getByRole("radio", { name: "Couleur 1" }).focus()
    await user.keyboard("{ArrowRight}")
    expect(second).toHaveFocus()

    await waitFor(() => expect(second).toBeChecked())
    expect(useWorkspaceStore.getState().calendars[0]?.color).toBe("#3B82F6")
    await user.click(screen.getByRole("button", { name: "Terminé" }))
    await waitFor(() => expect(options).toHaveFocus())
  })

  it("does not claim that a removal is saved when it only lasts for the visit", async () => {
    const success = vi.spyOn(toast, "success")
    await addCalendar()
    useWorkspaceStore.setState({ storage: "blocked" })
    const { user } = renderList()
    await user.click(screen.getByRole("button", { name: "Options de L3 Info" }))
    await user.click(screen.getByRole("menuitem", { name: "Supprimer" }))
    const sheet = await screen.findByRole("dialog")
    await user.click(within(sheet).getByRole("button", { name: "Supprimer" }))
    await waitFor(() =>
      expect(success).toHaveBeenCalledWith(
        "Modification gardée jusqu’à la fermeture de la page.",
      ),
    )
  })

  it("says how many tasks lose their class before a calendar is removed", async () => {
    await addCalendar()
    const algo = makeEventData({ title: "Algo TD" })
    await workspaceActions.applySyncResults(
      [makeSynced(TOKEN, "L3 Info", [algo])],
      "2026-12-14T06:00:00.000Z",
    )
    for (const text of ["Lire", "Rendre le TP"])
      await workspaceActions.addTask({ ...algo, calendarId: TOKEN }, text)
    const { user } = renderList()
    await user.click(screen.getByRole("button", { name: "Options de L3 Info" }))
    await user.click(screen.getByRole("menuitem", { name: "Supprimer" }))
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "2 tâches liées à ses cours resteront dans « Tâches sans cours ».",
    )
  })

  it("does not expose a share link action in the calendar menu", async () => {
    await addCalendar()
    const { user } = renderList()

    await user.click(screen.getByRole("button", { name: "Options de L3 Info" }))

    expect(
      screen.getByRole("menuitem", { name: "Renommer" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("menuitem", { name: "Couleur" }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("menuitem", { name: "Supprimer" }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("menuitem", { name: /Copier le lien/i }),
    ).not.toBeInTheDocument()
  })
})

describe("CalendarList: the identifier of a calendar", () => {
  const SERVER_ID = "3b0c6f52-8a1d-4e97-b2c4-5d7e9f016a38"
  const TITLES = {
    fr: {
      options: "Options de L3 Info",
      line: "Identifiant du calendrier",
      title: "Identifiant de « L3 Info »",
      body: "TimeCalendar garde une copie de cet emploi du temps sur ses serveurs. Pour demander sa suppression, écrivez-nous à hello@timecalendar.app avec cet identifiant.",
      copy: "Copier l’identifiant",
      copied: "Identifiant copié",
      refused:
        "La copie n’a pas fonctionné. Sélectionnez l’identifiant pour le copier.",
      email: "Nous écrire",
      subject: "Supprimer la copie de mon emploi du temps",
      mail: `Identifiant du calendrier : ${SERVER_ID}`,
    },
    en: {
      options: "Options for L3 Info",
      line: "Calendar ID",
      title: "ID of “L3 Info”",
      body: "TimeCalendar keeps a copy of this timetable on its servers. To ask us to delete it, write to hello@timecalendar.app with this ID.",
      copy: "Copy the ID",
      copied: "ID copied",
      refused: "Copying did not work. Select the ID to copy it.",
      email: "Email us",
      subject: "Delete the copy of my timetable",
      mail: `Calendar ID: ${SERVER_ID}`,
    },
  }

  const refreshAnswer = (queryClient: QueryClient, token = TOKEN) => {
    const { calendar, events } = makeSynced(token, "L3 Info")
    queryClient.setQueryData(calendarKeys.sync([token]), {
      calendars: [{ calendar: { ...calendar, id: SERVER_ID }, events }],
      missing: [],
      syncedAt: "2026-12-14T06:00:00.000Z",
    })
  }

  const renderRefreshedList = () => {
    const queryClient = createTestQueryClient()
    refreshAnswer(queryClient)
    return renderList(queryClient)
  }

  afterEach(() => act(() => i18n.changeLanguage("fr")))

  it.each(["fr", "en"] as const)(
    "shows, copies and mails the server's id, in %s",
    async (language) => {
      const texts = TITLES[language]
      await act(() => i18n.changeLanguage(language))
      const success = vi.spyOn(toast, "success")
      const { id: localId } = await addCalendar()
      const { user } = renderRefreshedList()
      const writeText = vi.spyOn(navigator.clipboard, "writeText")

      await user.click(screen.getByRole("button", { name: texts.options }))
      const lines = screen.getAllByRole("menuitem")
      expect(lines.at(-2)).toHaveTextContent(texts.line)
      await user.click(lines.at(-2)!)
      const sheet = await screen.findByRole("dialog", { name: texts.title })
      expect(within(sheet).getByText(texts.body)).toBeVisible()
      expect(within(sheet).getByText(SERVER_ID)).toBeVisible()

      const link = within(sheet).getByRole("link", { name: texts.email })
      const mail = new URL(link.getAttribute("href")!)
      expect(mail.protocol + mail.pathname).toBe(
        "mailto:hello@timecalendar.app",
      )
      // Not `searchParams`, which reads "+" as a space: a mail app does not.
      expect(mail.search.slice(1).split("&").map(decodeURIComponent)).toEqual([
        `subject=${texts.subject}`,
        `body=${texts.mail}`,
      ])
      expect(mail.search).not.toMatch(/[\s+]/)

      await user.click(within(sheet).getByRole("button", { name: texts.copy }))
      await waitFor(() => expect(success).toHaveBeenCalledWith(texts.copied))
      expect(writeText.mock.calls).toEqual([[SERVER_ID]])

      expect(document.body.innerHTML).not.toContain(TOKEN)
      expect(document.body.innerHTML).not.toContain(localId)
    },
  )

  it.each(["fr", "en"] as const)(
    "says how to copy it when the browser refuses, in %s",
    async (language) => {
      const texts = TITLES[language]
      await act(() => i18n.changeLanguage(language))
      const error = vi.spyOn(toast, "error")
      await addCalendar()
      const { user } = renderRefreshedList()
      vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
        new DOMException("Refused", "NotAllowedError"),
      )
      await user.click(screen.getByRole("button", { name: texts.options }))
      await user.click(screen.getByRole("menuitem", { name: texts.line }))
      await user.click(await screen.findByRole("button", { name: texts.copy }))
      await waitFor(() => expect(error).toHaveBeenCalledWith(texts.refused))
      expect(screen.getByText(SERVER_ID)).toBeVisible()
    },
  )

  it("gives the focus back to the button of the menu", async () => {
    await addCalendar()
    const { user } = renderRefreshedList()
    const options = screen.getByRole("button", { name: "Options de L3 Info" })
    options.focus()
    await user.keyboard("{Enter}{ArrowDown}{ArrowDown}{Enter}")
    await screen.findByRole("dialog", { name: TITLES.fr.title })
    await user.keyboard("{Escape}")
    await waitFor(() => expect(options).toHaveFocus())
  })

  it.each([
    ["before the first answer of the server", null],
    ["when the answer is about another calendar", "token-two"],
  ])("has no line %s", async (_, answered) => {
    await addCalendar()
    const queryClient = createTestQueryClient()
    if (answered) refreshAnswer(queryClient, answered)
    const { user } = renderList(queryClient)
    await user.click(screen.getByRole("button", { name: "Options de L3 Info" }))
    expect(
      screen.getAllByRole("menuitem").map(({ textContent }) => textContent),
    ).toEqual(["Renommer", "Couleur", "Supprimer"])
  })

  it("closes when the page is emptied", async () => {
    await addCalendar()
    const { user } = renderRefreshedList()
    await user.click(screen.getByRole("button", { name: "Options de L3 Info" }))
    await user.click(screen.getByRole("menuitem", { name: TITLES.fr.line }))
    await screen.findByRole("dialog")
    act(emptyWorkspace)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })
})
