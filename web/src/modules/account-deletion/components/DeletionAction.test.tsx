import { ThemeProvider } from "@mui/material/styles"
import { QueryClientProvider } from "@tanstack/react-query"
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderToString } from "react-dom/server"
import { expect, it, vi } from "vitest"
import { theme } from "@timecalendar/design/theme"
import { createTestQueryClient } from "@/test/render"
import type { DeletionState } from "../types/deletion"
import { DeletionAction } from "./DeletionAction"

vi.mock("../data/accountDeletionServerFns", () => ({
  cancelDeletionFn: vi.fn(),
  deleteAccountFn: vi.fn(),
  signOutFn: vi.fn(),
}))

const SIGNED_IN: DeletionState = {
  status: "signedIn",
  person: "a".repeat(32),
  address: null,
  session: "the-session",
  account: { status: "open", id: "0d521f3a-6f0e-4c1c-9d0a-3a7c1f0f8a11" },
  isAppleConfirmed: false,
}

/** The page as the server sends it, before any script runs. */
const drawOnServer = async (state: DeletionState) => {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <DeletionAction lang="fr" state={state} />,
    }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  })
  await router.load()
  const page = (
    <QueryClientProvider client={createTestQueryClient()}>
      <ThemeProvider theme={theme}>
        <RouterProvider router={router} />
      </ThemeProvider>
    </QueryClientProvider>
  )
  const container = document.body.appendChild(document.createElement("div"))
  container.innerHTML = renderToString(page)
  return { wakeUp: () => render(page, { container, hydrate: true }) }
}

const button = (name: string) => screen.getByRole("button", { name })

it.each([
  ["Supprimer mon compte", SIGNED_IN],
  ["Se déconnecter", SIGNED_IN],
  ["Réessayer", { status: "unavailable" }],
] as const)("offers “%s” once the page hears a click", async (name, state) => {
  const { wakeUp } = await drawOnServer(state)
  expect(button(name)).toBeDisabled()
  wakeUp()
  await waitFor(() => expect(button(name)).toBeEnabled())
})

it("opens the question at the first click that the button takes", async () => {
  const { wakeUp } = await drawOnServer(SIGNED_IN)
  wakeUp()
  await waitFor(() => expect(button("Supprimer mon compte")).toBeEnabled())
  await userEvent.click(button("Supprimer mon compte"))
  expect(await screen.findByRole("dialog")).toBeVisible()
})
