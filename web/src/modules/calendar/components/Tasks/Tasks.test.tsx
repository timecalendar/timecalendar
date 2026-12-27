import {
  act,
  configure,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Toaster } from "@timecalendar/design/components"
import { toast } from "sonner"
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest"
import { PageVisitContext } from "@/lib/pageVisit"
import { renderWithProviders } from "@/test/render"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import * as taskEdits from "../../store/taskEdits"
import type { WorkspaceBackend } from "../../store/workspaceBackend"
import { type WorkspaceWork, writeWorkspace } from "../../store/workspaceWriter"
import {
  makeEventData,
  makeSynced,
  openTestWorkspace,
} from "../../testing/workspace"
import type { CalendarEventData } from "../../types"
import { TasksStory } from "./TasksStory"

// Typing in all of it takes time on a busy machine.
vi.setConfig({ testTimeout: 60_000 })
configure({ asyncUtilTimeout: 10_000 })

const NOW = new Date("2026-12-14T00:00:00.000Z")
const algo = makeEventData({ uid: "algo-1", title: "Algo TD" })
const maths = makeEventData({
  uid: "maths-1",
  title: "Maths",
  start: "2026-12-15T08:30:00.000Z",
  end: "2026-12-15T10:30:00.000Z",
})
const moved = {
  ...algo,
  start: "2026-12-14T13:30:00.000Z",
  end: "2026-12-14T15:30:00.000Z",
}

let backend: WorkspaceBackend
let refreshes = 0
const refresh = (...events: CalendarEventData[]) => {
  refreshes += 1
  return act(() =>
    workspaceActions.applySyncResults(
      [makeSynced("a", "A", events)],
      new Date(Date.UTC(2026, 0, 1, 0, refreshes)).toISOString(),
    ),
  )
}
const inOtherTab = <R,>(work: WorkspaceWork<R>) =>
  act(() => writeWorkspace(backend, work))
const add = async (event: CalendarEventData, ...texts: string[]) => {
  const target = { ...event, calendarId: "none" }
  for (const text of texts) await workspaceActions.addTask(target, text)
}
const saved = () => useWorkspaceStore.getState().tasks
const idOf = (text: string) => saved().find((row) => row.text === text)!.id

const button = (name: string | RegExp) => screen.findByRole("button", { name })
const click = async (name: string | RegExp) =>
  userEvent.click(await button(name))
const field = (name = "Tâche") => screen.findByRole("textbox", { name })
/** Seen without a press: a text that was typed must not hide behind a button. */
const keptField = () => field("Nouvelle tâche")
/** Behind a button while there is no task. */
const newField = async () => {
  await screen.findByRole("region", { name: "Tâches" })
  const first = screen.queryByRole("button", { name: "Ajouter une tâche" })
  if (first) await userEvent.click(first)
  return field("Nouvelle tâche")
}
const textsOf = (list: string) =>
  within(screen.getByRole("list", { name: list }))
    .getAllByRole("button", { name: /^Modifier/ })
    .map(({ textContent }) => textContent)
const open = (pageOpen = false) =>
  renderWithProviders(
    <>
      <TasksStory now={NOW} pageOpen={pageOpen} />
      <Toaster />
    </>,
  )
/** What the live texts of the page say from now on. */
const listen = () => {
  const heard: string[] = []
  const observer = new MutationObserver((changes) => {
    for (const { target, addedNodes } of changes) {
      const live =
        target instanceof Element && target.closest("[role=status],[aria-live]")
      if (live && addedNodes.length > 0) heard.push(live.textContent)
    }
  })
  observer.observe(document.body, { subtree: true, childList: true })
  onTestFinished(() => observer.disconnect())
  return heard
}
const openAlgo = async () => {
  open()
  await click("Algo TD 14")
}

beforeEach(async () => {
  toast.dismiss()
  backend = await openTestWorkspace()
  await workspaceActions.addCalendar({ token: "a", name: "A" })
  await refresh(algo, maths)
})

