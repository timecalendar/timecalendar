import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { renderWithProviders } from "@/test/render"
import { Navbar } from "./Navbar"

afterEach(() => {
  vi.restoreAllMocks()
})

describe("Navbar", () => {
  it("does not crash when the mobile drawer chunk fails offline and retries on next click", async () => {
    const user = userEvent.setup()
    let shouldFail = true
    const loadMobileDrawer = vi.fn(() => {
      if (shouldFail) {
        return Promise.reject(new TypeError("Failed to fetch drawer chunk"))
      }
      return import("./NavbarMobileDrawer")
    })

    renderWithProviders(<Navbar loadMobileDrawer={loadMobileDrawer} />, {
      route: "/",
    })

    const menuButton = await screen.findByRole("button", {
      name: "Ouvrir le menu",
    })
    await user.click(menuButton)

    await waitFor(() => expect(loadMobileDrawer).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(menuButton).toHaveAttribute("aria-expanded", "false"),
    )
    expect(
      screen.queryByRole("heading", { name: "Menu" }),
    ).not.toBeInTheDocument()

    // Retry once back online: drawer loads and opens cleanly.
    shouldFail = false
    await user.click(menuButton)

    expect(
      await screen.findByRole("heading", { name: "Menu" }),
    ).toBeInTheDocument()
    expect(loadMobileDrawer).toHaveBeenCalledTimes(2)
  })

  it("isolates a render error inside the mobile drawer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const user = userEvent.setup()
    const loadMobileDrawer = vi.fn(() =>
      Promise.resolve({
        NavbarMobileDrawer: () => {
          throw new Error("Drawer render failure")
        },
      }),
    )

    renderWithProviders(<Navbar loadMobileDrawer={loadMobileDrawer} />, {
      route: "/",
    })

    const menuButton = await screen.findByRole("button", {
      name: "Ouvrir le menu",
    })
    await user.click(menuButton)

    await waitFor(() => expect(loadMobileDrawer).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(menuButton).toHaveAttribute("aria-expanded", "false"),
    )
    expect(menuButton).toBeVisible()
  })
})
