import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { http, HttpResponse } from "msw"
import { use } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { server } from "@/test/msw"
import { createTestQueryClient, renderWithProvidersAsync } from "@/test/render"
import { SuspenseErrorBoundary } from "./SuspenseErrorBoundary"

const Greeting = ({ load }: { load: () => Promise<string> }) => (
  <p>{use(load())}</p>
)

const deferred = () => {
  let resolve!: (value: string) => void
  const promise = new Promise<string>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe("SuspenseErrorBoundary", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("shows the loading fallback until the content resolves", async () => {
    const { promise, resolve } = deferred()

    await renderWithProvidersAsync(
      <SuspenseErrorBoundary>
        <Greeting load={() => promise} />
      </SuspenseErrorBoundary>,
    )

    expect(screen.getByRole("status", { name: "Chargement" })).toBeVisible()
    resolve("Bonjour")
    expect(await screen.findByText("Bonjour")).toBeVisible()
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })

  it("renders content loaded from a mocked API", async () => {
    server.use(
      http.get("http://localhost/api/greeting", () =>
        HttpResponse.json({ text: "Salut" }),
      ),
    )
    const promise = fetch("http://localhost/api/greeting")
      .then((response) => response.json() as Promise<{ text: string }>)
      .then(({ text }) => text)

    await renderWithProvidersAsync(
      <SuspenseErrorBoundary>
        <Greeting load={() => promise} />
      </SuspenseErrorBoundary>,
    )

    expect(await screen.findByText("Salut")).toBeVisible()
  })

  it("shows a retry state on error and resets the query cache on retry", async () => {
    // React reports errors caught by a boundary through console.error.
    vi.spyOn(console, "error").mockImplementation(() => {})
    let current: Promise<string> = Promise.reject(new Error("boom"))
    current.catch(() => {})
    const queryClient = createTestQueryClient()
    const resetQueries = vi
      .spyOn(queryClient, "resetQueries")
      .mockImplementation(() => {
        current = Promise.resolve("Rechargé")
        return Promise.resolve()
      })

    await renderWithProvidersAsync(
      <SuspenseErrorBoundary errorTitle="Oups">
        <Greeting load={() => current} />
      </SuspenseErrorBoundary>,
      { queryClient },
    )

    expect(await screen.findByText("Oups")).toBeVisible()
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }))

    expect(resetQueries).toHaveBeenCalledOnce()
    expect(await screen.findByText("Rechargé")).toBeVisible()
  })
})
