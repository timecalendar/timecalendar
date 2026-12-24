import { act, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { Toaster } from "sonner"
import { closeWorkspace, useWorkspaceStore } from "../../store/calendarStore"
import { WorkspaceNotices } from "./WorkspaceNotices"

afterEach(closeWorkspace)

it("says that a mark is only in this browser, each time one is saved", async () => {
  render(
    <>
      <WorkspaceNotices />
      <Toaster />
    </>,
  )
  const text = "Trop long pour être synchronisé."
  expect(screen.queryByText(text)).toBeNull()
  for (const count of [1, 2]) {
    act(() => useWorkspaceStore.setState({ keptHere: {} }))
    await waitFor(() => expect(screen.getAllByText(text)).toHaveLength(count))
  }
})