describe("the tasks of a class", () => {
  it("are added one after the other with the keyboard", async () => {
    await openAlgo()
    await userEvent.type(await newField(), "Lire{Enter}")
    await userEvent.type(
      await newField(),
      "Un{Shift>}{Enter}{/Shift}deux{Enter}",
    )
    await waitFor(() =>
      expect(saved().map(({ text }) => text)).toEqual(["Lire", "Un\ndeux"]),
    )
    expect(textsOf("Tâches")).toEqual(["Lire", "Un\ndeux"])
    expect(await keptField()).toHaveValue("")
    expect(await keptField()).toHaveFocus()
  })

  it("are ticked, and counted in words", async () => {
    await add(algo, "Lire", "Rendre le TP")
    await openAlgo()
    await userEvent.click(await screen.findByRole("checkbox", { name: "Lire" }))
    await waitFor(() =>
      expect(screen.getByRole("checkbox", { name: "Lire" })).toBeChecked(),
    )
    expect(screen.getByText("Tâches terminées : 1 sur 2")).toBeInTheDocument()
  })

  it("say once that a task is added", async () => {
    await openAlgo()
    const heard = listen()
    await userEvent.type(await newField(), "Lire{Enter}")
    await waitFor(() => expect(heard).toEqual(["Tâche ajoutée"]))
    await userEvent.type(await newField(), "Lire{Enter}")
    await waitFor(() =>
      expect(heard).toEqual(["Tâche ajoutée", "Tâche ajoutée"]),
    )
  })

  it.each([false, true])(
    "say once that a task is ticked or not, in the page of all tasks: %s",
    async (pageOpen) => {
      await add(algo, "Lire")
      if (pageOpen) open(true)
      else await openAlgo()
      const heard = listen()
      const box = await screen.findByRole("checkbox", { name: "Lire" })
      // The box itself says its state. It must not go back until the page has
      // the saved task, which comes after the save.
      const { setTaskDone } = workspaceActions
      const save = vi
        .spyOn(workspaceActions, "setTaskDone")
        .mockResolvedValue({ value: undefined, undo: () => Promise.resolve() })
      for (const done of [true, false]) {
        fireEvent.click(box)
        expect(box).toHaveProperty("checked", done)
        await act(() => Promise.resolve())
        expect(box).toHaveProperty("checked", done)
        await act(() => setTaskDone(idOf("Lire"), done))
        expect(saved()[0]?.done).toBe(done)
        expect(box).toHaveProperty("checked", done)
      }
      save.mockResolvedValue(null)
      fireEvent.click(box)
      await waitFor(() => expect(box).not.toBeChecked())
      expect(heard).toEqual([])
      save.mockRestore()
    },
  )

  it("move with their button, which keeps the focus and says the place", async () => {
    await add(algo, "Un", "Deux", "Trois")
    await openAlgo()
    ;(await button("Monter : Trois")).focus()
    await userEvent.keyboard("{Enter}")
    await waitFor(() =>
      expect(textsOf("Tâches")).toEqual(["Un", "Trois", "Deux"]),
    )
    expect(await button("Monter : Trois")).toHaveFocus()
    expect(screen.getByText("Trois : place 2 sur 3")).toBeInTheDocument()

    await userEvent.keyboard("{Enter}")
    await waitFor(() =>
      expect(textsOf("Tâches")).toEqual(["Trois", "Un", "Deux"]),
    )
    // It is the first: only the other button is left.
    expect(await button("Monter : Trois")).toBeDisabled()
    expect(await button("Descendre : Trois")).toHaveFocus()
  })

  it("are removed and their undo has the focus", async () => {
    await add(algo, "Un", "Deux")
    await openAlgo()
    await click("Supprimer : Un")
    await waitFor(() => expect(textsOf("Tâches")).toEqual(["Deux"]))
    expect(await button("Annuler")).toHaveFocus()
    expect(await button("Annuler")).toHaveAccessibleDescription(
      "Tâche supprimée",
    )
    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(textsOf("Tâches")).toEqual(["Un", "Deux"]))
    expect(await screen.findByRole("region", { name: "Tâches" })).toHaveFocus()
    expect(screen.queryByText("Tâche supprimée")).toBeNull()
  })

  it("refuse a text that is too long, and keep it in its field", async () => {
    await openAlgo()
    const text = "é".repeat(2001)
    await userEvent.click(await newField())
    await userEvent.paste(text)
    await userEvent.keyboard("{Enter}")
    expect(await screen.findByText(/2.000 caractères au maximum/)).toBeVisible()
    expect(await keptField()).toHaveValue(text)
    expect(saved()).toEqual([])

    // Closed and opened again, the text is still there.
    await click("sheet.close")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await click("Algo TD 14")
    expect(await keptField()).toHaveValue(text)
  })
})

