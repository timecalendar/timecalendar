import { onlineManager } from "@tanstack/react-query"
import { act, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ImportFailure } from "@timecalendar/client-core/import-recovery"
import { server } from "@/test/msw"
import { createTestQueryClient, renderWithProviders } from "@/test/render"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import { refreshAnswer } from "../../testing/refreshAnswer"
import { pointApiAtTestServer, TEST_API_URL } from "../../testing/serverFnStub"
import { openTestWorkspace } from "../../testing/workspace"
import { AddCalendarDialog } from "./AddCalendarDialog"

vi.mock(
  "@tanstack/react-start",
  () => import("@/modules/calendar/testing/serverFnStub"),
)

const PAGE = "https://ent.example.com/direct/index.jsp?data=secret"
const LINK = "https://ent.example.com/cal.ics"

const failure = (over: Partial<ImportFailure>): ImportFailure => ({
  reason: "unknown",
  software: null,
  linkPage: null,
  ...over,
})

/** The API answers the failures in order, then a calendar. */
const answerWith = (...failures: ImportFailure[]) => {
  const sent: Record<string, unknown>[] = []
  server.use(
    http.post(`${TEST_API_URL}/calendars`, async ({ request }) => {
      sent.push((await request.json()) as Record<string, unknown>)
      const next = failures.shift()
      return next
        ? HttpResponse.json(
            { message: "failed", importFailure: next },
            { status: 422 },
          )
        : HttpResponse.json({ token: "newtoken123" })
    }),
    http.post(`${TEST_API_URL}/v1/calendars/sync`, () =>
      HttpResponse.json(refreshAnswer([])),
    ),
  )
  return sent
}

const importLink = async (
  link: string,
  {
    name = "Mon L3",
    readFirst,
  }: {
    name?: string
    /** What the student does before the paste. */
    readFirst?: (user: ReturnType<typeof userEvent.setup>) => Promise<void>
  } = {},
) => {
  const onAdded = vi.fn()
  const onClose = vi.fn()
  const onNewEvent = vi.fn()
  const user = userEvent.setup()
  const queryClient = createTestQueryClient()
  const dialog = (open: boolean) => (
    <AddCalendarDialog
      open={open}
      initialTab="ical"
      onAdded={onAdded}
      onClose={onClose}
      onNewEvent={onNewEvent}
    />
  )
  const { rerender } = renderWithProviders(dialog(true), { queryClient })
  // It still fades away, with all that is in it.
  const close = () => rerender(dialog(false))
  await readFirst?.(user)
  await user.click(screen.getByRole("textbox", { name: /Lien iCal/ }))
  await user.paste(link)
  await user.type(
    screen.getByRole("textbox", { name: "Nom du calendrier" }),
    name,
  )
  await user.click(screen.getByRole("radio", { name: "Couleur 2" }))
  await user.click(
    screen.getByRole("button", { name: "Importer le calendrier" }),
  )
  return { user, onAdded, onClose, onNewEvent, close, queryClient }
}

const pasteNewLink = async (
  user: ReturnType<typeof userEvent.setup>,
  link: string,
) => {
  await user.click(await screen.findByRole("textbox", { name: "Nouveau lien" }))
  await user.paste(link)
}

const adePage = failure({
  reason: "ade_page_new",
  software: "ade_new",
  linkPage: "https://ent.example.com/portal/",
})

afterEach(() => {
  onlineManager.setOnline(true)
  vi.restoreAllMocks()
})

beforeEach(async () => {
  await openTestWorkspace()
  pointApiAtTestServer()
})

