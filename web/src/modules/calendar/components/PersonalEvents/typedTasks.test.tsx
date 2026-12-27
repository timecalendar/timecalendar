import { act, configure, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { EventFields } from "@timecalendar/client-core/events"
import { compareTasks } from "@timecalendar/client-core/tasks"
import { Toaster } from "@timecalendar/design/components"
import { useRef } from "react"
import { toast } from "sonner"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import { useEventSelection } from "../../business/useEventSelection"
import { usePersonalEventForm } from "../../business/usePersonalEventForm"
import { useTaskEditing } from "../../business/useTaskEditing"
import { useWorkspaceEvents } from "../../business/useWorkspaceEvents"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import * as taskEdits from "../../store/taskEdits"
import type { WorkspaceBackend } from "../../store/workspaceBackend"
import { writeWorkspace } from "../../store/workspaceWriter"
import { openTestWorkspace } from "../../testing/workspace"
import { PersonalEventDialogs } from "./PersonalEventDialogs"

// The tasks being typed in the details of an event, when the details close or the
// event is deleted while the browser is still saving.

vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const goTo = () => {}
const dentist: EventFields = {
  title: "Dentiste",
  color: "#E91E63",
  time: {
    startsAt: new Date(2026, 11, 14, 9, 30),
    endsAt: new Date(2026, 11, 14, 10, 0),
  },
  location: null,
  description: null,
}

/** A list in place of the timetable. */
function Page() {
  const taskEditing = useTaskEditing()
  const { events, tasks } = useWorkspaceEvents(taskEditing.edited)
  const selection = useEventSelection(events, goTo)
  const form = usePersonalEventForm()
  const mainRef = useRef<HTMLElement>(null)
  return (
    <main ref={mainRef} tabIndex={-1}>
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
      <Toaster />
    </main>
  )
}

let backend: WorkspaceBackend
const state = () => useWorkspaceStore.getState()
/** In the order of the list. */
const texts = () =>
  [...state().tasks].sort(compareTasks).map(({ text }) => text)
const button = (name: string) => screen.findByRole("button", { name })
const click = async (name: string) => userEvent.click(await button(name))
const field = (name: string) => screen.findByRole("textbox", { name })
/** Seen without a press: a text that was typed must not hide behind a button. */
const keptField = () => field("Nouvelle tâche")
/** Behind a button while there is no task. */
const newField = async () => {
  await screen.findByRole("region", { name: "Tâches" })
  const first = screen.queryByRole("button", { name: "Ajouter une tâche" })
  if (first) await userEvent.click(first)
  return field("Nouvelle tâche")
}
/** The next writes wait for the function that it returns. */
const holdWrites = () => {
  const transaction = backend.transaction.bind(backend)
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  const spy = vi
    .spyOn(backend, "transaction")
    .mockImplementation(async (work) => {
      await held
      return transaction(work)
    })
  return () =>
    act(async () => {
      spy.mockRestore()
      release()
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
}
const refuseWrites = () => {
  const spy = vi
    .spyOn(backend, "transaction")
    .mockRejectedValue(new Error("no"))
  const reported = vi.spyOn(console, "error").mockReturnValue()
  return () => {
    spy.mockRestore()
    reported.mockRestore()
  }
}
/** The lists save what is typed when the details are gone. */
const close = async () => {
  await click("sheet.close")
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
}
const editLire = async (text: string) => {
  await click("Modifier : Lire")
  const own = await field("Tâche")
  await userEvent.clear(own)
  await userEvent.type(own, text)
}
const undoRemoval = async () => {
  const notice = (await screen.findByText("Événement supprimé")).closest("li")!
  within(notice).getByRole("button", { name: "Annuler", hidden: true }).focus()
  await userEvent.keyboard("{Enter}")
  await waitFor(() => expect(state().personalEvents).toHaveLength(1))
}

beforeEach(async () => {
  toast.dismiss()
  backend = await openTestWorkspace()
  const { value: id } = (await workspaceActions.addPersonalEvent(dentist))!
  renderWithProviders(<Page />)
  await click("open Dentiste")
  await userEvent.type(await newField(), "Lire{Enter}")
  await button("Modifier : Lire")
  expect(state().tasks[0]!.owner).toBe(id)
})

describe("a text typed while the one before is being saved", () => {
  it("is saved too when the details close", async () => {
    const release = holdWrites()
    await editLire("premier{Enter}")
    await userEvent.clear(await field("Tâche"))
    await userEvent.type(await field("Tâche"), "second{Enter}")
    await close()
    await release()
    await waitFor(() => expect(texts()).toEqual(["second"]))
  })

  it("is saved when it is the text of the start again", async () => {
    const release = holdWrites()
    await editLire("premier{Enter}")
    await userEvent.clear(await field("Tâche"))
    await userEvent.type(await field("Tâche"), "Lire{Enter}")
    await release()
    await button("Modifier : Lire")
    expect(texts()).toEqual(["Lire"])
  })

  it("is saved once when another tab removed the task", async () => {
    await editLire("premier")
    await act(() =>
      writeWorkspace(backend, taskEdits.removeTask(state().tasks[0]!.id)),
    )
    const release = holdWrites()
    await userEvent.type(await field("Tâche"), "{Enter}")
    await userEvent.type(await field("Tâche"), " et second{Enter}")
    await release()
    await waitFor(() => expect(texts()).toEqual(["premier et second"]))
  })

  it("stays in its field, and the student is told, when it is not saved", async () => {
    const accept = refuseWrites()
    await editLire("premier{Enter}")
    await userEvent.type(await field("Tâche"), " et second{Enter}")
    await close()
    await waitFor(() => expect(state().failure).not.toBeNull())
    accept()
    expect(texts()).toEqual(["Lire"])
    await click("open Dentiste")
    expect(await field("Tâche")).toHaveValue("premier et second")
    await userEvent.type(await field("Tâche"), "{Enter}")
    await waitFor(() => expect(texts()).toEqual(["premier et second"]))
  })
})

describe("the removal of an event", () => {
  const isGone = async () => {
    await waitFor(() => expect(state().personalEvents).toEqual([]))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(texts()).toEqual([])
  }

  it("takes a new task that is being typed, and undo brings it back once", async () => {
    await userEvent.type(await newField(), "Écrire")
    await click("Supprimer")
    await isGone()
    await undoRemoval()
    expect(texts()).toEqual(["Lire", "Écrire"])
  })

  it("takes a task that is being edited, and undo brings its last text", async () => {
    await editLire("Relire")
    await click("Supprimer")
    await isGone()
    await undoRemoval()
    expect(texts()).toEqual(["Relire"])
  })

  it("takes both while the writes are slow", async () => {
    const release = holdWrites()
    await editLire("premier{Enter}")
    await userEvent.type(await field("Tâche"), " et second")
    await userEvent.type(await newField(), "Écrire")
    await click("Supprimer")
    // Nothing more can be typed in what is on its way out.
    expect((await keptField()).closest("[inert]")).not.toBeNull()
    await release()
    await isGone()
    await undoRemoval()
    expect(texts()).toEqual(["premier et second", "Écrire"])
  })

  it("waits when a text cannot be saved, which stays in its field", async () => {
    const accept = refuseWrites()
    await userEvent.type(await newField(), "Écrire")
    await click("Supprimer")
    await waitFor(() => expect(state().failure).not.toBeNull())
    accept()
    await waitFor(async () => expect(await keptField()).toHaveValue("Écrire"))
    expect((await keptField()).closest("[inert]")).toBeNull()
    expect(state().personalEvents).toHaveLength(1)
    expect(texts()).toEqual(["Lire"])
    await click("Supprimer")
    await isGone()
  })

  it("waits for a text that is too long, and says so", async () => {
    await userEvent.click(await newField())
    await userEvent.paste("é".repeat(2001))
    await click("Supprimer")
    await screen.findByText(/^Une tâche est trop longue/)
    expect(state().personalEvents).toHaveLength(1)
    expect(await keptField()).toHaveValue("é".repeat(2001))
  })
})
