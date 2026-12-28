import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react-native"
import type {
  DeleteAccountAnswer,
  NetworkAnswer,
  SignInIdentity,
} from "@timecalendar/client-core/sync"
import {
  createStandInClient,
  IDENTITIES,
  STATES,
} from "@timecalendar/client-core/sync/testing"
import { router } from "expo-router"
import { Alert, BackHandler, StyleSheet, type TextStyle } from "react-native"

import type { AppleConfirmation } from "@/features/account/data/leaving"
import {
  closeAccountDeleted,
  eraseEverything,
  getAccountHere,
  leaveData,
} from "@/features/account/data/leaving/leaving"
import { usePlatform } from "@/test-support/platform"
import {
  letSwipeGo,
  pressBack,
  startSwipe,
} from "@/test-support/sheet-navigation"
import { setSignInHere } from "@/test-support/sign-in-here"
import { stackToolbarMock } from "@/test-support/stack-toolbar"
import { Colors } from "@/theme"

import { DeleteContent } from "./delete-content"

jest.mock("expo-router", () => ({
  router: {
    canDismiss: jest.fn(() => true),
    dismiss: jest.fn(),
    replace: jest.fn(),
  },
  Stack: jest.requireActual("@/test-support/stack-toolbar").mockStack,
  useNavigation: jest.requireActual("@/test-support/sheet-navigation")
    .mockUseNavigation,
}))
jest.mock("@/features/account/data/leaving/leaving", () => ({
  closeAccountDeleted: jest.fn(
    (client: { closeAccountDeleted: () => Promise<void> }) =>
      client.closeAccountDeleted(),
  ),
  eraseEverything: jest.fn(() => Promise.resolve()),
  getAccountHere: jest.fn(() => ({ status: "on", account: "of léa" })),
  mustEraseAtStart: jest.fn(() => false),
  leaveData: jest.fn((ask: () => unknown) => ask()),
  removeData: jest.fn(),
}))

let mockScheme: "light" | "dark" = "light"
jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => mockScheme,
}))

type Answer = NetworkAnswer<DeleteAccountAnswer>
const deleted = (apple: DeleteAccountAnswer["apple"]): Answer => ({
  status: "ok",
  answer: { apple },
})
const refused = (
  code: Extract<Answer, { status: "error" }>["code"],
): Answer => ({ status: "error", code, retryAfter: null })
const OFFLINE: Answer = { status: "none", isOffline: true }

/** Ends the session that Apple's page opened. */
const endApple = jest.fn()

const settle = () =>
  act(() => new Promise<void>((resolve) => setImmediate(resolve)))
const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID))
  await settle()
}

async function open({
  identity = IDENTITIES.email,
  state = STATES.upToDate,
}: {
  identity?: SignInIdentity | null
  state?: (typeof STATES)[keyof typeof STATES]
} = {}) {
  const client = createStandInClient({ state })
  const server = {
    confirmWithApple: jest.fn<Promise<AppleConfirmation>, []>(() =>
      Promise.resolve({ status: "confirmed", token: "apple", end: endApple }),
    ),
    deleteAccount: jest.fn(() => Promise.resolve(deleted("skipped"))),
    signOutOthers: jest.fn(),
  }
  const view = await render(
    <DeleteContent client={client} server={server} identity={identity} />,
  )
  return { client, server, view }
}

const DONE = "Account deleted"
const APPLE_STEPS = /open Settings, your name/

beforeEach(() => {
  setSignInHere("léa")
  jest.clearAllMocks()
  jest.spyOn(BackHandler, "addEventListener")
})
afterEach(() => stackToolbarMock.reset())

// The first tap is "Delete my account" on the account screen.
it.each(["upToDate", "paused"] as const)(
  "deletes the account with one more tap when the sync is %s, and keeps the data",
  async (status) => {
    const { client, server } = await open({ state: STATES[status] })
    await press("delete-account")
    expect(server.deleteAccount).toHaveBeenCalledWith({
      account: "of léa",
      appleConfirmation: null,
    })
    expect(server.confirmWithApple).not.toHaveBeenCalled()
    expect(client.calls).toEqual([["accountDeleted"]])
    expect(leaveData).toHaveBeenCalledTimes(1)
    expect(eraseEverything).not.toHaveBeenCalled()
    expect(screen.getByText(DONE)).toBeOnTheScreen()
    expect(screen.queryByText(APPLE_STEPS)).toBeNull()
  },
)