describe("the step after a link that gave no calendar", () => {
  it("says what was pasted and how to find the right link", async () => {
    answerWith(adePage)
    await importLink(PAGE)

    expect(
      await screen.findByRole("dialog", {
        name: "Ce lien ouvre une page, pas votre calendrier",
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByText("ent.example.com/direct/index.jsp…"),
    ).toBeInTheDocument()
    expect(screen.queryByText(/secret/)).not.toBeInTheDocument()
    expect(screen.getAllByRole("listitem")).toHaveLength(3)
    expect(
      screen.getByRole("img", { name: /le bouton «.Copier le lien.»/u }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Ouvrir mon emploi du temps" }),
    ).toHaveAttribute("href", "https://ent.example.com/portal/")
  })

  it("moves the focus to the explanation", async () => {
    answerWith(adePage)
    await importLink(PAGE)
    expect(
      await screen.findByRole("group", {
        name: "Ce lien ouvre une page, pas votre calendrier",
      }),
    ).toHaveFocus()
  })

  it("imports the new link as soon as it is pasted, with the same name and colour", async () => {
    const sent = answerWith(adePage)
    const { user, onAdded, onClose } = await importLink(PAGE)
    await pasteNewLink(user, LINK)

    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1))
    expect(onClose).toHaveBeenCalled()
    expect(sent[0]).not.toHaveProperty("firstFailure")
    expect(sent[1]).toMatchObject({
      url: LINK,
      name: "Mon L3",
      firstFailure: "ade_page_new",
    })
    expect(useWorkspaceStore.getState().calendars[0]).toMatchObject({
      token: "newtoken123",
      name: "Mon L3",
      color: "#3B82F6",
    })
  })

  it("reads the link from the clipboard with one button", async () => {
    const sent = answerWith(adePage)
    const { user, onAdded } = await importLink(PAGE)
    const button = await screen.findByRole("button", { name: "Coller le lien" })
    await navigator.clipboard.writeText(LINK)
    await user.click(button)

    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1))
    expect(sent[1]).toMatchObject({ url: LINK })
  })

  it("keeps counting from the first failure of the import", async () => {
    const sent = answerWith(adePage, failure({ reason: "no_classes" }))
    const { user, onAdded } = await importLink(PAGE)
    await pasteNewLink(user, `${LINK}?1`)
    await screen.findByRole("dialog", {
      name: "Ce lien ne contient aucun cours",
    })
    await pasteNewLink(user, LINK)

    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1))
    expect(sent[2]).toMatchObject({ firstFailure: "ade_page_new" })
  })

  it("does not send the same link again", async () => {
    const sent = answerWith(adePage)
    const { user } = await importLink(PAGE)
    await pasteNewLink(user, ` ${PAGE} `)

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "C’est le lien qui vient d’échouer. Collez le nouveau.",
    )
    expect(sent).toHaveLength(1)
  })

  it("says so when another link has the same problem", async () => {
    answerWith(adePage, adePage)
    const { user } = await importLink(PAGE)
    await pasteNewLink(user, "https://ent.example.com/portal/other")
    expect(
      await screen.findByText(/le même problème que le précédent/),
    ).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: "Nouveau lien" })).toHaveValue(
      "",
    )
  })

  it("asks which screen looks like theirs when the link does not tell", async () => {
    answerWith(failure({ reason: "nothing_selected" }))
    const { user } = await importLink(LINK)
    const choices = await screen.findByRole("group", {
      name: /Quel écran ressemble au vôtre/,
    })
    expect(choices).not.toHaveTextContent(/ADE/)
    await user.click(
      screen.getByRole("button", { name: "Dossiers à gauche, icônes en bas" }),
    )
    expect(screen.getByText(/ouvrez l’export en bas/)).toBeInTheDocument()

    await user.click(
      screen.getByRole("button", { name: "Mon écran est différent" }),
    )
    expect(
      screen.getByRole("button", { name: "Un autre site" }),
    ).toBeInTheDocument()
  })

  it("goes back to the form with what was typed", async () => {
    answerWith(adePage)
    const { user } = await importLink(PAGE)
    await user.click(await screen.findByRole("button", { name: "sheet.back" }))
    expect(screen.getByRole("textbox", { name: /Lien iCal/ })).toHaveValue(PAGE)
    expect(
      screen.getByRole("textbox", { name: "Nom du calendrier" }),
    ).toHaveValue("Mon L3")
  })
})

