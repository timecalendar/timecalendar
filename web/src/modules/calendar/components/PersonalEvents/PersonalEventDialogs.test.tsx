import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { EventFields } from "@timecalendar/client-core/events"
import { useRef } from "react"
import { toast } from "sonner"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import { useEventSelection } from "../../business/useEventSelection"
import { usePersonalEventForm } from "../../business/usePersonalEventForm"
import { useTaskEditing } from "../../business/useTaskEditing"
import { useWorkspaceEvents } from "../../business/useWorkspaceEvents"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import {
  createMemoryBackend,
  type WorkspaceBackend,
} from "../../store/workspaceBackend"
import {
  changePersonalEvent,
  removePersonalEvent,
} from "../../store/workspaceEdits"
import { writeWorkspace } from "../../store/workspaceWriter"
import { openTestWorkspace } from "../../testing/workspace"
import { PersonalEventDialogs } from "./PersonalEventDialogs"

const goTo = vi.fn()

/** A list in place of the timetable. */
function Page() {
  const taskEditing = useTaskEditing()
  const { events, tasks } = useWorkspaceEvents(taskEditing.edited)
  const selection = useEventSelection(events, goTo)
  const form = usePersonalEventForm()
  const mainRef = useRef<HTMLElement>(null)
  return (
    <main ref={mainRef} tabIndex={-1}>
      <button onClick={() => form.openNew(new Date(2027, 0, 11))}>new</button>
      {events.once.map((event) => (
        <button key={event.key} onClick={() => selection.openEvent(event)}>
          {`open ${event.title}`}
        </button>
      ))}
      <PersonalEventDialogs
        events={events}
        selection={selection}
        form={form}
        onPlaced={goTo}
        mainRef={mainRef}
        tasks={tasks}
        taskEditing={taskEditing}
      />
    </main>
  )
}

const fields: EventFields = {
  title: "Dentiste",
  color: "#E91E63",
  time: {
    startsAt: new Date(2026, 11, 14, 9, 30),
    endsAt: new Date(2026, 11, 14, 10, 0),
  },
  location: "Centre-ville",
  description: null,
}

let otherTab: WorkspaceBackend
const rows = () => useWorkspaceStore.getState().personalEvents
const click = async (name: string) =>
  userEvent.click(await screen.findByRole("button", { name }))
const set = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const value = (label: string) =>
  screen.getByLabelText<HTMLInputElement>(label).value
const localTimes = () =>
  rows().map(({ time }) => [new Date(time.start), new Date(time.end)])

