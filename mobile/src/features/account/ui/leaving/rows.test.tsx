import { act, fireEvent, render, screen } from "@testing-library/react-native"
import type {
  NetworkAnswer,
  SignOutOthersAnswer,
} from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { AccessibilityInfo, Alert } from "react-native"

import { eraseEverything } from "@/features/account/data/leaving/leaving"
import { setSignInHere } from "@/test-support/sign-in-here"

import { AccountDeletedNotice, SignOutRows } from "./rows"

jest.mock("@/features/account/data/leaving/leaving", () => ({
  closeAccountDeleted: (client: { closeAccountDeleted: () => Promise<void> }) =>
    client.closeAccountDeleted(),
  eraseEverything: jest.fn(() => Promise.resolve()),
}))

const settle = () =>
  act(() => new Promise<void>((resolve) => setImmediate(resolve)))
const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined)
const confirm = async () => {
  const buttons = alert.mock.lastCall![2]!
  await act(() =>
    buttons.find(({ style }) => style === "destructive")!.onPress!(),
  )
  await settle()
}

beforeEach(() => {
  setSignInHere(null)
  jest.mocked(eraseEverything).mockClear()
  alert.mockClear()
})

describe("signing out the other devices", () => {
  const show = async (answer: NetworkAnswer<SignOutOthersAnswer>) => {
    const signOutOthers = jest.fn(() => Promise.resolve(answer))
    await render(
      <SignOutRows
        onSignOut={jest.fn()}
        server={{
          signOutOthers,
          confirmWithApple: jest.fn(),
          deleteAccount: jest.fn(),
        }}
      />,
    )
    await fireEvent.press(screen.getByTestId("account-sign-out-others"))
    return signOutOthers
  }

  it("says first that the data already on a lost phone stays on it", async () => {
    const signOutOthers = await show({
      status: "ok",
      answer: { currentSessionKept: true },
    })
    expect(alert.mock.lastCall![1]).toBe(
      "Your other devices will stop syncing. What they already hold stays on them.",
    )
    expect(signOutOthers).not.toHaveBeenCalled()
    await confirm()
    expect(signOutOthers).toHaveBeenCalledTimes(1)
    expect(
      screen.getByText(
        "Your other devices will be signed out within 5 minutes.",
      ),
    ).toBeOnTheScreen()
  })

  it("asks nothing once somebody else has signed in", async () => {
    const signOutOthers = await show({
      status: "ok",
      answer: { currentSessionKept: true },
    })
    setSignInHere("tom")
    await confirm()
    expect(signOutOthers).not.toHaveBeenCalled()
    expect(screen.queryByText(/signed out/)).toBeNull()
  })

  it.each(["tom", null])(
    "says nothing to who is here when the answer comes late: %s",
    async (signIn) => {
      setSignInHere("lea")
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility")
      announce.mockClear()
      let arrive = (_: NetworkAnswer<SignOutOthersAnswer>) => {}
      const signOutOthers = await show({ status: "none", isOffline: false })
      signOutOthers.mockReturnValueOnce(
        new Promise((resolve) => (arrive = resolve)),
      )
      await confirm()
      expect(signOutOthers).toHaveBeenCalledTimes(1)
      setSignInHere(signIn)
      await act(() =>
        arrive({ status: "ok", answer: { currentSessionKept: true } }),
      )
      await settle()
      expect(announce).not.toHaveBeenCalled()
      expect(screen.queryByText(/signed out\.|signed in/)).toBeNull()
    },
  )

  it.each([
    [
      "no network",
      { status: "none", isOffline: true },
      /may still be signed in/,
    ],
    [
      "the session has ended",
      { status: "error", code: "UNAUTHENTICATED", retryAfter: null },
      /Sign in again, then try again/,
    ],
  ] as const)("says that it failed: %s", async (_, answer, text) => {
    await show(answer)
    await confirm()
    expect(screen.getByText(text)).toBeOnTheScreen()
  })
})

describe("an account deleted on another device", () => {
  it("says why, and closes when the student has read it", async () => {
    const client = createStandInClient({ state: STATES.accountDeleted })
    await render(<AccountDeletedNotice client={client} />)
    expect(
      screen.getByText(
        "This account was deleted. Your data stays on this device.",
      ),
    ).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId("account-deleted-close"))
    await settle()
    expect(client.getState().status).toBe("signedOut")
    expect(eraseEverything).not.toHaveBeenCalled()
  })

  it.each([
    [null, /this data back for you\.$/],
    [
      { savedAt: new Date(2026, 2, 12, 12).toISOString() },
      /this data back for you\. The data from before 12 March will be erased\.$/,
    ],
  ])("says that the copy set aside goes too: %j", async (setAside, text) => {
    const client = createStandInClient({
      state: { ...STATES.accountDeleted, setAside },
    })
    await render(<AccountDeletedNotice client={client} />)
    await fireEvent.press(screen.getByTestId("account-deleted-remove-data"))
    expect(alert.mock.lastCall![1]).toMatch(text)
  })

  it("removes the data after a confirmation", async () => {
    const client = createStandInClient({ state: STATES.accountDeleted })
    await render(<AccountDeletedNotice client={client} />)
    await fireEvent.press(screen.getByTestId("account-deleted-remove-data"))
    expect(eraseEverything).not.toHaveBeenCalled()
    await confirm()
    expect(eraseEverything).toHaveBeenCalledTimes(1)
  })
})