describe("a repair that does not go straight", () => {
  it("starts the next explanation at the top", async () => {
    answerWith(adePage, failure({ reason: "no_classes" }))
    const { user } = await importLink(PAGE)
    const sheet = await screen.findByRole("dialog", { name: /ouvre une page/ })
    sheet.scrollTop = 400
    await pasteNewLink(user, LINK)
    await screen.findByRole("dialog", { name: /ne contient aucun cours/ })
    expect(sheet.scrollTop).toBe(0)
  })

  it("changes the steps when the next link shows another site", async () => {
    const empty = (software: string) =>
      failure({ reason: "no_classes", software })
    answerWith(empty("ade_new"), empty("celcat"))
    const { user } = await importLink(LINK)
    await screen.findByRole("img", { name: /Copier le lien/ })
    await pasteNewLink(user, `${LINK}?other`)
    expect(
      await screen.findByRole("img", { name: /^Celcat/ }),
    ).toBeInTheDocument()
  })

  it("keeps the screen picked before the paste, then between two mistakes", async () => {
    answerWith(
      failure({ reason: "no_classes", software: "ade" }),
      failure({ reason: "cut_link", software: "ade" }),
      adePage,
      failure({ reason: "no_classes", software: "ade" }),
    )
    const { user } = await importLink(LINK, {
      readFirst: async (student) => {
        await student.click(
          screen.getByRole("button", { name: "Où trouver le bon lien" }),
        )
        await student.click(
          await screen.findByRole("button", {
            name: /Cases à cocher à gauche/,
          }),
        )
      },
    })
    const step = await screen.findByRole("group", {
      name: /ne contient aucun cours/,
    })
    expect(
      within(step).getByRole("img", { name: /Copier le lien/ }),
    ).toBeInTheDocument()

    // Another screen, picked in the step itself.
    await user.click(
      within(step).getByRole("button", { name: "Mon écran est différent" }),
    )
    await user.click(
      within(step).getByRole("button", { name: /Dossiers à gauche/ }),
    )
    await pasteNewLink(user, `${LINK}?other`)
    const cut = await screen.findByRole("group", {
      name: "Il manque la fin du lien",
    })
    expect(
      within(cut).getByRole("img", { name: /Générer URL/ }),
    ).toBeInTheDocument()

    // This one tells which screen it is. It stays after a link that does not.
    await pasteNewLink(user, PAGE)
    const page = await screen.findByRole("group", { name: /ouvre une page/ })
    expect(
      within(page).getByRole("img", { name: /Copier le lien/ }),
    ).toBeInTheDocument()
    await pasteNewLink(user, `${LINK}?third`)
    const empty = await screen.findByRole("group", {
      name: /ne contient aucun cours/,
    })
    expect(
      within(empty).getByRole("img", { name: /Copier le lien/ }),
    ).toBeInTheDocument()
  })

  it("drops the clipboard that comes once the student typed", async () => {
    const sent = answerWith(adePage)
    const { user } = await importLink(PAGE)
    const button = await screen.findByRole("button", { name: "Coller le lien" })
    let allow: (text: string) => void = () => {}
    vi.spyOn(navigator.clipboard, "readText").mockReturnValue(
      new Promise((resolve) => {
        allow = resolve
      }),
    )
    await user.click(button)
    expect(button).toBeDisabled()
    const field = screen.getByRole("textbox", { name: "Nouveau lien" })
    await user.type(field, "h")
    await act(() => Promise.resolve(allow(LINK)))
    expect(field).toHaveValue("h")
    expect(sent).toHaveLength(1)
  })

  it("drops the clipboard that comes once the student tries again", async () => {
    answerWith(failure({ reason: "school_not_answering" }))
    const { user } = await importLink(LINK)
    await user.click(
      await screen.findByRole("button", { name: "Coller un autre lien" }),
    )
    // The second answer never comes: the same step is still there.
    const sent: unknown[] = []
    server.use(
      http.post(`${TEST_API_URL}/calendars`, async ({ request }) => {
        sent.push(await request.json())
        await new Promise(() => {})
      }),
    )
    let allow: (text: string) => void = () => {}
    vi.spyOn(navigator.clipboard, "readText").mockReturnValue(
      new Promise((resolve) => {
        allow = resolve
      }),
    )
    await user.click(screen.getByRole("button", { name: "Coller le lien" }))
    await user.click(screen.getByRole("button", { name: "Réessayer" }))
    await waitFor(() => expect(sent).toHaveLength(1))
    await act(() => Promise.resolve(allow(`${LINK}?other`)))
    expect(screen.getByRole("textbox", { name: "Nouveau lien" })).toHaveValue(
      "",
    )
    expect(sent).toEqual([expect.objectContaining({ url: LINK })])
  })

  it("drops the clipboard that comes once the dialog closes", async () => {
    const sent = answerWith(adePage)
    const { user, close } = await importLink(PAGE)
    const button = await screen.findByRole("button", { name: "Coller le lien" })
    let allow: (text: string) => void = () => {}
    vi.spyOn(navigator.clipboard, "readText").mockReturnValue(
      new Promise((resolve) => {
        allow = resolve
      }),
    )
    await user.click(button)
    close()
    await act(() => Promise.resolve(allow(LINK)))
    expect(sent).toHaveLength(1)
  })

  it("goes to the field when the browser refuses the clipboard", async () => {
    answerWith(adePage)
    const { user } = await importLink(PAGE)
    vi.spyOn(navigator.clipboard, "readText").mockRejectedValue(new Error())
    await user.click(
      await screen.findByRole("button", { name: "Coller le lien" }),
    )
    expect(screen.getByRole("textbox", { name: "Nouveau lien" })).toHaveFocus()
  })

  it("keeps a private text of the clipboard on the device", async () => {
    const sent = answerWith(adePage)
    const { user } = await importLink(PAGE)
    const button = await screen.findByRole("button", { name: "Coller le lien" })
    await navigator.clipboard.writeText("On se voit à 18h ?")
    await user.click(button)
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Le texte copié n’est pas un lien.",
    )
    const field = screen.getByRole("textbox", { name: "Nouveau lien" })
    expect(field).toHaveValue("")

    // Pasted by hand, it waits in the field for the button.
    await user.click(field)
    await user.paste("On se voit à 18h ?")
    expect(field).toHaveValue("On se voit à 18h ?")
    expect(sent).toHaveLength(1)
  })

  it("can still try again after asking for another link", async () => {
    const sent = answerWith(failure({ reason: "school_not_answering" }))
    const { user, onAdded } = await importLink(LINK)
    await user.click(
      await screen.findByRole("button", { name: "Coller un autre lien" }),
    )
    expect(
      screen.getByRole("textbox", { name: "Nouveau lien" }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Réessayer" }))
    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1))
    expect(sent[1]).toMatchObject({ url: LINK })
  })

  it("counts the first failure after going back to the form too", async () => {
    const sent = answerWith(adePage)
    const { user, onAdded } = await importLink(PAGE)
    await user.click(await screen.findByRole("button", { name: "sheet.back" }))
    const field = screen.getByRole("textbox", { name: /Lien iCal/ })
    await user.clear(field)
    await user.click(field)
    await user.paste(LINK)
    await user.click(
      screen.getByRole("button", { name: "Importer le calendrier" }),
    )
    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1))
    expect(sent[1]).toMatchObject({ firstFailure: "ade_page_new" })
  })

  it("waits for the calendar to be saved, and says nothing once closed", async () => {
    answerWith(adePage)
    const { user, onAdded, onClose, close } = await importLink(PAGE)
    let finish = () => {}
    const { addCalendar } = workspaceActions
    vi.spyOn(workspaceActions, "addCalendar").mockImplementation(
      async (...args) => {
        await new Promise<void>((resolve) => {
          finish = resolve
        })
        return addCalendar(...args)
      },
    )
    await pasteNewLink(user, LINK)
    await waitFor(() => expect(workspaceActions.addCalendar).toHaveBeenCalled())
    expect(screen.getByRole("textbox", { name: "Nouveau lien" })).toBeDisabled()
    close()
    await act(() => Promise.resolve(finish()))
    await waitFor(() =>
      expect(useWorkspaceStore.getState().calendars).toHaveLength(1),
    )
    expect(onAdded).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it("fails at once without network, and sends nothing later", async () => {
    const sent = answerWith()
    onlineManager.setOnline(false)
    server.use(
      http.post(`${TEST_API_URL}/calendars`, () => HttpResponse.error()),
    )
    await importLink(LINK)
    expect(await screen.findByRole("alert")).toBeInTheDocument()
    expect(screen.getByRole("textbox", { name: /Lien iCal/ })).toHaveValue(LINK)
    expect(sent).toHaveLength(0)
  })

  it("never sends a login code, with or without network", async () => {
    const sent = answerWith()
    const { user } = await importLink("moodlemobile://token=invented")
    await screen.findByRole("dialog", { name: "Ce QR code ouvre votre compte" })
    expect(screen.queryByText(/invented/)).not.toBeInTheDocument()
    await pasteNewLink(user, "moodlemobile://token=other")
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Nouveau lien" })).toHaveValue(
        "",
      ),
    )
    await user.click(screen.getByRole("button", { name: "sheet.back" }))
    expect(screen.getByRole("textbox", { name: /Lien iCal/ })).toHaveValue("")
    expect(sent).toHaveLength(0)
  })

  it("saves nothing when the dialog closes before the answer", async () => {
    let answer = () => {}
    const { addCalendar } = workspaceActions
    const save = vi
      .spyOn(workspaceActions, "addCalendar")
      .mockImplementation(addCalendar)
    answerWith()
    server.use(
      http.post(`${TEST_API_URL}/calendars`, async () => {
        await new Promise<void>((resolve) => {
          answer = resolve
        })
        return HttpResponse.json({ token: "newtoken123" })
      }),
    )
    const { close, queryClient } = await importLink(LINK)
    // What is typed now would be lost.
    expect(
      screen.getByRole("textbox", { name: "Nom du calendrier" }),
    ).toHaveAttribute("readonly")
    expect(screen.getByRole("radio", { name: "Couleur 3" })).toBeDisabled()
    close()
    await waitFor(() => {
      answer()
      expect(queryClient.isMutating()).toBe(0)
    })
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(save).not.toHaveBeenCalled()
  })

  it("never shows or keeps a login code", async () => {
    answerWith(failure({ reason: "login_code" }))
    const { user, queryClient } = await importLink("cas:v1:invented-code")
    await screen.findByRole("dialog", { name: "Ce QR code ouvre votre compte" })
    expect(screen.queryByText("Vous avez collé")).not.toBeInTheDocument()
    expect(screen.queryByText(/invented-code/)).not.toBeInTheDocument()
    await waitFor(() =>
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0),
    )
    await user.click(screen.getByRole("button", { name: "sheet.back" }))
    expect(screen.getByRole("textbox", { name: /Lien iCal/ })).toHaveValue("")
    expect(
      screen.getByRole("textbox", { name: "Nom du calendrier" }),
    ).toHaveValue("Mon L3")
  })

  it("neither sends nor keeps a login code typed as the name", async () => {
    const sent = answerWith(adePage)
    const { user } = await importLink(PAGE, {
      name: "moodlemobile://token=invented",
    })
    await screen.findByRole("textbox", { name: "Nouveau lien" })
    expect(sent[0]).not.toHaveProperty("name")
    await user.click(screen.getByRole("button", { name: "sheet.back" }))
    expect(
      screen.getByRole("textbox", { name: "Nom du calendrier" }),
    ).toHaveValue("")
    expect(screen.getByRole("textbox", { name: /Lien iCal/ })).toHaveValue(PAGE)
  })

  it("tries the same link again in one click when the school is slow", async () => {
    const slow = failure({ reason: "school_not_answering" })
    const sent = answerWith(slow, slow)
    const { user, onAdded } = await importLink(LINK)
    await user.click(await screen.findByRole("button", { name: "Réessayer" }))
    expect(await screen.findByText(/Toujours pas de réponse/)).toBeVisible()
    await user.click(screen.getByRole("button", { name: "Réessayer" }))

    await waitFor(() => expect(onAdded).toHaveBeenCalledTimes(1))
    expect(sent.map(({ url }) => url)).toEqual([LINK, LINK, LINK])
  })

  it("offers what is left when only the school can repair its links", async () => {
    answerWith(failure({ reason: "school_only" }))
    const { user, onClose, onNewEvent } = await importLink(LINK)
    await user.click(
      await screen.findByRole("button", {
        name: /Copier un message pour mon établissement/,
      }),
    )
    expect(await navigator.clipboard.readText()).toMatch(/export iCalendar/)

    await user.click(
      screen.getByRole("button", { name: /Ajouter mes cours à la main/ }),
    )
    expect(onClose).toHaveBeenCalled()
    expect(onNewEvent).toHaveBeenCalled()
  })

  it("shows the message for the school when the browser cannot copy", async () => {
    answerWith(failure({ reason: "school_only" }), adePage)
    const { user } = await importLink(LINK)
    const copy = await screen.findByRole("button", {
      name: /Copier un message/,
    })
    vi.spyOn(navigator, "clipboard", "get").mockReturnValue(
      undefined as unknown as Clipboard,
    )
    await user.click(copy)
    expect(
      await screen.findByRole("textbox", { name: /Copier un message/ }),
    ).toHaveTextContent(/export iCalendar/)

    // It says nothing about the next link.
    await user.click(
      screen.getByRole("button", { name: "Essayer un autre lien" }),
    )
    await pasteNewLink(user, PAGE)
    await screen.findByRole("dialog", { name: /ouvre une page/ })
    expect(
      screen.queryByRole("textbox", { name: /Copier un message/ }),
    ).not.toBeInTheDocument()
  })
})
