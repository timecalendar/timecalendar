import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"
import type { SchoolSummary } from "@/modules/school/types/school"
import { renderWithProviders } from "@/test/render"
import { SchoolsGrid } from "./SchoolsGrid"

const schools: SchoolSummary[] = [
  {
    id: "1",
    name: "INSA Lyon",
    seoUrl: "/ecoles/insa-lyon",
    imageUrl: "",
  },
  {
    id: "2",
    name: "Université Claude Bernard Lyon 1",
    seoUrl: "/universites/lyon-1",
    imageUrl: "",
  },
  {
    id: "3",
    name: "Université de Lille",
    seoUrl: "/universites/universite-de-lille",
    imageUrl: "",
  },
]

const schoolList = () =>
  screen.getByRole("list", { name: /établissements d'enseignement supérieur/ })

const renderGrid = async () => {
  renderWithProviders(<SchoolsGrid schools={schools} />, { route: "/ecoles" })
  return screen.findByRole("searchbox", {
    name: "Rechercher parmi les universités et écoles",
  })
}

describe("SchoolsGrid", () => {
  it("lists every school with a link to its page", async () => {
    await renderGrid()

    expect(within(schoolList()).getAllByRole("listitem")).toHaveLength(3)
    expect(
      screen.getByRole("link", { name: "Voir l'emploi du temps de INSA Lyon" }),
    ).toHaveAttribute("href", "/ecoles/insa-lyon")
    expect(
      screen.getByRole("link", {
        name: "Voir l'emploi du temps de Université de Lille",
      }),
    ).toHaveAttribute("href", "/universites/universite-de-lille")
  })

  it("filters the schools by their name, ignoring case", async () => {
    const search = await renderGrid()

    await userEvent.type(search, "lyon")

    expect(
      within(schoolList())
        .getAllByRole("heading")
        .map((heading) => heading.textContent),
    ).toEqual(["INSA Lyon", "Université Claude Bernard Lyon 1"])

    await userEvent.clear(search)
    await userEvent.type(search, "Lille")

    const items = within(schoolList()).getAllByRole("listitem")
    expect(items).toHaveLength(1)
    expect(
      within(items[0]!).getByRole("heading", { name: "Université de Lille" }),
    ).toBeVisible()
  })

  it("finds a school by the end of a long name", async () => {
    renderWithProviders(
      <SchoolsGrid
        schools={[
          ...schools,
          {
            id: "4",
            name: "Université Sorbonne Paris Nord (Paris 13)",
            seoUrl: "/universites/sorbonne-paris-nord",
            imageUrl: "",
          },
        ]}
      />,
      { route: "/ecoles" },
    )

    await userEvent.type(await screen.findByRole("searchbox"), "paris 13")

    expect(within(schoolList()).getAllByRole("heading")[0]).toHaveTextContent(
      "Université Sorbonne Paris Nord (Paris 13)",
    )
  })

  it("puts a match near the start of the name first", async () => {
    renderWithProviders(
      <SchoolsGrid
        schools={[
          {
            id: "5",
            name: "INSA Rouen Normandie",
            seoUrl: "/ecoles/insa-rouen-normandie",
            imageUrl: "",
          },
          {
            id: "6",
            name: "Le Mans Université",
            seoUrl: "/universites/le-mans",
            imageUrl: "",
          },
        ]}
      />,
      { route: "/ecoles" },
    )

    await userEvent.type(await screen.findByRole("searchbox"), "man")

    expect(within(schoolList()).getAllByRole("heading")[0]).toHaveTextContent(
      "Le Mans Université",
    )
  })

  it("offers to show every school again when nothing matches", async () => {
    const search = await renderGrid()

    await userEvent.type(search, "zzzzzz")

    expect(within(schoolList()).queryAllByRole("listitem")).toHaveLength(0)
    expect(
      screen.getByRole("heading", { name: "Aucun établissement trouvé" }),
    ).toBeVisible()

    await userEvent.click(
      screen.getByRole("button", {
        name: "Réinitialiser la recherche pour voir tous les établissements",
      }),
    )

    expect(search).toHaveValue("")
    expect(within(schoolList()).getAllByRole("listitem")).toHaveLength(3)
  })
})