const openExisting = async () => {
  const saved = await workspaceActions.addPersonalEvent(fields)
  renderWithProviders(<Page />)
  return saved!.value
}
const openNewForm = async () => {
  await click("new")
  return screen.findByLabelText("Titre")
}
const openEditForm = async () => {
  await click("open Dentiste")
  await click("Modifier")
  const form = await screen.findByRole("dialog", {
    name: "Modifier l’événement",
  })
  expect(screen.getByLabelText("Titre")).toHaveFocus()
  return form
}
const undoOf = (message: string) => {
  const [, options] = vi
    .mocked(toast.success)
    .mock.calls.find(([shown]) => shown === message)!
  const action = options?.action as { label: string; onClick: () => void }
  expect(action.label).toBe("Annuler")
  return act(async () => {
    action.onClick()
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

beforeEach(async () => {
  vi.clearAllMocks()
  vi.spyOn(toast, "success")
  otherTab = await openTestWorkspace()
})

describe("a new event", () => {
  it("is added on the day shown, and its undo takes it back", async () => {
    renderWithProviders(<Page />)
    expect(await openNewForm()).toHaveFocus()
    expect([value("Date de début"), value("Heure de début")]).toEqual([
      "2027-01-11",
      "09:00",
    ])
    await userEvent.keyboard("Dentiste")
    await click("Enregistrer")
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(localTimes()).toEqual([
      [new Date(2027, 0, 11, 9), new Date(2027, 0, 11, 10)],
    ])
    expect(goTo).toHaveBeenCalledWith(new Date(2027, 0, 11, 9))
    await undoOf("Événement ajouté")
    expect(rows()).toEqual([])
  })

  it("can end after midnight, and its end follows its start", async () => {
    renderWithProviders(<Page />)
    await openNewForm()
    set("Titre", "Soirée")
    set("Heure de début", "22:00")
    expect(value("Heure de fin")).toBe("23:00")
    await click("Finit un autre jour")
    expect(value("Date de fin")).toBe("2027-01-12")
    set("Heure de fin", "02:00")
    set("Date de début", "2027-01-15")
    await click("Enregistrer")
    await waitFor(() =>
      expect(localTimes()).toEqual([
        [new Date(2027, 0, 15, 22), new Date(2027, 0, 16, 2)],
      ]),
    )
  })

  it("points at an incomplete date, then at an end before the start", async () => {
    renderWithProviders(<Page />)
    await openNewForm()
    set("Titre", "Sport")
    set("Heure de début", "")
    await click("Enregistrer")
    const message = await screen.findByText("Indiquez une date et une heure.")
    expect(screen.getByLabelText("Heure de début")).toHaveAccessibleDescription(
      "Indiquez une date et une heure.",
    )
    // The date that was typed stays, and so does the hour before it.
    expect(value("Date de début")).toBe("2027-01-11")
    set("Heure de début", "14:00")
    await waitFor(() => expect(message).not.toBeInTheDocument())
    expect(value("Heure de fin")).toBe("15:00")

    set("Heure de fin", "13:00")
    expect(
      await screen.findByText("La fin doit être après le début."),
    ).toBeVisible()
    expect(screen.getByLabelText("Heure de fin")).toBeInvalid()
    expect(screen.getByLabelText("Heure de début")).toBeValid()
    expect(rows()).toEqual([])
    set("Heure de fin", "14:30")
    await click("Enregistrer")
    await waitFor(() => expect(rows()).toHaveLength(1))
  })

  it("does not move the end while a year is being typed", async () => {
    renderWithProviders(<Page />)
    await openNewForm()
    for (const year of ["0002", "0020", "0202"])
      set("Date de début", `${year}-02-11`)
    expect(value("Date de début")).toBe("0202-02-11")
    expect(value("Heure de fin")).toBe("10:00")
    set("Date de début", "2028-02-11")
    expect(screen.queryByLabelText("Date de fin")).toBeNull()
    set("Titre", "Sport")
    await click("Enregistrer")
    await waitFor(() =>
      expect(localTimes()).toEqual([
        [new Date(2028, 1, 11, 9), new Date(2028, 1, 11, 10)],
      ]),
    )
  })

  it("asks before losing what is typed", async () => {
    renderWithProviders(<Page />)
    await openNewForm()
    await userEvent.keyboard("Den{Escape}")
    const question = await screen.findByRole("dialog", {
      name: "Abandonner les modifications ?",
    })
    await userEvent.click(
      within(question).getByRole("button", {
        name: "Continuer la modification",
      }),
    )
    expect(await screen.findByRole("textbox", { name: "Titre" })).toHaveValue(
      "Den",
    )
    await click("Annuler")
    await click("Abandonner")
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    )
    expect(rows()).toEqual([])
  })
})

describe("an event that exists", () => {
  it("keeps what is typed when another tab changes it, and saves only that", async () => {
    const id = await openExisting()
    await openEditForm()
    set("Titre", "Orthodontiste")
    await act(() =>
      writeWorkspace(
        otherTab,
        changePersonalEvent(id, { title: "Médecin", location: "Hôpital" }),
      ),
    )
    await waitFor(() => expect(value("Lieu")).toBe("Hôpital"))
    expect(value("Titre")).toBe("Orthodontiste")
    await click("Enregistrer")
    await waitFor(() =>
      expect(rows()).toMatchObject([
        { id, title: "Orthodontiste", location: "Hôpital" },
      ]),
    )
    // It stayed where it was.
    expect(goTo).not.toHaveBeenCalled()
    await undoOf("Événement modifié")
    expect(rows()).toMatchObject([{ title: "Médecin", location: "Hôpital" }])
  })

  it("closes without an edit when nothing changed", async () => {
    await openExisting()
    await openEditForm()
    await click("Enregistrer")
    expect(
      await screen.findByRole("button", { name: "Modifier" }),
    ).toBeVisible()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it("can be added again when another tab removed it meanwhile", async () => {
    const id = await openExisting()
    const form = await openEditForm()
    set("Titre", "Orthodontiste")
    await act(() => writeWorkspace(otherTab, removePersonalEvent(id)))
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "Cet événement n’existe plus. Enregistrez-le pour l’ajouter de nouveau.",
    )
    await click("Enregistrer")
    await waitFor(() =>
      expect(rows()).toMatchObject([
        { title: "Orthodontiste", location: "Centre-ville" },
      ]),
    )
    expect(rows()[0]!.id).not.toBe(id)
  })

  it("is removed at once, and its undo brings it back", async () => {
    const id = await openExisting()
    await click("open Dentiste")
    expect(
      await screen.findByRole("button", {
        name: "Copier le lieu Centre-ville",
      }),
    ).toBeVisible()
    await click("Supprimer")
    await waitFor(() => expect(rows()).toEqual([]))
    await waitFor(() => expect(screen.getByRole("main")).toHaveFocus())
    await undoOf("Événement supprimé")
    expect(rows()).toMatchObject([{ id, title: "Dentiste" }])
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    )
  })

  it("closes its details when another tab removes it, and leaves them closed after the undo there", async () => {
    const id = await openExisting()
    await click("open Dentiste")
    await screen.findByRole("dialog")
    const [row] = rows()
    await act(() => writeWorkspace(otherTab, removePersonalEvent(id)))
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    )
    await act(() =>
      writeWorkspace(otherTab, (tx) => tx.add("personalEvents", row!)),
    )
    expect(
      await screen.findByRole("button", { name: "open Dentiste" }),
    ).toBeVisible()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("keeps the form open when the browser cannot save", async () => {
    vi.spyOn(console, "error").mockReturnValue()
    const full = createMemoryBackend()
    await openTestWorkspace(full)
    renderWithProviders(<Page />)
    await click("new")
    full.transaction = () =>
      Promise.reject(new DOMException("full", "QuotaExceededError"))
    set("Titre", "Dentiste")
    await click("Enregistrer")
    await waitFor(() =>
      expect(useWorkspaceStore.getState().failure).not.toBeNull(),
    )
    expect(value("Titre")).toBe("Dentiste")
    expect(toast.success).not.toHaveBeenCalled()
  })
})
