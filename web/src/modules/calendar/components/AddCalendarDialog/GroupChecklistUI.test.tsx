import { fireEvent, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import type { FlatSchoolGroup } from "../../types"
import { GROUP_ROW_HEIGHT, GroupChecklistUI } from "./GroupChecklistUI"

const makeGroups = (count: number): FlatSchoolGroup[] =>
  Array.from({ length: count }, (_, index) => ({
    value: `grp-${index}`,
    text: `Groupe ${index + 1}`,
    path: `Département › Groupe ${index + 1}`,
    depth: 1,
  }))

describe("GroupChecklistUI", () => {
  it("mounts only visible rows plus overscan for large group lists and scrolls smoothly", () => {
    const groups = makeGroups(5_000)
    renderWithProviders(
      <GroupChecklistUI groups={groups} selected={[]} onChange={() => {}} />,
    )

    const list = screen.getByRole("list", { name: "Groupes" })
    const initialRows = screen.getAllByRole("checkbox")
    expect(initialRows.length).toBeLessThan(20)
    expect(
      screen.getByRole("checkbox", { name: /Groupe 1\b/ }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("checkbox", { name: /Groupe 500\b/ }),
    ).not.toBeInTheDocument()

    // Scrolling to row 499 mounts Groupe 500 while keeping DOM size bounded.
    list.scrollTop = 499 * GROUP_ROW_HEIGHT
    fireEvent.scroll(list)

    expect(
      screen.getByRole("checkbox", { name: /Groupe 500\b/ }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole("checkbox").length).toBeLessThan(20)
  })

  it("toggles selection when clicking a group checkbox", async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(
      <GroupChecklistUI
        groups={makeGroups(5)}
        selected={["grp-1"]}
        onChange={onChange}
      />,
    )

    await user.click(screen.getByRole("checkbox", { name: /Groupe 1\b/ }))
    expect(onChange).toHaveBeenCalledWith(["grp-1", "grp-0"])

    await user.click(screen.getByRole("checkbox", { name: /Groupe 2\b/ }))
    expect(onChange).toHaveBeenCalledWith([])
  })
})