describe("a text being typed", () => {
  const startEdit = async () => {
    await add(algo, "Lire", "Rendre le TP")
    await openAlgo()
    await click("Modifier : Lire")
    await userEvent.type(await field(), " le chapitre 3")
  }
  const endEdit = async () => {
    expect(await field()).toHaveValue("Lire le chapitre 3")
    expect(await field()).toHaveFocus()
    await userEvent.type(await field(), " et 4{Enter}")
    await waitFor(() =>
      expect(saved().map(({ text }) => text)).toContain(
        "Lire le chapitre 3 et 4",
      ),
    )
  }

  it.each<[string, () => Promise<unknown>]>([
    ["a refresh", () => refresh(algo, maths)],
    ["a class that moves", () => refresh(moved, maths)],
    ["a class that disappears", () => refresh(maths)],
    [
      "another text saved in another tab",
      () =>
        inOtherTab((tx) => tx.set("tasks", idOf("Lire"), { text: "Autre" })),
    ],
    [
      "a tick in another tab",
      () => inOtherTab(taskEdits.setTaskDone(idOf("Lire"), true)),
    ],
    [
      "another order in another tab",
      () =>
        inOtherTab(
          taskEdits.moveTask(
            { ...algo, calendarId: "none" },
            idOf("Lire"),
            "down",
          ),
        ),
    ],
    [
      "its removal in another tab",
      () => inOtherTab(taskEdits.removeTask(idOf("Lire"))),
    ],
  ])("stays through %s", async (_, change) => {
    await startEdit()
    await change()
    await endEdit()
    expect(saved()).toHaveLength(2)
  })

  it("stays in the field of a new task too", async () => {
    await openAlgo()
    await userEvent.type(await newField(), "Lire")
    await refresh(moved, maths)
    await inOtherTab(
      taskEdits.addTask({ ...maths, calendarId: "none" }, "Exercice 4"),
    )
    expect(await keptField()).toHaveValue("Lire")
    await userEvent.type(await keptField(), " le TP{Enter}")
    await waitFor(() => expect(textsOf("Tâches")).toEqual(["Lire le TP"]))
  })

  it("stays in its field when the browser cannot save it", async () => {
    await startEdit()
    const write = vi.spyOn(backend, "transaction")
    write.mockRejectedValue(new Error("no"))
    const reported = vi.spyOn(console, "error").mockReturnValue()
    await userEvent.keyboard("{Enter}")
    await userEvent.type(await newField(), "Réviser{Enter}")
    // With Enter, when the field is left, then for the new task.
    await waitFor(() => expect(write).toHaveBeenCalledTimes(3))
    expect(await field()).toHaveValue("Lire le chapitre 3")
    await waitFor(async () => expect(await keptField()).toHaveValue("Réviser"))
    write.mockRestore()
    reported.mockRestore()

    await userEvent.type(await keptField(), "{Enter}")
    await userEvent.type(await field(), "{Enter}")
    await waitFor(() =>
      expect(saved().map(({ text }) => text)).toEqual([
        "Lire le chapitre 3",
        "Rendre le TP",
        "Réviser",
      ]),
    )
  })

  it("is saved when its list closes, with an undo for a new task", async () => {
    await startEdit()
    await userEvent.type(await newField(), "Réviser")
    await click("sheet.close")
    await waitFor(() =>
      expect(saved().map(({ text }) => text)).toEqual([
        "Lire le chapitre 3",
        "Rendre le TP",
        "Réviser",
      ]),
    )
    await screen.findByText("Tâche ajoutée")
    ;(await button("Annuler")).focus()
    await userEvent.keyboard("{Enter}")
    await waitFor(() => expect(saved()).toHaveLength(2))
  })

  it.each([
    ["is saved when the page goes away", false, "Lire le chapitre 3"],
    ["is not saved for the next person of the page", true, "Lire"],
  ])("%s", async (_, isOver, text) => {
    await add(algo, "Lire")
    const visit = { isOver: false }
    const { unmount } = renderWithProviders(
      <PageVisitContext value={visit}>
        <TasksStory now={NOW} />
      </PageVisitContext>,
    )
    await click("Algo TD 14")
    await click("Modifier : Lire")
    await userEvent.type(await field(), " le chapitre 3")
    const write = vi.spyOn(backend, "transaction")
    visit.isOver = isOver
    unmount()
    await waitFor(() => expect(saved()[0]!.text).toBe(text))
    expect(write).toHaveBeenCalledTimes(isOver ? 0 : 1)
  })

  it("is given up with Escape, which leaves the details open", async () => {
    await startEdit()
    await userEvent.keyboard("{Escape}")
    expect(await button("Modifier : Lire")).toHaveFocus()
    expect(screen.getByRole("dialog")).toBeVisible()
    expect(saved().map(({ text }) => text)).toEqual(["Lire", "Rendre le TP"])
  })

  it("stays on the page when its class disappears", async () => {
    await add(algo, "Lire")
    open(true)
    await click("Modifier : Lire")
    await userEvent.type(await field(), " le chapitre 3")
    await refresh(maths)
    await screen.findByRole("region", { name: "Tâches sans cours" })
    expect(await field()).toHaveValue("Lire le chapitre 3")
    // The row changed place, and what was typed is saved from there.
    await userEvent.type(await field(), "{Enter}")
    await waitFor(() =>
      expect(saved().map(({ text }) => text)).toEqual(["Lire le chapitre 3"]),
    )
  })
})