it("says it once: closing the sheet leaves no line for the other screens", async () => {
  const { client, view } = await open()
  await press("delete-account")
  expect(client.getState().status).toBe("accountDeleted")
  await view.unmount()
  await act(async () => undefined)
  expect(client.calls).toEqual([["accountDeleted"], ["closeAccountDeleted"]])
  expect(client.getState().status).toBe("signedOut")
  expect(closeAccountDeleted).toHaveBeenCalledTimes(1)
})

it("closes nothing when the student leaves without deleting", async () => {
  const { client, view } = await open()
  await view.unmount()
  expect(client.calls).toEqual([])
})

it("lets the student remove the data after the deletion, with a confirmation", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined)
  await open()
  await press("delete-account")
  await press("delete-remove-data")
  expect(eraseEverything).not.toHaveBeenCalled()
  const [title, , buttons] = alert.mock.calls[0]!
  expect(title).toBe("Remove the data from this phone?")
  buttons!.find(({ style }) => style === "destructive")!.onPress!()
  await settle()
  expect(eraseEverything).toHaveBeenCalledTimes(1)
})

describe("somebody else signs in while the sheet is open", () => {
  const signInTom = async (
    client: Awaited<ReturnType<typeof open>>["client"],
  ) => {
    setSignInHere("tom")
    await act(() => client.show({ state: STATES.joining }))
    await settle()
  }

  it("closes, and deletes nothing with a tap that comes before", async () => {
    const { client, server } = await open()
    setSignInHere("tom")
    await press("delete-account")
    expect(server.deleteAccount).not.toHaveBeenCalled()
    expect(router.dismiss).toHaveBeenCalledTimes(1)
    await signInTom(client)
    expect(router.dismiss).toHaveBeenCalledTimes(1)
  })

  it("closes the page that offers to remove the data", async () => {
    const { client } = await open()
    await press("delete-account")
    expect(screen.getByTestId("delete-remove-data")).toBeOnTheScreen()
    expect(router.dismiss).not.toHaveBeenCalled()
    await signInTom(client)
    expect(router.dismiss).toHaveBeenCalledTimes(1)
  })

  it("asks Apple for nobody any more", async () => {
    const { client, server } = await open({ identity: IDENTITIES.apple })
    await press("delete-account")
    let confirm = (_: AppleConfirmation) => {}
    server.confirmWithApple.mockReturnValueOnce(
      new Promise((resolve) => {
        confirm = resolve
      }),
    )
    await press("delete-continue-with-apple")
    await signInTom(client)
    const end = jest.fn()
    confirm({ status: "confirmed", token: "apple", end })
    await settle()
    expect(server.deleteAccount).not.toHaveBeenCalled()
    expect(end).toHaveBeenCalledTimes(1)
  })
})

it("counts an account already deleted as done: the first answer was lost", async () => {
  const { client, server } = await open()
  server.deleteAccount.mockResolvedValueOnce(OFFLINE)
  await press("delete-account")
  expect(
    screen.getByText(
      "We could not confirm the deletion. Your account may still exist. Try again.",
    ),
  ).toBeOnTheScreen()
  expect(client.calls).toEqual([])

  server.deleteAccount.mockResolvedValueOnce(refused("ACCOUNT_DELETED"))
  await press("delete-account")
  expect(screen.getByText(DONE)).toBeOnTheScreen()
})

it.each([
  [
    "ACCOUNT_NOT_STARTED",
    /^Your account no longer has the data from this phone/,
  ],
  ["OTHER_ACCOUNT", /Your account may still exist/],
  ["TOO_MANY_REQUESTS", /Your account still exists/],
] as const)("says what is true after %s", async (code, text) => {
  const { client, server } = await open()
  server.deleteAccount.mockResolvedValueOnce(refused(code))
  await press("delete-account")
  expect(screen.getByText(text)).toBeOnTheScreen()
  expect(client.calls).toEqual([])
})

it("asks nothing of our server when the phone cannot name the account", async () => {
  jest.mocked(getAccountHere).mockReturnValueOnce({ status: "on" })
  const { client, server } = await open()
  await press("delete-account")
  expect(server.deleteAccount).not.toHaveBeenCalled()
  expect(screen.getByText(/Your account may still exist/)).toBeOnTheScreen()
  expect(client.calls).toEqual([])
})

