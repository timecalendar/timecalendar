import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import { renderWithProviders } from "@/test/render"
import { ImportGuidesPage } from "./ImportGuidesPage"

const renderPage = () =>
  renderWithProviders(
    <RouterProvider
      router={createRouter({
        routeTree: createRootRoute({ component: ImportGuidesPage }),
        history: createMemoryHistory(),
      })}
    />,
  )

describe("import guides", () => {
  it("asks which screen of ADE is theirs before the steps", async () => {
    renderPage()
    await userEvent.click(
      await screen.findByRole("button", { name: /Cases à cocher à gauche/ }),
    )
    expect(
      screen.getByRole("heading", { name: "Ouvrez le partage" }),
    ).toBeVisible()

    await userEvent.click(
      screen.getByRole("button", { name: "Mon écran est différent" }),
    )
    await userEvent.click(
      screen.getByRole("button", { name: /Dossiers à gauche/ }),
    )
    expect(
      screen.getByRole("heading", { name: "Configurez l'exportation" }),
    ).toBeVisible()
  })

  it("explains the link that Celcat sends by e-mail", async () => {
    renderPage()
    await userEvent.click(await screen.findByRole("tab", { name: "Celcat" }))
    await userEvent.click(
      screen.getByRole("button", { name: /Recherche à gauche/ }),
    )
    expect(
      screen.getByRole("heading", { name: "Copiez le lien reçu par e-mail" }),
    ).toBeVisible()
  })

  it("asks nothing for a name that only one screen has", async () => {
    renderPage()
    await userEvent.click(
      await screen.findByRole("tab", { name: "Hyperplanning" }),
    )
    expect(
      screen.getByRole("heading", { name: "Exportez votre emploi du temps" }),
    ).toBeVisible()
    expect(
      screen.queryByRole("button", { name: "Mon écran est différent" }),
    ).toBeNull()
  })
})