describe("the page of the tasks", () => {
  const region = (name: string) => screen.findByRole("region", { name })

  it("opens a class, hidden or not, and says which one is hidden", async () => {
    await add(algo, "Lire")
    await add(maths, "Exercice 4")
    await workspaceActions.hideClass(
      { ...algo, calendarId: "none" },
      "occurrence",
    )
    open(true)
    const upcoming = within(await region("À venir"))
    expect(
      upcoming.getAllByRole("heading").map(({ textContent }) => textContent),
    ).toEqual(["À venir", "Algo TD", "Maths"])
    expect(upcoming.getAllByText("Masqué")).toHaveLength(1)

    await click(/^Ouvrir Algo TD/)
    const details = await screen.findByRole("dialog", { name: "Algo TD" })
    expect(within(details).getByText("Masqué")).toBeVisible()
    expect(textsOf("Tâches")).toEqual(["Lire"])
  })

  it("gives a task without a class to another one, and takes it back", async () => {
    await add(algo, "Lire")
    await refresh(maths)
    open(true)
    const lost = await region("Tâches sans cours")
    expect(lost).toHaveTextContent(/^.*Algo TD \p{L}+\.? \d/u)
    await click("Rattacher à un cours : Lire")
    const search = await screen.findByRole("combobox")
    await userEvent.type(search, "maths{Enter}")

    const list = await screen.findByRole("list", { name: "Maths" })
    expect(list).toHaveTextContent("Lire")
    await waitFor(async () => expect(await button("Annuler")).toHaveFocus())
    expect(await button("Annuler")).toHaveAccessibleDescription(
      "Tâche rattachée à « Maths »",
    )
    await userEvent.keyboard("{Enter}")
    expect(await region("Tâches sans cours")).toHaveTextContent("Lire")
  })

  it("says that there is no task", async () => {
    open(true)
    expect(await screen.findByText("Aucune tâche")).toBeVisible()
  })
})