it("asks to sign in first when the session has ended", async () => {
  const { server } = await open({ state: STATES.sessionEnded })
  server.deleteAccount.mockResolvedValueOnce(refused("UNAUTHENTICATED"))
  await press("delete-account")
  expect(screen.getByText(/Sign in again, then try again/)).toBeOnTheScreen()
})

it("says that the account is deleted even when the phone cannot write it", async () => {
  jest.mocked(leaveData).mockRejectedValueOnce(new Error("disk full"))
  await open()
  await press("delete-account")
  expect(screen.getByText(DONE)).toBeOnTheScreen()
})

describe("with an account that uses Apple", () => {
  const openApple = async () => {
    const opened = await open({ identity: IDENTITIES.apple })
    await press("delete-account")
    expect(opened.server.deleteAccount).not.toHaveBeenCalled()
    return opened
  }

  it("deletes with the confirmation of Apple", async () => {
    const { server } = await openApple()
    server.deleteAccount.mockResolvedValueOnce(deleted("withdrawn"))
    await press("delete-continue-with-apple")
    expect(server.deleteAccount).toHaveBeenCalledWith({
      account: "of léa",
      appleConfirmation: "apple",
    })
    expect(screen.getByText(DONE)).toBeOnTheScreen()
    expect(screen.queryByText(APPLE_STEPS)).toBeNull()
  })

  it.each([
    ["the answer", () => Promise.resolve(deleted("withdrawn"))],
    ["a refusal", () => Promise.resolve(refused("OTHER_PERSON"))],
    ["an error", () => Promise.reject(new Error("lost"))],
  ])(
    "ends the session of Apple's page after %s, not before",
    async (_, end) => {
      const { server } = await openApple()
      let answer = () => {}
      server.deleteAccount.mockReturnValueOnce(
        new Promise((resolve) => (answer = () => resolve(end()))),
      )
      await press("delete-continue-with-apple")
      expect(endApple).not.toHaveBeenCalled()
      await act(async () => answer())
      await settle()
      expect(endApple).toHaveBeenCalledTimes(1)
    },
  )

  it("offers one way at first: with Apple", async () => {
    await openApple()
    expect(screen.getByTestId("delete-continue-with-apple")).toBeOnTheScreen()
    expect(screen.queryByTestId("delete-skip-apple")).toBeNull()
  })

  it("deletes without it, and gives the steps of Apple", async () => {
    const { server } = await openApple()
    server.confirmWithApple.mockResolvedValueOnce({ status: "refused" })
    await press("delete-continue-with-apple")
    await press("delete-skip-apple")
    expect(server.deleteAccount).toHaveBeenCalledWith({
      account: "of léa",
      appleConfirmation: null,
    })
    expect(screen.getByText(APPLE_STEPS)).toBeOnTheScreen()
  })

  it("gives the steps of Apple when the withdrawal failed", async () => {
    const { server } = await openApple()
    server.deleteAccount.mockResolvedValueOnce(deleted("failed"))
    await press("delete-continue-with-apple")
    expect(screen.getByText(APPLE_STEPS)).toBeOnTheScreen()
  })

  it.each([
    ["Apple refused", { status: "refused" }, /Apple did not confirm/],
    ["no network", { status: "failed" }, /Deletion did not go through/],
    [
      "another person confirmed",
      { status: "otherPerson" },
      /This Apple Account is not the one of your account/,
    ],
    [
      "the session of the phone is over",
      { status: "signInFirst" },
      /Sign in again, then try again/,
    ],
  ] as const)("deletes nothing after: %s", async (_, answer, text) => {
    const { client, server } = await openApple()
    server.confirmWithApple.mockResolvedValueOnce(answer)
    await press("delete-continue-with-apple")
    expect(screen.getByText(text)).toBeOnTheScreen()
    expect(server.deleteAccount).not.toHaveBeenCalled()
    expect(client.calls).toEqual([])

    await press("delete-skip-apple")
    expect(screen.getByText(DONE)).toBeOnTheScreen()
  })

  it("deletes nothing when Apple answers for another person", async () => {
    const { client, server } = await openApple()
    server.deleteAccount.mockResolvedValueOnce(refused("OTHER_PERSON"))
    await press("delete-continue-with-apple")
    expect(
      screen.getByText(/This Apple Account is not the one of your account/),
    ).toBeOnTheScreen()
    expect(client.calls).toEqual([])
    expect(leaveData).not.toHaveBeenCalled()
    expect(screen.getByTestId("delete-skip-apple")).toBeOnTheScreen()
  })

  describe("closed before Apple answers", () => {
    async function openWaiting() {
      const opened = await openApple()
      let answer: (value: AppleConfirmation) => void = () => undefined
      opened.server.confirmWithApple.mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve
        }),
      )
      await press("delete-continue-with-apple")
      const confirmLate = async () => {
        await act(async () =>
          answer({ status: "confirmed", token: "late", end: endApple }),
        )
        await settle()
      }
      return { ...opened, confirmLate }
    }

    it("deletes nothing once the sheet is gone", async () => {
      const { server, view, confirmLate } = await openWaiting()
      await view.unmount()
      await confirmLate()
      expect(server.deleteAccount).not.toHaveBeenCalled()
      expect(endApple).toHaveBeenCalledTimes(1)
    })

    // The sheet slides away for a moment, still mounted.
    it.each([
      ["[Cancel]", () => press("toolbar-button-xmark")],
      ["the back gesture of Android", () => expect(pressBack()).toBe(false)],
    ])("deletes nothing after %s", async (_, close) => {
      const { client, server, confirmLate } = await openWaiting()
      await close()
      await confirmLate()
      expect(server.deleteAccount).not.toHaveBeenCalled()
      expect(client.calls).toEqual([])
    })

    it("waits while a swipe pulls the sheet down", async () => {
      const { server, confirmLate } = await openWaiting()
      startSwipe()
      await confirmLate()
      expect(server.deleteAccount).not.toHaveBeenCalled()
      letSwipeGo()
      await settle()
      expect(server.deleteAccount).toHaveBeenCalledTimes(1)
    })
  })
})

