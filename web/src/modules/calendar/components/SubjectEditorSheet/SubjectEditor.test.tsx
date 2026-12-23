import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { renderWithProviders } from "@/test/render"
import type { DistinctSubject } from "../../business/subjectOverrides"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import type { WorkspaceBackend } from "../../store/workspaceBackend"
import { createMemoryBackend } from "../../store/workspaceBackend"
import { saveSubject } from "../../store/workspaceEdits"
import { writeWorkspace } from "../../store/workspaceWriter"
import { openTestWorkspace } from "../../testing/workspace"
import { SubjectEditor } from "./SubjectEditor"

const TITLE = "Algorithmique"
const KEY = normalizeSubjectKey(TITLE)

let backend: WorkspaceBackend

const renderEditor = () => {
  const rule = useWorkspaceStore.getState().subjects[KEY]
  const subject: DistinctSubject = {
    key: KEY,
    rawTitle: TITLE,
    displayTitle: TITLE,
    feedColor: "#3B82F6",
    effectiveColor: rule?.customColor ?? "#3B82F6",
    occurrences: 1,
    ...(rule ? { rule } : {}),
    examRule: "auto",
    isCustomized: rule !== undefined,
  }
  const onClose = vi.fn()
  renderWithProviders(<SubjectEditor subject={subject} onClose={onClose} />)
  return { onClose, user: userEvent.setup() }
}

const save = () => screen.getByRole("button", { name: "Enregistrer" })

beforeEach(async () => {
  backend = await openTestWorkspace()
})

describe("SubjectEditor", () => {
  it("saves the changed fields only, so another tab's edit stays", async () => {
    await workspaceActions.saveSubject({ rawTitle: TITLE, note: "Amphi A" })
    const { user, onClose } = renderEditor()
    await writeWorkspace(
      backend,
      saveSubject({ rawTitle: TITLE, emoji: "💻", note: "Amphi B" }),
    )

    const name = screen.getByRole("textbox", { name: "Nom affiché" })
    await user.type(name, "Algo")
    await user.click(save())

    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(useWorkspaceStore.getState().subjects[KEY]).toEqual({
      rawTitle: TITLE,
      customTitle: "Algo",
      emoji: "💻",
      note: "Amphi B",
    })
  })

  it("stays open when the browser cannot save", async () => {
    vi.spyOn(console, "error").mockReturnValue()
    const full = createMemoryBackend()
    await openTestWorkspace(full)
    full.transaction = () =>
      Promise.reject(new DOMException("full", "QuotaExceededError"))
    const { user, onClose } = renderEditor()
    const name = screen.getByRole("textbox", { name: "Nom affiché" })
    await user.type(name, "Algo")
    await user.click(save())

    await waitFor(() =>
      expect(useWorkspaceStore.getState().failure).not.toBeNull(),
    )
    expect(onClose).not.toHaveBeenCalled()
    expect(name).toHaveValue("Algo")
  })
})
