import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { ImportFailure } from "@timecalendar/client-core/import-recovery"
import { server } from "@/test/msw"
import { renderWithProviders } from "@/test/render"
import { useWorkspaceStore } from "../../store/calendarStore"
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

const importLink = async (link: string) => {
  const onAdded = vi.fn()
  const onClose = vi.fn()
  const onNewEvent = vi.fn()
  const user = userEvent.setup()
  renderWithProviders(
    <AddCalendarDialog
      open
      initialTab="ical"
      onAdded={onAdded}
      onClose={onClose}
      onNewEvent={onNewEvent}
    />,
  )
  await user.click(screen.getByRole("textbox", { name: /Lien iCal/ }))
  await user.paste(link)
  await user.type(
    screen.getByRole("textbox", { name: "Nom du calendrier" }),
    "Mon L3",
  )
  await user.click(screen.getByRole("radio", { name: "Couleur 2" }))
  await user.click(
    screen.getByRole("button", { name: "Importer le calendrier" }),
  )
  return { user, onAdded, onClose, onNewEvent }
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

  it("never shows a login code", async () => {
    answerWith(failure({ reason: "login_code" }))
    await importLink("cas:v1:invented-code")
    await screen.findByRole("dialog", { name: "Ce QR code ouvre votre compte" })
    expect(screen.queryByText("Vous avez collé")).not.toBeInTheDocument()
    expect(screen.queryByText(/invented-code/)).not.toBeInTheDocument()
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