it("deletes nothing with a tap on the sheet that leaves", async () => {
  const { server } = await open()
  await press("toolbar-button-xmark")
  await press("delete-account")
  expect(server.deleteAccount).not.toHaveBeenCalled()
})

it("offers no way out once the deletion was asked", async () => {
  const { server } = await open()
  server.deleteAccount.mockReturnValueOnce(new Promise(() => undefined))
  await press("delete-account")
  expect(screen.getByTestId("delete-deleting")).toBeOnTheScreen()
  expect(screen.getByTestId("toolbar-button-xmark")).toBeDisabled()
  expect(stackToolbarMock.screenOptions.gestureEnabled).toBe(false)
  expect(pressBack()).toBe(true)
  expect(router.dismiss).not.toHaveBeenCalled()
})

it("cancels and changes nothing", async () => {
  const { client, server } = await open()
  await press("toolbar-button-xmark")
  expect(server.deleteAccount).not.toHaveBeenCalled()
  expect(client.calls).toEqual([])
  expect(router.dismiss).toHaveBeenCalledTimes(1)
})

it("closes at once when nobody is signed in", async () => {
  const { view } = await open({ identity: null })
  expect(router.dismiss).toHaveBeenCalledTimes(1)
  expect(view.queryByTestId("delete-account")).toBeNull()
})

describe.each(["ios", "android"] as const)(
  "the red of what is lost, %s",
  (os) => {
    usePlatform(os)
    afterEach(() => {
      mockScheme = "light"
    })
    const colorOf = (testID: string) =>
      StyleSheet.flatten(
        within(screen.getByTestId(testID)).getByText(/./).props
          .style as TextStyle,
      )?.color

    describe.each(["light", "dark"] as const)("%s", (scheme) => {
      beforeEach(() => {
        mockScheme = scheme
      })
      const colors = Colors[scheme]
      /** Android keeps the color that the button had. */
      const red = os === "ios" ? colors.destructiveAction : colors.actionText

      it("paints the deletion, then the removal of the data", async () => {
        await open()
        expect(colorOf("delete-account")).toBe(colors.destructive)
        await press("delete-account")
        expect(colorOf("delete-remove-data")).toBe(red)
        expect(colorOf("delete-finish")).toBe(colors.onPrimary)
      })

      it("paints the deletion without the step of Apple", async () => {
        const { server } = await open({ identity: IDENTITIES.apple })
        await press("delete-account")
        server.confirmWithApple.mockResolvedValueOnce({ status: "refused" })
        await press("delete-continue-with-apple")
        expect(colorOf("delete-skip-apple")).toBe(colors.destructive)
        expect(colorOf("delete-continue-with-apple")).toBe(colors.onPrimary)
      })
    })
  },
)
