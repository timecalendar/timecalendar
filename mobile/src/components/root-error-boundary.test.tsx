import { act, fireEvent, render, screen } from "@testing-library/react-native"

import { RootErrorBoundary } from "@/components/root-error-boundary"
import { recordUnknownError } from "@/firebase"
import i18n from "@/i18n"

jest.mock("@/firebase", () => ({ recordUnknownError: jest.fn() }))

const mockRecordUnknownError = recordUnknownError as jest.Mock

describe("RootErrorBoundary", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage("en")
    })
  })

  it("records the render error once in Crashlytics", async () => {
    const error = new Error("render failed")

    const view = await render(
      <RootErrorBoundary
        error={error}
        retry={jest.fn(() => Promise.resolve())}
      />,
    )
    await view.rerender(
      <RootErrorBoundary
        error={error}
        retry={jest.fn(() => Promise.resolve())}
      />,
    )

    expect(mockRecordUnknownError).toHaveBeenCalledTimes(1)
    expect(mockRecordUnknownError).toHaveBeenCalledWith(
      error,
      "root/error-boundary",
    )
  })

  it("shows an accessible recovery screen whose button retries the route", async () => {
    let settle: () => void = () => undefined
    const retry = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          settle = resolve
        }),
    )

    await render(<RootErrorBoundary error={new Error("boom")} retry={retry} />)

    expect(screen.getByText("Something went wrong")).toBeTruthy()
    expect(
      screen.getByText(
        "TimeCalendar hit an unexpected error. Try again; if it keeps happening, restart the app.",
      ),
    ).toBeTruthy()
    const button = screen.getByRole("button", { name: "Try again" })

    await act(async () => {
      fireEvent.press(button)
    })
    expect(retry).toHaveBeenCalledTimes(1)
    expect(
      screen.getByTestId("root-error-boundary-retry").props.accessibilityState,
    ).toMatchObject({ busy: true })

    await act(async () => {
      settle()
    })
    expect(
      screen.getByTestId("root-error-boundary-retry").props.accessibilityState,
    ).toMatchObject({ busy: false })
  })

  it("speaks French when the app runs in French", async () => {
    await act(async () => {
      await i18n.changeLanguage("fr")
    })

    await render(
      <RootErrorBoundary
        error={new Error("boom")}
        retry={jest.fn(() => Promise.resolve())}
      />,
    )

    expect(screen.getByText("Un problème est survenu")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeTruthy()
  })
})
